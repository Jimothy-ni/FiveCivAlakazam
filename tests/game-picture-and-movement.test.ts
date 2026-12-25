import { describe, expect, it } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { areaAssets } from '../src/core/schema/areas';
import { baseRow } from '../src/core/schema/baseRows';
import { autoTweakName, rowKeyWhere, TWEAK_TARGETS, tweakRowLabel, tweakRowName, tweakTargetInfo } from '../src/core/schema/tweaks';
import type { TweakComponent, TweakTarget } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { freshRealDb, applyUpdateFiles, modUpdateFiles, replacedTexts } from './support/civ5dbState';

function change(area: TweakTarget, existing: string, columns: TweakComponent['columns']) {
  const t = newTweak('A different look');
  t.area = area;
  t.row = { existing };
  t.columns = columns;
  const p = newProject('Pictures', 'Designer');
  p.components.push(t);
  return p;
}

describe('use an existing game picture', () => {
  it('offers a complete, valid choice on every area that takes a custom icon', () => {
    const areas = TWEAK_TARGETS.filter((a) => a.target !== 'defines' && areaAssets(a.target, 'existing').some((s) => s.place === 'icon'));
    expect(areas.length).toBeGreaterThanOrEqual(25);
    for (const area of areas) {
      const set = area.columnSets?.find((s) => s.columns.includes('IconAtlas'));
      expect(set, area.target).toBeDefined();
      const option = set!.options[0]!;
      const p = change(area.target, [...area.types][0]!, option.values);
      expect(validateProject(p).filter((i) => i.severity === 'error'), area.target).toEqual([]);
      expect(generateMod(p).iconJobs).toEqual([]);
    }
  });

  it('changes paired civilization and policy atlases and keeps unit flags independent', () => {
    for (const [area, other] of [['civilization', 'AlphaIconAtlas'], ['policy', 'IconAtlasAchieved']] as const) {
      const a = tweakTargetInfo(area);
      const set = a.columnSets!.find((s) => s.field === 'gamePicture')!;
      expect(set.columns).toEqual(['IconAtlas', 'PortraitIndex', other]);
      for (const o of set.options) expect(baseRow(a.table, o.value)).toMatchObject(o.values);
    }
    const a = tweakTargetInfo('unit');
    const columns = a.columnSets!.find((s) => s.field === 'gamePicture')!.options.find((o) => o.value === 'UNIT_ARCHER')!.values;
    const p = change('unit', 'UNIT_WORKER', columns);
    const sql = generateMod(p).files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');
    expect(sql).toContain(`UPDATE ArtDefine_UnitInfos SET IconAtlas = '${columns.IconAtlas}', PortraitIndex = ${columns.PortraitIndex}`);
    expect(sql).not.toContain('UnitFlagAtlas');
    expect(a.columnSets!.find((s) => s.field === 'gameFlag')!.columns).toEqual(['UnitFlagAtlas', 'UnitFlagIconOffset']);
  });
});

describe('movement animations', () => {
  it('changes only the chosen style and distance, including fractional values', () => {
    const area = tweakTargetInfo('movementRate');
    expect(area.types.size).toBe(144);
    expect([...area.types].some((v) => v.startsWith('TEST_'))).toBe(false);
    expect(baseRow('MovementRates', 'BOAT__1')?.CurveRoll).toBe(1.5);
    const p = change('movementRate', 'BIPED__2', { TotalTime: 0.456, CurveRoll: 0.42 });
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const files = modUpdateFiles(p);
    const db = freshRealDb(replacedTexts(files));
    try {
      expect(applyUpdateFiles(db, files)).toEqual([]);
      expect(db.prepare('SELECT Type, NumHexes, CurveRoll FROM MovementRates WHERE TotalTime = 0.456').all()).toEqual([{ Type: 'BIPED', NumHexes: 2, CurveRoll: 0.42 }]);
    } finally {
      db.close();
    }
  });
  it('names a row by its two key columns through the change model, not by the table', () => {
    const area = tweakTargetInfo('movementRate');
    expect(area.keyColumns).toEqual(['Type', 'NumHexes']);
    expect(rowKeyWhere(area, 'BIPED__12')).toEqual({ Type: 'BIPED', NumHexes: 12 });
    expect(() => rowKeyWhere(area, 'BIPED')).toThrow('Type and NumHexes');
    expect(rowKeyWhere(tweakTargetInfo('unit'), 'UNIT_WARRIOR')).toEqual({ Type: 'UNIT_WARRIOR' });
    // Every other area is named by one column.
    expect(TWEAK_TARGETS.filter((t) => t.keyColumns).map((t) => t.target)).toEqual(['movementRate']);
  });
  it('refuses unknown rows and negative durations', () => {
    for (const [key, field] of [['BIPED__13', 'row'], ['BIPED__1', 'TotalTime']] as const) {
      expect(validateProject(change('movementRate', key, { TotalTime: -1 })).some((i) => i.severity === 'error' && i.field === field)).toBe(true);
    }
  });
});

describe('a game row’s name in sentences', () => {
  it('comes from the option’s own name, not from cutting its picker label', () => {
    expect(tweakRowLabel('leader', 'LEADER_AUGUSTUS')).toBe('Rome (Augustus Caesar)');
    expect(tweakRowName('leader', 'LEADER_AUGUSTUS')).toBe('Rome (Augustus Caesar)');
    expect(tweakRowLabel('trait', 'TRAIT_ART_OF_WAR')).toBe('Art of War — China');
    expect(tweakRowName('trait', 'TRAIT_ART_OF_WAR')).toBe('Art of War');
    expect(tweakRowName('unit', 'UNIT_WARRIOR')).toBe(tweakRowLabel('unit', 'UNIT_WARRIOR'));
    expect(tweakRowName('unit', 'UNIT_NOPE')).toBe('UNIT_NOPE');
    expect(autoTweakName('trait', 'TRAIT_ART_OF_WAR')).toBe('Art of War changes');
  });
});
