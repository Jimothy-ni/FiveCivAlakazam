/**
 * Every base-game value a hint cites is the game's. A table file under
 * src/core/schema/tableFields/ (or src/core/schema/childTables/) that cites a
 * value in a hint exports it in a `CITED` array of CitedValue; each is looked
 * up in docs/reference/civ5db/<table>.csv, on the row whose own key (Type) or
 * parent column (BuildingType for a Building_* table) is the cited type, never
 * on a row that merely mentions it in another column. An entry that names its
 * hint (`hint`) is also checked to appear in that hint.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CitedValue } from '../src/core/schema/tableFields';
import { columnSpec, columnWords } from '../src/core/schema/tableFields';
import { childTableSpec } from '../src/core/schema/childTables';
import { parseCsv } from '../src/core/vendor/modules/csv';

const modules = import.meta.glob<{ CITED?: CitedValue[] }>(['../src/core/schema/tableFields/*.ts', '../src/core/schema/childTables/*.ts'], { eager: true });
const cited = Object.entries(modules).flatMap(([file, m]) => (m.CITED ?? []).map((c) => ({ file, ...c })));

const tables = new Map<string, { header: string[]; rows: Record<string, string>[] }>();
function tableOf(table: string): { header: string[]; rows: Record<string, string>[] } | null {
  if (!tables.has(table)) {
    const path = join(process.cwd(), 'docs/reference/civ5db', `${table}.csv`);
    if (!existsSync(path)) return null;
    const [header = [], ...rows] = parseCsv(readFileSync(path, 'utf8'));
    tables.set(table, { header, rows: rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? '']))) });
  }
  return tables.get(table)!;
}

/** The column that names a row's own item: the child table's parent column, else Type, else the first column. */
export function ownColumn(table: string, header: string[]): string {
  const parent = childTableSpec(table)?.parent;
  if (parent && header.includes(parent)) return parent;
  if (header.includes('Type')) return 'Type';
  return header[0]!;
}

/** The hint an entry names, or undefined when it names none (or one that does not exist). */
function hintOf(c: CitedValue): string | undefined {
  if (!c.hint) return undefined;
  const child = /^child:(.+)$/.exec(c.hint);
  if (child) return childTableSpec(child[1]!)?.hint;
  const column = /^column:([^.]+)\.(.+)$/.exec(c.hint);
  // A box of a table only a change edits has its words in the one word source too (tableFields/changeOnly.ts).
  if (column) return (columnSpec(column[1]!, column[2]!)?.spec ?? columnWords(column[1]!, column[2]!)?.spec)?.hint;
  return undefined;
}

describe('values cited in hints', () => {
  it('finds the table files', () => {
    expect(Object.keys(modules).length).toBeGreaterThanOrEqual(11);
  });

  it('each cited value is the value of that row in the game’s data, matched on the row’s own key', () => {
    const bad = cited
      .filter((c) => {
        const t = tableOf(c.table);
        if (!t) return true;
        const key = c.keyColumn ?? ownColumn(c.table, t.header);
        return !t.rows.some(
          (r) => r[key] === c.type && String(r[c.column]) === String(c.value) && Object.entries(c.where ?? {}).every(([k, v]) => String(r[k]) === String(v))
        );
      })
      .map((c) => `${c.file}: ${c.table} ${c.type}.${c.column} = ${c.value}`);
    expect(bad).toEqual([]);
  });

  it('a type found only in another column does not count (the old check matched any column)', () => {
    // Building_FreeUnits names UNIT_WORKER in its unit column (the Pyramids' Workers); no row is the Worker's own.
    const t = tableOf('Building_FreeUnits')!;
    const key = ownColumn('Building_FreeUnits', t.header);
    expect(key).toBe('BuildingType');
    expect(t.rows.some((r) => r[key] === 'UNIT_WORKER')).toBe(false);
    expect(t.rows.some((r) => Object.values(r).includes('UNIT_WORKER'))).toBe(true);
  });

  it('an entry that names its hint is cited in that hint', () => {
    const named = cited.filter((c) => c.hint);
    expect(named.length).toBeGreaterThan(0);
    const bad = named
      .map((c) => ({ c, why: citedProblem(c, hintOf(c)) }))
      .filter((x) => x.why)
      .map(({ c, why }) => `${c.file}: ${c.hint} should cite ${c.shown ?? c.value}: ${why}`);
    expect(bad).toEqual([]);
  });

  // A figure matched as a substring let "Huge: 13" pass for 12,
  // since "1" or "3" sat elsewhere in the hint, and a figure moved to another map size passed too.
  it('catches a wrong figure, a figure tied to the wrong map size and a number that only contains it', () => {
    const at = (type: string, column: string) => cited.find((c) => c.type === type && c.column === column && c.table === 'Worlds')!;
    const huge = at('WORLDSIZE_HUGE', 'DefaultPlayers');
    const hint = hintOf(huge)!;
    expect(citedProblem(huge, hint)).toBeUndefined();
    expect(citedProblem(huge, hint.replace('Huge: 12', 'Huge: 13'))).toBeDefined();
    expect(citedProblem(huge, hint.replace('Huge: 12', 'Huge: 120'))).toBeDefined();
    // The same figure given to another size.
    expect(citedProblem({ ...huge, shown: 'Standard: 12' }, hint.replace('Huge: 12', 'Standard: 12'))).toBeDefined();
    const food = cited.find((c) => c.table === 'Yields' && c.type === 'YIELD_FOOD' && c.column === 'LakeChange')!;
    expect(citedProblem(food, hintOf(food)!.replace('Food: 1', 'Food: 2'))).toBeDefined();
    expect(citedProblem({ ...food, shown: 'Food: 11' }, 'Food: 11.')).toBeDefined();
  });
});

const SIZES = ['DUEL', 'TINY', 'SMALL', 'STANDARD', 'LARGE', 'HUGE'];
const sizeWord = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Why a cited value is not cited in its hint, or undefined: the hint holds its words (`shown`, else the value) with no
 * digit right after them; words holding a figure hold the value as a whole number (not "120" for 12); and a map size's
 * figure is said for that size (its name, or a range like "Duel to Standard" or "Large and Huge" that holds it).
 */
function citedProblem(c: CitedValue, hint: string | undefined): string | undefined {
  if (!hint) return '(no such hint)';
  const words = c.shown ?? String(c.value);
  if (!new RegExp(`${escape(words)}(?![\\d.]\\d|\\d)`).test(hint)) return `not in the hint: ${hint}`;
  // The figure as a whole number; a negative one may be said by its size ("takes off 10" for -10).
  const figure = String(c.value).replace(/^-/, '');
  if (/\d/.test(words) && !new RegExp(`(?<![\\d.])${escape(figure)}(?![\\d]|\\.\\d)`).test(words)) return `“${words}” does not hold ${c.value} as a number`;
  if (c.table === 'Worlds' && c.shown) {
    const size = c.type.replace('WORLDSIZE_', '');
    const range = /\b(Duel|Tiny|Small|Standard|Large|Huge)\b to (Duel|Tiny|Small|Standard|Large|Huge)\b/.exec(c.shown);
    const inRange = range && SIZES.indexOf(range[1]!.toUpperCase()) <= SIZES.indexOf(size) && SIZES.indexOf(size) <= SIZES.indexOf(range[2]!.toUpperCase());
    if (!inRange && !new RegExp(`\\b${sizeWord(size)}\\b`).test(c.shown)) return `“${c.shown}” is not said for ${sizeWord(size)}`;
  }
  return undefined;
}
