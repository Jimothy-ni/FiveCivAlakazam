/**
 * One list field: every list of rows in every editor, for
 * a new item and a change to the game's own alike. It shows
 *
 * - the rows the item keeps, in words, in place: the base's rows a new item
 *   copies (or the rows every new one starts with), or the game's rows a change
 *   edits as this mod's earlier changes leave them, from the item's one view
 *   (core ItemView `keptRows`). Each has Change (copied below with the same key,
 *   which replaces it, and focused) and Remove (struck through, with Undo);
 * - the rows it adds, each saying which kept row it changes;
 * - "Use these" when the list's spec suggests its usual rows, and "Make it
 *   first" when the game reads the list in order;
 * - for a list written both ways, the rows other items of this mod write here.
 *
 * What the item adds and removes is drawn by the presentation its spec names
 * (`present`: a yield grid, the promotions picker, a pick list;
 * ./ListPresentations.tsx), else as rows, one control per column.
 *
 * A list shown but not edited (`hidden`: why) lists its rows in words only.
 *
 * {@link PlacedLists} draws the lists the core placement
 * (core/schema/listPlacement.ts) puts on a tab, in order, folded as it says;
 * {@link ListFold} is the one fold of lists.
 */

import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ChildRow, ChildRowsEdit, ModComponent, ModProject, TweakTarget } from '../../../../core/types';
import { baseChildColumns, shownOnce } from '../../../../core/schema/baseRows';
import {
  changesBefore,
  childRowKey,
  childTableSpec,
  componentSourceType,
  describeChildRow,
  describeMirroredRow,
  inOrder,
  listParentOf,
  mirroredRowsFrom,
  orderWithFirst,
  OWN_NAME,
  sameChildKey,
  type ChildTableSpec,
  copiesBaseList,
} from '../../../../core/schema/childTables';
import { useAnalysis } from '../../analysis';
import { listsOn, OTHER_LISTS, type ListPlace, type PlaceMode } from '../../../../core/schema/listPlacement';
import { TWEAK_TARGETS, tweakRowName } from '../../../../core/schema/tweaks';
import { listWords } from '../../../../core/schema/listWords';
import { lineWords } from '../../../../core/schema/diplomacy';
import { canLookAgain, noGameWords, READING_GAME_WORDS, useLeaderLines } from '../../leaderLines';
import { itemView, ownNamesIn, viewContext, type ItemView, type ItemViewContext } from '../../../../core/itemView';
import { normalizeTypePrefix } from '../../../../core/ids';
import { otherSideRows, partnerList } from '../../../../core/schema/sharedLists';
import { Field, LazyDisclosure, Select } from '../../ui';
import { useAppState } from '../../state';
import { BulkLists } from './BulkLists';
import { ChildRowsEditor, withChildEdit } from './ChildRowsEditor';
import { UndoNote, useChoiceUndo } from './choiceUndo';
import { listHoldsSomething } from './undoing';
import { keepingOtherColumns } from '../../../../core/schema/childTables/present';
import { plural, quotedName } from '../../../../core/format';
import { ChecklistList, FlavoursList, LinesList, NamesList, OneChoiceList, PickList, PromotionsList, StrayRows, YieldGridList, type PresentationProps } from './ListPresentations';
import { isTweak, kindOf } from '../../../../core/types';
import { Terms } from '../../terms';

type ChildRows = NonNullable<ModComponent['lists']>;

/** Tables whose kept rows offer no Change: a theming bonus's twelve settings are not something to retype (Remove still works). */
export const NO_CHANGE: ReadonlySet<string> = new Set(['Building_ThemingBonuses']);

/** One view context per project and prefix, so every list of an editor reads the same memoised views. */
const contexts = new WeakMap<ModProject, Map<string, ItemViewContext>>();
function contextFor(project: ModProject | undefined, prefix: string): ItemViewContext {
  if (!project) return viewContext(undefined, prefix);
  let byPrefix = contexts.get(project);
  if (!byPrefix) contexts.set(project, (byPrefix = new Map()));
  let ctx = byPrefix.get(prefix);
  if (!ctx) byPrefix.set(prefix, (ctx = viewContext(project, prefix)));
  return ctx;
}

/** The item as it ends, the same in both modes (core ItemView), for the project open now. */
export function useItemView(component: ModComponent): ItemView {
  const project = useAppState().state.project ?? undefined;
  const prefix = normalizeTypePrefix(project?.properties.typePrefix);
  return useMemo(() => itemView(component, contextFor(project, prefix)), [component, project, prefix]);
}

