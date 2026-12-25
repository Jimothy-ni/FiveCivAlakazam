/**
 * The right side of "Look up the game": one item of the original game with the ways to change it, what it is linked with
 * and every setting it ships with; or one list, with what it holds and where the mod changes it.
 */
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { ruleGameValue } from '../../core/schema/ruleTopics';
import { COMPONENT_DEFS, kindNoun } from '../../core/registry';
import { childTableSpec } from '../../core/schema/childTables';
import { tableCautions } from '../../core/schema/tableCautions';
import { columnPicker, columnWords } from '../../core/schema/tableFields';
import { learnedMods, otherModColumnLabel, otherModName, otherModTableLabel } from '../../core/otherMods';
import { tableItHangsOn, whyNotOffered } from '../../core/otherModItems';
import { withMinus, quotedName } from '../../core/format';
import { startsWith } from '../../core/startFrom';
import { focusEditorHeading, formatCount, plural } from './analysis';
import { basedOnKind, createBasedOn, openItemChange } from './addChoices';
import { requestGoTo } from './editors/shared/widgets';
import { existingItemChange } from './existingItemChange';
import { useShowGameNames } from './gameNames';
import { useListSearch } from './listSearch';
import { useAppState } from './state';
import { Breakable, WithCodeNames } from './ui';
import {
  category, cellName, existingChanges, factsOf, guided, guidedKey, linksOf, minusOne, nameOfRow, owners, plainNumber, reference, tableName, tables, unavailable, valueWords,
  type Cells, type LinkGroup, type Target,
} from './tableBrowser';
import { Terms } from './terms';

/** How many of the items of one link show before "All 23". */
const FIRST_LINKS = 6;

export interface Opens {
  item: (target: Target) => void;
  list: (table: string, filter?: Cells) => void;
}

/** Whether a column has words of its own (the one word source, or its list's spec), not only its game name. */
function hasCellWords(table: string, key: string): boolean {
  if (key === 'ID') return true;
  // The game identifier is the game's own name for the item: the heading already names it.
  if (key === 'Type') return false;
  if (table === 'Defines') return key === 'Value';
  return !!columnWords(table, key) || !!childTableSpec(table)?.columns.some(c => c.column === key && c.label);
}
const isFlag = (table: string, key: string) => columnWords(table, key)?.box === 'flag' || childTableSpec(table)?.columns.find(c => c.column === key)?.kind === 'flag';
/** A stored value as a newcomer reads it. */
function said(table: string, key: string, value: string): string {
  if (value === '-1' && minusOne(table, key)) return minusOne(table, key)!;
  if (isFlag(table, key) || value === 'true' || value === 'false') return ['1', 'true'].includes(value) ? 'Yes' : 'No';
  const picker = columnPicker(table, key);
  return [...picker?.options ?? [], ...(picker?.groups ?? []).flatMap(g => g.options)].find(o => o.value === value)?.label ?? withMinus(plainNumber(valueWords(value)));
}

/** "Change this unit" and "Make a new unit from this": the two ways from an item of the game into the mod. */
function IntoYourMod({ table, row }: Target) {
  const { state, dispatch } = useAppState();
  const area = guided(table, row);
  if (!area) return null;
  const key = guidedKey(table, row, area.keyColumn);
  if (area.target === 'defines' || area.target === 'postDefine') {
    return <div className="gt-actions">
      <button type="button" className="rj-btn" onClick={() => {
        dispatch({ type: 'select', selection: 'page:rules:' + key });
        focusEditorHeading();
      }}>Change this rule</button>
    </div>;
  }
  const components = state.project!.components;
  const existing = existingItemChange(components, area.target, key, { originId: state.toolOrigin });
  const kind = basedOnKind(area, key);
  return <>
    <div className="gt-actions">
      <button type="button" className="rj-btn" aria-describedby="change-this-note" onClick={() => {
        focusEditorHeading();
        openItemChange(dispatch, components, area.target, key, state.toolOrigin);
      }}>Change this {area.noun}</button>
      {kind && <button type="button" className="rj-btn rj-secondary" aria-describedby="new-from-note" onClick={() => {
        focusEditorHeading();
        createBasedOn(dispatch, kind, key);
      }}>Make a new {kindNoun(kind)} from this</button>}
    </div>
    <p className="fc-note">
      <Terms><span id="change-this-note">{existing ? `Opens ${quotedName(existing.name)}, already in your mod.` : 'Adds a change of it to your mod.'}</span>
      {kind && <> <span id="new-from-note">{startsWith(kind)}</span></>}</Terms>
    </p>
  </>;
}

