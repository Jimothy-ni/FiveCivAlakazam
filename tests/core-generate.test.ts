import { describe, expect, it } from 'vitest';
import { componentTypeName } from '../src/core/ids';
import { buildAuditManifest } from '../src/core/manifest';
import { generateMod } from '../src/core/generate';
import { validateProject, hasErrors } from '../src/core/validate';
import { newCivilization, newUnit, newImprovement, newResource, newPromotion } from '../src/core/factory';
import { sampleProject } from './support/sampleProject';
import { abilityRowsEdit, flagEdit, flavourEdit, freeUnitsEdit, keyedYieldEdit, namesEdit, neededEdit, oneEdit, pickEdit, weightEdit, yieldEdit } from './support/lists';
import { isNew, type CivilizationComponent } from '../src/core/types';
import { markedProject } from './support/ownFiles';

describe('generateMod', () => {
  it('produces XML for civs/techs and SQL for units/buildings/eras', () => {
    const { project } = sampleProject();
    const generated = generateMod(project);
    const paths = generated.files.map((f) => f.path);
    expect(paths).toContain('XML/Civ_Atlantis.xml');
    expect(paths).toContain('XML/Tech_Hydrodynamics.xml');
    expect(paths).toContain('XML/GameText.xml');
    expect(paths).toContain('SQL/Unit_Wave_Rider.sql');
    expect(paths).toContain('SQL/Building_Grand_Aquarium.sql');
    expect(paths).toContain('SQL/Era_Mythic_Era.sql');
    expect(paths).toContain('SQL/Civ_Atlantis_Art.sql');
    // XML database updates must run before SQL ones reference their rows.
    const xmlIdx = paths.indexOf('XML/Civ_Atlantis.xml');
    const sqlIdx = paths.indexOf('SQL/Unit_Wave_Rider.sql');
    expect(xmlIdx).toBeLessThan(sqlIdx);
  });

  it('wires the unique unit to its civilization through the cloned class', () => {
    const { project } = sampleProject();
    const generated = generateMod(project);
    const unitSql = generated.files.find((f) => f.path === 'SQL/Unit_Wave_Rider.sql')!.content;
    expect(unitSql).toContain("SELECT 'CIVILIZATION_ATLANTIS', Class, 'UNIT_WAVE_RIDER' FROM Units WHERE Type = 'UNIT_WAVE_RIDER';");
    expect(unitSql).toContain("CREATE TABLE Units_5CAM_Clone AS SELECT * FROM Units WHERE Type = 'UNIT_TRIREME';");
    expect(unitSql).toContain('Combat = 12');
  });

  it('emits Building_FreeUnits rows for free units granted by a building', () => {
    const { project, building } = sampleProject();
    building.lists = { Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_WORKER', count: 2 }, { unitType: 'UNIT_MISSIONARY', count: 1 }]) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain("INSERT INTO Building_FreeUnits (BuildingType, UnitType, NumUnits) VALUES ('BUILDING_GRAND_AQUARIUM', 'UNIT_WORKER', 2);");
    expect(sql).toContain("INSERT INTO Building_FreeUnits (BuildingType, UnitType, NumUnits) VALUES ('BUILDING_GRAND_AQUARIUM', 'UNIT_MISSIONARY', 1);");
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.includes('when finished'))).toBe(true);
  });

  it('omits Building_FreeUnits when none are set', () => {
    const { project } = sampleProject();
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    // The base's own free units are copied with the other child rows; none is added.
    expect(sql).not.toContain('INSERT INTO Building_FreeUnits (BuildingType, UnitType, NumUnits) VALUES');
  });

  it('emits Unit_YieldFromKills rows (yield earned per enemy kill) with delete-then-insert', () => {
    const { project, unit } = sampleProject();
    unit.lists = { ...unit.lists, Unit_YieldFromKills: yieldEdit({ YIELD_SCIENCE: 50 }) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Unit_Wave_Rider.sql')!.content;
    expect(sql).toContain("DELETE FROM Unit_YieldFromKills WHERE UnitType = 'UNIT_WAVE_RIDER' AND YieldType = 'YIELD_SCIENCE';");
    expect(sql).toContain("INSERT INTO Unit_YieldFromKills (UnitType, YieldType, Yield) VALUES ('UNIT_WAVE_RIDER', 'YIELD_SCIENCE', 50);");
    const explain = generated.explain.find((e) => e.title === 'Unit: Wave Rider')!;
    expect(explain.details.some((d) => d.startsWith('Yield from kills: Science from each kill: 50%'))).toBe(true);
  });

  it('emits Unit_Flavors overrides (AI build weighting) with delete-then-insert', () => {
    const { project, unit } = sampleProject();
    unit.lists = { ...unit.lists, Unit_Flavors: flavourEdit({ FLAVOR_NAVAL: 8 }) };
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Unit_Wave_Rider.sql')!.content;
    expect(sql).toContain("DELETE FROM Unit_Flavors WHERE UnitType = 'UNIT_WAVE_RIDER' AND FlavorType = 'FLAVOR_NAVAL';");
    expect(sql).toContain("INSERT INTO Unit_Flavors (UnitType, FlavorType, Flavor) VALUES ('UNIT_WAVE_RIDER', 'FLAVOR_NAVAL', 8);");
  });

  it('emits Building_Flavors overrides (AI build weighting)', () => {
    const { project, building } = sampleProject();
    building.lists = { ...building.lists, Building_Flavors: flavourEdit({ FLAVOR_CULTURE: 9 }) };
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain("DELETE FROM Building_Flavors WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND FlavorType = 'FLAVOR_CULTURE';");
    expect(sql).toContain("INSERT INTO Building_Flavors (BuildingType, FlavorType, Flavor) VALUES ('BUILDING_GRAND_AQUARIUM', 'FLAVOR_CULTURE', 9);");
  });

  it('emits Building_ResourceYieldChanges rows (yield per worked resource) and clones the table', () => {
    const { project, building } = sampleProject();
    building.lists = { ...building.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    // The child table is cloned from the base building like the other yield tables…
    expect(sql).toContain('CREATE TABLE Building_ResourceYieldChanges_5CAM_Clone');
    // …then the authored row replaces any cloned value for that resource+yield.
    expect(sql).toContain(
      "DELETE FROM Building_ResourceYieldChanges WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND ResourceType = 'RESOURCE_WHEAT' AND YieldType = 'YIELD_CULTURE';"
    );
    expect(sql).toContain(
      "INSERT INTO Building_ResourceYieldChanges (BuildingType, ResourceType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'RESOURCE_WHEAT', 'YIELD_CULTURE', 2);"
    );
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.includes('Yields from worked resources'))).toBe(true);
  });

  it('emits Building_TerrainYieldChanges rows (yield per worked terrain) and clones the table', () => {
    const { project, building } = sampleProject();
    building.lists = {
      Building_TerrainYieldChanges: keyedYieldEdit('TerrainType', 'terrainType', [
        { terrainType: 'TERRAIN_DESERT', yieldType: 'YIELD_FOOD', amount: 1 },
        { terrainType: 'TERRAIN_DESERT', yieldType: 'YIELD_GOLD', amount: 1 },
      ]),
    };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain('CREATE TABLE Building_TerrainYieldChanges_5CAM_Clone');
    expect(sql).toContain(
      "DELETE FROM Building_TerrainYieldChanges WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND TerrainType = 'TERRAIN_DESERT' AND YieldType = 'YIELD_FOOD';"
    );
    expect(sql).toContain(
      "INSERT INTO Building_TerrainYieldChanges (BuildingType, TerrainType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'TERRAIN_DESERT', 'YIELD_GOLD', 1);"
    );
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.includes('Yields from worked terrain'))).toBe(true);
  });

  it('emits Building_SeaPlotYieldChanges rows (yield on worked sea tiles)', () => {
    const { project, building } = sampleProject();
    building.lists = { ...building.lists, Building_SeaPlotYieldChanges: yieldEdit({ YIELD_PRODUCTION: 2, YIELD_GOLD: 1 }) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain('CREATE TABLE Building_SeaPlotYieldChanges_5CAM_Clone');
    expect(sql).toContain("DELETE FROM Building_SeaPlotYieldChanges WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND YieldType = 'YIELD_PRODUCTION';");
    expect(sql).toContain("INSERT INTO Building_SeaPlotYieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'YIELD_PRODUCTION', 2);");
    expect(sql).toContain("INSERT INTO Building_SeaPlotYieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'YIELD_GOLD', 1);");
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.includes('Yields on worked sea tiles'))).toBe(true);
  });

  it('sets specialist slots and emits Building_SpecialistYieldChanges rows', () => {
    const { project, building } = sampleProject();
    building.columns = { ...building.columns, SpecialistType: 'SPECIALIST_MERCHANT' };
    building.columns = { ...building.columns, SpecialistCount: 2 };
    building.lists = { ...building.lists, Building_SpecialistYieldChanges: keyedYieldEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_MERCHANT', yieldType: 'YIELD_GOLD', amount: 2 }]) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    // Slot columns land in the cloned Buildings row.
    expect(sql).toContain("SpecialistType = 'SPECIALIST_MERCHANT'");
    expect(sql).toContain('SpecialistCount = 2');
    // Per-specialist yield is its own (cloned + replaced) child table.
    expect(sql).toContain('CREATE TABLE Building_SpecialistYieldChanges_5CAM_Clone');
    expect(sql).toContain(
      "DELETE FROM Building_SpecialistYieldChanges WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND SpecialistType = 'SPECIALIST_MERCHANT' AND YieldType = 'YIELD_GOLD';"
    );
    expect(sql).toContain(
      "INSERT INTO Building_SpecialistYieldChanges (BuildingType, SpecialistType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'SPECIALIST_MERCHANT', 'YIELD_GOLD', 2);"
    );
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => /^Specialist kind: Merchant; specialist slots: \d+\.$/.test(d))).toBe(true);
    expect(explain.details.some((d) => d.includes('Yields per worked specialist'))).toBe(true);
  });

  it('sets Great Work slots on the cloned building row', () => {
    const { project, building } = sampleProject();
    building.columns = { ...building.columns, GreatWorkSlotType: 'GREAT_WORK_SLOT_MUSIC' };
    building.columns = { ...building.columns, GreatWorkCount: 2 };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain("GreatWorkSlotType = 'GREAT_WORK_SLOT_MUSIC'");
    expect(sql).toContain('GreatWorkCount = 2');
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d === 'Great Work kind: Music; great work slots: 2.')).toBe(true);
  });

  it('sets placement flags and Building_LocalResourceOrs requirements', () => {
    const { project, building } = sampleProject();
    building.columns = { ...building.columns, Water: 1, NearbyMountainRequired: 1 };
    building.lists = { ...building.lists, Building_LocalResourceOrs: pickEdit('ResourceType', ['RESOURCE_GOLD', 'RESOURCE_SILVER']) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    // Placement booleans land in the cloned Buildings row.
    expect(sql).toContain('Water = 1');
    expect(sql).toContain('NearbyMountainRequired = 1');
    // The nearby-resource requirement is its own (cloned + replaced) child table.
    expect(sql).toContain('CREATE TABLE Building_LocalResourceOrs_5CAM_Clone');
    expect(sql).toContain("INSERT INTO Building_LocalResourceOrs (BuildingType, ResourceType) VALUES ('BUILDING_GRAND_AQUARIUM', 'RESOURCE_GOLD');");
    expect(sql).toContain("INSERT INTO Building_LocalResourceOrs (BuildingType, ResourceType) VALUES ('BUILDING_GRAND_AQUARIUM', 'RESOURCE_SILVER');");
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.includes('Placement: Coastal required'))).toBe(true);
    expect(explain.details.some((d) => d.startsWith('Requires a nearby resource (any one): '))).toBe(true);
  });

  it('emits Building_ClassesNeededInCity prerequisites, by class (a list since format 8)', () => {
    const { project, building } = sampleProject();
    building.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_MARKET']) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain('CREATE TABLE Building_ClassesNeededInCity_5CAM_Clone');
    expect(sql).toContain("INSERT INTO Building_ClassesNeededInCity (BuildingType, BuildingClassType) VALUES ('BUILDING_GRAND_AQUARIUM', 'BUILDINGCLASS_MARKET');");
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.startsWith('Requires buildings in the city first: '))).toBe(true);
  });

  it('sets Buildings.FreeBuilding, a kind of building (its class), in the copied row', () => {
    const { project, building } = sampleProject();
    building.columns = { ...building.columns, FreeBuilding: 'BUILDINGCLASS_LIGHTHOUSE' };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toMatch(/UPDATE Buildings_5CAM_Clone SET .*FreeBuilding = 'BUILDINGCLASS_LIGHTHOUSE'/);
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.includes('Free building in every city: Lighthouse, once it is built.'))).toBe(true);
  });

  it('omits Buildings.FreeBuilding when none is set', () => {
    const { project } = sampleProject();
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).not.toContain('FreeBuilding =');
  });

  it('stores Traits.FreeBuilding as a building Type in XML, but FreeUnit (a unit class, + prereq) in SQL', () => {
    const { project, civ } = sampleProject();
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: 'BUILDING_HARBOR' };
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnit: 'UNITCLASS_WORKBOAT' };
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnitPrereqTech: 'TECH_SAILING' };
    const generated = generateMod(project);
    // Traits.FreeBuilding is *Building-type*-valued (unlike Buildings.FreeBuilding,
    // which is class-valued), so the chosen Type is stored verbatim in the XML row.
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<FreeBuilding>BUILDING_HARBOR</FreeBuilding>');
    // Traits.FreeUnit is UnitClass-valued (the box names the class, format 9), written in SQL after this mod's units exist.
    const civSql = generated.files.find((f) => f.path === 'SQL/Civ_Atlantis_Art.sql')!.content;
    expect(civSql).toContain("UPDATE Traits SET FreeUnit = 'UNITCLASS_WORKBOAT', FreeUnitPrereqTech = 'TECH_SAILING' WHERE Type = 'TRAIT_CHILDREN_OF_THE_SEA';");
    // FreeBuilding must never be emitted as a class subselect.
    expect(civSql).not.toContain('FreeBuilding');
    const explain = generated.explain.find((e) => e.title === 'Civilization: Atlantis')!;
    expect(explain.details.some((d) => d.includes('Free building in every city: Harbor, wherever it could be built.'))).toBe(true);
    expect(explain.details.some((d) => d.includes('Free unit: Work Boat, given when you research Sailing'))).toBe(true);
  });

  it('grants the trait free unit from the start when no prereq tech is set (no FreeUnitPrereqTech)', () => {
    const { project, civ } = sampleProject();
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnit: 'UNITCLASS_WORKBOAT' };
    const civSql = generateMod(project).files.find((f) => f.path === 'SQL/Civ_Atlantis_Art.sql')!.content;
    expect(civSql).toContain("UPDATE Traits SET FreeUnit = 'UNITCLASS_WORKBOAT' WHERE Type = 'TRAIT_CHILDREN_OF_THE_SEA';");
    expect(civSql).not.toContain('FreeUnitPrereqTech');
  });

  it('emits Trait_ImprovementYieldChanges rows in the civ XML (yield per worked improvement)', () => {
    const { project, civ } = sampleProject();
    civ.lists = {
      ...civ.lists,
      Trait_ImprovementYieldChanges: abilityRowsEdit('ImprovementType', 'improvementType', [
        { improvementType: 'IMPROVEMENT_ACADEMY', yieldType: 'YIELD_SCIENCE', amount: 2 },
        { improvementType: 'IMPROVEMENT_FARM', yieldType: 'YIELD_CULTURE', amount: 1 },
      ]),
    };
    const generated = generateMod(project);
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<Trait_ImprovementYieldChanges>');
    expect(civXml).toContain('<ImprovementType>IMPROVEMENT_ACADEMY</ImprovementType>');
    expect(civXml).toContain('<TraitType>TRAIT_CHILDREN_OF_THE_SEA</TraitType>');
    const explain = generated.explain.find((e) => e.title === 'Civilization: Atlantis')!;
    // Worded as its list (format 8), as a change's list is.
    expect(explain.details).toContain('Worked improvements give more: +2 Science on Academy; +1 Culture on Farm.');
  });

  it('emits a civ-trait grant of a project promotion in SQL, after the promotion (XML runs first)', () => {
    const project = markedProject('M', 'A');
    const civ = newCivilization('Otterland');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['London']) };
    const promo = newPromotion('Rain Coat');
    civ.ext.ability = {
      name: "Miller's Luck",
      texts: { Description: 'x' },
      columns: {},
      assets: {},
    };
    civ.lists = { ...civ.lists, Trait_FreePromotionUnitCombats: { added: [componentTypeName('promotion', promo), 'PROMOTION_MEDIC'].map((PromotionType) => ({ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType })) } };
    // Civ pushed BEFORE the promotion on purpose.
    project.components.push(civ, promo);
    const gen = generateMod(project);
    const civXml = gen.files.find((f) => f.path === 'XML/Civ_Otterland.xml')!.content;
    const civSql = gen.files.find((f) => f.path === 'SQL/Civ_Otterland_Art.sql')!.content;
    // The base-game grant stays in XML; the project grant does NOT (it would run
    // before the promotion exists) — it moves to the companion SQL instead.
    expect(civXml).toContain('<PromotionType>PROMOTION_MEDIC</PromotionType>');
    expect(civXml).not.toContain('PROMOTION_RAIN_COAT');
    expect(civSql).toContain("INSERT INTO Trait_FreePromotionUnitCombats (TraitType, UnitCombatType, PromotionType) VALUES ('TRAIT_MILLERS_LUCK', 'UNITCOMBAT_MELEE', 'PROMOTION_RAIN_COAT');");
    // The promotion file is ordered before the civ's companion SQL.
    const paths = gen.files.map((f) => f.path);
    expect(paths.indexOf('SQL/Promotion_Rain_Coat.sql')).toBeLessThan(paths.indexOf('SQL/Civ_Otterland_Art.sql'));
  });

  it('orders a project promotion before a unit that grants it (load-order safety)', () => {
    const project = markedProject('M', 'A');
    const unit = newUnit('Lanterns');
    unit.row = { ...unit.row, new: 'UNIT_PIKEMAN' };
    const promo = newPromotion('Rain Coat');
    unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', [componentTypeName('promotion', promo)]) };
    // Unit pushed BEFORE the promotion on purpose — generation must still run the
    // promotion's file first so the unit's Unit_FreePromotions insert resolves.
    project.components.push(unit, promo);
    const paths = generateMod(project).files.map((f) => f.path);
    const promoIdx = paths.indexOf('SQL/Promotion_Rain_Coat.sql');
    const unitIdx = paths.indexOf('SQL/Unit_Lanterns.sql');
    expect(promoIdx).toBeGreaterThanOrEqual(0);
    expect(unitIdx).toBeGreaterThan(promoIdx);
  });

  it('gives the Worker build action an icon, order and help borrowed from the source improvement', () => {
    const project = markedProject('M', 'A');
    const imp = newImprovement('Herb Garden');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    project.components.push(imp);
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Improvement_Herb_Garden.sql')!.content;
    expect(sql).toContain("UPDATE Builds SET Help = 'TXT_KEY_BUILD_HERB_GARDEN_HELP'");
    expect(sql).toContain("OrderPriority = (SELECT OrderPriority FROM Builds WHERE ImprovementType = 'IMPROVEMENT_FARM')");
    expect(sql).toContain("IconAtlas = (SELECT IconAtlas FROM Builds WHERE ImprovementType = 'IMPROVEMENT_FARM')");
  });

  it('warns on conflicting start biases and placeholder leader/borrowed art', () => {
    const { project, civ } = sampleProject();
    civ.lists = { ...civ.lists, Civilization_Start_Along_Ocean: flagEdit('StartAlongOcean', true) };
    civ.lists = { ...civ.lists, Civilization_Start_Along_River: flagEdit('StartAlongRiver', true) };
    // An older project still on the old factory default (a new one leaves "Looks like" empty).
    civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
    civ.ext.borrowSceneFromLeader = 'LEADER_ALEXANDER';
    const warnings = generateMod(project).warnings.map((w) => w.message);
    expect(warnings.some((m) => m.includes('the game honours only one start bias'))).toBe(true);
    expect(warnings.some((m) => m.includes('no leader portrait imported'))).toBe(true);
    expect(warnings.some((m) => m.includes('it looks like Greece, which older versions'))).toBe(true);
  });

  it('lists every database type a component creates in the audit manifest', () => {
    const { project } = sampleProject();
    const types = buildAuditManifest(project, [], []).databaseTypesCreated;
    // A civilization also creates a leader, trait, player colour and two colours.
    expect(types).toEqual(expect.arrayContaining([
      'LEADER_QUEEN_KETO',
      'TRAIT_CHILDREN_OF_THE_SEA',
      'PLAYERCOLOR_ATLANTIS',
      'COLOR_PLAYER_ATLANTIS_BACKGROUND',
      'COLOR_PLAYER_ATLANTIS_ICON',
    ]));
    // A non-unique (wonder) building also creates its building class.
    expect(types).toContain('BUILDINGCLASS_GRAND_AQUARIUM');
  });

  it('applies a project-wide type prefix to every generated identifier and cross-reference', () => {
    const project = markedProject('Otterland', 'A');
    project.properties.typePrefix = 'mfm'; // normalised to MFM
    const civ = newCivilization('Otter Shore');
    civ.ext.leader.name = 'Mora Reed';
    civ.ext.ability = { name: "Miller's Luck", texts: { Description: 'x' }, columns: {}, assets: {} };
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['London']) };
    const promo = newPromotion('Rain Coat');
    const unit = newUnit('Lanterns of the Hill');
    unit.row = { ...unit.row, new: 'UNIT_PIKEMAN' };
    unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    // As the editor stores it: the project promotion's prefixed Type.
    unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', [componentTypeName('promotion', promo, 'MFM')]) };
    const imp = newImprovement('Herb Garden');
    imp.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    project.components.push(civ, promo, unit, imp);

    const gen = generateMod(project);
    const content = (p: string) => gen.files.find((f) => f.path === p)!.content as string;

    const civXml = content('XML/Civ_Otter_Shore.xml');
    expect(civXml).toContain('<Type>CIVILIZATION_MFM_OTTER_SHORE</Type>');
    expect(civXml).toContain('LEADER_MFM_MORA_REED');
    expect(civXml).toContain('TRAIT_MFM_MILLERS_LUCK');

    const unitSql = content('SQL/Unit_Lanterns_Of_The_Hill.sql');
    expect(unitSql).toContain("Type = 'UNIT_MFM_LANTERNS_OF_THE_HILL'");
    // Cross-ref to the project promotion is prefixed and matches the promotion's own Type.
    expect(unitSql).toContain(
      "INSERT INTO Unit_FreePromotions (UnitType, PromotionType) VALUES ('UNIT_MFM_LANTERNS_OF_THE_HILL', 'PROMOTION_MFM_RAIN_COAT');"
    );
    expect(unitSql).toContain("'CIVILIZATION_MFM_OTTER_SHORE'");
    // Base-game references are never prefixed.
    expect(unitSql).toContain("WHERE Type = 'UNIT_PIKEMAN'");
    expect(unitSql).not.toContain('UNIT_MFM_PIKEMAN');

    expect(content('SQL/Promotion_Rain_Coat.sql')).toContain("Type = 'PROMOTION_MFM_RAIN_COAT'");
    const impSql = content('SQL/Improvement_Herb_Garden.sql');
    expect(impSql).toContain("Type = 'IMPROVEMENT_MFM_HERB_GARDEN'");
    expect(impSql).toContain("'BUILD_MFM_HERB_GARDEN'");
    expect(impSql).toContain("'CIVILIZATION_MFM_OTTER_SHORE'");

    // The prefixed promotion cross-reference is recognised, so validation is error-free.
    expect(validateProject(project).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('maps the user primary (main) color to PlayerColors.SecondaryColor (Civ V renders Secondary as the dominant color)', () => {
    const { project } = sampleProject();
    const civXml = generateMod(project).files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    // The user's "primary" is their dominant color; Civ V shows PlayerColors
    // SecondaryColor as the dominant one, so primary must feed SecondaryColor.
    expect(civXml).toContain('<PrimaryColor>COLOR_PLAYER_ATLANTIS_ICON</PrimaryColor>');
    expect(civXml).toContain('<SecondaryColor>COLOR_PLAYER_ATLANTIS_BACKGROUND</SecondaryColor>');
    // Each name holds the colour it says: the background the main colour, the icon the accent.
    const civ = project.components.find((c): c is CivilizationComponent => isNew(c, 'civilization'))!;
    const red = (type: string) => Number(new RegExp(`<Type>${type}</Type>\\s*<Red>([^<]+)</Red>`).exec(civXml)?.[1]);
    expect(civ.ext.primaryColor.r).not.toBe(civ.ext.secondaryColor.r);
    expect(red('COLOR_PLAYER_ATLANTIS_BACKGROUND')).toBeCloseTo(civ.ext.primaryColor.r / 255, 2);
    expect(red('COLOR_PLAYER_ATLANTIS_ICON')).toBeCloseTo(civ.ext.secondaryColor.r / 255, 2);
  });

  it('applies leader approach biases, defaulting unset stances to a neutral 5', () => {
    const { project, civ } = sampleProject();
    civ.lists = { ...civ.lists, Leader_MajorCivApproachBiases: weightEdit('MajorCivApproachType', { MAJOR_CIV_APPROACH_GUARDED: 8, MAJOR_CIV_APPROACH_WAR: 4 }) };
    civ.lists = { ...civ.lists, Leader_MinorCivApproachBiases: weightEdit('MinorCivApproachType', { MINOR_CIV_APPROACH_PROTECTIVE: 6 }) };
    const civXml = generateMod(project).files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    // Overridden stances use their value…
    expect(civXml).toContain('<MajorCivApproachType>MAJOR_CIV_APPROACH_GUARDED</MajorCivApproachType>');
    expect(civXml).toMatch(/MAJOR_CIV_APPROACH_GUARDED<\/MajorCivApproachType>\s*<Bias>8<\/Bias>/);
    expect(civXml).toMatch(/MAJOR_CIV_APPROACH_WAR<\/MajorCivApproachType>\s*<Bias>4<\/Bias>/);
    expect(civXml).toMatch(/MINOR_CIV_APPROACH_PROTECTIVE<\/MinorCivApproachType>\s*<Bias>6<\/Bias>/);
    // …and an unset stance keeps the neutral default of 5.
    expect(civXml).toMatch(/MAJOR_CIV_APPROACH_NEUTRAL<\/MajorCivApproachType>\s*<Bias>5<\/Bias>/);
  });

  it('emits Trait_UnimprovedFeatureYieldChanges rows in the civ XML (yield per worked unimproved feature)', () => {
    const { project, civ } = sampleProject();
    civ.lists = { ...civ.lists, Trait_UnimprovedFeatureYieldChanges: abilityRowsEdit('FeatureType', 'featureType', [{ featureType: 'FEATURE_FOREST', yieldType: 'YIELD_FAITH', amount: 1 }]) };
    const generated = generateMod(project);
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<Trait_UnimprovedFeatureYieldChanges>');
    expect(civXml).toContain('<FeatureType>FEATURE_FOREST</FeatureType>');
    expect(civXml).toContain('<Yield>1</Yield>');
  });

  it('emits Trait_FreePromotionUnitCombats rows in the civ XML for a promotion by combat type (never Trait_FreePromotions, which the game never reads)', () => {
    const { project, civ } = sampleProject();
    civ.lists = { ...civ.lists, Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_DRILL_1' }] } };
    const generated = generateMod(project);
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<Trait_FreePromotionUnitCombats>');
    expect(civXml).not.toContain('<Trait_FreePromotions>');
    expect(civXml).toContain('<PromotionType>PROMOTION_DRILL_1</PromotionType>');
    const explain = generated.explain.find((e) => e.title === 'Civilization: Atlantis')!;
    expect(explain.details.some((d) => d.startsWith('Units of a type start with a promotion:'))).toBe(true);
  });

  it('emits Trait_SpecialistYieldChanges rows in the civ XML (yield per specialist)', () => {
    const { project, civ } = sampleProject();
    civ.lists = { ...civ.lists, Trait_SpecialistYieldChanges: abilityRowsEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_SCIENTIST', yieldType: 'YIELD_SCIENCE', amount: 2 }]) };
    const generated = generateMod(project);
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<Trait_SpecialistYieldChanges>');
    expect(civXml).toContain('<SpecialistType>SPECIALIST_SCIENTIST</SpecialistType>');
    expect(civXml).toContain('<Yield>2</Yield>');
    const explain = generated.explain.find((e) => e.title === 'Civilization: Atlantis')!;
    expect(explain.details.some((d) => d.startsWith('Specialists give more:'))).toBe(true);
  });

  it('emits Trait_Terrains rows in the civ XML for per-terrain strategic-resource modifiers', () => {
    const { project, civ } = sampleProject();
    // A percentage (100 doubles, as Russia's trait does).
    civ.lists = { ...civ.lists, Trait_Terrains: abilityRowsEdit('TerrainType', 'terrainType', [{ terrainType: 'TERRAIN_TUNDRA', quantityModifier: 100 }], 'quantityModifier', 'StrategicResourceQuantityModifier') };
    const generated = generateMod(project);
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<Trait_Terrains>');
    expect(civXml).toContain('<TerrainType>TERRAIN_TUNDRA</TerrainType>');
    expect(civXml).toContain('<StrategicResourceQuantityModifier>100</StrategicResourceQuantityModifier>');
    const explain = generated.explain.find((e) => e.title === 'Civilization: Atlantis')!;
    expect(explain.details.some((d) => d.includes('+100% strategic resources on Tundra'))).toBe(true);
  });

  it('omits the trait child tables when none are set', () => {
    const { project } = sampleProject();
    const civXml = generateMod(project).files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).not.toContain('Trait_ImprovementYieldChanges');
    expect(civXml).not.toContain('Trait_UnimprovedFeatureYieldChanges');
    expect(civXml).not.toContain('Trait_FreePromotions');
    expect(civXml).not.toContain('Trait_SpecialistYieldChanges');
    expect(civXml).not.toContain('Trait_Terrains');
  });

  it('emits Leader_Flavors rows for the AI playstyle weights set on a civ', () => {
    const { project, civ } = sampleProject();
    civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_NAVAL: 9, FLAVOR_SCIENCE: 7 }) };
    const generated = generateMod(project);
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<Leader_Flavors>');
    expect(civXml).toContain('<FlavorType>FLAVOR_NAVAL</FlavorType>');
    expect(civXml).toContain('<Flavor>9</Flavor>');
    expect(civXml).toContain('<LeaderType>LEADER_QUEEN_KETO</LeaderType>');
    const explain = generated.explain.find((e) => e.title === 'Civilization: Atlantis')!;
    expect(explain.details.some((d) => d.includes('How a computer player plays it'))).toBe(true);
  });

  it('emits start-bias and religion rows for a civ, only when set', () => {
    const { project, civ } = sampleProject();
    civ.lists = { ...civ.lists, Civilization_Start_Along_Ocean: flagEdit('StartAlongOcean', true) };
    civ.lists = { ...civ.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_HILLS']) };
    civ.lists = { ...civ.lists, Civilization_Start_Region_Avoid: pickEdit('RegionType', ['REGION_DESERT']) };
    civ.lists = { ...civ.lists, Civilization_Religions: oneEdit('ReligionType', 'RELIGION_BUDDHISM') };
    const generated = generateMod(project);
    const civXml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(civXml).toContain('<Civilization_Start_Along_Ocean>');
    expect(civXml).toContain('<Civilization_Start_Region_Priority>');
    expect(civXml).toContain('<RegionType>REGION_HILLS</RegionType>');
    expect(civXml).toContain('<Civilization_Start_Region_Avoid>');
    expect(civXml).toContain('<Civilization_Religions>');
    expect(civXml).toContain('<ReligionType>RELIGION_BUDDHISM</ReligionType>');
    // Not emitted when not set.
    expect(civXml).not.toContain('Civilization_Start_Along_River');
  });

  it('omits start-bias and religion tables when none are set, but always writes the full Leader_Flavors set', () => {
    const { project } = sampleProject();
    const civXml = generateMod(project).files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    // A flavour with no row counts as 0 to the AI, so all 38 are written, unset ones at 5.
    expect(civXml.match(/<FlavorType>/g)?.length).toBe(38);
    expect(civXml).toMatch(/<FlavorType>FLAVOR_OFFENSE<\/FlavorType>\s*<Flavor>5<\/Flavor>/);
    expect(civXml).not.toContain('Civilization_Start_Along_Ocean');
    expect(civXml).not.toContain('Civilization_Start_Region_Priority');
    expect(civXml).not.toContain('Civilization_Religions');
  });

  it('generates a custom improvement: clones art, authors terrain/yields/build action', () => {
    const project = markedProject('Mod', 'A');
    const imp = newImprovement('Kelp Farm');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FISHING_BOATS' };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    imp.lists = { ...imp.lists, Improvement_Yields: yieldEdit({ YIELD_FOOD: 1 }) };
    imp.ext.prereqTech = 'TECH_SAILING';
    imp.ext.builderUnits = ['UNIT_WORKBOAT'];
    project.components.push(imp);
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Improvement_Kelp_Farm.sql')!.content;
    // Cloned from the source for art + defaults, with our identity.
    expect(sql).toContain("CREATE TABLE Improvements_5CAM_Clone AS SELECT * FROM Improvements WHERE Type = 'IMPROVEMENT_FISHING_BOATS';");
    expect(sql).toContain("Type = 'IMPROVEMENT_KELP_FARM'");
    // Valid terrain, yields, and a worker build action wired to the builder unit.
    expect(sql).toContain("INSERT INTO Improvement_ValidTerrains (ImprovementType, TerrainType) VALUES ('IMPROVEMENT_KELP_FARM', 'TERRAIN_COAST');");
    expect(sql).toContain("INSERT INTO Improvement_Yields (ImprovementType, YieldType, Yield) VALUES ('IMPROVEMENT_KELP_FARM', 'YIELD_FOOD', 1);");
    expect(sql).toContain("'BUILD_KELP_FARM'");
    expect(sql).toContain("'IMPROVEMENT_KELP_FARM', 'ENTITY_EVENT_BUILD'");
    expect(sql).toContain("INSERT INTO Unit_Builds (UnitType, BuildType) VALUES ('UNIT_WORKBOAT', 'BUILD_KELP_FARM');");
    // A coast/ocean improvement is a water build: both the improvement and its
    // build action must carry Water=1 or it can't be built on water tiles.
    expect(sql).toContain('Water = 1');
    expect(sql).toMatch(/INSERT INTO Builds \([^)]*,\s*Water[,)]/);
  });

  it('emits Improvement_TechYieldChanges rows for a tech-unlocked yield (e.g. +1 Gold at Economics)', () => {
    const project = markedProject('Mod', 'A');
    const imp = newImprovement('Herb Garden');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    imp.lists = { ...imp.lists, Improvement_Yields: yieldEdit({ YIELD_PRODUCTION: 1, YIELD_GOLD: 1 }) };
    imp.lists = { ...imp.lists, Improvement_TechYieldChanges: keyedYieldEdit('TechType', 'techType', [{ techType: 'TECH_ECONOMICS', yieldType: 'YIELD_GOLD', amount: 1 }]) };
    project.components.push(imp);
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Improvement_Herb_Garden.sql')!.content;
    expect(sql).toContain(
      "INSERT INTO Improvement_TechYieldChanges (ImprovementType, TechType, YieldType, Yield) VALUES ('IMPROVEMENT_HERB_GARDEN', 'TECH_ECONOMICS', 'YIELD_GOLD', 1);"
    );
    const explain = generated.explain.find((e) => e.title === 'Improvement: Herb Garden')!;
    expect(explain.details.some((d) => d.includes('Economics'))).toBe(true);
  });

  it('does not flag a land improvement as a water build', () => {
    const project = markedProject('Mod', 'A');
    const imp = newImprovement('Terrace');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    project.components.push(imp);
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Improvement_Terrace.sql')!.content;
    expect(sql).toContain('Water = 0');
    expect(sql).not.toMatch(/INSERT INTO Builds \([^)]*,\s*Water[,)]/);
  });

  it('locks a unique improvement to its civilization (SpecificCivRequired)', () => {
    const project = markedProject('Mod', 'A');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    const imp = newImprovement('Coral Garden');
    imp.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    project.components.push(civ, imp);
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Improvement_Coral_Garden.sql')!.content;
    expect(sql).toContain('SpecificCivRequired = 1');
    expect(sql).toContain("CivilizationType = 'CIVILIZATION_ATLANTIS'");
  });

  it('generates a custom resource: clones art/placement/child rows and replaces authored yields', () => {
    const project = markedProject('Mod', 'A');
    const res = newResource('Hazel Nuts');
    res.row = { ...res.row, new: 'RESOURCE_BANANA' };
    res.columns = { ...res.columns, ResourceClassType: 'RESOURCECLASS_LUXURY' };
    res.columns = { ...res.columns, Happiness: 4 };
    res.lists = { Resource_YieldChanges: yieldEdit({ YIELD_CULTURE: 1 }) };
    project.components.push(res);
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Resource_Hazel_Nuts.sql')!.content;
    expect(sql).toContain("CREATE TABLE Resources_5CAM_Clone AS SELECT * FROM Resources WHERE Type = 'RESOURCE_BANANA';");
    expect(sql).toContain("ResourceClassType = 'RESOURCECLASS_LUXURY'");
    expect(sql).toContain('Happiness = 4');
    // Child tables cloned so it is worked by the same improvement and keeps flavors.
    expect(sql).toContain('CREATE TABLE Improvement_ResourceTypes_5CAM_Clone');
    // Natural map-placement validity rows must be cloned too, or it never spawns.
    expect(sql).toContain('CREATE TABLE Resource_TerrainBooleans_5CAM_Clone');
    expect(sql).toContain('CREATE TABLE Resource_FeatureBooleans_5CAM_Clone');
    expect(sql).toContain('CREATE TABLE Resource_FeatureTerrainBooleans_5CAM_Clone');
    expect(sql).toContain('CREATE TABLE Resource_QuantityTypes_5CAM_Clone');
    // Authored yield replaces the cloned value for that yield.
    expect(sql).toContain("DELETE FROM Resource_YieldChanges WHERE ResourceType = 'RESOURCE_HAZEL_NUTS' AND YieldType = 'YIELD_CULTURE';");
    expect(sql).toContain("INSERT INTO Resource_YieldChanges (ResourceType, YieldType, Yield) VALUES ('RESOURCE_HAZEL_NUTS', 'YIELD_CULTURE', 1);");
  });

  it('applies advanced column overrides to a custom improvement', () => {
    const project = markedProject('Mod', 'A');
    const imp = newImprovement('Terrace Farm');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    imp.columns = { ...imp.columns, DefenseModifier: 25 };
    project.components.push(imp);
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Improvement_Terrace_Farm.sql')!.content;
    // Its own columns are written with the copy (format 9), after what the rest sets.
    expect(sql).toMatch(/UPDATE Improvements_5CAM_Clone SET .*DefenseModifier = 25;/);
  });

  it('applies advanced column overrides to a custom resource', () => {
    const project = markedProject('Mod', 'A');
    const res = newResource('Star Metal');
    res.row = { ...res.row, new: 'RESOURCE_IRON' };
    res.columns = { ...res.columns, AIObjective: 5 };
    project.components.push(res);
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Resource_Star_Metal.sql')!.content;
    expect(sql).toMatch(/UPDATE Resources_5CAM_Clone SET .*AIObjective = 5/);
  });

  it('rejects an advanced column the improvement/resource table does not have', () => {
    const project = markedProject('Mod', 'A');
    const imp = newImprovement('Terrace Farm');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    imp.columns = { ...imp.columns, NotARealColumn: 1 };
    const res = newResource('Star Metal');
    res.row = { ...res.row, new: 'RESOURCE_IRON' };
    res.columns = { ...res.columns, AlsoFake: 2 };
    project.components.push(imp, res);
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.componentId === imp.id && i.message.includes('NotARealColumn'))).toBe(true);
    expect(issues.some((i) => i.componentId === res.id && i.message.includes('AlsoFake'))).toBe(true);
  });

  it('emits Building_TechEnhancedYieldChanges gated by EnhancedYieldTech (extra yields after a tech)', () => {
    const { project, building } = sampleProject();
    building.columns = { ...building.columns, EnhancedYieldTech: 'TECH_INTERNET' };
    building.lists = { ...building.lists, Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_SCIENCE: 4 }) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain("EnhancedYieldTech = 'TECH_INTERNET'");
    expect(sql).toContain('CREATE TABLE Building_TechEnhancedYieldChanges_5CAM_Clone');
    expect(sql).toContain("INSERT INTO Building_TechEnhancedYieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'YIELD_SCIENCE', 4);");
    const explain = generated.explain.find((e) => e.title === 'Building: Grand Aquarium')!;
    expect(explain.details.some((d) => d.includes('is researched'))).toBe(true);
  });

  it('writes tech-enhanced yields as a list, whose technology may be its base’s (format 8): with none, validation refuses them', () => {
    const { project, building } = sampleProject();
    building.lists = { Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_SCIENCE: 4 }) }; // enhancedYieldTech left null
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(sql).toContain('Building_TechEnhancedYieldChanges (BuildingType');
    expect(sql).not.toContain('EnhancedYieldTech =');
    expect(validateProject(project).some((i) => i.severity === 'error' && /never start/.test(i.message))).toBe(true);
  });

  it('marks wonders with MaxGlobalInstances 1', () => {
    const { project } = sampleProject();
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    // The class is copied from the source building's class, then capped at one in the world.
    expect(sql).toContain("Type = 'BUILDINGCLASS_GRAND_AQUARIUM', Description = 'TXT_KEY_BUILDING_GRAND_AQUARIUM', DefaultBuilding = 'BUILDING_GRAND_AQUARIUM', MaxGlobalInstances = 1");
    expect(sql).toContain('HurryCostModifier = -1');
    expect(sql).toContain('ConquestProb = 100');
    expect(sql).toContain("INSERT INTO Building_YieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'YIELD_CULTURE', 3);");
  });

  it('collects every display string into Language_en_US', () => {
    const { project } = sampleProject();
    const generated = generateMod(project);
    const text = generated.files.find((f) => f.path === 'XML/GameText.xml')!.content;
    // The Tag rides on the Row as an attribute — the form ModBuddy writes.
    expect(text).toContain('<Row Tag="TXT_KEY_CIVILIZATION_ATLANTIS_DESC">');
    expect(text).toContain('<Text>Atlantis</Text>');
    expect(text).toContain('<Row Tag="TXT_KEY_CITY_NAME_ATLANTIS_0">');
    expect(text).toContain('<Row Tag="TXT_KEY_UNIT_WAVE_RIDER">');
    expect(text).not.toContain('<Tag>');
  });

  it('emits atlas registrations and icon jobs (placeholder when no art imported)', () => {
    const { project } = sampleProject();
    const generated = generateMod(project);
    const atlasXml = generated.files.find((f) => f.path === 'XML/IconAtlases.xml')!.content;
    expect(atlasXml).toContain('<Atlas>ATLAS_CIVILIZATION_ATLANTIS</Atlas>');
    expect(atlasXml).toContain('<Filename>FC_AB12CD34_CivAtlantis_256.dds</Filename>');
    const civJob = generated.iconJobs.find((j) => j.atlas === 'ATLAS_CIVILIZATION_ATLANTIS')!;
    expect(civJob.source.kind).toBe('placeholder');
    expect(civJob.sizes).toContain(256);
  });

  it('warns about floating techs; a new era is explained, not warned about', () => {
    const { project, tech } = sampleProject();
    tech.lists = { ...tech.lists, Technology_PrereqTechs: pickEdit('PrereqTech', []) };
    const generated = generateMod(project);
    expect(generated.warnings.some((w) => w.message.includes('requires no technology'))).toBe(true);
    // Every new era comes after the Information era, so it is a line of the preview, not a warning.
    expect(generated.warnings.some((w) => /era/i.test(w.message) && w.componentId !== tech.id)).toBe(false);
    expect(generated.explain.some((e) => e.title.startsWith('Era:') && e.details.some((d) => d.includes('comes after the Information era')))).toBe(true);
  });
});
