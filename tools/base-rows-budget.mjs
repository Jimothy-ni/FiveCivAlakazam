/**
 * Size budget of src/core/schema/baseRows.generated.ts, one per table (a bigger
 * file means bloat crept in).
 *
 * One cap on the whole file would either block a
 * table added on purpose or, once raised, stop catching bloat. So each table has its
 * own budget: the bytes of its entry in BASE_MAIN (main rows) or BASE_CHILD
 * (child rows), set to its size when the budget was written plus about 10%
 * (at least 512 bytes), rounded up to 100; first set when the file was
 * 452,406 bytes. The whole file may be no bigger than the sum of the
 * budgets; there is no separate total.
 *
 * tools/generate-civ5db.mjs (gen:civ5db and check:civ5db) and
 * tests/base-rows.test.ts both use checkBaseRowsBudget below. It fails when
 *   - a table is over its budget: look for bloat first (a new column of text,
 *     art or a duplicated list); raise the budget only when the growth is meant;
 *   - a table is in the file with no budget: add it here on purpose, at its
 *     size plus about 10% (the failure message gives the size);
 *   - a budget names a table no longer in the file: remove it.
 */

export const BUDGET_FILE = 'tools/base-rows-budget.mjs';

/** Largest bytes of each table's entry in BASE_MAIN. */
export const BASE_MAIN_BUDGET = {
  FakeFeatures: 1300,
  // The game's pictures of the three Great Work slots (384 bytes), the five kinds
  // of city-state (890) and the six influence levels with their marker (1,023).
  GreatWorkSlots: 900,
  MinorCivTraits: 1400,
  MinorCivTraits_Status: 1600,
  MovementRates: 16800,
  Units: 81500,
  Buildings: 47000,
  Technologies: 11000,
  Resources: 9700,
  Improvements: 5400,
  Eras: 6800,
  UnitPromotions: 34800,
  Policies: 23900,
  Beliefs: 6100,
  GameSpeeds: 3300,
  HandicapInfos: 7300,
  Traits: 7100,
  Leaders: 11300,
  Builds: 6600,
  Terrains: 1800,
  Features: 5200,
  Specialists: 1300,
  Projects: 1300,
  PolicyBranchTypes: 2700,
  // The 58 city-states' kind and colour, 6,264 bytes. Their
  // city look too (shown as "Keep (…)" on a change), 9,548 bytes.
  MinorCivilizations: 10600,
  // The game civilizations' colour, city look and the settings
  // read for them, 6,432 bytes.
  Civilizations: 10300,
  // The road and railroad, 296 bytes; the five city focuses, 288 bytes.
  Routes: 600,
  Processes: 600,
  // The game's 504 encyclopedia pages, each one's section, place and advisor, in
  // table order (the order the encyclopedia gathers them), 49,620 bytes.
  Concepts: 54600,
  // The 21 end-of-game ranks' scores, keyed by their name's text key, 1,197 bytes.
  HistoricRankings: 1400,
  // The screen controls' keys, buttons and pointers (Commands 1,139 bytes,
  // InterfaceModes 3,276, Controls 2,878) and the replay graphs (1,075; their only setting is a text key, so a row each).
  Commands: 1300,
  InterfaceModes: 3700,
  Controls: 3200,
  ReplayDataSets: 1200,
  // The 20 ancient ruin rewards (1,616 bytes) and the 17 natural wonders'
  // placement rules (9,162).
  GoodyHuts: 1800,
  Natural_Wonder_Placement: 10100,
  // The six yields' rules, 567 bytes; the six map sizes, 2,666; the 29 game
  // options' setup flags, 1,455; the six timers of timed turns, 625.
  Yields: 800,
  // The unit panel's 58 actions (6,577 bytes: their keys, order and flags; text and icons left out) and its two
  // automations (448).
  Missions: 8000,
  Automates: 600,
  Worlds: 3000,
  GameOptions: 1700,
  TurnTimers: 800,
  // The five victories (1,035 bytes), eighteen resolutions (3,033), four special
  // sessions (939), three World Congress projects (974) and their nine rewards (932).
  Victories: 1300,
  Resolutions: 3500,
  LeagueSpecialSessions: 1200,
  LeagueProjects: 1200,
  LeagueProjectRewards: 1200,
  // The 48 rules the game sets after loading, each the row it points at and the
  // table of that row.
  PostDefines: 4000,
  // The computer players' strategy, victory-plan, city-role, battle-move, army and
  // carried-unit rows a change edits (docs/reference/game-code/setup-lists-and-strategies.md); about 10% over each measured size.
  AIEconomicStrategies: 5600, // 5,041
  AIMilitaryStrategies: 3400, // 3,025
  AICityStrategies: 5000, // 4,544
  CitySpecializations: 950, // 846
  TacticalMoves: 3700, // 3,335
  MultiUnitFormations: 1100, // 990
  SpecialUnits: 300, // 214
};

