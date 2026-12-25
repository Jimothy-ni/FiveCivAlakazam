/**
 * The rows a new item of a shared list starts with (src/core/schema/listTables.ts): its base's, as this mod leaves
 * them, written as the new item's own rows (`startsWith`) rather than copied when the game loads, so the game gets
 * exactly what its list shows whatever order the files run in.
 *
 * "As this mod leaves them": the base's game rows after this mod's changes to it on
 * the same side, plus every row this mod writes for the base from the other side (a promotion of this mod offered to
 * Melee units is one a unit type "able to take what Melee units can" takes too), plus, for a base of this mod's own,
 * that item's every row. A new item's rows feed the others' (a unit type's rows are another promotion's rows seen from
 * the other side), so the whole table is worked out at once, to the smallest set of rows that holds for every item (a
 * fixed point; every step only adds), for a project at a time.
 */

import type { ChildRow, ChildRowKey, ModComponent, ModProject } from '../../types';
import { basedOn, isTweak, kindOf, noCopiedEffects } from '../../types';
import { componentTypeName } from '../../ids';
import { BASE_CHILD } from '../baseRows.generated';
import { baseChildRows } from '../baseRows';
import { LIST_GAME_TABLES } from '../listTables';
import type { KeptContext } from './types';

/** The four lists of the two shared game tables, with the component area that writes each. */
const LISTS: Readonly<Record<string, { area: string; game: string; parent: string; key: string }>> = Object.fromEntries(
  Object.entries(LIST_GAME_TABLES).flatMap(([alias, { table, parent }]) => {
    const native = BASE_CHILD[table]?.parent ?? '';
    return [
      [alias, { area: aliasArea(alias), game: table, parent, key: native }],
      [table, { area: aliasArea(table), game: table, parent: native, key: parent }],
    ];
  })
);

function aliasArea(list: string): string {
  return ({ UnitCombat_Promotions: 'unitCombat', UnitPromotions_UnitCombats: 'promotion', Goody_Handicaps: 'goodyHut', HandicapInfo_Goodies: 'handicap' } as Record<string, string>)[list] ?? '';
}

/** A row of the game table, both its columns: "parent value \0 key value" of the game table's own (native) list. */
type Pair = string;

interface Writer {
  c: ModComponent;
  list: string;
  own: string;
  base: string | undefined;
  added: ChildRow[];
  removed: ChildRowKey[];
  fresh: boolean;
}

const cache = new Map<string, Map<string, ChildRow[]>>();

