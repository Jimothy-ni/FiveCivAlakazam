/**
 * Where each list is in the editors: per kind of new item
 * and per change area, the tab and fold of every list, in the order the
 * editor shows them. One table for the editors (they render their lists from
 * it), for "Go to" (a tab's `fields` for lists are derived from it) and for the
 * reach checks (a change area's lists, `TweakTargetInfo.childTables`, are its
 * change placement). Browser-safe data, no React.
 *
 * - A list is drawn by the one list field (ListField) unless `own` names the
 *   key of a control of the editor's own (a hook's: 'uniques'), or the table's
 *   when the control edits the list's rows in its own shape (flavours, a
 *   checklist, one choice). A change has none: its
 *   lists are drawn by the list field, in the presentation the list's spec
 *   names (ChildTableSpec `present`); a new item's since format 8.
 * - `fold`: the words of the fold that holds it. Lists naming the same fold
 *   are folded together where the first of them is. A fold the editor writes
 *   by hand around other boxes as well holds its lists the same way (the
 *   editor asks for them by the fold's words).
 * - `part`: for a list not in a fold, the part of a hand-written tab it is in
 *   (under one heading), so an editor that mixes lists with boxes can ask for
 *   the lists of each part in order.
 * - `hidden`: the list is shown but not edited (its rows in words, and why).
 * - A new item based on another keeps every other list of its kind in "What it
 *   keeps" on Basics ({@link KEEPS_KINDS}); those need no entry.
 *
 * The layout beginners know is recorded by tests/list-placement-layout.test.tsx
 * (the page as drawn).
 *
 * The change half is ./changeListPlacement.ts: ./tweaks.ts reads it while it
 * loads, so it uses only labels. The new-item half is built on first use.
 */

import { ERA_CITY_SOUND_REASON, ERA_MUSIC_REASON } from './childTables/eras';
import type { ComponentKind, TweakTarget } from '../types';
import { RARELY_USED, WORDS } from '../vocabulary';
import { TABLE_FIELDS } from './tableFields';
import { childTableSpec } from './childTables';
import { at, BY_PLACE, CHANGE, each, FRESH_WATER, type ListPlace, type PlaceMode } from './changeListPlacement';

export { KEEPS_KINDS, OTHER_LISTS, type ListPlace, type PlaceMode } from './changeListPlacement';

/** The label of a group of a table's boxes (tableFields), for a fold that holds the group and lists. */
function groupLabel(table: string, id: string): string {
  const label = TABLE_FIELDS[table]?.groups.find((g) => g.id === id)?.label;
  if (!label) throw new Error(`listPlacement.ts: ${table} has no group “${id}”`);
  return label;
}

/** The fold a list has to itself, titled by its words (a promotion's bonuses against a unit type). */
const ownFold = (tab: string) => (table: string): ListPlace => ({ table, tab, fold: childTableSpec(table)?.label ?? table });

/** Fold titles the building editor writes by hand around boxes and lists; it reads its titles from here. */
export const BUILDING_FOLDS = {
  perPop: 'More yields',
  tiles: 'Yields from worked tiles',
  enhanced: 'Extra yields after a technology',
  ai: 'Computer players',
} as const;

/** Parts of hand-written tabs (lists under one heading among boxes). */
export const PARTS = { city: 'city', specialists: 'specialists', trained: 'trained', needs: 'needs', finished: 'finished', terrains: 'terrains', features: 'features', yields: 'yields', speech: 'speech' } as const;

/** The trait goal folds of a new civilization's unique ability (tableFields/traits.ts), by goal id. */
const traitFold = (goal: string) => groupLabel('Traits', goal);

