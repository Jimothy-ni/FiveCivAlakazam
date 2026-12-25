/**
 * Every column the app names exists in the game's table, read from the
 * header row of docs/reference/civ5db/<Table>.csv (the all-DLC database
 * export, the game's data) — not from the generated catalogue, which
 * is built from the same files and could drift with them.
 *
 * Walked: every table's featured, hidden and grouped columns (src/core/schema/tableFields/);
 * every tweak target's table, key, name and editable columns and stat fields
 * (tweaks.ts); the curated column lists of civ5data.ts (leader personality,
 * tweak stats, building placements); and every table, key and
 * parent column the method catalogue and the keyed-yield methods write. Every
 * hint any of these carries must say something.
 */
import { gameTableOf } from '../src/core/schema/listTables';
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { BUILDING_PLACEMENTS, COMMON_DEFINES, COMMON_LEADER_FLAVORS, PERSONALITY_FIELDS, TWEAK_QUICK_FIELDS } from '../src/core/schema/civ5data';
import { RULE_WORDS } from '../src/core/schema/defineWords';
import { METHOD_CATALOG } from '../src/core/methodCatalog';
import { BUILDING_KEYED_YIELD_METHODS } from '../src/core/methods';

const DIR = join(process.cwd(), 'docs/reference/civ5db');

const headers = new Map<string, string[] | null>();
/** A table's columns from its CSV header, or null when the export has no such table. */
function columnsOf(table: string): string[] | null {
  if (!headers.has(table)) {
    const file = join(DIR, `${table}.csv`);
    headers.set(table, existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/, 1)[0]!.split(',').map((h) => h.replace(/^"|"$/g, '')) : null);
  }
  return headers.get(table)!;
}

/** Every (table, column, where) the walk finds, checked together. */
const refs: { table: string; column: string; where: string }[] = [];
const hints: { hint: unknown; where: string }[] = [];
const ref = (table: string, column: string, where: string) => refs.push({ table, column, where });

for (const [table, fields] of Object.entries(TABLE_FIELDS)) {
  for (const column of fields.featured) ref(table, column, `tableFields ${table} featured`);
  for (const column of columnGroupColumns(fields.groups)) ref(table, column, `tableFields ${table} groups`);
  for (const h of fields.hidden ?? []) ref(table, h.column, `tableFields ${table} hidden`);
  for (const g of fields.groups) {
    for (const spec of [...(g.numbers ?? []), ...(g.texts ?? []), ...(g.flags ?? []), ...((g as { selects?: { hint?: string; column: string }[] }).selects ?? [])]) {
      if ('hint' in spec && spec.hint !== undefined) hints.push({ hint: spec.hint, where: `tableFields ${table}.${spec.column}` });
    }
  }
}
for (const t of TWEAK_TARGETS) {
  if (t.target === 'defines') continue;
  ref(t.table, t.keyColumn, `tweak ${t.target} key`);
  if (t.textColumn) ref(t.table, t.textColumn, `tweak ${t.target} name column`);
  for (const column of t.columns) ref(t.table, column, `tweak ${t.target} columns`);
  for (const f of t.quickFields) {
    ref(t.table, f.column, `tweak ${t.target} stat`);
    if (f.hint !== undefined) hints.push({ hint: f.hint, where: `tweak ${t.target}.${f.column}` });
  }
}
const targetTable = new Map(TWEAK_TARGETS.map((t) => [t.target as string, t.table]));
for (const [target, list] of Object.entries(TWEAK_QUICK_FIELDS)) {
  for (const column of list ?? []) ref(targetTable.get(target) ?? `(no table for ${target})`, column, `civ5data TWEAK_QUICK_FIELDS.${target}`);
}
// The unique ability's columns are TABLE_FIELDS.Traits (walked above); the leader personality boxes are Leaders columns.
for (const p of PERSONALITY_FIELDS) {
  ref('Leaders', p.column, 'civ5data PERSONALITY_FIELDS');
  hints.push({ hint: p.hint, where: `PERSONALITY_FIELDS.${p.column}` });
}
for (const p of BUILDING_PLACEMENTS) {
  ref('Buildings', p.column, 'civ5data BUILDING_PLACEMENTS');
  hints.push({ hint: p.hint, where: `BUILDING_PLACEMENTS.${p.column}` });
}
for (const f of COMMON_LEADER_FLAVORS) hints.push({ hint: f.hint, where: `COMMON_LEADER_FLAVORS.${f.type}` });
for (const d of COMMON_DEFINES) if (RULE_WORDS[d.name]?.hint !== undefined) hints.push({ hint: RULE_WORDS[d.name]!.hint!, where: `RULE_WORDS.${d.name}` });
for (const m of BUILDING_KEYED_YIELD_METHODS) {
  ref(m.table, m.parentColumn, `method ${m.id} parent`);
  ref(m.table, m.keyColumn, `method ${m.id} key`);
  ref(m.table, 'YieldType', `method ${m.id} yield`);
}

describe('every column the app names is a column of its table', () => {
  it('walks every column list', () => {
    expect(refs.length).toBeGreaterThan(2000);
    expect(new Set(refs.map((r) => r.table)).size).toBeGreaterThan(15);
  });

  it('every column exists in docs/reference/civ5db/<Table>.csv', () => {
    const bad = refs.filter((r) => !columnsOf(r.table)?.includes(r.column)).map((r) => `${r.where}: ${r.table}.${r.column}${columnsOf(r.table) ? '' : ' (no such table)'}`);
    expect([...new Set(bad)]).toEqual([]);
  });

  it('every table the method catalogue writes is a table of the export', () => {
    const bad: string[] = [];
    // Not tables of the gameplay database: a placeholder for the table a tweak or column edit
    // names, (…); the .modinfo file; and the text database (Language_*), which the export leaves out.
    const notGameplay = (t: string) => t.startsWith('(') || t.startsWith('.') || t.startsWith('Language_');
    // A list's own name (src/core/schema/listTables.ts) stands for the game table its rows go to.
    for (const m of METHOD_CATALOG) for (const t of m.tables) if (!notGameplay(t) && !columnsOf(gameTableOf(t))) bad.push(`${m.id}: ${t}`);
    expect(bad).toEqual([]);
  });

  it('every hint says something', () => {
    expect(hints.length).toBeGreaterThan(50);
    const blank = hints.filter((h) => typeof h.hint !== 'string' || !h.hint.trim()).map((h) => h.where);
    expect(blank).toEqual([]);
  });

  it('the defines the tweak editor features are rules of the Defines table', () => {
    const text = readFileSync(join(DIR, 'Defines.csv'), 'utf8');
    const names = new Set(text.split(/\r?\n/).slice(1).map((l) => l.split(',')[0]!.replace(/"/g, '')));
    expect(COMMON_DEFINES.map((d) => d.name).filter((n) => !names.has(n))).toEqual([]);
  });
});
