/**
 * A new civilization's lists, read the way its generator and its editor read
 * them. A new civilization is written fresh, so it keeps no row of the
 * game's: what a list ends with is the rows it adds (or, for its leader's
 * goals and attitudes, the starting rows at 5 with its own on top, which the
 * list model gives through the spec's `startsWith`). Browser-safe.
 */

import type { ChildRowsEdit, ModComponent } from '../types';
import { childTableSpec, inOrder } from './childTables';

/** What the spies of a new civilization with no spy names are called: the game crashes with none (generate/civilization.ts). */
export const STAND_IN_SPY_NAME = 'Agent';

export type NameList = 'Civilization_CityNames' | 'Civilization_SpyNames';

const NAME_COLUMN: Record<NameList, string> = { Civilization_CityNames: 'CityName', Civilization_SpyNames: 'SpyName' };

/** A list of names whose text keys are numbered (`ChildRowsEdit.keyNumbers`). */
export const isNameList = (table: string): table is NameList => table in NAME_COLUMN;

/** The names of one list's edit, first to last (blank ones left out). */
function namesOf(table: NameList, edit: ChildRowsEdit | undefined): string[] {
  const spec = childTableSpec(table);
  const rows = spec ? inOrder(spec, edit?.added ?? [], edit?.order) : (edit?.added ?? []);
  return rows.map((r) => String(r[NAME_COLUMN[table]] ?? '')).filter((n) => n.trim());
}

/** The words of a list of names (city names first to last: the first is the capital's), blank ones left out. */
export function civNames(c: Pick<ModComponent, 'lists'>, table: NameList): string[] {
  return namesOf(table, c.lists?.[table]);
}

/** The next number a new name's key takes: above every number stored or reserved. */
function nextNumber(edit: ChildRowsEdit | undefined): number {
  const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
  return Math.max(whole(edit?.keyNext) ? edit.keyNext : 0, ...Object.values(edit?.keyNumbers ?? {}).filter(whole).map((n) => n + 1), 0);
}

/**
 * The number each name's text key takes (`TXT_KEY_CITY_NAME_<civ>_<n>`): its stored one (`ChildRowsEdit.keyNumbers`),
 * else the next after the highest used, in order. With none stored, 0, 1, … in order, as format 7 numbered them.
 */
export function nameKeyNumbers(names: readonly string[], edit: ChildRowsEdit | undefined): number[] {
  // Own entries only: a name is any words ("constructor" too).
  const stored = new Map(Object.entries(edit?.keyNumbers ?? {}));
  let next = nextNumber(edit);
  return names.map((n) => stored.get(n) ?? next++);
}

/**
 * The edit `after` of a list of names with every name's number stored, as an editor writes it: a name that was in
 * `before` keeps its number, whatever was removed, edited or added around it; a name taken out keeps its number in the
 * store, so it gets it back if it returns (Undo, or typed again), and no other name is ever given it; a new name takes
 * the next number after every number the list has used. `renamed`: a name typed over in place (one line changed),
 * which keeps its number. A number two names share, or one that is not a whole number (a hand edit), is kept by the
 * first name only, so any edit mends the list.
 */
export function numberedNames(table: NameList, before: ChildRowsEdit | undefined, after: ChildRowsEdit, renamed?: { from: string; to: string }): ChildRowsEdit {
  const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
  const old = namesOf(table, before);
  const numbers = nameKeyNumbers(old, before);
  const current = new Map<string, number>();
  const taken = new Set<number>();
  old.forEach((n, i) => {
    const k = numbers[i];
    if (whole(k) && !taken.has(k) && !current.has(n)) {
      taken.add(k);
      current.set(n, k);
    }
  });
  // Names taken out earlier, with their numbers (none another name holds).
  const retired = new Map(Object.entries(before?.keyNumbers ?? {}).filter((e): e is [string, number] => whole(e[1]) && !current.has(e[0]) && !taken.has(e[1])));
  const all = new Map([...retired, ...current]);
  let next = nextNumber(before);
  for (const k of all.values()) next = Math.max(next, k + 1);
  const now = namesOf(table, after);
  if (renamed && current.has(renamed.from) && !now.includes(renamed.from) && !all.has(renamed.to)) {
    all.set(renamed.to, current.get(renamed.from)!);
    all.delete(renamed.from);
  }
  const used = new Set<number>();
  for (const n of now) {
    let k = all.get(n);
    if (k === undefined || used.has(k)) {
      k = next++;
      all.set(n, k);
    }
    used.add(k);
  }
  return { ...after, keyNumbers: Object.fromEntries(all), keyNext: next };
}

/** The values a one-column list adds (its kinds of land, its religion). */
function added(c: Pick<ModComponent, 'lists'>, table: string, column: string): string[] {
  return (c.lists?.[table]?.added ?? []).map((r) => String(r[column] ?? '')).filter(Boolean);
}

/** Its start bias, as the four lists hold it: the coast, a river, the kinds of land it prefers and avoids. */
export function civStartBias(c: Pick<ModComponent, 'lists'>): { ocean: boolean; river: boolean; priority: string[]; avoid: string[] } {
  const on = (table: string, column: string) => (c.lists?.[table]?.added ?? []).some((r) => Number(r[column]) === 1);
  return {
    ocean: on('Civilization_Start_Along_Ocean', 'StartAlongOcean'),
    river: on('Civilization_Start_Along_River', 'StartAlongRiver'),
    priority: added(c, 'Civilization_Start_Region_Priority', 'RegionType'),
    avoid: added(c, 'Civilization_Start_Region_Avoid', 'RegionType'),
  };
}

/** Its preferred religion, if it has one. */
export function civReligion(c: Pick<ModComponent, 'lists'>): string | undefined {
  return added(c, 'Civilization_Religions', 'ReligionType')[0];
}

/** The goals or attitudes its leader sets away from the starting 5, by type (a list's added rows). */
export function leaderWeights(c: Pick<ModComponent, 'lists'>, table: 'Leader_Flavors' | 'Leader_MajorCivApproachBiases' | 'Leader_MinorCivApproachBiases'): Record<string, number> {
  const [key, value] = table === 'Leader_Flavors' ? ['FlavorType', 'Flavor'] : [table === 'Leader_MajorCivApproachBiases' ? 'MajorCivApproachType' : 'MinorCivApproachType', 'Bias'];
  return Object.fromEntries((c.lists?.[table]?.added ?? []).filter((r) => typeof r[key] === 'string' && r[key]).map((r) => [r[key] as string, Number(r[value])]));
}
