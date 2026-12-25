/**
 * A city-state's values and AI priorities as they end up across this mod (its
 * own changes, the city-state of this mod it is based on, this mod's changes to
 * a game one), and the usual AI priorities of each kind, from the game's rows. Kept apart from ./cityStates.ts, which reads the
 * child-table registry: the AI priorities list's spec (./childTables/cityStates.ts)
 * offers the usual ones through this file, and must load before the registry.
 */

import type { ChildRow, ChildRowsEdit, CityStateComponent, ModComponent, ModProject, TweakComponent } from '../types';
import { componentTypeName } from '../ids';
import { DB_CITY_STATES } from './civ5db.generated';
import { baseChildRows, baseRow } from './baseRows';
import { CITY_STATE_KINDS, cityStateKind } from './cityStateKinds';
import { isNew, isTweak } from '../types';

export const FLAVOR_TABLE = 'MinorCivilization_Flavors';
export const NAMES_TABLE = 'MinorCivilization_CityNames';

/** A city-state's value in one column as it ends up. */
type CityStateValue = (column: string) => unknown;

const ownCityStates = (project: ModProject | undefined) => (project?.components ?? []).filter((c): c is CityStateComponent => isNew(c, 'cityState'));
export const ownCityState = (project: ModProject | undefined, type: string, prefix: string) => ownCityStates(project).find((c) => componentTypeName('cityState', c, prefix) === type);
export const changesTo = (project: ModProject | undefined, type: string) =>
  (project?.components ?? []).filter((c): c is TweakComponent => isTweak(c) && c.area === 'cityState' && c.row.existing === type);
export const isSet = (v: unknown) => v !== undefined && v !== '';

/**
 * Any city-state's value in a column as it ends up: one of this mod's (its own
 * change, else that of the city-state of this mod it is based on, else the
 * game's row the chain starts from), or a game city-state after this mod's
 * changes to it.
 */
export function cityStateValue(project: ModProject | undefined, type: string, prefix: string): CityStateValue {
  return (column) => {
    const seen = new Set<string>();
    let at = ownCityState(project, type, prefix);
    let from = type;
    while (at && !seen.has(at.id)) {
      seen.add(at.id);
      if (column in at.columns && isSet(at.columns[column])) return at.columns[column];
      from = at.row.new;
      at = ownCityState(project, from, prefix);
    }
    // The last change to set it wins: changes are written in the project's order.
    for (const t of changesTo(project, from).reverse()) if (column in t.columns && isSet(t.columns[column])) return t.columns[column];
    return baseRow('MinorCivilizations', from)?.[column];
  };
}

/** The value a new city-state ends with: its own, else what its base ends with. */
export function cityStateEndValue(project: ModProject | undefined, c: CityStateComponent, prefix: string): CityStateValue {
  return (column) => (column in c.columns && isSet(c.columns[column]) ? c.columns[column] : cityStateValue(project, c.row.new, prefix)(column));
}

/**
 * The rows of a game city-state's list after this mod's changes to it (`also`, the change being checked, last when
 * it is not in the project yet): the registry's one chain (childTables gameRowsAfterChanges, which also keeps a list's
 * order), read when called, as this file loads before the registry.
 */
export function gameRows(project: ModProject | undefined, type: string, table: string, also?: TweakComponent): ChildRow[] {
  const changes = [...changesTo(project, type).filter((t) => t.id !== also?.id), ...(also ? [also] : [])];
  return registry ? registry.chain(table, type, changes) : (baseChildRows(table, type) as ChildRow[]);
}

/**
 * The registry's one way to apply a list's edits: this mod's changes to a game row's list (childTables
 * gameRowsAfterChanges), and one item's edit over the rows it starts with. Handed here by the registry when it loads:
 * this file loads before it (its lists read this file), so it cannot import it.
 */
interface ListRules {
  chain: (table: string, type: string, changes: TweakComponent[]) => ChildRow[];
  edited: (table: string, rows: ChildRow[], edit: ChildRowsEdit | undefined) => ChildRow[];
}
let registry: ListRules | undefined;
export function setListRules(rules: ListRules): void {
  registry = rules;
}
/** A list's rows after one item's edit of it. */
const editedList = (table: string, rows: ChildRow[], edit: ChildRowsEdit | undefined): ChildRow[] => registry?.edited(table, rows, edit) ?? rows;

/** A row list's AI priorities as flavour → amount. */
export function priorities(rows: ChildRow[]): Map<string, number> {
  return new Map(rows.filter((r) => typeof r.FlavorType === 'string').map((r) => [String(r.FlavorType), Number(r.Flavor ?? 0)]));
}

