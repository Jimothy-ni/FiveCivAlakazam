/**
 * Checks and rows that go by an item as this mod leaves it, not by the game's own row: what a base needs of the
 * player's game, whose improvement a copy is, the slots and routes of a building.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { newRule, type GameplayRule } from '../src/core/gameplay';
import { componentTypeName } from '../src/core/ids';
import { itemView, viewContext } from '../src/core/itemView';
import { packageNeeds, validateProject } from '../src/core/validate';
import { readMapScriptInfo } from '../src/core/mapScriptInfo';
import { goalAnswers } from '../src/core/goalAnswers';
import { generateMod } from '../src/core/generate';
import type { ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { cityNames } from './support/starter';

const project = (...components: ModComponent[]): ModProject => ({ ...newProject('M', 'me'), components });
const messages = (p: ModProject, c?: ModComponent) => validateProject(p).filter((i) => !c || i.componentId === c.id).map((i) => i.message).join('\n');
const improvement = (base: string) => {
  const imp = newImprovement('Reed Bed');
  imp.row = { ...imp.row, new: base };
  return imp;
};

describe('the packs a new improvement needs', () => {
  it.each([
    ['IMPROVEMENT_TERRACE_FARM', 'spainInca'],
    ['IMPROVEMENT_MOAI', 'polynesia'],
    ['IMPROVEMENT_POLDER', 'godsAndKings'],
  ])('its base %s is a reason to require %s, and a warning when that is turned off', (base, pack) => {
    const imp = improvement(base);
    const p = project(imp);
    const need = packageNeeds(p).find((n) => n.reasons.some((r) => r.componentId === imp.id && r.words.includes('its base improvement')));
    expect(need?.package.id).toBe(pack);
    p.properties.packages = { [pack]: 'dontRequire' };
    expect(messages(p, imp)).toMatch(/its base improvement .* which you chose not to require/);
  });

  it('a unit that builds it is one too', () => {
    const imp = improvement('IMPROVEMENT_FARM');
    imp.ext.builderUnits = ['UNIT_WORKER', 'UNIT_INCAN_SLINGER'];
    const reasons = packageNeeds(project(imp)).flatMap((n) => n.reasons.filter((r) => r.componentId === imp.id));
    expect(reasons).toEqual([expect.objectContaining({ field: 'ext.builderUnits', words: expect.stringContaining('Slinger') as string })]);
  });
});

describe('an improvement for everyone', () => {
  it('is no civilization’s, whatever its base is', () => {
    const imp = improvement('IMPROVEMENT_TERRACE_FARM');
    const p = project(imp);
    const type = componentTypeName('improvement', imp, '');
    const db = runOnRealDb(p, /^(Improvements|Improvement_.*|Builds|BuildFeatures|Unit_Builds)$/);
    expect(rows(db, 'SELECT SpecificCivRequired, CivilizationType FROM Improvements WHERE Type = ?', type)).toEqual([{ SpecificCivRequired: 0, CivilizationType: null }]);
    db.close();
    expect(itemView(imp, viewContext(p, '')).get('CivilizationType')).toBeNull();
  });

  it('gives its build once to a builder copied from another of its builders, and its row to a copied resource', () => {
    const fast = newUnit('Fast Worker');
    fast.row = { ...fast.row, new: 'UNIT_WORKER' };
    const rye = newResource('Rye');
    rye.row = { ...rye.row, new: 'RESOURCE_WHEAT' };
    const imp = improvement('IMPROVEMENT_FARM');
    imp.ext.builderUnits = ['UNIT_WORKER', componentTypeName('unit', fast, '')];
    imp.ext.resourceTypes = ['RESOURCE_WHEAT', componentTypeName('resource', rye, '')];
    const db = runOnRealDb(project(fast, rye, imp), /^(Units|Unit_.*|UnitClasses|UnitGameplay2DScripts|Resources|Resource_.*|Improvements|Improvement_.*|Builds|BuildFeatures)$/);
    const builders = rows(db, 'SELECT UnitType FROM Unit_Builds WHERE BuildType = ? ORDER BY UnitType', componentTypeName('build', imp, ''));
    expect(builders.map((r) => r.UnitType)).toEqual(['UNIT_FAST_WORKER', 'UNIT_WORKER']);
    const works = rows(db, 'SELECT ResourceType FROM Improvement_ResourceTypes WHERE ImprovementType = ? ORDER BY ResourceType', componentTypeName('improvement', imp, ''));
    expect(works.map((r) => r.ResourceType)).toEqual(['RESOURCE_RYE', 'RESOURCE_WHEAT']);
    db.close();
  });
});

describe('a building only given free', () => {
  const given = (name: string) => {
    const b = newBuilding(name);
    b.row = { new: 'BUILDING_MONUMENT' };
    b.ext.availability = { mode: 'freeOnly' };
    return b;
  };

  it('keeps the Great Work slots a change gave its base', () => {
    const change = newTweak('Writing Monument');
    change.area = 'building';
    change.row = { existing: 'BUILDING_MONUMENT' };
    change.columns = { GreatWorkCount: 1, GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE' };
    const b = given('Shrine of Words');
    const slots = (p: ModProject) => {
      const db = runOnRealDb(p, /^(Buildings|BuildingClasses|Building_.*)$/);
      const out = rows(db, 'SELECT GreatWorkCount FROM Buildings WHERE Type = ?', componentTypeName('building', b, ''))[0]!.GreatWorkCount;
      db.close();
      return [out, itemView(b, viewContext(p, '')).get('GreatWorkCount')];
    };
    expect(slots(project(change, b))).toEqual([1, 1]);
    expect(slots(project(b))).toEqual([-1, -1]);
  });

  it('a loop of bases is an error, not a crash', () => {
    const [a, b] = [given('Aa'), given('Bb')];
    a.row = { new: componentTypeName('building', b, '') };
    b.row = { new: componentTypeName('building', a, '') };
    expect(messages(project(a, b))).toMatch(/is not in the game/);
  });

  const withRule = (bonus: ModComponent, ...others: ModComponent[]) => {
    const civ = newCivilization('Atlantis');
    civ.lists = cityNames('Capital');
    civ.ext.gameplayRules = [{ ...newRule('population'), target: bonus.id } as GameplayRule];
    return { civ, p: project(civ, bonus, ...others) };
  };

  it.each(['FreeBuilding', 'FreeBuildingThisCity'])('an effect’s bonus given by another building too (%s) is said', (column) => {
    const bonus = given('Bonus');
    const giver = newBuilding('Giver');
    giver.columns = { [column]: componentTypeName('buildingClass', bonus, '') };
    expect(messages(withRule(bonus, giver).p)).toMatch(/already given by the building “Giver”/);
    expect(messages(withRule(bonus).p)).not.toMatch(/already given/);
  });

  it('a one-time effect on it is named by its box', () => {
    const bonus = given('Bonus');
    bonus.columns = { FreeTechs: 1 };
    const said = messages(withRule(bonus).p);
    expect(said).toMatch(/this building has “[^”]*technolog[^”]*”, which the game would give again/i);
    expect(said).not.toContain('FreeTechs');
  });
});

it('a technology with no cost yet is not said to cost undefined', () => {
  const tech = newTechnology('Weaving');
  delete tech.columns.Cost;
  expect(JSON.stringify(generateMod(project(tech)).explain)).not.toContain('undefined');
});

it('one item that cannot be written never stops the rest, its other mods’ settings included', () => {
  const [bad, good] = [newBuilding('Bad'), newBuilding('Good')];
  bad.columns = null as never;
  const p = project(bad, good);
  const learned = { version: 1, columns: [{ table: 'Buildings', column: 'Other', kind: 'whole' as const, default: null }], tables: [], unread: [] };
  p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: '11111111-1111-1111-1111-111111111111', title: 'Other', learned }];
  const out = generateMod(p);
  expect(out.files.some((f) => f.componentId === good.id)).toBe(true);
  expect(out.warnings.some((w) => w.componentId === bad.id && w.severity === 'error')).toBe(true);
});

it('reads a map script with a very long text in it', () => {
  const name = `${'x'.repeat(300_000)}\\065`;
  expect(readMapScriptInfo(`function GetMapScriptInfo() return { Name = "${name}" } end`).name).toHaveLength(300_001);
});

it('a search for a map script is answered with where to add one', () => {
  expect(goalAnswers('add a map script').map((a) => a.id)[0]).toBe('map');
});