function buildNew(): Partial<Record<ComponentKind, ListPlace[]>> {
  return {
    unit: [
      { table: 'Unit_ResourceQuantityRequirements', tab: 'basics' },
      { table: 'Unit_ClassUpgrades', tab: 'basics', own: 'Unit_ClassUpgrades' },
      { table: 'Unit_FreePromotions', tab: 'abilities' },
      { table: 'Unit_YieldFromKills', tab: 'abilities' },
      { table: 'Unit_UniqueNames', tab: 'abilities' },
      { table: 'Unit_BuildingClassRequireds', tab: 'buying' },
      { table: 'Unit_Flavors', tab: 'type' },
      { table: 'Unit_AITypes', tab: 'type' },
      { table: 'Unit_Builds', tab: 'type' },
    ],
    building: [
      { table: 'Building_YieldChanges', tab: 'gives', part: PARTS.city },
      { table: 'Building_YieldModifiers', tab: 'gives', part: PARTS.city, own: 'Building_YieldModifiers' },
      { table: 'Building_YieldChangesPerPop', tab: 'gives', fold: BUILDING_FOLDS.perPop, own: 'Building_YieldChangesPerPop' },
      { table: 'Building_SeaPlotYieldChanges', tab: 'gives', fold: BUILDING_FOLDS.tiles },
      { table: 'Building_SeaResourceYieldChanges', tab: 'gives', fold: BUILDING_FOLDS.tiles, own: 'Building_SeaResourceYieldChanges' },
      { table: 'Building_ResourceYieldChanges', tab: 'gives', fold: BUILDING_FOLDS.tiles },
      { table: 'Building_TerrainYieldChanges', tab: 'gives', fold: BUILDING_FOLDS.tiles },
      { table: 'Building_FeatureYieldChanges', tab: 'gives', fold: BUILDING_FOLDS.tiles },
      { table: 'Building_SpecialistYieldChanges', tab: 'gives', part: PARTS.specialists },
      { table: 'Building_TechEnhancedYieldChanges', tab: 'gives', fold: BUILDING_FOLDS.enhanced },
      { table: 'Building_DomainFreeExperiences', tab: 'military', part: PARTS.trained, own: 'Building_DomainFreeExperiences' },
      { table: 'Building_UnitCombatProductionModifiers', tab: 'military', part: PARTS.trained },
      { table: 'Building_DomainProductionModifiers', tab: 'military', part: PARTS.trained, own: 'Building_DomainProductionModifiers' },
      { table: 'Building_ClassesNeededInCity', tab: 'where', part: PARTS.needs },
      { table: 'Building_PrereqBuildingClasses', tab: 'where', part: PARTS.needs, own: 'Building_PrereqBuildingClasses' },
      { table: 'Building_LocalResourceOrs', tab: 'where', part: PARTS.needs },
      { table: 'Building_ResourceQuantityRequirements', tab: 'where', part: PARTS.needs },
      { table: 'Building_Flavors', tab: 'where', fold: BUILDING_FOLDS.ai },
      { table: 'Building_FreeUnits', tab: 'empire', part: PARTS.finished },
    ],
    resource: [
      { table: 'Resource_QuantityTypes', tab: 'basics' },
      { table: 'Resource_YieldChanges', tab: 'gives' },
      // "Connected by": one choice; its wrapper is keyed by the table, so "Go to" lands there.
      { table: 'Improvement_ResourceTypes', tab: 'gives', own: 'Improvement_ResourceTypes' },
      { table: 'Improvement_ResourceType_Yields', tab: 'gives' },
      ...each(['Resource_TerrainBooleans', 'Resource_FeatureBooleans', 'Resource_FeatureTerrainBooleans'], at('where')),
    ],
    improvement: [
      // Where it can be built, beside "Also on hills" on Basics; its yields first on What it gives.
      { table: 'Improvement_ValidTerrains', tab: 'basics', part: PARTS.terrains },
      { table: 'Improvement_ValidFeatures', tab: 'basics', part: PARTS.features },
      { table: 'Improvement_Yields', tab: 'gives', part: PARTS.yields },
      { table: 'Improvement_TechYieldChanges', tab: 'gives', part: PARTS.yields },
      ...each(
        ['Improvement_RiverSideYields', 'Improvement_HillsYields', 'Improvement_CoastalLandYields', 'Improvement_AdjacentMountainYieldChanges', 'Improvement_AdjacentCityYields', 'Improvement_RouteYieldChanges'],
        at('gives', { fold: BY_PLACE })
      ),
      ...each(['Improvement_TechFreshWaterYieldChanges', 'Improvement_TechNoFreshWaterYieldChanges'], at('gives', { fold: FRESH_WATER })),
      ...each(['BuildFeatures', 'Build_TechTimeChanges'], at('build')),
      { table: 'Improvement_PrereqNatureYields', tab: 'rules', fold: groupLabel('Improvements', 'placement') },
      ...each(['Improvement_YieldPerEra', 'Improvement_ValidImprovements', 'Improvement_Flavors'], at('rules', { fold: groupLabel('Improvements', 'rare') })),
    ],
    technology: [
      { table: 'Technology_PrereqTechs', tab: 'basics' },
      { table: 'Technology_ORPrereqTechs', tab: 'basics' },
      ...each(['Technology_TradeRouteDomainExtraRange', 'Technology_FreePromotions', 'Technology_DomainExtraMoves'], at('unlocks')),
      { table: 'Technology_Flavors', tab: 'rare', fold: WORDS.aiWants, own: 'Technology_Flavors' },
    ],
    // Its music and sounds, in the fold with its other music settings: the spoken lines editable, the
    // music and city sounds shown with why they are not (childTables/eras.ts).
    era: [
      { table: 'Era_Soundtracks', tab: 'rare', fold: groupLabel('Eras', 'look'), hidden: ERA_MUSIC_REASON },
      { table: 'Era_NewEraVOs', tab: 'rare', fold: groupLabel('Eras', 'look') },
      { table: 'Era_CitySoundscapes', tab: 'rare', fold: groupLabel('Eras', 'look'), hidden: ERA_CITY_SOUND_REASON },
    ],
    promotion: [
      { table: 'UnitPromotions_UnitCombats', tab: 'basics', own: 'UnitPromotions_UnitCombats' },
      ...each(['UnitPromotions_UnitCombatMods', 'UnitPromotions_Domains', 'UnitPromotions_UnitClasses', 'UnitPromotions_Terrains', 'UnitPromotions_Features'], ownFold('combat')),
    ],
    policy: [
      { table: 'Policy_PrereqPolicies', tab: 'basics', own: 'Policy_PrereqPolicies' },
      { table: 'Policy_PrereqORPolicies', tab: 'basics', own: 'Policy_PrereqORPolicies' },
      { table: 'Policy_BuildingClassHappiness', tab: 'gives', fold: 'Happiness from buildings' },
      ...each(['Policy_BuildingClassYieldChanges', 'Policy_CityYieldChanges', 'Policy_CapitalYieldChanges', 'Policy_ImprovementYieldChanges'], at('gives', { fold: 'Yields from buildings and tiles' })),
      { table: 'Policy_BuildingClassProductionModifiers', tab: 'gives', fold: 'Faster production of buildings' },
      ...each(['Policy_FreeUnitClasses', 'Policy_FreePromotions'], at('gives', { fold: 'Free units and promotions' })),
      { table: 'Policy_Flavors', tab: 'rare', fold: WORDS.aiWants, own: 'Policy_Flavors' },
    ],
    belief: [
      ...each(['Belief_TerrainYieldChanges', 'Belief_FeatureYieldChanges', 'Belief_ResourceYieldChanges', 'Belief_ImprovementYieldChanges'], at('gives', { fold: 'Yields from the map' })),
      ...each(['Belief_BuildingClassYieldChanges', 'Belief_BuildingClassHappiness', 'Belief_BuildingClassTourism'], at('gives', { fold: 'Yields from buildings' })),
      ...each(['Belief_BuildingClassFaithPurchase', 'Belief_EraFaithUnitPurchase'], at('faith')),
    ],
    project: [
      { table: 'Project_Flavors', tab: 'basics', fold: WORDS.aiWants, own: 'Project_Flavors' },
      ...each(['Project_Prereqs', 'Project_ResourceQuantityRequirements'], at('who')),
    ],
    // ruins-victories-congress.md, Parts F and G: a victory's "also needs" counts and its awards.
    victory: [
      { table: 'BuildingClass_VictoryThresholds', tab: 'needs' },
      { table: 'Project_VictoryThresholds', tab: 'needs' },
      { table: 'VictoryPointAwards', tab: 'points' },
    ],
    // A city focus's share of production on Basics, its AI wishes folded under it (religions-great-works-routes.md, Part 9).
    process: [
      { table: 'Process_ProductionYields', tab: 'basics' },
      { table: 'Process_Flavors', tab: 'basics', fold: WORDS.aiWants },
    ],
    handicap: [
      { table: 'HandicapInfo_Goodies', tab: 'you', own: 'HandicapInfo_Goodies' },
      { table: 'HandicapInfo_FreeTechs', tab: 'you' },
      { table: 'HandicapInfo_AIFreeTechs', tab: 'ai' },
    ],
    gameSpeed: [{ table: 'GameSpeed_Turns', tab: 'basics', own: 'GameSpeed_Turns' }],
    cityState: [
      { table: 'MinorCivilization_CityNames', tab: 'names' },
      { table: 'MinorCivilization_Flavors', tab: 'ai' },
    ],
    // An encyclopedia page's related pages (childTables/concepts.ts).
    concept: [{ table: 'Concepts_RelatedConcept', tab: 'related' }],
    // What a leaning of every computer player leans toward (childTables/aiStrategies.ts).
    aiLeaning: [
      { table: 'AIEconomicStrategy_Player_Flavors', tab: 'basics' },
      { table: 'AIEconomicStrategy_City_Flavors', tab: 'basics' },
    ],
    // What a unit type is, and where a ruin reward is found, on Basics with its name.
    unitCombat: [{ table: 'UnitCombat_Promotions', tab: 'basics' }],
    goodyHut: [{ table: 'Goody_Handicaps', tab: 'basics' }],
    civilization: [
      ...each(
        // First three lists of its ability.
        ['Trait_ImprovementYieldChanges', 'Trait_UnimprovedFeatureYieldChanges', 'Trait_SpecialistYieldChanges', 'Trait_YieldChanges', 'Trait_YieldModifiers', 'Trait_YieldChangesStrategicResources', 'Trait_YieldChangesNaturalWonder', 'Trait_ExtraYieldThresholds', 'Trait_YieldChangesPerTradePartner'],
        at('ability', { fold: traitFold('yields') })
      ),
      ...each(['Trait_FreePromotionUnitCombats', 'Trait_MovesChangeUnitCombats', 'Trait_MaintenanceModifierUnitCombats'], at('ability', { fold: traitFold('military') })),
      { table: 'Trait_YieldChangesIncomingTradeRoute', tab: 'ability', fold: traitFold('diplomacy') },
      ...each(['Trait_ResourceQuantityModifiers', 'Trait_FreeResourceFirstXCities'], at('ability', { fold: traitFold('resources') })),
      ...each(['Trait_Terrains', 'Trait_NoTrain', 'Civilization_DisableTechs'], at('ability', { fold: traitFold('rare') })),
      { table: 'Civilization_UnitClassOverrides', tab: 'uniques', own: 'uniques' },
      { table: 'Civilization_BuildingClassOverrides', tab: 'uniques', own: 'uniques' },
      ...each(['Civilization_CityNames', 'Civilization_SpyNames'], at('cities')),
      { table: 'Civilization_Start_Along_Ocean', tab: 'start', own: 'startBias' },
      { table: 'Civilization_Start_Along_River', tab: 'start', own: 'startBias' },
      // Its kinds of land: shown by the Start bias pick, the one of the two it chose (lists since format 8).
      { table: 'Civilization_Start_Region_Priority', tab: 'start', own: 'Civilization_Start_Region_Priority' },
      { table: 'Civilization_Start_Region_Avoid', tab: 'start', own: 'Civilization_Start_Region_Avoid' },
      ...each(['Civilization_FreeBuildingClasses', 'Civilization_FreeTechs', 'Civilization_FreeUnits'], at('start')),
      { table: 'Civilization_Start_Place_First_Along_Ocean', tab: 'start', fold: RARELY_USED, own: 'Civilization_Start_Place_First_Along_Ocean' },
      { table: 'Civilization_Religions', tab: 'ai' },
      // Its leader's goals (the common ones in a grid, then the others) and attitudes, every one at 5 to start: boxes
      // of the AI behaviour tab's own folds, which edit the lists' rows (lists since format 8).
      { table: 'Leader_Flavors', tab: 'ai', own: 'Leader_Flavors' },
      { table: 'Leader_MajorCivApproachBiases', tab: 'ai', own: 'Leader_MajorCivApproachBiases' },
      { table: 'Leader_MinorCivApproachBiases', tab: 'ai', own: 'Leader_MinorCivApproachBiases' },
      // What its leader says, by situation (docs/reference/game-code/diplomacy-lines.md): words, with its others on
      // "Cities, text and speech" (a civilization has six tabs, the most an editor has).
      { table: 'Diplomacy_Responses', tab: 'cities', part: PARTS.speech },
    ],
  };
}