/**
 * The usual AI priorities of each kind, worked out from the game's own rows:
 * each goal that more than half the city-states of that kind have, at its most
 * common value (Bratislava's extra City defence 5 is left out).
 */
export function usualPriorities(kind: string): ChildRow[] {
  const members = DB_CITY_STATES.filter((c) => baseRow('MinorCivilizations', c.type)?.MinorCivTrait === kind);
  const counts = new Map<string, Map<number, number>>();
  for (const m of members) {
    for (const [flavor, amount] of priorities(baseChildRows(FLAVOR_TABLE, m.type) as ChildRow[])) {
      const byValue = counts.get(flavor) ?? new Map<number, number>();
      byValue.set(amount, (byValue.get(amount) ?? 0) + 1);
      counts.set(flavor, byValue);
    }
  }
  const out: ChildRow[] = [];
  for (const [flavor, byValue] of counts) {
    const total = [...byValue.values()].reduce((a, b) => a + b, 0);
    if (total * 2 <= members.length) continue;
    const [amount] = [...byValue].sort((a, b) => b[1] - a[1])[0]!;
    out.push({ FlavorType: flavor, Flavor: amount });
  }
  return out;
}

/** The goals every kind's usual set has at the same value (Wonders, Nuke and Expansion at 0). */
function sharedPriorities(): Map<string, number> {
  const sets = CITY_STATE_KINDS.map((k) => priorities(usualPriorities(k.type)));
  const [first, ...rest] = sets;
  return new Map([...(first ?? new Map<string, number>())].filter(([f, v]) => rest.every((s) => s.get(f) === v)));
}

/** A kind's own goals: its usual set without the ones every kind shares (Maritime: Naval 8, Growth 8). */
export function kindPriorities(kind: string): ChildRow[] {
  const shared = sharedPriorities();
  return usualPriorities(kind).filter((r) => shared.get(String(r.FlavorType)) !== Number(r.Flavor));
}

/** The goals the game sets to 0 for every one of its city-states: left out, each counts as 5 instead. */
export function zeroForAll(): string[] {
  const all = DB_CITY_STATES.map((c) => priorities(baseChildRows(FLAVOR_TABLE, c.type) as ChildRow[]));
  const first = all[0] ?? new Map<string, number>();
  return [...first].filter(([f, v]) => v === 0 && all.every((m) => m.get(f) === 0)).map(([f]) => f);
}

/**
 * The usual AI priorities of the kind a city-state ends with, and the rows it
 * ends with now (`suggest` on its AI priorities list): for a new city-state
 * or a change to a game one, with this mod's other changes counted.
 */
export function usualPrioritiesOffer(item: { component: ModComponent; project?: ModProject | undefined; prefix?: string | undefined }): { words: string; rows: ChildRow[]; ends: ChildRow[] } | undefined {
  const { component: c, project } = item;
  const prefix = item.prefix ?? '';
  let kind: unknown;
  let ends: ChildRow[];
  if (isNew(c, 'cityState')) {
    kind = cityStateEndValue(project, c, prefix)('MinorCivTrait');
    ends = ownPriorityRows(project, c, prefix, new Set());
  } else if (isTweak(c) && c.area === 'cityState' && c.row.existing) {
    kind = isSet(c.columns.MinorCivTrait) ? c.columns.MinorCivTrait : cityStateValue(project, c.row.existing, prefix)('MinorCivTrait');
    ends = gameRows(project, c.row.existing, FLAVOR_TABLE, c);
  } else return undefined;
  const k = cityStateKind(kind);
  if (!k) return undefined;
  const rows = usualPriorities(k.type);
  const have = priorities(ends);
  if (rows.length === 0 || (ends.length === rows.length && rows.every((r) => have.get(String(r.FlavorType)) === Number(r.Flavor)))) return undefined;
  return { words: `The game’s ${k.label} city-states have`, rows, ends };
}

/** The AI priorities one of this mod's city-states ends with: what it keeps from its base, after its own edits. */
export function ownPriorityRows(project: ModProject | undefined, c: CityStateComponent, prefix: string, seen: Set<string>): ChildRow[] {
  if (seen.has(c.id)) return [];
  seen.add(c.id);
  return editedList(FLAVOR_TABLE, priorityRows(project, c.row.new, prefix, seen), c.lists?.[FLAVOR_TABLE]);
}

/** The AI priorities any city-state ends with: one of this mod's, or a game one after this mod's changes. */
function priorityRows(project: ModProject | undefined, type: string, prefix: string, seen = new Set<string>()): ChildRow[] {
  const own = ownCityState(project, type, prefix);
  return own ? ownPriorityRows(project, own, prefix, seen) : gameRows(project, type, FLAVOR_TABLE);
}
