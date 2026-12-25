/**
 * A building made "Only given free" by hand is the
 * same model as the bonus button's and is told about its upkeep and the effects it keeps; a gold-price change on a
 * building given in every city, by the routes the game gives it; what a copy gets from this mod's other items'
 * edits to its base, and an upgrade that leads back to the unit. Run on the real game database
 * (tests/support/civ5dbReal.ts).
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newFreeBonusBuilding, newImprovement, newPolicy, newProject, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { loadProject } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { inheritedFromChanges, itemView, keptEffects, viewContext } from '../src/core/itemView';
import type { BuildingComponent, ModComponent, ModProject, UnitComponent } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Given free', 'T');
  p.components.push(...components);
  return p;
};
const messages = (p: ModProject, c: ModComponent) =>
  validateProject(p)
    .filter((i) => i.componentId === c.id)
    .map((i) => i.message)
    .join('\n');
const freeMonument = (name: string): BuildingComponent => {
  const b = newBuilding(name);
  b.row = { new: 'BUILDING_MONUMENT' };
  b.ext.availability = { mode: 'freeOnly' };
  return b;
};
const buildingRow = (p: ModProject, b: BuildingComponent) => {
  const db = runOnRealDb(p, /^(Buildings|BuildingClasses|Building_.*)$/);
  const type = componentTypeName('building', b, '');
  const out = {
    row: rows(db, 'SELECT Cost, GoldMaintenance, FreeStartEra FROM Buildings WHERE Type = ?', type)[0],
    yields: rows(db, 'SELECT YieldType, Yield FROM Building_YieldChanges WHERE BuildingType = ?', type),
  };
  db.close();
  return out;
};
const unitOf = (name: string, base: string, more: Partial<UnitComponent> = {}): UnitComponent => ({ ...(newUnit(name) as UnitComponent), row: { new: base }, ...more });
const upgradeTo = (u: UnitComponent | string) => ({ Unit_ClassUpgrades: { added: [{ UnitClassType: typeof u === 'string' ? u : componentTypeName('unitClass', u, '') }] } });

describe('a building made "Only given free" by hand', () => {
  it('has no free start era; its upkeep is its box’s: 0 from the bonus button, the base’s when left blank', () => {
    const b = freeMonument('Counting Room');
    const p = projectOf(b);
    // A blank keeps the base's upkeep: what an older project meant (the editor's choice sets 0).
    expect(buildingRow(p, b).row).toEqual({ Cost: -1, GoldMaintenance: 1, FreeStartEra: null });
    const bonus = newFreeBonusBuilding('Bonus');
    expect(bonus.columns).toEqual({ GoldMaintenance: 0 });
    expect(buildingRow(projectOf(bonus), bonus).row).toEqual({ Cost: -1, GoldMaintenance: 0, FreeStartEra: null });
    expect(itemView(b, viewContext(p, '')).get('FreeStartEra')).toBeNull();
  });

  it('an older project keeps writing its base’s upkeep when loaded', () => {
    const b = freeMonument('Old Counting Room');
    const saved = JSON.parse(JSON.stringify(projectOf(b))) as ModProject;
    const loaded = loadProject(saved);
    expect(buildingRow(loaded, loaded.components[0] as BuildingComponent).row?.GoldMaintenance).toBe(1);
  });

  it('is told about its upkeep, kept or typed, naming who charges it', () => {
    const b = freeMonument('Counting Room');
    const p = projectOf(b);
    expect(messages(p, b)).toMatch(/only given free, with an upkeep of 1 Gold \(kept from Monument\)\. .*one among a civilization’s starting buildings, or one this mod gives during play or in a captured city, costs 1 Gold each turn in every city that has it\. Type 0 for none\./);
    b.columns = { GoldMaintenance: 2 };
    expect(messages(p, b)).toMatch(/with an upkeep of 2 Gold\. /);
    const civ = newCivilization('Pebbleland');
    civ.lists = { Civilization_FreeBuildingClasses: { added: [{ BuildingClassType: componentTypeName('buildingClass', b, '') }] } };
    p.components.push(civ);
    expect(messages(p, b)).toMatch(/starting buildings \(as in “Pebbleland”’s starting buildings\)/);
    b.columns = { GoldMaintenance: 0 };
    expect(messages(p, b)).not.toMatch(/upkeep of/);
  });

  it('is told about the effects it keeps from its base, until it leaves them out or keeps them on purpose', () => {
    const b = freeMonument('Counting Room');
    b.columns = { GoldMaintenance: 0 };
    const p = projectOf(b);
    expect(buildingRow(p, b).yields).toEqual([{ YieldType: 'YIELD_CULTURE', Yield: 2 }]);
    expect(messages(p, b)).toMatch(/only given free, and keeps Monument’s effects in every city it is given to: Yields added to the city: \+2 Culture in this city\..*“Keep them in every city”/);
    expect(validateProject(p).find((i) => i.componentId === b.id && /keeps Monument’s effects/.test(i.message))?.field).toBe('row.noCopiedEffects');
    // Kept on purpose (its rows its own, as "Keep them in every city" writes them): no warning, the same SQL result.
    b.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 2 }] } };
    expect(messages(p, b)).not.toMatch(/keeps Monument’s effects/);
    expect(buildingRow(p, b).yields).toEqual([{ YieldType: 'YIELD_CULTURE', Yield: 2 }]);
    b.lists = undefined;
    b.row = { new: 'BUILDING_MONUMENT', noCopiedEffects: true };
    expect(messages(p, b)).not.toMatch(/keeps Monument’s effects/);
    expect(buildingRow(p, b).yields).toEqual([]);
    const bonus = newFreeBonusBuilding('Bonus');
    expect(messages(projectOf(bonus), bonus)).not.toMatch(/only given free/);
  });
});

describe('the gold price one player can reach with the whole mod', () => {
  const treasury = (pct: number) => {
    const b = newFreeBonusBuilding('Treasury');
    b.lists = { Building_HurryModifiers: { added: [{ HurryType: 'HURRY_GOLD', HurryCostModifier: pct }] } };
    return b;
  };
  const issuesOf = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id && /price of buying with gold/.test(i.message));

  it('counts a building given in every city once per city, with Big Ben and Mercantilism', () => {
    const b = treasury(-4);
    const p = projectOf(b);
    // Given to no city by a route: counted once (-4 -15 -25 = -44).
    expect(issuesOf(p, b)).toEqual([]);
    const civ = newCivilization('Pebbleland');
    civ.ext.ability.columns.FreeBuilding = componentTypeName('building', b, '');
    p.components.push(civ);
    // -4 in 12 cities -15 -25 = -88: a warning, since more cities go further.
    expect(issuesOf(p, b).map((i) => [i.severity, i.message])).toEqual([['warning', expect.stringMatching(/by 88% with 12 cities.*by 90% from 13 cities on and by 100% from 15 cities on/)]]);
    b.lists = treasury(-5).lists;
    const [issue] = issuesOf(p, b);
    expect(issue?.severity).toBe('error');
    expect(issue?.message).toMatch(/by 100% \(with 12 cities\): Big Ben -15%; “Treasury” -5% in each of up to 12 cities \(in every city, by “Pebbleland”’s ability\); Mercantilism -25% \(a policy\)\. The cut reaches 100% from 12 cities on: then everything is free, and beyond that buying pays the player/);
  });

  it('warns from -90%, and says a policy too', () => {
    const b = treasury(-50);
    const p = projectOf(b);
    const [issue] = issuesOf(p, b);
    expect(issue?.severity).toBe('warning');
    expect(issue?.message).toMatch(/by 90% \(with 12 cities\): .*The cut reaches 90% with any number of cities/);
    const policy = newPolicy('Thrift');
    policy.lists = { Policy_HurryModifiers: { added: [{ HurryType: 'HURRY_GOLD', HurryCostModifier: -20 }] } };
    p.components.push(policy);
    expect(issuesOf(p, policy)[0]?.severity).toBe('error');
    expect(issuesOf(p, policy)[0]?.message).toMatch(/“Thrift” -20% \(a policy\)/);
  });

  it('counts a policy’s free building on conquest as every city captured; a starting building once', () => {
    const b = treasury(-5);
    const policy = newPolicy('Iron Fist');
    policy.columns = { FreeBuildingOnConquest: componentTypeName('building', b, '') };
    const p = projectOf(b, policy);
    expect(issuesOf(p, b)[0]?.message).toMatch(/in every city you capture, by “Iron Fist”/);
    const kit = newCivilization('Kit');
    kit.lists = { Civilization_FreeBuildingClasses: { added: [{ BuildingClassType: componentTypeName('buildingClass', b, '') }] } };
    expect(issuesOf(projectOf(b, kit), b)).toEqual([]);
  });
});

describe('what a copy gets from this mod’s other items’ edits to its base', () => {
  const orbital = () => {
    const trooper = unitOf('Orbital Trooper', 'UNIT_MECHANIZED_INFANTRY');
    const change = newTweak('Mechanized Infantry upgrades');
    change.row = { existing: 'UNIT_MECHANIZED_INFANTRY' };
    change.columns = { Combat: 95 };
    change.lists = upgradeTo(trooper);
    return { trooper, change, p: projectOf(trooper, change) };
  };

  it('is written into the copy; the view, the preview and the attribution say so', () => {
    const { trooper, change, p } = orbital();
    const db = runOnRealDb(p, /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    const type = componentTypeName('unit', trooper, '');
    expect(rows(db, 'SELECT UnitClassType FROM Unit_ClassUpgrades WHERE UnitType = ?', type)).toEqual([{ UnitClassType: componentTypeName('unitClass', trooper, '') }]);
    expect(rows(db, 'SELECT Combat FROM Units WHERE Type = ?', type)).toEqual([{ Combat: 95 }]);
    db.close();
    const got = inheritedFromChanges(trooper, viewContext(p, ''));
    expect(got?.sources.map((x) => x.id)).toEqual([change.id]);
    expect(got?.columns).toEqual([{ column: 'Combat', value: 95, game: 90, by: [change], own: undefined }]);
    expect(got?.lists).toEqual([{ table: 'Unit_ClassUpgrades', added: [{ row: { UnitClassType: componentTypeName('unitClass', trooper, '') }, by: [change] }], removed: [] }]);
    // The preview's "base → new" starts from the value it copies, as the editor's Keep and the SQL.
    trooper.columns = { Combat: 100 };
    const words = generateMod(p).explain.filter((e) => e.componentId === trooper.id).flatMap((e) => e.details).join(' ');
    expect(words).toMatch(/Combat strength 95 → 100/);
    expect(inheritedFromChanges(trooper, viewContext(p, ''))?.columns[0]?.own).toBe('box');
  });

  it('names the item behind a row another kind of item writes (an improvement’s build on a Worker)', () => {
    const delver = unitOf('Delver', 'UNIT_WORKER');
    const mine = newImprovement('Deep Mine');
    mine.ext.builderUnits = ['UNIT_WORKER'];
    const change = newTweak('Worker change');
    change.row = { existing: 'UNIT_WORKER' };
    change.columns = { Moves: 3 };
    const p = projectOf(delver, mine, change);
    const got = inheritedFromChanges(delver, viewContext(p, ''))!;
    expect(got.sources.map((x) => x.name).sort()).toEqual(['Deep Mine', 'Worker change']);
    const builds = got.lists.find((l) => l.table === 'Unit_Builds')!;
    expect(builds.added.map((a) => a.by.map((x) => x.name))).toEqual([['Deep Mine']]);
    expect(got.columns.map((x) => [x.column, x.by.map((b) => b.name)])).toEqual([['Moves', ['Worker change']]]);
  });

  it('says a column what it writes itself replaces does not apply (a free-only copy’s cost)', () => {
    const b = freeMonument('Counting Room');
    const change = newTweak('Monument cost');
    change.area = 'building';
    change.row = { existing: 'BUILDING_MONUMENT' };
    change.columns = { Cost: 60 };
    const got = inheritedFromChanges(b, viewContext(projectOf(b, change), ''));
    expect(got?.columns).toEqual([{ column: 'Cost', value: 60, game: 40, by: [change], own: 'written' }]);
  });

  it('warns of an upgrade into itself, saying which item gives it', () => {
    const { trooper, p } = orbital();
    expect(messages(p, trooper)).toMatch(
      /“Orbital Trooper”: it upgrades into itself: .*It keeps this upgrade from Mechanized Infantry, which “Mechanized Infantry upgrades” of this mod makes upgrade into it\. Choose another unit or Nothing/
    );
    trooper.lists = { Unit_ClassUpgrades: { removed: [{ UnitClassType: componentTypeName('unitClass', trooper, '') }] } };
    expect(messages(p, trooper)).not.toMatch(/upgrades into itself/);
    trooper.lists = undefined;
    trooper.row = { new: 'UNIT_MECHANIZED_INFANTRY', noCopiedEffects: true };
    expect(messages(p, trooper)).not.toMatch(/upgrades into itself/);
    expect(keptEffects(itemView(trooper, viewContext(p, '')))).toEqual([]);
  });

  it('follows a loop through a game unit whose class is the table’s usual one (the Knight)', () => {
    const rider = unitOf('Rider', 'UNIT_HORSEMAN', { lists: upgradeTo('UNITCLASS_KNIGHT') });
    rider.row = { new: 'UNIT_HORSEMAN', noCopiedEffects: true };
    const change = newTweak('Knight back');
    change.row = { existing: 'UNIT_KNIGHT' };
    change.lists = { Unit_ClassUpgrades: { removed: [{ UnitClassType: 'UNITCLASS_CAVALRY' }], added: [{ UnitClassType: componentTypeName('unitClass', rider, '') }] } };
    expect(messages(projectOf(rider, change), rider)).toMatch(/its upgrades lead back to it \(Rider upgrades to Knight upgrades to Rider\)/);
  });

  it('follows only the lowest-ID class a unit names, as the game does', () => {
    const a = unitOf('Pikeguard', 'UNIT_SPEARMAN');
    const b = unitOf('Halberdier', 'UNIT_PIKEMAN');
    a.row = { new: 'UNIT_SPEARMAN', noCopiedEffects: true };
    b.row = { new: 'UNIT_PIKEMAN', noCopiedEffects: true };
    a.lists = upgradeTo(b);
    b.lists = upgradeTo(a);
    const p = projectOf(a, b);
    expect(messages(p, a)).toMatch(/its upgrades lead back to it \(Pikeguard upgrades to Halberdier upgrades to Pikeguard\)/);
    // The Lancer's class (a game class) comes before this mod's: Halberdier upgrades to the Lancer, no loop.
    b.lists = { Unit_ClassUpgrades: { added: [{ UnitClassType: componentTypeName('unitClass', a, '') }, { UnitClassType: 'UNITCLASS_LANCER' }] } };
    expect(messages(p, a)).not.toMatch(/lead back/);
  });

  it('follows the chain per civilization and names the one whose own unit closes it', () => {
    const civ = newCivilization('Atlantis');
    const scout = unitOf('Outrider', 'UNIT_SCOUT', { lists: upgradeTo('UNITCLASS_LANCER') });
    scout.row = { new: 'UNIT_SCOUT', noCopiedEffects: true };
    const hussar = unitOf('Sea Hussar', 'UNIT_LANCER', { lists: upgradeTo(scout) });
    hussar.row = { new: 'UNIT_LANCER', noCopiedEffects: true };
    hussar.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    const p = projectOf(civ, scout, hussar);
    expect(messages(p, scout)).toMatch(/its upgrades lead back to it for Atlantis \(Outrider upgrades to Sea Hussar upgrades to Outrider\)/);
  });

  it('a building’s replacement given by a change to its base is followed too (the loop rule reads the item as it ends)', () => {
    const hall = newBuilding('Town Hall');
    hall.row = { new: 'BUILDING_MONUMENT' };
    const change = newTweak('Monument stops');
    change.area = 'building';
    change.row = { existing: 'BUILDING_MONUMENT' };
    change.columns = { ReplacementBuildingClass: componentTypeName('buildingClass', hall, '') };
    const p = projectOf(hall, change);
    expect(inheritedFromChanges(hall, viewContext(p, ''))?.columns.map((x) => x.column)).toEqual(['ReplacementBuildingClass']);
    expect(validateProject(p).filter((i) => i.componentId === hall.id && i.severity === 'error').map((i) => i.message).join('\n')).toMatch(/names its own kind of building/);
  });

  it('is nothing for a copy of a row this mod does not edit', () => {
    const u = unitOf('Scout copy', 'UNIT_SCOUT');
    expect(inheritedFromChanges(u, viewContext(projectOf(u), ''))).toBeUndefined();
  });
});
