/**
 * "Look up the game": the original game's items and lists in three columns that stay side by side. Topics on the left, the rows of
 * one list (or what a search finds in all of them) in the middle, and the chosen one on the right with what it is
 * linked with and the ways into your mod. Every step can be gone back over, and the place is kept while you are away.
 */
import { ruleGameValue } from '../../core/schema/ruleTopics';
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { learnedMods, otherModName } from '../../core/otherMods';
import { TWEAK_TARGETS } from '../../core/schema/tweaks';
import type { ModComponent } from '../../core/types';
import { WORDS } from '../../core/vocabulary';
import { formatCount, plural } from './analysis';
import { useShowGameNames } from './gameNames';
import { ItemDetails, ListDetails, OtherModDetails, type Opens } from './GameItemDetails';
import { keepChosenShown, useChosenInView } from './chosenInView';
import { useAppState } from './state';
import {
  category, factsOf, findByValue, findItems, findLists, guidedKey, matches, nameOfRow, reference, rowGroups, tableName, tables, topics,
  type Cells, type Figure, type Target,
} from './tableBrowser';
import { Breakable, foldSearch } from './ui';
import './gameTables.css';
import { Terms } from './terms';

const TITLE = 'Look up the game';
/** How many search results show before "Show all". */
const FIRST_FOUND = 200;

/** What the list holds: one game list (whole, or only what belongs to an item), the lists of a topic ('' for all), or what other mods add. */
type Shown = { table: string; filter?: Cells | undefined } | { lists: string } | { mods: true };
type Chosen = { table: string; row?: Cells | undefined } | { mod: string };
/** One place in the browser. `within` narrows a search to a topic. */
interface Place { shown: Shown; query: string; within: string; chosen?: Chosen | undefined; scroll?: number | undefined }
interface Trail { places: Place[]; at: number }
/** Where the page was when it was left, for one open project (its session). */
export interface KeptPlace { session: number; trail: Trail }

const START: Place = { shown: { table: 'Units' }, query: '', within: '' };
const isSame = (a: Chosen | undefined, b: Chosen | undefined) => !!a && !!b && ('mod' in a ? 'mod' in b && a.mod === b.mod : !('mod' in b) && a.table === b.table && a.row === b.row);
const placeOf = ({ table, row }: Target): Place => ({ ...START, shown: { table }, chosen: { table, row } });
/** The steps kept; more than anyone goes back. */
const LONGEST = 200;

/** The game's own item a part of the mod changes, or is based on. */
function gameItemOf(c: ModComponent | undefined): Target | undefined {
  const area = c && TWEAK_TARGETS.find(a => a.target === c.area);
  const key = c && ('existing' in c.row ? c.row.existing : 'new' in c.row ? c.row.new : undefined);
  const row = area && key ? reference[area.table]!.find(r => guidedKey(area.table, r, area.keyColumn) === key) : undefined;
  return row && { table: area!.table, row };
}

/** Which other figure a row has in its place (ranged strength). */
const kindOf = (of: Chosen, f: Figure) => 'mod' in of || !of.row ? undefined : f.instead?.(of.row);
/** A figure of a row; '' where the game keeps "none" as 0 or -1 (a unit that cannot be trained). A rule's 0 is its value. */
const figureOf = (of: Chosen, f: Figure): string => {
  const value = 'mod' in of ? '' : kindOf(of, f)?.value ?? of.row?.[f.column] ?? '';
  // The number a player knows, as the box on the Game rules page shows it (city strength 8, stored as 800).
  if (!('mod' in of) && of.table === 'Defines' && f.column === 'Value') return String(ruleGameValue({ name: of.row?.Name ?? '', value }));
  return f.column !== 'Value' && ['0', '-1'].includes(value) ? '' : value;
};
/** As a screen reader hears it: "ranged strength 65". */
const figureSaid = (of: Chosen, f: Figure): string => {
  const kind = kindOf(of, f)?.kind;
  const value = figureOf(of, f);
  return value || !kind ? `${kind ? kind + ' ' : ''}${f.said} ${value || 'none'}` : kind;
};
type Line = { head: string } | { key: string; chosen: Chosen; name: string; note: string; count?: string | undefined; label?: string | undefined };
const itemLine = (table: string, row: Cells, key: string, names: boolean, figures?: readonly Figure[]): Line => {
  const name = nameOfRow(table, row);
  const note = names && row.Type ? row.Type : factsOf(table).note?.(row) ?? '';
  return { key, chosen: { table, row }, name, note, ...(figures?.length ? { label: [name, note, ...figures.map(f => figureSaid({ table, row }, f))].filter(Boolean).join(', ') } : {}) };
};
const listLine = (table: string, names: boolean): Line => {
  const count = formatCount(reference[table]!.length);
  return { key: 'list ' + table, chosen: { table }, name: tableName(table), note: names ? table : '', count, label: `${tableName(table)}, ${count} ${count === '1' ? 'entry' : 'entries'}` };
};

