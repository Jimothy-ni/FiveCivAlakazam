import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildBaseDataSource } from './support/baseData';
import { BASE_COLUMN_KINDS, BASE_TYPES } from '../src/core/schema/baseData.generated';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { TABLE_FIELDS } from '../src/core/schema/tableFields';

const OUT = join(__dirname, '../src/core/schema/baseData.generated.ts');

describe('base-game data for validation', () => {
  it('matches the civ5db dump (UPDATE_BASE_DATA=1 to refresh)', () => {
    const expected = buildBaseDataSource();
    if (process.env.UPDATE_BASE_DATA) writeFileSync(OUT, expected);
    expect(readFileSync(OUT, 'utf8')).toBe(expected);
  });

  it('covers every table a component mints a Type in', () => {
    for (const table of ['Leaders', 'UnitClasses', 'BuildingClasses', 'Builds', 'PlayerColors', 'Colors']) {
      expect(BASE_TYPES[table]?.length, table).toBeGreaterThan(0);
    }
    expect(BASE_TYPES.Leaders).toContain('LEADER_BARBARIAN');
    expect(BASE_TYPES.PlayerColors).toContain('PLAYERCOLOR_BLACK');
  });

  it('knows which columns hold numbers and which hold Types', () => {
    expect(BASE_COLUMN_KINDS.Units!.Combat).toBe('number');
    expect(BASE_COLUMN_KINDS.Units!.PrereqTech).toBe('ref:Technologies');
    expect(BASE_COLUMN_KINDS.Policies!.PolicyBranchType).toBe('ref:PolicyBranchTypes');
    expect(BASE_COLUMN_KINDS.Civilizations!.ArtStyleType).toBe('ref:ArtStyleTypes');
  });

  it('knows the value kinds of every table a box writes (a change area or new item missing here takes any text unchecked)', () => {
    const tables = new Set([...TWEAK_TARGETS.filter((t) => t.target !== 'defines').map((t) => t.table), ...Object.keys(TABLE_FIELDS)]);
    expect([...tables].filter((t) => !BASE_COLUMN_KINDS[t]), 'add these to EDITABLE_TABLES in tests/support/baseData.ts').toEqual([]);
    // From the game's declared types: a column no base row sets is still a number.
    expect(BASE_COLUMN_KINDS.Features!.Movement).toBe('number');
    expect(BASE_COLUMN_KINDS.Features!.NoCity).toBe('number');
    expect(BASE_COLUMN_KINDS.Builds!.PrereqTech).toBe('ref:Technologies');
    expect(BASE_COLUMN_KINDS.Policies!.WeLoveTheKing).toBe('text');
  });
});
