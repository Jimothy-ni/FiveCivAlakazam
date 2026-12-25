/**
 * Base-Game Tweak suite: the tweak metadata must stay glued to the database
 * catalogs, generation must emit plain UPDATEs (table edits only — no Lua,
 * no clones), and validation must reject anything the real tables lack.
 */

import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { COMMON_DEFINES, TWEAK_QUICK_FIELDS } from '../src/core/schema/civ5data';
import { DB_DEFINES, DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import { columnOptionGroups } from '../src/core/schema/catalog';
import { humanizeColumn } from '../src/core/format';
import { DEFINE_BY_NAME, TWEAK_TARGETS, tweakExtraGroups, tweakRowLabel, tweakTargetInfo } from '../src/core/schema/tweaks';
import { withChangeName } from './support/changeTexts';
import { groupSpecs } from '../src/core/schema/tableFields/types';
import { fieldLabel } from '../src/core/schema/fieldLabels';
import { columnWords } from '../src/core/schema/tableFields';
import type { TweakComponent } from '../src/core/types';

describe('column option presentation', () => {
  it('humanizes PascalCase column names into sentence case, preserving acronyms', () => {
    expect(humanizeColumn('GoldMaintenance')).toBe('Gold maintenance');
    expect(humanizeColumn('RequiresEnhancedReligion')).toBe('Requires enhanced religion');
    expect(humanizeColumn('AIObjective')).toBe('AI objective');
    expect(humanizeColumn('GridX')).toBe('Grid X');
    expect(humanizeColumn('TradeRouteFoodBonusTimes100')).toBe('Trade route food bonus times 100');
    expect(humanizeColumn('Cost')).toBe('Cost');
  });

  it('offers every editable column of a table, localised, minus the excluded ones', () => {
    const exclude = new Set(['Cost', 'GoldMaintenance']);
    const groups = columnOptionGroups('Buildings', exclude);
    const values = groups.flatMap((g) => g.options.map((o) => o.value));
    const expected = (DB_TABLE_COLUMNS.Buildings ?? []).filter((c) => c !== 'ID' && c !== 'Type' && !exclude.has(c));
    expect(new Set(values)).toEqual(new Set(expected));
    // No raw PascalCase leaks through as a label, and a big table is split into groups.
    expect(groups.length).toBeGreaterThan(1);
    for (const g of groups) for (const o of g.options) expect(o.label).toBe(humanizeColumn(o.value));
  });

  it('returns no groups for a table with no column catalog', () => {
    expect(columnOptionGroups('Civilizations')).toEqual([]);
  });
});

function projectWith(...tweaks: TweakComponent[]) {
  const project = newProject('Tweaks', 'Tester');
  project.components.push(...tweaks);
  return project;
}

describe('tweak target metadata', () => {
  it('covers every target with rows and editable columns from the database', () => {
    for (const info of TWEAK_TARGETS) {
      expect(info.types.size, info.target).toBeGreaterThan(0);
      if (info.target === 'defines') continue;
      // An area offers columns, lists, or both (a victory plan has no column but its Type: only its lists).
      expect(info.columns.length + info.childTables.length, info.target).toBeGreaterThan(0);
      expect(info.columns, info.target).not.toContain('ID');
      expect(info.columns, info.target).not.toContain('Type');
      // Specialists, Terrains and Features have no generated column list (no editor makes them);
      // their columns are checked against the CSV headers by tests/wiring-columns.test.ts.
      if (!DB_TABLE_COLUMNS[info.table]) continue;
      const tableColumns = new Set(DB_TABLE_COLUMNS[info.table]);
      for (const c of info.columns) expect(tableColumns, `${info.target} ${c}`).toContain(c);
      if (info.textColumn) expect(tableColumns, `${info.target} ${info.textColumn}`).toContain(info.textColumn);
      // Every pickable row is a valid type, and vice versa.
      for (const g of info.groups) for (const o of g.options) expect(info.types).toContain(o.value);
    }
  });

  it('knows known rows of each area', () => {
    expect(tweakTargetInfo('policy').types).toContain('POLICY_LIBERTY');
    expect(tweakTargetInfo('belief').types).toContain('BELIEF_GODDESS_HUNT');
    expect(tweakTargetInfo('resource').types).toContain('RESOURCE_IRON');
    expect(tweakTargetInfo('improvement').types).toContain('IMPROVEMENT_FARM');
    expect(tweakTargetInfo('promotion').types).toContain('PROMOTION_DRILL_1');
    expect(tweakTargetInfo('trait').types).toContain('TRAIT_ART_OF_WAR');
    expect(tweakTargetInfo('leader').types).toContain('LEADER_ALEXANDER');
    expect(tweakTargetInfo('gameSpeed').types).toContain('GAMESPEED_MARATHON');
    expect(tweakTargetInfo('handicap').types).toContain('HANDICAP_DEITY');
    expect(tweakTargetInfo('era').types).toContain('ERA_POSTMODERN');
    expect(DEFINE_BY_NAME.get('GOLDEN_AGE_LENGTH')?.value).toBe('10');
    expect(tweakRowLabel('trait', 'TRAIT_ART_OF_WAR')).toBe('Art of War — China');
  });

  it('reports DLC/expansion provenance for units, buildings and beliefs', () => {
    expect(tweakTargetInfo('unit').requiresPackage('UNIT_MONGOLIAN_KESHIK')).toBe('Mongolia DLC');
    expect(tweakTargetInfo('unit').requiresPackage('UNIT_WARRIOR')).toBeNull();
    expect(tweakTargetInfo('building').requiresPackage('BUILDING_STATUE_ZEUS')).toBe('Brave New World expansion or Wonders of the Ancient World DLC');
    expect(tweakTargetInfo('building').requiresPackage('BUILDING_MAUSOLEUM_HALICARNASSUS')).toBe('Wonders of the Ancient World DLC');
    expect(tweakTargetInfo('promotion').requiresPackage('PROMOTION_HAKA_WAR_DANCE')).toBe('Polynesia DLC');
    expect(tweakTargetInfo('leader').requiresPackage('LEADER_SELASSIE')).toBe('Gods & Kings or Brave New World expansion');
    expect(tweakTargetInfo('belief').requiresPackage('BELIEF_GODDESS_HUNT')).toBe('Gods & Kings or Brave New World expansion');
  });

  it('reports DLC/expansion provenance for unique abilities, leaders, improvements and Reformation beliefs', () => {
    expect(tweakTargetInfo('belief').requiresPackage('BELIEF_JESUIT_EDUCATION')).toBe('Brave New World expansion');
    expect(tweakTargetInfo('trait').requiresPackage('TRAIT_GATEWAY_AFRICA')).toBe('Brave New World expansion');
    expect(tweakTargetInfo('trait').requiresPackage('TRAIT_ART_OF_WAR')).toBeNull();
    expect(tweakTargetInfo('leader').requiresPackage('LEADER_GENGHIS_KHAN')).toBe('Mongolia DLC');
    expect(tweakTargetInfo('leader').requiresPackage('LEADER_WASHINGTON')).toBeNull();
    expect(tweakTargetInfo('improvement').requiresPackage('IMPROVEMENT_MOAI')).toBe('Polynesia DLC');
    expect(tweakTargetInfo('improvement').requiresPackage('IMPROVEMENT_HOLY_SITE')).toBe('Gods & Kings or Brave New World expansion');
    expect(tweakTargetInfo('improvement').requiresPackage('IMPROVEMENT_POLDER')).toBe('Gods & Kings expansion');
    expect(tweakTargetInfo('improvement').requiresPackage('IMPROVEMENT_FARM')).toBeNull();
  });

  it('curated quick fields and common defines exist in the database', () => {
    for (const [target, fields] of Object.entries(TWEAK_QUICK_FIELDS)) {
      const info = TWEAK_TARGETS.find((t) => t.target === target);
      expect(info, target).toBeDefined();
      for (const column of fields!) expect(info!.columns, `${target} ${column}`).toContain(column);
    }
    const names = new Set(DB_DEFINES.map((d) => d.name));
    for (const d of COMMON_DEFINES) expect(names, d.name).toContain(d.name);
  });
});

describe('tweak generation', () => {
  it('edits a unit in place: column updates, rename text, free promotions', () => {
    const tweak = newTweak('Mighty Warriors');
    tweak.area = 'unit';
    tweak.row = { existing: 'UNIT_WARRIOR' };
    tweak.columns = { Combat: 10, Moves: 3 };
    tweak.texts = withChangeName(tweak, 'Brave');
    tweak.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }] } };
    const generated = generateMod(projectWith(tweak));

    const sql = generated.files.find((f) => f.path === 'SQL/Tweak_Mighty_Warriors.sql')!.content;
    expect(sql).toContain("UPDATE Units SET Combat = 10, Moves = 3, Description = 'TXT_KEY_UNIT_WARRIOR_MIGHTY_WARRIORS_5CAM_NAME' WHERE Type = 'UNIT_WARRIOR';");
    expect(sql).toContain("INSERT INTO Unit_FreePromotions (UnitType, PromotionType) VALUES ('UNIT_WARRIOR', 'PROMOTION_DRILL_1');");
    // In-place edits only: nothing is cloned, no new rows beyond child tables.
    expect(sql).not.toContain('CREATE TABLE');
    const text = generated.files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(text).toContain('<Row Tag="TXT_KEY_UNIT_WARRIOR_MIGHTY_WARRIORS_5CAM_NAME">');
    expect(text).toContain('<Text>Brave</Text>');
    // The rename's text rows (XML) must land before the SQL referencing them.
    const paths = generated.files.map((f) => f.path);
    expect(paths.indexOf('XML/GameText.xml')).toBeLessThan(paths.indexOf('SQL/Tweak_Mighty_Warriors.sql'));
  });

  it('replaces building yields with delete-then-insert', () => {
    const tweak = newTweak('Grander Libraries');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_LIBRARY' };
    tweak.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 4 }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Grander_Libraries.sql')!.content;
    expect(sql).toContain("DELETE FROM Building_YieldChanges WHERE BuildingType = 'BUILDING_LIBRARY' AND YieldType = 'YIELD_SCIENCE';");
    expect(sql).toContain("INSERT INTO Building_YieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_LIBRARY', 'YIELD_SCIENCE', 4);");
  });

  it('grants free units from an existing building with delete-then-insert', () => {
    const tweak = newTweak('Generous Shrines');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_SHRINE' };
    tweak.lists = { Building_FreeUnits: { added: [{ UnitType: 'UNIT_MISSIONARY', NumUnits: 1 }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Generous_Shrines.sql')!.content;
    expect(sql).toContain("DELETE FROM Building_FreeUnits WHERE BuildingType = 'BUILDING_SHRINE' AND UnitType = 'UNIT_MISSIONARY';");
    expect(sql).toContain("INSERT INTO Building_FreeUnits (BuildingType, UnitType, NumUnits) VALUES ('BUILDING_SHRINE', 'UNIT_MISSIONARY', 1);");
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('adds a Building_ClassesNeededInCity prerequisite to an existing building, by its class', () => {
    const tweak = newTweak('Demanding Banks');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_BANK' };
    tweak.lists = { Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET' }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Demanding_Banks.sql')!.content;
    expect(sql).toContain("INSERT INTO Building_ClassesNeededInCity (BuildingType, BuildingClassType) VALUES ('BUILDING_BANK', 'BUILDINGCLASS_MARKET');");
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('adds yield-from-kills to an existing unit with delete-then-insert', () => {
    const tweak = newTweak('Scholarly Soldiers');
    tweak.area = 'unit';
    tweak.row = { existing: 'UNIT_PARATROOPER' };
    tweak.lists = { Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 50 }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Scholarly_Soldiers.sql')!.content;
    expect(sql).toContain("DELETE FROM Unit_YieldFromKills WHERE UnitType = 'UNIT_PARATROOPER' AND YieldType = 'YIELD_SCIENCE';");
    expect(sql).toContain("INSERT INTO Unit_YieldFromKills (UnitType, YieldType, Yield) VALUES ('UNIT_PARATROOPER', 'YIELD_SCIENCE', 50);");
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('adds worked-resource yields to an existing building with delete-then-insert', () => {
    const tweak = newTweak('Cultured Hotels');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_HOTEL' };
    tweak.lists = { Building_ResourceYieldChanges: { added: [{ ResourceType: 'RESOURCE_WHEAT', YieldType: 'YIELD_CULTURE', Yield: 2 }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Cultured_Hotels.sql')!.content;
    expect(sql).toContain(
      "DELETE FROM Building_ResourceYieldChanges WHERE BuildingType = 'BUILDING_HOTEL' AND ResourceType = 'RESOURCE_WHEAT' AND YieldType = 'YIELD_CULTURE';"
    );
    expect(sql).toContain(
      "INSERT INTO Building_ResourceYieldChanges (BuildingType, ResourceType, YieldType, Yield) VALUES ('BUILDING_HOTEL', 'RESOURCE_WHEAT', 'YIELD_CULTURE', 2);"
    );
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('adds worked-terrain yields to an existing building with delete-then-insert', () => {
    const tweak = newTweak('Bountiful Outposts');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_HOTEL' };
    tweak.lists = { Building_TerrainYieldChanges: { added: [{ TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_FOOD', Yield: 1 }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Bountiful_Outposts.sql')!.content;
    expect(sql).toContain(
      "DELETE FROM Building_TerrainYieldChanges WHERE BuildingType = 'BUILDING_HOTEL' AND TerrainType = 'TERRAIN_DESERT' AND YieldType = 'YIELD_FOOD';"
    );
    expect(sql).toContain(
      "INSERT INTO Building_TerrainYieldChanges (BuildingType, TerrainType, YieldType, Yield) VALUES ('BUILDING_HOTEL', 'TERRAIN_DESERT', 'YIELD_FOOD', 1);"
    );
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('adds sea-plot yields to an existing building with delete-then-insert', () => {
    const tweak = newTweak('Richer Harbors');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_HARBOR' };
    tweak.lists = { Building_SeaPlotYieldChanges: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 2 }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Richer_Harbors.sql')!.content;
    expect(sql).toContain("DELETE FROM Building_SeaPlotYieldChanges WHERE BuildingType = 'BUILDING_HARBOR' AND YieldType = 'YIELD_PRODUCTION';");
    expect(sql).toContain("INSERT INTO Building_SeaPlotYieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_HARBOR', 'YIELD_PRODUCTION', 2);");
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('adds per-specialist yields to an existing building with delete-then-insert', () => {
    const tweak = newTweak('Lucrative Banks');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_BANK' };
    tweak.lists = { Building_SpecialistYieldChanges: { added: [{ SpecialistType: 'SPECIALIST_MERCHANT', YieldType: 'YIELD_GOLD', Yield: 3 }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Lucrative_Banks.sql')!.content;
    expect(sql).toContain(
      "DELETE FROM Building_SpecialistYieldChanges WHERE BuildingType = 'BUILDING_BANK' AND SpecialistType = 'SPECIALIST_MERCHANT' AND YieldType = 'YIELD_GOLD';"
    );
    expect(sql).toContain(
      "INSERT INTO Building_SpecialistYieldChanges (BuildingType, SpecialistType, YieldType, Yield) VALUES ('BUILDING_BANK', 'SPECIALIST_MERCHANT', 'YIELD_GOLD', 3);"
    );
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('adds a Building_LocalResourceOrs requirement to an existing building', () => {
    const tweak = newTweak('Picky Mints');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_MINT' };
    tweak.lists = { Building_LocalResourceOrs: { added: [{ ResourceType: 'RESOURCE_COPPER' }] } };
    const sql = generateMod(projectWith(tweak)).files.find((f) => f.path === 'SQL/Tweak_Picky_Mints.sql')!.content;
    expect(sql).toContain("DELETE FROM Building_LocalResourceOrs WHERE BuildingType = 'BUILDING_MINT' AND ResourceType = 'RESOURCE_COPPER';");
    expect(sql).toContain("INSERT INTO Building_LocalResourceOrs (BuildingType, ResourceType) VALUES ('BUILDING_MINT', 'RESOURCE_COPPER');");
    expect(sql).not.toContain('CREATE TABLE');
  });

  it('updates global rules by name with their shipped value in a comment', () => {
    const tweak = newTweak('Longer Golden Ages');
    tweak.area = 'defines';
    tweak.row = { existing: '' };
    tweak.columns = { GOLDEN_AGE_LENGTH: 15 };
    const generated = generateMod(projectWith(tweak));
    const sql = generated.files.find((f) => f.path === 'SQL/Tweak_Longer_Golden_Ages.sql')!.content;
    expect(sql).toContain("UPDATE Defines SET Value = 15 WHERE Name = 'GOLDEN_AGE_LENGTH';");
    expect(sql).toContain('-- GOLDEN_AGE_LENGTH: 10 -> 15');
    expect(generated.explain.some((e) => e.details.includes('Changes 1 game rule for every player.'))).toBe(true);
  });

  it('handles string-valued columns and other areas (policy, game speed)', () => {
    const policy = newTweak('Cheaper Liberty');
    policy.area = 'policy';
    policy.row = { existing: 'POLICY_LIBERTY' };
    policy.columns = { CultureCost: 10 };
    const speed = newTweak('Slower Research');
    speed.area = 'gameSpeed';
    speed.row = { existing: 'GAMESPEED_STANDARD' };
    speed.columns = { ResearchPercent: 150 };
    const unit = newTweak('Earlier Knights');
    unit.area = 'unit';
    unit.row = { existing: 'UNIT_KNIGHT' };
    unit.columns = { PrereqTech: 'TECH_HORSEBACK_RIDING' };
    const files = generateMod(projectWith(policy, speed, unit)).files;
    expect(files.find((f) => f.path === 'SQL/Tweak_Cheaper_Liberty.sql')!.content).toContain(
      "UPDATE Policies SET CultureCost = 10 WHERE Type = 'POLICY_LIBERTY';"
    );
    expect(files.find((f) => f.path === 'SQL/Tweak_Slower_Research.sql')!.content).toContain(
      "UPDATE GameSpeeds SET ResearchPercent = 150 WHERE Type = 'GAMESPEED_STANDARD';"
    );
    expect(files.find((f) => f.path === 'SQL/Tweak_Earlier_Knights.sql')!.content).toContain(
      "UPDATE Units SET PrereqTech = 'TECH_HORSEBACK_RIDING' WHERE Type = 'UNIT_KNIGHT';"
    );
  });

  it('warns when a tweak changes nothing', () => {
    const generated = generateMod(projectWith(newTweak('Empty')));
    expect(generated.warnings.some((w) => w.message.includes('does nothing yet'))).toBe(true);
  });

  it('treats a blank-valued change as not set (never emits `= \'\'`)', () => {
    const tweak = newTweak('Half-Set');
    tweak.columns = { Combat: '', Moves: 4 }; // Combat row added but never filled
    const generated = generateMod(projectWith(tweak));
    const sql = generated.files.find((f) => f.path === 'SQL/Tweak_Half_Set.sql')!.content;
    expect(sql).toContain('Moves = 4');
    expect(sql).not.toContain("Combat = ''");
    expect(sql).not.toContain('Combat');

    const define = newTweak('Half-Rule');
    define.area = 'defines';
    define.row = { existing: '' };
    define.columns = { GOLDEN_AGE_LENGTH: '' };
    const dsql = generateMod(projectWith(define)).files.find((f) => f.path === 'SQL/Tweak_Half_Rule.sql');
    // Nothing set: no file at all.
    expect(dsql).toBeUndefined();
  });
});

describe('tweak validation', () => {
  it('accepts the factory default and a sensible tweak', () => {
    const tweak = newTweak('Buff Warriors');
    tweak.columns = { Combat: 9 };
    const issues = validateProject(projectWith(tweak));
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('rejects unknown rows, columns and rule names', () => {
    const badRow = newTweak('Ghost');
    badRow.row = { existing: 'UNIT_DOES_NOT_EXIST' };
    const badColumn = newTweak('Bad Column');
    badColumn.columns = { NotAColumn: 1 };
    const badDefine = newTweak('Bad Rule');
    badDefine.area = 'defines';
    badDefine.columns = { NOT_A_RULE: 1 };
    const badPromo = newTweak('Bad Promotion');
    badPromo.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_NOT_REAL' }] } };
    const messages = validateProject(projectWith(badRow, badColumn, badDefine, badPromo))
      .filter((i) => i.severity === 'error')
      .map((i) => i.message);
    expect(messages.some((m) => m.includes('UNIT_DOES_NOT_EXIST'))).toBe(true);
    expect(messages.some((m) => m.includes('NotAColumn'))).toBe(true);
    expect(messages.some((m) => m.includes('NOT_A_RULE'))).toBe(true);
    expect(messages.some((m) => m.includes('PROMOTION_NOT_REAL'))).toBe(true);
  });

  it('rejects a change whose value was left blank', () => {
    const tweak = newTweak('Blank Combat');
    tweak.columns = { Combat: '' };
    const define = newTweak('Blank Rule');
    define.area = 'defines';
    define.columns = { GOLDEN_AGE_LENGTH: '' };
    const errors = [...validateProject(projectWith(tweak)), ...validateProject(projectWith(define))].filter(
      (i) => i.severity === 'error'
    );
    expect(errors.some((e) => e.message.includes('(Modders: Combat)') && e.message.includes('no value'))).toBe(true);
    expect(errors.some((e) => e.message.includes('(Modders: GOLDEN_AGE_LENGTH)') && e.message.includes('no value'))).toBe(true);
  });

  it('rejects an unknown resource in a worked-resource yield', () => {
    const tweak = newTweak('Bad Resource');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_HOTEL' };
    tweak.lists = { Building_ResourceYieldChanges: { added: [{ ResourceType: 'RESOURCE_NOT_REAL', YieldType: 'YIELD_CULTURE', Yield: 2 }] } };
    const errors = validateProject(projectWith(tweak)).filter((i) => i.severity === 'error');
    expect(errors.some((e) => e.message.includes('RESOURCE_NOT_REAL'))).toBe(true);
  });

  it('rejects an unknown terrain in a worked-terrain yield', () => {
    const tweak = newTweak('Bad Terrain');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_HOTEL' };
    tweak.lists = { Building_TerrainYieldChanges: { added: [{ TerrainType: 'TERRAIN_NOT_REAL', YieldType: 'YIELD_FOOD', Yield: 1 }] } };
    const errors = validateProject(projectWith(tweak)).filter((i) => i.severity === 'error');
    expect(errors.some((e) => e.message.includes('TERRAIN_NOT_REAL'))).toBe(true);
  });

  it('rejects an unknown specialist in a per-specialist yield', () => {
    const tweak = newTweak('Bad Specialist');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_BANK' };
    tweak.lists = { Building_SpecialistYieldChanges: { added: [{ SpecialistType: 'SPECIALIST_NOT_REAL', YieldType: 'YIELD_GOLD', Yield: 3 }] } };
    const errors = validateProject(projectWith(tweak)).filter((i) => i.severity === 'error');
    expect(errors.some((e) => e.message.includes('SPECIALIST_NOT_REAL'))).toBe(true);
  });

  it('rejects an unknown nearby-resource requirement', () => {
    const tweak = newTweak('Bad Requirement');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_MINT' };
    tweak.lists = { Building_LocalResourceOrs: { added: [{ ResourceType: 'RESOURCE_NOT_REAL' }] } };
    const errors = validateProject(projectWith(tweak)).filter((i) => i.severity === 'error');
    expect(errors.some((e) => e.message.includes('RESOURCE_NOT_REAL'))).toBe(true);
  });

  it('forbids tweaking identity columns', () => {
    const tweak = newTweak('Identity Theft');
    tweak.columns = { Type: 'UNIT_SOMETHING_ELSE' };
    const errors = validateProject(projectWith(tweak)).filter((i) => i.severity === 'error');
    expect(errors.some((e) => e.message.includes('Type'))).toBe(true);
  });

  it('warns when the tweaked row ships with undeclared DLC or expansion', () => {
    const tweak = newTweak('Faster Keshiks');
    tweak.row = { existing: 'UNIT_MONGOLIAN_KESHIK' }; // Mongolia DLC
    tweak.columns = { Moves: 6 };
    const belief = newTweak('Stronger Pantheons');
    belief.area = 'belief';
    belief.row = { existing: 'BELIEF_GODDESS_HUNT' };
    belief.columns = { CityGrowthModifier: 10 };
    const project = projectWith(tweak, belief);
    // A belief is shipped by Gods and Kings and by Brave New World: it warns only when both are turned off.
    project.properties.packages = { braveNewWorld: 'dontRequire', godsAndKings: 'dontRequire', mongolia: 'dontRequire' };
    const warnings = validateProject(project).filter((i) => i.severity === 'warning');
    expect(warnings.some((w) => w.message.includes('Mongolia (Genghis Khan), which you chose not to require'))).toBe(true);
    expect(warnings.some((w) => w.message.includes('Brave New World or Gods and Kings, which you chose not to require'))).toBe(true);
    // Either one silences the belief warning.
    project.properties.packages.godsAndKings = 'require';
    expect(validateProject(project).some((w) => w.severity === 'warning' && w.message.includes('Gods and Kings'))).toBe(false);
    project.properties.packages = { braveNewWorld: 'require', godsAndKings: 'dontRequire', mongolia: 'dontRequire' };
    expect(validateProject(project).some((w) => w.severity === 'warning' && w.message.includes('Gods and Kings'))).toBe(false);
  });
});

describe('one name per box', () => {
  it('every box a change area places has its words in the one word source: a missing one fails here', () => {
    const missing: string[] = [];
    for (const info of TWEAK_TARGETS) {
      let groups: ReturnType<typeof tweakExtraGroups> = [];
      try {
        void info.quickFields;
        groups = tweakExtraGroups(info.target);
      } catch (e) {
        missing.push(`${info.target}: ${String(e)}`);
        continue;
      }
      for (const g of groups)
        for (const spec of groupSpecs(g)) {
          const words = columnWords(info.table, spec.column)?.spec;
          if (!words || words.label !== spec.label || words.hint !== spec.hint) missing.push(`${info.target}.${spec.column}`);
        }
    }
    expect(missing).toEqual([]);
  });

  it('a box of a new item is the box of its column: no words of its own (format 9), and the same values', () => {
    const pairs: [Parameters<typeof fieldLabel>[0], string, string, string][] = [
      ['unit', 'combat', 'Units', 'Combat'],
      ['unit', 'moves', 'Units', 'Moves'],
      ['unit', 'cost', 'Units', 'Cost'],
      ['building', 'cost', 'Buildings', 'Cost'],
      ['building', 'specialistCount', 'Buildings', 'SpecialistCount'],
      ['improvement', 'pillageGold', 'Improvements', 'PillageGold'],
      ['technology', 'cost', 'Technologies', 'Cost'],
      ['era', 'researchPercent', 'Eras', 'ResearchPercent'],
    ];
    for (const [kind, key, table, column] of pairs) {
      expect(columnWords(table, column), `${table}.${column}`).toBeDefined();
      expect(fieldLabel(kind, key), `${kind}.${key}`).toBeUndefined();
    }
    // The limits a new unit's box keeps are the change's too.
    const quick = tweakTargetInfo('unit').quickFields.find((q) => q.column === 'Moves')!;
    expect([quick.label, quick.min]).toEqual(['Moves', 1]);
  });

  it("a change's stat box has the words of the area editor's box for the same column", () => {
    const differ: string[] = [];
    for (const target of Object.keys(TWEAK_QUICK_FIELDS)) {
      const info = tweakTargetInfo(target as TweakComponent['area']);
      for (const q of info.quickFields) {
        const spec = columnWords(info.table, q.column)?.spec;
        if (!spec || spec.label !== q.label || spec.hint !== q.hint || ('min' in spec ? spec.min : undefined) !== q.min) differ.push(`${target}.${q.column}: "${q.label}" vs "${spec?.label}"`);
      }
    }
    expect(differ).toEqual([]);
  });
});

describe('a change that picks this mod’s own item', () => {
  it('names the item in the preview, not its Type in words', async () => {
    const { newPromotion, newUnit } = await import('../src/core/factory');
    const { componentTypeName } = await import('../src/core/ids');
    const p = newProject('Own picks', 'Test');
    const promo = newPromotion('Sky Watch');
    const unit = newUnit('Kite Rider');
    const t: TweakComponent = { ...newTweak('Barracks changes'), area: 'building', row: { existing: 'BUILDING_BARRACKS' }, columns: { TrainedFreePromotion: componentTypeName('promotion', promo, '') } };
    const u: TweakComponent = { ...newTweak('Warrior changes'), area: 'unit', row: { existing: 'UNIT_WARRIOR' }, columns: { GoodyHutUpgradeUnitClass: componentTypeName('unitClass', unit, '') } };
    p.components.push(promo, unit, t, u);
    const lines = generateMod(p).explain.flatMap((e) => e.details).join('\n');
    expect(lines).toMatch(/→ Sky Watch\b/);
    expect(lines).toMatch(/→ Kite Rider\b/);
    expect(lines).not.toMatch(/Sky watch|Kite rider/);
  });
});

it('describes Scout scope conditionally until there is an actual change', () => {
  const p = newProject('Scope', 'T');
  const scout = newTweak('Scout changes');
  scout.row = { existing: 'UNIT_SCOUT' };
  p.components.push(scout);
  const preview = () => generateMod(p).explain.find(e => e.title === 'Change to the game: Scout changes')!.details;
  expect(preview()[0]).toBe('No changes to the Scout here yet. Any changes here apply to every player.');
  expect(preview().join(' ')).not.toContain('Changes the Scout');
  scout.columns = { Combat: 7 };
  expect(preview()[0]).toBe('Changes the Scout for every player.');
});