function FigureCell({ of, f }: { of: Chosen; f: Figure }) {
  const kind = kindOf(of, f)?.kind;
  const value = figureOf(of, f);
  return kind ? <>{value}{value && ' '}<span className="gt-kind">{kind}</span></> : value || '–';
}

const Row = memo(function Row({ line, figures, noteHead, current, choose }: {
  line: Exclude<Line, { head: string }>; figures: readonly Figure[]; noteHead: string; current: boolean; choose: (chosen: Chosen, e: MouseEvent) => void;
}) {
  const row = 'row' in line.chosen ? line.chosen.row : undefined;
  // Always named by itself: a row out of sight gives a screen reader nothing of its content (gameTables.css content-visibility).
  return <button type="button" className="rj-browse-row" aria-label={line.label ?? [line.name, line.note].filter(Boolean).join(', ')} aria-current={current ? 'true' : undefined} onClick={e => choose(line.chosen, e)}>
    <span>{line.name}{line.note && <> <small><Breakable text={line.note} /></small></>}</span>
    {noteHead && <span className="gt-dense rj-drop-1"><Breakable text={line.note.replace(noteHead + ' ', '')} /></span>}
    {figures.map(f => <span key={f.column} className={`rj-num ${f.drop ?? ''}`}>{row ? <FigureCell of={line.chosen} f={f} /> : '–'}</span>)}
    {line.count && <span className="rj-num">{line.count}</span>}
  </button>;
});

/** The keys of Back and Forward, as in the system's web browsers. */
const STEP_KEYS = ['Alt+Left', 'Alt+Right'];
const NO_FIGURES: readonly Figure[] = [];
const width = (head: string) => `${Math.max(3, head.length * 0.48).toFixed(1)}rem`;