/** Every new item's start rows of the shared table `game` in a project, by component id. */
function startsOf(game: string, project: ModProject, prefix: string): Map<string, ChildRow[]> {
  const lists = Object.entries(LISTS).filter(([, l]) => l.game === game);
  const native = lists.find(([name]) => name === game)![1];
  // A pair as the native list reads it: its parent's value, then its key's.
  const pairOf = (list: string, parentValue: string, row: ChildRowKey): Pair | undefined => {
    const l = LISTS[list]!;
    const other = row[l.key];
    if (other === undefined || other === '') return undefined;
    return l.parent === native.parent ? `${parentValue}\u0000${String(other)}` : `${String(other)}\u0000${parentValue}`;
  };
  const writers: Writer[] = [];
  for (const c of project.components) {
    for (const [list, l] of lists) {
      if (c.area !== l.area) continue;
      const edit = c.lists?.[list] ?? {};
      const own = isTweak(c) ? c.row.existing : componentTypeName(c.area, c, prefix);
      if (!own) continue;
      writers.push({ c, list, own, base: isTweak(c) ? undefined : basedOn(c), added: edit.added ?? [], removed: edit.removed ?? [], fresh: !isTweak(c) });
    }
  }
  const signature = JSON.stringify([game, prefix, writers.map((w) => [w.c.id, w.list, w.own, w.base, w.added, w.removed, noCopiedEffects(w.c)])]);
  const hit = cache.get(signature);
  if (hit) return hit;

  // The game's rows, then this mod's changes in the project's order.
  const game0 = new Set<Pair>();
  for (const parentValue of Object.keys(BASE_CHILD[game]?.rows ?? {})) {
    for (const row of baseChildRows(game, parentValue)) {
      const p = pairOf(game, parentValue, row);
      if (p) game0.add(p);
    }
  }
  for (const w of writers.filter((x) => !x.fresh)) {
    for (const k of w.removed) {
      const p = pairOf(w.list, w.own, k);
      if (p) game0.delete(p);
    }
    for (const r of w.added) {
      const p = pairOf(w.list, w.own, r);
      if (p) game0.add(p);
    }
  }
  // The rows each new item writes, from its start rows; its start rows, from its base's rows in the whole table.
  const starts = new Map<string, Set<string>>(writers.filter((w) => w.fresh).map((w) => [w.c.id, new Set<string>()]));
  const keyOf = (w: Writer, p: Pair): string | undefined => {
    const [a, b] = p.split('\u0000') as [string, string];
    const l = LISTS[w.list]!;
    const [parentValue, other] = l.parent === native.parent ? [a, b] : [b, a];
    return parentValue === w.base ? other : undefined;
  };
  for (let round = 0; round < 64; round++) {
    const all = new Set(game0);
    for (const w of writers.filter((x) => x.fresh)) {
      const ends = new Set([...starts.get(w.c.id)!].filter((v) => !w.removed.some((k) => String(k[LISTS[w.list]!.key]) === v)));
      for (const r of w.added) if (r[LISTS[w.list]!.key] !== undefined) ends.add(String(r[LISTS[w.list]!.key]));
      for (const v of ends) {
        const p = pairOf(w.list, w.own, { [LISTS[w.list]!.key]: v });
        if (p) all.add(p);
      }
    }
    let changed = false;
    for (const w of writers.filter((x) => x.fresh)) {
      if (!w.base || (noCopiedEffects(w.c) && w.list !== 'UnitCombat_Promotions' && w.list !== 'Goody_Handicaps')) continue;
      const set = starts.get(w.c.id)!;
      for (const p of all) {
        const v = keyOf(w, p);
        if (v === undefined || set.has(v)) continue;
        set.add(v);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const out = new Map<string, ChildRow[]>();
  // In the order found: the base's game rows first, as the game holds them.
  for (const w of writers.filter((x) => x.fresh)) out.set(w.c.id, [...starts.get(w.c.id)!].map((v) => ({ [LISTS[w.list]!.key]: v }) as ChildRow));
  if (cache.size > 64) cache.clear();
  cache.set(signature, out);
  return out;
}

/** The rows a new item of a shared list starts with: its base's as this mod leaves them (see the file's head). */
export function startRowsFromBase(list: string, item: KeptContext): ChildRow[] {
  const c = item.component;
  const l = LISTS[list];
  if (!l || !('new' in c.row) || isTweak(c) || kindOf(c) !== l.area) return [];
  const base = basedOn(c);
  if (!base) return [];
  // With no project (a reader with the item alone): the game's rows of the base.
  if (!item.project || !item.project.components.some((x) => x.id === c.id)) {
    if (noCopiedEffects(c) && list !== 'UnitCombat_Promotions' && list !== 'Goody_Handicaps') return [];
    return (baseChildRows(list, base) as ChildRow[]).map((r) => ({ [l.key]: r[l.key]! }) as ChildRow);
  }
  // Computing the signature scans all writers. A view pass has a fixed project and prefix,
  // so even that scan only needs to happen once per shared table.
  let starts = item.sharedStarts?.get(l.game);
  if (!starts) {
    starts = startsOf(l.game, item.project, item.prefix ?? '');
    item.sharedStarts?.set(l.game, starts);
  }
  return starts.get(c.id) ?? [];
}
