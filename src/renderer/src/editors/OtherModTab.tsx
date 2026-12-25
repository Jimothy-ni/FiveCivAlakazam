/**
 * "From <mod>": the settings another mod adds that an item can set (core/otherMods.ts), one tab per mod
 * this project has read, after the item's own tabs. Its boxes are the columns that mod adds to the item's row (and a
 * new civilization's leader's and ability's), its lists the tables that mod makes that hang on the item. 5CAM has no
 * words of its own for them: each is named from its game name, with a plain note that the other mod's documentation
 * says what it does (the one place raw-ish names show, as data read from that mod). The tab says, at the box, that the
 * mod then needs the other one. One reader with the generator and validation (core/otherModItems.ts).
 */

import type { ReactNode } from 'react';
import type { ChildRow, ChildRowsEdit, ColumnValue, ModComponent, ModRelationship } from '../../../core/types';
import { joinHints } from '../../../core/hintParts';
import {
  otherModColumnLabel,
  otherModKindWords,
  otherModName,
  spokenName,
  otherModNote,
  otherModTableLabel,
  sameName,
  storedValue,
  valuesOf,
  withStored,
  type OtherModColumn,
  type OtherModRow,
  type OtherModTable,
} from '../../../core/otherMods';
import { useFocusAfterRemove } from './shared/fieldEditors';
import { focusEditorHeading } from '../analysis';
import { otherModListColumnsOf, otherModSettingsOf, UNWRITTEN_SETTINGS, withListExtra, type OtherModBox, type OtherModList, type OtherModListColumns } from '../../../core/otherModItems';
import { andList, possessive } from '../../../core/format';
import { describeChildRow, sameChildKey } from '../../../core/schema/childTables';
import { useItemView } from './shared';
import type { ModProject } from '../../../core/types';
import { Field, NumberInput, EntryForm, Select, TextInput, type TabSpec } from '../ui';
import { WORDS } from '../../../core/vocabulary';
import { useShowGameNames } from '../gameNames';
import { Terms } from '../terms';

const FLAG_OPTIONS = [
  { value: '1', label: 'Yes' },
  { value: '0', label: 'No' },
];

/** Where a blank box's value comes from: the game row a change edits, the row a new item is based on, or none (written fresh). */
interface OtherModBlank {
  mode: 'change' | 'based' | 'fresh';
  /** The row in words ("Standard", "Marathon"). */
  name: string;
}

/** What a blank box keeps, in words, with the starting value the column declares when it gives one. */
function startsWords(col: OtherModColumn, blank: OtherModBlank): string {
  const value = col.default === undefined || col.default === null ? undefined : col.kind === 'flag' ? (col.default ? 'Yes' : 'No') : String(col.default);
  if (blank.mode === 'fresh') return value === undefined ? ' An empty box writes nothing.' : ` An empty box leaves it at ${value}.`;
  const whose = blank.name ? `${possessive(blank.name)}` : blank.mode === 'change' ? 'the entry’s' : 'its base’s';
  return value === undefined ? ` An empty box keeps ${whose} value.` : ` An empty box keeps ${whose} value: ${value}, unless that mod sets another.`;
}

/** One value box of another mod's column: a number box, Yes/No, or words, as its declared type says. */
function ValueBox({ col, value, onChange, label, blank = WORDS.keep() }: { col: OtherModColumn; value: ColumnValue | undefined; onChange: (v: ColumnValue | undefined) => void; label?: string; blank?: string }): ReactNode {
  if (col.kind === 'flag') {
    const shown = value === undefined || value === '' || value === null ? '' : value === true || value === 1 || value === '1' ? '1' : '0';
    return <Select {...(label ? { label } : {})} value={shown} onChange={(v) => onChange(v === '' ? undefined : Number(v))} allowEmpty={blank} options={FLAG_OPTIONS} />;
  }
  if (col.kind === 'whole' || col.kind === 'number') {
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
    return <NumberInput {...(label ? { label } : {})} value={n} allowEmpty integer={col.kind === 'whole'} placeholder={blank} onChange={(v) => onChange(v === null ? undefined : v)} />;
  }
  return <TextInput {...(label ? { label } : {})} value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''} placeholder={blank} onChange={(v) => onChange(v === '' ? undefined : v)} />;
}

