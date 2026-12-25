/**
 * Every yield a list offers does something in the game. The table below is what the game's code does with each yield of
 * every list that has a yield column, with the file and lines it was read from (the Brave New World DLL source,
 * CvGameCoreDLL_Expansion2). A list the game reads for only some yields offers those; one of the rest, in a project that
 * has it, is kept and written, warned about, and never promised in "What this mod does".
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { allChildTableSpecs, childTableSpec, choiceValues, gridYieldTypes, rowIgnored } from '../src/core/schema/childTables';
import { YIELDS } from '../src/core/schema/tableFields/choices';
import { hintParts } from '../src/core/hintParts';
import { allSettings } from '../src/core/settings';
import { validateProject } from '../src/core/validate';

const ALL = [...choiceValues(YIELDS)];
const but = (...out: string[]) => ALL.filter((y) => !out.includes(y));
/** A city's yield rate: culture and faith are added up apart (CvCity.cpp 7525 GetBaseJONSCulturePerTurn, 7635 GetFaithPerTurn). */
const RATE = but('YIELD_CULTURE', 'YIELD_FAITH');
const KILLS = but('YIELD_FOOD', 'YIELD_PRODUCTION');
const NOCULTURE = but('YIELD_CULTURE');
const CULTURE = ['YIELD_CULTURE'];
const CULTUREFAITH = ['YIELD_CULTURE', 'YIELD_FAITH'];
const GOLD = ['YIELD_GOLD'];
const GOLDCULTURE = ['YIELD_GOLD', 'YIELD_CULTURE'];
const PROCESS = ['YIELD_FOOD', 'YIELD_GOLD', 'YIELD_SCIENCE'];

