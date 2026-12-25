/**
 * Cross-reference suite for the schema data: locks the generated catalogs to
 * the CSV database export and the hand-curated lists in civ5data.ts to the
 * generated catalogs, so any future edit that contradicts the all-DLC
 * database fails here instead of silently breaking exported mods.
 */

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_CIVILIZATIONS,
  CIVILIAN_ATTACK_PRIORITIES,
  COMMON_PROMOTIONS,
  ERAS,
  TECHNOLOGIES,
  YIELD_TYPES,
  CITY_LOOKS,
} from '../src/core/schema/civ5data';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import {
  DB_ART_STYLES,
  DB_BUILDING_CLASSES,
  DB_BUILDINGS,
  DB_CIVILIZATIONS,
  DB_FLAVOR_RANGES,
  DB_GREAT_WORKS,
  DB_INVISIBLES,
  DB_MOVE_RATES,
  DB_PROJECTS,
  DB_PROMOTIONS,
  DB_SPECIAL_UNITS,
  DB_TECHNOLOGIES,
  DB_TRAITS_COLUMNS,
  DB_UNIT_AIS,
  DB_UNIT_CLASSES,
  DB_UNIT_COMBATS,
  DB_UNITS,
} from '../src/core/schema/civ5db.generated';
import * as CHOICE_MODULE from '../src/core/schema/tableFields/choices';
import type { ColumnChoices } from '../src/core/schema/tableFields';
import type { ModComponent } from '../src/core/types';
import { parseCsv } from '../src/core/vendor/modules/csv';

const CHOICES = CHOICE_MODULE as unknown as Record<string, ColumnChoices>;
import {
  buildingOptionGroups,
  buildingPrereqOptionGroups,
  describeBuilding,
  describeUnit,
  unitOptionGroups,
  BUILDING_BY_TYPE,
  CIV_BY_TYPE,
  UNIT_BY_TYPE,
} from '../src/core/schema/catalog';
import { newBuilding, newCivilization, newEra, newImprovement, newProject, newResource, newTechnology, newUnit } from '../src/core/factory';
import { packageNeeds, validateProject } from '../src/core/validate';
import { abilityRowsEdit, flagEdit, flavourEdit, freeUnitsEdit, namesEdit, oneEdit, pickEdit } from './support/lists';
import { withAsset } from '../src/core/types';

const root = join(__dirname, '..');

