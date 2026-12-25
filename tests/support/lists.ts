/**
 * Lists of a new item in tests, written the way the editors write them
 * (a new item's typed lists are its `childRows` since format 8).
 */

import type { ChildRow, ChildRowsEdit } from '../../src/core/types';

/** A yield grid: a number adds the row of its yield (replacing a kept one), 0 removes it. */
export function yieldEdit(values: Record<string, number>, column = 'Yield'): ChildRowsEdit {
  const added = Object.entries(values)
    .filter(([, n]) => n !== 0)
    .map(([y, n]) => ({ YieldType: y, [column]: n }));
  const removed = Object.entries(values)
    .filter(([, n]) => n === 0)
    .map(([y]) => ({ YieldType: y }));
  return { ...(added.length ? { added } : {}), ...(removed.length ? { removed } : {}) };
}

/** A list of names in one column (promotions, resources, terrains, …), each added. */
export function pickEdit(column: string, values: readonly string[]): ChildRowsEdit {
  return { added: values.map((v) => ({ [column]: v })) };
}

/** Flavours: each weight is an added row, 0 included (a weight of 0 is written). */
export function flavourEdit(values: Record<string, number>): ChildRowsEdit {
  return { added: Object.entries(values).map(([f, n]) => ({ FlavorType: f, Flavor: n })) };
}

/** Rows as given, added. */
export function rowsEdit(rows: ChildRow[]): ChildRowsEdit {
  return { added: rows };
}

/**
 * Keyed yield rows (`{ ResourceType, YieldType, Yield }`) from rows in the shape the typed fields had
 * (`{ resourceType, yieldType, amount }`): an amount adds the row, 0 removes the kept row of its key.
 */
export function keyedYieldEdit(column: string, keyField: string, rows: readonly Record<string, unknown>[]): ChildRowsEdit {
  const row = (r: Record<string, unknown>) => ({ [column]: String(r[keyField] ?? ''), YieldType: String(r.yieldType ?? '') });
  const added = rows.filter((r) => r.amount !== 0).map((r) => ({ ...row(r), Yield: r.amount as number }));
  const removed = rows.filter((r) => r.amount === 0).map(row);
  return { ...(added.length ? { added } : {}), ...(removed.length ? { removed } : {}) };
}

/** A building's free units, each added with its count. */
export function freeUnitsEdit(units: { unitType: string; count: number }[]): ChildRowsEdit {
  return { added: units.map((u) => ({ UnitType: u.unitType, NumUnits: u.count })) };
}

/** A building's needed buildings, by class (Building_ClassesNeededInCity holds classes). */
export function neededEdit(classes: readonly string[]): ChildRowsEdit {
  return { added: classes.map((c) => ({ BuildingClassType: c })) };
}

/** A new civilization's city or spy names: each name once, trimmed, blank lines left out (a box of names). */
export function namesEdit(column: 'CityName' | 'SpyName', names: readonly string[]): ChildRowsEdit {
  const kept = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  return kept.length ? { added: kept.map((n) => ({ [column]: n })) } : {};
}

/** A leader's attitudes (`{ MAJOR_CIV_APPROACH_WAR: 7 }`): each set one replaces its starting 5. */
export function weightEdit(column: string, values: Partial<Record<string, number>>, valueColumn = 'Bias'): ChildRowsEdit {
  return { added: Object.entries(values).map(([t, n]) => ({ [column]: t, [valueColumn]: n as number })) };
}

/** A start bias on the coast or by a river (a presence row), or none. */
export function flagEdit(column: string, on: boolean | undefined): ChildRowsEdit {
  return on ? { added: [{ [column]: 1 }] } : {};
}

/** One choice (a preferred religion), or none. */
export function oneEdit(column: string, value: string | null | undefined): ChildRowsEdit {
  return value ? { added: [{ [column]: value }] } : {};
}

/** An ability's keyed rows (`{ improvementType, yieldType, amount }`), each added; a 0 adds nothing (it wrote nothing). */
export function abilityRowsEdit(column: string, keyField: string, rows: readonly Record<string, unknown>[], amountField = 'amount', valueColumn = 'Yield'): ChildRowsEdit {
  const added = rows
    .filter((r) => r[amountField] !== 0)
    .map((r) => ({ [column]: String(r[keyField] ?? ''), ...(valueColumn === 'Yield' ? { YieldType: String(r.yieldType ?? '') } : {}), [valueColumn]: r[amountField] as number }));
  return added.length ? { added } : {};
}