/** What a blank box of a new line means: the column's starting value, or that it must be filled in. */
function lineBlank(col: OtherModColumn): string {
  if (col.required) return 'Must be filled in';
  if (col.default === undefined || col.default === null) return WORDS.noBase;
  return `${WORDS.noBase} (${col.kind === 'flag' ? (col.default ? 'Yes' : 'No') : String(col.default)})`;
}

/** A row's values written back to the item: its own columns, or a new civilization's leader's or ability's. */
function setValue(c: ModComponent, row: OtherModRow, column: string, value: ColumnValue | undefined, update: (patch: Partial<ModComponent>) => void): void {
  const next = withStored(valuesOf(c, row), column, value);
  if (row.holder === 'columns') return update({ columns: next });
  if (row.holder === 'class') {
    const own = { ...(c.ext as Record<string, unknown>) };
    if (Object.keys(next).length) own.classColumns = next;
    else delete own.classColumns;
    return update({ ext: own } as Partial<ModComponent>);
  }
  const ext = c.ext as Record<string, { columns: Record<string, ColumnValue> }>;
  update({ ext: { ...ext, [row.holder]: { ...ext[row.holder]!, columns: next } } } as Partial<ModComponent>);
}

const ROW_WORDS: Record<OtherModRow['holder'], string> = { columns: '', leader: 'Its leader', ability: 'Its unique ability', class: 'Settings shared by every version of it (the ordinary one and any unique ones)' };

/** The boxes of one row of the item, under a heading for a linked row (a civilization's leader, its ability). */
function RowBoxes({ c, boxes, update, blank }: { c: ModComponent; boxes: OtherModBox[]; update: (patch: Partial<ModComponent>) => void; blank: OtherModBlank }) {
  const row = boxes[0]!.row;
  const values = valuesOf(c, row);
  return (
    <>
      {ROW_WORDS[row.holder] && <h3>{ROW_WORDS[row.holder]}</h3>}
      {boxes.map((b) => (
        <Field
          key={b.field}
          optional
          label={otherModColumnLabel(b.col.column)}
          fieldKey={b.field}
          hint={joinHints(otherModNote(b.mod), `It holds ${otherModKindWords(b.col.kind)}.${startsWords(b.col, row.holder === 'columns' ? blank : { mode: 'fresh', name: '' })} (Modders: ${row.table}.${b.col.column})`)}
        >
          <ValueBox col={b.col} value={storedValue(values, b.col.column)} onChange={(v) => setValue(c, row, b.col.column, v, update)} />
        </Field>
      ))}
    </>
  );
}

/** Lines of boxes over a table's columns: rows to add, or rows to remove (each matched by the values it gives). */
function Lines({ name, columns, rows, write, removing }: { name: string; columns: OtherModColumn[]; rows: ChildRow[]; write: (rows: ChildRow[]) => void; removing: boolean }) {
  const what = removing ? `${name}, entry to remove` : `${name}, entry`;
  const focus = useFocusAfterRemove('.fc-entry-form > .rj-head > button');
  return (
    <div className="fc-through" ref={focus.ref}>
      {rows.map((r, i) => (
        <EntryForm key={i} title={removing ? `Entry to remove ${i + 1}` : `Entry ${i + 1}`} what={`${what} ${i + 1}`} onRemove={() => { write(rows.filter((_, j) => j !== i)); focus.after(i); }}>
          {columns.map((col) => (
            <Field key={col.column} label={otherModColumnLabel(col.column)}><ValueBox
              col={col}
              label={`${what} ${i + 1}: ${otherModColumnLabel(col.column)}`}
              blank={removing ? 'Any' : lineBlank(col)}
              value={storedValue(r, col.column)}
              onChange={(v) => {
                const next = withStored(r, col.column, v === null ? undefined : typeof v === 'boolean' ? (v ? 1 : 0) : v);
                write(rows.map((x, j) => (j === i ? next : x)));
              }}
            /></Field>
          ))}
        </EntryForm>
      ))}
      <button type="button" className="rj-add" onClick={() => write([...rows, {}])}>
        {removing ? 'Add an entry to remove' : 'Add an entry'}
      </button>
    </div>
  );
}

