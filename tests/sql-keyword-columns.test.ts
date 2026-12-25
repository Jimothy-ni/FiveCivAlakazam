/**
 * Columns named like SQLite keywords (Commands.All, Resources.Unique, GameOptions.Default, …) are written in double
 * quotes (emit/ops.ts `sqlColumn`), or the statement fails ("near \"All\": syntax error") and SQLite skips the rest of
 * the file. Checked on the real database for the two a beginner reaches here, and for every column of the game's
 * schema: each one that fails unquoted in node:sqlite is one `sqlColumn` quotes.
 */
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { newProject, newResource, newTweak } from '../src/core/factory';
import { sqlColumn } from '../src/core/emit/ops';
import { generateMod } from '../src/core/generate';
import type { ModProject } from '../src/core/types';
import { GAME_SCHEMA, applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';

function inGame(p: ModProject, sql: string): Record<string, unknown>[] {
  const files = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(files));
  try {
    expect(applyUpdateFiles(db, files)).toEqual([]);
    return db.prepare(sql).all() as Record<string, unknown>[];
  } finally {
    db.close();
  }
}

const sqlText = (p: ModProject) =>
  generateMod(p)
    .files.filter((f) => f.path.endsWith('.sql'))
    .map((f) => f.content)
    .join('\n');

describe('columns named like SQLite keywords', () => {
  it('a change to a unit command setting "All" reaches the game (Commands.All)', () => {
    const p = newProject('Keywords', 'Test');
    const t = newTweak('Upgrade all');
    t.area = 'command';
    t.row = { existing: 'COMMAND_UPGRADE' };
    t.columns = { All: 1 };
    p.components.push(t);
    expect(sqlText(p)).toContain('"All" = 1');
    expect(inGame(p, `SELECT "All" AS AllUnits FROM Commands WHERE Type = 'COMMAND_UPGRADE'`)).toEqual([{ AllUnits: 1 }]);
  });

  it('a new resource with its own "Unique" reaches the game (Resources.Unique)', () => {
    const p = newProject('Keywords', 'Test');
    const r = newResource('Moonstone');
    r.columns = { ...r.columns, Unique: 3 };
    p.components.push(r);
    expect(sqlText(p)).toContain('"Unique" = 3');
    expect(inGame(p, `SELECT "Unique" AS U FROM Resources WHERE Type = 'RESOURCE_MOONSTONE'`)).toEqual([{ U: 3 }]);
  });

  it('every column of the game’s schema that fails unquoted is one sqlColumn quotes', () => {
    const columns = [...new Set(Object.values(GAME_SCHEMA).flatMap((t) => t.columns.map((c) => c.name)))];
    const db = new DatabaseSync(':memory:');
    const fails: string[] = [];
    try {
      for (const name of columns) {
        db.exec(`DROP TABLE IF EXISTS t; CREATE TABLE t ("${name}" INTEGER, "X_5CAM_Key" TEXT);`);
        try {
          db.exec(`UPDATE t SET ${name} = 1 WHERE ${name} = 0; INSERT INTO t (${name}) VALUES (1); SELECT ${name} FROM t WHERE X_5CAM_Key = 'X';`);
        } catch {
          fails.push(name);
        }
        // Quoted as sqlColumn writes it, every column works.
        db.exec(`UPDATE t SET ${sqlColumn(name)} = 1 WHERE ${sqlColumn(name)} = 0; INSERT INTO t (${sqlColumn(name)}) VALUES (1);`);
      }
    } finally {
      db.close();
    }
    // The scan finds the known ones (it is not empty by accident).
    expect(fails).toEqual(expect.arrayContaining(['All', 'Default', 'Unique']));
    expect(fails.filter((name) => sqlColumn(name) === name)).toEqual([]);
  });
});
