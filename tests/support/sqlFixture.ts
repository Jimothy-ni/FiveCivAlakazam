/**
 * SQL dry-run fixture.
 *
 * String tests prove the generated SQL *says* the right thing; this proves it
 * *runs*. We build a throwaway in-memory SQLite database with the game's real
 * table shapes, seed the base reference rows a mod clones from, then execute
 * the generated SQL — catching wrong columns, malformed insert shapes, bad
 * statement order, missing source rows and duplicate Types that a substring
 * assertion never could.
 *
 * Every table the SQL touches is created from the header row of its CSV in
 * `docs/reference/civ5db/` (the all-DLC database export, the project's ground
 * truth), so a generated statement that names a column the game's table does
 * not have fails here, on parent and child tables alike. A table with no CSV
 * fails the run: nothing is guessed.
 *
 * Like the game's database, `Type` is UNIQUE wherever a table has it, so a mod
 * row that reuses a base-game Type fails here as it fails in the game, where
 * the error aborts the rest of the file. The game's column defaults, NOT NULL
 * constraints and ID keys are not modelled: the CSV export does not record
 * them.
 *
 * Civilizations are intentionally out of scope: civ identity is split across
 * XML the dry-run doesn't apply, and the civ art SQL borrows from rows of
 * `Civilizations` the seeds don't model. Every other component kind is covered.
 */

import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type SeedRows = Record<string, Record<string, string | number>[]>;

const CIV5DB_DIR = join(import.meta.dirname, '..', '..', 'docs', 'reference', 'civ5db');

const headerCache = new Map<string, string[]>();

/** The real column list of a game table, from its CSV export's header row. */
export function civ5dbColumns(table: string): string[] {
  const cached = headerCache.get(table);
  if (cached) return cached;
  const file = join(CIV5DB_DIR, `${table}.csv`);
  if (!existsSync(file)) {
    throw new Error(`SQL dry-run: the SQL uses table "${table}", which is not in docs/reference/civ5db (no such game table)`);
  }
  const header = readFileSync(file, 'utf8').split('\n', 1)[0]!.replace(/^\uFEFF/, '').replace(/\r$/, '');
  const columns = header.split(',').map((c) => c.trim());
  headerCache.set(table, columns);
  return columns;
}

/** The DDL for one game table: its real columns, with Type UNIQUE. */
function createTableSql(table: string): string {
  const defs = civ5dbColumns(table).map((c) => (c === 'Type' ? '"Type" TEXT UNIQUE' : `"${c}"`));
  return `CREATE TABLE ${table} (${defs.join(', ')});`;
}

const isTemp = (table: string) => table.endsWith('_5CAM_Clone');

/** Strip full-line SQL comments so keyword scanning never trips on prose. */
function stripComments(sql: string): string {
  return sql
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n');
}

/** Every non-temp table the SQL reads or writes. */
function referencedTables(sql: string): Set<string> {
  const text = stripComments(sql);
  const tables = new Set<string>();
  const patterns = [/INSERT\s+(?:OR\s+\w+\s+)?INTO\s+(\w+)/g, /UPDATE\s+(\w+)\s+SET/g, /\bFROM\s+(\w+)/g, /\bJOIN\s+(\w+)/g];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) if (!isTemp(m[1]!)) tables.add(m[1]!);
  }
  return tables;
}

/**
 * Build a fixture database for the given generated SQL, seed base rows, execute
 * the SQL, and return the live database for assertions. Throws (failing the
 * test) if any statement is invalid.
 */
export function runSqlDryRun(sqlFiles: { content: string }[], seed: SeedRows = {}): DatabaseSync {
  const sql = sqlFiles.map((f) => f.content).join('\n');
  const db = new DatabaseSync(':memory:');

  const tables = referencedTables(sql);
  for (const table of Object.keys(seed)) tables.add(table);
  for (const table of tables) db.exec(createTableSql(table));

  for (const [table, rows] of Object.entries(seed)) {
    for (const row of rows) {
      const cols = Object.keys(row);
      const placeholders = cols.map(() => '?').join(', ');
      db.prepare(`INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders})`).run(...cols.map((c) => row[c]!));
    }
  }

  db.exec(sql);
  return db;
}

/** Number of rows in a table matching an equality filter — for post-run assertions. */
export function countRows(db: DatabaseSync, table: string, where: Record<string, string | number> = {}): number {
  const cols = Object.keys(where);
  const clause = cols.length ? ` WHERE ${cols.map((c) => `"${c}" = ?`).join(' AND ')}` : '';
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}${clause}`).get(...cols.map((c) => where[c]!)) as { n: number };
  return row.n;
}
