import { expect, it } from 'vitest';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { loadProject } from '../src/core/migrate';
import { referencesTo } from '../src/core/referenceList';
import { uniquesForCivilization } from '../src/core/relationships';
import { validateProject } from '../src/core/validate';
import { realDb, rows } from './support/civ5dbReal';

it('exclusive unit classes keep their owner, SQL null default and individual caps across an authored upgrade', () => {
  const project = newProject('Extra units', 'T');
  const owner = newCivilization('Atlantis');
  const other = newCivilization('Avalon');
  const recruit = newUnit('Recruit');
  const veteran = newUnit('Veteran');
  const replacement = newUnit('Champion');
  const publicUnit = newUnit('Mercenary');
  for (const unit of [recruit, veteran, replacement, publicUnit]) unit.row = { new: 'UNIT_WARRIOR' };
  for (const unit of [recruit, veteran]) unit.ext.availability = { mode: 'exclusive', civilizationComponentId: owner.id };
  replacement.ext.availability = { mode: 'unique', civilizationComponentId: owner.id };
  recruit.lists = { Unit_ClassUpgrades: {
    removed: [{ UnitClassType: 'UNITCLASS_SWORDSMAN' }],
    added: [{ UnitClassType: 'UNITCLASS_VETERAN' }],
  } };
  project.components.push(owner, other, recruit, veteran, replacement, publicUnit);

  // Format 13 stored the owner without any limit field.
  const saved = loadProject(JSON.parse(JSON.stringify({ ...project, formatVersion: 13 })));
  expect(uniquesForCivilization(saved, owner.id).map((c) => c.id)).toEqual([recruit.id, veteran.id, replacement.id]);
  expect(uniquesForCivilization(saved, other.id)).toEqual([]);
  expect(referencesTo(saved, owner).map((r) => r.componentId)).toContain(recruit.id);
  expect(referencesTo(saved, veteran).map((r) => r.componentId)).toContain(recruit.id);
  expect(validateProject(saved).filter((i) => i.severity === 'error' && [recruit.id, veteran.id, replacement.id].includes(i.componentId ?? ''))).toEqual([]);

  expect(validateProject(saved)).toContainEqual(expect.objectContaining({
    componentId: recruit.id, severity: 'warning', message: expect.stringContaining('bypass the one-per-player training limit'),
  }));
  const db = realDb(/^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts|UnitPromotions|Civilization_UnitClassOverrides)$/);
  try {
    for (const file of generateMod(saved).files.filter((f) => /^SQL\/Unit_.*\.sql$/.test(f.path))) db.exec(file.content);
    expect(rows(db, `SELECT u.Type, c.Type AS Class, c.DefaultUnit, c.MaxPlayerInstances, o.CivilizationType
      FROM Units u JOIN UnitClasses c ON u.Class = c.Type
      LEFT JOIN Civilization_UnitClassOverrides o ON o.UnitClassType = c.Type AND o.UnitType = u.Type
      WHERE u.Type IN ('UNIT_RECRUIT','UNIT_VETERAN') ORDER BY u.Type`)).toEqual(
      ['RECRUIT', 'VETERAN'].map((name) => ({
        Type: 'UNIT_' + name, Class: 'UNITCLASS_' + name, DefaultUnit: null, MaxPlayerInstances: 1, CivilizationType: 'CIVILIZATION_ATLANTIS',
      }))
    );
    // Resolve each player's mapping from the override, falling back to the public default.
    const resolve = (civ: string) => rows(db, `SELECT COALESCE(o.UnitType, c.DefaultUnit) AS unit
      FROM UnitClasses c LEFT JOIN Civilization_UnitClassOverrides o
        ON c.Type = o.UnitClassType AND o.CivilizationType = ?
      WHERE c.Type IN ('UNITCLASS_RECRUIT', 'UNITCLASS_VETERAN') ORDER BY c.Type`, civ);
    expect(resolve('CIVILIZATION_ATLANTIS')).toEqual([{ unit: 'UNIT_RECRUIT' }, { unit: 'UNIT_VETERAN' }]);
    expect(resolve('CIVILIZATION_AVALON')).toEqual([{ unit: null }, { unit: null }]);
    expect(rows(db, "SELECT UnitClassType FROM Unit_ClassUpgrades WHERE UnitType = 'UNIT_RECRUIT'")).toEqual([{ UnitClassType: 'UNITCLASS_VETERAN' }]);
    expect(rows(db, "SELECT UnitClassType FROM Unit_ClassUpgrades WHERE UnitType = 'UNIT_VETERAN'")).toEqual([{ UnitClassType: 'UNITCLASS_SWORDSMAN' }]);
    expect(rows(db, "SELECT UnitType FROM Civilization_UnitClassOverrides WHERE CivilizationType = 'CIVILIZATION_ATLANTIS' AND UnitClassType = 'UNITCLASS_WARRIOR'")).toEqual([{ UnitType: 'UNIT_CHAMPION' }]);
    expect(rows(db, "SELECT DefaultUnit FROM UnitClasses WHERE Type = 'UNITCLASS_MERCENARY'")).toEqual([{ DefaultUnit: 'UNIT_MERCENARY' }]);
  } finally {
    db.close();
  }
});