/** An edit with empty lists left out. */
function tidyEdit(edit: ChildRowsEdit): ChildRowsEdit {
  const out: ChildRowsEdit = {};
  if (edit.added?.length) out.added = edit.added;
  if (edit.removed?.length) out.removed = edit.removed;
  if (edit.order?.length) out.order = edit.order;
  if (edit.replaced?.length) out.replaced = edit.replaced;
  return out;
}

/**
 * The item's edit of a list with a kept row removed: its key added to `removed`, and a row the item added with the
 * same key (its change to that row) taken out, or it would be written again after the delete. The taken rows are
 * kept in the edit (`replaced`, saved, never written to the mod) for {@link editUndoingRemove}.
 */
export function editRemovingRow(component: ModComponent, spec: ChildTableSpec, row: ChildRow): ChildRowsEdit {
  const edit = component.lists?.[spec.table] ?? {};
  const copies = (edit.added ?? []).filter((a) => sameChildKey(spec, a, row));
  return tidyEdit({
    ...edit,
    added: (edit.added ?? []).filter((a) => !sameChildKey(spec, a, row)),
    removed: [...(edit.removed ?? []), childRowKey(spec, row)],
    replaced: [...(edit.replaced ?? []).filter((r) => !sameChildKey(spec, r, row)), ...copies],
  });
}

/** The edit with a removed kept row back: its key out of `removed`, and the item's change to it that Remove took out put back. */
export function editUndoingRemove(component: ModComponent, spec: ChildTableSpec, row: ChildRow): ChildRowsEdit {
  const edit = component.lists?.[spec.table] ?? {};
  // A row of the same key added since the Remove is the newer change to it: the older one would write the row twice.
  const newer = (edit.added ?? []).some((a) => sameChildKey(spec, a, row));
  const copies = newer ? [] : (edit.replaced ?? []).filter((r) => sameChildKey(spec, r, row));
  return tidyEdit({
    ...edit,
    added: [...(edit.added ?? []), ...copies],
    removed: (edit.removed ?? []).filter((k) => !sameChildKey(spec, row, k)),
    replaced: (edit.replaced ?? []).filter((r) => !sameChildKey(spec, r, row)),
  });
}

interface ListFieldProps {
  component: ModComponent;
  table: string;
  onChildRows: (rows: ChildRows | undefined) => void;
  /** Overrides the list's words. */
  label?: string | undefined;
  hint?: string | undefined;
  /** The words of the add button; the spec's `add` by default (every list has one). */
  addLabel?: string | undefined;
  /** Shown, not edited: why. */
  hidden?: string | undefined;
}