export function GameTables({ kept }: { kept: RefObject<KeptPlace | null> }) {
  const { state } = useAppState();
  const names = useShowGameNames();
  const origin = useMemo(() => gameItemOf(state.project?.components.find(c => c.id === state.toolOrigin)), [state.project, state.toolOrigin]);
  const [trail, setTrail] = useState<Trail>(() => {
    if (kept.current?.session === state.session) return kept.current.trail;
    return { places: [origin ? placeOf(origin) : START], at: 0 };
  });
  const place = trail.places[trail.at]!;
  const { shown, query, within, chosen } = place;
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDivElement>(null);
  const topicColumn = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  /** Where the focus goes once the next place is drawn. */
  const focusNext = useRef<'details' | 'row' | null>(null);
  const scroll = useRef(place.scroll ?? 0);
  /** The chosen one, when the list shows it: a search can hide it. */
  const seen = useRef<Chosen | undefined>(undefined);
  const [all, setAll] = useState(false);

  /** Go to a place. A small move (the next row by key, another letter of a search) takes the present one's step. */
  const move = useCallback((next: (now: Place) => Place, step: 'new' | 'same' | ((now: Place) => 'new' | 'same') = 'new') => {
    const at = scroll.current;
    setTrail(t => {
      const now = t.places[t.at]!;
      const to = next(now);
      if ((typeof step === 'function' ? step(now) : step) === 'same') return { ...t, places: t.places.map((p, i) => i === t.at ? to : p) };
      const places = [...t.places.slice(0, t.at), { ...now, scroll: at }, to].slice(-LONGEST);
      return { places, at: places.length - 1 };
    });
  }, []);
  const go = useCallback((by: 1 | -1) => {
    const at = scroll.current;
    setTrail(t => t.places[t.at + by] ? { at: t.at + by, places: t.places.map((p, i) => i === t.at ? { ...p, scroll: at } : p) } : t);
  }, []);
  const choose = useCallback((next: Chosen, e: MouseEvent) => {
    // A press is a step to go back over; a move by key (a click browse-list.js makes, with no count) and the first choice are not.
    const byKey = e.detail === 0;
    move(now => ({ ...now, chosen: next, scroll: undefined }), now => byKey || !seen.current || isSame(now.chosen, next) ? 'same' : 'new');
  }, [move]);
  const show = useCallback((next: Shown, focus: typeof focusNext.current = null) => {
    focusNext.current = focus;
    move(() => ({ ...START, shown: next }));
  }, [move]);
  const opens: Opens = useMemo(() => ({
    item: target => {
      focusNext.current = 'details';
      move(() => placeOf(target));
    },
    list: (table, filter) => show({ table, filter }, 'row'),
  }), [move, show]);

  // The place is kept for the next visit, with how far the list was scrolled.
  const latest = useRef(trail);
  useLayoutEffect(() => { latest.current = trail; });
  useLayoutEffect(() => () => {
    const { places, at } = latest.current;
    kept.current = { session: state.session, trail: { at, places: places.map((p, i) => i === at ? { ...p, scroll: scroll.current } : p) } };
  }, [kept, state.session]);

  useEffect(() => { heading.current?.focus(); }, []);
  // "Look up the game" chosen in the side list while here: back to the start, as Game rules does. Back undoes it.
  const restarted = useRef(state.pageRestart);
  useEffect(() => {
    if (restarted.current === state.pageRestart) return;
    restarted.current = state.pageRestart;
    move(() => START);
    heading.current?.focus();
  }, [state.pageRestart, move]);
  // Alt and an arrow, and a mouse's side buttons, as in a web browser.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || e.ctrlKey || e.shiftKey) return;
      const by = (e.altKey && !e.metaKey && { ArrowLeft: -1, ArrowRight: 1 }[e.key]);
      if (!by) return;
      e.preventDefault();
      go(by as 1 | -1);
    };
    const onMouse = (e: globalThis.MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      go(e.button === 3 ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  }, [go]);

  const allTopics = useMemo(() => topics(names), [names]);
  const mods = useMemo(() => state.project ? learnedMods(state.project) : [], [state.project]);
  const listCount = allTopics.reduce((n, t) => n + t.items.length + t.more.length, 0);
  const term = foldSearch(query);
  const searching = term.length >= 2;
  const table = 'table' in shown ? shown.table : undefined;
  const filter = 'table' in shown ? shown.filter : undefined;

  const found = useMemo(() => {
    if (!searching) return undefined;
    const items = findItems(term, names);
    const rows = new Set(items.map(i => i.row));
    // The open list by what its rows hold too: "iron working" finds the units that need it.
    const holding = table ? findByValue(table, term).filter(row => !rows.has(row) && (!filter || matches(row, filter))) : [];
    return { items, lists: findLists(term, names), holding };
  }, [searching, term, names, table, filter]);
  const counts = useMemo(() => {
    const byTopic = new Map<string, number>();
    const add = (t: string) => byTopic.set(category(t), (byTopic.get(category(t)) ?? 0) + 1);
    found?.items.forEach(i => add(i.table));
    found?.lists.forEach(add);
    if (table) found?.holding.forEach(() => add(table));
    return byTopic;
  }, [found, table]);
  const total = found ? found.items.length + found.lists.length + found.holding.length : 0;
  // A topic the search no longer finds anything in narrows nothing.
  const topic = counts.has(within) ? within : '';

  const { lines, more } = useMemo((): { lines: Line[]; more: number } => {
    if (found) {
      const items = found.items.filter(i => !topic || category(i.table) === topic);
      const lists = found.lists.filter(t => !topic || category(t) === topic);
      const holding = table && (!topic || category(table) === topic) ? found.holding : [];
      const out: Line[] = [];
      let last = '';
      items.forEach((i, n) => {
        if (i.table !== last) out.push({ head: tableName(last = i.table) });
        out.push(itemLine(i.table, i.row, `${i.table} ${n}`, names));
      });
      const lists1: Line[] = lists.length ? [{ head: 'Lists' }, ...lists.map(t => listLine(t, names))] : [];
      const holding1: Line[] = holding.length ? [{ head: `${tableName(table!)} with “${query.trim()}” in a setting` }, ...holding.map((row, n) => itemLine(table!, row, 'with ' + n, names))] : [];
      // A name that is the whole search comes before the lists, the many that only hold it after.
      const lead = items.length <= 12 ? [...out, ...lists1, ...holding1] : lists.length <= 12 && items[0]!.rank > 1 ? [...lists1, ...out, ...holding1] : [...out, ...lists1, ...holding1];
      return all || lead.length <= FIRST_FOUND + 20 ? { lines: lead, more: 0 } : { lines: lead.slice(0, FIRST_FOUND), more: items.length + lists.length + holding.length };
    }
    if (table) {
      const { figures } = factsOf(table);
      return { more: 0, lines: rowGroups(table).flatMap((g, i) => {
        const rows = filter ? g.rows.filter(row => matches(row, filter)) : g.rows;
        return rows.length ? [...(g.head ? [{ head: g.head }] : []), ...rows.map((row, n) => itemLine(table, row, `${table} ${i} ${n}`, names, figures))] : [];
      }) };
    }
    if ('mods' in shown) return { more: 0, lines: mods.map(m => ({ key: m.id, chosen: { mod: m.id }, name: otherModName(m), note: '', count: formatCount(m.learned.columns.length + m.learned.tables.length) })) };
    const of = 'lists' in shown ? shown.lists : '';
    return { more: 0, lines: allTopics.filter(t => !of || t.name === of).flatMap(t => [...(of ? [] : [{ head: t.name }]), ...[...t.items, ...t.more].map(x => listLine(x, names))]) };
  }, [found, topic, table, filter, shown, names, all, query, mods, allTopics]);

  const visible = lines.some(l => 'chosen' in l && isSame(l.chosen, chosen)) ? chosen : undefined;
  useLayoutEffect(() => { seen.current = visible; });
  const rowCount = lines.reduce((n, l) => n + Number('chosen' in l), 0);
  const { figures = NO_FIGURES, noteHead: head = '' } = !found && table ? factsOf(table) : {};
  const noteHead = names && !found && table && reference[table]![0]?.Type ? 'Game name' : head;
  const heads = noteHead || figures.length > 0;
  const cols = (some: readonly Figure[], note: boolean) => ['minmax(0,1fr)', ...(note ? [names ? 'minmax(0,1.25fr)' : 'minmax(0,.7fr)'] : []), ...some.map(f => f.rem ? `${f.rem}rem` : width(f.head))].join(' ');
  const counted = !heads && (!!found || !table);
  const style = {
    '--gt-cols': counted ? 'minmax(0,1fr) auto' : cols(figures, false),
    '--gt-dense': counted ? 'minmax(0,1fr) auto' : cols(figures, !!noteHead),
    '--browse-cols-narrow': counted ? 'minmax(0,1fr) auto' : cols(figures.filter(f => f.drop !== 'rj-drop-2'), false),
  } as React.CSSProperties;

  const openTopic = 'lists' in shown ? shown.lists : table ? category(table) : '';
  // The list keeps one element, so its rows' size is not lost: put each new place where it was, or its chosen row in view.
  const listed = JSON.stringify([table, filter, shown, searching ? term : '', topic]);
  const drawn = useRef<{ at: number; listed: string } | null>(null);
  useLayoutEffect(() => {
    const box = list.current;
    const was = drawn.current;
    drawn.current = { at: trail.at, listed };
    if (!box || (was && was.at === trail.at && was.listed === listed)) return;
    // The same list with another row pressed stays as it lies.
    if (was && was.listed === listed && place.scroll === undefined) return;
    const put = () => {
      // Once, where it was left; after that only as far as the chosen row needs.
      if (left !== undefined) box.scrollTop = left;
      left = undefined;
      scroll.current = box.scrollTop;
    };
    let left: number | undefined = place.scroll ?? 0;
    return keepChosenShown(box, put);
  }, [trail.at, listed, place.scroll]);
  useChosenInView(list, visible);
  useChosenInView(topicColumn, `${listed} ${openTopic}`);
  useLayoutEffect(() => {
    if (details.current) details.current.scrollTop = 0;
    const to = focusNext.current;
    focusNext.current = null;
    if (!to) return;
    const target = (to === 'row' && list.current?.querySelector<HTMLElement>('.rj-browse-row')) || details.current?.querySelector<HTMLElement>('h2');
    if (to === 'row' && target?.matches('.rj-browse-row')) target.focus({ preventScroll: true });
    else target?.focus();
  }, [trail.at, chosen]);

  const search = (text: string) => {
    setAll(false);
    // Typing is one step, from the first letter to the last.
    move(now => ({ ...now, query: text, within: '', scroll: undefined }), now => now.query ? 'same' : 'new');
  };
  // Stacked, the rows lie below all the topics (gameTables.css): what a press there chose is brought into view, with the
  // focus. Not for an arrow key, which goes on through the lists of a topic.
  const byArrow = useRef(false);
  const showRows = () => {
    if (byArrow.current) return;
    setTimeout(() => {
      const box = list.current;
      if (!box?.offsetHeight || !topicColumn.current || box.getBoundingClientRect().top < topicColumn.current.getBoundingClientRect().bottom) return;
      (box.querySelector<HTMLElement>('.rj-browse-row[aria-current="true"]') ?? box.querySelector<HTMLElement>('.rj-browse-row'))?.focus({ preventScroll: true });
      box.scrollIntoView?.({ block: 'start' });
    });
  };
  const intoList = () => {
    const row = list.current?.querySelector<HTMLElement>('[aria-current="true"]') ?? list.current?.querySelector<HTMLElement>('.rj-browse-row');
    row?.focus();
    row?.click();
  };
  const whose = filter && Object.values(filter)[0];
  const whoseName = whose ? lineOfType(whose) : undefined;
  const listTitle = found ? 'Found' : table ? tableName(table) : 'mods' in shown ? 'Added by other mods' : openTopic || 'All lists';
  const missing = names ? 0 : tables.length - listCount;

  return <div className="gt-browser">
    <h1 id="editor-heading" tabIndex={-1} ref={heading}>{TITLE}</h1>
    <p className="fc-intro"><Terms>The original game. Choose an item to see what it is linked with, and to change it in your mod or, where 5CAM can, make a new one from it.</Terms></p>
    <div className="gt-tools">
      <input type="search" ref={searchBox} aria-label="Search the whole game" placeholder="Search the whole game: Swordsman, golden age, happiness" value={query}
        onChange={e => search(e.target.value)} onKeyDown={e => {
          if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
          e.preventDefault();
          intoList();
        }} />
      <div className="rj-segmented" role="group" aria-label="Size of the rows" data-rj-density-for="5cam-look-up" onClick={() => list.current && keepChosenShown(list.current)}>
        <button type="button" value="comfortable">Comfortable</button>
        <button type="button" value="compact">Compact</button>
        <button type="button" value="dense">Dense</button>
      </div>
    </div>
    <div className="gt-where">
      <button type="button" className="rj-btn rj-quiet rj-small" title={STEP_KEYS[0]} aria-disabled={trail.at === 0} onClick={() => go(-1)}><span className="rj-icon rj-i-left" aria-hidden="true" /> Back</button>
      <button type="button" className="rj-btn rj-quiet rj-small" title={STEP_KEYS[1]} aria-disabled={trail.at === trail.places.length - 1} onClick={() => go(1)}>Forward <span className="rj-icon rj-i-right" aria-hidden="true" /></button>
      <p role="status">{found && !total ? WORDS.noMatch(query) : <><strong>{listTitle}{!found && whoseName && ` · ${whoseName}`}</strong>{' '}
        <span className="fc-muted"><Terms>{found ? [found.items.length && plural(found.items.length, 'item', 'items'), found.lists.length && plural(found.lists.length, 'list', 'lists'), found.holding.length && `${plural(found.holding.length, 'entry', 'entries')} with it in a setting`].filter(Boolean).join(', ')
          : table ? plural(rowCount, 'entry', 'entries') : 'mods' in shown ? plural(mods.length, 'mod', 'mods') : plural(rowCount, 'list', 'lists')}</Terms></span></>}</p>
      {filter && !found && <button type="button" className="rj-text-btn" onClick={() => show({ table: table! }, 'row')}>Show the whole list</button>}
      {origin && !isSame(chosen, origin) && <button type="button" className="rj-text-btn" onClick={() => opens.item(origin)}>Look up the game’s {nameOfRow(origin.table, origin.row)}</button>}
    </div>
    <div className="rj-browse gt-browse">
      <div className="rj-browse-topics" role="group" aria-label="Topics" ref={topicColumn} onClick={showRows}
        onKeyDownCapture={e => { byArrow.current = /^(Arrow|Home$|End$)/.test(e.key); }} onPointerDownCapture={() => { byArrow.current = false; }}>
        {found ? <>
          <button type="button" aria-current={topic === '' ? 'true' : undefined} onClick={() => move(now => ({ ...now, within: '', scroll: undefined }), 'same')}><span>Everything found</span><span>{formatCount(total)}</span></button>
          {allTopics.filter(t => counts.has(t.name)).map(t => <button type="button" key={t.name} aria-current={topic === t.name ? 'true' : undefined}
            onClick={() => { setAll(false); move(now => ({ ...now, within: t.name, scroll: undefined }), 'same'); }}><span>{t.name}</span><span>{formatCount(counts.get(t.name)!)}</span></button>)}
        </> : <>
          {allTopics.map(t => {
            const open = t.name === openTopic;
            return <Fragment key={t.name}>
              <button type="button" aria-expanded={open} onClick={() => { if (!open) show(t.items[0] ? { table: t.items[0] } : { lists: t.name }); }}><span>{t.name}</span></button>
              {open && <TopicLists topic={t} table={table} show={show} shown={showRows} />}
            </Fragment>;
          })}
          <button type="button" aria-current={'lists' in shown && !shown.lists ? 'true' : undefined} onClick={() => show({ lists: '' })}><span>All lists</span><span>{formatCount(listCount)}</span></button>
          {mods.length > 0 && <button type="button" aria-current={'mods' in shown ? 'true' : undefined} onClick={() => show({ mods: true })}><span>Added by other mods</span><span>{formatCount(mods.length)}</span></button>}
        </>}
      </div>
      <div className="rj-browse-list gt-rows" role="group" aria-label={listTitle} data-rj-browse="5cam-look-up" ref={list} style={style}
        onScroll={e => { scroll.current = e.currentTarget.scrollTop; }}>
        {heads && lines.length > 0 && <div className="rj-browse-cols" aria-hidden="true">
          <span>Name</span>
          {noteHead && <span className="gt-dense rj-drop-1">{noteHead}</span>}
          {figures.map(f => <span key={f.column} className={`rj-num ${f.drop ?? ''}`}>{f.head}</span>)}
        </div>}
        {lines.map((l, i) => 'head' in l ? <div className="rj-browse-group" key={'head ' + i}>{l.head}</div>
          : <Row key={l.key} line={l} figures={figures} noteHead={noteHead} current={isSame(l.chosen, chosen)} choose={choose} />)}
        {more > 0 && <button type="button" className="rj-btn rj-quiet gt-more" onClick={() => {
          setAll(true);
          list.current?.querySelector<HTMLElement>('.rj-browse-row:nth-last-of-type(2)')?.focus({ preventScroll: true });
        }}>Show all {formatCount(more)}</button>}
        {found && total === 0 && <div className="gt-empty">
          <p className="rj-empty rj-inline">Try one word or a shorter one.</p>
          <button type="button" className="rj-text-btn" onClick={() => {
            search('');
            searchBox.current?.focus();
          }}>Clear the search</button>
        </div>}
        {!found && table && lines.length === 0 && <p className="rj-empty rj-inline">The game has nothing here.</p>}
        {missing > 0 && !found && 'lists' in shown && !shown.lists && <p className="fc-note gt-empty">{plural(missing, 'more list has', 'more lists have')} only the game’s own name. Turn on “Show game names” under Settings in the side list to see {missing === 1 ? 'it' : 'them'}.</p>}
      </div>
      <div className="rj-browse-details" ref={details}>
        <button className="rj-btn rj-quiet rj-small rj-browse-back" type="button">Back to the list</button>
        {visible && 'mod' in visible ? mods.filter(m => m.id === visible.mod).map(m => <OtherModDetails key={m.id} mod={m} />)
          : visible && !('mod' in visible) && visible.row ? <ItemDetails table={visible.table} row={visible.row} opens={opens} />
            : visible && !('mod' in visible) ? <ListDetails table={visible.table} open={() => show({ table: visible.table }, 'row')} />
              : found || !table ? <><h2 id="look-up-details" tabIndex={-1}>Nothing chosen</h2><p>{lines.length ? 'Choose one in the list to see it here.' : 'Search for something else, or clear the search.'}</p></>
                : <ListDetails table={table} filter={filter} whose={whoseName} />}
      </div>
    </div>
  </div>;
}