/** Largest bytes of each table's entry in BASE_CHILD. */
export const BASE_CHILD_BUDGET = {
  Unit_AITypes: 11700,
  Unit_FreePromotions: 14300,
  Unit_ClassUpgrades: 6500,
  Unit_Flavors: 12900,
  Unit_ResourceQuantityRequirements: 3100,
  Unit_Builds: 1800,
  Unit_BuildingClassRequireds: 700,
  Unit_YieldFromKills: 700,
  Unit_Buildings: 700,
  Unit_GreatPersons: 700,
  Unit_NotAITypes: 700,
  Unit_ProductionModifierBuildings: 700,
  Unit_ProductionTraits: 700,
  Unit_TechTypes: 700,
  UnitGameplay2DScripts: 12600,
  Building_Flavors: 14600,
  Building_FreeUnits: 1300,
  Building_YieldChanges: 5700,
  Building_YieldModifiers: 1500,
  Building_ResourceYieldChanges: 1900,
  Building_TerrainYieldChanges: 800,
  Building_SeaPlotYieldChanges: 700,
  Building_SpecialistYieldChanges: 1200,
  Building_TechEnhancedYieldChanges: 700,
  Building_LocalResourceOrs: 1000,
  Building_ClassesNeededInCity: 3100,
  Building_AreaYieldModifiers: 700,
  Building_BuildingClassHappiness: 800,
  Building_BuildingClassYieldChanges: 800,
  Building_DomainFreeExperiencePerGreatWork: 800,
  Building_DomainFreeExperiences: 1200,
  Building_DomainProductionModifiers: 800,
  Building_FeatureYieldChanges: 1100,
  Building_FreeSpecialistCounts: 700,
  Building_GlobalYieldModifiers: 700,
  Building_HurryModifiers: 700,
  Building_LakePlotYieldChanges: 700,
  Building_LocalResourceAnds: 700,
  Building_LockedBuildingClasses: 700,
  Building_PrereqBuildingClasses: 1400,
  Building_ResourceCultureChanges: 700,
  Building_ResourceFaithChanges: 700,
  Building_ResourceQuantity: 700,
  Building_ResourceQuantityRequirements: 900,
  Building_ResourceYieldModifiers: 700,
  Building_RiverPlotYieldChanges: 700,
  Building_SeaResourceYieldChanges: 800,
  Building_TechAndPrereqs: 700,
  Building_ThemingBonuses: 2800,
  Building_UnitCombatFreeExperiences: 800,
  Building_UnitCombatProductionModifiers: 900,
  Building_YieldChangesPerPop: 900,
  Building_YieldChangesPerReligion: 700,
  Resource_YieldChanges: 2500,
  Resource_Flavors: 2600,
  Improvement_ResourceTypes: 4000,
  Improvement_ResourceType_Yields: 2700,
  Resource_TerrainBooleans: 2700,
  Resource_FeatureBooleans: 1400,
  Resource_FeatureTerrainBooleans: 1600,
  Resource_QuantityTypes: 900,
  UnitPromotions_CivilianUnitType: 800,
  UnitPromotions_Domains: 1300,
  UnitPromotions_Features: 1200,
  UnitPromotions_PostCombatRandomPromotion: 900,
  UnitPromotions_Terrains: 1300,
  UnitPromotions_UnitClasses: 1100,
  UnitPromotions_UnitCombatMods: 2000,
  UnitPromotions_UnitCombats: 12500,
  Policy_BuildingClassCultureChanges: 800,
  Policy_BuildingClassHappiness: 3100,
  Policy_BuildingClassProductionModifiers: 1300,
  Policy_BuildingClassTourismModifiers: 800,
  Policy_BuildingClassYieldChanges: 1500,
  Policy_BuildingClassYieldModifiers: 900,
  Policy_CapitalYieldChanges: 800,
  Policy_CapitalYieldModifiers: 700,
  Policy_CapitalYieldPerPopChanges: 700,
  Policy_CityYieldChanges: 900,
  Policy_CoastalCityYieldChanges: 700,
  Policy_Disables: 700,
  Policy_Flavors: 8600,
  Policy_FreeItems: 700,
  Policy_FreePromotions: 1000,
  Policy_FreePromotionUnitCombats: 700,
  Policy_FreeUnitClasses: 1200,
  Policy_GreatWorkYieldChanges: 700,
  Policy_HurryModifiers: 700,
  Policy_ImprovementCultureChanges: 800,
  Policy_ImprovementYieldChanges: 1200,
  Policy_SpecialistExtraYields: 700,
  Policy_TourismOnUnitCreation: 800,
  Policy_UnitCombatFreeExperiences: 700,
  Policy_UnitCombatProductionModifiers: 800,
  Policy_ValidSpecialists: 700,
  Policy_YieldModifiers: 700,
  Belief_BuildingClassFaithPurchase: 1000,
  Belief_BuildingClassHappiness: 900,
  Belief_BuildingClassTourism: 800,
  Belief_BuildingClassYieldChanges: 1400,
  Belief_CityYieldChanges: 700,
  Belief_EraFaithUnitPurchase: 900,
  Belief_FeatureYieldChanges: 800,
  Belief_HolyCityYieldChanges: 700,
  Belief_ImprovementYieldChanges: 1100,
  Belief_MaxYieldModifierPerFollower: 700,
  Belief_ResourceHappiness: 700,
  Belief_ResourceQuantityModifiers: 700,
  Belief_ResourceYieldChanges: 1400,
  Belief_TerrainYieldChanges: 800,
  Belief_YieldChangeAnySpecialist: 700,
  Belief_YieldChangeNaturalWonder: 700,
  Belief_YieldChangePerForeignCity: 700,
  Belief_YieldChangePerXForeignFollowers: 800,
  Belief_YieldChangeTradeRoute: 700,
  Belief_YieldChangeWorldWonder: 700,
  Belief_YieldModifierNaturalWonder: 700,
  GameSpeed_Turns: 1100,
  HandicapInfo_AIFreeTechs: 1000,
  HandicapInfo_FreeTechs: 700,
  HandicapInfo_Goodies: 2600,
  Project_Flavors: 900,
  Project_Prereqs: 900,
  Project_ResourceQuantityRequirements: 700,
  Era_Soundtracks: 4000,
  Era_NewEraVOs: 1800,
  Era_CitySoundscapes: 2200,
  Improvement_ValidTerrains: 2300,
  Improvement_ValidFeatures: 1000,
  Improvement_Yields: 1400,
  BuildFeatures: 4000,
  Build_TechTimeChanges: 700,
  Improvement_TechYieldChanges: 1800,
  Improvement_RiverSideYields: 700,
  Improvement_HillsYields: 700,
  Improvement_CoastalLandYields: 700,
  Improvement_AdjacentMountainYieldChanges: 800,
  Improvement_AdjacentCityYields: 700,
  Improvement_RouteYieldChanges: 700,
  Improvement_TechFreshWaterYieldChanges: 800,
  Improvement_TechNoFreshWaterYieldChanges: 800,
  Improvement_PrereqNatureYields: 700,
  Improvement_YieldPerEra: 700,
  Improvement_ValidImprovements: 800,
  Improvement_Flavors: 700,
  Technology_PrereqTechs: 5400,
  Technology_ORPrereqTechs: 700,
  Technology_FreePromotions: 700,
  Technology_DomainExtraMoves: 700,
  Policy_PrereqORPolicies: 700,
  SpecialistYields: 900,
  Terrain_Yields: 900,
  Terrain_HillsYieldChanges: 900,
  Terrain_RiverYieldChanges: 700,
  Feature_YieldChanges: 2100,
  Feature_HillsYieldChanges: 700,
  Feature_RiverYieldChanges: 700,
  Feature_TerrainBooleans: 1000,
  Trait_ImprovementYieldChanges: 1200,
  Trait_SpecialistYieldChanges: 1000,
  Trait_UnimprovedFeatureYieldChanges: 800,
  Trait_YieldChangesPerTradePartner: 800,
  Trait_FreePromotionUnitCombats: 2700,
  Trait_MovesChangeUnitCombats: 700,
  Trait_MaintenanceModifierUnitCombats: 800,
  Trait_ResourceQuantityModifiers: 900,
  Trait_YieldChanges: 700,
  Trait_YieldModifiers: 700,
  Trait_YieldChangesStrategicResources: 700,
  Trait_YieldChangesNaturalWonder: 700,
  Trait_YieldChangesIncomingTradeRoute: 700,
  Trait_ExtraYieldThresholds: 700,
  Trait_FreeResourceFirstXCities: 700,
  PolicyBranch_Disables: 700,
  Leader_Flavors: 45200,
  Leader_MajorCivApproachBiases: 12300,
  Leader_MinorCivApproachBiases: 9400,
  // A city-state's AI priorities (7,428 bytes; copied by a new one and listed by a
  // change) and its city names (3,522 bytes; listed by a change).
  MinorCivilization_Flavors: 8200,
  MinorCivilization_CityNames: 3900,
  // The lists a change to a game civilization, unique ability,
  // policy and unit shows (the game's rows each one keeps). A column of text keys is stored without the prefix most of
  // its keys share (BASE_CHILD's \`strip\`), which halves the city, spy and Great Person names.
  Unit_UniqueNames: 19100,
  Policy_PrereqPolicies: 1900,
  Trait_NoTrain: 512,
  Trait_Terrains: 512,
  Civilization_CityNames: 27100,
  Civilization_SpyNames: 8000,
  Civilization_UnitClassOverrides: 6700,
  Civilization_BuildingClassOverrides: 6800,
  Civilization_FreeBuildingClasses: 2900,
  Civilization_FreeTechs: 2700,
  Civilization_FreeUnits: 3600,
  Civilization_DisableTechs: 512,
  Civilization_Start_Along_Ocean: 700,
  Civilization_Start_Along_River: 512,
  Civilization_Start_Place_First_Along_Ocean: 512,
  Civilization_Start_Region_Priority: 900,
  Civilization_Start_Region_Avoid: 600,
  Civilization_Religions: 2800,
  Technology_Flavors: 8300,
  Technology_TradeRouteDomainExtraRange: 512,
  Leader_Traits: 2700,
  // A leader's diplomacy lines: every row of the 43 game leaders and the shared (GENERIC) ones, 49,480
  // bytes; the shared rows are read for what each situation mixes in and for the pattern clash check (schema/diplomacy.ts).
  Diplomacy_Responses: 54500,
  // A city focus's share of production (208 bytes) and AI wishes (580), the
  // road's and railroad's speed-ups (168), tile yields (183) and resources used (122, no rows).
  Process_ProductionYields: 600,
  Process_Flavors: 700,
  Route_TechMovementChanges: 600,
  Route_Yields: 600,
  Route_ResourceQuantityRequirements: 600,
  // The game's 1,345 related-page rows, shown on a change to a game encyclopedia
  // page so one can be removed, 66,321 bytes.
  Concepts_RelatedConcept: 73000,
  // The promotions each unit type can take (9,621 bytes) and the difficulty levels
  // each ruin reward is on (2,130), the game's rows by the other column (src/core/schema/listTables.ts).
  UnitCombat_Promotions: 10600,
  Goody_Handicaps: 2400,
  // A victory's lists, by VictoryType: buildings also needed (131 bytes, no rows),
  // the Science victory's spaceship parts (282) and victory-point awards (102, no rows).
  BuildingClass_VictoryThresholds: 400,
  Project_VictoryThresholds: 500,
  VictoryPointAwards: 400,
  // The computer players' lists (childTables/aiStrategies.ts); about 10% over each.
  AIEconomicStrategy_Player_Flavors: 4200, // 3,778
  AIEconomicStrategy_City_Flavors: 4500, // 4,050
  AIEconomicStrategy_PersonalityFlavorThresholdMods: 600, // 532
  AIMilitaryStrategy_Player_Flavors: 3000, // 2,728
  AIMilitaryStrategy_City_Flavors: 3700, // 3,317
  AIMilitaryStrategy_PersonalityFlavorThresholdMods: 300, // 248
  AICityStrategy_Flavors: 5200, // 4,699
  AICityStrategy_PersonalityFlavorThresholdMods: 520, // 462
  AIGrandStrategy_Flavors: 420, // 363
  AIGrandStrategy_FlavorMods: 920, // 827
  AIGrandStrategy_Yields: 450, // 399
  CitySpecialization_Flavors: 3250, // 2,926
  CitySpecialization_TargetYields: 1400, // 1,263
  MultiUnitFormation_SlotEntries: 10700, // 9,703
  SpecialUnit_ProductionTraits: 150, // 120
};

