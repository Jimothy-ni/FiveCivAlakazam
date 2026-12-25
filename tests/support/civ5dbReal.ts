/**
 * Real-data SQL dry-run: load tables of the all-DLC database export
 * (docs/reference/civ5db/*.csv) into an in-memory SQLite database, run a
 * project's generated SQL against it, and query the result.
 *
 * Unlike ./sqlFixture (a schema inferred from the SQL, seeded by hand), this
 * holds every row the game has, so a clone test can compare a source row's
 * child tables with its clone's and find the table nobody thought of.
 * Civilizations' companion art SQL is skipped by `generatedSql` unless asked
 * for: it reads tables (Civilizations, Leaders) the XML half would insert into.
 */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../../src/core/vendor/modules/csv';
import { generateMod } from '../../src/core/generate';
import type { ModProject } from '../../src/core/types';

const DIR = join(__dirname, '../../docs/reference/civ5db');

/**
 * The game program's sound tables (Civ5EngineDatabaseSchema.sql, kept in tests/fixtures/civ5-schema.json by
 * tools/extract-civ5-schema.mjs): empty in the export, which lists fewer of their columns than the program makes
 * (Audio_2DSounds' TaperSoundtrackVolume and Priority).
 */
const ENGINE_COLUMNS: Readonly<Record<string, string[]>> = Object.fromEntries(
  Object.entries((JSON.parse(readFileSync(join(__dirname, '../fixtures/civ5-schema.json'), 'utf8')) as { tables: Record<string, { from: string; columns: { name: string }[] }> }).tables)
    .filter(([, t]) => t.from === 'SQL/Civ5EngineDatabaseSchema.sql')
    .map(([name, t]) => [name, t.columns.map((c) => c.name)]),
);

/** Class tables whose ID is the game's integer primary key (so an omitted ID is auto-assigned). */
const INTEGER_PK = new Set(['UnitClasses', 'BuildingClasses']);

const cache = new Map<string, string[][]>();
function table(name: string): string[][] {
  let rows = cache.get(name);
  if (!rows) cache.set(name, (rows = parseCsv(readFileSync(join(DIR, `${name}.csv`), 'utf8'), ',', { strict: true })));
  return rows;
}

/** One export table as parsed CSV: the header row, then the data rows (cached). */
export function exportTableRows(name: string): string[][] {
  return table(name);
}

/** Every table name in the export matching `pattern`. */
export function exportTables(pattern: RegExp): string[] {
  return readdirSync(DIR)
    .filter((f) => f.endsWith('.csv'))
    .map((f) => f.slice(0, -4))
    .filter((t) => pattern.test(t));
}

/**
 * Columns whose empty cells are empty text in the game's own database, where every other empty cell is NULL (read from
 * the database the game keeps: cache/Civ5DebugDatabase.db). `IS NULL` does not find them there.
 */
export const EMPTY_TEXT: Readonly<Record<string, readonly string[]>> = {
  ArtDefine_UnitInfos: ['Formation', 'UnitFlagAtlas', 'IconAtlas'],
  ArtDefine_UnitMemberInfos: ['Domain', 'MaterialTypeTag', 'MaterialTypeSoundOverrideTag'],
  ArtDefine_UnitMemberCombats: ['DisableActions', 'RushAttackFormation'],
  ArtDefine_UnitMemberCombatWeapons: ['ID', 'HitEffect', 'WeaponTypeTag', 'WeaponTypeSoundOverrideTag'],
};

/** A fresh database holding every export table whose name matches `pattern`. */
export function realDb(pattern: RegExp): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  for (const name of exportTables(pattern)) {
    const [head, ...rows] = table(name);
    const extra = rows.length === 0 ? (ENGINE_COLUMNS[name] ?? []).filter((c) => !head!.includes(c)) : [];
    const cols = [...head!, ...extra].map((h) => (INTEGER_PK.has(name) && h === 'ID' ? '"ID" INTEGER PRIMARY KEY' : `"${h}"`));
    db.exec(`CREATE TABLE "${name}" (${cols.join(', ')});`);
    const insert = db.prepare(`INSERT INTO "${name}" (${head!.map((h) => `"${h}"`).join(", ")}) VALUES (${head!.map(() => "?").join(", ")})`);
    db.exec('BEGIN');
    for (const r of rows) {
      insert.run(
        ...head!.map((h, i) => {
          const v = r[i] ?? '';
          if (v === '') return EMPTY_TEXT[name]?.includes(h) ? '' : null;
          return /^-?\d+$/.test(v) ? Number(v) : v;
        })
      );
    }
    db.exec('COMMIT');
  }
  return db;
}

/** The project's generated SQL, in load order (civ art SQL only when asked). */
export function generatedSql(project: ModProject, opts: { civArt?: boolean } = {}): string {
  return generateMod(project)
    .files.filter((f) => f.path.endsWith('.sql') && (opts.civArt || !/Civ_.*_Art\.sql$/.test(f.path)))
    .map((f) => f.content)
    .join('\n');
}

/** Load the matching tables, run the project's SQL on them, and return the database. */
export function runOnRealDb(project: ModProject, pattern: RegExp): DatabaseSync {
  const db = realDb(pattern);
  db.exec(generatedSql(project));
  return db;
}

/** Rows of a query, as plain objects. */
export function rows(db: DatabaseSync, sql: string, ...params: (string | number)[]): Record<string, unknown>[] {
  return db.prepare(sql).all(...params) as Record<string, unknown>[];
}

/** Row count of `table` where `column` = `value`. */
export function countWhere(db: DatabaseSync, tableName: string, column: string, value: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM "${tableName}" WHERE "${column}" = ?`).get(value) as { n: number }).n;
}

/**
 * For each table with a `column`, the tables where `source` and `clone` have a
 * different number of rows — empty when the clone inherited every child row.
 */
export function childRowDifferences(db: DatabaseSync, tables: string[], column: string, source: string, clone: string): string[] {
  const out: string[] = [];
  for (const t of tables) {
    const a = countWhere(db, t, column, source);
    const b = countWhere(db, t, column, clone);
    if (a !== b) out.push(`${t}: ${a} -> ${b}`);
  }
  return out;
}
