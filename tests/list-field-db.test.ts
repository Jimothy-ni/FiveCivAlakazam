/**
 * What the edits tests/list-field.test.tsx saves after Change, Remove and Undo
 * write to the game's database (the real export, node:sqlite): the changed
 * value, once, with no deleted row. A Great Person's name copied by Change
 * keeps the game's own text key (not new words
 * reading "TXT_KEY_…").
 */
import { describe, expect, it } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import type { TweakComponent } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';

const project = (t: TweakComponent) => {
  const p = newProject('Rows', 'T');
  p.components.push(t);
  return p;
};

describe('a kept row changed, removed and undone is written as changed', () => {
  it('Wheat: +1 Food changed to 4', () => {
    const t: TweakComponent = { ...newTweak('Wheat change'), area: 'resource', row: { existing: 'RESOURCE_WHEAT' }, lists: { Resource_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 4 }] } } };
    const db = runOnRealDb(project(t), /^Resource_YieldChanges$/);
    expect(rows(db, "SELECT Yield FROM Resource_YieldChanges WHERE ResourceType = 'RESOURCE_WHEAT' AND YieldType = 'YIELD_FOOD'")).toEqual([{ Yield: 4 }]);
  });

  it('the Great Writer: a name with another Great Work', () => {
    const t: TweakComponent = {
      ...newTweak('Writer change'),
      area: 'unit',
      row: { existing: 'UNIT_WRITER' },
      lists: { Unit_UniqueNames: { added: [{ UniqueName: 'TXT_KEY_GREAT_PERSON_HOMER', GreatWorkType: 'GREAT_WORK_FABLES' }] } },
    };
    const db = runOnRealDb(project(t), /^Unit_UniqueNames$/);
    expect(rows(db, "SELECT GreatWorkType FROM Unit_UniqueNames WHERE UnitType = 'UNIT_WRITER' AND UniqueName = 'TXT_KEY_GREAT_PERSON_HOMER'")).toEqual([{ GreatWorkType: 'GREAT_WORK_FABLES' }]);
    expect(rows(db, "SELECT UniqueName FROM Unit_UniqueNames WHERE UniqueName LIKE '%UNIQUENAME%'")).toEqual([]);
  });
});