export function ListField({ component, table, onChildRows, label, hint, addLabel, hidden }: ListFieldProps) {
  const project = useAppState().state.project ?? undefined;
  const view = useItemView(component);
  // The presentation's setter never changes (it reads the latest rows), so the presentation's memo holds while the
  // rest of the item changes (a keystroke in another box re-rendered every tick of a promotions list).
  const latest = useRef({ lists: component.lists, onChildRows });
  latest.current = { lists: component.lists, onChildRows };
  const onPresented = useCallback((next: ChildRowsEdit) => latest.current.onChildRows(withChildEdit(latest.current.lists, table, next)), [table]);
  const spec = childTableSpec(table);
  // A game leader's own words, from the user's install, asked for when a change shows a list that quotes them.
  const leaderLines = useLeaderLines(!!spec?.keptWords && isTweak(component));
  // "Look again" found the game: its button goes with the note, so focus moves to the first game row's button.
  const lookedAgain = useRef(false);
  const found = !!leaderLines.result?.found;
  useEffect(() => {
    if (!found || !lookedAgain.current) return;
    lookedAgain.current = false;
    // Only when focus was on the button that went (now on nothing): never away from a box the user is typing in.
    const now = document.activeElement;
    if (now && now !== document.body) return;
    document.querySelector<HTMLElement>(`.editor [data-field="${table}"] [data-kept-row] button`)?.focus();
  }, [found, table]);
  // Undo of a removed game row whose lines were kept as your own: the copies go, and this says so.
  const [undoneCopies, setUndoneCopies] = useState(0);
  if (!spec) return null;
  const words = listWords(component, spec);
  const names = ownNamesIn(view.context);
  const change = isTweak(component);
  // A presentation of a new item's only (a new civilization's names): a change keeps the rows editor.
  const present = spec.presentNewOnly && change ? undefined : spec.present;
  const edit = component.lists?.[table];
  const removed = edit?.removed ?? [];
  // A change to a list the app has no copy of the game's rows of says what an added row does instead.
  const known = !change || baseChildColumns(table) !== undefined;
  const kept = known ? view.keptRows(table) : [];
  const gameWords = leaderLines.result?.found ? leaderLines.result.lines : undefined;
  // Kept rows that give nothing (a game leader's rows whose words the game lacks) are left out: removing one changes nothing.
  const quiet = spec.keptQuiet ? kept.filter((r) => spec.keptQuiet!(r)) : [];
  const missing = leaderLines.result && !leaderLines.result.found ? leaderLines.result : null;
  const listed = shownOnce(quiet.length ? kept.filter((r) => !quiet.includes(r)) : kept);
  // Keep one of a removed row's words as a row of the item's own (spec `keptWords`, `ownRow`), and focus the next button.
  const keepWords = (row: ChildRow, words: string, from: HTMLElement) => {
    if (!spec.ownRow) return;
    const added = edit?.added ?? [];
    // The button goes once its line is kept: focus moves to the row's next "Keep as my line", else its Undo.
    const li = from.closest<HTMLElement>('[data-kept-row]');
    onChildRows(withChildEdit(component.lists, table, { ...(edit ?? {}), added: [...added, spec.ownRow(row, words)] }));
    setTimeout(() => (li?.querySelector<HTMLElement>('.fc-kept-words button') ?? li?.querySelector<HTMLElement>('button:not(.rj-help)'))?.focus(), 0);
  };
  const ownName = (row: ChildRow) => (Object.values(row).includes(OWN_NAME) ? ` (${quotedName(component.name)})` : '');
  const listLabel = label ?? words.label;
  // Remove also takes out the item's change to that row (the line's "changed below"), kept for Undo.
  const removeRow = (row: ChildRow) => {
    setUndoneCopies(0);
    onChildRows(withChildEdit(component.lists, table, editRemovingRow(component, spec, row)));
  };
  // Undo brings the game's row back; the lines of it kept as your own would then be in the pool twice, so they go.
  const undoRow = (row: ChildRow) => {
    let next = editUndoingRemove(component, spec, row);
    const copies = spec.ownRow ? (spec.keptWords?.(row, gameWords) ?? []).map((w) => spec.ownRow!(row, w)) : [];
    const before = next.added?.length ?? 0;
    if (copies.length) next = { ...next, added: (next.added ?? []).filter((a) => !copies.some((c) => sameChildKey(spec, a, c))) };
    setUndoneCopies(before - (next.added?.length ?? 0));
    onChildRows(withChildEdit(component.lists, table, next));
  };
  // A list whose order the game reads: one list of what it ends with, in that order, then what was taken out.
  const added = (edit?.added ?? []).filter((r) => Object.values(r).some((v) => v !== undefined && v !== ''));
  const isGone = (r: ChildRow) => removed.some((k) => sameChildKey(spec, r, k)) && !added.some((a) => sameChildKey(spec, a, r));
  // A box of names holds its order by line: with nothing kept, there is no other order to set.
  const ends = !hidden && spec.ordered && !(present === 'names' && kept.length === 0)
    ? shownOnce(inOrder(spec, [...kept.filter((r) => ![...removed, ...added].some((g) => sameChildKey(spec, r, g))), ...added], edit?.order)) : [];
  const keptOf = (r: ChildRow) => listed.find((k) => sameChildKey(spec, k, r));
  const rows = ends.length > 1 ? [...ends.map((r) => keptOf(r) ?? r), ...listed.filter(isGone)] : listed;
  // The row moves to the top and its button goes: focus follows the row, so the keyboard user is where it went.
  const makeFirst = (row: ChildRow) => {
    onChildRows(withChildEdit(component.lists, table, { ...(edit ?? {}), order: orderWithFirst(spec, ends, row) }));
    focusWhenDrawn(`.editor [data-fields="${table}.order"] li:first-child`);
  };
  // Where the rows stand in the game's order, a removed one goes to the end and one put back returns: focus follows its button.
  const followRow = (row: ChildRow) => {
    if (spec.ordered) focusWhenDrawn(`.editor [data-field="${table}"] [data-kept-at="${listed.indexOf(row)}"] > .rj-row-actions > :last-child`);
  };
  const keyWords = spec.key.map((k) => spec.columns.find((c) => c.column === k)?.label.toLowerCase() ?? k).join(' and ');
  // Change: the row is copied below with the same key, which replaces the kept row, and its first value box takes
  // focus, so a number can be typed at once.
  const valueColumn = spec.columns.find((c) => !spec.key.includes(c.column));
  const changeRow = (row: ChildRow) => {
    const added = edit?.added ?? [];
    let at = added.findIndex((a) => sameChildKey(spec, a, row));
    if (at < 0) {
      at = added.length;
      onChildRows(withChildEdit(component.lists, table, { ...(edit ?? {}), added: [...added, { ...row }] }));
    }
    focusRowBox(table, at, valueColumn?.label);
  };
  // Whose rows a change keeps, for "… has none": the game's row, as this mod's earlier changes leave it.
  const owner = () => {
    // No game row chosen yet: nothing to say it has or lacks.
    if (!isTweak(component) || !component.row.existing) return '';
    const earlier = changesBefore(project, component).some((c) => c.lists?.[table]);
    return `The game’s ${tweakRowName(component.area, component.row.existing)}${earlier ? ', as this mod’s earlier changes leave it,' : ''}`;
  };
  // A two-way list: the rows other items of this mod write here through their mirror, shown, not edited here.
  const prefix = normalizeTypePrefix(project?.properties.typePrefix);
  const mirrored =
    spec.twoWay && project && view.ownType ? mirroredRowsFrom(spec, project.components, view.ownType, listParentOf(spec, prefix)).filter((m) => m.by.id !== component.id) : [];
  const hasAdded = (edit?.added?.length ?? 0) > 0;
  return (
    <Field compound label={listLabel} fieldKey={table} hint={`${hidden ?? hint ?? words.hint ?? ''} (Modders: ${table})`.trim()}>
      {!hidden && <BulkLists key={`${component.id}:${table}:${view.ownType}`} spec={spec} view={view} kept={kept} edit={edit} onChange={onPresented} />}
      {hidden ? (
        // Shown, not changed here: how many rows it keeps, in words (their own names are the game's sound files).
        <p className="rj-note"><Terms>{keptWords(kept.length, view.mode === 'new' ? baseWords(component) : undefined)}</Terms></p>
      ) : present === 'yieldGrid' || present === 'promotions' || present === 'flavours' || present === 'checklist' ? null /* the presentation shows what it keeps: "Keep (N)", or its own ticks */ : !known ? (
        <p className="rj-note"><Terms>An entry added below with the same {keyWords} replaces the game’s own.</Terms></p>
      ) : rows.length === 0 ? (
        change && owner() && <p className="rj-note"><Terms>{owner()} has none{quiet.length ? ' that the game gives words for' : ''}.</Terms></p>
      ) : (
        <div className="fc-row-order" data-fields={ends.length > 1 ? `${table}.order` : undefined}>
        {ends.length > 1 && <p className="rj-note"><Terms>
          In the order the game reads them ({spec.ordered!.why}). If you make one first, 5CAM writes the whole list again, and
          anything another mod added to it before yours is lost.</Terms></p>}
        <ul className="fc-game-rows rj-rows">
          {rows.map((row, i) => {
            const isKept = listed.includes(row);
            const isRemoved = removed.some((k) => sameChildKey(spec, row, k));
            const replaced = (edit?.added ?? []).some((a) => sameChildKey(spec, a, row));
            const text = `${describeChildRow(spec, row, names)}${ownName(row)}`;
            // Two rows may differ only in what their words leave out: their buttons' names say which line they are on.
            const twice = rows.filter((r) => `${describeChildRow(spec, r, names)}${ownName(r)}` === text).length > 1;
            const words = spec.keptWords?.(row, gameWords) ?? [];
            const own = (w: string) => (edit?.added ?? []).some((a) => spec.ownRow && sameChildKey(spec, a, spec.ownRow(row, w)));
            const named = twice ? `${text} (entry ${i + 1})` : text;
            return (
              <li key={ends.length > 1 ? `${i}:${text}` : i} className="rj-row" data-kept-row={isKept || undefined} data-kept-at={isKept ? listed.indexOf(row) : undefined} tabIndex={ends.length > 1 ? -1 : undefined}>
                <span className="rj-grow">
                  {isRemoved ? <s>{text}</s> : <span>{text}</span>}
                  {replaced && <span className="rj-note"> <Terms>{isKept ? '(changed below)' : '(added below)'}</Terms></span>}
                  {ends.length > 1 && i === 0 && <span className="rj-note"> <Terms>(first)</Terms></span>}
                </span>{' '}
                <span className="rj-row-actions">
                  {i > 0 && i < ends.length && (
                    <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Make ${named} first`} onClick={() => makeFirst(ends[i]!)}>
                      Make it first
                    </button>
                  )}
                  {/* A list of names only (the Palace, Agriculture) has nothing to change: Remove, then add another. */}
                  {!isRemoved && !replaced && valueColumn && !NO_CHANGE.has(table) && (
                    <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Change ${named} in ${listLabel}`} onClick={() => changeRow(row)}>
                      Change
                    </button>
                  )}
                  {/* One button whose words change, so focus stays on it after Remove or Undo. */}
                  {isKept && <button
                    type="button"
                    className={(!isRemoved && !replaced && valueColumn && !NO_CHANGE.has(table)) || (i > 0 && i < ends.length) ? 'rj-btn rj-secondary rj-small fc-apart' : 'rj-btn rj-secondary rj-small'}
                    aria-label={isRemoved ? `Undo removing ${named} from ${listLabel}` : `Remove ${named} from ${listLabel}`}
                    onClick={() => {
                      (isRemoved ? undoRow : removeRow)(row);
                      followRow(row);
                    }}
                  >
                    {isRemoved ? 'Undo' : 'Remove'}
                  </button>}
                </span>
                {/* The words the row gives (a game leader's lines), each kept as a line of your own once the row is removed. */}
                {words.length > 0 && (
                  <ul className="fc-kept-words">
                    {words.map((w, j) => (
                      <li key={j}>
                        {isRemoved && !own(w) ? <s>{lineWords(w)}</s> : <span>{lineWords(w)}</span>}
                        {isRemoved && spec.ownRow && (
                          own(w) ? (
                            <span className="rj-note"> <Terms>(kept as your line, below)</Terms></span>
                          ) : (
                            <>
                              {' '}
                              {/* Named by its row and its place in it: the same words may be in two situations, and a cut quote may repeat. */}
                              <button
                                type="button"
                                className="rj-btn rj-secondary rj-small"
                                aria-label={`Keep line ${j + 1} of ${named}, ${lineWords(w)}, as a line of your own, in ${listLabel}`}
                                onClick={(e) => keepWords(row, w, e.currentTarget)}
                              >
                                Keep as my line
                              </button>
                            </>
                          )
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        </div>
      )}
      {/* The game's words on their way, or not found: its rows are counted, not quoted, and it can be looked for again. */}
      {!hidden && spec.keptWords && listed.length > 0 && (
        <p className="rj-note" data-no-game-words={missing ? true : undefined}>
          <Terms><span role="status">
            {missing ? noGameWords(missing.why, leaderLines.same) : leaderLines.loading && !leaderLines.result ? READING_GAME_WORDS : ''}
          </span>{' '}
          {/* Keep the action outside the live text and in place while the game is checked again. */}
          {missing && canLookAgain(missing.why) && <button
            type="button"
            className="rj-btn rj-secondary rj-small"
            aria-busy={leaderLines.loading}
            onClick={() => {
              lookedAgain.current = true;
              leaderLines.again();
            }}
          >
            {leaderLines.loading ? 'Looking…' : 'Look again'}
          </button>}</Terms>
        </p>
      )}
      {spec.keptWords && (
        <p className="rj-note" role="status">
          {undoneCopies > 0 && <>Your kept {undoneCopies === 1 ? 'copy of a line was' : `copies of ${undoneCopies} lines were`} removed, since the game’s lines are back.</>}
        </p>
      )}
      {!hidden && quiet.length > 0 && (
        <p className="rj-note">
          <Terms>{quiet.length === 1 ? 'One more entry of the game’s gives' : `${quiet.length} more entries of the game’s give`} no words (the game has no text for {quiet.length === 1 ? 'it' : 'them'}), so {quiet.length === 1 ? 'it is' : 'they are'} not listed: removing {quiet.length === 1 ? 'it' : 'them'} would change nothing.</Terms>
        </p>
      )}
      {!hidden && present ? (
        <>
          <Presentation
            spec={spec}
            edit={edit}
            kept={kept}
            listLabel={listLabel}
            baseName={change || !view.keptFrom(table) ? undefined : baseWords(component)}
            ownType={view.ownType}
            startsEmpty={!copiesBaseList(component, table)}
            whose={change ? owner() : baseWords(component) ? `${baseWords(component)}` : undefined}
            onChange={onPresented}
          />
          {/* Rows it cannot draw (a blank, an unknown name), each with Remove. */}
          <StrayRows
            spec={spec}
            edit={edit}
            kept={kept}
            listLabel={listLabel}
            baseName={change || !view.keptFrom(table) ? undefined : baseWords(component)}
            ownType={view.ownType}
            whose={change ? owner() : baseWords(component) ? `${baseWords(component)}` : undefined}
            onChange={onPresented}
          />
        </>
      ) : (!hidden || hasAdded) && (
        <ChildRowsEditor
          table={table}
          value={edit}
          existing={kept}
          onChange={(next) => onChildRows(withChildEdit(component.lists, table, next))}
          addLabel={addLabel ?? spec.add ?? 'Add an entry'}
          listLabel={listLabel}
          canAdd={!hidden}
          ownType={view.ownType}
          names={names}
        />
      )}
      {!hidden && spec.suggest && <SuggestedRows component={component} spec={spec} kept={kept} onChange={onChildRows} />}
      <OtherSideNotes component={component} table={table} />
      {mirrored.map((m) => (
        <p key={`${m.by.id}:${describeMirroredRow(spec, m)}`} className="rj-note" data-mirrored={table}>
          Also here, set by {quotedName(m.by.name)}: {describeMirroredRow(spec, m)}. Change it there.
        </p>
      ))}
    </Field>
  );
}

/**
 * The rows this mod's items on the other side of a shared game table write for this item (src/core/schema/listTables.ts,
 * sharedLists.ts): a promotion's unit types seen from a unit type, a reward's difficulty levels seen from a level. They are
 * in the game, so they are shown, read only, each naming the item that writes it, where it is changed.
 */
export function OtherSideNotes({ component, table }: { component: ModComponent; table: string }) {
  const project = useAppState().state.project ?? undefined;
  const view = useItemView(component);
  const spec = childTableSpec(table);
  if (!spec || !partnerList(table) || !project) return null;
  const others = otherSideRows(table, view.ownType, project, normalizeTypePrefix(project.properties.typePrefix), component);
  if (others.length === 0) return null;
  return (
    <ul className="fc-game-rows" data-other-side={table}>
      {others.map((o) => {
        const name = o.by.name.trim() || 'Unnamed';
        // The row names the item that writes it: a new item of this mod by its name, a game row in the list's words.
        const what = isTweak(o.by) ? describeChildRow(spec, o.row, ownNamesIn(view.context)) : `${quotedName(name)} (this mod)`;
        return (
          <li key={`${o.by.id}:${o.how}`} className="rj-note">
            {o.how === 'adds' ? `Also here: ${what}, from ${quotedName(name)}’s own list.` : `Removed: ${what}, by ${quotedName(name)}.`} Change it there.
          </li>
        );
      })}
    </ul>
  );
}

/** The control a list's spec names (`present`): ./ListPresentations.tsx. Drawn again only when what it shows changes. */
const Presentation = memo(
  PresentationOf,
  (a, b) =>
    a.spec === b.spec &&
    a.edit === b.edit &&
    a.onChange === b.onChange &&
    a.listLabel === b.listLabel &&
    a.baseName === b.baseName &&
    a.startsEmpty === b.startsEmpty &&
    a.whose === b.whose &&
    a.ownType === b.ownType &&
    (a.kept === b.kept || JSON.stringify(a.kept) === JSON.stringify(b.kept))
);

function PresentationOf(props: PresentationProps) {
  switch (props.spec.present) {
    case 'yieldGrid':
      return <YieldGridList {...props} />;
    case 'promotions':
      return <PromotionsList {...props} />;
    case 'pickList':
      return <PickList {...props} />;
    case 'flavours':
      return <FlavoursList {...props} />;
    case 'checklist':
      return <ChecklistList {...props} />;
    case 'names':
      return <NamesList {...props} />;
    case 'oneChoice':
      return <OneChoiceList {...props} />;
    case 'lines':
      return <LinesList {...props} />;
    default:
      return null;
  }
}

/**
 * How many rows an item changes in a list: the kept rows it removes, and the rows it adds that are new or differ
 * from the kept row with their key (a row just copied by Change, still the same, changes nothing yet).
 */
export function rowsChanged(component: ModComponent, table: string, kept: readonly ChildRow[] = []): number {
  const spec = childTableSpec(table);
  const edit = component.lists?.[table];
  if (!spec) return (edit?.added?.length ?? 0) + (edit?.removed?.length ?? 0);
  const same = (a: ChildRow, b: ChildRow) => spec.columns.every((c) => String(a[c.column] ?? '') === String(b[c.column] ?? ''));
  const added = (edit?.added ?? []).filter((a) => {
    const k = kept.find((r) => sameChildKey(spec, r, a));
    return !k || !same(a, k);
  });
  return added.length + (edit?.removed?.length ?? 0);
}

/** "It keeps 3 from the Ancient era." (or "none"), for a list shown but not changed. */
function keptWords(n: number, from: string | undefined): string {
  const what = n === 0 ? 'none' : n === 1 ? '1 entry' : `${n} entries`;
  return from ? `It keeps ${what} from ${from}.` : `It keeps ${what}.`;
}

/** The item a new one is based on, in words, for "It keeps … from …". */
function baseWords(component: ModComponent): string | undefined {
  const source = componentSourceType(component);
  if (!source || isTweak(component) || !TWEAK_TARGETS.some((t) => t.target === kindOf(component))) return undefined;
  return tweakRowName(kindOf(component) as TweakTarget, source);
}

/**
 * The one fold of lists: titled by the placement's fold words, "N set" counting
 * the rows the item adds or removes in them, open when it changes or keeps a
 * row there. The "Its other lists" fold of a change starts closed and shows the
 * lists the game's row has rows in (or this change edits), and the rest one at a
 * time from "Show another list".
 */
function ListFold({ component, summary, tables, children }: { component: ModComponent; summary: string; tables: string[]; children: (table: string) => ReactNode }) {
  const view = useItemView(component);
  const count = tables.reduce((n, t) => n + rowsChanged(component, t, view.keptRows(t)), 0);
  const others = summary === OTHER_LISTS;
  const keeps = !others && tables.some((t) => view.keptRows(t).length > 0);
  const key = isTweak(component) ? `tweak:${component.area}:${summary}` : `${component.id}:${summary}`;
  return (
    <div data-fields={tables.join(' ')}>
      <LazyDisclosure summary={summary} rememberKey={key} count={count} defaultOpen={!others && (count > 0 || keeps)}>
        {() => (others ? <OtherLists component={component} tables={tables} field={children} /> : <>{tables.map((t) => <Fragment key={t}>{children(t)}</Fragment>)}</>)}
      </LazyDisclosure>
    </div>
  );
}

/**
 * The lists of the "Its other lists" fold: those the game's row has rows in, this change edits, or a problem is about, each
 * as its own list; the others one at a time from "Show another list", as a new item's "What it keeps" lists what it keeps and
 * adds a list once a row is added.
 */
function OtherLists({ component, tables, field }: { component: ModComponent; tables: string[]; field: (table: string) => ReactNode }) {
  const [shown, setShown] = useState<string[]>([]);
  const view = useItemView(component);
  // A list a problem is about shows, empty as it is: its "Go to" leads there, and its words ask for a row.
  const { issues } = useAnalysis();
  const asked = new Set(issues.filter((i) => i.componentId === component.id && i.field).map((i) => i.field!.split('#')[0]!));
  const has = (table: string) => asked.has(table) || view.keptRows(table).length > 0 || (component.lists?.[table]?.added?.length ?? 0) + (component.lists?.[table]?.removed?.length ?? 0) > 0 || shown.includes(table);
  const here = tables.filter(has);
  const rest = tables.filter((t) => !has(t));
  const label = (table: string) => {
    const spec = childTableSpec(table);
    return spec ? listWords(component, spec).label : table;
  };
  const whose = isTweak(component) ? `The game’s ${tweakRowName(component.area, component.row.existing)}` : 'It';
  return (
    <>
      {here.length === 0 && <p className="rj-note"><Terms>{whose} has none of these lists.</Terms></p>}
      {here.map((t) => (
        <Fragment key={t}>{field(t)}</Fragment>
      ))}
      {rest.length > 0 && (
        <Field label="Show another list" fieldKey="otherLists" hint="Lists that are empty for this item in the game. Choose one to add entries to it.">
          <Select
            value=""
            allowEmpty="Choose a list…"
            options={rest.map((t) => ({ value: t, label: label(t) })).sort((a, b) => a.label.localeCompare(b.label))}
            onChange={(t) => {
              if (t) setShown([...shown, t]);
            }}
          />
        </Field>
      )}
    </>
  );
}

/** What draws a list placed with `own`: the editor's control, or `null` when it is not shown now. Keyed by table. */
export type ListSlots = Partial<Record<string, (() => ReactNode) | null>>;

interface PlacedListsProps {
  component: ModComponent;
  /** The kind (new) or change area (change) whose placement to read. */
  area: string;
  mode: PlaceMode;
  tab: string;
  /**
   * Only the lists of this fold or part, unfolded (the editor's own fold or
   * heading holds them with its boxes). Absent: every list of the tab, those
   * naming a fold folded together where the first of them is.
   */
  part?: string | undefined;
  /** The editor's own controls, for lists placed with `own`; a list without a slot is drawn by the list field. */
  slots?: ListSlots | undefined;
  onChildRows: (rows: ChildRows | undefined) => void;
}

/** The lists the placement puts on a tab (or in one fold or part of it), in its order. */
export function PlacedLists({ component, area, mode, tab, part, slots, onChildRows }: PlacedListsProps) {
  const places = listsOn(area, mode, tab, part);
  const one = (p: ListPlace): ReactNode => {
    const slot = slots?.[p.table];
    if (slot === null) return null;
    if (slot) return slot();
    // A list drawn by a control of the editor's own that the editor did not supply is a wiring mistake: say so.
    if (p.own) return <p className="rj-notice rj-warn fc-missing-slot">No control for {p.table} ({p.own}).</p>;
    return <ListField component={component} table={p.table} onChildRows={onChildRows} hidden={p.hidden} />;
  };
  const out: ReactNode[] = [];
  const folded = new Set<string>();
  for (const p of places) {
    // A list in a part of the tab is drawn where the editor asks for that part (under its heading, beside its boxes).
    if (part === undefined && p.part) continue;
    if (part === undefined && p.fold) {
      if (folded.has(p.fold)) continue;
      folded.add(p.fold);
      const inFold = places.filter((q) => q.fold === p.fold);
      out.push(
        <ListFold key={`fold:${p.fold}`} component={component} summary={p.fold} tables={inFold.map((q) => q.table)}>
          {(t) => one(inFold.find((q) => q.table === t)!)}
        </ListFold>
      );
    } else out.push(<Fragment key={p.table}>{one(p)}</Fragment>);
  }
  return <>{out}</>;
}

/** The memory of "Use these" for a list, one per table. */
const USE_UNDO = new Map<string, symbol>();
const useUndoKey = (table: string) => USE_UNDO.get(table) ?? USE_UNDO.set(table, Symbol(`usual entries of ${table}`)).get(table)!;

/**
 * A list's usual rows for an item like this one (the spec's `suggest`), with
 * "Use these": its rows replace this item's own edit of the list, and every
 * other row it keeps or ends with is removed. Hidden once the list already
 * holds them; rows of the item's own it replaced can be put back until the list
 * is changed again.
 */
function SuggestedRows({ component, spec, kept, onChange }: { component: ModComponent; spec: ChildTableSpec; kept: readonly ChildRow[]; onChange: (rows: ChildRows | undefined) => void }) {
  const project = useAppState().state.project ?? undefined;
  const prefix = normalizeTypePrefix(project?.properties.typePrefix);
  const [undo, remember] = useChoiceUndo<{ was: ChildRowsEdit; now: ChildRowsEdit | undefined; rows: number }>(useUndoKey(spec.table));
  const offer = spec.suggest?.({ component, project, prefix });
  const edit = component.lists?.[spec.table];
  const own = edit?.added ?? [];
  const use = () => {
    if (!offer) return;
    // The item's own added rows simply go; a row it keeps, changed here or not, and one written by others are removed by key.
    const others = [...kept, ...offer.ends.filter((r) => !own.some((a) => sameChildKey(spec, a, r)))];
    const removed = others
      .filter((r, i) => !offer.rows.some((u) => sameChildKey(spec, r, u)) && others.findIndex((o) => sameChildKey(spec, o, r)) === i)
      .map((r) => childRowKey(spec, r) as ChildRow);
    const added = keepingOtherColumns(spec, own, offer.rows.map((r) => ({ ...r })));
    const lists = withChildEdit(component.lists, spec.table, { added, ...(removed.length ? { removed } : {}) });
    remember(edit && listHoldsSomething(edit) ? { was: edit, now: lists?.[spec.table], rows: own.length } : null);
    onChange(lists);
    // The button goes once the list holds them: focus goes to the first of the rows it wrote.
    focusRowBox(spec.table, 0, undefined);
  };
  return (
    <>
      {offer && (
        <p className="rj-note">
          <Terms>{offer.words} {offer.rows.map((r) => describeChildRow(spec, r)).join(', ')}.{' '}
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={use}>
            Use these
          </button></Terms>
        </p>
      )}
      <UndoNote
        said={
          undo && undo.now === edit
            ? undo.rows ? `${plural(undo.rows, 'entry', 'entries')} of your own ${undo.rows === 1 ? 'was' : 'were'} replaced.` : 'What you had changed in this list was replaced.'
            : undefined
        }
        button="Undo: put back the entries"
        onUndo={() => {
          focusRowBox(spec.table, 0, undefined);
          onChange({ ...(component.lists ?? {}), [spec.table]: undo!.was });
          remember(null);
        }}
      />
    </>
  );
}

/**
 * Focus a box of row `at` of a table's rows editor once it is drawn: the box
 * labelled `label` ("How much, row 3"), else the row's first box.
 */
function focusRowBox(table: string, at: number, label: string | undefined, tries = 12): void {
  setTimeout(() => {
    const row = document.querySelector(`.editor [data-field="${table}#${at}"]`);
    const box = (label && row?.querySelector<HTMLElement>(`[aria-label^="${label}, entry ${at + 1} of "]`)) || row?.querySelector<HTMLElement>('input, select, textarea');
    if (box) {
      box.focus();
      box.scrollIntoView?.({ block: 'nearest' });
    } else if (tries > 0) focusRowBox(table, at, label, tries - 1);
  }, 0);
}

/** Focus the element `selector` finds once it is drawn (tried for a few frames). */
function focusWhenDrawn(selector: string, tries = 12): void {
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) el.focus();
    else if (tries > 0) focusWhenDrawn(selector, tries - 1);
  }, 0);
}