/** Where the mod already changes this rule, or this list of an item; or why 5CAM cannot. */
function ProjectLinks({ table, row }: { table: string; row?: Cells | undefined }) {
  const { state, dispatch } = useAppState();
  const area = row && guided(table, row);
  const lists = owners(table, row);
  if (!area && !lists.length) {
    return tableCautions[table] ? null : <p className="fc-note"><Terms>{unavailable(table, row)}</Terms></p>;
  }
  // An item's own change is opened by "Change this …" above; a rule's by its link here (Change this rule opens the page).
  const rule = area?.target === 'defines' || area?.target === 'postDefine';
  const links = existingChanges(state.project!.components, state.toolOrigin, table, row, area, lists).filter(link => link.list || rule);
  if (!links.length) return null;
  return <div className="gt-actions">
    {links.map(({ change, list }) => (
      <button key={change.id + ':' + (list?.table ?? '')} type="button" className="rj-btn rj-secondary" onClick={() => {
        if (list) requestGoTo(list.table, change.id);
        else focusEditorHeading();
        dispatch({ type: 'select', selection: change.id });
      }}>Open {change.name || 'Unnamed change'}{list && ' · ' + list.label}</button>
    ))}
  </div>;
}

const Caution = ({ table }: { table: string }) => tableCautions[table] ? <p className="rj-note"><Terms>{tableCautions[table].why}</Terms></p> : null;

/** What the item is linked with, both ways: each a press away, and each list that names it can be opened whole. */
function Links({ table, row, opens }: Target & { opens: Opens }) {
  const names = useShowGameNames();
  const groups = linksOf(table, row, names);
  const { shown, search, active } = useListSearch(groups, 'Find a linked item or list', g => [g.label, names ? g.list?.table : '', ...g.to.map(t => t.words)].join(' '));
  // A link through the item's own settings has no list to open: all of it is shown here.
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  if (!groups.some(g => g.to.length || g.own)) return null;
  const filled = shown.filter(g => g.to.length);
  // Its own lists the game leaves empty: what a mod could give it. An empty list of other things says nothing about it.
  const empty = guided(table, row) ? shown.filter(g => g.own && !g.to.length) : [];
  const showAll = (g: LinkGroup, button: HTMLElement) => {
    if (g.list) return opens.list(g.list.table, g.list.filter);
    const dd = button.parentElement!;
    flushSync(() => setWhole(now => new Set([...now, g.label])));
    // The button is gone: on to the first one it showed.
    ([...dd.children].slice(FIRST_LINKS).find(b => b.matches('button')) as HTMLElement | undefined ?? dd.querySelector('button'))?.focus();
  };
  const listButton = (g: LinkGroup) => <button type="button" className="rj-text-btn" onClick={() => opens.list(g.list!.table, g.list!.filter)}>{g.label}</button>;
  return <section>
    {/* With no link at all only the fold of empty lists is left, whose title says enough. */}
    {(filled.length > 0 || active) && <h3>Linked with</h3>}
    {search}
    <dl className="rj-kv rj-stacked gt-links">
      {filled.map((g, i) => <div key={i}>
        <dt><span>{g.label}</span>{g.list && <button type="button" className="rj-text-btn" aria-label={`Whole list: ${g.label}`} onClick={() => opens.list(g.list!.table, g.list!.filter)}>Whole list</button>}</dt>
        <dd>
          {(whole.has(g.label) ? g.to : g.to.slice(0, FIRST_LINKS)).map(({ words, target }, n) => target.row === row || g.list?.table === target.table && !target.row.Type
            // A row of the item's own that leads nowhere else ("Recon 7"): words, not a button.
            ? <span key={n}>{withMinus(words)}</span>
            : <button type="button" key={n} className="rj-text-btn" onClick={() => opens.item(target)}>{withMinus(words)}</button>)}
          {g.to.length > FIRST_LINKS && !whole.has(g.label) && <button type="button" className="rj-text-btn" aria-label={`All ${formatCount(g.to.length)}: ${g.label}`}
            onClick={e => showAll(g, e.currentTarget)}>All {formatCount(g.to.length)}</button>}
        </dd>
      </div>)}
    </dl>
    {empty.length > 0 && <details className="rj-disclosure" open={active}>
      <summary>What it could also have ({formatCount(empty.length)})</summary>
      <p className="fc-note"><Terms>The game gives it none of these. A change in your mod can.</Terms></p>
      <ul className="gt-plain">{empty.map((g, i) => <li key={i}>{listButton(g)}</li>)}</ul>
    </details>}
  </section>;
}

