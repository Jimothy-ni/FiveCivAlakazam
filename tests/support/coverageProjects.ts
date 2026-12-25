/**
 * Coverage projects for the database-state baselines (tests/db-state-baselines.test.ts):
 * projects built to reach what the examples and golden projects barely touch, so no
 * change to the code alters what the game gets for them unnoticed.
 *
 * - {@link everyChangeAreaProject}: one change per TWEAK_TARGETS area, each
 *   setting a column, adding one list row and removing one game list row
 *   (real rows from src/core/schema/baseRows), renaming and describing where
 *   the area offers it, its other texts, its typed add-ons; and a chain of
 *   changes to the same game item (two to a unit, three to a civilization's
 *   city names, an ordered list).
 * - {@link everyKindProject}: one new item of every kind in COMPONENT_DEFS,
 *   with a few boxes set and one list row each, including a civilization with
 *   its leader and its unique unit, building and improvement, and a building
 *   only given free (freeOnly) with Great Work slots.
 *
 * Built from fixed names, so the mods are the same on every run. Every choice
 * is spelled out here rather than picked from a list at run time, so a new
 * area or kind does not silently change these projects: the test that checks
 * every area and kind is covered (db-state-baselines.test.ts) asks for it.
 */

import { COMPONENT_DEFS } from '../../src/core/registry';
import { generateMod } from '../../src/core/generate';
import { shownWords } from '../../src/core/languages';
import { componentTypeName } from '../../src/core/ids';
import {
  newBelief,
  newBuilding,
  newCityState,
  newGoodyHut,
  newAiLeaning,
  newFlavor,
  newUnitCombat,
  newCivilization,
  newConcept,
  newEra,
  newGameProject,
  newGameSpeed,
  newGreatWork,
  newReligion,
  newHandicap,
  newImprovement,
  newPolicy,
  newProcess,
  newVictory,
  newVictoryAward,
  newResolution,
  newLeagueSession,
  newLeagueName,
  newLeagueProject,
  newLeagueReward,
  newPromotion,
  newResource,
  newTechnology,
  newTweak,
  newUnit,
} from '../../src/core/factory';
import { BASE_CHILD } from '../../src/core/schema/baseRows.generated';
import { baseChildRows } from '../../src/core/schema/baseRows';
import { childRowKey, childTableSpec, sameChildKey } from '../../src/core/schema/childTables';
import { takesPluralName } from '../../src/core/pluralName';
import type { ChildRow, ChildRowsEdit, ModComponent, ModProject, TweakComponent, TweakTarget } from '../../src/core/types';
import { flagEdit, flavourEdit, freeUnitsEdit, keyedYieldEdit, namesEdit, neededEdit, oneEdit, pickEdit, weightEdit, yieldEdit } from './lists';
import { type BasedRowComponent, type NewKind, helpTextColumn, isTweak, kindOf, withAsset, withText } from '../../src/core/types';
import { areaWritesWords } from './writesWords';
import { withChangeHelp, withChangeName } from './changeTexts';
import { otherModListItem, withNeededModRule, withOtherModRule } from './otherMod';
import { markedProject } from './ownFiles';

/**
 * One list edit on a game item: remove its first row of `table` and add a row
 * another item of the game has whose key this one lacks (the first such, in
 * the base data's order). Both are real base rows.
 */
export function swapOneListRow(table: string, parentType: string): ChildRowsEdit {
  const spec = childTableSpec(table);
  if (!spec) throw new Error(`no child-table spec for ${table}`);
  const own = baseChildRows(table, parentType);
  if (own.length === 0) throw new Error(`${parentType} has no ${table} rows to remove`);
  for (const other of Object.keys(BASE_CHILD[table]?.rows ?? {})) {
    if (other === parentType) continue;
    for (const row of baseChildRows(table, other)) {
      const key = childRowKey(spec, row);
      if (!own.some((o) => sameChildKey(spec, o, key))) return { added: [{ ...row } as ChildRow], removed: [childRowKey(spec, own[0]!)] };
    }
  }
  throw new Error(`no other item's ${table} row to add to ${parentType}`);
}

function change(target: TweakTarget, targetType: string, name: string, fill: (t: TweakComponent) => void = () => {}): TweakComponent {
  const t = newTweak(name);
  t.area = target;
  t.row = { existing: targetType };
  fill(t);
  return t;
}

