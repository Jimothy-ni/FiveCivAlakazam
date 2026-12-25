/**
 * "What it keeps from <base>": the child rows a new item starts with from the
 * row it is based on, in words, grouped by table, each with **Change** and
 * **Remove**; and at the top the switch "Start with no copied effects".
 *
 * - Read-only lines from `inheritedChildRows(kind, baseType)`, worded by each
 *   table's `describe` (src/core/schema/childTables). AI wishes and plumbing
 *   (sounds, AI roles, era music) are not listed but counted in one line.
 * - A list the editor places on a tab of its own (core/schema/listPlacement.ts)
 *   is an index line per row here: **Change** opens the box of its key (a
 *   building's Yields, drawn as a yield grid) or the control of the editor's own
 *   that edits it (`editField`), or copies the row into the item's
 *   added rows (same key, so it replaces the one it starts with) and goes to
 *   the list; **Remove** adds the row's key to `removed` (struck through, with
 *   **Undo**); a row the item also sets is marked "Changed here".
 * - Every other list of the kind is drawn here by the one list field
 *   (ListField), with its kept rows in place, once it has rows.
 * - A base that is this mod's own item: one line with a button that opens it.
 * - A game row other items of this mod edit (a change to it, an improvement's build on a
 *   worker): what they give it (they are written first, generate/order.ts), each line in words naming the items
 *   behind it, with a button that opens each; its rows are marked in the list.
 * - Folded when there are more than 6 lines.
 */

import { inheritedFromChanges, kindTable, ownNamesIn, type InheritedFromChanges } from '../../../../core/itemView';
import { listRowWords } from '../../../../core/generate/childRows';
import { columnValueWordsIn } from '../../../../core/generate/shared';
import { columnLabel } from '../../../../core/schema/tableFields';
import { TABLE_FIELDS } from '../../../../core/schema/tableFields';
import type { ChildRow, ChildRowsEdit, ModComponent } from '../../../../core/types';
import { kindNoun } from '../../../../core/registry';
import { NEUTRAL_PROMOTION } from '../../../../core/schema/tweaks';
import { componentTypeName } from '../../../../core/ids';
import { listWords } from '../../../../core/schema/listWords';
import { andList, possessive, quotedName } from '../../../../core/format';
import { inheritedChildRows, shownOnce } from '../../../../core/schema/baseRows';
import { cloneChildRole, cloneChildTables } from '../../../../core/schema/cloneCoverage';
import { childTableSpec, childTablesFor, describeChildRow, rowUnder, sameChildKey, type ChildTableSpec } from '../../../../core/schema/childTables';
import { WORDS } from '../../../../core/vocabulary';
import { useAppState } from '../../state';
import { focusEditorHeading } from '../../analysis';
import { LazyDisclosure } from '../../ui';
import { withChildEdit } from './ChildRowsEditor';
import { editRemovingRow, editUndoingRemove, ListField, NO_CHANGE, useItemView } from './ListField';
import { placedTables } from '../../../../core/schema/listPlacement';
import { focusField, useGoToField, useTypePrefix } from './widgets';
import { useId, useMemo, useRef, type ReactNode } from 'react';
import { type ComponentKind, kindOf } from '../../../../core/types';
import { Terms } from '../../terms';

type ChildRows = NonNullable<ModComponent['lists']>;

interface InheritedRowsProps {
  /** The component being edited (its kind, `childRows` and name). */
  component: ModComponent;
  /** The Type it is based on ('BUILDING_MARKET'). */
  baseType: string | null | undefined;
  /** The base in words ("Market"), for the title and the lines. */
  baseName: string;
  /** The component's new `childRows` (undefined when no table has an edit left). */
  onChange: (childRows: ChildRows | undefined) => void;
  /** Whether it starts with no copied effects; the switch shows only with `onNoCopiedEffects`. */
  noCopiedEffects?: boolean | undefined;
  onNoCopiedEffects?: ((on: boolean) => void) | undefined;
  /** The lists drawn on the same tab: their kept rows stand there with Change and Remove, so here one line leads to each. */
  sameTab?: ReadonlySet<string> | undefined;
  /** The hint under the switch, per kind (the one place "copied" may be said). */
  switchHint?: string | undefined;
}

