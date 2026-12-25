/**
 * Two changes of this mod to one game row that both add a list row with the
 * same key: the later one's row replaces the
 * earlier one's in the database, as it does in the model, so the database holds
 * one row, and its words have text. The earlier change stores its row under its
 * own text key, so the later change deletes that key too.
 */
import { describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { newProject, newTweak } from '../src/core/factory';
import type { ChildRowsEdit, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';

const change = (target: TweakTarget, targetType: string, name: string, childRows: Record<string, ChildRowsEdit>): TweakComponent => ({ ...newTweak(name), area: target, row: { existing: targetType }, lists: childRows });

function applied(...changes: TweakComponent[]): DatabaseSync {
  const p: ModProject = newProject('Same key', 'Test');
  p.components.push(...changes);
  const files = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(files));
  expect(applyUpdateFiles(db, files)).toEqual([]);
  return db;
}

/** The rows of a list for one parent whose words are this mod's (not the game's), with their text. */
function modRows(db: DatabaseSync, table: string, parentColumn: string, parent: string, wordsColumn: string, more = ''): Record<string, unknown>[] {
  return db
    .prepare(`SELECT t.${wordsColumn} AS tag, l.Text AS text${more} FROM ${table} t LEFT JOIN Language_en_US l ON l.Tag = t.${wordsColumn} WHERE t.${parentColumn} = ? AND t.${wordsColumn} LIKE '%5CAM%'`)
    .all(parent) as Record<string, unknown>[];
}

describe('two changes to one game row add the same name', () => {
  it('a civilization’s city name: one row, the later change’s, with its text', () => {
    const db = applied(
      change('civilization', 'CIVILIZATION_AMERICA', 'More names', { Civilization_CityNames: { added: [{ CityName: 'Springwell' }] } }),
      change('civilization', 'CIVILIZATION_AMERICA', 'Again', { Civilization_CityNames: { added: [{ CityName: 'Springwell' }] } })
    );
    const rows = modRows(db, 'Civilization_CityNames', 'CivilizationType', 'CIVILIZATION_AMERICA', 'CityName');
    const total = (db.prepare("SELECT COUNT(*) AS n FROM Civilization_CityNames WHERE CivilizationType = 'CIVILIZATION_AMERICA'").get() as { n: number }).n;
    db.close();
    expect(rows).toEqual([{ tag: expect.stringMatching(/AGAIN_5CAM_CITYNAME__1$/), text: 'Springwell' }]);
    // America's own 58 names, plus Springwell once.
    expect(total).toBe(59);
  });

  it('a Great Writer’s name: one row, with the later change’s Great Work and its text', () => {
    const db = applied(
      change('unit', 'UNIT_WRITER', 'Ada', { Unit_UniqueNames: { added: [{ UniqueName: 'Ada Lovelace', GreatWorkType: 'GREAT_WORK_ODYSSEY' }] } }),
      change('unit', 'UNIT_WRITER', 'Ada again', { Unit_UniqueNames: { added: [{ UniqueName: 'Ada Lovelace', GreatWorkType: 'GREAT_WORK_A_CHRISTMAS_CAROL' }] } })
    );
    const rows = modRows(db, 'Unit_UniqueNames', 'UnitType', 'UNIT_WRITER', 'UniqueName', ', t.GreatWorkType AS work');
    db.close();
    expect(rows).toEqual([{ tag: expect.stringMatching(/ADA_AGAIN_5CAM_UNIQUENAME__1$/), text: 'Ada Lovelace', work: 'GREAT_WORK_A_CHRISTMAS_CAROL' }]);
  });
});