/** The change areas, with what each change does. */
function areaChanges(): TweakComponent[] {
  return [
    change('unit', 'UNIT_WARRIOR', 'Warrior changes', (t) => {
      t.columns = { Combat: 9 };
      t.texts = withChangeName(t, 'Brave');
      t.texts = withChangeHelp(t, 'A stronger first soldier.');
      t.texts = { ...t.texts, Strategy: 'Use it early.', Civilopedia: 'The first soldiers.' };
      t.lists = {
        Unit_Flavors: swapOneListRow('Unit_Flavors', 'UNIT_WARRIOR'),
        Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SHOCK_1' }] },
        Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }] },
      };
    }),
    change('building', 'BUILDING_LIBRARY', 'Library changes', (t) => {
      t.columns = { Cost: 80 };
      t.texts = withChangeName(t, 'Reading Room');
      t.texts = withChangeHelp(t, 'More science.');
      t.texts = { ...t.texts, Strategy: 'Build it first.', Civilopedia: 'Rooms of books.' };
      // The lists that were a change's add-ons in older formats.
      t.lists = {
        Building_Flavors: swapOneListRow('Building_Flavors', 'BUILDING_LIBRARY'),
        Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 2 }] },
        Building_FreeUnits: { added: [{ UnitType: 'UNIT_WORKER', NumUnits: 1 }] },
        Building_ResourceYieldChanges: { added: [{ ResourceType: 'RESOURCE_DYE', YieldType: 'YIELD_SCIENCE', Yield: 1 }] },
        Building_TerrainYieldChanges: { added: [{ TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_SCIENCE', Yield: 1 }] },
        Building_SeaPlotYieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 1 }] },
        Building_SpecialistYieldChanges: { added: [{ SpecialistType: 'SPECIALIST_SCIENTIST', YieldType: 'YIELD_GOLD', Yield: 1 }] },
        Building_LocalResourceOrs: { added: [{ ResourceType: 'RESOURCE_DYE' }] },
        Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MONUMENT' }] },
      };
    }),
    change('technology', 'TECH_POTTERY', 'Pottery changes', (t) => {
      t.columns = { Cost: 40 };
      t.texts = withChangeName(t, 'Clay Working');
      t.texts = withChangeHelp(t, 'Pots and kilns.');
      t.texts = { ...t.texts, Civilopedia: 'Clay, shaped and fired.' };
      t.lists = { Technology_Flavors: swapOneListRow('Technology_Flavors', 'TECH_POTTERY') };
    }),
    change('policy', 'POLICY_LEGALISM', 'Legalism changes', (t) => {
      t.columns = { GreatPeopleRateModifier: 10 };
      t.texts = withChangeName(t, 'Rule of Law');
      t.texts = withChangeHelp(t, 'Laws for all.');
      t.texts = { ...t.texts, Civilopedia: 'Written laws.' };
      t.lists = { Policy_Flavors: swapOneListRow('Policy_Flavors', 'POLICY_LEGALISM') };
    }),
    change('belief', 'BELIEF_GODDESS_HUNT', 'Goddess of the Hunt changes', (t) => {
      t.columns = { HappinessPerCity: 1 };
      t.texts = withChangeName(t, 'Spirit of the Hunt');
      t.texts = withChangeHelp(t, 'Camps give more.');
      t.lists = { Belief_ImprovementYieldChanges: swapOneListRow('Belief_ImprovementYieldChanges', 'BELIEF_GODDESS_HUNT') };
    }),
    change('resource', 'RESOURCE_SILK', 'Silk changes', (t) => {
      t.columns = { Happiness: 5 };
      t.texts = withChangeName(t, 'Fine Silk');
      t.texts = withChangeHelp(t, 'Very fine.');
      t.texts = { ...t.texts, Civilopedia: 'Thread from moths.' };
      t.lists = { Resource_YieldChanges: swapOneListRow('Resource_YieldChanges', 'RESOURCE_SILK') };
    }),
    change('improvement', 'IMPROVEMENT_FARM', 'Farm changes', (t) => {
      t.columns = { DefenseModifier: 10 };
      t.texts = withChangeName(t, 'Field');
      t.texts = withChangeHelp(t, 'Grows food.');
      t.texts = { ...t.texts, Civilopedia: 'Ploughed land.' };
      t.lists = { Improvement_Yields: swapOneListRow('Improvement_Yields', 'IMPROVEMENT_FARM') };
    }),
    change('terrain', 'TERRAIN_TUNDRA', 'Tundra changes', (t) => {
      t.columns = { Defense: 10 };
      t.texts = withChangeName(t, 'Cold Plains');
      t.lists = { Terrain_Yields: swapOneListRow('Terrain_Yields', 'TERRAIN_TUNDRA') };
    }),
    change('feature', 'FEATURE_FOREST', 'Forest changes', (t) => {
      t.columns = { Movement: 3 };
      t.texts = withChangeName(t, 'Woods');
      t.texts = withChangeHelp(t, 'Slow going.');
      t.lists = { Feature_YieldChanges: swapOneListRow('Feature_YieldChanges', 'FEATURE_FOREST') };
    }),
    change('build', 'BUILD_FARM', 'Build farm changes', (t) => {
      t.columns = { Time: 600 };
      t.texts = withChangeName(t, 'Plough a field');
      t.texts = withChangeHelp(t, 'Makes a field.');
      t.lists = { BuildFeatures: swapOneListRow('BuildFeatures', 'BUILD_FARM') };
    }),
    change('specialist', 'SPECIALIST_SCIENTIST', 'Scientist changes', (t) => {
      t.columns = { GreatPeopleRateChange: 4 };
      t.texts = withChangeName(t, 'Scholar');
      t.texts = withChangeHelp(t, 'Thinks hard.');
      t.lists = { SpecialistYields: swapOneListRow('SpecialistYields', 'SPECIALIST_SCIENTIST') };
    }),
    change('promotion', 'PROMOTION_DRILL_1', 'Drill I changes', (t) => {
      t.columns = { CombatPercent: 5 };
      t.texts = withChangeName(t, 'Training I');
      t.texts = withChangeHelp(t, 'Better in rough land.');
      t.lists = { UnitPromotions_UnitCombats: swapOneListRow('UnitPromotions_UnitCombats', 'PROMOTION_DRILL_1') };
    }),
    change('trait', 'TRAIT_GREAT_EXPANSE', 'Great Expanse changes', (t) => {
      t.columns = { GreatGeneralRateModifier: 60 };
      t.texts = withChangeName(t, 'Vast Lands');
      t.texts = withChangeHelp(t, 'Bigger cities, more generals.');
      t.lists = { Trait_FreePromotionUnitCombats: swapOneListRow('Trait_FreePromotionUnitCombats', 'TRAIT_GREAT_EXPANSE') };
    }),
    change('leader', 'LEADER_WASHINGTON', 'Washington changes', (t) => {
      t.columns = { Boldness: 7 };
      t.texts = withChangeName(t, 'George');
      t.lists = { Leader_Traits: swapOneListRow('Leader_Traits', 'LEADER_WASHINGTON') };
    }),
    change('era', 'ERA_ANCIENT', 'Ancient era changes', (t) => {
      t.columns = { ResearchPercent: 90 };
      t.texts = withChangeName(t, 'Stone Age');
    }),
    change('gameSpeed', 'GAMESPEED_QUICK', 'Quick speed changes', (t) => {
      t.columns = { GrowthPercent: 60 };
      t.texts = withChangeName(t, 'Brisk');
      t.texts = withChangeHelp(t, 'A shorter game.');
      // A placed list: its first step removed and a step of a length it has not got added after its last.
      t.lists = { GameSpeed_Turns: { removed: [{ Place: 1 }], added: [{ Place: 9, MonthIncrement: 6, TurnsPerIncrement: 30 }] } };
    }),
    change('handicap', 'HANDICAP_PRINCE', 'Prince changes', (t) => {
      t.columns = { HappinessDefault: 10 };
      t.texts = withChangeName(t, 'Noble');
      t.texts = withChangeHelp(t, 'The middle level.');
      t.lists = { HandicapInfo_Goodies: swapOneListRow('HandicapInfo_Goodies', 'HANDICAP_PRINCE') };
    }),
    change('project', 'PROJECT_MANHATTAN_PROJECT', 'Manhattan Project changes', (t) => {
      t.columns = { Cost: 1600 };
      t.texts = withChangeName(t, 'Atom Project');
      t.texts = withChangeHelp(t, 'Nukes for all.');
      t.texts = { ...t.texts, Civilopedia: 'A secret project.' };
      t.lists = { Project_Flavors: swapOneListRow('Project_Flavors', 'PROJECT_MANHATTAN_PROJECT') };
    }),
    change('policyBranch', 'POLICY_BRANCH_TRADITION', 'Tradition changes', (t) => {
      t.columns = { AIDelayNoScience: 1 };
      t.texts = withChangeName(t, 'Heritage');
      t.texts = withChangeHelp(t, 'Strong capitals.');
      // The game has no PolicyBranch_Disables rows to remove: the change only adds one.
      t.lists = { PolicyBranch_Disables: { added: [{ PolicyBranchDisable: 'POLICY_BRANCH_PATRONAGE' }] } };
    }),
    change('cityState', 'MINOR_CIV_GENEVA', 'Geneva changes', (t) => {
      t.columns = { MinorCivTrait: 'MINOR_TRAIT_MILITARISTIC' };
      t.texts = withChangeName(t, 'Genf');
      t.texts = { ...t.texts, Adjective: 'Genfer', Civilopedia: 'A lake city.' };
      t.lists = { MinorCivilization_Flavors: swapOneListRow('MinorCivilization_Flavors', 'MINOR_CIV_GENEVA') };
    }),
    // The road, and a game city focus.
    change('route', 'ROUTE_ROAD', 'Road changes', (t) => {
      t.columns = { Movement: 20, GoldMaintenance: 2, FlatMovement: 15, AdvancedStartCost: 10 };
      t.texts = withChangeName(t, 'Highway');
      t.lists = {
        Route_TechMovementChanges: { removed: [{ TechType: 'TECH_MACHINERY' }], added: [{ TechType: 'TECH_ENGINEERING', MovementChange: -5 }] },
        Route_Yields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] },
        Route_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 1 }] },
      };
    }),
    change('process', 'PROCESS_RESEARCH', 'Research changes', (t) => {
      t.columns = { TechPrereq: 'TECH_PHILOSOPHY' };
      t.texts = withChangeName(t, 'Study');
      t.texts = withChangeHelp(t, 'Turns production into science.');
      t.lists = { Process_ProductionYields: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 30 }] }, Process_Flavors: swapOneListRow('Process_Flavors', 'PROCESS_RESEARCH') };
    }),
    // A game encyclopedia page moved to another section (nothing is placed against it), with
    // new words in paragraphs, another advisor and a related page swapped (written both ways).
    change('concept', 'CONCEPT_CITIES', 'Cities page changes', (t) => {
      t.columns = { CivilopediaHeaderType: 'HEADER_ADVISORS', Advisor: 'SCIENCE', InsertBefore: 'CONCEPT_ADVISORS_TURNINGOFF' };
      t.texts = withChangeName(t, 'Towns');
      t.texts = withChangeHelp(t, 'Towns are where it starts.\n\nFound them near rivers.');
      t.lists = { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_HAPPINESS' }], removed: [{ RelatedConcept: 'CONCEPT_BUILDINGS' }] } };
    }),
    // An end-of-game rank, keyed by its name's text key: a new score kept in order, and its
    // name and quote rewritten under the game's own keys.
    change('historicRanking', 'TXT_KEY_DQ_LEADER_NAME_2', 'Rank 2 changes', (t) => {
      t.columns = { LeaderScore: 2300 };
      t.texts = withChangeName(t, 'Queen of the Deep');
      t.texts = withChangeHelp(t, 'The sea remembers you.');
    }),
    // The screen controls: new words, keys, a button's place and picture, a pointer, a graph's name.
    change('command', 'COMMAND_UPGRADE', 'Upgrade button changes', (t) => {
      t.columns = { HotKey: 'KB_Y', ShiftDown: 1, OrderPriority: 160, ConfirmCommand: 1, IconAtlas: 'UNIT_ACTION_ATLAS', IconIndex: 5 };
      t.texts = withChangeName(t, 'Refit');
      t.texts = withChangeHelp(t, 'Refits the unit.');
      t.texts = { ...t.texts, DisabledHelp: 'Not here.' };
    }),
    change('interfaceMode', 'INTERFACEMODE_ATTACK', 'Attack order changes', (t) => {
      t.columns = { CursorType: 'CURSOR_GO_TO', HotKeyAlt: 'KB_K', Visible: 0 };
      t.texts = withChangeName(t, 'Strike');
    }),
    change('control', 'CONTROL_QUICK_SAVE', 'Quick save changes', (t) => {
      t.columns = { HotKey: 'KB_F6', CtrlDown: 1, HotKeyPriority: 2 };
      t.texts = withChangeHelp(t, 'Saves at once.');
    }),
    change('replayGraph', 'REPLAYDATASET_SCORE', 'Score graph changes', (t) => {
      t.texts = withChangeName(t, 'Points');
    }),
    // A game combat type, ruin reward and natural wonder's placement.
    change('unitCombat', 'UNITCOMBAT_MOUNTED', 'Mounted changes', (t) => {
      t.texts = withChangeName(t, 'Riders');
      t.lists = { UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_MORALE' }] } };
    }),
    change('goodyHut', 'GOODY_HIGH_GOLD', 'A lot of gold changes', (t) => {
      t.columns = { Gold: 150, NumGoldRandRolls: 0 };
      t.texts = withChangeName(t, 'A hoard');
      t.texts = withChangeHelp(t, 'The ruins hold 150 Gold!');
      t.lists = { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_KING' }] } };
    }),
    change('naturalWonder', 'FEATURE_FUJI', 'Mt. Fuji changes', (t) => {
      t.columns = { OccurrenceFrequency: 5, CoreTileCanBeAnyTerrainType: 0, CoreTileCanBeGrass: 1, CoreTileCanBeDesert: 1 };
    }),
    // The game's fixed lists and setup tables, changed (never new).
    change('yield', 'YIELD_PRODUCTION', 'Production changes', (t) => {
      t.columns = { HillsChange: 1, MinCity: 2, CityChange: 1, PopulationChangeDivisor: 4, PopulationChangeOffset: 2, GoldenAgeYieldMod: 25, LakeChange: 1, MountainChange: 1 };
      t.texts = withChangeName(t, 'Industry');
    }),
    change('yield', 'YIELD_GOLD', 'Gold changes', (t) => {
      t.columns = { GoldenAgeYield: 2, GoldenAgeYieldThreshold: 2 };
    }),
    change('unitAction', 'MISSION_FORTIFY', 'Fortify changes', (t) => {
      t.columns = { OrderPriority: 150, Sound: 0, Visible: 1, HotKey: 'KB_J', CtrlDown: 1, IconAtlas: 'UNIT_ACTION_ATLAS', IconIndex: 5 };
      t.texts = withChangeName(t, 'Dig in');
      t.texts = withChangeHelp(t, 'The unit digs in for defence.');
      t.texts = { ...t.texts, DisabledHelp: 'It cannot dig in here.' };
    }),
    change('automation', 'AUTOMATE_EXPLORE', 'Explore changes', (t) => {
      t.columns = { OrderPriority: 5, Visible: 1 };
      t.texts = withChangeName(t, 'Scout ahead');
      t.texts = withChangeHelp(t, 'The unit explores by itself.');
      t.texts = { ...t.texts, DisabledHelp: 'Nothing left to explore.' };
    }),
    change('worldSize', 'WORLDSIZE_STANDARD', 'Standard changes', (t) => {
      t.columns = {
        DefaultPlayers: 10, DefaultMinorCivs: 12, MaxActiveReligions: 6, ResearchPercent: 100, NumCitiesUnhappinessPercent: 90, NumCitiesPolicyCostMod: 8,
        NumCitiesTechCostMod: 4, FogTilesPerBarbarianCamp: 40, GridWidth: 84, GridHeight: 54, FeatureGrainChange: 1, TargetNumCities: 6, EstimatedNumCities: 60,
        BuildingClassPrereqModifier: 40, MaxConscriptModifier: 30,
      };
      t.texts = withChangeName(t, 'Normal');
      t.texts = withChangeHelp(t, 'A map for eight players.');
    }),
    change('gameOption', 'GAMEOPTION_NO_SCIENCE', 'No Science changes', (t) => {
      t.columns = { Visible: 1, Default: 0, SupportsSinglePlayer: 1, SupportsMultiplayer: 0 };
      t.texts = withChangeName(t, 'No research');
      t.texts = withChangeHelp(t, 'Nobody researches technologies.');
    }),
    change('turnTimer', 'TURNTIMER_FAST', 'Turn timer changes', (t) => {
      t.columns = { BaseTime: 40, CityResource: 6, UnitResource: 2 };
    }),
    change('month', 'MONTH_MAY', 'May changes', (t) => {
      t.texts = withChangeName(t, 'Maia');
    }),
    change('lakeRiver', 'FEATURE_RIVER', 'River page changes', (t) => {
      t.texts = withChangeName(t, 'Rivers');
      t.texts = { ...t.texts, Civilopedia: 'Water that flows to the sea.' };
    }),
    // A game victory, resolution, special session, congress name, World Congress project and
    // reward, and a World Congress project's city focus.
    change('victory', 'VICTORY_SPACE_RACE', 'Science victory changes', (t) => {
      t.columns = { PopulationPercentLead: 5, VictoryBackground: 'Victory_Cultural.dds', Audio: 'AS2D_VICTORY_SPEECH_CULTURE_VICTORY' };
      t.texts = withChangeName(t, 'Star Victory');
      t.texts = { ...t.texts, VictoryStatement: 'To the stars!' };
      t.lists = {
        BuildingClass_VictoryThresholds: { added: [{ BuildingClassType: 'BUILDINGCLASS_HUBBLE', Threshold: 1 }] },
        Project_VictoryThresholds: { removed: [{ ProjectType: 'PROJECT_SS_ENGINE' }], added: [{ ProjectType: 'PROJECT_SS_ENGINE', Threshold: 1, MinThreshold: 1 }] },
      };
    }),
    change('resolution', 'RESOLUTION_STANDING_ARMY_TAX', 'Standing Army Tax changes', (t) => {
      t.columns = { UnitMaintenanceGoldPercent: 50, QuorumPercent: 20, TechPrereqAnyMember: 'TECH_RIFLING' };
      t.texts = withChangeName(t, 'Army Levy');
    }),
    change('leagueSession', 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', 'World Congress Founded changes', (t) => {
      t.columns = { TurnsBetweenSessions: 20, CivDelegates: 2, HostDelegates: 2, SessionSplashImage: 'WonderConceptUN.dds' };
      t.texts = withChangeHelp(t, 'The world meets.');
    }),
    change('leagueName', 'LEAGUE_NAME_COUNCIL', 'Council name changes', (t) => {
      t.texts = withChangeName(t, '[number] Moot of [city]');
    }),
    change('leagueProject', 'LEAGUE_PROJECT_WORLD_FAIR', 'World’s Fair changes', (t) => {
      t.columns = { CostPerPlayer: 400, RewardTier3: 'LEAGUE_PROJECT_REWARD_WORLD_GAMES_3', ProjectSplashImage: 'International_Games_939x614.dds' };
      t.assets = { projectSplash: 'pic1' };
    }),
    change('leagueReward', 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_1', 'Exhibitor changes', (t) => {
      t.columns = { GoldenAgePoints: 600, Happiness: 1 };
      t.texts = withChangeHelp(t, '600 golden age points and +1 Happiness.');
    }),
    // A Great Work slot's pictures and tooltips, a kind of city-state's pictures and heading, an
    // influence level's backdrop, marker and own bar (written to the side the level fills).
    change('greatWorkSlot', 'GREAT_WORK_SLOT_MUSIC', 'Music slot changes', (t) => {
      t.columns = { EmptyIcon: 'GreatWorks_Book_Empty.dds' };
      t.texts = { ...t.texts, SlotsToolTipText: 'Music slots: [number]', EmptyToolTipText: 'A silent stage' };
      t.assets = { slotFilled: 'pic1' };
    }),
    change('cityStateKind', 'MINOR_TRAIT_MERCANTILE', 'Mercantile kind changes', (t) => {
      t.columns = { TraitTitleIcon: 'CityStatePopupTop300.dds' };
      t.texts = withChangeName(t, 'Trading City-States');
      t.assets = { kindIcon: 'pic1', kindBackground: 'pic1' };
    }),
    change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_AFRAID', 'Afraid level changes', (t) => {
      t.columns = { StatusIcon: 'CityStateMeterRed32.dds', StatusMeterIconAtlasIndex: 2 };
      t.assets = { statusBar: 'pic1' };
    }),
    change('process', 'PROCESS_WORLD_GAMES', 'International Games focus changes', (t) => {
      t.lists = { Process_Flavors: swapOneListRow('Process_Flavors', 'PROCESS_WORLD_GAMES') };
    }),
    // How the computer players behave. A strategy's lists, timing and advice; a victory plan's
    // pull, leanings and city roles; a city role's goals and yields; a battle move's place; an army's places (written whole,
    // by place); a carried unit kind's rule and production bonus.
    change('economicStrategy', 'ECONOMICAISTRATEGY_LOSING_MONEY', 'Losing money changes', (t) => {
      t.columns = { WeightThreshold: 0, CheckTriggerTurnCount: 3, TechPrereq: 'TECH_CURRENCY', Advisor: 'ECONOMIC', AdvisorCounselImportance: 4 };
      t.texts = { ...t.texts, AdvisorCounsel: 'Our treasury is shrinking.' };
      t.lists = {
        AIEconomicStrategy_Player_Flavors: { added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: 40 }] },
        AIEconomicStrategy_City_Flavors: swapOneListRow('AIEconomicStrategy_City_Flavors', 'ECONOMICAISTRATEGY_LOSING_MONEY'),
      };
    }),
    change('militaryStrategy', 'MILITARYAISTRATEGY_ERADICATE_BARBARIANS', 'Clearing barbarians changes', (t) => {
      t.columns = { WeightThreshold: 150, UpdateCitySpecializations: 1, FirstTurnExecuted: 10 };
      t.lists = { AIMilitaryStrategy_PersonalityFlavorThresholdMods: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: -4 }] } };
    }),
    change('cityStrategy', 'AICITYSTRATEGY_RIVER_CITY', 'River city changes', (t) => {
      t.columns = { Permanent: 1, NoMinorCivs: 1 };
      t.lists = { AICityStrategy_Flavors: { added: [{ FlavorType: 'FLAVOR_GROWTH', Flavor: 10 }] } };
    }),
    change('grandStrategy', 'AIGRANDSTRATEGY_CULTURE', 'Culture plan changes', (t) => {
      t.lists = {
        AIGrandStrategy_Flavors: { added: [{ FlavorType: 'FLAVOR_CULTURE', Flavor: 14 }] },
        AIGrandStrategy_FlavorMods: { added: [{ FlavorType: 'FLAVOR_WONDER', Flavor: 4 }], removed: [{ FlavorType: 'FLAVOR_EXPANSION' }] },
        AIGrandStrategy_Yields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 50 }] },
      };
    }),
    change('citySpecialization', 'CITYSPECIALIZATION_SCIENCE', 'Science city changes', (t) => {
      t.columns = { IsOperationUnitProvider: 1 };
      t.lists = {
        CitySpecialization_Flavors: { added: [{ FlavorType: 'FLAVOR_SCIENCE', Flavor: 60 }] },
        CitySpecialization_TargetYields: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 150 }] },
      };
    }),
    change('movementRate', 'BIPED__2', 'Quicker foot soldiers', (t) => {
      t.columns = { TotalTime: 0.9 };
    }),
    change('tacticalMove', 'TACTICAL_PILLAGE', 'Pillage move changes', (t) => {
      t.columns = { Priority: 5, OperationsCanRecruit: 1 };
    }),
    change('formation', 'MUFORMATION_EARLY_RUSH', 'Early rush changes', (t) => {
      t.columns = { RequiresNavalUnitConsistency: 1 };
      t.lists = {
        MultiUnitFormation_SlotEntries: {
          removed: [{ Place: 2 }],
          added: [{ Place: 3, PrimaryUnitType: 'UNITAI_FAST_ATTACK', SecondaryUnitType: 'UNITAI_ATTACK', MultiUnitPositionType: 'MUPOSITION_FRONT_LINE', RequiredSlot: 1 }],
        },
      };
    }),
    change('specialUnit', 'SPECIALUNIT_MISSILE', 'Missile kind changes', (t) => {
      t.columns = { CityLoad: 0 };
      t.lists = { SpecialUnit_ProductionTraits: { added: [{ TraitType: 'TRAIT_FIGHT_WELL_DAMAGED', Trait: 25 }] } };
    }),
    change('defines', '', 'Global rule changes', (t) => {
      t.columns = { EMBARKED_UNIT_MOVEMENT: 3, MIN_CITY_RANGE: 4 };
    }),
    // Keyboard shortcuts as one feature: a game build's and a game promotion's keys.
    change('build', 'BUILD_CAMP', 'Camp keys', (t) => {
      t.columns = { HotKey: 'KB_J', AltDown: 1, HotKeyPriority: 1, HotKeyAlt: 'KB_NUMPAD9', OrderPriority: 99 };
    }),
    change('promotion', 'PROMOTION_SENTRY', 'Sentry keys', (t) => {
      t.columns = { HotKey: 'KB_Z', CtrlDown: 1, HotKeyPriority: 1 };
    }),
    // A rule the game sets after loading, pointed at another difficulty level.
    change('postDefine', 'MINOR_CIV_HANDICAP', 'City-state difficulty changes', (t) => {
      t.columns = { Key: 'HANDICAP_KING' };
    }),
  ];
}

