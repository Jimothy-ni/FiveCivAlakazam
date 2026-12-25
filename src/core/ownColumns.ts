/**
 * A new item's own columns: since format 9 every box of a new item's own row is its `columns`, by
 * column, as a change's are. These read one column the way the generators and checks read it, so no reader
 * re-derives "set or kept". Browser-safe.
 */

import type { ModComponent, TechnologyComponent } from './types';

/** Its number in a column, when it sets one (a number); undefined when it keeps the value it starts with, or holds anything else. */
export function ownNumber(c: Pick<ModComponent, 'columns'>, column: string): number | undefined {
  const v = c.columns?.[column];
  return typeof v === 'number' ? v : undefined;
}

/** The Type or text it sets in a column, when it sets one that is not blank. */
export function ownText(c: Pick<ModComponent, 'columns'>, column: string): string | undefined {
  const v = c.columns?.[column];
  return typeof v === 'string' && v ? v : undefined;
}

/** Whether it sets a Yes/No column to Yes (1, '1' or true). */
export function ownFlagOn(c: Pick<ModComponent, 'columns'>, column: string): boolean {
  const v = c.columns?.[column];
  return v === 1 || v === '1' || v === true;
}

/** A technology's era (its Era column; '' when it has none). */
export function techEra(t: TechnologyComponent): string {
  return ownText(t, 'Era') ?? '';
}

/** A technology's square in the tree, as its GridX and GridY columns hold it (NaN for one it lacks: validation says so). */
export function techSquare(t: TechnologyComponent): { gridX: number; gridY: number } {
  const n = (v: unknown) => (typeof v === 'number' ? v : NaN);
  return { gridX: n(t.columns.GridX), gridY: n(t.columns.GridY) };
}