/**
 * The lines of another mod's table one item holds: rows it adds and rows of that mod's it removes. `parent`: the column
 * naming the item, which 5CAM fills in (none for the rows of a table that hangs on no item).
 */
export function OtherModLines({ c, mod, table, parent, setLists, fieldKey }: { c: ModComponent; mod: ModRelationship; table: OtherModTable; parent?: string | undefined; setLists: (lists: ModComponent['lists']) => void; fieldKey: string }) {
  const edit = storedValue(c.lists, table.table) ?? {};
  const columns = table.columns.filter((col) => col.column !== parent);
  const put = (next: ChildRowsEdit) => {
    const empty = !next.added?.length && !next.removed?.length && !next.removedAll;
    setLists(withStored(c.lists, table.table, empty ? undefined : next));
  };
  const write = (key: 'added' | 'removed', rows: ChildRow[]) => {
    const next = { ...edit, [key]: rows };
    if (rows.length === 0) delete next[key];
    put(next);
  };
  const name = otherModTableLabel(table.table);
  const all = useFocusAfterRemove('button');
  const removesAll = !!parent && !!edit.removedAll;
  const setAll = (on: boolean) => {
    const next = { ...edit };
    if (on) next.removedAll = true;
    else delete next.removedAll;
    put(next);
    // One button takes the other's place.
    all.after(0);
  };
  const whose = parent ? ' 5CAM fills in which item each belongs to.' : '';
  const partial = table.unsupported?.length ? ` 5CAM could read only part of this list, so the game may still refuse an entry that looks right here (Modders: not checked: ${table.unsupported.join('; ')}).` : '';
  const shared = table.ifNotExists ? ' Other mods may make this list too, with different settings. Use only the settings that every one of those mods has.' : '';
  return (
    <Field
      compound
      optional
      label={name}
      fieldKey={fieldKey}
      hint={joinHints(otherModNote(mod), `Each entry here is added to it.${partial}\nEntries to remove take away every entry with the values they give (an empty box matches any), whichever mod added it.${whose}${shared}`, `(Modders: ${table.table})`)}
    >
      {table.columns.length === 0 ? (
        <p className="rj-warn" role="note">5CAM found no setting in this list that it can fill in, so it cannot add entries to it.</p>
      ) : table.unwritable?.length ? (
        <p className="rj-warn" role="note">Every entry of this list needs {andList(table.unwritable.map((n) => `“${spokenName(n)}”`))}, which 5CAM cannot fill in, so it cannot add entries to it.</p>
      ) : null}
      <Lines name={name} columns={columns} rows={edit.added ?? []} write={(rows) => write('added', rows)} removing={false} />
      <Lines name={name} columns={columns} rows={edit.removed ?? []} write={(rows) => write('removed', rows)} removing />
      {/* Every row of the other mod's for this item, and only this item's (matched by the column naming it). */}
      {parent && <div className="fc-through" ref={all.ref}>{removesAll ? (
        <p className="rj-note" role="status">
          Every entry of this list that names this item is removed before your entries are added, whichever mod added it ({otherModName(mod)} or any
          other mod loaded before this one): the list has no setting saying which mod wrote an entry. Entries naming other items stay.{' '}
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => setAll(false)}>
            Keep them after all
          </button>
        </p>
      ) : (
        <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => setAll(true)}>
          Remove every entry of this list naming this item (from any mod)…
        </button>
      )}</div>}
    </Field>
  );
}

