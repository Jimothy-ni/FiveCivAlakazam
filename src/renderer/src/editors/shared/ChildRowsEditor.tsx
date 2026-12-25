/**
 * Edits the rows a component adds to one child table
 * (`childRows[table].added`), as a list that repeats one form: one item per added row, one
 * control per column of the table's spec (a picker for a Type, a number box,
 * Yes/No for a flag, a box for words), and an add button after the last. Up to three
 * columns each row is one compact line; with more, each row is a box of
 * labelled fields (a theming bonus has twelve). The whole list is keyed by the
 * table name, so a problem's "Go to" lands here.
 *
 * Rows the component removes (`removed`) are kept as they are: they are shown
 * and undone with the rows it keeps, by the one list field (./ListField.tsx),
 * which wraps this editor. {@link withChildEdit} replaces one table's edit.
 */

import { choiceLabel } from '../../../../core/schema/childTables';
import type { ChildRow, ChildRowsEdit, ModComponent } from '../../../../core/types';
import { childTableSpec, describeChildRow, numberKeyColumn, sameChildKey, type ChildColumnSpec, type ChildTableSpec, type TypeNames } from '../../../../core/schema/childTables';
import { Fragment, useEffect, useLayoutEffect, useRef, type FocusEvent } from 'react';
import { Field, NumberInput, RemoveButton, Select, TextInput, type SelectOption } from '../../ui';
import type { OptionGroup } from '../../../../core/schema/catalog';
import { heldRows, setHeld, useOwnChoiceOptions, useTechOptions } from './widgets';
import { MakeNew } from './MakeNew';
import { madeSource } from '../../../../core/schema/tableFields/types';
import { Terms } from '../../terms';

const YES_NO = [
  { value: '1', label: 'Yes' },
  { value: '0', label: 'No' },
];

/** A new row: the first key column left for the user to pick, numbers at 0 (or the least that does something, a free unit's 1), flags at No. */
function emptyRow(spec: ChildTableSpec): ChildRow {
  const row: ChildRow = {};
  for (const c of spec.columns) {
    // A picker with one choice (Gold, of the ways of paying a purchase): chosen already.
    const only = c.kind === 'ref' && !c.ref?.techs && !c.ref?.groups?.length && !c.ref?.own?.length && c.ref?.options?.length === 1 ? c.ref.options[0]!.value : undefined;
    if (only) row[c.column] = only;
    else if (c.kind === 'number' || c.kind === 'percent') row[c.column] = c.min !== undefined && c.min > 0 ? Math.round(c.min * (c.scale ?? 1)) : 0;
    else if (c.kind === 'flag') row[c.column] = 0;
  }
  return row;
}

/** What a picker of a list's Type column offers: its choices (every technology for one of technologies), and this mod's own under "This mod". */
export function useColumnOptions(col: ChildColumnSpec | undefined): { options: SelectOption[]; groups: OptionGroup[] } {
  const techs = useTechOptions();
  const own = useOwnChoiceOptions(col?.ref);
  const options = col?.ref?.techs ? techs : (col?.ref?.options ?? []);
  const groups = [...(col?.ref?.groups ?? []), ...(own.length ? [{ label: 'This mod', options: own }] : [])];
  return { options, groups };
}

