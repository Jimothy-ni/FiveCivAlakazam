/**
 * Where each list is in a change to the game's own, per change area: the change half of ./listPlacement.ts, kept apart because
 * ./tweaks.ts reads it while it loads (`TweakTargetInfo.childTables`), so it
 * uses nothing but labels. See ./listPlacement.ts for what a place says.
 */

import type { ComponentKind, TweakTarget } from '../types';
import { CLONED_KINDS } from './cloneCoverage';
import { fieldLabel } from './fieldLabels';

export interface ListPlace {
  /** The list's game table. */
  table: string;
  /** The editor's tab id. */
  tab: string;
  /** The words of the fold holding it, if any. */
  fold?: string | undefined;
  /** The part of a hand-written tab it is in, when the editor asks for its lists part by part. */
  part?: string | undefined;
  /** The key of the editor's own control that draws it (see the file's doc); absent: the list field. */
  own?: string | undefined;
  /** Shown, not edited: why (its rows are listed in words). */
  hidden?: string | undefined;
}

/** A new item, or a change to one of the game's own. */
export type PlaceMode = 'new' | 'change';

/** The kinds whose new items show "What it keeps" on Basics: their lists placed nowhere else are there. */
export const KEEPS_KINDS: readonly ComponentKind[] = ['unit', 'building', 'resource', ...CLONED_KINDS];

/**
 * The fold holding the lists a new item of the area's kind keeps from the item
 * it is based on ("What it keeps") and a change offers too, besides the ones
 * the area places on a goal tab of their own. It shows the lists the game's
 * row has rows in, and offers the others one at a time (the list field).
 */
export const OTHER_LISTS = 'Its other lists';

/** Where a unit's sounds are changed instead of in this list. */
export const SOUND_REASON = 'Set by its recordings: on a new unit or a change to one, import your own under “Sound when selected” and “Sound when first selected”. With none, the unit keeps the sounds it has.';

/** An improvement field label a fold reuses; one place for its words (fieldLabels.ts), so a missing one fails at load. */
function foldLabel(key: string): string {
  const label = fieldLabel('improvement', key)?.label;
  if (!label) throw new Error(`listPlacement.ts: fieldLabels has no improvement label “${key}”`);
  return label;
}

/** The improvement editor's folds, so a change to a game improvement shows its lists the same way. */
export const BY_PLACE = foldLabel('byPlace');
export const FRESH_WATER = foldLabel('freshWater');

type Entry = Omit<ListPlace, 'table'>;
export const at = (tab: string, more: Omit<Entry, 'tab'> = {}) => (table: string): ListPlace => ({ table, tab, ...more });
export const each = (tables: string[], place: (table: string) => ListPlace): ListPlace[] => tables.map(place);

/** Lists in the "Its other lists" fold, on Basics, as a new item shows what it keeps there. */
const others = (tables: string[]): ListPlace[] => each(tables, at('basics', { fold: OTHER_LISTS }));

/**
 * A change to the game's own, per area: every list is one of the area's lists
 * (`TweakTargetInfo.childTables`), drawn by the list field in the presentation
 * its spec names (`present`: a yield grid, a promotions picker, a pick list).
 * Until format 7 ten of them were the change's own add-on boxes. The tab ids
 * follow the component editors, so a change looks like the editor of the same
 * thing.
 */