/** What a kind's plumbing tables hold, in words (see cloneChildRole). */
const PLUMBING_WORDS: Partial<Record<ComponentKind, string[]>> = {
  unit: ['its sounds', 'its roles for computer players'],
  era: ['its music', 'its voice-overs'],
  gameSpeed: ['its turn schedule'],
};


/** A kind whose AI wishes are its own computer player's goals, not how much others want it (a city-state's). */
const AI_WORDS: Partial<Record<ComponentKind, string>> = {
  cityState: 'its goals',
};

/**
 * What the switch leaves alone, in words: the base's own values in the boxes
 * (only the copied lists of effects are dropped).
 */
function ownValues(kind: ComponentKind, baseName: string): string {
  const base = baseName || 'the item it is based on';
  // An example that fits every base of the kind (a Library-based building must not be told of the Pyramids).
  const example: Partial<Record<ComponentKind, string>> = {
    building: 'its cost, upkeep and technology',
    unit: 'its strength, moves and cost',
    improvement: 'its technology and build time',
    resource: 'its kind and happiness',
    promotion: 'its combat bonuses',
    policy: 'its bonuses',
    belief: 'its bonuses',
  };
  const whose = possessive(base).replace(/^i/, 'I');
  return example[kind] ? `${whose} own values in the boxes are still kept, such as ${example[kind]}.` : `${whose} own values in the boxes are still kept.`;
}

/**
 * The game's rows of each list with this mod's other items' edits to the base applied (rows they take away gone, rows
 * they add or change in), as the item keeps them; a list they fill that the game's row leaves empty is added.
 */
function mergeChanged<T extends { table: string; rows: readonly ChildRow[] }>(lists: T[], changed: InheritedFromChanges['lists']): { table: string; rows: ChildRow[] }[] {
  const out = lists.map((t) => ({ table: t.table, rows: shownOnce(t.rows) }));
  for (const l of changed) {
    const spec = childTableSpec(l.table);
    // Only effects are listed here (how much the AI wants it and its plumbing are counted, not listed).
    if (!spec || cloneChildRole(l.table) !== 'effect') continue;
    let at = out.find((t) => t.table === l.table);
    if (!at) out.push((at = { table: l.table, rows: [] }));
    const added = l.added.map((a) => a.row);
    at.rows = [...at.rows.filter((r) => !l.removed.some((k) => sameChildKey(spec, r, k.row)) && !added.some((a) => sameChildKey(spec, a, r))), ...added];
  }
  return out.filter((t) => t.rows.length > 0);
}

/** More lines than this and the list starts folded. */
const FOLD_OVER = 6;

/** The edit with only the rows that have content. */
function tidy(edit: ChildRowsEdit): ChildRowsEdit | undefined {
  const out: ChildRowsEdit = {};
  if (edit.added?.length) out.added = edit.added;
  if (edit.removed?.length) out.removed = edit.removed;
  return out.added || out.removed ? out : undefined;
}