/** One control for one column of one row. */
function CellControl({
  col,
  value,
  onChange,
  rowLabel,
  exclude,
}: {
  col: ChildColumnSpec;
  value: string | number | undefined;
  onChange: (v: string | number | undefined) => void;
  rowLabel: string;
  /** Values this cell does not offer (a two-way list's own item and the rows it already has), unless it holds one. */
  exclude?: ReadonlySet<string> | undefined;
}) {
  const all = useColumnOptions(col);
  const keep = (o: { value: string }) => !exclude?.has(o.value) || o.value === String(value ?? '');
  const options = exclude ? all.options.filter(keep) : all.options;
  const groups = exclude ? all.groups.map((g) => ({ ...g, options: g.options.filter(keep) })).filter((g) => g.options.length > 0) : all.groups;
  const label = `${col.label}, ${rowLabel}`;
  switch (col.kind) {
    case 'ref': {
      const current = value === undefined ? '' : String(value);
      const known = [...options, ...groups.flatMap((g) => g.options)].some((o) => o.value === current);
      // A value the picker leaves out but the game has (`limit`: Population, of the ways of paying) is named in its words.
      const kept = current && !known ? [{ value: current, label: (col.limit ? choiceLabel(col.limit.of, current) : undefined) ?? current }] : [];
      return <Select label={label} value={current} options={[...kept, ...options]} groups={groups.length ? groups : undefined} allowEmpty="Choose…" onChange={(v) => onChange(v || undefined)} />;
    }
    case 'flag':
      return <Select label={label} value={value === undefined ? '0' : String(Number(value) ? 1 : 0)} options={YES_NO} onChange={(v) => onChange(Number(v))} />;
    case 'number':
    case 'percent': {
      const scale = col.scale ?? 1;
      return (
        <NumberInput
          label={col.kind === 'percent' ? `${label} (%)` : label}
          value={value === undefined || value === '' ? null : Number(value) / scale}
          integer={scale === 1}
          {...(col.gameDefault === undefined ? {} : { allowEmpty: true, placeholder: `Empty: ${col.gameDefault}` })}
          onChange={(v) => onChange(v === null ? undefined : Math.round(v * scale))}
        />
      );
    }
    case 'text':
    case 'words':
      return <TextInput label={label} value={value === undefined ? '' : String(value)} onChange={(v) => onChange(v.trim() ? v : undefined)} />;
  }
}

interface ChildRowsEditorProps {
  /** The child table: 'Building_YieldModifiers'. */
  table: string;
  /** The component's edit of that table (`component.lists?.[table]`). */
  value: ChildRowsEdit | undefined;
  /** The new edit; an edit with no rows left is passed as undefined. */
  onChange: (edit: ChildRowsEdit | undefined) => void;
  /** The words of the add button; "Add a row" by default. */
  addLabel?: string | undefined;
  /** Rows the item already has (the game's, for a tweak): an added row with the same key says which one it changes. */
  existing?: readonly ChildRow[] | undefined;
  /** The list's words, for the names of its controls ("Add a yield to Yields from buildings"); the spec's label by default. */
  listLabel?: string | undefined;
  /** False for a list shown but not edited: its rows can be removed, none added. */
  canAdd?: boolean | undefined;
  /** The item's own game name: a two-way list never offers it, nor a value another row or a kept row already has. */
  ownType?: string | undefined;
  /** This mod's own items by their names, for words about a row that names one. */
  names?: TypeNames | undefined;
}

/** More columns than this and each row is a box of labelled fields (rj-repeat, boxed), not one compact line. */
const COMPACT_MAX = 3;