/** Every setting the item ships with: what it has first, then the empty ones and the game's own names, folded. */
function Settings({ table, row }: Target) {
  const names = useShowGameNames();
  const entries = Object.entries(row).filter(([key]) => names || hasCellWords(table, key));
  const unnamed = Object.keys(row).length - entries.length;
  // A rule's number as its box shows it, with the stored one beside it where they differ.
  const shownRule = table === 'Defines' ? String(ruleGameValue({ name: row.Name ?? '', value: row.Value ?? '' })) : undefined;
  const words = (key: string, value: string) => names ? value
    : key === 'Value' && shownRule !== undefined && Number(shownRule) !== Number(value) && Number.isFinite(Number(value)) ? `${shownRule} (stored as ${value})` : said(table, key, value);
  const { shown, search, active } = useListSearch(entries, 'Find a setting', ([key, value]) => [names ? key : '', cellName(table, key), words(key, value)].join(' '));
  const tells = ([key, value]: [string, string]) => !!value && !['0', 'false'].includes(plainNumber(value)) && !(value === '-1' && minusOne(table, key)) && key !== 'ID' && !(!names && words(key, value).startsWith('One of the game’s'));
  const hidden = guided(table, row)?.hidden;
  const list = (some: [string, string][]) => <dl className="rj-kv">{some.map(([key, value]) => {
    const reason = hidden?.find(h => h.column === key)?.reason;
    return [<dt key={key}>{cellName(table, key)}{names && <small><Breakable text={key} capitals /></small>}</dt>,
      <dd key={key + ' value'}>{value ? <WithCodeNames text={words(key, value)} /> : 'Empty'}{reason && <small>{reason}</small>}</dd>];
  })}</dl>;
  const has = shown.filter(tells);
  const rest = shown.filter(e => !tells(e));
  return <section>
    <h3>The game’s own settings</h3>
    <p className="fc-note"><Terms>As the game stores them. A box may show the same value another way, for example as turns or as a percentage.</Terms></p>
    {search}
    {has.length > 0 && list(has)}
    {rest.length > 0 && <details className="rj-disclosure" open={active}>
      <summary>Empty, zero, or only a text or picture ({formatCount(rest.length)})</summary>
      {list(rest)}
    </details>}
    {unnamed > 0 && <p className="fc-note"><Terms>{plural(unnamed, 'more setting has', 'more settings have')} only the game’s own name. Turn on “Show game names” under Settings in the side list to see {unnamed === 1 ? 'it' : 'them'}.</Terms></p>}
  </section>;
}

export function ItemDetails({ table, row, opens }: Target & { opens: Opens }) {
  const names = useShowGameNames();
  const note = factsOf(table).note?.(row);
  return <>
    <h2 id="look-up-details" tabIndex={-1}>{nameOfRow(table, row)}{names && row.Type && <small><Breakable text={row.Type} /></small>}</h2>
    <p className="fc-note"><Terms>{[tableName(table), note].filter(Boolean).join(' · ')}</Terms></p>
    <Caution table={table} />
    <IntoYourMod table={table} row={row} />
    <ProjectLinks table={table} row={row} />
    <Links key={'links ' + table + row.ID + (row.Type ?? '')} table={table} row={row} opens={opens} />
    <Settings key={'settings ' + table + row.ID + (row.Type ?? '')} table={table} row={row} />
  </>;
}

/** A list: with no item chosen, or chosen among the lists (then `open` opens it). */
export function ListDetails({ table, filter, whose, open }: { table: string; filter?: Cells | undefined; whose?: string | undefined; open?: (() => void) | undefined }) {
  const names = useShowGameNames();
  const count = reference[table]!.length;
  return <>
    <h2 id="look-up-details" tabIndex={-1}>{tableName(table)}{whose && ` · ${whose}`}{names && <small><Breakable text={table} /></small>}</h2>
    <p className="fc-note"><Terms>{category(table)} · {plural(count, 'entry', 'entries')}</Terms></p>
    <Caution table={table} />
    {open && <div className="gt-actions"><button type="button" className="rj-btn" onClick={open}>Open this list</button></div>}
    {!open && count > 0 && <p>Choose one in the list to see its settings, what it is linked with and how to change it.</p>}
    {!open && count === 0 && <p>The game has nothing here.</p>}
    {(filter || !guidedList(table)) && <ProjectLinks table={table} row={filter} />}
  </>;
}
/** A list of items says on each item what can be changed. */
const guidedList = (table: string) => reference[table]!.some(row => guided(table, row));

/**
 * What another mod adds to the game's tables (core/otherMods.ts), as 5CAM read it: its settings by the game list they
 * extend, and its own lists with the kind of item that takes their rows. 5CAM has no words of its own for them.
 */
export function OtherModDetails({ mod }: { mod: ReturnType<typeof learnedMods>[number] }) {
  const byTable = new Map<string, string[]>();
  for (const c of mod.learned.columns) (byTable.get(c.table) ?? byTable.set(c.table, []).get(c.table)!).push(otherModColumnLabel(c.column));
  return <>
    <h2 id="look-up-details" tabIndex={-1}>{otherModName(mod)}</h2>
    <p className="fc-note"><Terms>What 5CAM read of a mod you named under Mod properties, in “If this mod needs another mod”. Set these on the items they belong to, under “From” and the mod’s name. 5CAM does not know what they do: the mod’s own documentation says.</Terms></p>
    <ul className="gt-plain">
      {[...byTable].map(([table, labels]) => <li key={table}>{tables.includes(table) ? tableName(table) : otherModTableLabel(table)}: {labels.join(', ')}{whyNotOffered(table) && ` (not offered: ${whyNotOffered(table)})`}</li>)}
      {mod.learned.tables.map((t) => {
        const on = tableItHangsOn(t);
        return <li key={t.table}>{otherModTableLabel(t.table)}: {on ? `a list of its own, on each item of ${tableName(on)}` : `a list of its own that belongs to no game item: add its entries as “${COMPONENT_DEFS.otherModList.label}”`} ({t.columns.map((c) => otherModColumnLabel(c.column)).join(', ')})</li>;
      })}
    </ul>
  </>;
}