export function InheritedRows({ component, baseType, baseName, onChange, noCopiedEffects, onNoCopiedEffects, switchHint, sameTab }: InheritedRowsProps) {
  const { state, dispatch } = useAppState();
  // Tables whose list was shown here: it stays (with only its add button) once its
  // last row is removed, so focus has somewhere to go instead of the page.
  const shownEditors = useRef(new Set<string>()).current;
  const prefix = useTypePrefix();
  const goTo = useGoToField();
  const kind = kindOf(component);
  const view = useItemView(component);
  // What this mod's changes to its base give the copy (none for a base of this mod's own, or one it does not change).
  const fromChanges = useMemo(() => inheritedFromChanges(component, view.context), [component, view]);
  const noun = kindNoun(kind);
  // Lists the editor places on a tab of their own: indexed here, edited there.
  const elsewhere = new Set(kind === 'tweak' ? [] : placedTables(kind));
  const childRows = component.lists;
  const editOf = (table: string): ChildRowsEdit => childRows?.[table] ?? {};
  const setEdit = (table: string, edit: ChildRowsEdit) => onChange(withChildEdit(childRows, table, tidy(edit)));

  // A base that is this mod's own item has no game rows to list.
  const own =
    kind === 'tweak' || !baseType
      ? undefined
      : (state.project?.components ?? []).find((c) => kindOf(c) === kind && c.id !== component.id && componentTypeName(kind as Exclude<typeof kind, 'tweak'>, c, prefix) === baseType);

  const title = WORDS.keepsFrom(baseName || 'the item it is based on');
  // What the switch never leaves out, in words: its sounds and AI roles (plumbing), how much the AI wants it.
  const roles = new Set(cloneChildTables(kind).map((t) => t.role));
  const keptItems = [...(roles.has('plumbing') ? (PLUMBING_WORDS[kind] ?? ['its settings']) : []), ...(roles.has('ai') ? [AI_WORDS[kind] ?? 'how much computer players want it'] : [])];
  const quietWords = andList(keptItems);
  const keptWords = quietWords.replace(/^./, (c) => c.toUpperCase());
  // The switch only where it would leave something out.
  const hasEffects = cloneChildTables(kind).some((t) => t.role === 'effect');
  const switchId = useId();
  // Based on nothing (an empty promotion): there is nothing to keep, or to leave out.
  const toggle = onNoCopiedEffects && hasEffects && baseType !== NEUTRAL_PROMOTION && (
    <div className="rj-settings" data-field="row.noCopiedEffects">
      <label className="rj-setting">
        <span className="rj-text">
          <span className="rj-title" id={switchId}>Start with no copied effects</span>
          <span className="rj-desc" id={`${switchId}-note`}>{switchHint ??
            `The new ${noun} starts with none of the effects listed here.${keptItems.length > 0 ? ` ${keptWords} stay${keptItems.length > 1 ? '' : 's'}.` : ''} ${ownValues(kind, baseName)}`}</span>
        </span>
        <input type="checkbox" role="switch" className="rj-switch" aria-labelledby={switchId} aria-describedby={`${switchId}-note`} checked={!!noCopiedEffects} onChange={(e) => onNoCopiedEffects(e.target.checked)} />
      </label>
    </div>
  );

  // Every list of its kind, so a problem's "Go to" about one finds it here.
  const fields = childTablesFor(kind).map((t) => t.table).join(' ');
  // Tables with rows this component adds, edited here (not where the editor shows their own list).
  const addedHere = Object.entries(childRows ?? {})
    .filter(([table, edit]) => (edit?.added?.length ?? 0) > 0 && !elsewhere.has(table) && !childTableSpec(table)?.editField)
    .map(([table]) => table);
  for (const t of addedHere) shownEditors.add(t);

  if (own) {
    // Its own rows of the lists no other tab shows: a problem's "Go to" about one lands here.
    return (
      <section className="fc-keeps" data-fields={fields} aria-label={title}>
        {toggle}
        <p className="rj-note">
          <Terms>Based on {own.name.trim() || 'Unnamed'} (this mod): what it keeps is what that {noun} has.{' '}
          <button
            type="button"
            className="rj-text-btn"
            onClick={() => {
              dispatch({ type: 'select', selection: own.id });
              // This button leaves with the editor: focus goes to the opened one's heading.
              focusEditorHeading();
            }}
          >
            Open {own.name.trim() || 'Unnamed'}
          </button></Terms>
        </p>
        {[...shownEditors].map((t) => (
          <ListField key={t} component={component} table={t} onChildRows={onChange} />
        ))}
      </section>
    );
  }

  const inherited = inheritedChildRows(kind, baseType);
  // The game's rows as this mod's changes to its base leave them (core inheritedFromChanges): what the copy keeps.
  const changedLists = fromChanges?.lists ?? [];
  const listed = mergeChanged(inherited.filter((t) => t.role === 'effect'), changedLists);
  const fromChange = (table: string, row: ChildRow): boolean => {
    const spec = childTableSpec(table);
    return !!spec && (changedLists.find((l) => l.table === table)?.added ?? []).some((a) => sameChildKey(spec, a.row, row));
  };
  // (A unit type's promotions, written as its own rows with a field of their own, are not copied, so never counted here.)
  const quiet = inherited.filter((t) => t.role !== 'effect').reduce((n, t) => n + t.rows.length, 0);
  // A kind with no setting but its name (a unit type: TABLE_FIELDS has no group for it).
  const table = kind === 'tweak' ? undefined : kindTable(kind);
  const nameOnly = !!table && (TABLE_FIELDS[table]?.groups.length ?? 1) === 0;
  const tables = [...new Set([...(noCopiedEffects ? [] : listed.map((t) => t.table)), ...shownEditors])];
  const lineCount = (noCopiedEffects ? 1 : listed.reduce((n, t) => n + t.rows.length, 0)) + (fromChanges ? fromChanges.columns.length + fromChanges.lists.reduce((n, l) => n + l.added.length + l.removed.length, 0) : 0);
  // A value in words, as its box and the preview say it (the one formatter: units, Yes/No, names; this mod's items by name).
  const valueWords = (column: string, v: unknown): string => (view.project ? columnValueWordsIn(view.project, view.prefix, table ?? '', column, v) : String(v ?? 'none'));
  // The items behind a line, by name.
  const byWords = (by: readonly ModComponent[]) => ` (from ${by.map((x) => quotedName(x.name)).join(', ')})`;

  const changedHere = (spec: ChildTableSpec, row: ChildRow): boolean =>
    (editOf(spec.table).added ?? []).some((a) => sameChildKey(spec, a, row));
  const isRemoved = (spec: ChildTableSpec, row: ChildRow): boolean => (editOf(spec.table).removed ?? []).some((k) => sameChildKey(spec, row, k));

  const change = (spec: ChildTableSpec, row: ChildRow) => {
    // A list drawn as a box per key (a yield grid, flavours), or a control of the editor's own
    // (`editField`): the box for that key ('Building_YieldChanges.YIELD_GOLD'), else the whole control.
    const boxed = spec.present === 'yieldGrid' || spec.present === 'flavours';
    if (spec.editField || boxed) {
      const field = spec.editField ?? spec.table;
      const only = spec.key.length === 1 ? row[spec.key[0]!] : undefined;
      goTo(only !== undefined ? `${field}.${only}` : field);
      return;
    }
    const edit = editOf(spec.table);
    const added = edit.added ?? [];
    let at = added.findIndex((a) => sameChildKey(spec, a, row));
    if (at < 0) {
      at = added.length;
      setEdit(spec.table, { ...edit, added: [...added, { ...row }] });
    }
    if (elsewhere.has(spec.table)) goTo(spec.table);
    else focusField(`${spec.table}#${at}`);
  };
  // Remove also takes out a row this item added with the same key ("Changed here"), or the copy is written again
  // after the delete; Undo puts it back (the one list field's remove and undo).
  const remove = (spec: ChildTableSpec, row: ChildRow) => onChange(withChildEdit(childRows, spec.table, editRemovingRow(component, spec, row)));
  const undo = (spec: ChildTableSpec, row: ChildRow) => onChange(withChildEdit(childRows, spec.table, editUndoingRemove(component, spec, row)));

  const changesNote = fromChanges && (
    <div className="fc-keeps-group">
      <h3>What this mod changes in {baseName || 'the item it is based on'}</h3>
      <p className="rj-note">
        <Terms>Other items of this mod change {baseName || 'the item it is based on'}, and those changes are made before this {noun} is based on it, so it starts with them too
        {fromChanges.columns.some((x) => !x.own) ? ' (its boxes’ “Keep” show the changed values)' : ''}:</Terms>
      </p>
      <ul className="fc-keeps-list rj-rows">
        {fromChanges.columns.map((x) => (
          <li key={`c:${x.column}`} className="rj-row">
            <span className="rj-grow">
              {columnLabel(table ?? '', x.column)}: {valueWords(x.column, x.value)} (the game’s: {valueWords(x.column, x.game)}){byWords(x.by)}
              {x.own === 'box' ? '; its own box replaces it' : x.own === 'written' ? '; it does not apply here, as another of its settings writes its own value' : ''}
            </span>
          </li>
        ))}
        {fromChanges.lists.flatMap((l) => {
          const spec = childTableSpec(l.table);
          if (!spec) return [];
          const said = (row: ChildRow) => listRowWords(component, spec, row, view);
          return [
            ...l.added.map((a, i) => (
              <li key={`a:${l.table}:${i}`} className="rj-row">
                <span className="rj-grow">
                  {said(a.row)}
                  {byWords(a.by)}
                </span>
              </li>
            )),
            ...l.removed.map((r, i) => (
              <li key={`r:${l.table}:${i}`} className="rj-row">
                <span className="rj-grow">
                  No longer: {said(r.row)}
                  {byWords(r.by)}
                </span>
              </li>
            )),
          ];
        })}
      </ul>
      <p className="rj-note">
        <Terms>{fromChanges.sources.map((x) => (
          <button
            key={x.id}
            type="button"
            className="rj-text-btn"
            onClick={() => {
              dispatch({ type: 'select', selection: x.id });
              focusEditorHeading();
            }}
          >
            Open {x.name.trim() || 'Unnamed'}
          </button>
        ))}</Terms>
      </p>
    </div>
  );

  const groups: ReactNode = (
    <>
      {changesNote}
      {noCopiedEffects && (
        <p className="rj-note">
          <Terms>None: this {noun} starts with no effects of {baseName || 'the item it is based on'}.</Terms>
        </p>
      )}
      {tables.map((table) => {
        const spec = childTableSpec(table);
        if (!spec) return null;
        // Edited here: the one list field, its kept rows in place.
        if (!elsewhere.has(table) && !spec.editField) {
          return (
            <div key={table} className="fc-keeps-group">
              <ListField component={component} table={table} onChildRows={onChange} />
            </div>
          );
        }
        const rows = noCopiedEffects ? [] : ((listed.find((t) => t.table === table)?.rows ?? []) as ChildRow[]);
        if (rows.length === 0) return null;
        const { label } = listWords(component, spec);
        if (sameTab?.has(table)) {
          const kept = rows.filter((row) => !isRemoved(spec, row));
          return kept.length > 0 && (
            <p key={table} className="rj-note">
              {label}: {kept.map((row) => rowUnder(spec, label, row, ownNamesIn(view.context))).join('; ')}.{' '}
              <button type="button" className="rj-text-btn" aria-label={`Go to ${label}`} onClick={() => goTo(table)}>Go to</button>
            </p>
          );
        }
        return (
          <div key={table} className="fc-keeps-group">
            <h3>{label}</h3>
            <ul className="fc-keeps-list rj-rows">
              {rows.map((row, i) => {
                // This mod's own items by their names (a change to the base may name one).
                const text = describeChildRow(spec, row, ownNamesIn(view.context));
                const removed = isRemoved(spec, row);
                // One Remove/Undo button whose words change, so focus stays on it (a swapped button would drop focus to the page).
                return (
                  <li key={i} className="rj-row">
                    <span className="rj-grow">{removed ? <s>{text}</s> : text}</span>
                    <span className="rj-row-badges">
                      {!removed && changedHere(spec, row) && <span className="rj-badge">Changed here</span>}
                      {fromChange(table, row) && <span className="rj-badge">Changed by this mod</span>}
                    </span>
                    <span className="rj-row-actions">
                      {!removed && !NO_CHANGE.has(spec.table) && (
                        <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Change ${text} in ${label}`} onClick={() => change(spec, row)}>
                          Change
                        </button>
                      )}
                      <button
                        type="button"
                        className="rj-btn rj-secondary rj-small"
                        aria-label={removed ? `Undo removing ${text} from ${label}` : `Remove ${text} from ${label}`}
                        onClick={() => (removed ? undo(spec, row) : remove(spec, row))}
                      >
                        {removed ? 'Undo' : 'Remove'}
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {tables.length === 0 && !noCopiedEffects && (
        <p className="rj-note"><Terms>{nameOnly ? 'Only its name. What it does is in its list below.' : `Only its stats: ${baseName || 'the item it is based on'} has no other effects.`}</Terms></p>
      )}
      {quiet > 0 && (
        <p className="rj-note">
          <Terms>And {quiet === 1 ? '1 setting' : `${quiet} settings`} for {quietWords}, kept as {quiet === 1 ? 'it is' : 'they are'}.</Terms>
        </p>
      )}
    </>
  );

  // Based on nothing, or a kind that is a name alone: nothing is kept, and there is nothing to leave out.
  const nothing = baseType === NEUTRAL_PROMOTION || (nameOnly && childTablesFor(kind).length === 0);
  if (nothing && tables.length === 0 && !noCopiedEffects && !fromChanges) return <div data-fields={fields} />;

  return (
    <section className="fc-keeps" data-fields={fields} aria-label={title}>
      {toggle}
      {lineCount > FOLD_OVER ? (
        <LazyDisclosure summary={`${title} (${lineCount})`} rememberKey={`keeps:${component.id}`}>
          {() => groups}
        </LazyDisclosure>
      ) : (
        <>
          <h2>{title}</h2>
          {groups}
        </>
      )}
    </section>
  );
}