/** The rows a component adds to one child table. */
export function ChildRowsEditor({ table, value, onChange, addLabel, existing, listLabel, canAdd = true, ownType, names }: ChildRowsEditorProps) {
  const spec = childTableSpec(table);
  const addRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Where focus goes after the next render: a box of a new row (its place in the row), or after a Remove.
  const focusNext = useRef<{ row: number; what: 'remove' | number } | 'add' | null>(null);
  const rows = value?.added ?? [];
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    if (next === 'add') {
      addRef.current?.focus();
      return;
    }
    const item = listRef.current?.querySelector<HTMLElement>(`[data-field="${table}#${next.row}"]`);
    const target = typeof next.what === 'number' ? item?.querySelectorAll<HTMLElement>('input, select, textarea')[next.what] : item?.querySelector<HTMLElement>('button[aria-label^="Remove"]');
    (target ?? addRef.current)?.focus();
  });
  // Nothing held once the list is gone (another item opened).
  useEffect(() => () => {
    for (const k of [...heldRows]) if (k.startsWith(`${table}#`)) setHeld(k, false);
  }, [table]);
  if (!spec) return null;
  const removed = value?.removed ?? [];
  const commit = (added: ChildRow[]) => onChange(added.length || removed.length ? { ...(added.length ? { added } : {}), ...(removed.length ? { removed } : {}) } : undefined);
  const setCell = (i: number, column: string, v: string | number | undefined) =>
    commit(
      rows.map((r, idx) => {
        if (idx !== i) return r;
        const next = { ...r };
        if (v === undefined) delete next[column];
        else next[column] = v;
        return next;
      })
    );
  const add = () => {
    focusNext.current = { row: rows.length, what: 0 };
    setHeld(`${table}#${rows.length}`, true);
    const row = emptyRow(spec);
    // "Add a place" must append. Starting at the minimum (1) silently replaces a kept slot.
    // Start with the last slot's roles and position. Its "Needed" flag stays off for a new slot.
    if (spec.place) {
      const place = spec.place;
      let last = 0;
      let template: ChildRow | undefined;
      for (const r of [...(existing ?? []), ...rows]) {
        const n = Number(r[place]);
        if (Number.isSafeInteger(n) && n > 0 && n >= last) {
          last = n;
          template = r;
        }
      }
      row[place] = last + 1;
      for (const col of spec.columns) {
        const v = template?.[col.column];
        if (col.kind === 'ref' && v !== undefined) row[col.column] = v;
      }
    }
    commit([...rows, row]);
  };
  const removeRow = (i: number) => {
    // The rows after it move up a place: what was held moves with them.
    for (let n = i; n < rows.length; n++) setHeld(`${table}#${n}`, heldRows.has(`${table}#${n + 1}`));
    const left = rows.length - 1;
    // A Remove that takes the last row's buttons away sends focus to the row above, or to the add button.
    if (left === 0) focusNext.current = 'add';
    else if (i === left) focusNext.current = { row: i - 1, what: 'remove' };
    commit(rows.filter((_, idx) => idx !== i));
  };
  /** A new item of this mod in a row: the last row, if it waits for one, else a new one; what is still to choose there takes focus. */
  const madeColumn = spec.make && spec.columns.find((c) => madeSource(c.ref, spec.make!));
  const give = (type: string): { filled: boolean } => {
    const column = madeColumn!.column;
    const last = rows.at(-1);
    const filled = !!last && !last[column];
    const row = { ...(filled ? last : emptyRow(spec)), [column]: type };
    const at = filled ? rows.length - 1 : rows.length;
    const open = spec.columns.findIndex((c) => c.kind === 'ref' && !row[c.column]);
    if (open >= 0) {
      setHeld(`${table}#${at}`, true);
      focusNext.current = { row: at, what: open };
    }
    commit([...rows.slice(0, at), row]);
    return { filled };
  };
  const takeBack = (type: string, { filled }: { filled: boolean }) => {
    const column = madeColumn!.column;
    commit(filled ? rows.map((r) => (r[column] === type ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== column)) : r)) : rows.filter((r) => r[column] !== type));
  };
  const leave = (i: number) => (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(`${table}#${i}`, false);
  };
  const compact = spec.columns.length <= COMPACT_MAX;
  // A two-way list (an encyclopedia page's related pages): its column never offers the item itself, nor a value
  // another row or a kept row already holds (one would be twice, the other a row naming itself).
  const twoWay = spec.twoWay?.column;
  const taken = (i: number): ReadonlySet<string> | undefined =>
    twoWay
      ? new Set([...(ownType ? [ownType] : []), ...rows.filter((_, j) => j !== i).map((r) => String(r[twoWay] ?? '')), ...(existing ?? []).map((r) => String(r[twoWay] ?? ''))].filter(Boolean))
      : undefined;
  // A control's name says which list it is in, so two lists on one tab never share a name.
  const listWords = listLabel ?? spec.label;
  const rowWords = (i: number) => `entry ${i + 1} of ${listWords}`;
  const changes = (row: ChildRow): string | undefined => {
    if (!existing || spec.key.some((k) => !numberKeyColumn(spec, k) && (row[k] === undefined || row[k] === ''))) return undefined;
    const match = existing.find((e) => sameChildKey(spec, e, row));
    return match ? `This changes “${describeChildRow(spec, match, names)}”.` : undefined;
  };
  return (
    <div
      ref={listRef}
      className={compact ? 'rj-repeat rj-compact' : 'rj-repeat'}
      data-field={table}
      data-child-table={table}
      style={compact ? { ['--cols' as string]: spec.columns.length } : undefined}
    >
      {compact && rows.length > 0 && (
        <div className="rj-cols" aria-hidden="true">
          <span />
          {spec.columns.map((c) => (
            <span key={c.column}>{c.label}</span>
          ))}
          <span />
        </div>
      )}
      {rows.map((row, i) => {
        const note = changes(row);
        return compact ? (
          <Fragment key={i}>
            <div className="rj-repeat-item" data-field={`${table}#${i}`} onBlur={leave(i)}>
              <span className="rj-n">{i + 1}</span>
              {spec.columns.map((c) => (
                <CellControl key={c.column} col={c} value={row[c.column]} rowLabel={rowWords(i)} exclude={c.column === twoWay ? taken(i) : undefined} onChange={(v) => setCell(i, c.column, v)} />
              ))}
              <RemoveButton what={rowWords(i)} onClick={() => removeRow(i)} />
            </div>
            {note && <p className="rj-note"><Terms>Entry {i + 1}: {note}</Terms></p>}
          </Fragment>
        ) : (
          <div key={i} className="rj-repeat-item" data-field={`${table}#${i}`} onBlur={leave(i)}>
            <div className="rj-head">
              <span className="rj-grow">Entry {i + 1}</span>
              <RemoveButton what={rowWords(i)} onClick={() => removeRow(i)} />
            </div>
            <div className="field-row rj-form-grid rj-auto">
              {spec.columns.map((c) => (
                <Field key={c.column} label={c.label}>
                  <CellControl col={c} value={row[c.column]} rowLabel={rowWords(i)} exclude={c.column === twoWay ? taken(i) : undefined} onChange={(v) => setCell(i, c.column, v)} />
                </Field>
              ))}
            </div>
            {note && <p className="rj-note"><Terms>{note}</Terms></p>}
          </div>
        );
      })}
      {canAdd && (
        <button ref={addRef} type="button" className="rj-add" aria-label={`${addLabel ?? 'Add an entry'} to ${listWords}`} onClick={add}>
          {addLabel ?? 'Add an entry'}
        </button>
      )}
      {canAdd && madeColumn && <MakeNew kind={spec.make!} source={madeSource(madeColumn.ref, spec.make!)} field={table} where={listWords} holds={(type) => rows.some((r) => r[madeColumn.column] === type)} give={give} takeBack={takeBack} />}
    </div>
  );
}

