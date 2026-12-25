/**
 * What the links of an item in Look up the game say. Every kind of link of the original game, made from its tables, has
 * words written for it; a kind only a mod or another version could fill falls back to the general form.
 */
import { describe, expect, it } from 'vitest';
import { NAMED_BY, OWN_LIST } from '../src/renderer/src/linkWords';
import { hasTableWords, linkLabel, linksOf, matches, minusOne, nameOfRow, reference, relations, tables } from '../src/renderer/src/tableBrowser';

const row = (table: string, type: string) => reference[table]!.find((r) => r.Type === type)!;
const links = (table: string, type: string) => new Map(linksOf(table, row(table, type), false).filter((g) => g.to.length).map((g) => [g.label, g.to.map((t) => t.words)]));

describe('the words of a link', () => {
  const kinds = tables.filter(hasTableWords).flatMap((table) => reference[table]!.flatMap((r) => linksOf(table, r, false).map((g) => ({ table, row: r, g }))));

  it('says every kind of link the game has in words of its own', () => {
    const general = kinds.filter(({ g }) => g.to.length && / that name it$/.test(g.label)).map(({ table, g }) => `${table}: ${g.list!.table}.${Object.keys(g.list!.filter)[0]}`);
    expect([...new Set(general)]).toEqual([]);
  });

  it('never says two kinds of link of an item the same way, and never links an item to itself by a list', () => {
    const bad = new Set<string>();
    for (const { table, row: r } of kinds.filter((k, i) => kinds[i - 1]?.row !== k.row)) {
      const labels = linksOf(table, r, false).filter((g) => g.to.length).map((g) => g.label);
      for (const l of labels) if (labels.indexOf(l) !== labels.lastIndexOf(l)) bad.add(`${table}: ${l}`);
    }
    expect([...bad]).toEqual([]);
  });

  it('has no words for a column that names nothing', () => {
    const known = new Set(relations.map((r) => `${r.table}.${r.column}`));
    expect([...Object.keys(NAMED_BY), ...Object.keys(OWN_LIST)].filter((k) => !known.has(k))).toEqual([]);
  });

  it('opens a list that holds what the link shows', () => {
    for (const { g, row: r } of kinds) if (g.list && g.to.length) expect(reference[g.list.table]!.some((found) => matches(found, g.list!.filter)), `${g.label} ${r.Type}`).toBe(true);
  });

  it('says words: no code of the game, and no numbers that nothing names', () => {
    const code = /[A-Z]{2,}_|_|\bAs ?2d\b|TXT KEY/i;
    const wrong = new Set<string>();
    for (const { table, g } of kinds) for (const { words } of g.to) {
      // A bare number stands last, after a name; more than one is named (Beethoven's 5th, its 2nd movement, is a title).
      if (!words || code.test(words) || /^-?[\d.]+$/.test(words) || g.label !== 'Its music' && / -?[\d.]+ -?[\d.]+$/.test(words)) wrong.add(`${table}: ${g.label}: ${words}`);
    }
    // Rows of a list without names of their own are said by the same words.
    for (const table of tables.filter(hasTableWords)) for (const r of reference[table]!) if (!r.Type && table !== 'Defines' && table !== 'PostDefines' && code.test(nameOfRow(table, r))) wrong.add(`${table} row: ${nameOfRow(table, r)}`);
    expect([...wrong]).toEqual([]);
    expect(links('Features', 'FEATURE_JUNGLE').get('Promotions for fighting or moving in it')).toContain('Mohawk, +33% attack, +33% defence');
    expect(links('Builds', 'BUILD_FARM').get('What happens to land cover')).toContain('Forest · Mining, extra Worker turns 4, production when cleared 20');
    expect(links('Buildings', 'BUILDING_COURTHOUSE').get('Policies that add happiness to it')).toEqual(['Police State 3']);
    // Who starts with a unit, and with what: a name, and how many where it is more than one; never the role computer players use it in.
    const starts = links('UnitClasses', 'UNITCLASS_SETTLER').get('Civilizations that start with it') ?? links('Units', 'UNIT_SETTLER').get('Civilizations that start with it')!;
    expect(starts).toContain('America');
    expect(starts.filter((w) => /·|cities/.test(w))).toEqual([]);
    expect([...links('Civilizations', 'CIVILIZATION_AMERICA').values()].flat()).toContain('Settler');
    expect(links('Units', 'UNIT_ARCHER').get('Its sounds when selected')).toEqual(['the Archer’s']);
    expect(links('Civilizations', 'CIVILIZATION_AMERICA').get('City names')!.slice(0, 2)).toEqual(['Washington', 'New York']);
  });

  it('knows for every setting that holds -1 whether that is a number or means there is none', () => {
    const numbers = ['AICityStrategy_PersonalityFlavorThresholdMods.Flavor', 'AIEconomicStrategy_PersonalityFlavorThresholdMods.Flavor', 'AIGrandStrategy_FlavorMods.Flavor', 'Audio_SoundLoadTypes.Value', 'Audio_SpeakerChannels.Value',
      'Building_FeatureYieldChanges.Yield', 'CivilianAttackPriorities.ID', 'Commands.OrderPriority', 'Defines.Value', 'Feature_YieldChanges.Yield', 'Features.InfluenceCost', 'HandicapInfos.AttitudeChange',
      'Improvement_ResourceType_Yields.Yield', 'Notifications.Welcomeness', 'Terrain_HillsYieldChanges.Yield', 'UnitPromotions.VisibilityChange', 'Worlds.TerrainGrainChange', 'Worlds.FeatureGrainChange'];
    const held = tables.flatMap((table) => Object.keys(reference[table]![0] ?? {}).filter((k) => reference[table]!.some((r) => r[k] === '-1')).map((k) => `${table}.${k}`));
    expect(held.filter((k) => !numbers.includes(k) && !minusOne(...(k.split('.') as [string, string])))).toEqual([]);
    expect(numbers.filter((k) => !held.includes(k) || minusOne(...(k.split('.') as [string, string])))).toEqual([]);
  });

  it('falls back to a plain general form', () => {
    expect(linkLabel({ table: 'Unit_ProductionModifierBuildings', column: 'BuildingType' }, false)).toBe('Units that name it');
    expect(linkLabel({ table: 'Unit_ResourceQuantityRequirements', column: 'UnitType' }, true)).toBe('Resources it needs');
  });

  it('reads from the item’s side', () => {
    const iron = links('Technologies', 'TECH_IRON_WORKING');
    expect(iron.get('Units that need it')).toContain('Swordsman');
    expect(iron.get('Buildings and wonders that need it')).toEqual(['Heroic Epic', 'Colossus']);
    expect(iron.get('Leads to')).toEqual(['Metal Casting']);
    expect(iron.get('Requires')).toEqual(['Bronze Working']);
    expect(links('Resources', 'RESOURCE_IRON').get('Units that use it up')).toContain('Swordsman 1');
    expect(links('UnitPromotions', 'PROMOTION_SHOCK_1').get('Units that start with it')).toEqual(['Samurai', 'Winged Hussar']);
    // Nine columns of "one of these first" are one heading, each promotion once.
    const leads = links('UnitPromotions', 'PROMOTION_DRILL_1').get('Promotions it leads to')!;
    expect(leads).toContain('Drill II');
    expect(new Set(leads).size).toBe(leads.length);
    expect(nameOfRow('UnitPromotions', row('UnitPromotions', 'PROMOTION_DRILL_1'))).toBe('Drill I');
  });

  it('leaves out a row that gives nothing, or that says it cannot be made', () => {
    // The Mine's hills and the roads hold 0 of the yield they name.
    const production = links('Yields', 'YIELD_PRODUCTION');
    expect(production.get('Improvements that give it on hills')).toBeUndefined();
    expect(links('Yields', 'YIELD_FOOD').get('Roads and railroads that give it')).toBeUndefined();
    // The Trading Post and the Fort leave the forest standing (BuildFeatures.Remove 0).
    for (const [table, type, label] of [['Features', 'FEATURE_FOREST', 'Work that clears it'], ['Technologies', 'TECH_MINING', 'Clearing of forest, jungle or marsh it allows']] as const) {
      const work = links(table, type).get(label)!.join('; ');
      expect(work, type).toMatch(/Farm/);
      expect(work, type).not.toMatch(/Trading Post|Fort/);
    }
    // Barbarians and city-states cannot make a Settler or a Palace: no unique one takes their place.
    expect(links('Units', 'UNIT_SETTLER').get('Unique units that take its place')).toBeUndefined();
    expect(links('Buildings', 'BUILDING_PALACE').get('Unique buildings that take its place')).toBeUndefined();
    const barbarian = links('Civilizations', 'CIVILIZATION_BARBARIAN').get('Unique units')!;
    expect(barbarian.join()).toMatch(/Barbarian Warrior/);
    expect(barbarian.join()).not.toMatch(/Settler/);
    expect(links('Units', 'UNIT_SWORDSMAN').get('Unique units that take its place')!.join()).toMatch(/Legion/);
  });

  it('puts a row that takes away under a heading of its own', () => {
    const mounted = links('UnitCombatInfos', 'UNITCOMBAT_MOUNTED');
    expect(mounted.get('Promotions that work against it')!.join()).not.toMatch(/-33/);
    expect(mounted.get('Promotions that make a unit weaker against it')!.join()).toMatch(/33/);
    const plains = links('Features', 'FEATURE_FLOOD_PLAINS');
    expect(plains.get('Buildings and wonders that make it give more')).toBeUndefined();
    expect(plains.get('Buildings and wonders that make it give less')!.join()).toMatch(/Petra/);
    expect(links('Yields', 'YIELD_PRODUCTION').get('Resources that give less of it once improved')!.join()).toMatch(/Bananas/);
    expect(links('Resources', 'RESOURCE_BANANA').get('Gives less with')!.join()).toMatch(/Plantation/);
    // No heading of a gain holds an amount below 0, on any item of the game.
    const wrong = kinds.filter(({ g }) => g.to.length && /that (?:give|make|work)|Gives more/.test(g.label) && !/less|weaker|faster|cheaper/.test(g.label) && g.to.some((t) => /[-−]\d/.test(t.words)));
    expect([...new Set(wrong.map(({ table, g }) => `${table}: ${g.label}`))]).toEqual([]);
  });
});