/** Which yields of each list the game uses, and where its code says so. */
const USED: Readonly<Record<string, readonly [readonly string[], string]>> = {
  Unit_YieldFromKills: [KILLS, 'CvPlayer.cpp 9762-9766 returns for food and production; 9801-9834 pays the rest'],
  Building_YieldChanges: [ALL, 'CvCity.cpp 5923-5934 (culture, faith), 6073 (the rest)'],
  Building_YieldModifiers: [RATE, 'CvCity.cpp 6076; read only by 9183 getBaseYieldRateModifier, for the yield rate'],
  Building_YieldChangesPerPop: [RATE, 'CvCity.cpp 6074, 9355'],
  Building_YieldChangesPerReligion: [ALL, 'CvCity.cpp 6250-6266; food, production, gold and science are added again at 9356'],
  Building_ResourceYieldChanges: [ALL, 'CvCity.cpp 6084; CvPlot.cpp 7249-7494 calculateYield'],
  Building_FeatureYieldChanges: [ALL, 'CvCity.cpp 6089; CvPlot.cpp 7249-7494 calculateYield'],
  Building_TerrainYieldChanges: [ALL, 'CvCity.cpp 6094; CvPlot.cpp 7249-7494 calculateYield'],
  Building_SeaPlotYieldChanges: [ALL, 'CvCity.cpp 6069; CvPlot.cpp 7249-7494 calculateYield'],
  Building_LakePlotYieldChanges: [ALL, 'CvCity.cpp 6071; CvPlot.cpp 7249-7494 calculateYield'],
  Building_RiverPlotYieldChanges: [ALL, 'CvCity.cpp 6070; CvPlot.cpp 7249-7494 calculateYield'],
  Building_SeaResourceYieldChanges: [ALL, 'CvCity.cpp 6072; CvPlot.cpp 7249-7494 calculateYield'],
  Building_SpecialistYieldChanges: [RATE, 'CvPlayer.cpp 8285; CvCity.cpp 9687-9723 adds to the yield rate only'],
  Building_TechEnhancedYieldChanges: [ALL, 'CvCity.cpp 6097-6113; CvTeam.cpp 4609-4617'],
  Building_AreaYieldModifiers: [RATE, 'CvPlayer.cpp 8277; CvCity.cpp 9183'],
  Building_GlobalYieldModifiers: [RATE, 'CvPlayer.cpp 8278; CvCity.cpp 9183'],
  Building_ResourceYieldModifiers: [RATE, 'CvCity.cpp 5686; 9183'],
  Building_BuildingClassYieldChanges: [ALL, 'CvPlayer.cpp 8336-8359'],
  Resource_YieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Improvement_ResourceType_Yields: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Policy_BuildingClassYieldChanges: [NOCULTURE, 'CvPlayer.cpp 21140-21158 and CvCity.cpp 5944, 6080: culture goes only to the yield rate or is skipped'],
  Policy_BuildingClassYieldModifiers: [RATE, 'CvPlayer.cpp 21140-21153; CvCity.cpp 6079, 9183'],
  Policy_CapitalYieldChanges: [ALL, 'CvPlayer.cpp 20938; CvPlot.cpp 7249-7494 calculateYield'],
  Policy_CapitalYieldModifiers: [RATE, 'CvPlayer.cpp 20946; CvCity.cpp 9183'],
  Policy_CapitalYieldPerPopChanges: [ALL, 'CvPlayer.cpp 20942; CvPlot.cpp 7249-7494 calculateYield'],
  Policy_CityYieldChanges: [ALL, 'CvPlayer.cpp 20930; CvPlot.cpp 7249-7494 calculateYield'],
  Policy_CoastalCityYieldChanges: [ALL, 'CvPlayer.cpp 20934; CvPlot.cpp 7249-7494 calculateYield'],
  Policy_GreatWorkYieldChanges: [CULTURE, 'CvBuildingClasses.cpp 3083; CvCultureClasses.cpp 197'],
  Policy_ImprovementYieldChanges: [ALL, 'CvPlayer.cpp 20983; CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Policy_SpecialistExtraYields: [RATE, 'CvPlayer.cpp 20954; CvCity.cpp 9688-9723'],
  Policy_YieldModifiers: [RATE, 'CvPlayer.cpp 20926; CvCity.cpp 9183'],
  Belief_BuildingClassYieldChanges: [ALL, 'CvCity.cpp 6353-6372'],
  Belief_CityYieldChanges: [ALL, 'CvCity.cpp 6275-6293'],
  Belief_FeatureYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Belief_HolyCityYieldChanges: [CULTUREFAITH, 'CvPlayer.cpp 9396, 10054'],
  Belief_ImprovementYieldChanges: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Belief_MaxYieldModifierPerFollower: [RATE, 'CvCity.cpp 9183 getBaseYieldRateModifier'],
  Belief_ResourceYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Belief_TerrainYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Belief_YieldChangeAnySpecialist: [ALL, 'CvCity.cpp 6318-6332'],
  Belief_YieldChangeNaturalWonder: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Belief_YieldChangePerForeignCity: [CULTUREFAITH, 'CvPlayer.cpp 9398, 10056'],
  Belief_YieldChangePerXForeignFollowers: [CULTURE, 'CvPlayer.cpp 9404; at 10062-10069 faith is this number divided by the followers'],
  Belief_YieldChangeTradeRoute: [ALL, 'CvCity.cpp 6295-6316'],
  Belief_YieldChangeWorldWonder: [ALL, 'CvCity.cpp 6355-6372'],
  Belief_YieldModifierNaturalWonder: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Process_ProductionYields: [PROCESS, 'CvCity.cpp 9346-9352: production would ask for itself without end'],
  Improvement_Yields: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_TechYieldChanges: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_RiverSideYields: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_HillsYields: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_CoastalLandYields: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_AdjacentMountainYieldChanges: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_AdjacentCityYields: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_RouteYieldChanges: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_TechFreshWaterYieldChanges: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_TechNoFreshWaterYieldChanges: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Improvement_PrereqNatureYields: [ALL, 'CvPlot.cpp 2141-2147'],
  Improvement_YieldPerEra: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  SpecialistYields: [RATE, 'CvCity.cpp 6222-6225; culture comes from Specialists.CulturePerTurn (6232, 6384)'],
  Terrain_Yields: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Terrain_HillsYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Terrain_RiverYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Feature_YieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Feature_HillsYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Feature_RiverYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Trait_ImprovementYieldChanges: [ALL, 'CvPlot.cpp 7064-7245 calculateImprovementYieldChange'],
  Trait_SpecialistYieldChanges: [RATE, 'CvCity.cpp 9689-9723'],
  Trait_UnimprovedFeatureYieldChanges: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Trait_YieldChangesPerTradePartner: [GOLDCULTURE, 'CvTreasury.cpp 413; CvPlayer.cpp 9308'],
  Trait_YieldChanges: [ALL, 'CvPlayer.cpp 595; CvPlot.cpp 7249-7494 calculateYield'],
  Trait_YieldModifiers: [RATE, 'CvTraitClasses.cpp 1475; the yield rate only'],
  Trait_YieldChangesStrategicResources: [ALL, 'CvPlot.cpp 7249-7494 calculateYield'],
  Trait_YieldChangesNaturalWonder: [ALL, 'CvPlot.cpp 6868-7046 calculateNatureYield'],
  Trait_YieldChangesIncomingTradeRoute: [GOLD, 'CvTradeClasses.cpp 2163, asked only for gold at 2237-2247'],
  Trait_ExtraYieldThresholds: [ALL, 'CvPlot.cpp 7249-7494 calculateYield'],
  Route_Yields: [ALL, 'CvPlot.cpp 7249-7494 calculateYield'],
  AIGrandStrategy_Yields: [RATE, 'CvCitySpecializationAI.cpp 488-490, 608-616'],
  CitySpecialization_TargetYields: [ALL, 'CvCityStrategyAI.cpp 1575; CvBuilderTaskingAI.cpp 2162'],
};

const yieldLists = allChildTableSpecs().filter((s) => s.columns.some((c) => c.column === 'YieldType'));

describe('yields the game ignores', () => {
  it('every list with a yield has been read in the game’s code', () => {
    expect(yieldLists.map((s) => s.table).sort()).toEqual(Object.keys(USED).sort());
  });

  it.each(yieldLists.map((s) => [s.table] as const))('%s offers the yields the game uses, and no other', (table) => {
    const spec = childTableSpec(table)!;
    const column = spec.columns.find((c) => c.column === 'YieldType')!;
    expect([...choiceValues(column.ref)].sort()).toEqual([...USED[table]![0]].sort());
    if (gridYieldTypes(spec)) expect(gridYieldTypes(spec)!.sort()).toEqual([...USED[table]![0]].sort());
    // One left out is still the game's: a project that has it gets the reason, not "no such yield".
    if (USED[table]![0].length < ALL.length) expect(choiceValues(column.limit!.of)).toEqual(new Set(ALL));
  });

  it('a reason that sends the reader to another box names one the app has', () => {
    const labels = new Set([...allSettings().map((s) => s.label), ...allChildTableSpecs().map((s) => s.label)]);
    const named = yieldLists.flatMap((s) => s.columns.flatMap((c) => [...(c.limit?.why ?? '').matchAll(/“([^”]+)”/g)].map((m) => m[1]!)));
    expect(named.length).toBeGreaterThan(3);
    expect(named.filter((n) => !labels.has(n))).toEqual([]);
  });

  it('food from kills in a project is kept, warned about, and not promised', () => {
    const p = newProject('Kills', 'T');
    const unit = newUnit('Raider');
    unit.lists = { Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_FOOD', Yield: 50 }, { YieldType: 'YIELD_GOLD', Yield: 30 }] } };
    p.components.push(unit);
    const generated = generateMod(p);
    expect(generated.files.some((f) => /Unit_YieldFromKills[\s\S]*YIELD_FOOD/.test(f.content))).toBe(true);
    const said = generated.explain.flatMap((e) => e.details).filter((d) => d.startsWith('Yield from kills'));
    expect(said).toEqual([
      'Yield from kills: Gold from each kill: 30% of the enemy’s strength.',
      'Yield from kills, ignored by the game: Food. This does nothing.',
    ]);
    const issues = validateProject(p).filter((i) => i.field?.includes('Unit_YieldFromKills'));
    expect(issues.map((i) => [i.severity, /never gives food or production/.test(i.message)])).toEqual([['warning', true]]);
  });

  it('a choice that breaks the game is an error, not one it ignores', () => {
    const spec = childTableSpec('Process_ProductionYields')!;
    expect(rowIgnored(spec, { YieldType: 'YIELD_CULTURE', Yield: 10 })).toBe(true);
    expect(rowIgnored(spec, { YieldType: 'YIELD_PRODUCTION', Yield: 10 })).toBe(false);
    expect(rowIgnored(spec, { YieldType: 'YIELD_GOLD', Yield: 10 })).toBe(false);
  });
});

describe('a yield the game counts twice', () => {
  const warned = (yields: string[]) => {
    const c = newBuilding('Shrine');
    c.lists = { Building_YieldChangesPerReligion: { added: yields.map((YieldType) => ({ YieldType, Yield: 100 })) } };
    const p = newProject('Test', 'Player');
    p.components = [c];
    return validateProject(p).filter((i) => i.componentId === c.id && /twice/.test(i.message));
  };

  it('warns for each religion’s food, production, gold and science (CvCity.cpp 6264 and 9356), and says it under the box', () => {
    const twice = warned(ALL);
    expect(twice.map((i) => i.message.match(/Food|Production|Gold|Science|Culture|Faith/)![0]).sort()).toEqual(['Food', 'Gold', 'Production', 'Science']);
    expect(twice.every((i) => i.severity === 'warning' && i.message.includes('Enter half'))).toBe(true);
    expect(warned(['YIELD_FAITH', 'YIELD_CULTURE'])).toEqual([]);
    expect(hintParts(childTableSpec('Building_YieldChangesPerReligion')!.hint!).stays).toMatch(/twice: enter half/);
  });
});