/** The lists of the open topic: those of items by name, then the rest, listed in the middle. */
function TopicLists({ topic, table, show, shown }: { /** Brings what was chosen into view. */ shown: () => void; topic: { name: string; items: string[]; more: string[] }; table: string | undefined; show: (next: Shown) => void }) {
  const press = (e: MouseEvent, next: Shown) => {
    // browse-list.js moves the focus on to the details when one of its rows is pressed and they lie below; these open a list.
    e.stopPropagation();
    show(next);
    shown();
  };
  const other = !table || !topic.items.includes(table);
  return <div className="rj-browse-list gt-lists" role="group" aria-label={`Lists of ${topic.name}`} data-rj-browse="5cam-look-up-lists" data-density="compact">
    {topic.items.map(t => <button type="button" key={t} className="rj-browse-row" aria-label={`${tableName(t)}, ${reference[t]!.length}`} aria-current={t === table ? 'true' : undefined} onClick={e => press(e, { table: t })}>
      <span>{tableName(t)}</span><span>{formatCount(reference[t]!.length)}</span></button>)}
    {topic.more.length > 0 && <button type="button" className="rj-browse-row" aria-current={other ? 'true' : undefined} onClick={e => press(e, { lists: topic.name })}>
      <span>Every list of this topic</span><span>{formatCount(topic.items.length + topic.more.length)}</span></button>}
  </div>;
}

/** The name of the item a filtered list belongs to. */
function lineOfType(type: string): string {
  for (const table of tables) {
    const row = reference[table]![0]?.Type !== undefined && reference[table]!.find(r => r.Type === type);
    if (row) return nameOfRow(table, row);
  }
  return type;
}