let NEW: Partial<Record<ComponentKind, ListPlace[]>> | undefined;

/** Every placed list of a kind (new) or a change area (change), in the order the editor shows them. */
export function listPlaces(area: string, mode: PlaceMode): readonly ListPlace[] {
  if (mode === 'change') return CHANGE[area as TweakTarget] ?? [];
  NEW ??= buildNew();
  return NEW[area as ComponentKind] ?? [];
}

/** Where one list is, if placed. */
export function listPlace(area: string, mode: PlaceMode, table: string): ListPlace | undefined {
  return listPlaces(area, mode).find((p) => p.table === table);
}

/** The lists on one tab, in order; with `part`, only those in that fold or part. */
export function listsOn(area: string, mode: PlaceMode, tab: string, part?: string): ListPlace[] {
  return listPlaces(area, mode).filter((p) => p.tab === tab && (part === undefined || (p.fold ?? p.part) === part));
}

/** The key "Go to" finds a placed list by: its own control's, else the table. */
export const placeKey = (p: ListPlace): string => p.own ?? p.table;

/** The keys of the lists on one tab (for its `fields`), with `part` as in {@link listsOn}; each once. */
export function listFieldsOn(area: string, mode: PlaceMode, tab: string, part?: string): string[] {
  return [...new Set(listsOn(area, mode, tab, part).map(placeKey))];
}

/** The tables of a kind's new items placed on a tab of their own ("What it keeps" sends Change there). */
export function placedTables(kind: ComponentKind): string[] {
  return listPlaces(kind, 'new').map((p) => p.table);
}

/** Of those, the tables "Go to" finds by the table's own key where they are placed (a list, or a control keyed by the table). */
export function placedTableKeys(kind: ComponentKind): string[] {
  return listPlaces(kind, 'new')
    .filter((p) => placeKey(p) === p.table)
    .map((p) => p.table);
}

