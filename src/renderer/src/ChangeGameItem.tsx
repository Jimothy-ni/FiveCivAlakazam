import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WORDS } from '../../core/vocabulary';
import { focusEditorHeading, formatCount, plural } from './analysis';
import { byPurpose, CHANGE_AREAS, gameItems, openItemChange, purposeOfArea, type GameItem } from './addChoices';
import { existingItemChange } from './existingItemChange';
import { useShowGameNames } from './gameNames';
import { useChosenInView } from './chosenInView';
import { useAppState } from './state';
import { foldSearch } from './ui';
import './gameTables.css';
import { Terms } from './terms';
import { quotedName } from '../../core/format';

const kindGroups = byPurpose(CHANGE_AREAS, (a) => purposeOfArea(a.target));
const NOTHING_CHOSEN = 'Choose an item first';

const ItemRow = memo(function ItemRow({ item, current, choose }: { item: GameItem; current: boolean; choose: (item: GameItem) => void }) {
  // Named by itself: a row out of sight gives a screen reader nothing of its content (gameTables.css content-visibility).
  return <button type="button" className="rj-browse-row" aria-label={[item.label, item.detail].filter(Boolean).join(', ')} aria-current={current ? 'true' : undefined} onClick={() => choose(item)}>
    <span>{item.label}</span>{item.detail && <> <small>{item.detail}</small></>}
  </button>;
});

/**
 * Change one of the game's own items, in two columns side by side: its kind, then the item, with one search over both.
 * The picks stay on this page until you confirm; confirming opens this mod's change of that item if it has one, so no
 * duplicate is made.
 */