it('exclusive units block export without a valid owner and never fall back to a public default', () => {
  const project = newProject('Missing civilization', 'T');
  const unit = newUnit('Sentinel');
  project.components.push(unit);
  for (const civilizationComponentId of [null, 'absent', unit.id]) {
    unit.ext.availability = { mode: 'exclusive', civilizationComponentId };
    expect(validateProject(project)).toContainEqual(expect.objectContaining({ severity: 'error', componentId: unit.id, field: 'ext.availability' }));
    const sql = generateMod(project).files.find((f) => f.path.startsWith('SQL/Unit_'))!.content;
    expect(sql).toContain('DefaultUnit = NULL');
    expect(sql).not.toContain('INSERT INTO Civilization_UnitClassOverrides');
  }
});

it('warns when an exclusive upgrade destination belongs to another civilization', () => {
  const project = newProject('Upgrade owner', 'T');
  const first = newCivilization('Atlantis');
  const second = newCivilization('Avalon');
  const source = newUnit('Recruit');
  const target = newUnit('Veteran');
  source.ext.availability = { mode: 'exclusive', civilizationComponentId: first.id };
  target.ext.availability = { mode: 'exclusive', civilizationComponentId: second.id };
  source.lists = { Unit_ClassUpgrades: { added: [{ UnitClassType: 'UNITCLASS_VETERAN' }] } };
  project.components.push(first, second, source, target);
  expect(validateProject(project)).toContainEqual(expect.objectContaining({
    componentId: source.id, severity: 'warning', message: expect.stringContaining('different civilization'),
  }));
});