/** The whole file's cap: the sum of the budgets. */
export const BASE_ROWS_TOTAL_BUDGET = [...Object.values(BASE_MAIN_BUDGET), ...Object.values(BASE_CHILD_BUDGET)].reduce((a, b) => a + b, 0);

/**
 * Bytes (UTF-8) of each table's entry in the generated file's text: from its
 * "  Table: {" line to the next one, or to the closing "};" of its export.
 */
export function measureBaseRows(text) {
  const part = (name) => {
    const start = text.indexOf(`export const ${name}:`);
    if (start < 0) throw new Error(`baseRows.generated.ts: no ${name} export`);
    const body = text.slice(text.indexOf('\n', start) + 1, text.indexOf('\n};', start) + 1);
    const sizes = {};
    const starts = [...body.matchAll(/^ {2}([A-Za-z0-9_]+): \{$/gm)];
    starts.forEach((m, i) => {
      sizes[m[1]] = Buffer.byteLength(body.slice(m.index, starts[i + 1]?.index ?? body.length));
    });
    return sizes;
  };
  return { main: part('BASE_MAIN'), child: part('BASE_CHILD'), total: Buffer.byteLength(text) };
}

/** Plain-words problems of the generated file's text against the budgets; empty when it is within them. */
export function checkBaseRowsBudget(text) {
  const sizes = measureBaseRows(text);
  const problems = [];
  let over = 0; // what the tables over their own budgets, or without one, account for
  for (const [label, measured, budget] of [
    ['BASE_MAIN', sizes.main, BASE_MAIN_BUDGET],
    ['BASE_CHILD', sizes.child, BASE_CHILD_BUDGET],
  ]) {
    for (const [table, bytes] of Object.entries(measured)) {
      const max = budget[table];
      over += Math.max(0, bytes - (max ?? 0));
      if (max === undefined) {
        problems.push(`${label} ${table} is ${bytes} bytes and has no budget: add it to ${BUDGET_FILE} on purpose.`);
      } else if (bytes > max) {
        problems.push(`${label} ${table} is ${bytes} bytes, over its budget of ${max}: check for bloat, or raise its budget in ${BUDGET_FILE} on purpose.`);
      }
    }
    for (const table of Object.keys(budget)) {
      if (!(table in measured)) problems.push(`${label} ${table} has a budget but is no longer in the file: remove it from ${BUDGET_FILE}.`);
    }
  }
  if (sizes.total - over > BASE_ROWS_TOTAL_BUDGET) {
    problems.push(`baseRows.generated.ts is ${sizes.total} bytes, over the sum of the table budgets (${BASE_ROWS_TOTAL_BUDGET}): its text outside the tables grew; check for bloat.`);
  }
  return problems;
}