describe('the tables exported from the game', () => {
  it('every one is whole: a quote never closed would swallow the rows after it without a word', () => {
    const dir = join(root, 'docs/reference/civ5db');
    const bad = readdirSync(dir).filter((n) => n.endsWith('.csv')).filter((n) => {
      try {
        return parseCsv(readFileSync(join(dir, n), 'utf8'), ',', { strict: true }).length === 0;
      } catch {
        return true;
      }
    });
    expect(bad).toEqual([]);
  });
  it('are read strictly by everything that makes a file of the app from them', () => {
    const readers = [...readdirSync(join(root, 'tools')).filter((n) => n.endsWith('.mjs')).map((n) => `tools/${n}`), ...readdirSync(join(root, 'tests/support')).map((n) => `tests/support/${n}`)];
    const calls = readers.flatMap((f) => readFileSync(join(root, f), 'utf8').split('\n').filter((l) => /\bparseCsv\(/.test(l)).map((l) => [f, l.trim()]));
    expect(calls.length).toBeGreaterThan(3);
    expect(calls.filter(([, l]) => !l!.includes('{ strict: true }'))).toEqual([]);
  });
});

describe('generated catalog', () => {
  it('is in sync with the CSV database export (run npm run gen:civ5db after changing either)', () => {
    execFileSync(process.execPath, [join(root, 'tools', 'generate-civ5db.mjs'), '--check'], { stdio: ['ignore', 'pipe', 'pipe'] });
  });

  it('is internally consistent', () => {
    const eraTypes = new Set(ERAS.map((e) => e.type));
    for (const u of DB_UNITS) {
      if (u.era !== null) expect(eraTypes, `${u.type} era`).toContain(u.era);
      if (u.replaces) expect(UNIT_BY_TYPE.has(u.replaces), `${u.type} replaces ${u.replaces}`).toBe(true);
      if (u.uniqueToCiv) expect(CIV_BY_TYPE.has(u.uniqueToCiv), `${u.type} owner ${u.uniqueToCiv}`).toBe(true);
    }
    for (const b of DB_BUILDINGS) {
      if (b.era !== null) expect(eraTypes, `${b.type} era`).toContain(b.era);
      if (b.replaces) expect(BUILDING_BY_TYPE.has(b.replaces), `${b.type} replaces ${b.replaces}`).toBe(true);
      if (b.uniqueToCiv) expect(CIV_BY_TYPE.has(b.uniqueToCiv), `${b.type} owner ${b.uniqueToCiv}`).toBe(true);
    }
    // No barbarian/minor-civ-only items leak into the catalogs.
    expect(DB_UNITS.some((u) => u.type.startsWith('UNIT_BARBARIAN'))).toBe(false);
  });

  it('cross-references known facts correctly', () => {
    const impi = UNIT_BY_TYPE.get('UNIT_ZULU_IMPI')!;
    expect(impi).toMatchObject({
      era: 'ERA_MEDIEVAL',
      uniqueToCiv: 'CIVILIZATION_ZULU',
      replaces: 'UNIT_PIKEMAN',
      requiresPackage: 'Brave New World expansion',
    });
    expect(describeUnit(impi)).toBe('Impi — Zulus’ unique Pikeman (Brave New World)');

    const keshik = UNIT_BY_TYPE.get('UNIT_MONGOLIAN_KESHIK')!;
    expect(keshik.requiresPackage).toBe('Mongolia DLC');

    // Shared (non-civ-specific) expansion/DLC content carries its package
    // too, resolved through icon-atlas provenance. Gods & Kings' shared content
    // is shipped by Brave New World too.
    expect(UNIT_BY_TYPE.get('UNIT_GATLINGGUN')!.requiresPackage).toBe('Gods & Kings or Brave New World expansion');
    expect(UNIT_BY_TYPE.get('UNIT_DUTCH_SEA_BEGGAR')!.requiresPackage).toBe('Gods & Kings expansion');
    expect(UNIT_BY_TYPE.get('UNIT_XCOM_SQUAD')!.requiresPackage).toBe('Brave New World expansion');
    // Brave New World ships the Statue of Zeus too (its Buildings_Inherited_Expansion2.xml); the Mausoleum is the pack's alone.
    expect(BUILDING_BY_TYPE.get('BUILDING_STATUE_ZEUS')!.requiresPackage).toBe('Brave New World expansion or Wonders of the Ancient World DLC');
    const mausoleum = BUILDING_BY_TYPE.get('BUILDING_MAUSOLEUM_HALICARNASSUS')!;
    expect(mausoleum.requiresPackage).toBe('Wonders of the Ancient World DLC');
    expect(describeBuilding(mausoleum)).toBe('Mausoleum of Halicarnassus (Wonders of the Ancient World DLC)');
    // …while free-patch content that merely *looks* DLC-ish stays base-game.
    expect(BUILDING_BY_TYPE.get('BUILDING_AQUEDUCT')!.requiresPackage).toBeNull();
    expect(UNIT_BY_TYPE.get('UNIT_AMERICAN_B17')!.requiresPackage).toBeNull();

    expect(BUILDING_BY_TYPE.get('BUILDING_PYRAMID')!.kind).toBe('worldWonder');
    expect(BUILDING_BY_TYPE.get('BUILDING_NATIONAL_COLLEGE')!.kind).toBe('nationalWonder');
    const longhouse = BUILDING_BY_TYPE.get('BUILDING_LONGHOUSE')!;
    expect(longhouse.replaces).toBe('BUILDING_WORKSHOP');
    expect(describeBuilding(longhouse)).toBe('Longhouse — Iroquois’ unique Workshop');
    // The Research Lab keeps its database type / display name distinction.
    expect(BUILDING_BY_TYPE.get('BUILDING_LABORATORY')!.label).toBe('Research Lab');
  });

  it('builds non-empty grouped dropdown options', () => {
    const unitGroups = unitOptionGroups();
    expect(unitGroups.map((g) => g.label)).toContain('Available from the start');
    expect(unitGroups.map((g) => g.label)).toContain('Great People and spaceship parts');
    expect(unitGroups.flatMap((g) => g.options)).toHaveLength(DB_UNITS.length);

    const buildingGroups = buildingOptionGroups();
    expect(buildingGroups.map((g) => g.label)).toContain('World wonders');
    expect(buildingGroups.flatMap((g) => g.options)).toHaveLength(DB_BUILDINGS.length);
  });

  it('building-prerequisite options exclude Wonders (only regular buildings make valid prereqs)', () => {
    const prereq = buildingPrereqOptionGroups();
    const values = new Set(prereq.flatMap((g) => g.options.map((o) => o.value)));
    expect(prereq.map((g) => g.label)).not.toContain('World wonders');
    expect(values.has('BUILDING_MARKET')).toBe(true);
    // No wonder (national or world) is offered as a prerequisite.
    for (const b of DB_BUILDINGS) {
      if (b.kind !== 'building') expect(values.has(b.type), b.type).toBe(false);
    }
  });
});

describe('curated lists agree with the database catalogs', () => {
  it('BASE_CIVILIZATIONS matches the playable civ/leader pairs exactly', () => {
    expect(BASE_CIVILIZATIONS).toHaveLength(DB_CIVILIZATIONS.length);
    for (const c of BASE_CIVILIZATIONS) {
      const db = CIV_BY_TYPE.get(c.civ);
      expect(db, c.civ).toBeDefined();
      expect(db!.leader, c.civ).toBe(c.leader);
    }
  });

  it('TECHNOLOGIES matches the Technologies table (types, eras, grid columns)', () => {
    expect(TECHNOLOGIES).toHaveLength(DB_TECHNOLOGIES.length);
    const dbByType = new Map(DB_TECHNOLOGIES.map((t) => [t.type, t]));
    for (const t of TECHNOLOGIES) {
      const db = dbByType.get(t.type);
      expect(db, t.type).toBeDefined();
      expect(db!.era, `${t.type} era`).toBe(t.era);
      expect(db!.gridX, `${t.type} gridX`).toBe(t.gridX);
    }
  });

  it('COMMON_PROMOTIONS is a subset of the promotions table', () => {
    const all = new Set(DB_PROMOTIONS.map((p) => p.type));
    for (const p of COMMON_PROMOTIONS) expect(all, p.type).toContain(p.type);
  });

  it('the unique ability offers only real Traits columns (TABLE_FIELDS.Traits)', () => {
    const all = new Set(DB_TRAITS_COLUMNS);
    for (const c of columnGroupColumns(TABLE_FIELDS.Traits!.groups)) expect(all, c).toContain(c);
    // Two columns the game's table does not have must stay out.
    expect(all).not.toContain('AttackBonusTurns');
    expect(all).not.toContain('EmbarkedNotCivilian');
  });

  it('YIELD_TYPES covers the six BNW yields', () => {
    expect(YIELD_TYPES.map((y) => y.type)).toEqual([
      'YIELD_FOOD',
      'YIELD_PRODUCTION',
      'YIELD_GOLD',
      'YIELD_SCIENCE',
      'YIELD_CULTURE',
      'YIELD_FAITH',
    ]);
  });

  it('factory defaults reference catalog entries', () => {
    expect(UNIT_BY_TYPE.has(newUnit().row.new)).toBe(true);
    expect(BUILDING_BY_TYPE.has(newBuilding().row.new)).toBe(true);
    // A new civilization leaves "Looks like" to choose (validation warns); every offered choice is a game civilization.
    expect(newCivilization().ext.borrowArtFromCiv).toBe('');
    for (const c of BASE_CIVILIZATIONS) expect(CIV_BY_TYPE.has(c.civ), c.civ).toBe(true);
  });
});

describe('validation cross-checks against the catalogs', () => {
  function projectWith(...components: Parameters<typeof Array.prototype.concat>) {
    const project = newProject('Test', 'Tester');
    project.components = components as never;
    return project;
  }

  it('rejects clone sources, promotions and techs missing from the database', () => {
    const unit = newUnit('Ghost');
    unit.row = { ...unit.row, new: 'UNIT_DOES_NOT_EXIST' };
    unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_NOT_REAL']) };
    unit.columns = { ...unit.columns, PrereqTech: 'TECH_NOT_REAL' };
    const messages = validateProject(projectWith(unit))
      .filter((i) => i.severity === 'error')
      .map((i) => i.message);
    expect(messages.some((m) => m.includes('UNIT_DOES_NOT_EXIST'))).toBe(true);
    expect(messages.some((m) => m.includes('PROMOTION_NOT_REAL'))).toBe(true);
    expect(messages.some((m) => m.includes('TECH_NOT_REAL'))).toBe(true);
  });

  it('rejects building free units that are not in the database or have a bad count', () => {
    const building = newBuilding('Manufactory');
    building.lists = { Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_DOES_NOT_EXIST', count: 1 }, { unitType: 'UNIT_WORKER', count: 0 }]) };
    const errors = validateProject(projectWith(building)).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => m.includes('UNIT_DOES_NOT_EXIST'))).toBe(true);
    // A list since format 8: its count's own words.
    expect(errors.some((m) => m.includes('“How many” must be at least 1'))).toBe(true);
  });

  it('accepts a building that grants a real free unit', () => {
    const building = newBuilding('Granary of Plenty');
    building.lists = { ...building.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_WORKER', count: 2 }]) };
    expect(validateProject(projectWith(building)).filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('a free unit of an expansion makes the mod require it; chosen not to, it warns', () => {
    const building = newBuilding('Holy Foundry');
    building.lists = { Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_DUTCH_SEA_BEGGAR', count: 1 }]) }; // Gods & Kings only (the Netherlands)
    const project = projectWith(building);
    project.properties.packages = { ...project.properties.packages, godsAndKings: 'dontRequire' };
    const warnings = validateProject(project).filter((i) => i.severity === 'warning');
    expect(warnings.some((w) => w.message.includes('Sea Beggar') && w.message.includes('Gods and Kings, which you chose not to require'))).toBe(true);
    expect(validateProject(project).some((i) => i.severity === 'error')).toBe(false);
    // Automatic: required, no warning, and the unit is the reason.
    delete project.properties.packages.godsAndKings;
    expect(validateProject(project).some((w) => w.severity === 'warning' && w.message.includes('Gods and Kings'))).toBe(false);
    expect(packageNeeds(project).find((n) => n.package.id === 'godsAndKings')?.reasons.map((r) => r.words)).toEqual(['Holy Foundry: Free units when finished: Sea Beggar']);
  });

  it('rejects advanced extra-columns that are not real columns of the target table', () => {
    const unit = newUnit('Ranger');
    unit.columns = { ...unit.columns, Combat: 12, NotAUnitColumn: 5 };
    const building = newBuilding('Forum');
    building.columns = { ...building.columns, Defense: 10, MadeUpColumn: 1 };
    const tech = newTechnology('Aerodynamics');
    tech.columns = { ...tech.columns, GridX: 4, BogusTechColumn: 1 };
    const era = newEra('Steam Age');
    era.columns = { ...era.columns, ResearchPercent: 50, NoSuchEraColumn: 1 };
    const errors = validateProject(projectWith(unit, building, tech, era))
      .filter((i) => i.severity === 'error')
      .map((i) => i.message);
    expect(errors.some((m) => m.includes('NotAUnitColumn') && m.includes('Units'))).toBe(true);
    expect(errors.some((m) => m.includes('MadeUpColumn') && m.includes('Buildings'))).toBe(true);
    expect(errors.some((m) => m.includes('BogusTechColumn') && m.includes('Technologies'))).toBe(true);
    expect(errors.some((m) => m.includes('NoSuchEraColumn') && m.includes('Eras'))).toBe(true);
    // The real columns alongside them are not flagged.
    expect(errors.some((m) => m.includes('Combat is not') || m.includes('Defense is not') || m.includes('GridX is not'))).toBe(false);
  });

  it('accepts advanced extra-columns that are real columns', () => {
    const unit = newUnit('Marksman');
    unit.columns = { ...unit.columns, Combat: 14, RangedCombat: 18, WorkRate: 0 };
    const building = newBuilding('Citadel');
    building.columns = { ...building.columns, Defense: 20, ExtraCityHitPoints: 25 };
    expect(validateProject(projectWith(unit, building)).filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('accepts a tech reference satisfied by a project-defined technology', () => {
    const tech = newTechnology('Aetherics');
    const unit = newUnit('Aether Knight');
    unit.columns = { ...unit.columns, PrereqTech: 'TECH_AETHERICS' };
    const issues = validateProject(projectWith(tech, unit));
    expect(issues.filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('warns when cloning expansion/DLC content the mod does not require', () => {
    const unit = newUnit('Steppe Rider');
    unit.row = { ...unit.row, new: 'UNIT_MONGOLIAN_KESHIK' }; // Mongolia DLC
    const building = newBuilding('War Lodge');
    building.row = { ...building.row, new: 'BUILDING_IKANDA' }; // Zulu, BNW
    const project = projectWith(unit, building);
    project.properties.packages = { braveNewWorld: 'dontRequire', mongolia: 'dontRequire' };
    const warnings = validateProject(project).filter((i) => i.severity === 'warning');
    expect(warnings.some((w) => w.message.includes('Mongolia (Genghis Khan), which you chose not to require'))).toBe(true);
    expect(warnings.some((w) => w.message.includes('Brave New World, which you chose not to require'))).toBe(true);

    // Requiring the expansion silences the warning for the building.
    project.properties.packages.braveNewWorld = 'require';
    const after = validateProject(project).filter((i) => i.severity === 'warning' && !i.todo);
    expect(after.some((w) => w.message.includes('Brave New World'))).toBe(false);
    expect(after.some((w) => w.message.includes('Mongolia'))).toBe(true);
  });

  it('warns when cloning shared DLC content (no owning civ)', () => {
    const wonder = newBuilding('Tomb of Hera');
    wonder.row = { ...wonder.row, new: 'BUILDING_MAUSOLEUM_HALICARNASSUS' }; // Wonders of the Ancient World DLC only
    const project = projectWith(wonder);
    // Automatic: the mod requires the pack, with the wonder as the reason.
    expect(packageNeeds(project).map((n) => n.package.id)).toContain('wonders');
    project.properties.packages = { ...project.properties.packages, wonders: 'dontRequire' };
    const warnings = validateProject(project).filter((i) => i.severity === 'warning');
    expect(warnings.some((w) => w.message.includes('Wonders of the Ancient World, which you chose not to require'))).toBe(true);
  });

  it('accepts a valid custom improvement and rejects bad clone source / terrain / builder', () => {
    const ok = newImprovement('Kelp Farm');
    ok.row = { ...ok.row, new: 'IMPROVEMENT_FISHING_BOATS' };
    ok.lists = { ...ok.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    ok.ext.builderUnits = ['UNIT_WORKBOAT'];
    expect(validateProject(projectWith(ok)).filter((i) => i.severity === 'error')).toHaveLength(0);

    const bad = newImprovement('Bad Improvement');
    bad.row = { ...bad.row, new: 'IMPROVEMENT_NOPE' };
    bad.lists = { ...bad.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_NOPE']) };
    bad.ext.builderUnits = ['UNIT_NOPE'];
    const errors = validateProject(projectWith(bad)).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => m.includes('IMPROVEMENT_NOPE'))).toBe(true);
    expect(errors.some((m) => m.includes('TERRAIN_NOPE'))).toBe(true);
    expect(errors.some((m) => m.includes('UNIT_NOPE'))).toBe(true);
  });

  it('warns when an improvement has no builder or no valid terrain', () => {
    const imp = newImprovement('Empty Improvement');
    imp.ext.builderUnits = [];
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    const issues = validateProject(projectWith(imp));
    expect(issues.some((i) => i.severity === 'error' && i.message.includes('no unit can build it'))).toBe(true);
    expect(issues.some((i) => i.severity === 'warning' && i.message.includes('nowhere to build it'))).toBe(true);
  });

  it('accepts a valid custom resource and rejects a bad clone source / class', () => {
    const ok = newResource('Hazel Nuts');
    ok.row = { ...ok.row, new: 'RESOURCE_BANANA' };
    ok.columns = { ...ok.columns, ResourceClassType: 'RESOURCECLASS_LUXURY' };
    expect(validateProject(projectWith(ok)).filter((i) => i.severity === 'error')).toHaveLength(0);

    const bad = newResource('Bad Resource');
    bad.row = { ...bad.row, new: 'RESOURCE_NOPE' };
    bad.columns = { ...bad.columns, ResourceClassType: 'RESOURCECLASS_NOPE' };
    const errors = validateProject(projectWith(bad)).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => m.includes('RESOURCE_NOPE'))).toBe(true);
    expect(errors.some((m) => m.includes('RESOURCECLASS_NOPE'))).toBe(true);
  });

  it('rejects trait modifiers that are not Traits columns', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.ext.ability.columns = { AttackBonusTurns: 3 }; // never existed in any Traits table
    const errors = validateProject(projectWith(civ)).filter((i) => i.severity === 'error');
    expect(errors.some((e) => e.message.includes('AttackBonusTurns'))).toBe(true);
  });

  it('rejects unknown trait improvement/feature yields and free promotions', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.lists = { ...civ.lists, Trait_ImprovementYieldChanges: abilityRowsEdit('ImprovementType', 'improvementType', [{ improvementType: 'IMPROVEMENT_NOPE', yieldType: 'YIELD_SCIENCE', amount: 2 }]) };
    civ.lists = { ...civ.lists, Trait_UnimprovedFeatureYieldChanges: abilityRowsEdit('FeatureType', 'featureType', [{ featureType: 'FEATURE_NOPE', yieldType: 'YIELD_FAITH', amount: 1 }]) };
    civ.lists = { ...civ.lists, Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_NOT_REAL' }] } };
    const errors = validateProject(projectWith(civ)).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => m.includes('IMPROVEMENT_NOPE'))).toBe(true);
    expect(errors.some((m) => m.includes('FEATURE_NOPE'))).toBe(true);
    expect(errors.some((m) => m.includes('PROMOTION_NOT_REAL'))).toBe(true);
  });

  it('accepts real trait improvement/feature yields and free promotions', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Nereus', 'Triton', 'Glaucus', 'Proteus', 'Phorcys', 'Ceto', 'Doris', 'Thetis', 'Galene', 'Thoosa']) };
    civ.assets = withAsset(civ.assets, 'icon', null);
    civ.lists = { ...civ.lists, Trait_ImprovementYieldChanges: abilityRowsEdit('ImprovementType', 'improvementType', [{ improvementType: 'IMPROVEMENT_ACADEMY', yieldType: 'YIELD_SCIENCE', amount: 2 }]) };
    civ.lists = { ...civ.lists, Trait_UnimprovedFeatureYieldChanges: abilityRowsEdit('FeatureType', 'featureType', [{ featureType: 'FEATURE_FOREST', yieldType: 'YIELD_FAITH', amount: 1 }]) };
    civ.lists = { ...civ.lists, Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_DRILL_1' }] } };
    expect(validateProject(projectWith(civ)).filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('rejects unknown trait specialist yields and terrain strategic-resource modifiers', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.lists = { ...civ.lists, Trait_SpecialistYieldChanges: abilityRowsEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_NOPE', yieldType: 'YIELD_SCIENCE', amount: 2 }]) };
    civ.lists = { ...civ.lists, Trait_Terrains: abilityRowsEdit('TerrainType', 'terrainType', [{ terrainType: 'TERRAIN_NOPE', quantityModifier: 1 }], 'quantityModifier', 'StrategicResourceQuantityModifier') };
    const errors = validateProject(projectWith(civ)).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => m.includes('SPECIALIST_NOPE'))).toBe(true);
    expect(errors.some((m) => m.includes('TERRAIN_NOPE'))).toBe(true);
  });

  it('accepts real trait specialist yields and terrain strategic-resource modifiers', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Nereus', 'Triton', 'Glaucus', 'Proteus', 'Phorcys', 'Ceto', 'Doris', 'Thetis', 'Galene', 'Thoosa']) };
    civ.assets = withAsset(civ.assets, 'icon', null);
    civ.lists = { ...civ.lists, Trait_SpecialistYieldChanges: abilityRowsEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_SCIENTIST', yieldType: 'YIELD_SCIENCE', amount: 2 }]) };
    civ.lists = { ...civ.lists, Trait_Terrains: abilityRowsEdit('TerrainType', 'terrainType', [{ terrainType: 'TERRAIN_TUNDRA', quantityModifier: 1 }], 'quantityModifier', 'StrategicResourceQuantityModifier') };
    expect(validateProject(projectWith(civ)).filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('rejects unknown AI flavors, region types and religion preference, and a bad flavor value', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_NOT_REAL: 5, FLAVOR_SCIENCE: 99 }) };
    civ.lists = { ...civ.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_NOPE']) };
    civ.lists = { ...civ.lists, Civilization_Religions: oneEdit('ReligionType', 'RELIGION_NOT_REAL') };
    const errors = validateProject(projectWith(civ)).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => m.includes('FLAVOR_NOT_REAL'))).toBe(true);
    // A list's row names its goal in words (format 8), as a change's does.
    expect(errors.some((m) => /What it focuses on \(Science\)/.test(m) && m.includes('0 to 20'))).toBe(true);
    expect(errors.some((m) => m.includes('REGION_NOPE'))).toBe(true);
    expect(errors.some((m) => m.includes('RELIGION_NOT_REAL'))).toBe(true);
  });

  it('accepts real AI flavors, region bias and religion, and says a coastal start leaves its kinds of land unused, once', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Nereus', 'Triton', 'Glaucus', 'Proteus', 'Phorcys', 'Ceto', 'Doris', 'Thetis', 'Galene', 'Thoosa']) };
    civ.assets = withAsset(civ.assets, 'icon', null);
    civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_NAVAL: 9, FLAVOR_SCIENCE: 7 }) };
    civ.lists = { ...civ.lists, Civilization_Start_Along_Ocean: flagEdit('StartAlongOcean', true) };
    civ.lists = { ...civ.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_HILLS']) };
    civ.lists = { ...civ.lists, Civilization_Start_Region_Avoid: pickEdit('RegionType', ['REGION_HILLS']) };
    civ.lists = { ...civ.lists, Civilization_Religions: oneEdit('ReligionType', 'RELIGION_BUDDHISM') };
    const issues = validateProject(projectWith(civ));
    expect(issues.filter((i) => i.severity === 'error')).toHaveLength(0);
    expect(issues.filter((i) => i.severity === 'warning' && /kinds of land are ignored|prefers and avoids/.test(i.message))).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ */
/* Option lists for the code boxes                                     */

describe('option lists for the Type columns', () => {
  /** A CSV of the export as records. */
  const csvRows = (table: string): Record<string, string>[] => {
    const [header = [], ...rows] = parseCsv(readFileSync(join(root, 'docs/reference/civ5db', `${table}.csv`), 'utf8'));
    return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
  };
  const projectWith = (c: ModComponent) => {
    const p = newProject('F5', 'T');
    p.components.push(c);
    return p;
  };
  const RAW = /^[A-Z0-9]+_[A-Z0-9_]+$/;
  const AMERICAN = /\b(armor|defense|color|behavior|mechanized)\b/i;
  const lists: [string, { type: string; label: string }[], number][] = [
    ['UnitCombatInfos', DB_UNIT_COMBATS, csvRows('UnitCombatInfos').length],
    ['UnitAIInfos', DB_UNIT_AIS, csvRows('UnitAIInfos').length],
    ['UnitClasses', DB_UNIT_CLASSES, csvRows('UnitClasses').length],
    ['SpecialUnits', DB_SPECIAL_UNITS, csvRows('SpecialUnits').length],
    ['Projects', DB_PROJECTS, csvRows('Projects').length],
    ['GreatWorks', DB_GREAT_WORKS, csvRows('GreatWorks').length],
    ['InvisibleInfos', DB_INVISIBLES, csvRows('InvisibleInfos').length],
    // MovementRates has 12 animation rows per type; the developer TEST_ types are left out.
    ['MovementRates', DB_MOVE_RATES, new Set(csvRows('MovementRates').map((r) => r.Type).filter((t) => !t!.startsWith('TEST_'))).size],
    ['BuildingClasses', DB_BUILDING_CLASSES, csvRows('BuildingClasses').length],
    ['ArtStyleTypes', DB_ART_STYLES, csvRows('ArtStyleTypes').length],
  ];
  // Units, buildings, projects and Great Works keep the names the game gives them
  // ("Modern Armor" is the unit's name); the spelling rule is for the app's own words.
  const NAMES = new Set(['UnitClasses', 'BuildingClasses', 'Projects', 'GreatWorks']);
  for (const [table, list, count] of lists) {
    it(`${table}: one entry per row, each with a plain-words label`, () => {
      expect(count).toBeGreaterThan(0);
      expect(list).toHaveLength(count);
      expect(new Set(list.map((o) => o.type)).size).toBe(count);
      const bad = list.filter((o) => !o.label.trim() || RAW.test(o.label) || o.label.includes('_') || (!NAMES.has(table) && AMERICAN.test(o.label))).map((o) => `${o.type}: "${o.label}"`);
      expect(bad).toEqual([]);
    });
  }

  it('labels the lists the way a player knows them', () => {
    const label = (list: { type: string; label: string }[], type: string) => list.find((o) => o.type === type)?.label;
    expect(label(DB_UNIT_COMBATS, 'UNITCOMBAT_ARMOR')).toBe('Armour');
    expect(label(DB_UNIT_COMBATS, 'UNITCOMBAT_NAVALMELEE')).toBe('Naval melee');
    expect(label(DB_UNIT_CLASSES, 'UNITCLASS_WWI_TANK')).toBe('Landship');
    expect(label(DB_UNIT_CLASSES, 'UNITCLASS_GALLEY')).toBe('Galley'); // DefaultUnit NONE in the export
    expect(label(DB_BUILDING_CLASSES, 'BUILDINGCLASS_MARKET')).toBe('Market');
    expect(label(DB_SPECIAL_UNITS, 'SPECIALUNIT_PEOPLE')).toBe('Great People');
  });

  it('the fixed civilian-capture priorities are the values the base units use', () => {
    const used = new Set(csvRows('Units').map((r) => r.CivilianAttackPriority).filter(Boolean));
    expect(new Set(CIVILIAN_ATTACK_PRIORITIES.map((p) => p.type))).toEqual(used);
  });

  it('every choices list for a picker is non-empty, and the class lists offer this mod’s items too', () => {
    for (const [name, c] of Object.entries(CHOICES)) {
      const n = (c.options?.length ?? 0) + (c.groups ?? []).reduce((s, g) => s + g.options.length, 0);
      expect(n > 0 || c.techs, name).toBeTruthy();
    }
    expect(CHOICES.UNIT_CLASSES!.projectUnits).toBe(true);
    expect(CHOICES.BUILDING_CLASSES!.projectBuildings).toBe(true);
  });

  it('the flavour ranges are the measured ones', () => {
    for (const [table, r] of Object.entries(DB_FLAVOR_RANGES)) {
      const values = csvRows(table).map((row) => Number(row.Flavor));
      expect(r.min, table).toBe(Math.min(...values));
      expect(r.max, table).toBe(Math.max(...values));
      expect(r.rows, table).toBe(values.length);
    }
    expect(DB_FLAVOR_RANGES.Unit_Flavors).toMatchObject({ min: 1, max: 150, median: 8 });
    expect(DB_FLAVOR_RANGES.Building_Flavors).toMatchObject({ min: 1, max: 250, median: 20 });
    expect(DB_FLAVOR_RANGES.Leader_Flavors).toMatchObject({ min: 0, max: 12 });
  });

  it('accepts a unit flavour the game itself uses (150) and refuses one above any base row', () => {
    const unit = newUnit('Settler II');
    unit.lists = { ...unit.lists, Unit_Flavors: flavourEdit({ FLAVOR_EXPANSION: 150 }) };
    // A list since format 8: its rows are named in words ("Expansion").
    const ok = validateProject(projectWith(unit)).filter((i) => i.severity === 'error' && /how much computer players want it/.test(i.message));
    expect(ok).toEqual([]);
    unit.lists = { ...unit.lists, Unit_Flavors: flavourEdit({ FLAVOR_EXPANSION: 151 }) };
    const bad = validateProject(projectWith(unit)).filter((i) => i.severity === 'error' && /how much computer players want it/.test(i.message));
    expect(bad.map((i) => i.message)).toEqual([expect.stringContaining('0 to 150')]);
  });
});

// DB_ART_STYLES is data the app does not read: it is kept so the hand-written city looks are checked against the game.
describe('the city looks are the game’s art styles', () => {
  it('every look names an ArtStyleTypes row', () => {
    const styles = new Set(DB_ART_STYLES.map((s) => s.type));
    expect(CITY_LOOKS.filter((l) => !styles.has(l.type)).map((l) => l.id)).toEqual([]);
  });
});