/** How a mod's settings are held, said at the top of its part: needed, only loaded after, or refused. */
export function OtherModHeldNote({ mod }: { mod: ModRelationship }) {
  const name = otherModName(mod);
  return (
    <>
      <p className="rj-note" role="note">
        <Terms>Settings {name} adds to the game. 5CAM does not know what they do, so each is named from its name in that mod’s files: that mod’s
        own documentation says what each does.
        {mod.relation === 'dependency' && ` This mod needs ${name}: the game’s Mods screen should not let a player turn it on without it.`}</Terms>
      </p>
      {mod.relation === 'reference' && (
        <p className="rj-warn" role="note">
          This mod only loads after {name} when both are on. For players without it, the settings of it you use here do nothing, and the
          rest of your mod should still work. If your mod should not run without it, choose “Needs it” for it under Mod
          properties, Advanced, “If this mod needs another mod”.
        </p>
      )}
      {mod.relation === 'block' && (
        <p className="rj-error" role="note">
          This mod cannot be used with {name}, so its settings cannot be set. Choose “Needs it” for it under Mod properties, Advanced, “If this mod
          needs another mod”, if this mod builds on it.
        </p>
      )}
    </>
  );
}

/**
 * Another mod's settings on the rows of one of the item's own lists (a building's yields): each row the item ends with,
 * its kept rows too, with a box per column that mod adds. Setting one on a kept row adds that row to the item's list
 * with the value (the one model of a list: an added row with a kept row's key replaces it).
 */
function ListColumns({ c, lc, mod, update }: { c: ModComponent; lc: OtherModListColumns; mod: ModRelationship; update: (patch: Partial<ModComponent>) => void }) {
  const view = useItemView(c);
  const rows = view.rows(lc.spec.table);
  const boxes = lc.boxes.filter((b) => b.mod === mod);
  const edit = c.lists?.[lc.spec.table] ?? {};
  const added = edit.added ?? [];
  // A copy of an inherited row made only for these settings goes again when they are all cleared (withListExtra).
  const set = (row: ChildRow, column: string, v: ColumnValue | undefined) => {
    const next = withListExtra(lc.spec, view.keptRows(lc.spec.table), edit, row, column, v);
    const lists = { ...(c.lists ?? {}) };
    if (Object.keys(next).length === 0) delete lists[lc.spec.table];
    else lists[lc.spec.table] = next;
    update({ lists });
  };
  return (
    <Field
      compound
      optional
      label={`${lc.spec.label}: settings ${otherModName(mod)} adds`}
      fieldKey={lc.field}
      hint={joinHints(otherModNote(mod), `A box left empty keeps the entry’s value.\nThere is a box for each entry of this item’s list; add entries on the list itself.`, `(Modders: ${lc.table})`)}
    >
      {rows.length === 0 && <p className="rj-note"><Terms>This item has no entries in this list yet: add them on the list, then set these here.</Terms></p>}
      {rows.map((r, i) => {
        const own = added.find((a) => sameChildKey(lc.spec, a, r)) ?? r;
        const words = describeChildRow(lc.spec, r) || `Entry ${i + 1}`;
        return (
          <EntryForm key={i} title={words}>
            {boxes.map((b) => (
              <Field key={b.col.column} label={otherModColumnLabel(b.col.column)}><ValueBox col={b.col} label={`${words}: ${otherModColumnLabel(b.col.column)}`} value={storedValue(own, b.col.column)} onChange={(v) => set(r, b.col.column, v)} /></Field>
            ))}
          </EntryForm>
        );
      })}
    </Field>
  );
}

/** One mod's part of an item: its boxes by row, then its lists. */
function OtherModPart({ c, mod, boxes, lists, listColumns, update, blank }: { c: ModComponent; mod: ModRelationship; boxes: OtherModBox[]; lists: OtherModList[]; listColumns: OtherModListColumns[]; update: (patch: Partial<ModComponent>) => void; blank: OtherModBlank }) {
  const rows = [...new Set(boxes.map((b) => b.row))];
  return (
    <>
      <OtherModHeldNote mod={mod} />
      {rows.map((row) => (
        <RowBoxes key={row.holder} c={c} boxes={boxes.filter((b) => b.row === row)} update={update} blank={blank} />
      ))}
      {lists.map((l) => (
        <OtherModLines key={l.table.table} c={c} mod={l.mod} table={l.table} parent={l.parent} fieldKey={l.table.table} setLists={(next) => update({ lists: next })} />
      ))}
      {listColumns.map((lc) => (
        <ListColumns key={lc.spec.table} c={c} lc={lc} mod={mod} update={update} />
      ))}
    </>
  );
}