/**
 * The change chain: changes to one game item, written in the project's order,
 * each starting from what the earlier ones leave (childTables changesBefore,
 * gameRowsAfterChanges). Two changes to the Warrior set a column each (the
 * second also sets the first one's column again); three changes to America
 * touch its city names, an ordered list (the first is the capital).
 */
function chainChanges(): TweakComponent[] {
  return [
    change('unit', 'UNIT_WARRIOR', 'Warrior, second change', (t) => {
      t.columns = { Combat: 10, Moves: 3 };
    }),
    change('civilization', 'CIVILIZATION_AMERICA', 'America changes', (t) => {
      t.columns = { ArtStyleType: 'ARTSTYLE_GRECO_ROMAN', ArtStyleSuffix: '_MED', ArtStylePrefix: 'MEDITERRANEAN' };
      t.ext.gameplayRules = [{ kind: 'contact', id: 'welcome', amount: 12 }];
      t.texts = withChangeName(t, 'Columbia');
      t.texts = { ...t.texts, Description: 'Columbian Republic', Adjective: 'Columbian', DawnOfManQuote: 'A new land.' };
      t.lists = {
        Civilization_CityNames: { added: [{ CityName: 'Springwell' }], removed: [{ CityName: 'TXT_KEY_CITY_NAME_BOSTON' }] },
        Civilization_FreeTechs: swapOneListRow('Civilization_FreeTechs', 'CIVILIZATION_AMERICA'),
      };
    }),
    change('civilization', 'CIVILIZATION_AMERICA', 'America, second change', (t) => {
      t.lists = {
        Civilization_CityNames: {
          added: [{ CityName: 'Shellbrook' }],
          removed: [{ CityName: 'Springwell' }],
          order: [{ CityName: 'Shellbrook' }],
        },
      };
    }),
    change('civilization', 'CIVILIZATION_AMERICA', 'America, third change', (t) => {
      t.lists = { Civilization_CityNames: { added: [{ CityName: 'Oakenville' }] } };
    }),
    // A name an earlier change added, added again: the later row replaces the earlier, stored under
    // the earlier change's own text key, so the database holds it once, with this change's text.
    change('civilization', 'CIVILIZATION_AMERICA', 'America, fourth change', (t) => {
      t.lists = { Civilization_CityNames: { added: [{ CityName: 'Oakenville' }] } };
    }),
  ];
}