it('resolves training and upgrades by owner independently of the per-player limit', () => {
  const project = newProject('Separate classes', 'T');
  const owner = newCivilization('Atlantis');
  const other = newCivilization('Avalon');
  const recruit = newUnit('Recruit');
  const veteran = newUnit('Veteran');
  for (const unit of [recruit, veteran]) unit.row = { new: 'UNIT_WARRIOR' };
  veteran.ext.availability = { mode: 'exclusive', civilizationComponentId: owner.id, trainingLimit: 'unlimited' };
  recruit.ext.availability = { mode: 'exclusive', civilizationComponentId: owner.id, trainingLimit: 'one' };
  recruit.lists = { Unit_ClassUpgrades: {
    removed: [{ UnitClassType: 'UNITCLASS_SWORDSMAN' }],
    added: [{ UnitClassType: 'UNITCLASS_VETERAN' }],
  } };
  project.components.push(owner, other, recruit, veteran);
  const saved = loadProject(JSON.parse(JSON.stringify(project)));
  expect(validateProject(saved).filter((i) => i.componentId === recruit.id && i.message.includes('training limit'))).toEqual([]);
  const output = generateMod(saved);
  const preview = output.explain.find((entry) => entry.title === 'Unit: Veteran')!.details.join(' ');
  expect(preview).toContain('There is no training limit.');
  expect(preview).toContain('as a gift');
  expect(preview).not.toContain('limited to one');
  const db = realDb(/^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts|UnitPromotions|Civilization_UnitClassOverrides)$/);
  try {
    for (const file of output.files.filter((f) => /^SQL\/Unit_.*\.sql$/.test(f.path))) db.exec(file.content);
    // Model the class mapping and count checks in CvPlayer::canTrain, with other prerequisites met.
    const trainable = (civ: string, count: number) => rows(db, `SELECT u.Type FROM Units u
      JOIN UnitClasses c ON u.Class = c.Type
      LEFT JOIN Civilization_UnitClassOverrides o ON o.UnitClassType = c.Type AND o.CivilizationType = ?
      WHERE u.Type IN ('UNIT_RECRUIT','UNIT_VETERAN') AND COALESCE(o.UnitType, c.DefaultUnit) = u.Type
      AND c.MaxGlobalInstances = -1 AND c.MaxTeamInstances = -1
      AND (c.MaxPlayerInstances = -1 OR c.MaxPlayerInstances > ?) ORDER BY u.Type`, civ, count);
    expect(trainable('CIVILIZATION_ATLANTIS', 0)).toEqual([{ Type: 'UNIT_RECRUIT' }, { Type: 'UNIT_VETERAN' }]);
    expect(trainable('CIVILIZATION_ATLANTIS', 1)).toEqual([{ Type: 'UNIT_VETERAN' }]);
    expect(trainable('CIVILIZATION_AVALON', 0)).toEqual([]);
    // A gifted recruit still upgrades according to its current owner.
    const upgrade = (civ: string) => rows(db, `SELECT COALESCE(o.UnitType, c.DefaultUnit) AS target
      FROM Unit_ClassUpgrades a JOIN UnitClasses c ON a.UnitClassType = c.Type
      LEFT JOIN Civilization_UnitClassOverrides o ON o.UnitClassType = c.Type AND o.CivilizationType = ?
      WHERE a.UnitType = 'UNIT_RECRUIT'`, civ);
    expect(upgrade('CIVILIZATION_ATLANTIS')).toEqual([{ target: 'UNIT_VETERAN' }]);
    expect(upgrade('CIVILIZATION_AVALON')).toEqual([{ target: null }]);
  } finally {
    db.close();
  }
  recruit.ext.availability = { mode: 'everyone' };
  expect(validateProject(project)).toContainEqual(expect.objectContaining({
    componentId: recruit.id, severity: 'warning', message: expect.stringContaining('only the chosen civilization has this upgrade.'),
  }));
  recruit.ext.availability = { mode: 'exclusive', civilizationComponentId: owner.id, trainingLimit: 'unlimited' };
  veteran.ext.availability = { mode: 'exclusive', civilizationComponentId: other.id, trainingLimit: 'unlimited' };
  expect(validateProject(project)).toContainEqual(expect.objectContaining({
    componentId: recruit.id, severity: 'warning', message: expect.stringContaining('different civilization'),
  }));
});

it('rejects malformed and misplaced training limits on load and validation', () => {
  const project = newProject('Bad limit', 'T');
  const unit = newUnit('Recruit');
  project.components.push(unit);
  for (const [mode, trainingLimit] of [['everyone', 'unlimited'], ['unique', 'one'], ['exclusive', null], ['exclusive', 1], ['exclusive', 'many']]) {
    unit.ext.availability = { mode, trainingLimit } as unknown as typeof unit.ext.availability;
    expect(() => loadProject(JSON.parse(JSON.stringify(project)))).toThrow(/Who can build it/);
    expect(validateProject(project)).toContainEqual(expect.objectContaining({
      componentId: unit.id, severity: 'error', message: expect.stringContaining('training limit'),
    }));
  }
});

it('blocks unlimited training for inherited or selected spaceship projects', () => {
  const project = newProject('Space', 'T');
  const owner = newCivilization('Atlantis');
  const unit = newUnit('Booster');
  unit.ext.availability = { mode: 'exclusive', civilizationComponentId: owner.id, trainingLimit: 'unlimited' };
  project.components.push(owner, unit);
  const errors = () => validateProject(project).filter((i) => i.componentId === unit.id && i.severity === 'error' && i.field === 'ext.availability');
  unit.row = { new: 'UNIT_SS_BOOSTER' };
  expect(errors()).toHaveLength(1);
  unit.row = { new: 'UNIT_WARRIOR' };
  expect(errors()).toHaveLength(0);
  unit.columns.SpaceshipProject = 'PROJECT_SS_BOOSTER';
  expect(errors()).toHaveLength(1);
  unit.ext.availability.trainingLimit = 'one';
  expect(errors()).toHaveLength(0);
});