type ChildRows = NonNullable<ModComponent['lists']>;

/** `childRows` with one table's edit replaced (dropped when empty). */
export function withChildEdit(all: ChildRows | undefined, table: string, edit: ChildRowsEdit | undefined): ChildRows | undefined {
  const next: ChildRows = { ...(all ?? {}) };
  // The order of a list whose order the game reads stays while the new edit names none: a caller that rebuilds the
  // edit from its added and removed rows keeps it. An edit with `order: []` clears it.
  const order = edit && 'order' in edit ? edit.order : all?.[table]?.order;
  const out: ChildRowsEdit = { ...(edit ?? {}) };
  delete out.order;
  if (order?.length) out.order = order;
  // What Remove took out of the item's own rows, for Undo (ChildRowsEdit `replaced`): kept the same way, and only
  // for keys still removed.
  const spec = childTableSpec(table);
  const replaced = (edit && 'replaced' in edit ? edit.replaced : all?.[table]?.replaced)?.filter((r) => !spec || (out.removed ?? []).some((k) => sameChildKey(spec, r, k)));
  delete out.replaced;
  if (replaced?.length) out.replaced = replaced;
  // Rows a format-7 typed list wrote, and the file order they asked (`noOrder`, `orderFirst`, which keep a migrated
  // project's IDs): kept the same way, for keys still added.
  for (const name of ['noOrder', 'orderFirst'] as const) {
    const keys = (edit && name in edit ? edit[name] : all?.[table]?.[name])?.filter((k) => !spec || (out.added ?? []).some((r) => sameChildKey(spec, r, k)));
    delete out[name];
    if (keys?.length) out[name] = keys;
  }
  // A list of numbered names (`keyNumbers`): the numbers stay with the list; the next number is never lowered, so a
  // removed name's number is not given to another (core civilizationLists numberedNames).
  const before = all?.[table];
  const numbers = edit && 'keyNumbers' in edit ? edit.keyNumbers : before?.keyNumbers;
  const keyNext = Math.max(edit?.keyNext ?? 0, before?.keyNext ?? 0);
  delete out.keyNumbers;
  delete out.keyNext;
  // (A name taken out keeps its number too, so it gets it back if it returns.)
  if (numbers && Object.keys(numbers).length) out.keyNumbers = numbers;
  if (keyNext > 0) out.keyNext = keyNext;
  if ((out.added?.length ?? 0) === 0 && (out.removed?.length ?? 0) === 0 && (out.order?.length ?? 0) === 0 && !out.keyNext && !out.keyNumbers) delete next[table];
  else next[table] = out;
  return Object.keys(next).length ? next : undefined;
}