export const CHANGE: Partial<Record<TweakTarget, ListPlace[]>> = {
  unit: [
    { table: 'Unit_ResourceQuantityRequirements', tab: 'basics' },
    { table: 'Unit_ClassUpgrades', tab: 'basics' },
    { table: 'Unit_FreePromotions', tab: 'abilities' },
    { table: 'Unit_YieldFromKills', tab: 'abilities' },
    // The names of a game unit, as a Great Person's (ability-and-improvement-lists.md, Unit_UniqueNames).
    { table: 'Unit_UniqueNames', tab: 'abilities' },
    { table: 'Unit_AITypes', tab: 'type' },
    { table: 'Unit_Builds', tab: 'type' },
    ...others([
      'Unit_Flavors', 'Unit_BuildingClassRequireds', 'Unit_Buildings', 'Unit_GreatPersons', 'Unit_NotAITypes', 'Unit_ProductionModifierBuildings',
      'Unit_ProductionTraits', 'Unit_TechTypes',
    ]),
  ],
  building: [
    { table: 'Building_YieldChanges', tab: 'gives' },
    { table: 'Building_SeaPlotYieldChanges', tab: 'gives' },
    { table: 'Building_ResourceYieldChanges', tab: 'gives' },
    { table: 'Building_TerrainYieldChanges', tab: 'gives' },
    { table: 'Building_SpecialistYieldChanges', tab: 'gives' },
    { table: 'Building_YieldModifiers', tab: 'gives' },
    { table: 'Building_FreeUnits', tab: 'empire' },
    { table: 'Building_LocalResourceOrs', tab: 'where' },
    { table: 'Building_ClassesNeededInCity', tab: 'where' },
    { table: 'Building_ResourceQuantityRequirements', tab: 'where' },
    ...others([
      'Building_Flavors', 'Building_TechEnhancedYieldChanges', 'Building_AreaYieldModifiers', 'Building_BuildingClassHappiness', 'Building_BuildingClassYieldChanges',
      'Building_DomainFreeExperiencePerGreatWork', 'Building_DomainFreeExperiences', 'Building_DomainProductionModifiers', 'Building_FeatureYieldChanges',
      'Building_FreeSpecialistCounts', 'Building_GlobalYieldModifiers', 'Building_HurryModifiers', 'Building_LakePlotYieldChanges', 'Building_LocalResourceAnds',
      'Building_LockedBuildingClasses', 'Building_PrereqBuildingClasses', 'Building_ResourceCultureChanges', 'Building_ResourceFaithChanges', 'Building_ResourceQuantity',
      'Building_ResourceYieldModifiers', 'Building_RiverPlotYieldChanges', 'Building_SeaResourceYieldChanges', 'Building_TechAndPrereqs', 'Building_ThemingBonuses',
      'Building_UnitCombatFreeExperiences', 'Building_UnitCombatProductionModifiers', 'Building_YieldChangesPerPop', 'Building_YieldChangesPerReligion',
    ]),
  ],
  improvement: [
    { table: 'Improvement_Yields', tab: 'gives' },
    { table: 'Improvement_TechYieldChanges', tab: 'gives' },
    ...each(
      ['Improvement_RiverSideYields', 'Improvement_HillsYields', 'Improvement_CoastalLandYields', 'Improvement_AdjacentMountainYieldChanges', 'Improvement_AdjacentCityYields', 'Improvement_RouteYieldChanges'],
      at('gives', { fold: BY_PLACE })
    ),
    { table: 'Improvement_TechFreshWaterYieldChanges', tab: 'gives', fold: FRESH_WATER },
    { table: 'Improvement_TechNoFreshWaterYieldChanges', tab: 'gives', fold: FRESH_WATER },
    { table: 'Improvement_PrereqNatureYields', tab: 'rules' },
    { table: 'Improvement_YieldPerEra', tab: 'rules' },
    { table: 'Improvement_ValidImprovements', tab: 'rules' },
    { table: 'Improvement_Flavors', tab: 'rules' },
    // Where a game improvement may be built, as a new one's editor offers it.
    { table: 'Improvement_ValidTerrains', tab: 'build' },
    { table: 'Improvement_ValidFeatures', tab: 'build' },
  ],
  resource: [
    { table: 'Resource_YieldChanges', tab: 'gives' },
    ...others(['Resource_Flavors', 'Improvement_ResourceTypes', 'Improvement_ResourceType_Yields', 'Resource_TerrainBooleans', 'Resource_FeatureBooleans', 'Resource_FeatureTerrainBooleans', 'Resource_QuantityTypes']),
  ],
  technology: [
    { table: 'Technology_PrereqTechs', tab: 'basics' },
    { table: 'Technology_ORPrereqTechs', tab: 'basics' },
    { table: 'Technology_FreePromotions', tab: 'unlocks' },
    { table: 'Technology_DomainExtraMoves', tab: 'unlocks' },
    ...others(['Technology_Flavors', 'Technology_TradeRouteDomainExtraRange']),
  ],
  policy: [
    { table: 'Policy_BuildingClassYieldChanges', tab: 'gives' },
    { table: 'Policy_PrereqPolicies', tab: 'basics' },
    { table: 'Policy_PrereqORPolicies', tab: 'basics' },
    ...others([
      'Policy_BuildingClassCultureChanges', 'Policy_BuildingClassHappiness', 'Policy_BuildingClassProductionModifiers', 'Policy_BuildingClassTourismModifiers',
      'Policy_BuildingClassYieldModifiers', 'Policy_CapitalYieldChanges', 'Policy_CapitalYieldModifiers', 'Policy_CapitalYieldPerPopChanges', 'Policy_CityYieldChanges',
      'Policy_CoastalCityYieldChanges', 'Policy_Disables', 'Policy_Flavors', 'Policy_FreeItems', 'Policy_FreePromotions', 'Policy_FreePromotionUnitCombats',
      'Policy_FreeUnitClasses', 'Policy_GreatWorkYieldChanges', 'Policy_HurryModifiers', 'Policy_ImprovementCultureChanges', 'Policy_ImprovementYieldChanges',
      'Policy_SpecialistExtraYields', 'Policy_TourismOnUnitCreation', 'Policy_UnitCombatFreeExperiences', 'Policy_UnitCombatProductionModifiers', 'Policy_ValidSpecialists',
      'Policy_YieldModifiers',
    ]),
  ],
  belief: [
    { table: 'Belief_BuildingClassYieldChanges', tab: 'gives' },
    ...others([
      'Belief_BuildingClassFaithPurchase', 'Belief_BuildingClassHappiness', 'Belief_BuildingClassTourism', 'Belief_CityYieldChanges', 'Belief_EraFaithUnitPurchase',
      'Belief_FeatureYieldChanges', 'Belief_HolyCityYieldChanges', 'Belief_ImprovementYieldChanges', 'Belief_MaxYieldModifierPerFollower', 'Belief_ResourceHappiness',
      'Belief_ResourceQuantityModifiers', 'Belief_ResourceYieldChanges', 'Belief_TerrainYieldChanges', 'Belief_YieldChangeAnySpecialist', 'Belief_YieldChangeNaturalWonder',
      'Belief_YieldChangePerForeignCity', 'Belief_YieldChangePerXForeignFollowers', 'Belief_YieldChangeTradeRoute', 'Belief_YieldChangeWorldWonder', 'Belief_YieldModifierNaturalWonder',
    ]),
  ],
  promotion: others([
    'UnitPromotions_CivilianUnitType', 'UnitPromotions_Domains', 'UnitPromotions_Features', 'UnitPromotions_PostCombatRandomPromotion', 'UnitPromotions_Terrains',
    'UnitPromotions_UnitClasses', 'UnitPromotions_UnitCombatMods', 'UnitPromotions_UnitCombats',
  ]),
  // A game era's spoken lines, in its "Music and look" fold as a new era has them (editorLayout.ts puts a list
  // placed in a part named as a group of its table into that group's fold). Its music and city sounds: tweaks.ts, hidden.
  era: [{ table: 'Era_NewEraVOs', tab: 'rare', part: 'Music and look' }],
  // The calendar on Basics, drawn as a new speed draws it (tweaks.ts listHooks): folded away, it went unseen.
  gameSpeed: [{ table: 'GameSpeed_Turns', tab: 'basics' }],
  handicap: others(['HandicapInfo_FreeTechs', 'HandicapInfo_AIFreeTechs', 'HandicapInfo_Goodies']),
  specialist: [{ table: 'SpecialistYields', tab: 'basics' }],
  // Hill and river yields, and where a feature grows (childTables/terrains.ts).
  terrain: each(['Terrain_Yields', 'Terrain_HillsYieldChanges', 'Terrain_RiverYieldChanges'], at('basics')),
  feature: [...each(['Feature_YieldChanges', 'Feature_HillsYieldChanges', 'Feature_RiverYieldChanges'], at('basics')), { table: 'Feature_TerrainBooleans', tab: 'where' }],
  // A game build action (BuildFeatures, Build_TechTimeChanges keyed by BuildType).
  build: [
    { table: 'Build_TechTimeChanges', tab: 'basics' },
    { table: 'BuildFeatures', tab: 'where' },
  ],
  trait: each(
    [
      'Trait_ImprovementYieldChanges', 'Trait_SpecialistYieldChanges', 'Trait_UnimprovedFeatureYieldChanges', 'Trait_YieldChangesPerTradePartner', 'Trait_FreePromotionUnitCombats',
      'Trait_MovesChangeUnitCombats', 'Trait_MaintenanceModifierUnitCombats', 'Trait_ResourceQuantityModifiers', 'Trait_YieldChanges', 'Trait_YieldModifiers',
      'Trait_YieldChangesStrategicResources', 'Trait_YieldChangesNaturalWonder', 'Trait_YieldChangesIncomingTradeRoute', 'Trait_ExtraYieldThresholds', 'Trait_FreeResourceFirstXCities',
      // The unique ability's lists a new civilization has that a change lacked.
      'Trait_NoTrain', 'Trait_Terrains',
    ],
    at('gives')
  ),
  // A game civilization (docs/reference/game-code/civilization-starts.md, Part 1; city-states.md, Part 2).
  // Its starting kit is the game's own rows, kept and changed like any list (startsWith applies only to a new civilization).
  civilization: [
    ...each(['Civilization_CityNames', 'Civilization_SpyNames'], at('cities')),
    ...each(['Civilization_UnitClassOverrides', 'Civilization_BuildingClassOverrides'], at('uniques')),
    ...each(
      [
        'Civilization_FreeBuildingClasses', 'Civilization_FreeTechs', 'Civilization_FreeUnits', 'Civilization_DisableTechs', 'Civilization_Start_Along_Ocean', 'Civilization_Start_Along_River',
        'Civilization_Start_Place_First_Along_Ocean', 'Civilization_Start_Region_Priority', 'Civilization_Start_Region_Avoid', 'Civilization_Religions',
      ],
      at('start')
    ),
  ],
  // A game project's lists (docs/reference/game-code/projects.md, Part 2).
  project: [
    { table: 'Project_Prereqs', tab: 'who' },
    { table: 'Project_ResourceQuantityRequirements', tab: 'who' },
    { table: 'Project_Flavors', tab: 'basics' },
  ],
  // The branches opening this one closes, written both ways (childTables/policyBranches.ts).
  policyBranch: [{ table: 'PolicyBranch_Disables', tab: 'closes' }],
  // A game city-state's city names and AI priorities (childTables/cityStates.ts).
  cityState: [
    { table: 'MinorCivilization_CityNames', tab: 'names' },
    { table: 'MinorCivilization_Flavors', tab: 'ai' },
  ],
  // The road's and railroad's lists (docs/reference/game-code/religions-great-works-routes.md, Part 8).
  route: each(['Route_TechMovementChanges', 'Route_Yields', 'Route_ResourceQuantityRequirements'], at('basics')),
  // A game city focus's (Wealth, Research) share of production and AI wishes (Part 9).
  process: [
    { table: 'Process_ProductionYields', tab: 'basics' },
    { table: 'Process_Flavors', tab: 'basics' },
  ],
  // A game encyclopedia page's related pages, written both ways (childTables/concepts.ts).
  concept: [{ table: 'Concepts_RelatedConcept', tab: 'related' }],
  // The promotions a game unit type's units can take, and the difficulty levels whose ruins give
  // a game reward (src/core/schema/listTables.ts: the game's rows seen from the other side).
  unitCombat: [{ table: 'UnitCombat_Promotions', tab: 'basics' }],
  goodyHut: [{ table: 'Goody_Handicaps', tab: 'basics' }],
  // ruins-victories-congress.md, Parts F and G: a victory's "also needs" counts and its awards.
  victory: [
    { table: 'BuildingClass_VictoryThresholds', tab: 'needs' },
    { table: 'Project_VictoryThresholds', tab: 'needs' },
    { table: 'VictoryPointAwards', tab: 'points' },
  ],
  // The computer players' tables (childTables/aiStrategies.ts; setup-lists-and-strategies.md, "How the computer plays").
  economicStrategy: [
    ...each(['AIEconomicStrategy_Player_Flavors', 'AIEconomicStrategy_City_Flavors'], at('basics')),
    { table: 'AIEconomicStrategy_PersonalityFlavorThresholdMods', tab: 'when' },
  ],
  militaryStrategy: [
    ...each(['AIMilitaryStrategy_Player_Flavors', 'AIMilitaryStrategy_City_Flavors'], at('basics')),
    { table: 'AIMilitaryStrategy_PersonalityFlavorThresholdMods', tab: 'when' },
  ],
  cityStrategy: [
    { table: 'AICityStrategy_Flavors', tab: 'basics' },
    { table: 'AICityStrategy_PersonalityFlavorThresholdMods', tab: 'when' },
  ],
  grandStrategy: each(['AIGrandStrategy_Flavors', 'AIGrandStrategy_FlavorMods', 'AIGrandStrategy_Yields'], at('basics')),
  citySpecialization: each(['CitySpecialization_Flavors', 'CitySpecialization_TargetYields'], at('basics')),
  formation: [{ table: 'MultiUnitFormation_SlotEntries', tab: 'basics' }],
  specialUnit: [{ table: 'SpecialUnit_ProductionTraits', tab: 'basics' }],
  leader: [
    // The unique abilities a game leader has (every one counts: ability-and-improvement-lists.md, InitPlayerTraits).
    { table: 'Leader_Traits', tab: 'basics' },
    ...each(['Leader_Flavors', 'Leader_MajorCivApproachBiases', 'Leader_MinorCivApproachBiases'], at('ai')),
    // What the leader says, by situation, as a new civilization's leader has it (docs/reference/game-code/diplomacy-lines.md).
    { table: 'Diplomacy_Responses', tab: 'speech' },
  ],
};


/** A change area's lists as `TweakTargetInfo.childTables` gives them. */
function changeAreaLists(area: TweakTarget): { table: string; tab: string; fold?: string }[] {
  return (CHANGE[area] ?? []).map((p) => (p.fold ? { table: p.table, tab: p.tab, fold: p.fold } : { table: p.table, tab: p.tab }));
}

/** Every change area with lists, and its lists (`TweakTargetInfo.childTables`). */
export function changeAreaListsAll(): Partial<Record<TweakTarget, { table: string; tab: string; fold?: string }[]>> {
  return Object.fromEntries((Object.keys(CHANGE) as TweakTarget[]).map((a) => [a, changeAreaLists(a)] as const).filter(([, l]) => l.length > 0));
}
