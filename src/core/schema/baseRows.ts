/**
 * What a new item keeps from the base row it is based on, read from the
 * generated ./baseRows.generated.ts (tools/generate-civ5db.mjs writes it from
 * docs/reference/civ5db). Editors use it for the "Keep (2)" placeholder of a
 * blank box and for the list "What it keeps from <base>"; core can use it for
 * validation and preview. Browser-safe, no React.
 *
 * A base that is not a base-game row (this project's own component, a typo)
 * gives `undefined` / no rows: the box then says only "Keep".
 */

import type { ComponentKind, YieldKey } from '../types';
import { BASE_CHILD, BASE_MAIN, type BaseCell } from './baseRows.generated';
import { DB_TYPE_PACKAGES } from './civ5db.generated';
import { cloneChildTables, type CloneChildRole } from './cloneCoverage';

// A row is looked up by whatever Type a project file holds, and "constructor" is a name every JavaScript object answers
// to: with nothing behind them, these tables hold the game's Types and no others.
for (const t of [...Object.values(BASE_MAIN), ...Object.values(BASE_CHILD)]) Object.setPrototypeOf(t.rows, null);
Object.setPrototypeOf(DB_TYPE_PACKAGES, null);

/** A base row's values by column (empty cells left out). */
export type BaseValues = Readonly<Record<string, string | number>>;

/** One child row as column → value (the parent column left out, empty cells left out). */
type BaseChildRow = Readonly<Record<string, string | number>>;

const withoutNulls = (cells: Record<string, BaseCell>): Record<string, string | number> => {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(cells)) if (v !== null) out[k] = v;
  return out;
};

const mainCache = new Map<string, BaseValues | undefined>();

/**
 * The base-game row `type` of `table` (Units, Buildings, Policies, …): every
 * column a box shows, text keys and art left out. Undefined when `type` is not
 * a base row of that table (a project's own component, or no table data).
 */
export function baseRow(table: string, type: string | null | undefined): BaseValues | undefined {
  if (!type) return undefined;
  const key = `${table}\u0000${type}`;
  if (mainCache.has(key)) return mainCache.get(key);
  const t = BASE_MAIN[table];
  const row = t?.rows[type];
  const value = t && row ? Object.freeze(withoutNulls({ ...t.usual, ...row })) : undefined;
  mainCache.set(key, value);
  return value;
}

/** Whether `table` has base rows here (so a blank box can say "Keep (N)"). */
export function hasBaseRows(table: string): boolean {
  return BASE_MAIN[table] !== undefined;
}

/**
 * Lists whose rows have no key of their own in the game
 * (the same row may be there twice: an army's places), by table: each row is told apart by its place, 1 for the first, in a column of this name that the
 * game's table does not have. The rows are read numbered, and written whole, in that order, without it
 * (generate/childRows.ts; childTables `place`).
 */
// GameSpeed_Turns: the calendar's steps, read in row order (CvInfos.cpp 3533-3543, no ORDER BY; the game's
// own Lua reads them ORDER BY rowid, GameCalendarUtilities.lua 42), and two steps may have the same months per turn.
export const PLACED_LISTS: Readonly<Record<string, string>> = { MultiUnitFormation_SlotEntries: 'Place', VictoryPointAwards: 'Place', GameSpeed_Turns: 'Place' };

/** The columns of a copied child table, without its parent column (a placed list's place first); undefined for a table not copied. */
export function baseChildColumns(table: string): readonly string[] | undefined {
  const columns = BASE_CHILD[table]?.columns;
  const place = PLACED_LISTS[table];
  return columns && place ? [place, ...columns] : columns;
}