/** One change per change area (TWEAK_TARGETS), then the change chain. */
export function everyChangeAreaProject(): ModProject {
  const project = markedProject('Every Change Area', 'Coverage');
  // The picture a change to the World's Fair imports (the export runs with art off).
  project.assets.push({ id: 'pic1', fileName: 'pic1.png', originalName: 'fair.png', width: 939, height: 614 });
  project.components.push(...areaChanges(), ...chainChanges());
  return project;
}

/** One new item of every component kind (COMPONENT_DEFS), each with a few boxes set and a list row. */
export function everyKindProject(): ModProject {
  const project = markedProject('Every Kind', 'Coverage');

  const civ = newCivilization('Avalon');
  civ.texts = withText(civ.texts, 'Adjective', 'Avalonian');
  civ.ext.leader.name = 'Morgana';
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Avalon', 'Glaston', 'Ynys']) };
  civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Gwen']) };
  civ.ext.leader.columns = { ...civ.ext.leader.columns, Boldness: 8 };
  civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_SCIENCE: 8 }) };
  civ.ext.ability = { ...civ.ext.ability, name: 'Isle of Apples', texts: { Description: 'More food.' }, columns: { WonderProductionModifier: 15 } };
  civ.lists = { ...civ.lists, Civilization_Start_Along_Ocean: flagEdit('StartAlongOcean', true) };
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_CELTS';
  civ.ext.borrowSceneFromLeader = 'LEADER_BOUDICCA';

  const unit = newUnit('Apple Guard');
  unit.row = { ...unit.row, new: 'UNIT_SPEARMAN' };
  unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  unit.columns = { ...unit.columns, Combat: 12 };
  unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_SHOCK_1']) };
  const building = newBuilding('Orchard Hall');
  building.row = { ...building.row, new: 'BUILDING_GRANARY' };
  building.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  building.columns = { ...building.columns, Cost: 50 };
  building.lists = { ...building.lists, Building_YieldChanges: yieldEdit({ YIELD_FOOD: 3 }) };
  const improvement = newImprovement('Orchard');
  improvement.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  improvement.lists = { ...improvement.lists, Improvement_Yields: yieldEdit({ YIELD_FOOD: 1, YIELD_GOLD: 1 }) };
  improvement.columns = { ...improvement.columns, PillageGold: 15 };

  const gallery = newBuilding('Lost Gallery');
  gallery.row = { ...gallery.row, new: 'BUILDING_AMPHITHEATER' };
  gallery.ext.availability = { mode: 'freeOnly' };
  gallery.columns = { ...gallery.columns, GreatWorkSlotType: 'GREAT_WORK_SLOT_ART_ARTIFACT' };
  gallery.columns = { ...gallery.columns, GreatWorkCount: 2 };

  const resource = newResource('Moonstone');
  resource.row = { ...resource.row, new: 'RESOURCE_GEMS' };
  resource.columns = { ...resource.columns, Happiness: 5 };
  resource.lists = { Resource_YieldChanges: yieldEdit({ YIELD_GOLD: 2 }) };

  const tech = newTechnology('Orcharding');
  tech.columns = { ...tech.columns, Cost: 60 };

  const era = newEra('Myth Era');
  era.columns = { ...era.columns, ResearchPercent: 120 }; // an era has no lists of its own

  const promotion = newPromotion('Apple Vigour');
  promotion.columns = { CombatPercent: 10 };
  promotion.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE' }] } };

  const policy = newPolicy('Harvest Law');
  policy.columns = { ...policy.columns, CulturePerCity: 1 };
  policy.lists = { Policy_Flavors: { added: [{ FlavorType: 'FLAVOR_GROWTH', Flavor: 6 }] } };

  const belief = newBelief('Apple Rites');
  belief.columns = { HappinessPerCity: 1 };
  belief.lists = { Belief_CityYieldChanges: { added: [{ YieldType: 'YIELD_FAITH', Yield: 1 }] } };

  const speed = newGameSpeed('Leisurely');
  speed.row = { new: 'GAMESPEED_MARATHON' };
  speed.columns = { GrowthPercent: 200 };
  speed.lists = { GameSpeed_Turns: { added: [{ Place: 7, MonthIncrement: 12, TurnsPerIncrement: 10 }] } };

  const handicap = newHandicap('Gentle');
  handicap.row = { new: 'HANDICAP_SETTLER' };
  handicap.columns = { HappinessDefault: 12 };
  handicap.lists = { HandicapInfo_FreeTechs: { added: [{ TechType: 'TECH_POTTERY' }] } };

  const gameProject = newGameProject('Great Orchard');
  gameProject.columns = { Cost: 900 };

  const cityState = newCityState('Lyonesse');
  cityState.texts = withText(cityState.texts, 'Adjective', 'Lyonessian');
  cityState.columns = { MinorCivTrait: 'MINOR_TRAIT_MARITIME' };
  cityState.lists = { MinorCivilization_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: 8 }] } };

  // A city focus turning production into food.
  const focus = newProcess('Harvest Focus');
  focus.columns = { TechPrereq: 'TECH_POTTERY' };
  focus.lists = { Process_ProductionYields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 20 }], removed: [{ YieldType: 'YIELD_GOLD' }] } };

  const page = newConcept('Orchard Lore');
  page.texts = withText(page.texts, 'Summary', 'Apples grow here.');
  page.lists = { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_FOUNDING_CITIES' }] } };

  // A combat type taking one more promotion than Gunpowder, and a faith reward on Prince only.
  const unitCombat = newUnitCombat('Mercenaries');
  unitCombat.row = { new: 'UNITCOMBAT_GUN' };
  unitCombat.lists = { UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_MORALE' }] } };

  const goodyHut = newGoodyHut('Forty Faith');
  goodyHut.row = { new: 'GOODY_GOLD' };
  goodyHut.columns = { Gold: 0, NumGoldRandRolls: 0, Faith: 40 };
  goodyHut.texts = withText(goodyHut.texts, 'Description', 'The ruins hold 40 Faith!');
  goodyHut.lists = { Goody_Handicaps: { removed: baseChildRows('Goody_Handicaps', 'GOODY_GOLD').filter((r) => r.HandicapType !== 'HANDICAP_PRINCE').map((r) => ({ HandicapType: r.HandicapType! })) } };

  // A leaning of every computer player and city-state, from Writing until Printing Press.
  const leaning = newAiLeaning('Wonder fever');
  leaning.ext = { who: 'everyone' };
  leaning.columns = { TechPrereq: 'TECH_WRITING', TechObsolete: 'TECH_PRINTING_PRESS', FirstTurnExecuted: 5, Advisor: 'SCIENCE', AdvisorCounselImportance: 3 };
  leaning.texts = withText(leaning.texts, 'AdvisorCounsel', 'Every nation is building wonders.');
  // A goal of this mod's own, which the leaning leans towards.
  const goal = newFlavor('Apple orchards');
  leaning.lists = {
    AIEconomicStrategy_Player_Flavors: { added: [{ FlavorType: 'FLAVOR_WONDER', Flavor: 6 }, { FlavorType: 'FLAVOR_EXPANSION', Flavor: -2 }, { FlavorType: 'FLAVOR_APPLE_ORCHARDS', Flavor: 4 }] },
    AIEconomicStrategy_City_Flavors: { added: [{ FlavorType: 'FLAVOR_WONDER', Flavor: 6 }] },
  };

  const tweak = newTweak('Settler changes');
  tweak.row = { existing: 'UNIT_SETTLER' };
  tweak.columns = { Moves: 3 };
  tweak.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SHOCK_1' }] } };

  // A writing found only by archaeologists, which needs nothing else to reach a game.
  const work = newGreatWork('Tablet of Avalon');
  work.texts = withText(work.texts, 'Quote', 'Here the apples never fail.');
  work.columns = { ...work.columns, ArchaeologyOnly: 1 };

  // A religion, with its text (its symbol is a placeholder here).
  const faith = newReligion('Way of Avalon');
  faith.texts = withText(faith.texts, 'Civilopedia', 'The faith of the isle.');

  // A victory, an award, a resolution, a special session, a congress name, a World Congress
  // project with its own reward, and a reward.
  const victory = newVictory('Avalon Victory');
  victory.columns = { PopulationPercentLead: 20 };
  victory.texts = withText(victory.texts, 'VictoryStatement', 'Avalon rises!');
  const award = newVictoryAward('Ten Cities of Avalon');
  award.columns = { NumVictoryPoints: 5, NumCities: 10 };
  const resolution = newResolution('Avalon Accord');
  resolution.columns = { CulturePerWonder: 0, GoldPerTurn: 2 };
  const session = newLeagueSession('Avalon Summit');
  session.columns = { ...session.columns, CivDelegates: 5 };
  const congressName = newLeagueName('[number] Moot of [city]');
  const reward = newLeagueReward('Apples for All');
  reward.columns = { GoldenAgePoints: 0, Happiness: 2 };
  const leagueProject = newLeagueProject('Isle Games');
  leagueProject.columns = { CostPerPlayer: 300, RewardTier3: 'LEAGUE_REWARD_APPLES_FOR_ALL' };

  // Rows of a list another mod makes, with the rule naming that mod.
  withOtherModRule(project);
  const otherRows = otherModListItem();

  const all: ModComponent[] = [civ, unit, building, improvement, gallery, resource, tech, era, promotion, policy, belief, speed, handicap, gameProject, cityState, work, faith, page, unitCombat, goodyHut, leaning, goal, otherRows, tweak, focus, victory, award, resolution, session, congressName, reward, leagueProject];
  for (const kind of Object.keys(COMPONENT_DEFS)) if (!all.some((c) => kindOf(c) === kind)) throw new Error(`everyKindProject has no ${kind}`);
  tweak.texts = withChangeName(tweak, 'Homesteader');
  project.components.push(...all);
  // Every kind's words in another language: the first text each item writes, in French (a
  // feminine plural starting with a vowel sound) and German; the change renames the Settler and translates that.
  const g = generateMod(project);
  for (const c of all) {
    // An AI goal and rows of another mod's list write no words (writesWords.ts).
    if (!isTweak(c) && !areaWritesWords(c.area as NewKind, 'new')) continue;
    const w = g.writtenTexts!.find((t) => t.owner === c.id && !t.derived && t.text.trim() !== '');
    if (!w) throw new Error(`everyKindProject: ${c.name} writes no text`);
    const of = shownWords(w.text, w.shape);
    c.translations = [{ key: w.key!, of, words: { fr_FR: `${of} (fr)`, de_DE: `${of} (de)` }, gender: { fr_FR: 'feminine' }, plural: { fr_FR: true }, article: { fr_FR: 'vowel' } }];
  }
  return project;
}

/**
 * Every typed field of the hand-typed kinds set to something other than its
 * default, so each one's rows are pinned (the field walk in
 * db-state-baselines.test.ts fails for a field no baseline project sets).
 * Also: two new eras (their order is their ID order), child rows and extra
 * columns on every hand-typed kind, cloned kinds removing an inherited row and
 * ordering a list, a change clearing a promotion's prerequisites, and an
 * imported icon (the export runs with art off: the database rows an icon
 * gives are written, the image is not converted).
 */
export function everyTypedFieldProject(): ModProject {
  const project = markedProject('Every Typed Field', 'Coverage');
  project.assets.push({ id: 'icon1', fileName: 'icon1.png', originalName: 'icon.png', width: 256, height: 256 });

  const civ = newCivilization('Hyperborea');
  civ.texts = withText(civ.texts, 'Adjective', 'Hyperborean');
  civ.texts = withText(civ.texts, 'Description', 'Hyperborean Realm');
  civ.ext.leader.name = 'Boreas';
  civ.ext.leader.columns = {
    VictoryCompetitiveness: 9, WonderCompetitiveness: 2, MinorCivCompetitiveness: 3, Boldness: 8, DiploBalance: 4, WarmongerHate: 9,
    DenounceWillingness: 2, DoFWillingness: 8, Loyalty: 9, Neediness: 2, Forgiveness: 8, Chattiness: 9, Meanness: 1,
  };
  civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_SCIENCE: 9, FLAVOR_OFFENSE: 2 }) };
  civ.lists = { ...civ.lists, Leader_MajorCivApproachBiases: weightEdit('MajorCivApproachType', { MAJOR_CIV_APPROACH_WAR: 2, MAJOR_CIV_APPROACH_FRIENDLY: 8 }) };
  civ.lists = { ...civ.lists, Leader_MinorCivApproachBiases: weightEdit('MinorCivApproachType', { MINOR_CIV_APPROACH_BULLY: 1, MINOR_CIV_APPROACH_PROTECTIVE: 9 }) };
  // Only one start bias counts in the game (the first): a river start here, the coast in everyKindProject.
  civ.lists = { ...civ.lists, Civilization_Start_Along_River: flagEdit('StartAlongRiver', true) };
  civ.lists = { ...civ.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_TUNDRA']) };
  civ.lists = { ...civ.lists, Civilization_Start_Region_Avoid: pickEdit('RegionType', ['REGION_JUNGLE']) };
  civ.lists = { ...civ.lists, Civilization_Religions: oneEdit('ReligionType', 'RELIGION_TAOISM') };
  civ.columns = { ...civ.columns, ArtStyleType: 'ARTSTYLE_ASIAN', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' };
  civ.ext.primaryColor = { r: 200, g: 220, b: 255 };
  civ.ext.secondaryColor = { r: 20, g: 40, b: 90 };
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Thule', 'Ultima', 'Borea']) };
  civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Aquilo', 'Skadi']) };
  civ.texts = withText(civ.texts, 'DawnOfManQuote', 'Beyond the north wind.');
  civ.texts = withText(civ.texts, 'Civilopedia', 'A land past the north wind.');
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_RUSSIA';
  civ.ext.borrowSceneFromLeader = 'LEADER_CATHERINE';
  civ.assets = withAsset(civ.assets, 'icon', 'icon1');
  civ.assets = withAsset(civ.assets, 'alphaIcon', 'icon1');
  civ.ext.leader.assets = withAsset(civ.ext.leader.assets, 'icon', 'icon1');
  civ.assets = withAsset(civ.assets, 'dawnOfMan', 'icon1');
  civ.ext.ability = {
    ...civ.ext.ability,
    name: 'North Wind',
    texts: { Description: 'Hardy people.' },
    columns: { WonderProductionModifier: 10, FreeBuilding: 'BUILDING_MONUMENT', FreeUnit: 'UNITCLASS_WORKER', FreeUnitPrereqTech: 'TECH_POTTERY' },
  };
  civ.lists = {
    ...civ.lists,
    Trait_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_FARM', YieldType: 'YIELD_GOLD', Yield: 1 }] },
    Trait_UnimprovedFeatureYieldChanges: { added: [{ FeatureType: 'FEATURE_FOREST', YieldType: 'YIELD_FAITH', Yield: 1 }] },
    Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_SHOCK_1' }] },
    Trait_SpecialistYieldChanges: { added: [{ SpecialistType: 'SPECIALIST_ENGINEER', YieldType: 'YIELD_GOLD', Yield: 1 }] },
    Trait_Terrains: { added: [{ TerrainType: 'TERRAIN_TUNDRA', StrategicResourceQuantityModifier: 100 }] },
    Civilization_FreeTechs: { added: [{ TechType: 'TECH_MINING' }] },
  };
  civ.columns = { ...civ.columns, SoundtrackTag: 'Russia' };

  const unit = newUnit('Frost Archer');
  unit.row = { ...unit.row, new: 'UNIT_COMPOSITE_BOWMAN' };
  unit.row = { ...unit.row, noCopiedEffects: true };
  unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  unit.columns = { ...unit.columns, Combat: 8 };
  unit.columns = { ...unit.columns, RangedCombat: 13 };
  unit.columns = { ...unit.columns, Moves: 3 };
  unit.columns = { ...unit.columns, Cost: 70 };
  unit.columns = { ...unit.columns, PrereqTech: 'TECH_CONSTRUCTION' };
  unit.columns = { ...unit.columns, ObsoleteTech: 'TECH_GUNPOWDER' };
  unit.texts = withText(unit.texts, helpTextColumn(unit.area), 'A fast archer.');
  unit.texts = withText(unit.texts, 'Strategy', 'Shoot first.');
  unit.texts = withText(unit.texts, 'Civilopedia', 'Archers of the north.');
  unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_DRILL_1']) };
  unit.lists = { ...unit.lists, Unit_YieldFromKills: yieldEdit({ YIELD_CULTURE: 3 }) };
  unit.lists = { ...unit.lists, Unit_Flavors: flavourEdit({ FLAVOR_RANGED: 9 }) };
  unit.assets = withAsset(unit.assets, 'icon', 'icon1');
  unit.lists = {
    ...unit.lists,
    Unit_AITypes: { added: [{ UnitAIType: 'UNITAI_DEFENSE' }] },
    // A list of words: pins their text keys on a new unit.
    Unit_UniqueNames: { added: [{ UniqueName: 'Snowfoot' }, { UniqueName: 'Iceheart' }] },
  };
  unit.columns = { ...unit.columns, BaseSightRange: 3 };

  const building = newBuilding('Ice Hall');
  building.row = { ...building.row, new: 'BUILDING_HEROIC_EPIC' };
  building.row = { ...building.row, noCopiedEffects: true };
  building.ext.availability = { mode: 'national' };
  building.columns = { ...building.columns, Cost: 150 };
  building.columns = { ...building.columns, GoldMaintenance: 2 };
  building.columns = { ...building.columns, PrereqTech: 'TECH_PHILOSOPHY' };
  building.columns = { ...building.columns, River: 1 };
  building.columns = { ...building.columns, Water: 0 };
  building.lists = { ...building.lists, Building_LocalResourceOrs: pickEdit('ResourceType', ['RESOURCE_IRON', 'RESOURCE_HORSE']) };
  building.lists = { ...building.lists, Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_BARRACKS']) };
  building.lists = { ...building.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 2 }) };
  building.lists = { ...building.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_IRON', yieldType: 'YIELD_PRODUCTION', amount: 1 }]) };
  building.lists = { ...building.lists, Building_TerrainYieldChanges: keyedYieldEdit('TerrainType', 'terrainType', [{ terrainType: 'TERRAIN_SNOW', yieldType: 'YIELD_FAITH', amount: 1 }]) };
  building.lists = { ...building.lists, Building_SeaPlotYieldChanges: yieldEdit({ YIELD_FOOD: 1 }) };
  building.lists = { ...building.lists, Building_SpecialistYieldChanges: keyedYieldEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_ARTIST', yieldType: 'YIELD_GOLD', amount: 1 }]) };
  building.columns = { ...building.columns, SpecialistType: 'SPECIALIST_ARTIST' };
  building.columns = { ...building.columns, SpecialistCount: 1 };
  building.columns = { ...building.columns, GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE' };
  building.columns = { ...building.columns, GreatWorkCount: 1 };
  building.columns = { ...building.columns, EnhancedYieldTech: 'TECH_ACOUSTICS' };
  building.lists = { ...building.lists, Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_CULTURE: 1 }) };
  building.lists = { ...building.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_SCOUT', count: 1 }]) };
  building.columns = { ...building.columns, FreeBuilding: 'BUILDINGCLASS_WALLS' };
  building.lists = { ...building.lists, Building_Flavors: flavourEdit({ FLAVOR_CULTURE: 7 }) };
  building.texts = withText(building.texts, helpTextColumn(building.area), 'A hall of ice.');
  building.texts = withText(building.texts, 'Strategy', 'Build it on a river.');
  building.texts = withText(building.texts, 'Civilopedia', 'Halls carved from ice.');
  building.texts = withText(building.texts, 'Quote', '"Cold endures." - Boreas');
  building.assets = withAsset(building.assets, 'icon', 'icon1');
  building.lists = { ...building.lists, Building_YieldModifiers: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 10 }] } };
  building.columns = { ...building.columns, Happiness: 1 };

  const improvement = newImprovement('Ice Well');
  improvement.row = { ...improvement.row, new: 'IMPROVEMENT_MINE' };
  improvement.ext.availability = { mode: 'everyone' };
  improvement.ext.builderUnits = ['UNIT_WORKER', 'UNIT_WORKBOAT'];
  improvement.ext.prereqTech = 'TECH_MINING';
  improvement.lists = { ...improvement.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_TUNDRA', 'TERRAIN_SNOW']) };
  improvement.lists = { ...improvement.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
  improvement.ext.resourceTypes = ['RESOURCE_IRON'];
  improvement.columns = { ...improvement.columns, HillsMakesValid: 1 };
  improvement.lists = { ...improvement.lists, Improvement_Yields: yieldEdit({ YIELD_PRODUCTION: 1 }) };
  improvement.lists = { ...improvement.lists, Improvement_TechYieldChanges: keyedYieldEdit('TechType', 'techType', [{ techType: 'TECH_ENGINEERING', yieldType: 'YIELD_PRODUCTION', amount: 1 }]) };
  improvement.ext.resourceYields = [{ resourceType: 'RESOURCE_IRON', yieldType: 'YIELD_GOLD', amount: 1 }];
  improvement.columns = { ...improvement.columns, PillageGold: 20 };
  improvement.ext.buildTime = 500;
  improvement.ext.buildGoldCost = 30;
  improvement.ext.buildGoldPerImprovement = 5;
  improvement.ext.buildWhileEmbarked = true;
  improvement.ext.buildStyle = 'worker';
  improvement.texts = withText(improvement.texts, helpTextColumn(improvement.area), 'Water from ice.');
  improvement.texts = withText(improvement.texts, 'Civilopedia', 'Wells cut in the ice.');
  improvement.assets = withAsset(improvement.assets, 'icon', 'icon1');
  improvement.lists = { ...improvement.lists, Improvement_Flavors: { added: [{ FlavorType: 'FLAVOR_TILE_IMPROVEMENT', Flavor: 6 }] } };
  improvement.columns = { ...improvement.columns, DefenseModifier: 15 };

  const resource = newResource('Ice Crystal');
  resource.row = { ...resource.row, new: 'RESOURCE_SILVER' };
  resource.row = { ...resource.row, noCopiedEffects: true };
  resource.columns = { ...resource.columns, ResourceClassType: 'RESOURCECLASS_LUXURY' };
  resource.columns = { ...resource.columns, Happiness: 4 };
  resource.texts = withText(resource.texts, helpTextColumn(resource.area), 'Shines.');
  resource.texts = withText(resource.texts, 'Civilopedia', 'Crystals from the far north.');
  resource.assets = withAsset(resource.assets, 'icon', 'icon1');
  resource.lists = { Resource_TerrainBooleans: { added: [{ TerrainType: 'TERRAIN_SNOW' }] }, Resource_YieldChanges: yieldEdit({ YIELD_GOLD: 1 }) };
  resource.columns = { ...resource.columns, AITradeModifier: 20 };

  const tech = newTechnology('Ice Lore');
  tech.columns = { ...tech.columns, Cost: 70 };
  tech.columns = { ...tech.columns, GridX: 1 };
  tech.columns = { ...tech.columns, GridY: 9 };
  tech.lists = { ...tech.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_AGRICULTURE']) };
  tech.ext.leadsTo = ['TECH_PHILOSOPHY'];
  tech.texts = withText(tech.texts, helpTextColumn(tech.area), 'Learn the ice.');
  tech.texts = withText(tech.texts, 'Quote', '"Ice speaks." - Boreas');
  tech.texts = withText(tech.texts, 'Civilopedia', 'Lore of ice.');
  tech.assets = withAsset(tech.assets, 'icon', 'icon1');
  tech.lists = { ...tech.lists, Technology_Flavors: { added: [{ FlavorType: 'FLAVOR_SCIENCE', Flavor: 5 }] } };
  tech.columns = { ...tech.columns, FirstFreeTechs: 0 };

  // Two new eras: their place in the game is their IDs' order (see civ5dbState idOrder).
  const eraOne = newEra('Frost Era');
  eraOne.row = { ...eraOne.row, new: 'ERA_MODERN' };
  eraOne.columns = { ...eraOne.columns, ResearchPercent: 150 };
  eraOne.lists = { Era_NewEraVOs: { added: [{ VOScript: 'AS2D_ERA_SPEECH_MODERN_ERA01' }] } };
  eraOne.columns = { ...eraOne.columns, StartingGold: 50 };
  const eraTwo = newEra('Thaw Era');

  // Cloned kinds: an inherited row removed, and a list put in order.
  const promotion = newPromotion('Snow Walker');
  promotion.row = { ...promotion.row, new: 'PROMOTION_DRILL_1' };
  promotion.columns = { CombatPercent: 5 };
  promotion.ext.noPrereqOr = true;
  promotion.lists = { UnitPromotions_UnitCombats: { removed: [{ UnitCombatType: 'UNITCOMBAT_MOUNTED' }] } };
  const cityState = newCityState('Thule Port');
  cityState.texts = withText(cityState.texts, 'Adjective', 'Thulean');
  cityState.lists = { MinorCivilization_CityNames: { added: [{ CityName: 'Far Thule' }], order: [{ CityName: 'Far Thule' }] } };

  // Every cloned kind once more, with its other boxes: a non-default base, words, an icon, no copied effects.
  const words = <T extends BasedRowComponent>(c: T, help: string): T => {
    c.texts = withText(c.texts, helpTextColumn(c.area), help);
    c.texts = withText(c.texts, 'Civilopedia', `${help} In the north.`);
    c.assets = withAsset(c.assets, 'icon', 'icon1');
    c.row = { ...c.row, noCopiedEffects: true };
    return c;
  };
  words(promotion, 'Walks on snow.');
  words(cityState, 'A northern port.');
  cityState.row = { ...cityState.row, new: 'MINOR_CIV_GENEVA' };
  const policy = words(newPolicy('Frost Law'), 'Laws of winter.');
  policy.row = { ...policy.row, new: 'POLICY_REPRESENTATION' };
  policy.columns = { GridX: 4, GridY: 3, CulturePerCity: 1 };
  const belief = words(newBelief('Frost Spirit'), 'Winter faith.');
  belief.row = { ...belief.row, new: 'BELIEF_GOD_SEA' };
  const speed = words(newGameSpeed('Glacial'), 'A very long game.');
  speed.row = { ...speed.row, new: 'GAMESPEED_EPIC' };
  const handicap = words(newHandicap('Blizzard'), 'A harder game.');
  handicap.row = { ...handicap.row, new: 'HANDICAP_EMPEROR' };
  const gameProject = words(newGameProject('Ice Dome'), 'A dome of ice.');
  gameProject.row = { ...gameProject.row, new: 'PROJECT_MANHATTAN_PROJECT' };
  gameProject.lists = { Project_Flavors: { removed: [{ FlavorType: 'FLAVOR_NUKE' }] } };

  // A city focus on Research, with its help, an icon and none of Research's share of production.
  const focus = newProcess('Frost Focus');
  focus.row = { new: 'PROCESS_RESEARCH', noCopiedEffects: true };
  focus.texts = withText(focus.texts, 'Help', 'Turns production into gold.');
  focus.assets = withAsset(focus.assets, 'icon', 'icon1');
  focus.lists = { Process_ProductionYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 15 }] } };

  // An encyclopedia page with every box: another section, a place before a game page there, an advisor, text in
  // paragraphs and a related page of this mod (written in SQL, after both pages).
  const lore = newConcept('Thaw Lore');
  lore.columns = { CivilopediaHeaderType: 'HEADER_TERRAIN', InsertBefore: 'CONCEPT_TERRAIN_HILLS', Advisor: 'SCIENCE' };
  lore.texts = withText(lore.texts, 'Summary', 'Snow melts.\nRivers rise.\n\nThen spring.');
  const loreTwo = newConcept('Frost Lore');
  loreTwo.lists = { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_THAW_LORE' }] } };

  const noPrereq = newTweak('Drill II changes');
  noPrereq.area = 'promotion';
  noPrereq.row = { existing: 'PROMOTION_DRILL_2' };
  noPrereq.ext.noPrereqOr = true;

  // Each kind based on another game row than its default, with its texts, lists and icon.
  const victory = newVictory('Cultural Ascendancy');
  victory.row = { new: 'VICTORY_CULTURAL' };
  victory.texts = withText(victory.texts, 'VictoryStatement', 'Culture wins!');
  victory.lists = { VictoryPointAwards: { added: [{ Place: 1, VictoryPoints: 3 }] } };
  victory.columns = { WinsGame: 0, TargetScore: 1 };
  const award = newVictoryAward('Great City');
  award.columns = { NumVictoryPoints: 2, CityPopulation: 15 };
  const resolution = newResolution('Luxury Tariff');
  resolution.row = { new: 'RESOLUTION_BAN_LUXURY_HAPPINESS' };
  resolution.texts = withText(resolution.texts, 'Help', 'Every member gets the chosen luxury.');
  resolution.columns = { NoResourceHappiness: 0, ResourceQuantity: 1 };
  const session = newLeagueSession('Late Session');
  session.row = { new: 'LEAGUE_SPECIAL_SESSION_LEADERSHIP_COUNCIL' };
  session.columns = { EraTrigger: 'ERA_FUTURE', RecurringProposal: 'RESOLUTION_DIPLOMATIC_VICTORY' };
  session.texts = withText(session.texts, 'Help', 'A late session.');
  session.assets = withAsset(session.assets, 'sessionSplash', 'icon1');
  const congressName = newLeagueName('[city] Assembly, session [number]');
  congressName.row = { new: 'LEAGUE_NAME_COUNCIL' };
  const reward = newLeagueReward('Tourist Boom');
  reward.row = { new: 'LEAGUE_PROJECT_REWARD_WORLD_GAMES_3' };
  reward.texts = withText(reward.texts, 'Help', 'More tourism for 20 turns.');
  const leagueProject = newLeagueProject('Space Elevator');
  leagueProject.row = { new: 'LEAGUE_PROJECT_INTERNATIONAL_SPACE_STATION' };
  leagueProject.texts = withText(leagueProject.texts, 'Help', 'The elevator is finished.');
  leagueProject.assets = withAsset(withAsset(leagueProject.assets, 'icon', 'icon1'), 'projectSplash', 'icon1');
  const endsGame = newTweak('Future Tech ends the game');
  endsGame.area = 'technology';
  endsGame.row = { existing: 'TECH_FUTURE_TECH' };
  endsGame.columns = { EndsGame: 1 };

  project.components.push(civ, unit, building, improvement, resource, tech, eraOne, eraTwo, promotion, cityState, policy, belief, speed, handicap, gameProject, lore, loreTwo, noPrereq, focus);
  project.components.push(victory, award, resolution, session, congressName, reward, leagueProject, endsGame);
  // Keyboard shortcuts: a new improvement whose build has keys and its own place among
  // the buttons. Last, so the rows before it keep their numbers.
  const mill = newImprovement('Snow Mill');
  mill.row = { ...mill.row, new: 'IMPROVEMENT_FARM' };
  mill.ext.buildKeys = { HotKey: 'KB_J', ShiftDown: 1, HotKeyPriority: 1, HotKeyAlt: 'KB_NUMPAD7', CtrlDownAlt: 1, OrderPriority: 99 };

  project.components.push(mill);

  // Settings a mod this one needs adds to its own kinds' rows: on the national wonder's kind
  // and a new unit's own kind, written after them; the database checks run with that mod's columns there
  // (support/civ5dbState.ts projectDatabaseState).
  withNeededModRule(project);
  building.ext.classColumns = { FixtureReward: 1 };
  const runner = newUnit('Ice Runner');
  runner.row = { ...runner.row, new: 'UNIT_SCOUT' };
  runner.ext.availability = { mode: 'everyone' };
  runner.ext.classColumns = { FixtureRank: 2 };
  project.components.push(runner);
  for (const c of project.components) if (!isTweak(c) && takesPluralName(c.area)) c.namePlural = true;
  return project;
}