/**
 * Settings of its own kind no box offers: kept from a mod no longer read, or from before the item became a
 * unique one (which uses the game's kind). Not written; listed so they can be removed.
 */
function OrphanedClassSettings({ c, table, columns, update }: { c: ModComponent; table: string; columns: string[]; update: (patch: Partial<ModComponent>) => void }) {
  const gameNames = useShowGameNames();
  const remove = () => {
    const ext = { ...(c.ext as Record<string, unknown>) };
    const kept = { ...((ext.classColumns as Record<string, ColumnValue> | undefined) ?? {}) };
    for (const column of columns) delete kept[column];
    if (Object.keys(kept).length) ext.classColumns = kept;
    else delete ext.classColumns;
    update({ ext } as Partial<ModComponent>);
    // The button goes, and with the last of them its tab.
    focusEditorHeading();
  };
  return (
    <Field compound optional label={UNWRITTEN_SETTINGS} fieldKey={`${table}.${columns[0]}`} hint={'These do nothing. Remove them.\nNone of the mods you chose offers them now, or this item is for one civilization only and cannot have them.'}>
      <ul>
        {columns.map((column) => (
          // Each is a place a problem leads to; the first is the field itself.
          <li key={column} tabIndex={-1} data-field={column === columns[0] ? undefined : `${table}.${column}`}>
            {otherModColumnLabel(column)}{gameNames && ` (Modders: ${table}.${column})`}
          </li>
        ))}
      </ul>
      <button type="button" className="rj-btn rj-secondary rj-small" onClick={remove}>
        Remove them
      </button>
    </Field>
  );
}

/** The "From <mod>" tabs of an item: one per mod read that adds something it can set (a setting two add is under the one it needs). */
export function otherModTabs(project: Pick<ModProject, 'properties'> | null | undefined, c: ModComponent, update: (patch: Partial<ModComponent>) => void, blank: OtherModBlank): TabSpec[] {
  if (!project) return [];
  const orphaned = orphanedClassTab(project, c, update);
  const { boxes, lists } = otherModSettingsOf(project, c);
  const listColumns = otherModListColumnsOf(project, c);
  const mods = [...new Set([...boxes.map((b) => b.mod), ...lists.map((l) => l.mod), ...listColumns.flatMap((lc) => lc.boxes.map((b) => b.mod))])];
  return [...mods.map((mod) => {
    const own = boxes.filter((b) => b.mod === mod);
    const its = lists.filter((l) => l.mod === mod);
    const onLists = listColumns.filter((lc) => lc.boxes.some((b) => b.mod === mod));
    return {
      id: `otherMod:${mod.id}`,
      label: `From ${otherModName(mod)}`,
      fields: [...own.map((b) => b.field), ...its.map((l) => l.table.table), ...onLists.map((lc) => lc.field)],
      render: () => <OtherModPart c={c} mod={mod} boxes={own} lists={its} listColumns={onLists} update={update} blank={blank} />,
    };
  }), ...orphaned];
}

/** The tab of settings of its own kind no box offers, when it has any. */
function orphanedClassTab(project: Pick<ModProject, 'properties'>, c: ModComponent, update: (patch: Partial<ModComponent>) => void): TabSpec[] {
  if (c.area !== 'unit' && c.area !== 'building') return [];
  const table = c.area === 'unit' ? 'UnitClasses' : 'BuildingClasses';
  const offered = otherModSettingsOf(project, c).boxes.filter((b) => b.row.holder === 'class');
  const columns = Object.keys((c.ext as { classColumns?: Record<string, unknown> }).classColumns ?? {}).filter((k) => !offered.some((b) => sameName(b.col.column, k)));
  if (columns.length === 0) return [];
  return [{ id: 'otherMod:orphaned', label: 'Settings not written', fields: columns.map((k) => `${table}.${k}`), render: () => <OrphanedClassSettings c={c} table={table} columns={columns} update={update} /> }];
}