/**
 * Tables the game reads into one value per key, the last row read winning, by their key columns: a parent's twin rows
 * (the Forbidden Palace's Happiness flavour, 250 then 10) are one setting in the game, the last. Their rows are read
 * here as the game ends with them, so the view, the editors and the generators show and keep that one
 * (tests/child-table-keys.test.ts).
 * - Flavours: CvDatabaseUtility::SetFlavors → PopulateArrayByValue (CvDatabaseUtility.cpp), `pArray[idx] = value` per row.
 * - Civilization_UnitClassOverrides: CvCivilizationInfo::CacheInfo (CvInfos.cpp 2394), `m_piCivilizationUnits[idx] = unitID` per row.
 */
export const ONE_VALUE_PER_KEY: Readonly<Record<string, readonly string[]>> = {
  Unit_Flavors: ['FlavorType'],
  Building_Flavors: ['FlavorType'],
  Policy_Flavors: ['FlavorType'],
  Technology_Flavors: ['FlavorType'],
  Leader_Flavors: ['FlavorType'],
  Civilization_UnitClassOverrides: ['UnitClassType'],
};

/**
 * Rows as a reader is shown them: one the game's table holds twice, every setting the same (the Inquisitor's role, a city
 * name of Greece), once. An `ID` tells no one anything. The rows of a placed list differ by their place, so each stays.
 */
export function shownOnce<T extends Readonly<Record<string, unknown>>>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const all = JSON.stringify(Object.entries(row).filter(([k]) => k !== 'ID'));
    return !seen.has(all) && !!seen.add(all);
  });
}

/** The rows of the child table `table` whose parent is `parentType`, as column → value. */
export function baseChildRows(table: string, parentType: string | null | undefined): BaseChildRow[] {
  const t = BASE_CHILD[table];
  if (!t || !parentType) return [];
  const place = PLACED_LISTS[table];
  const one = ONE_VALUE_PER_KEY[table];
  // An own key only: a hand edit may name anything, "constructor" too.
  const all = Object.hasOwn(t.rows, parentType) ? t.rows[parentType]! : [];
  // A key read twice is the last row's: the earlier ones are left out.
  const keyAt = one ? one.map((c) => t.columns.indexOf(c)) : [];
  const kept = one ? all.filter((r, i) => !all.slice(i + 1).some((later) => keyAt.every((k) => later[k] === r[k]))) : all;
  return kept.map((cells, at) => {
    const row: Record<string, string | number> = place ? { [place]: at + 1 } : {};
    t.columns.forEach((c, i) => {
      const v = cells[i];
      // A column of text keys is stored without the prefix most of them share (`strip`); one without it is marked "~".
      if (v !== null && v !== undefined) row[c] = t.strip?.[c] !== undefined && typeof v === 'string' ? (v.startsWith('~') ? v.slice(1) : `${t.strip[c]}${v}`) : v;
    });
    return row;
  });
}

/**
 * The yields of a `(parent, YieldType, <amount>)` child table as a map, for the
 * Keep placeholders of a yield editor: Building_YieldChanges of the Market gives
 * `{ YIELD_GOLD: 1 }`. The amount column is the one numeric column besides
 * YieldType (Yield, YieldChange, …).
 */
export function baseYields(table: string, parentType: string | null | undefined): Partial<Record<YieldKey, number>> {
  const out: Partial<Record<YieldKey, number>> = {};
  for (const row of baseChildRows(table, parentType)) {
    const y = row.YieldType;
    const amount = Object.entries(row).find(([k, v]) => k !== 'YieldType' && typeof v === 'number')?.[1];
    if (typeof y === 'string' && typeof amount === 'number') out[y as YieldKey] = amount;
  }
  return out;
}

/** The child rows a new item of `kind` based on `sourceType` starts with, per copied table (tables with no rows left out). */
export function inheritedChildRows(
  kind: ComponentKind,
  sourceType: string | null | undefined
): { table: string; parent: string; role: CloneChildRole; rows: BaseChildRow[] }[] {
  if (!sourceType) return [];
  return cloneChildTables(kind)
    .map((c) => ({ table: c.table, parent: c.parentColumn, role: c.role, rows: baseChildRows(c.table, sourceType) }))
    .filter((t) => t.rows.length > 0);
}