/**
 * Typed fields whose meaning is not a plain value: a yield set to 0
 * and keyed yields at 0 (they remove the copied rows), a flavour of 0 (written
 * as 0), a resource class with no happiness of its own (the class's), an extra
 * column over a typed field (the extra column wins), an only-given-free
 * building whose base holds Great Works (its count kept), and a new item copied
 * from a game row this mod also changes (the copy starts from the changed row).
 */
export function typedEdgeCasesProject(): ModProject {
  const project = markedProject('Typed Edge Cases', 'Coverage');
  const granary = newBuilding('Empty Granary');
  granary.row = { ...granary.row, new: 'BUILDING_GRANARY' };
  granary.lists = { ...granary.lists, Building_YieldChanges: yieldEdit({ YIELD_FOOD: 0 }) };
  granary.lists = { ...granary.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_FOOD', amount: 0 }]) };
  const theatre = newBuilding('Gift Theatre');
  theatre.row = { ...theatre.row, new: 'BUILDING_AMPHITHEATER' };
  theatre.ext.availability = { mode: 'freeOnly' };
  const calm = newUnit('Calm Warrior');
  calm.row = { ...calm.row, new: 'UNIT_WARRIOR' };
  calm.lists = { ...calm.lists, Unit_Flavors: flavourEdit({ FLAVOR_OFFENSE: 0 }) };
  calm.columns = { ...calm.columns, Combat: 20 };
  calm.columns = { ...calm.columns, Combat: 30 };
  const salt = newResource('Common Silk');
  salt.row = { ...salt.row, new: 'RESOURCE_SILK' };
  salt.columns = { ...salt.columns, ResourceClassType: 'RESOURCECLASS_BONUS' };
  delete salt.columns.Happiness;
  const strong = change('unit', 'UNIT_WARRIOR', 'Strong Warriors', (t) => (t.columns = { Combat: 99 }));
  const brute = newUnit('Bruiser');
  brute.row = { ...brute.row, new: 'UNIT_WARRIOR' };
  project.components.push(strong, granary, theatre, calm, salt, brute);
  return project;
}

/**
 * docs/reference/game-code/religions-great-works-routes.md: a Great Work of every kind 5CAM makes, each
 * brought into a game a different way. A writing carried by a name added to the game's Great Writer (a change), music
 * carried by a name of this mod's own Great Musician, an artifact of the Industrial era dug up at battles with ranged
 * attacks, a painting with its own picture carried by a name added to the game's Great Artist, and a wonder that gives
 * the writing free in a writing slot, at the cap of four slots.
 */
export function greatWorksProject(): ModProject {
  const project = markedProject('Great Works', 'Coverage');
  const saga = newGreatWork('Saga of the Fens');
  saga.texts = withText(saga.texts, 'Quote', 'The water rose, and the people rose with it.');
  const song = newGreatWork('Reed Song');
  song.columns = { GreatWorkClassType: 'GREAT_WORK_MUSIC' };
  const shard = newGreatWork('Rifle Shard');
  shard.columns = { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_BATTLE_RANGED', EraType: 'ERA_INDUSTRIAL' };
  const writer = change('unit', 'UNIT_WRITER', 'Great Writer changes', (t) => (t.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Aelfric of the Fens', GreatWorkType: 'GREAT_WORK_SAGA_OF_THE_FENS' }] } }));
  const piper = newUnit('Fen Piper');
  piper.row = { ...piper.row, new: 'UNIT_MUSICIAN' };
  piper.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Wulfric the Piper', GreatWorkType: 'GREAT_WORK_REED_SONG' }] } };
  const hall = newBuilding('Hall of Sagas');
  hall.row = { ...hall.row, new: 'BUILDING_GREAT_LIBRARY' };
  hall.ext.availability = { mode: 'wonder' };
  hall.columns = { FreeGreatWork: 'GREAT_WORK_SAGA_OF_THE_FENS', GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE', GreatWorkCount: 4 };
  const dusk = newGreatWork('Fen at Dusk');
  dusk.columns = { GreatWorkClassType: 'GREAT_WORK_ART' };
  dusk.assets = { image: 'dusk' };
  project.assets.push({ id: 'dusk', fileName: 'dusk.png', originalName: 'fen-at-dusk.png', width: 600, height: 800 });
  const artist = change('unit', 'UNIT_ARTIST', 'Great Artist changes', (t) => (t.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Hild of the Marsh', GreatWorkType: 'GREAT_WORK_FEN_AT_DUSK' }] } }));
  // A new religion with its own symbol.
  const fens = newReligion('Way of the Fens');
  fens.texts = withText(fens.texts, 'Civilopedia', 'The reeds remember.');
  fens.assets = { icon: 'fens' };
  project.assets.push({ id: 'fens', fileName: 'fens.png', originalName: 'fens.png', width: 256, height: 256 });
  project.components.push(saga, song, shard, writer, piper, hall, dusk, artist, fens);
  return project;
}

/**
 * The two lists of one game table, from both sides. A base this mod also changes
 * (Drill I, Prince), a base of this mod's own (a promotion based on another of this mod's), and rows listed from both
 * sides (a combat type and a promotion naming each other; a level and a reward), so a new item's start rows are pinned as
 * "its base as this mod leaves it", whatever the order of the files.
 */
export function sharedListsProject(): ModProject {
  const project = markedProject('Shared Lists', 'Coverage');
  const drill = change('promotion', 'PROMOTION_DRILL_1', 'Drill I changes', (t) => {
    t.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_ARCHER' }], removed: [{ UnitCombatType: 'UNITCOMBAT_MELEE' }] } };
  });
  const drillCopy = newPromotion('Drill Copy');
  drillCopy.row = { new: 'PROMOTION_DRILL_1' };
  const ownBase = newPromotion('Drill Copy Two');
  ownBase.row = { new: componentTypeName('promotion', drillCopy, '') };
  const mercs = newUnitCombat('Mercs');
  const mercsType = componentTypeName('unitCombat', mercs, '');
  const paid = newPromotion('Paid Well');
  paid.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: mercsType }] } };
  mercs.lists = { UnitCombat_Promotions: { added: [{ PromotionType: componentTypeName('promotion', paid, '') }] } };
  const prince = change('handicap', 'HANDICAP_PRINCE', 'Prince changes', (t) => {
    t.lists = { HandicapInfo_Goodies: { removed: [{ GoodyType: 'GOODY_CULTURE' }] } };
  });
  const noble = newHandicap('Noble');
  noble.row = { new: 'HANDICAP_PRINCE' };
  const gift = newGoodyHut('Gift');
  gift.lists = { Goody_Handicaps: { added: [{ HandicapType: componentTypeName('handicap', noble, '') }] } };
  noble.lists = { HandicapInfo_Goodies: { added: [{ GoodyType: componentTypeName('goodyHut', gift, '') }] } };
  project.components.push(drill, drillCopy, ownBase, mercs, paid, prince, noble, gift);
  return project;
}


/**
 * Sounds and maps: every recording route a modder takes, so the database
 * state pins each one's rows. A background sound on the map on a new improvement and on changes to a game terrain,
 * feature and improvement (the forest's sound now and then alone, so the game's forest bed is kept; the jungle's
 * background alone, so its sounds now and then are kept); two civilizations' music, in peace and at war, and a game
 * civilization's music added to a game set (numbered 8, the number the set skips, then 48); a unit model's 3D sound and a leader scene's 2D sound with their trigger file; a map script; a unit's
 * selection sounds, new and changed; a leader's background sound in diplomacy, new and changed. The recordings' bytes
 * are stand-ins (civ5dbState.ts `stubAsset`): the state reads only what the files make the mod write.
 */
export function soundAndMapsProject(): ModProject {
  const project = markedProject('Sounds And Maps', 'Coverage');
  project.properties.typePrefix = 'SAM';
  const recordings = (c: ModComponent, places: string[]) => {
    for (const place of places) {
      const id = `${c.id}-${place}`;
      c.assets[place] = id;
      project.assets.push({ id, fileName: `${id}.wav`, originalName: `${place}.wav`, width: 0, height: 0, duration: 1 });
    }
  };
  const orchard = newImprovement('Orchard');
  const grass = change('terrain', 'TERRAIN_GRASS', 'Grassland sounds');
  const forest = change('feature', 'FEATURE_FOREST', 'Forest sounds');
  const farm = change('improvement', 'IMPROVEMENT_FARM', 'Farm sounds');
  // A background alone on a jungle: the game's seven sounds now and then are kept beside it.
  const jungle = change('feature', 'FEATURE_JUNGLE', 'Jungle sounds');
  // A game civilization whose music plays with a game set (the Aztecs'): the skipped number first, then on.
  const england = change('civilization', 'CIVILIZATION_ENGLAND', 'England music');
  const atlantis = newCivilization('Atlantis');
  atlantis.ext.leader.name = 'Poseidon';
  atlantis.lists = { ...atlantis.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
  const lemuria = newCivilization('Lemuria');
  lemuria.ext.leader.name = 'Mu';
  lemuria.lists = { ...lemuria.lists, Civilization_CityNames: namesEdit('CityName', ['Lemuria']) };
  const wolf = newUnit('Wolf');
  const warrior = change('unit', 'UNIT_WARRIOR', 'Warrior sounds');
  const alexander = change('leader', 'LEADER_ALEXANDER', 'Alexander sounds');
  recordings(orchard, ['ambience', 'ambienceSound']);
  recordings(grass, ['ambience', 'ambienceSound']);
  recordings(forest, ['ambienceSound']);
  recordings(farm, ['ambience']);
  recordings(jungle, ['ambience']);
  recordings(atlantis, ['leaderAmbience']);
  recordings(wolf, ['selectSound', 'firstSelectSound']);
  recordings(warrior, ['selectSound']);
  recordings(alexander, ['leaderAmbience']);
  project.components.push(orchard, grass, forest, farm, jungle, atlantis, lemuria, england, wolf, warrior, alexander);
  const files: NonNullable<ModProject['pack']>['files'] = [
    { purpose: 'track', name: 'Atlantis calm.ogg', target: atlantis.id, mood: 'peace', sourceAssetId: 'p-calm' },
    { purpose: 'track', name: 'Atlantis storm.ogg', target: atlantis.id, mood: 'war', sourceAssetId: 'p-storm' },
    { purpose: 'track', name: 'Lemuria calm.ogg', target: lemuria.id, mood: 'peace', sourceAssetId: 'p-lcalm' },
    { purpose: 'track', name: 'Lemuria storm.mp3', target: lemuria.id, mood: 'war', sourceAssetId: 'p-lstorm' },
    { purpose: 'track', name: 'England drums.ogg', target: england.id, tag: 'AZTEC', sourceAssetId: 'p-edrums' },
    { purpose: 'track', name: 'England flutes.ogg', target: england.id, tag: 'AZTEC', sourceAssetId: 'p-eflutes' },
    { purpose: 'support', name: 'fx_triggers_wolf.ftsxml', target: '', sourceAssetId: 'p-trig', sounds: ['AS3D_UNIT_SAM_WOLF_ATTACK_VOX', 'AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)', 'AS2D_LEADER_SPEECH_SAM_ATLANTIS_GREETING'] },
    { purpose: 'unitSound', name: 'Wolf attack.wav', target: '', tag: 'AS3D_UNIT_SAM_WOLF_ATTACK_VOX', sourceAssetId: 'p-atk' },
    { purpose: 'unitSound', name: 'Greeting.wav', target: '', tag: 'AS2D_LEADER_SPEECH_SAM_ATLANTIS_GREETING', sourceAssetId: 'p-greet' },
    { purpose: 'map', name: 'Twin_Lakes.lua', target: '', sourceAssetId: 'p-map', map: { name: 'Twin Lakes', description: '', folder: '', size: '', picture: 0 },
      mapInfo: { readable: true, name: 'Twin Lakes', options: [], computedOptions: 0, requiredDlc: [], unknownKeys: [] } },
  ];
  project.pack = { files };
  for (const f of files) project.assets.push({ id: f.sourceAssetId, fileName: f.sourceAssetId + '.pack', originalName: f.name, width: 0, height: 0 });
  return project;
}