export function ChangeGameItem({ area: initialArea }: { area?: string | undefined }) {
  const { state, dispatch } = useAppState();
  const gameNames = useShowGameNames();
  const [area, setArea] = useState(() => CHANGE_AREAS.some((t) => t.target === initialArea) ? initialArea! : '');
  const [chosen, choose] = useState<GameItem>();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const kindList = useRef<HTMLDivElement>(null);
  const itemList = useRef<HTMLDivElement>(null);
  const term = foldSearch(query);
  const searching = term.length >= 2;

  const found = useMemo(() => {
    const items = gameItems(gameNames);
    if (!searching) return items;
    const rank = (i: GameItem) => i.term === term ? 0 : i.term.startsWith(term) ? 1 : i.term.includes(term) ? 2 : 3;
    return items.filter((i) => i.all.includes(term) || i.code.includes(term)).map((i) => ({ i, at: rank(i) + (purposeOfArea(i.area.target) === 'Advanced' ? 0.5 : 0) }))
      .sort((a, b) => a.at - b.at).map(({ i }) => i);
  }, [gameNames, searching, term]);
  const counts = useMemo(() => {
    const by = new Map<string, number>();
    for (const i of found) by.set(i.area.target, (by.get(i.area.target) ?? 0) + 1);
    return by;
  }, [found]);
  // A kind the search finds nothing in is hidden, and gives way to all of them.
  const kind = counts.has(area) ? area : '';
  const groups = useMemo(() => {
    const by = new Map<string, GameItem[]>();
    for (const i of found) {
      if (kind && i.area.target !== kind) continue;
      const head = kind ? i.group : i.area.areaLabel;
      (by.get(head) ?? by.set(head, []).get(head)!).push(i);
    }
    // Every kind, with nothing searched: in the order of the kinds beside them.
    return kind || searching ? [...by] : kindGroups.flatMap(({ items }) => items.flatMap((t) => (by.has(t.areaLabel) ? [[t.areaLabel, by.get(t.areaLabel)!] as [string, GameItem[]]] : [])));
  }, [found, kind, searching]);
  useLayoutEffect(() => { if (itemList.current) itemList.current.scrollTop = 0; }, [kind, term]);
  useChosenInView(kindList, `${kind} ${term}`);
  useChosenInView(itemList, `${kind} ${term}`);

  if (!state.project) return null;
  // One that a search or another kind has hidden is no longer chosen.
  const item = groups.flatMap(([, items]) => items).find((i) => i.area === chosen?.area && i.value === chosen.value);
  const existing = item && existingItemChange(state.project.components, item.area.target, item.value, { originId: state.toolOrigin });
  const shown = groups.reduce((n, [, items]) => n + items.length, 0);
  const pickKind = (next: string) => {
    if (next === kind) return;
    setArea(next);
    choose(undefined);
  };
  function open() {
    if (!item) return;
    focusEditorHeading();
    openItemChange(dispatch, state.project!.components, item.area.target, item.value, state.toolOrigin);
  }
  return <div className="editor rj-form fc-change-item">
    <h1 id="editor-heading" tabIndex={-1}>Change a game item</h1>
    <p className="fc-intro"><Terms>Change an item for everyone who uses this mod. For example, find Scout, then under Abilities give Scouts a starting promotion.</Terms></p>
    <div className="fc-add-search">
      <label htmlFor={searchId}>Find the item by name</label>
      <input id={searchId} type="search" value={query} placeholder="For example, Swordsman or Granary" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
        e.preventDefault();
        const row = itemList.current?.querySelector<HTMLElement>('[aria-current="true"]') ?? itemList.current?.querySelector<HTMLElement>('.rj-browse-row');
        row?.focus();
        row?.click();
      }} />
      <span className="rj-visually-hidden" role="status">{searching ? `${plural(found.length, 'item', 'items')} found.` : ''}</span>
    </div>
    <div className="rj-pick-columns">
      <div className="rj-pick-column" data-field="area">
        <h2 className="fc-column-head">Kind</h2>
        <div className="rj-browse-list" role="group" aria-label="Kind" data-rj-browse="5cam-change-kinds" data-density="compact" ref={kindList}>
          <button type="button" className="rj-browse-row" aria-label={`All kinds, ${plural(found.length, 'item', 'items')}`} aria-current={kind === '' ? 'true' : undefined} onClick={() => pickKind('')}><span>All kinds</span><span>{formatCount(found.length)}</span></button>
          {kindGroups.map(({ purpose, items }) => {
            const kinds = items.filter((t) => counts.has(t.target));
            return kinds.length > 0 && [<div className="rj-browse-group" key={purpose}>{purpose}</div>, ...kinds.map((t) => (
              <button type="button" key={t.target} className="rj-browse-row" aria-label={`${t.areaLabel}, ${plural(counts.get(t.target)!, 'item', 'items')}`} aria-current={t.target === kind ? 'true' : undefined} onClick={() => pickKind(t.target)}>
                <span>{t.areaLabel}</span><span>{formatCount(counts.get(t.target)!)}</span>
              </button>
            ))];
          })}
        </div>
      </div>
      <div className="rj-pick-column" data-field="row">
        <h2 className="fc-column-head">Item</h2>
        <div className="rj-browse-list" role="group" aria-label="Item" data-rj-browse="5cam-change-items" data-density="compact" ref={itemList}>
          {groups.map(([head, items]) => [<div className="rj-browse-group" key={head}>{head}</div>, ...items.map((i) => (
            <ItemRow key={i.area.target + ':' + i.value} item={i} current={i === item} choose={choose} />
          ))])}
          {shown === 0 && <p className="rj-empty rj-inline">{WORDS.noMatch(query)} Try a shorter name, or clear the search and choose a kind.</p>}
        </div>
      </div>
    </div>
    <p className="rj-note" role="status">
      {!item ? '' :
        existing ? `${quotedName(existing.name)} already changes ${item.label}. Opening it keeps your work.` : `This adds a change of ${item.label} to your mod.`}
    </p>
    <button type="button" className="rj-btn" aria-disabled={!item} onClick={open}>
      {existing ? `Open ${existing.name}` : item ? `Change the game’s ${item.label}` : NOTHING_CHOSEN}
    </button>
  </div>;
}
