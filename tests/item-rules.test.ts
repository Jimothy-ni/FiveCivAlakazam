/**
 * Game rules written once over the item view
 * (src/core/validate/itemRules.ts), each run on a new item and on a change to a
 * game row. Every rule has a case in both modes here (the last test makes sure
 * of it), plus the rules that were already shared and the ones closed by
 * other means: technology loops (validate/graph.ts), AI flavour weights on a
 * list, a free promotion listed twice on a change.
 */
import { describe, expect, it } from 'vitest';
import {
  newGameProject,
  newVictory,
  newResolution,
  newLeagueSession,
  newLeagueReward,
  newBelief,
  newBuilding,
  newCivilization,
  newGoodyHut,
  newUnitCombat,
  newGameSpeed,
  newImprovement,
  newPolicy,
  newProject,
  newPromotion,
  newResource,
  newTechnology,
  newTweak,
  newUnit,
  newWonder,
} from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { ENGINE_PROMOTIONS, ITEM_RULES, ONE_MODE_RULES, itemRuleIssues } from '../src/core/validate/itemRules';
import { NUMBER_RULES } from '../src/core/validate/numberRules';
import { NEEDS_RULES } from '../src/core/validate/needsRules';
import { itemView, viewContext } from '../src/core/itemView';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { STARTS, startComponents } from '../src/core/starts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseChildRows } from '../src/core/schema/baseRows';
import { componentTypeName } from '../src/core/ids';
import type { ModComponent, ModProject, TweakComponent, TweakTarget, ValidationIssue } from '../src/core/types';
import { namesEdit, pickEdit } from './support/lists';
import { SETTINGS_RULE_CASES } from './support/settingsRuleCases';
import { isNew, kindOf } from '../src/core/types';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('Rules', 'T', { typePrefix: '' });
  p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
  p.components.push(...components);
  return p;
}
function change(target: TweakTarget, targetType: string, fill: (t: TweakComponent) => void = () => {}): TweakComponent {
  const t = newTweak(`${targetType} changes`);
  t.area = target;
  t.row = { existing: targetType };
  fill(t);
  return t;
}
const issuesOf = (c: ModComponent, ...others: ModComponent[]): ValidationIssue[] => validateProject(project(...others, c)).filter((i) => i.componentId === c.id);
const own = (c: ModComponent) => componentTypeName(kindOf(c) as 'unit', c, '');
const removeAll = (table: string, type: string) => baseChildRows(table, type).map((r) => ({ ...r }));

interface Case {
  /** The item, and any others of the mod it needs. */
  make: () => { item: ModComponent; others?: ModComponent[] };
  /** The message the rule gives (a part of it). */
  says: RegExp;
  field: string;
  severity: 'error' | 'warning';
}

/** Each rule of ITEM_RULES, once on a new item and once on a change to a game row. */
/** A rule of a change area with no new item of its own (where a natural wonder is placed, a feature): why there is no new case. */
interface NoNew {
  none: string;
}

const CASES: Record<string, { new: Case | NoNew; change: Case | NoNew }> = {
  ...SETTINGS_RULE_CASES,
  'building.enhancedYieldsNeedTech': {
    new: {
      make: () => ({ item: { ...newBuilding('Vault'), row: { new: 'BUILDING_MONUMENT' }, lists: { Building_TechEnhancedYieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }] } } } }),
      says: /no technology is chosen/,
      field: 'EnhancedYieldTech',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('building', 'BUILDING_MONUMENT', (t) => (t.lists = { Building_TechEnhancedYieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }] } })) }),
      says: /no technology is chosen/,
      field: 'EnhancedYieldTech',
      severity: 'error',
    },
  },
  'building.neededBuildingsReachable': {
    new: {
      make: () => {
        const b = { ...newBuilding('Annex'), row: { new: 'BUILDING_MONUMENT' } };
        b.lists = { Building_ClassesNeededInCity: { added: [{ BuildingClassType: `BUILDINGCLASS_${own(b).replace(/^BUILDING_/, '')}` }] } };
        return { item: b };
      },
      says: /it requires itself in the city/,
      field: 'Building_ClassesNeededInCity',
      severity: 'error',
    },
    // The Barracks needing a Barracks: a building of its own class.
    change: {
      make: () => ({ item: change('building', 'BUILDING_BARRACKS', (t) => (t.lists = { Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_BARRACKS' }] } })) }),
      says: /requires a building of its own kind \(Barracks\)/,
      field: 'Building_ClassesNeededInCity',
      severity: 'error',
    },
  },
  'building.specialistsNeedSlots': {
    new: {
      make: () => ({ item: { ...newBuilding('Study'), columns: { SpecialistType: 'SPECIALIST_SCIENTIST', SpecialistCount: 0 }, row: { new: 'BUILDING_MONUMENT' } } }),
      says: /0 slots and no Great Person points/,
      field: 'SpecialistCount',
      severity: 'warning',
    },
    change: { make: () => ({ item: change('building', 'BUILDING_MONUMENT', (t) => (t.columns = { SpecialistType: 'SPECIALIST_SCIENTIST' })) }), says: /0 slots and no Great Person points/, field: 'SpecialistCount', severity: 'warning' },
  },
  'building.greatWorksNeedSlots': {
    new: {
      make: () => ({ item: { ...newBuilding('Reading Room'), columns: { GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE', GreatWorkCount: 0 }, row: { new: 'BUILDING_MONUMENT' } } }),
      says: /slot count comes to 0/,
      field: 'GreatWorkCount',
      severity: 'warning',
    },
    change: { make: () => ({ item: change('building', 'BUILDING_AMPHITHEATER', (t) => (t.columns = { GreatWorkCount: 0 })) }), says: /slot count comes to 0/, field: 'GreatWorkCount', severity: 'warning' },
  },
  // A free Great Work needs a slot of its kind (CvCity.cpp 5816-5823 places it unchecked).
  'building.freeGreatWorkFits': {
    new: {
      make: () => ({ item: { ...newBuilding('Library of Songs'), columns: { FreeGreatWork: 'GREAT_WORK_ODYSSEY' }, row: { new: 'BUILDING_MONUMENT' } } }),
      says: /no Writing slot to hold it/,
      field: 'FreeGreatWork',
      severity: 'warning',
    },
    change: { make: () => ({ item: change('building', 'BUILDING_OPERA_HOUSE', (t) => (t.columns = { FreeGreatWork: 'GREAT_WORK_ODYSSEY' })) }), says: /no Writing slot to hold it/, field: 'FreeGreatWork', severity: 'warning' },
  },
  // The Culture Overview draws a fixed number of slot pictures for nine buildings.
  'building.overviewSlots': {
    new: {
      make: () => ({ item: { ...newBuilding('Grand Museum'), row: { new: 'BUILDING_MUSEUM' }, ext: { availability: { mode: 'unique', civilizationComponentId: null } }, columns: { GreatWorkCount: 3 } } }),
      says: /the Culture Overview draws 2 for this building/,
      field: 'GreatWorkCount',
      severity: 'error',
    },
    change: { make: () => ({ item: change('building', 'BUILDING_AMPHITHEATER', (t) => (t.columns = { GreatWorkCount: 3 })) }), says: /the Culture Overview draws 1 for this building/, field: 'GreatWorkCount', severity: 'error' },
  },
  // The game reads one preferred religion (CvInfos.cpp 2148-2160).
  'civilization.onePreferredReligion': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        c.lists = { ...c.lists, Civilization_Religions: { added: [{ ReligionType: 'RELIGION_TAOISM' }, { ReligionType: 'RELIGION_BUDDHISM' }] } };
        return { item: c };
      },
      says: /ends with 2 preferred religions, but the game reads only one: Buddhism/,
      field: 'Civilization_Religions',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('civilization', 'CIVILIZATION_AMERICA', (t) => (t.lists = { Civilization_Religions: { added: [{ ReligionType: 'RELIGION_BUDDHISM' }] } })) }),
      says: /ends with 2 preferred religions, but the game reads only one: Buddhism/,
      field: 'Civilization_Religions',
      severity: 'warning',
    },
  },
  'technology.speechSound': {
    new: { make: () => ({ item: { ...newTechnology('Ice Lore'), columns: { ...newTechnology('Ice Lore').columns, AudioIntro: 'AS2D_NO_SUCH_SPEECH' } } }), says: /so nothing is played/, field: 'AudioIntro', severity: 'warning' },
    change: { make: () => ({ item: change('technology', 'TECH_POTTERY', (t) => (t.columns = { AudioIntroHeader: 'AS2D_NO_SUCH_SPEECH' })) }), says: /so nothing is played/, field: 'AudioIntroHeader', severity: 'warning' },
  },
  'unit.modelKnown': {
    new: { make: () => ({ item: { ...newUnit('Footman'), row: { new: 'UNIT_PIKEMAN' }, columns: { UnitArtInfo: 'ART_DEF_UNIT_SAMURAI' } } }), says: /no model on the map/, field: 'UnitArtInfo', severity: 'warning' },
    change: { make: () => ({ item: change('unit', 'UNIT_PIKEMAN', (t) => (t.columns = { UnitArtInfo: 'ART_DEF_UNIT_SAMURAI' })) }), says: /no model on the map/, field: 'UnitArtInfo', severity: 'warning' },
  },
  'unit.rangedNeedsRange': {
    new: { make: () => ({ item: { ...newUnit('Slinger'), columns: { Range: 0 }, row: { new: 'UNIT_ARCHER' } } }), says: /range of 0, so it can never shoot/, field: 'Range', severity: 'warning' },
    change: { make: () => ({ item: change('unit', 'UNIT_WARRIOR', (t) => (t.columns = { RangedCombat: 5 })) }), says: /ranged strength of 5 but a range of 0/, field: 'Range', severity: 'warning' },
  },
  'unit.freePromotionGivenAndDropped': {
    new: {
      // One list since format 8: it adds and removes the same row (a hand edit), as a change does.
      make: () => ({ item: { ...newUnit('Pike'), row: { new: 'UNIT_SPEARMAN' }, lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }], removed: [{ PromotionType: 'PROMOTION_DRILL_1' }] } } } }),
      says: /both gives and drops the free promotion “Drill I”; the drop is not written, so it keeps it/,
      field: 'Unit_FreePromotions',
      severity: 'warning',
    },
    // A change's free promotions are a list of the unit area since format 7: it adds and removes the same row,
    // the removal is written first, so the unit keeps it.
    change: {
      make: () => ({ item: change('unit', 'UNIT_SPEARMAN', (t) => (t.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }], removed: [{ PromotionType: 'PROMOTION_DRILL_1' }] } })) }),
      says: /both gives and drops the free promotion “Drill I”; the drop is not written, so it keeps it/,
      field: 'Unit_FreePromotions',
      severity: 'warning',
    },
  },
  'resource.happinessOnlyOnLuxury': {
    new: { make: () => ({ item: { ...newResource('Barley'), columns: { Happiness: 2 }, row: { new: 'RESOURCE_WHEAT' } } }), says: /it is not a luxury/, field: 'Happiness', severity: 'warning' },
    change: { make: () => ({ item: change('resource', 'RESOURCE_WHEAT', (t) => (t.columns = { Happiness: 2 })) }), says: /it is not a luxury/, field: 'Happiness', severity: 'warning' },
  },
  // Where a resource comes from (src/core/validate/resourceRules.ts).
  'resource.wayIntoAGame': {
    new: { make: () => ({ item: { ...newResource('Helium'), row: { new: 'RESOURCE_URANIUM' } } }), says: /^“Helium”: the random map scripts never place it/, field: 'ext.scatterPerCivilization', severity: 'warning' },
    // Jewelry comes only from city-states: switched off, nothing gives it (the map scripts do not know it).
    change: { make: () => ({ item: change('resource', 'RESOURCE_JEWELRY', (t) => (t.columns = { OnlyMinorCivs: 0 })) }), says: /and with this change nothing else gives it on their maps/, field: 'StartingResourceQuantity', severity: 'warning' },
  },
  'resource.civilizationLuxury': {
    new: { make: () => ({ item: { ...newResource('Mace'), row: { new: 'RESOURCE_NUTMEG' } } }), says: /Nutmeg, Cloves and Pepper come first, so this one is never given/, field: 'CivilizationType', severity: 'warning' },
    change: { make: () => ({ item: change('resource', 'RESOURCE_NUTMEG', (t) => (t.columns = { CivilizationType: 'CIVILIZATION_AMERICA' })) }), says: /names America, whose unique ability hands out no unique luxuries/, field: 'CivilizationType', severity: 'warning' },
  },
  'resource.onlyFromCityStates': {
    new: { make: () => ({ item: { ...newResource('Lacquer'), row: { new: 'RESOURCE_PORCELAIN' } } }), says: /it keeps “Given by mercantile city-states” from Porcelain, so it comes only from city-states/, field: 'OnlyMinorCivs', severity: 'warning' },
    change: { make: () => ({ item: change('resource', 'RESOURCE_SILK', (t) => (t.columns = { OnlyMinorCivs: 1 })) }), says: /random maps stop placing it: the game refuses to put a resource with it on any tile but a mercantile city-state’s/, field: 'OnlyMinorCivs', severity: 'warning' },
  },
  'resource.scatterFits': {
    new: { make: () => ({ item: { ...newResource('Mace'), row: { new: 'RESOURCE_NUTMEG' }, ext: { scatterPerCivilization: 1 } } }), says: /“Scatter it over the map” puts none on the map/, field: 'ext.scatterPerCivilization', severity: 'warning' },
    change: { none: 'only a new resource is scattered: the map scripts place the game’s own.' },
  },
  'resource.discoveryNotCounted': {
    new: { make: () => ({ item: { ...newResource('Helium'), row: { new: 'RESOURCE_URANIUM' }, lists: { Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_MINE', ResourceMakesValid: 1, ResourceTrade: 1, DiscoveryRand: 50 }] } } } }), says: /does not count such a copy for the tile’s owner: .* use “Scatter it over the map”/, field: 'Improvement_ResourceTypes', severity: 'warning' },
    change: { make: () => ({ item: change('resource', 'RESOURCE_IRON', (t) => (t.lists = { Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_MINE', ResourceMakesValid: 1, ResourceTrade: 1, DiscoveryRand: 50 }] } })) }), says: /does not count such a copy for the tile’s owner/, field: 'Improvement_ResourceTypes', severity: 'warning' },
  },
  'improvement.somewhereToBuild': {
    new: {
      make: () => ({ item: { ...newImprovement('Shrine'), columns: {}, lists: {}, row: { new: 'IMPROVEMENT_FARM' }, ext: { ...newImprovement('Shrine').ext, resourceTypes: [] } } }),
      says: /nowhere to build it/,
      field: 'Improvement_ValidTerrains',
      severity: 'warning',
    },
    change: {
      // The Farm is also placed by its resources (Wheat names it), so the Trading Post: terrains only.
      make: () => ({ item: change('improvement', 'IMPROVEMENT_TRADING_POST', (t) => (t.lists = { Improvement_ValidTerrains: { removed: removeAll('Improvement_ValidTerrains', 'IMPROVEMENT_TRADING_POST') } })) }),
      says: /nowhere to build it/,
      field: 'Improvement_ValidTerrains',
      severity: 'warning',
    },
  },
  'improvement.featureOnlyNeedsFeatures': {
    new: {
      make: () => ({ item: { ...newImprovement('Sawpit'), row: { new: 'IMPROVEMENT_LUMBERMILL' } } }),
      says: /Lumber Mill can only be built on a terrain feature/,
      field: 'Improvement_ValidFeatures',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('improvement', 'IMPROVEMENT_LUMBERMILL', (t) => (t.lists = { Improvement_ValidFeatures: { removed: [{ FeatureType: 'FEATURE_FOREST' }] } })) }),
      says: /can only be built on a terrain feature .* it is built on none/,
      field: 'Improvement_ValidFeatures',
      severity: 'error',
    },
  },
  'promotion.prerequisites': {
    new: {
      make: () => {
        const p = { ...newPromotion('Loop'), row: { new: 'PROMOTION_SHOCK_2' } };
        p.columns = { PromotionPrereqOr1: own(p) };
        return { item: p };
      },
      says: /it needs itself first/,
      field: 'PromotionPrereqOr1',
      severity: 'error',
    },
    change: { make: () => ({ item: change('promotion', 'PROMOTION_SHOCK_2', (t) => (t.columns = { PromotionPrereqOr1: 'PROMOTION_SHOCK_2' })) }), says: /it needs itself first/, field: 'PromotionPrereqOr1', severity: 'error' },
  },
  'promotion.someUnitTakesIt': {
    new: {
      make: () => ({ item: { ...newPromotion('Lonely'), lists: { UnitPromotions_UnitCombats: { removed: removeAll('UnitPromotions_UnitCombats', 'PROMOTION_SHOCK_1') } }, row: { new: 'PROMOTION_SHOCK_1' } } }),
      says: /no kind of unit can take it/,
      field: 'UnitPromotions_UnitCombats',
      severity: 'warning',
    },
    change: {
      // Shock II: no unit of the game is given it free (Shock I is, so taking its kinds away leaves it reaching units).
      make: () => ({ item: change('promotion', 'PROMOTION_SHOCK_2', (t) => (t.lists = { UnitPromotions_UnitCombats: { removed: removeAll('UnitPromotions_UnitCombats', 'PROMOTION_SHOCK_2') } })) }),
      says: /no kind of unit can take it/,
      field: 'UnitPromotions_UnitCombats',
      severity: 'warning',
    },
  },
  'promotion.somethingGivesFreeOnly': {
    new: { make: () => ({ item: { ...newPromotion('Gift'), columns: { CannotBeChosen: 1 }, row: { new: 'PROMOTION_SHOCK_1' } } }), says: /nothing in this mod gives it/, field: 'CannotBeChosen', severity: 'warning' },
    // The Shock II promotion is given by nothing in the game (only Shock III needs it first).
    change: { make: () => ({ item: change('promotion', 'PROMOTION_SHOCK_2', (t) => (t.columns = { CannotBeChosen: 1 })) }), says: /nothing in the game or this mod gives it/, field: 'CannotBeChosen', severity: 'warning' },
  },
  'promotion.hoversAndSees': {
    new: {
      make: () => {
        const fly = { ...newPromotion('Fly'), row: { new: 'PROMOTION_SHOCK_1' }, columns: { HoveringUnit: 1, VisibilityChange: 1 } };
        const kite = newUnit('Kite');
        kite.lists = { Unit_FreePromotions: { added: [{ PromotionType: own(fly) }] } };
        return { item: fly, others: [kite] };
      },
      says: /“Kite” starts with it\. The game crashes/,
      field: 'VisibilityChange',
      severity: 'error',
    },
    // The Helicopter Gunship starts with it.
    change: { make: () => ({ item: change('promotion', 'PROMOTION_HOVERING_UNIT', (t) => (t.columns = { VisibilityChange: 1 })) }), says: /units of the game start with it/, field: 'VisibilityChange', severity: 'error' },
  },
  'policy.requirements': {
    new: {
      make: () => {
        const p = { ...newPolicy('Selfish'), row: { new: 'POLICY_ARISTOCRACY' } };
        p.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: own(p) }] } };
        return { item: p };
      },
      says: /it requires itself/,
      field: 'Policy_PrereqPolicies',
      severity: 'error',
    },
    // Monarchy already requires Legalism: Legalism requiring Monarchy closes a loop of the game's own policies.
    change: {
      make: () => ({ item: change('policy', 'POLICY_LEGALISM', (t) => (t.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_MONARCHY' }] } })) }),
      says: /Monarchy in Requires closes a loop: Monarchy already requires Legalism first/,
      field: 'Policy_PrereqPolicies',
      severity: 'error',
    },
  },
  'policy.place': {
    new: { make: () => ({ item: { ...newPolicy('Court'), columns: { GridX: 4, GridY: 3 }, row: { new: 'POLICY_ARISTOCRACY' } } }), says: /is taken by Monarchy/, field: 'GridX', severity: 'warning' },
    change: { make: () => ({ item: change('policy', 'POLICY_ARISTOCRACY', (t) => (t.columns = { GridX: 4, GridY: 3 })) }), says: /is taken by Monarchy/, field: 'GridX', severity: 'warning' },
  },
  'belief.exactlyOneKind': {
    new: { make: () => ({ item: { ...newBelief('Double'), columns: { Follower: 1 }, row: { new: 'BELIEF_TITHE' } } }), says: /2 kinds of belief at once \(Founder, Follower\)/, field: 'beliefType', severity: 'error' },
    change: { make: () => ({ item: change('belief', 'BELIEF_TITHE', (t) => (t.columns = { Follower: 1 })) }), says: /2 kinds of belief at once \(Founder, Follower\)/, field: 'Follower', severity: 'error' },
  },
  // Game speed numbers the game divides by.
  'gameSpeed.divisors': {
    new: { make: () => ({ item: { ...newGameSpeed('Blitz'), row: { new: 'GAMESPEED_QUICK' }, columns: { OpinionDurationPercent: 0 } } }), says: /leaders divide by it/, field: 'OpinionDurationPercent', severity: 'error' },
    change: { make: () => ({ item: change('gameSpeed', 'GAMESPEED_QUICK', (t) => (t.columns = { DealDuration: 0 })) }), says: /divide by a deal’s turns/, field: 'DealDuration', severity: 'error' },
  },
  'gameSpeed.emptyStep': {
    new: {
      make: () => ({ item: { ...newGameSpeed('Gap'), row: { new: 'GAMESPEED_QUICK' }, lists: { GameSpeed_Turns: { added: [{ Place: 2, MonthIncrement: 480, TurnsPerIncrement: 0 }] } } } }),
      says: /step 2 has no turns, so it adds nothing/,
      field: 'GameSpeed_Turns',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('gameSpeed', 'GAMESPEED_QUICK', (t) => (t.lists = { GameSpeed_Turns: { added: [{ Place: 1, MonthIncrement: 720, TurnsPerIncrement: 0 }] } })) }),
      says: /step 1 has no turns/,
      field: 'GameSpeed_Turns',
      severity: 'warning',
    },
  },
  // A calendar's numbers and dates within the game's whole numbers.
  'gameSpeed.calendarInRange': {
    new: {
      make: () => ({ item: { ...newGameSpeed('Endless'), row: { new: 'GAMESPEED_QUICK' }, lists: { GameSpeed_Turns: { added: [{ Place: 9, MonthIncrement: 50000, TurnsPerIncrement: 50000 }] } } } }),
      says: /step 9 is 50000 turns of 50000 months.*more than the game can count in a whole number \(2,147,483,647 at most\)/,
      field: 'GameSpeed_Turns',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('gameSpeed', 'GAMESPEED_QUICK', (t) => (t.lists = { GameSpeed_Turns: { added: [{ Place: 9, MonthIncrement: 2147483648, TurnsPerIncrement: 1 }] } })) }),
      says: /step 9 has 2147483648 months per turn/,
      field: 'GameSpeed_Turns',
      severity: 'error',
    },
  },
  'gameSpeed.calendarHasTurns': {
    new: {
      make: () => ({ item: { ...newGameSpeed('Timeless'), row: { new: 'GAMESPEED_QUICK' }, lists: { GameSpeed_Turns: { removed: baseChildRows('GameSpeed_Turns', 'GAMESPEED_QUICK').map((r) => ({ Place: r.Place! })) } } } }),
      says: /calendar has no turns/,
      field: 'GameSpeed_Turns',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('gameSpeed', 'GAMESPEED_QUICK', (t) => (t.lists = { GameSpeed_Turns: { removed: baseChildRows('GameSpeed_Turns', 'GAMESPEED_QUICK').map((r) => ({ Place: r.Place! })) } })) }),
      says: /calendar has no turns/,
      field: 'GameSpeed_Turns',
      severity: 'error',
    },
  },
  'leader.saysSomethingWhereItMust': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        c.lists = { ...c.lists, Diplomacy_Responses: { added: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'Welcome.' }] } };
        return { item: c };
      },
      says: /no line for “When you defeat them”.*says nothing/,
      field: 'Diplomacy_Responses',
      severity: 'warning',
    },
    change: {
      make: () => ({
        item: change('leader', 'LEADER_WASHINGTON', (t) => (t.lists = { Diplomacy_Responses: { removed: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%' }] } })),
      }),
      says: /no line for “When you first meet”.*says nothing/,
      field: 'Diplomacy_Responses',
      severity: 'warning',
    },
  },
  // A leader's numbers against the game's own leaders, its goals empty or missing.
  'leader.personalityInBaseRange': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        c.ext.leader.columns = { Boldness: 11 };
        return { item: c };
      },
      says: /“Boldness” is 11, higher than any of the game’s own leaders/,
      field: 'Leaders.Boldness',
      severity: 'warning',
    },
    change: { make: () => ({ item: change('leader', 'LEADER_GANDHI', (t) => (t.columns = { Boldness: 1 })) }), says: /“Boldness” is 1, lower than any/, field: 'Boldness', severity: 'warning' },
  },
  'leader.goalsSet': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        c.lists = { ...c.lists, Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 8 }] } };
        return { item: c };
      },
      says: /leaves 27 goals empty/,
      field: 'Leader_Flavors.FLAVOR_DEFENSE',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('leader', 'LEADER_GANDHI', (t) => (t.lists = { Leader_Flavors: { removed: [{ FlavorType: 'FLAVOR_SCIENCE' }] } })) }),
      says: /no entry for Science\. The game then counts it as 0/,
      field: 'Leader_Flavors',
      severity: 'warning',
    },
  },
  'civilization.effectsDuringPlay': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        c.ext.gameplayRules = [{ id: 'adopt', kind: 'policy', source: 'fixed', amount: 0, scope: 'all' }];
        return { item: c };
      },
      says: /Production granted: use a whole number from 1 to 10,000/,
      field: 'ext.gameplayRules.policy.amount',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('civilization', 'CIVILIZATION_JAPAN', (t) => (t.ext.gameplayRules = [{ id: 'adopt', kind: 'policy', source: 'fixed', amount: 0, scope: 'all' }])) }),
      says: /Production granted: use a whole number from 1 to 10,000/,
      field: 'ext.gameplayRules.policy.amount',
      severity: 'error',
    },
  },
  'civilization.cityNames': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis', 'Poseidonis']) };
        return { item: c };
      },
      says: /fewer than 8 city names/,
      field: 'Civilization_CityNames',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('civilization', 'CIVILIZATION_AMERICA', (t) => (t.lists = { Civilization_CityNames: { removed: removeAll('Civilization_CityNames', 'CIVILIZATION_AMERICA').slice(2) } })) }),
      says: /fewer than 8 city names/,
      field: 'Civilization_CityNames',
      severity: 'warning',
    },
  },
  'civilization.spyNames': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        c.lists = { ...c.lists, Civilization_SpyNames: namesEdit('SpyName', ['Nemo']) };
        return { item: c };
      },
      says: /fewer than 10 spy names/,
      field: 'Civilization_SpyNames',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('civilization', 'CIVILIZATION_AMERICA', (t) => (t.lists = { Civilization_SpyNames: { removed: removeAll('Civilization_SpyNames', 'CIVILIZATION_AMERICA').slice(0, 1) } })) }),
      says: /fewer than 10 spy names/,
      field: 'Civilization_SpyNames',
      severity: 'warning',
    },
  },
  // src/core/validate/ruinAndWonderRules.ts.
  'sharedList.oneRowBothWays': {
    new: {
      make: () => {
        const r = newGoodyHut('Forty Faith');
        return { item: r, others: [change('handicap', 'HANDICAP_PRINCE', (t) => (t.lists = { HandicapInfo_Goodies: { removed: [{ GoodyType: own(r) }] } }))] };
      },
      says: /removes (it|[^,]*, but)/,
      field: 'Goody_Handicaps',
      severity: 'error',
    },
    change: {
      make: () => ({
        item: change('unitCombat', 'UNITCOMBAT_MOUNTED', (t) => (t.lists = { UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_MORALE' }] } })),
        others: [change('promotion', 'PROMOTION_MORALE', (t) => (t.lists = { UnitPromotions_UnitCombats: { removed: [{ UnitCombatType: 'UNITCOMBAT_MOUNTED' }] } }))],
      }),
      says: /removes (it|[^,]*, but)/,
      field: 'UnitCombat_Promotions',
      severity: 'error',
    },
  },
  'goodyHut.religionFaithAlone': {
    new: {
      make: () => ({ item: { ...newGoodyHut('Mixed'), row: { new: 'GOODY_PANTHEON_FAITH' }, columns: { UnitClass: 'UNITCLASS_WARRIOR' } } }),
      says: /skips every later check/,
      field: 'PantheonFaith',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('goodyHut', 'GOODY_PROPHET_FAITH', (t) => (t.columns = { Gold: 20 })) }),
      says: /skips every later check/,
      field: 'ProphetPercent',
      severity: 'error',
    },
  },
  'goodyHut.givesSomething': {
    new: {
      make: () => ({ item: { ...newGoodyHut('Empty'), columns: { Culture: 0 } } }),
      says: /it gives nothing/,
      field: 'Gold',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('goodyHut', 'GOODY_BARBARIANS_WEAK', (t) => (t.columns = { MinBarbarians: 0, BarbarianUnitClass: null })) }),
      says: /does nothing by itself/,
      field: 'Bad',
      severity: 'warning',
    },
  },
  'goodyHut.barbarians': {
    new: {
      make: () => ({ item: { ...newGoodyHut('Raiders'), columns: { Culture: 0, BarbarianUnitClass: 'UNITCLASS_WARRIOR', BarbarianUnitProb: 50 } } }),
      says: /no barbarian ever appears/,
      field: 'MinBarbarians',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('goodyHut', 'GOODY_BARBARIANS_STRONG', (t) => (t.columns = { MinBarbarians: 0 })) }),
      says: /no barbarian ever appears/,
      field: 'MinBarbarians',
      severity: 'warning',
    },
  },
  'goodyHut.goldRolls': {
    new: {
      make: () => ({ item: { ...newGoodyHut('Rolls'), columns: { Culture: 0, NumGoldRandRolls: 3 }, texts: { Description: 'Up to 30 gold' } } }),
      says: /so there is none/,
      field: 'GoldRandAmount',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('goodyHut', 'GOODY_GOLD', (t) => (t.columns = { GoldRandAmount: 0 })) }),
      says: /so there is none/,
      field: 'GoldRandAmount',
      severity: 'warning',
    },
  },
  'goodyHut.amountInWords': {
    new: {
      make: () => ({ item: { ...newGoodyHut('Faith'), columns: { Culture: 0, Faith: 40 }, texts: { Description: 'Faith!' } } }),
      says: /shows no amount/,
      field: 'texts.Description',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('goodyHut', 'GOODY_POPULATION', (t) => ((t.columns = { Culture: 15 }), (t.texts = { Description: 'Culture found!' }))) }),
      says: /shows no amount/,
      field: 'texts.Description',
      severity: 'warning',
    },
  },
  'unit.typeCanEmbark': {
    new: {
      make: () => {
        const t = { ...newUnitCombat('Landlocked'), lists: { UnitCombat_Promotions: { removed: [{ PromotionType: 'PROMOTION_EMBARKATION' }] } } };
        return { item: { ...newUnit('Pikeman Two'), columns: { CombatClass: own(t) } }, others: [t] };
      },
      says: /can never board a ship/,
      field: 'CombatClass',
      severity: 'warning',
    },
    change: {
      make: () => ({
        item: change('unit', 'UNIT_SPEARMAN', (t) => (t.columns = { Combat: 12 })),
        others: [change('unitCombat', 'UNITCOMBAT_MELEE', (t) => (t.lists = { UnitCombat_Promotions: { removed: [{ PromotionType: 'PROMOTION_EMBARKATION' }] } }))],
      }),
      says: /can never board a ship/,
      field: 'CombatClass',
      severity: 'warning',
    },
  },
  'goodyHut.sharedTextGap': {
    new: { none: 'only the game’s Low and High gold rewards share the Gold reward’s words; a new reward has its own' },
    change: { make: () => ({ item: change('goodyHut', 'GOODY_HIGH_GOLD', (t) => (t.lists = { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_PRINCE' }] } })) }), says: /gap unfilled/, field: 'texts.Description', severity: 'warning' },
  },
  'goodyHut.textKindMatches': {
    new: { none: 'a new reward’s message is its own words: the game fills a gap only in its own four rewards’' },
    change: { make: () => ({ item: change('goodyHut', 'GOODY_CULTURE', (t) => (t.columns = { Culture: 0, Gold: 100 })) }), says: /read as that much culture/, field: 'texts.Description', severity: 'warning' },
  },
  'goodyHut.baseEffectKept': {
    new: { make: () => ({ item: { ...newGoodyHut('Gold Pile'), columns: { Gold: 100 }, texts: { Description: '100 gold' } } }), says: /still culture/, field: 'Culture', severity: 'warning' },
    change: { none: 'a change to a game reward is the game’s reward: what it already gives is shown under “It gives”' },
  },
  'naturalWonder.reshapeAgainstTile': {
    new: { none: 'a natural wonder is never made new: its placement rules are changed on the game’s 17 only' },
    change: { make: () => ({ item: change('naturalWonder', 'FEATURE_FUJI', (t) => (t.columns = { CoreTileCanBeAnyTerrainType: 0, CoreTileCanBeSnow: 1 })) }), says: /becomes grassland/, field: 'ChangeCoreTileTerrainToGrass', severity: 'warning' },
  },
  'naturalWonder.tileAgainstAround': {
    new: { none: 'a natural wonder is never made new: its placement rules are changed on the game’s 17 only' },
    change: {
      make: () => ({ item: change('naturalWonder', 'FEATURE_FUJI', (t) => (t.columns = { CoreTileCanBeAnyTerrainType: 0, CoreTileCanBeSnow: 1, AdjacentTilesCareAboutTerrainTypes: 1, AdjacentTilesAvoidSnow: 1, MaximumAllowedAdjacentSnow: 0, CoreTileCanBeGrass: 0, CoreTileCanBePlains: 0 })) }),
      says: /limited to 0/,
      field: 'CoreTileCanBeAnyTerrainType',
      severity: 'warning',
    },
  },
  'naturalWonder.chosen': {
    new: { none: 'a natural wonder is never made new: its placement rules are changed on the game’s 17 only' },
    change: { make: () => ({ item: change('naturalWonder', 'FEATURE_FUJI', (t) => (t.columns = { OccurrenceFrequency: 0 })) }), says: /never chooses it/, field: 'OccurrenceFrequency', severity: 'warning' },
  },
  'naturalWonder.ownTile': {
    new: { none: 'a natural wonder is never made new: its placement rules are changed on the game’s 17 only' },
    change: {
      make: () => ({ item: change('naturalWonder', 'FEATURE_CRATER', (t) => (t.columns = { CoreTileCanBeAnyTerrainType: 0, CoreTileCanBeDesert: 0, CoreTileCanBeTundra: 0 })) }),
      says: /may have no terrain/,
      field: 'CoreTileCanBeAnyTerrainType',
      severity: 'warning',
    },
  },
  'naturalWonder.eitherOr': {
    new: { none: 'a natural wonder is never made new: its placement rules are changed on the game’s 17 only' },
    change: { make: () => ({ item: change('naturalWonder', 'FEATURE_FUJI', (t) => (t.columns = { RequireFreshWater: 1 })) }), says: /reads only/, field: 'AvoidFreshWater', severity: 'warning' },
  },
  'naturalWonder.coastNeedsLand': {
    new: { none: 'a natural wonder is never made new: its placement rules are changed on the game’s 17 only' },
    change: { make: () => ({ item: change('naturalWonder', 'FEATURE_VOLCANO', (t) => (t.columns = { RequireLandAdjacentToOcean: 1 })) }), says: /coast rules/, field: 'RequireLandAdjacentToOcean', severity: 'warning' },
  },
  'naturalWonder.around': {
    new: { none: 'a natural wonder is never made new: its placement rules are changed on the game’s 17 only' },
    change: {
      make: () => ({ item: change('naturalWonder', 'FEATURE_FUJI', (t) => (t.columns = { AdjacentTilesCareAboutPlotTypes: 1, AdjacentTilesRequireHills: 1, RequiredNumberOfAdjacentHills: 7 })) }),
      says: /only 6 neighbours/,
      field: 'RequiredNumberOfAdjacentHills',
      severity: 'warning',
    },
  },
  // src/core/validate/computerPlayerRules.ts.
  'strategy.triggerNotRead': {
    new: { none: 'the computer players’ strategies, victory plans, battle moves, armies and kinds of carried unit are never made new: their rows are the game’s code (a leaning of this mod’s own is checked by its own kind, and 5CAM writes its timing)' },
    change: { make: () => ({ item: change('economicStrategy', 'ECONOMICAISTRATEGY_NEED_RECON', (t) => (t.columns = { WeightThreshold: 5 })) }), says: /never reads it/, field: 'WeightThreshold', severity: 'warning' },
  },
  'strategy.divideByZero': {
    new: { none: 'the computer players’ strategies, victory plans, battle moves, armies and kinds of carried unit are never made new: their rows are the game’s code (a leaning of this mod’s own is checked by its own kind, and 5CAM writes its timing)' },
    change: { make: () => ({ item: change('economicStrategy', 'ECONOMICAISTRATEGY_NEED_HAPPINESS', (t) => (t.columns = { WeightThreshold: 0 })) }), says: /trigger number of 0 the game would stop working/, field: 'WeightThreshold', severity: 'error' },
  },
  'strategy.neverOff': {
    new: { none: 'the computer players’ strategies, victory plans, battle moves, armies and kinds of carried unit are never made new: their rows are the game’s code (a leaning of this mod’s own is checked by its own kind, and 5CAM writes its timing)' },
    change: {
      make: () => ({ item: change('militaryStrategy', 'MILITARYAISTRATEGY_AT_WAR', (t) => (t.columns = { CheckTriggerTurnCount: 0, TechObsolete: 'TECH_RADAR' })) }),
      says: /never switches it off/,
      field: 'CheckTriggerTurnCount',
      severity: 'warning',
    },
  },
  'tacticalMove.runByAnother': {
    new: { none: 'the computer players’ strategies, victory plans, battle moves, armies and kinds of carried unit are never made new: their rows are the game’s code (a leaning of this mod’s own is checked by its own kind, and 5CAM writes its timing)' },
    change: { make: () => ({ item: change('tacticalMove', 'TACTICAL_POSTURE_STEAMROLL', (t) => (t.columns = { Priority: 10 })) }), says: /takes no turn of its own/, field: 'Priority', severity: 'warning' },
  },
  'grandStrategy.pull': {
    new: { none: 'the computer players’ strategies, victory plans, battle moves, armies and kinds of carried unit are never made new: their rows are the game’s code (a leaning of this mod’s own is checked by its own kind, and 5CAM writes its timing)' },
    change: {
      make: () => ({
        item: change('grandStrategy', 'AIGRANDSTRATEGY_CULTURE', (t) => (t.lists = { AIGrandStrategy_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 5 }] }, AIGrandStrategy_Yields: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 100 }] } })),
      }),
      says: /counts any plan with an Offence pull/,
      field: 'AIGrandStrategy_Flavors',
      severity: 'warning',
    },
  },
  'formation.unfillable': {
    new: { none: 'the computer players’ strategies, victory plans, battle moves, armies and kinds of carried unit are never made new: their rows are the game’s code (a leaning of this mod’s own is checked by its own kind, and 5CAM writes its timing)' },
    change: {
      make: () => ({
        item: change('formation', 'MUFORMATION_EARLY_RUSH', (t) => (t.lists = { MultiUnitFormation_SlotEntries: { added: [{ Place: 99, PrimaryUnitType: 'UNITAI_TREASURE', SecondaryUnitType: 'UNITAI_TREASURE', MultiUnitPositionType: 'MUPOSITION_FRONT_LINE', RequiredSlot: 1 }] } })),
      }),
      says: /never sets out/,
      field: 'MultiUnitFormation_SlotEntries',
      severity: 'warning',
    },
  },
  'specialUnit.neverBuilt': {
    new: { none: 'the computer players’ strategies, victory plans, battle moves, armies and kinds of carried unit are never made new: their rows are the game’s code (a leaning of this mod’s own is checked by its own kind, and 5CAM writes its timing)' },
    change: { make: () => ({ item: change('specialUnit', 'SPECIALUNIT_MISSILE', (t) => (t.columns = { Valid: 0 })) }), says: /can ever train a unit of this kind/, field: 'Valid', severity: 'warning' },
  },
  'feature.naturalWonderHasPlacement': {
    new: { none: 'a feature is never made new (a new one needs map art): this is a change to the game’s own only' },
    change: { make: () => ({ item: change('feature', 'FEATURE_FOREST', (t) => (t.columns = { NaturalWonder: 1 })) }), says: /no placement rules/, field: 'NaturalWonder', severity: 'warning' },
  },
  'trait.freeUnitTechAlone': {
    new: {
      make: () => {
        const c = newCivilization('Atlantis');
        delete c.ext.ability.columns.FreeUnit;
        c.ext.ability.columns = { ...c.ext.ability.columns, FreeUnitPrereqTech: 'TECH_SAILING' };
        return { item: c };
      },
      says: /“Given when you research” is set but no free unit is chosen/,
      field: 'FreeUnit',
      // It does nothing alone: a warning.
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('trait', 'TRAIT_RIVER_EXPANSION', (t) => (t.columns = { FreeUnitPrereqTech: 'TECH_SAILING' })) }),
      says: /“Given when you research” is set but no free unit is chosen/,
      field: 'FreeUnit',
      // It does nothing alone: a warning.
      severity: 'warning',
    },
  },

  // docs/reference/game-code/ruins-victories-congress.md: victories, victory points and the World Congress.
  'victory.needsCondition': {
    new: { make: () => ({ item: { ...newVictory('Nothing'), columns: {} } }), says: /it has no condition/, field: 'PopulationPercentLead', severity: 'error' },
    change: { make: () => ({ item: change('victory', 'VICTORY_CULTURAL', (t) => (t.columns = { Influential: 0 })) }), says: /it has no condition/, field: 'PopulationPercentLead', severity: 'error' },
  },
  'victory.capitalsPath': {
    new: { make: () => ({ item: { ...newVictory('Capitals'), columns: { Conquest: 1 } } }), says: /every original capital wins it at once/, field: 'Conquest', severity: 'warning' },
    change: { make: () => ({ item: change('victory', 'VICTORY_CULTURAL', (t) => (t.columns = { Conquest: 1 })) }), says: /every original capital wins it at once/, field: 'Conquest', severity: 'warning' },
  },
  'victory.diploVote': {
    new: { make: () => ({ item: { ...newVictory('Leader'), columns: { DiploVote: 1 } } }), says: /elects a World Leader only in a game with the Diplomatic victory/, field: 'DiploVote', severity: 'warning' },
    change: { make: () => ({ item: change('victory', 'VICTORY_SPACE_RACE', (t) => (t.columns = { DiploVote: 1 })) }), says: /elects a World Leader only in a game with the Diplomatic victory/, field: 'DiploVote', severity: 'warning' },
  },
  'victory.pointsNeedTech': {
    new: { make: () => ({ item: { ...newVictory('Points'), columns: { TargetScore: 1 } } }), says: /no technology ends the game/, field: 'TargetScore', severity: 'warning' },
    change: { make: () => ({ item: change('victory', 'VICTORY_TIME', (t) => (t.columns = { TargetScore: 1 })) }), says: /no technology ends the game/, field: 'TargetScore', severity: 'warning' },
  },
  'victory.awardsNeedNoWin': {
    new: {
      make: () => ({ item: { ...newVictory('Race'), columns: { PopulationPercentLead: 10, WinsGame: 0 }, lists: { VictoryPointAwards: { added: [6, 5, 4, 3, 2, 1].map((n, i) => ({ Place: i + 1, VictoryPoints: n })) } } } }),
      says: /the game keeps room for 5/,
      field: 'VictoryPointAwards',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('victory', 'VICTORY_SPACE_RACE', (t) => (t.lists = { VictoryPointAwards: { added: [6, 5, 4, 3, 2, 1].map((n, i) => ({ Place: i + 1, VictoryPoints: n })) } })) }),
      says: /the game keeps room for 5/,
      field: 'VictoryPointAwards',
      severity: 'error',
    },
  },
  'victory.conditionsIgnored': {
    new: { make: () => ({ item: { ...newVictory('Capitals Plus'), columns: { Conquest: 1, PopulationPercentLead: 10 } } }), says: /does not check its other conditions/, field: 'Conquest', severity: 'warning' },
    change: { make: () => ({ item: change('victory', 'VICTORY_TIME', (t) => (t.columns = { LandPercent: 60 })) }), says: /does not check its other conditions/, field: 'EndScore', severity: 'warning' },
  },
  'resolution.sessionOnly': {
    new: { make: () => ({ item: { ...newResolution('Orphan'), columns: { NoProposalByPlayer: 1 } } }), says: /no special session holds it/, field: 'NoProposalByPlayer', severity: 'warning' },
    change: { make: () => ({ item: change('resolution', 'RESOLUTION_STANDING_ARMY_TAX', (t) => (t.columns = { NoProposalByPlayer: 1 })) }), says: /no special session holds it/, field: 'NoProposalByPlayer', severity: 'warning' },
  },
  'building.victoryPointsCount': {
    new: { make: () => ({ item: { ...newBuilding('Hall of Fame'), row: { new: 'BUILDING_MONUMENT' }, columns: { VictoryPoints: 2 } } }), says: /its victory points never count/, field: 'VictoryPoints', severity: 'warning' },
    change: { make: () => ({ item: change('building', 'BUILDING_MONUMENT', (t) => (t.columns = { VictoryPoints: 2 })) }), says: /its victory points never count/, field: 'VictoryPoints', severity: 'warning' },
  },
  // game test G495: a price below nothing pays the buyer.
  'goldPrice.belowNothing': {
    new: { make: () => ({ item: { ...newUnit('Paid Sword'), row: { new: 'UNIT_SWORDSMAN' }, columns: { HurryCostModifier: -150 } } }), says: /gives the buyer gold/, field: 'HurryCostModifier', severity: 'error' },
    change: { make: () => ({ item: change('building', 'BUILDING_MONUMENT', (t) => (t.columns = { HurryCostModifier: -101 })) }), says: /gives the buyer gold/, field: 'HurryCostModifier', severity: 'error' },
  },
  // game test G499: a unit with builds and no building speed never finishes one.
  'unit.buildsNeedSpeed': {
    new: { make: () => ({ item: { ...newUnit('Net Boat'), row: { new: 'UNIT_TRIREME' }, lists: { Unit_Builds: { added: [{ BuildType: 'BUILD_FISHING_BOATS_NO_KILL' }] } } } }), says: /never finishes one/, field: 'WorkRate', severity: 'warning' },
    change: { make: () => ({ item: change('unit', 'UNIT_WORKER', (t) => (t.columns = { WorkRate: 0 })) }), says: /never finishes one/, field: 'WorkRate', severity: 'warning' },
  },
  'technology.endsGame': {
    new: { make: () => ({ item: { ...newTechnology('Doom'), columns: { ...newTechnology('Doom').columns, EndsGame: 1 } } }), says: /does not end the game/, field: 'EndsGame', severity: 'warning' },
    change: { make: () => ({ item: change('technology', 'TECH_FUTURE_TECH', (t) => (t.columns = { EndsGame: 1 })) }), says: /does not end the game/, field: 'EndsGame', severity: 'warning' },
  },
  'resolution.onePick': {
    new: { make: () => ({ item: { ...newResolution('Mixed'), columns: { EmbargoPlayer: 1, NoResourceHappiness: 1 } } }), says: /ask its proposer for only one/, field: 'NoResourceHappiness', severity: 'error' },
    change: { make: () => ({ item: change('resolution', 'RESOLUTION_PLAYER_EMBARGO', (t) => (t.columns = { NoResourceHappiness: 1 })) }), says: /ask its proposer for only one/, field: 'NoResourceHappiness', severity: 'error' },
  },
  'resolution.doesSomething': {
    new: { make: () => ({ item: { ...newResolution('Empty'), columns: { CulturePerWonder: 0 } } }), says: /no effect is set/, field: 'CulturePerWonder', severity: 'warning' },
    change: { make: () => ({ item: change('resolution', 'RESOLUTION_CULTURAL_HERITAGE_SITES', (t) => (t.columns = { CulturePerWonder: 0 })) }), says: /no effect is set/, field: 'CulturePerWonder', severity: 'warning' },
  },
  'leagueSession.order': {
    new: {
      // In the Atomic Era, after the United Nations session of the same era: the game holds it, never the UN one.
      make: () => ({ item: { ...newLeagueSession('Rival'), columns: { EraTrigger: 'ERA_POSTMODERN' } } }),
      says: /only one of the two is ever held/,
      field: 'EraTrigger',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('leagueSession', 'LEAGUE_SPECIAL_SESSION_WELCOME_CITY_STATES', (t) => (t.columns = { EraTrigger: 'ERA_MODERN' })) }),
      says: /only one of the two is ever held/,
      field: 'EraTrigger',
      severity: 'error',
    },
  },
  'leagueSession.votesPickNothing': {
    new: { make: () => ({ item: { ...newLeagueSession('Ban'), columns: { EraTrigger: 'ERA_FUTURE', ImmediateProposal: 'RESOLUTION_BAN_LUXURY_HAPPINESS' } } }), says: /a session proposes with no pick/, field: 'ImmediateProposal', severity: 'error' },
    change: {
      make: () => ({ item: change('leagueSession', 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', (t) => (t.columns = { ImmediateProposal: 'RESOLUTION_BAN_LUXURY_HAPPINESS' })) }),
      says: /a session proposes with no pick/,
      field: 'ImmediateProposal',
      severity: 'error',
    },
  },
  'leagueSession.worldLeaderVotes': {
    new: { make: () => ({ item: { ...newLeagueSession('Quiet'), columns: { EraTrigger: 'ERA_FUTURE', RecurringProposal: null } } }), says: /no World Leader vote is held/, field: 'RecurringProposal', severity: 'warning' },
    change: {
      make: () => ({ item: change('leagueSession', 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', (t) => (t.columns = { RecurringProposal: null })) }),
      says: /no World Leader vote is held/,
      field: 'RecurringProposal',
      severity: 'warning',
    },
  },
  // src/core/validate/otherSettingsRules.ts.
  'building.replacementLoop': {
    new: {
      make: () => {
        const b = newBuilding('Loop');
        // Its own kind of building (a building of its own has a class of its own).
        return { item: { ...b, columns: { ReplacementBuildingClass: componentTypeName('buildingClass', b, '') } } };
      },
      says: /names its own kind/,
      field: 'ReplacementBuildingClass',
      severity: 'error',
    },
    change: { make: () => ({ item: change('building', 'BUILDING_LIBRARY', (t) => (t.columns = { ReplacementBuildingClass: 'BUILDINGCLASS_LIBRARY' })) }), says: /names its own kind/, field: 'ReplacementBuildingClass', severity: 'error' },
  },
  'building.themingHelpWithoutBonus': {
    new: { make: () => ({ item: { ...newBuilding('Plain'), texts: { ThemingBonusHelp: 'Match them.' } } }), says: /is never shown/, field: 'texts.ThemingBonusHelp', severity: 'warning' },
    change: { make: () => ({ item: change('building', 'BUILDING_LIBRARY', (t) => (t.texts = { ThemingBonusHelp: 'Match them.' })) }), says: /is never shown/, field: 'texts.ThemingBonusHelp', severity: 'warning' },
  },
  'improvement.ruinNumbersWithoutRuin': {
    new: { make: () => ({ item: { ...newImprovement('Scattered'), columns: { TilesPerGoody: 20 } } }), says: /read only for an ancient ruin/, field: 'TilesPerGoody', severity: 'warning' },
    change: { make: () => ({ item: change('improvement', 'IMPROVEMENT_FARM', (t) => (t.columns = { TilesPerGoody: 20 })) }), says: /read only for an ancient ruin/, field: 'TilesPerGoody', severity: 'warning' },
  },
  'promotion.leaderNoUnit': {
    new: { make: () => ({ item: { ...newPromotion('Led'), columns: { Leader: 1 } } }), says: /no unit can ever get it/, field: 'Leader', severity: 'warning' },
    change: { make: () => ({ item: change('promotion', 'PROMOTION_DRILL_1', (t) => (t.columns = { Leader: 1 })) }), says: /no unit can ever get it/, field: 'Leader', severity: 'warning' },
  },
  'technology.place': {
    new: { make: () => ({ item: { ...newTechnology('Crowded', 'ERA_ANCIENT'), columns: { ...newTechnology('Crowded', 'ERA_ANCIENT').columns, GridX: 1, GridY: 4 } } }), says: /is taken by Animal Husbandry/, field: 'GridX', severity: 'warning' },
    change: { make: () => ({ item: change('technology', 'TECH_POTTERY', (t) => (t.columns = { GridX: 1, GridY: 4 })) }), says: /is taken by Animal Husbandry/, field: 'GridX', severity: 'warning' },
  },
  // src/core/validate/freeOnlyAndUpgradeRules.ts.
  'trait.freeBuildingNeverGiven': {
    new: {
      make: () => {
        const c = newCivilization('Lakers');
        c.ext.ability.columns = { FreeBuilding: 'BUILDING_FLOATING_GARDENS' };
        return { item: c };
      },
      says: /is the Floating Gardens, the one building the game never gives through an ability/,
      field: 'FreeBuilding',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('trait', 'TRAIT_RIVER_EXPANSION', (t) => (t.columns = { FreeBuildingOnConquest: 'BUILDING_FLOATING_GARDENS' })) }),
      says: /“Free building in every captured city” is the Floating Gardens/,
      field: 'FreeBuildingOnConquest',
      severity: 'warning',
    },
  },
  'building.freeOnlyUpkeep': {
    new: {
      make: () => ({ item: { ...newBuilding('Counting Room'), row: { new: 'BUILDING_MONUMENT' }, ext: { availability: { mode: 'freeOnly' as const } }, columns: { GoldMaintenance: 2 } } }),
      says: /only given free, with an upkeep of 2 Gold/,
      field: 'GoldMaintenance',
      severity: 'warning',
    },
    change: { none: 'only a new building can be only given free: a change keeps who can build the game’s building (see ONE_MODE_RULES).' },
  },
  'building.freeOnlyKeepsEffects': {
    new: {
      make: () => ({ item: { ...newBuilding('Counting Room'), row: { new: 'BUILDING_MONUMENT' }, ext: { availability: { mode: 'freeOnly' as const } }, columns: { GoldMaintenance: 0 } } }),
      says: /keeps Monument’s effects in every city it is given to/,
      field: 'row.noCopiedEffects',
      severity: 'warning',
    },
    change: { none: 'only a new building copies effects from a base and can be only given free (see ONE_MODE_RULES).' },
  },
  'mod.goldPriceSum': {
    // With Big Ben (-15) and Mercantilism (-25), the game's own.
    new: {
      make: () => ({ item: { ...newPolicy('Thrift'), lists: { Policy_HurryModifiers: { added: [{ HurryType: 'HURRY_GOLD', HurryCostModifier: -60 }] } } } }),
      says: /cut the price of buying with gold by 100%/,
      field: 'Policy_HurryModifiers',
      severity: 'error',
    },
    change: {
      make: () => ({ item: change('building', 'BUILDING_BIG_BEN', (t) => (t.lists = { Building_HurryModifiers: { added: [{ HurryType: 'HURRY_GOLD', HurryCostModifier: -70 }] } })) }),
      says: /cut the price of buying with gold by 95%/,
      field: 'Building_HurryModifiers',
      severity: 'warning',
    },
  },
  'unit.upgradeLoop': {
    new: {
      make: () => {
        const u = { ...newUnit('Stuck'), row: { new: 'UNIT_WARRIOR', noCopiedEffects: true } };
        return { item: { ...u, lists: { Unit_ClassUpgrades: { added: [{ UnitClassType: componentTypeName('unitClass', u, '') }] } } } };
      },
      says: /it upgrades into itself/,
      field: 'Unit_ClassUpgrades',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: change('unit', 'UNIT_WARRIOR', (t) => (t.lists = { Unit_ClassUpgrades: { removed: [{ UnitClassType: 'UNITCLASS_SWORDSMAN' }], added: [{ UnitClassType: 'UNITCLASS_WARRIOR' }] } })) }),
      says: /it upgrades into itself/,
      field: 'Unit_ClassUpgrades',
      severity: 'warning',
    },
  },
  'leagueReward.givesSomething': {
    new: { make: () => ({ item: { ...newLeagueReward('Nothing'), columns: { GoldenAgePoints: 0 } } }), says: /it gives nothing yet/, field: 'Happiness', severity: 'warning' },
    change: { make: () => ({ item: change('leagueReward', 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_1', (t) => (t.columns = { GoldenAgePoints: 0 })) }), says: /it gives nothing yet/, field: 'Happiness', severity: 'warning' },
  },
};

describe('every game rule, on a new item and on a change to a game row', () => {
  for (const [id, cases] of Object.entries(CASES)) {
    for (const mode of ['new', 'change'] as const) {
      it(`${id}: ${mode === 'new' ? 'a new item' : 'a change to the game'}`, () => {
        const c = cases[mode];
        if ('none' in c) return expect(c.none.length).toBeGreaterThan(20);
        const { item, others = [] } = c.make();
        const found = issuesOf(item, ...others).filter((i) => c.says.test(i.message));
        expect(found.map((i) => ({ severity: i.severity, field: i.field ?? '' }))).toEqual([{ severity: c.severity, field: c.field }]);
      });
    }
  }

  it('every rule has a case in both modes', () => {
    // The number and needs rules have their cases by kind, in settings-against-game.test.ts.
    const elsewhere = new Set([...NUMBER_RULES, ...NEEDS_RULES].map((r) => r.id));
    expect(Object.keys(CASES).sort()).toEqual(ITEM_RULES.map((r) => r.id).filter((id) => !elsewhere.has(id)).sort());
  });

  it('the rules that stay with one mode say why', () => {
    for (const r of ONE_MODE_RULES) expect(r.why.length).toBeGreaterThan(20);
  });
});

describe('a change answers only for what it sets', () => {
  it('a change that leaves a rule\'s settings alone is not told about the game\'s own row', () => {
    // The Great Firewall's Scientist kind has 0 slots and no points in the game; a change to its cost says nothing of it.
    expect(issuesOf(change('building', 'BUILDING_GREAT_FIREWALL', (t) => (t.columns = { Cost: 900 }))).filter((i) => /0 slots/.test(i.message))).toEqual([]);
    // Setting what the game's row already has does not make the game's quirk the change's.
    expect(issuesOf(change('building', 'BUILDING_GREAT_FIREWALL', (t) => (t.columns = { SpecialistCount: 0 }))).filter((i) => /0 slots/.test(i.message))).toEqual([]);
    // Bringing the problem in does.
    expect(issuesOf(change('building', 'BUILDING_GREAT_FIREWALL', (t) => (t.columns = { SpecialistType: 'SPECIALIST_ENGINEER' }))).filter((i) => /0 slots/.test(i.message))).toHaveLength(1);
  });

  it('a change reads this mod’s earlier change to the same row', () => {
    const earlier = change('unit', 'UNIT_ARCHER', (t) => (t.columns = { Range: 0 }));
    const later = change('unit', 'UNIT_ARCHER', (t) => (t.columns = { RangedCombat: 9 }));
    expect(issuesOf(later, earlier).filter((i) => /can never shoot/.test(i.message))).toHaveLength(1);
  });

  it('a rule about one added row of Requires lands on that row (Go to)', () => {
    const rowOf = (c: ModComponent, says: RegExp) => validateProject(project(c)).filter((i) => i.componentId === c.id && says.test(i.message)).map((i) => [i.field, i.row]);
    const selfish = { ...newPolicy('Selfish'), row: { new: 'POLICY_ARISTOCRACY' } };
    selfish.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_TRADITION' }, { PrereqPolicy: own(selfish) }] } };
    expect(rowOf(selfish, /it requires itself/)).toEqual([['Policy_PrereqPolicies', 1]]);
    const branch = change('policy', 'POLICY_LEGALISM', (t) => (t.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_ARISTOCRACY' }, { PrereqPolicy: 'POLICY_COLLECTIVE_RULE' }] } }));
    expect(rowOf(branch, /another branch/)).toEqual([['Policy_PrereqPolicies', 1]]);
    const loop = change('policy', 'POLICY_LEGALISM', (t) => (t.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_ARISTOCRACY' }, { PrereqPolicy: 'POLICY_MONARCHY' }] } }));
    expect(rowOf(loop, /closes a loop/)).toEqual([['Policy_PrereqPolicies', 1]]);
    const needy = { ...newGameProject('Needy'), row: { new: 'PROJECT_MANHATTAN_PROJECT' } };
    needy.lists = { Project_Prereqs: { added: [{ PrereqProjectType: 'PROJECT_APOLLO_PROGRAM', AmountNeeded: 1 }, { PrereqProjectType: own(needy), AmountNeeded: 1 }] } };
    expect(rowOf(needy, /needs itself first/)).toEqual([['Project_Prereqs', 1]]);
    const needs = change('project', 'PROJECT_MANHATTAN_PROJECT', (t) => (t.lists = { Project_Prereqs: { added: [{ PrereqProjectType: 'PROJECT_MANHATTAN_PROJECT', AmountNeeded: 1 }] } }));
    expect(rowOf(needs, /needs itself first/)).toEqual([['Project_Prereqs', 0]]);
    // A loop through another project lands on the row that closes it: the second here (Apollo needs this one).
    const closing = { ...newGameProject('Closing'), row: { new: 'PROJECT_MANHATTAN_PROJECT' } };
    const other = change('project', 'PROJECT_APOLLO_PROGRAM', (t) => (t.lists = { Project_Prereqs: { added: [{ PrereqProjectType: own(closing), AmountNeeded: 1 }] } }));
    closing.lists = { Project_Prereqs: { added: [{ PrereqProjectType: 'PROJECT_MANHATTAN_PROJECT', AmountNeeded: 1 }, { PrereqProjectType: 'PROJECT_APOLLO_PROGRAM', AmountNeeded: 1 }] } };
    const loopRows = validateProject(project(closing, other)).filter((i) => i.componentId === closing.id && /which needs it first/.test(i.message)).map((i) => [i.field, i.row]);
    expect(loopRows).toEqual([['Project_Prereqs', 1]]);
  });

  it('a policy loop through two changes is reported once, on the first of them', () => {
    const a = change('policy', 'POLICY_LEGALISM', (t) => (t.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_ARISTOCRACY' }] } }));
    const b = change('policy', 'POLICY_ARISTOCRACY', (t) => (t.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_MONARCHY' }] } }));
    const issues = validateProject(project(a, b)).filter((i) => /closes a loop/.test(i.message));
    expect(issues.map((i) => i.componentId)).toEqual([a.id]);
  });

  it('a game improvement its resources place is somewhere to build, with no terrains left', () => {
    // Wheat names the Farm in its own list (Improvement_ResourceTypes is keyed by the resource).
    const farm = change('improvement', 'IMPROVEMENT_FARM', (t) => (t.lists = { Improvement_ValidTerrains: { removed: removeAll('Improvement_ValidTerrains', 'IMPROVEMENT_FARM') } }));
    expect(issuesOf(farm).filter((i) => /nowhere to build/.test(i.message))).toEqual([]);
  });

  it('a loop is still reported when an earlier change to one of its policies leaves Requires alone', () => {
    const cost = change('policy', 'POLICY_MONARCHY', (t) => (t.columns = { CultureCost: 1 }));
    const loop = change('policy', 'POLICY_LEGALISM', (t) => (t.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_MONARCHY' }] } }));
    expect(validateProject(project(cost, loop)).filter((i) => /closes a loop/.test(i.message)).map((i) => i.componentId)).toEqual([loop.id]);
  });

  it('something of this mod that gives a free-only game promotion answers the rule', () => {
    const giver = change('unit', 'UNIT_WARRIOR', (t) => (t.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SHOCK_2' }] } }));
    expect(issuesOf(change('promotion', 'PROMOTION_SHOCK_2', (t) => (t.columns = { CannotBeChosen: 1 })), giver).filter((i) => /only given free/.test(i.message))).toEqual([]);
  });
});

describe('what a new item starts with, the end state, the game\'s own givers', () => {
  it('fresh starts report only known next steps for civilizations and promotions', () => {
    // A civilization starts with few or no names and no religion preference for computer players.
    // A new promotion is picked on level-up by no unit kind and given by nothing until its unit kinds are chosen:
    // that warning is true and is the beginner's next step.
    // Its leader with no first greeting or defeat line is told it says nothing there: the same kind of next
    // step as its names, for a part every new civilization starts without.
    const CIV_STEPS = [/it has no Preferred religion/, /add at least one city name/, /fewer than 8 city names/, /fewer than 10 spy names/, /no line for “When you (first meet|defeat them)”/];
    const TAKEN = /picked on level-up, but no kind of unit can take it/;
    // A new resource is given by nothing until a way in is chosen: random maps never place a resource a mod adds (the
    // see resourceRules.ts), so that warning is its first next step, as a promotion's is.
    const NO_WAY_IN = /: the random map scripts never place it\. Switch on “Scatter it over the map”/;
    const create = (kind: string) => (COMPONENT_DEFS[kind as 'unit'].create as () => ModComponent)();
    const expected = (c: ModComponent, message: string) => (isNew(c, 'civilization') && CIV_STEPS.some((n) => n.test(message))) || (isNew(c, 'promotion') && TAKEN.test(message)) || (isNew(c, 'resource') && NO_WAY_IN.test(message));
    const noise = (comps: ModComponent[]) => {
      const ctx = viewContext(project(...comps), '');
      return comps.flatMap((c) => itemRuleIssues(c, ctx).filter((i) => !expected(c, i.message)).map((i) => i.message));
    };
    const promotion = create('promotion');
    expect(itemRuleIssues(promotion, viewContext(project(promotion), '')).map((i) => TAKEN.test(i.message))).toEqual([true]);
    for (const start of STARTS) expect({ start: start.id, noise: noise(startComponents(start, create as never)) }).toEqual({ start: start.id, noise: [] });
    for (const kind of COMPONENT_KINDS) expect({ kind, noise: noise([create(kind)]) }).toEqual({ kind, noise: [] });
  });

  it('the world wonder start (Stonehenge with its point set to 0) and a Great Firewall copy are not told; a kind set by the item is', () => {
    expect(issuesOf(newWonder()).filter((i) => /0 slots/.test(i.message))).toEqual([]);
    const firewall = { ...newBuilding('Wall'), row: { new: 'BUILDING_GREAT_FIREWALL' } };
    expect(issuesOf(firewall).filter((i) => /0 slots/.test(i.message))).toEqual([]);
    expect(issuesOf({ ...firewall, columns: { SpecialistType: 'SPECIALIST_ENGINEER' } }).filter((i) => /0 slots/.test(i.message))).toHaveLength(1);
  });

  it('a new item copied from a game row this mod changes starts from the changed row', () => {
    const strong = change('unit', 'UNIT_WARRIOR', (t) => (t.columns = { Combat: 99 }));
    const copy = { ...newUnit('Brute'), row: { new: 'UNIT_WARRIOR' } };
    expect(itemView(copy, viewContext(project(strong, copy), '')).get('Combat')).toBe(99);
  });

  it('an earlier change is judged on the end state: a later change that mends it leaves no stale warning', () => {
    const a = change('unit', 'UNIT_WARRIOR', (t) => (t.columns = { RangedCombat: 5 }));
    const b = change('unit', 'UNIT_WARRIOR', (t) => (t.columns = { Range: 2 }));
    expect(validateProject(project(a, b)).filter((i) => /can never shoot/.test(i.message))).toEqual([]);
    // Broken at the end: both changes that set the columns involved are told.
    const c = change('unit', 'UNIT_WARRIOR', (t) => (t.columns = { Range: 0 }));
    const told = validateProject(project(a, c)).filter((i) => /can never shoot/.test(i.message));
    expect(told.map((i) => i.componentId).sort()).toEqual([a.id, c.id].sort());
    // The earlier change does not set Range, and the later one's value wins: it is told where, and sent to its own box.
    const onA = told.find((i) => i.componentId === a.id)!;
    expect(onA.field).toBe('RangedCombat');
    expect(onA.message).toMatch(/is set by “UNIT_WARRIOR changes”, a later change of this mod to it, so change it there/);
    // The other way round, the later change can set Range itself: its box, and where the value comes from.
    const told2 = validateProject(project(c, a)).filter((i) => /can never shoot/.test(i.message) && i.componentId === a.id);
    expect(told2.map((i) => i.field)).toEqual(['Range']);
    expect(told2[0]!.message).toMatch(/comes from “UNIT_WARRIOR changes”, an earlier change of this mod to it/);
  });

  it('City Ruins and a Landmark are placed by the game, not by a worker', () => {
    for (const type of ['IMPROVEMENT_CITY_RUINS', 'IMPROVEMENT_LANDMARK']) {
      expect(issuesOf(change('improvement', type, (t) => (t.columns = { HillsMakesValid: 0 }))).filter((i) => /nowhere to build/.test(i.message))).toEqual([]);
    }
  });

  it('promotions the engine or another promotion gives are given', () => {
    for (const type of ['PROMOTION_EMBARKATION', 'PROMOTION_ALLWATER_EMBARKATION', 'PROMOTION_SNEAK_ATTACK', 'PROMOTION_HEROISM', 'PROMOTION_INVULNERABIILITY']) {
      expect(issuesOf(change('promotion', type, (t) => (t.columns = { CannotBeChosen: 1 }))).filter((i) => /only given free/.test(i.message))).toEqual([]);
    }
  });

  it('the engine\'s promotions are the game\'s PostDefines rows for UnitPromotions', () => {
    const csv = readFileSync(join(__dirname, '../docs/reference/civ5db/PostDefines.csv'), 'utf8').trim().split('\n').slice(1);
    const engine = csv.map((l) => l.split(',')).filter((c) => c[2] === 'UnitPromotions').map((c) => c[1]);
    expect([...ENGINE_PROMOTIONS].sort()).toEqual(engine.sort());
  });

  it('a resource of this mod, or a change to a game resource, that names an improvement places it', () => {
    const post = () => change('improvement', 'IMPROVEMENT_TRADING_POST', (t) => (t.lists = { Improvement_ValidTerrains: { removed: removeAll('Improvement_ValidTerrains', 'IMPROVEMENT_TRADING_POST') } }));
    const named = change('resource', 'RESOURCE_WHEAT', (t) => (t.lists = { Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_TRADING_POST', ResourceMakesValid: 1 }] } }));
    const p1 = post();
    expect(issuesOf(p1, named).filter((i) => /nowhere to build/.test(i.message))).toEqual([]);
    const mine = { ...newResource('Salt'), row: { new: 'RESOURCE_WHEAT' }, lists: { Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_TRADING_POST', ResourceMakesValid: 1 }] } } };
    const p2 = post();
    expect(issuesOf(p2, mine).filter((i) => /nowhere to build/.test(i.message))).toEqual([]);
    // And the other way: the Farm loses every terrain and every resource that names it (Wheat alone, in the game).
    const unWheat = change('resource', 'RESOURCE_WHEAT', (t) => (t.lists = { Improvement_ResourceTypes: { removed: [{ ImprovementType: 'IMPROVEMENT_FARM' }] } }));
    const farm = change('improvement', 'IMPROVEMENT_FARM', (t) => (t.lists = { Improvement_ValidTerrains: { removed: removeAll('Improvement_ValidTerrains', 'IMPROVEMENT_FARM') } }));
    expect(issuesOf(farm, unWheat).filter((i) => /nowhere to build/.test(i.message))).toHaveLength(1);
  });

  it('a new promotion that leaves its unit kinds alone is told, though the game\'s Anti-Helicopter it copies is given by units', () => {
    const edge = { ...newPromotion('Veteran Edge'), columns: { CombatPercent: 20 } };
    expect(issuesOf(edge).filter((i) => /no kind of unit can take it/.test(i.message))).toHaveLength(1);
    // Given by a unit of this mod: it reaches units, so it is not told.
    const giver = { ...newUnit('Veteran'), row: { new: 'UNIT_WARRIOR' }, lists: { Unit_FreePromotions: { added: [{ PromotionType: own(edge) }] } } };
    expect(issuesOf(edge, giver).filter((i) => /no kind of unit can take it/.test(i.message))).toEqual([]);
  });

  it('only what gives a promotion counts as giving it: a copy of it, a prerequisite or a removed row does not', () => {
    const a = { ...newPromotion('Gift A'), columns: { CannotBeChosen: 1 }, row: { new: 'PROMOTION_SHOCK_1' } };
    const b = { ...newPromotion('Gift B'), columns: { CannotBeChosen: 1, PromotionPrereqOr1: own(a) }, row: { new: own(a) } };
    const remover = { ...newUnit('Remover'), row: { new: 'UNIT_WARRIOR' }, lists: { Unit_FreePromotions: { removed: [{ PromotionType: own(b) }] } } };
    const p = project(a, b, remover);
    const told = validateProject(p).filter((i) => /only given free, but nothing/.test(i.message)).map((i) => i.componentId);
    expect(told.sort()).toEqual([a.id, b.id].sort());
  });

  it('a change holding a list its area does not write is told once', () => {
    const t = change('unit', 'UNIT_SPEARMAN', (x) => (x.lists = { Building_FreeUnits: { added: [{ UnitType: 'UNIT_WORKER', NumUnits: 1 }] } }));
    expect(issuesOf(t).map((i) => i.message)).toEqual([expect.stringMatching(/holds settings a unit does not have \(Modders: Building_FreeUnits\)/)]);
  });

  it('a change removes its unit\'s own free promotion (format 7: the list it could not remove from before)', () => {
    const t = change('unit', 'UNIT_AZTEC_JAGUAR', (x) => (x.lists = { Unit_FreePromotions: { removed: [{ PromotionType: 'PROMOTION_WOODSMAN' }] } }));
    expect(issuesOf(t)).toEqual([]);
    expect(itemView(t, viewContext(project(t), '')).rows('Unit_FreePromotions').map((r) => r.PromotionType)).not.toContain('PROMOTION_WOODSMAN');
  });

  it('eight city names with one repeated are eight names (the repeat has its own warning)', () => {
    const c = newCivilization('Atlantis');
    // The same name twice is one row since format 8; the same name in other capitals is still a repeat.
    c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'a']) };
    const issues = issuesOf(c);
    expect(issues.filter((i) => /fewer than 8 city names/.test(i.message))).toEqual([]);
    expect(issues.filter((i) => /listed more than once/.test(i.message))).toHaveLength(1);
  });
});

describe('rules shared by other means', () => {
  it('technology loops: a new technology and a change to a game one (validate/graph.ts)', () => {
    const t = { ...newTechnology('Sky Lore'), lists: { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } } };
    const c = change('technology', 'TECH_AGRICULTURE', (x) => (x.lists = { Technology_PrereqTechs: { added: [{ PrereqTech: own(t) }] } }));
    const loop = validateProject(project(t, c)).filter((i) => /closes a loop/.test(i.message));
    expect(loop.map((i) => i.componentId)).toEqual([c.id]);
    const alone = change('technology', 'TECH_AGRICULTURE', (x) => (x.lists = { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } }));
    expect(issuesOf(alone).filter((i) => /closes a loop/.test(i.message))).toHaveLength(1);
    const selfish = { ...newTechnology('Selfish') };
    selfish.lists = { ...selfish.lists, Technology_PrereqTechs: pickEdit('PrereqTech', [own(selfish)]) };
    expect(issuesOf(selfish).filter((i) => /requires itself/.test(i.message))).toHaveLength(1);
  });

  it('an AI flavour weight out of range in a list: a new item and a change', () => {
    const u = { ...newUnit('Bowman'), row: { new: 'UNIT_ARCHER' }, lists: { Unit_Flavors: { added: [{ FlavorType: 'FLAVOR_RANGED', Flavor: 500 }] } } };
    expect(issuesOf(u).filter((i) => /how much computer players want it must be a whole number from 0 to 150/.test(i.message)).map((i) => i.severity)).toEqual(['error']);
    const c = change('unit', 'UNIT_ARCHER', (t) => (t.lists = { Unit_Flavors: { added: [{ FlavorType: 'FLAVOR_RANGED', Flavor: 500 }] } }));
    expect(issuesOf(c).filter((i) => /how much computer players want it must be a whole number from 0 to 150/.test(i.message)).map((i) => i.severity)).toEqual(['error']);
  });

  it('a free promotion listed twice: a new unit and a change', () => {
    // A list in both modes (a change's since format 7, a new unit's since format 8): every list's own check, a row there twice.
    const u = { ...newUnit('Bowman'), row: { new: 'UNIT_ARCHER' }, lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }, { PromotionType: 'PROMOTION_DRILL_1' }] } } };
    expect(issuesOf(u).filter((i) => /is there twice/.test(i.message)).map((i) => i.field)).toEqual(['Unit_FreePromotions']);
    const c = change('unit', 'UNIT_ARCHER', (t) => (t.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }, { PromotionType: 'PROMOTION_DRILL_1' }] } }));
    expect(issuesOf(c).filter((i) => /is there twice/.test(i.message)).map((i) => i.field)).toEqual(['Unit_FreePromotions']);
  });

  it('clearing a feature an improvement is built on: a new improvement\'s build and a change to a game build', () => {
    const imp = {
      ...newImprovement('Sawpit'),
      row: { new: 'IMPROVEMENT_LUMBERMILL' },
      lists: { Improvement_ValidFeatures: { added: [{ FeatureType: 'FEATURE_FOREST' }] }, BuildFeatures: { added: [{ FeatureType: 'FEATURE_FOREST', Remove: 1 }] } },
    };
    expect(issuesOf(imp).filter((i) => /takes away what it sits on/.test(i.message))).toHaveLength(1);
    const build = change('build', 'BUILD_LUMBERMILL', (t) => (t.lists = { BuildFeatures: { added: [{ FeatureType: 'FEATURE_FOREST', Remove: 1 }] } }));
    expect(issuesOf(build).filter((i) => /takes away what it sits on/.test(i.message))).toHaveLength(1);
  });
});

describe('where a resource comes from', () => {
  const helium = () => ({ ...newResource('Helium'), row: { new: 'RESOURCE_URANIUM' } });
  const noWay = (issues: ValidationIssue[]) => issues.filter((i) => /the random map scripts never place it/.test(i.message));
  const civLuxury = (issues: ValidationIssue[]) => issues.filter((i) => /“Belongs to a civilization’s ability” names/.test(i.message));

  it('names the ready-made maps that do place it, every way in the editor offers, and what needs a supply of it', () => {
    const res = helium();
    const mech = { ...newUnit('Mech'), row: { new: 'UNIT_MECH' }, lists: { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: own(res), Cost: 1 }] } } };
    const [issue] = noWay(issuesOf(res, mech));
    expect(issue?.message).toMatch(/The ready-made maps that place resources at random \(Earth \(every size\), Americas, Asia, Mediterranean, Mesopotamia, and from the map packs Bering Strait, British Isles, Caribbean, Eastern United States and Japanese Mainland\) do place it, where its placement settings under Where it appears allow/);
    expect(issue?.message).toMatch(/a building of this mod that provides it \(“Resources it provides”, on the building’s Basics tab\)/);
    expect(issue?.message).toMatch(/“A resource in your first cities”, on the civilization’s Unique ability tab, under Resources/);
    expect(issue?.message).toMatch(/Switch on “Scatter it over the map” \(Where it appears\) to put it on every new map\./);
    expect(issue?.message).toMatch(/“Every player starts with this many” \(What it gives\)/);
    expect(issue?.message).toMatch(/“Given by mercantile city-states” \(What it gives\)/);
    expect(issue?.message).toMatch(/Until then “Mech” needs a supply of it that nothing gives/);
  });

  it('a project or a route that needs it is named too', () => {
    const res = helium();
    const road = change('route', 'ROUTE_RAILROAD', (t) => (t.lists = { Route_ResourceQuantityRequirements: { added: [{ ResourceType: own(res), Cost: 1 }] } }));
    expect(noWay(issuesOf(res, road))[0]?.message).toMatch(/needs a supply of it that nothing gives/);
  });

  it('being scattered, a building, an ability, a starting amount or city-states each give it a way in, and an improvement turning it up does not', () => {
    const res = helium();
    const plant = { ...newBuilding('Helium Plant'), row: { new: 'BUILDING_FACTORY' }, lists: { Building_ResourceQuantity: { added: [{ ResourceType: own(res), Quantity: 2 }] } } };
    expect(noWay(issuesOf(res, plant))).toEqual([]);
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Trait_FreeResourceFirstXCities: { added: [{ ResourceType: own(res), ResourceQuantity: 2, NumCities: 1 }] } };
    expect(noWay(issuesOf(res, civ))).toEqual([]);
    // A change to a game building, too.
    const factory = change('building', 'BUILDING_FACTORY', (t) => (t.lists = { Building_ResourceQuantity: { added: [{ ResourceType: own(res), Quantity: 1 }] } }));
    expect(noWay(issuesOf(res, factory))).toEqual([]);
    expect(noWay(issuesOf({ ...helium(), columns: { StartingResourceQuantity: 1 } }))).toEqual([]);
    expect(noWay(issuesOf({ ...helium(), columns: { OnlyMinorCivs: 1 } }))).toEqual([]);
    const found = { ...helium(), lists: { Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_MINE', ResourceMakesValid: 1, ResourceTrade: 1, DiscoveryRand: 50 }] } } };
    expect(noWay(issuesOf(found))).toHaveLength(1);
    expect(noWay(issuesOf({ ...found, ext: { scatterPerCivilization: 1 } }))).toEqual([]);
  });

  it('a giver of none still warns: a building giving 0, an ability for 0 cities', () => {
    const res = helium();
    const plant = { ...newBuilding('Helium Plant'), row: { new: 'BUILDING_FACTORY' }, lists: { Building_ResourceQuantity: { added: [{ ResourceType: own(res), Quantity: 0 }] } } };
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Trait_FreeResourceFirstXCities: { added: [{ ResourceType: own(res), ResourceQuantity: 2, NumCities: 0 }] } };
    expect(noWay(issuesOf(res, plant, civ))).toHaveLength(1);
  });

  it('a bonus resource needs a way onto a tile, unless something needs a supply of it', () => {
    const rye = { ...newResource('Rye'), row: { new: 'RESOURCE_WHEAT' }, columns: { StartingResourceQuantity: 2 } };
    const [issue] = noWay(issuesOf(rye));
    expect(issue?.message).toMatch(/A bonus resource counts only on a tile, unless something needs a supply of it/);
    expect(issue?.message).not.toMatch(/mercantile city-states/);
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Trait_FreeResourceFirstXCities: { added: [{ ResourceType: own(rye), ResourceQuantity: 1, NumCities: 2 }] } };
    expect(noWay(issuesOf(rye, civ))).toEqual([]);
    // Needed and supplied by a building: it counts.
    const mill = { ...newBuilding('Rye Mill'), row: { new: 'BUILDING_WATERMILL' }, lists: { Building_ResourceQuantity: { added: [{ ResourceType: own(rye), Quantity: 2 }] } } };
    const brewer = { ...newUnit('Brewer'), row: { new: 'UNIT_WORKER' }, lists: { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: own(rye), Cost: 1 }] } } };
    expect(noWay(issuesOf({ ...rye, columns: {} }, mill, brewer))).toEqual([]);
  });

  it('a building that needs it nearby needs a tile giver', () => {
    const res = { ...helium(), columns: { StartingResourceQuantity: 2 } };
    const lab = { ...newBuilding('Lab'), row: { new: 'BUILDING_LABORATORY' }, lists: { Building_LocalResourceAnds: { added: [{ ResourceType: own(res) }] } } };
    expect(issuesOf(res, lab).filter((i) => /“Lab” needs a tile of it near the city/.test(i.message))).toHaveLength(1);
  });

  it('a bonus resource from city-states gives players nothing', () => {
    const rye = { ...newResource('Rye'), row: { new: 'RESOURCE_WHEAT' }, columns: { OnlyMinorCivs: 1 } };
    expect(issuesOf(rye).filter((i) => /it is a bonus resource with “Given by mercantile city-states”: only the city-state gets anything from it/.test(i.message))).toHaveLength(1);
  });

  it('a change to a game resource the maps place is never told', () => {
    expect(noWay(issuesOf(change('resource', 'RESOURCE_IRON', (t) => (t.columns = { StartingResourceQuantity: 0, OnlyMinorCivs: 0 }))))).toEqual([]);
  });

  it('a civilization’s resource is quiet when another way gives it', () => {
    const mace = { ...newResource('Mace'), row: { new: 'RESOURCE_NUTMEG' } };
    const plant = { ...newBuilding('Spice House'), row: { new: 'BUILDING_MARKET' }, lists: { Building_ResourceQuantity: { added: [{ ResourceType: own(mace), Quantity: 1 }] } } };
    expect(civLuxury(issuesOf(mace, plant))).toEqual([]);
  });

  it('a civilization on a resource the random map scripts place: they still place it', () => {
    const [issue] = civLuxury(issuesOf(change('resource', 'RESOURCE_WHEAT', (t) => (t.columns = { CivilizationType: 'CIVILIZATION_AMERICA' }))));
    expect(issue?.message).toMatch(/The random map scripts still place it, but the ready-made maps that place resources at random no longer do/);
    expect(issue?.message).not.toMatch(/never placed/);
  });

  it('unique luxuries with no copies give nothing; every ability of the leader counts', () => {
    const civ = newCivilization('Atlantis');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, UniqueLuxuryCities: 1, UniqueLuxuryQuantity: 0 };
    const pearl = { ...newResource('Sea Pearl'), row: { new: 'RESOURCE_PEARLS' }, columns: { CivilizationType: own(civ) } };
    expect(civLuxury(issuesOf(pearl, civ)).map((i) => i.message)).toEqual([expect.stringMatching(/“Copies of each unique luxury” 0, so its cities get none of them/)]);
    // A second ability for Indonesia's leader with one more city: a fourth resource of Indonesia is given.
    const extra = change('leader', 'LEADER_GAJAH_MADA', (t) => (t.lists = { Leader_Traits: { added: [{ TraitType: 'TRAIT_RIVER_EXPANSION' }] } }));
    const more = change('trait', 'TRAIT_RIVER_EXPANSION', (t) => (t.columns = { UniqueLuxuryCities: 1 }));
    const mace = { ...newResource('Mace'), row: { new: 'RESOURCE_NUTMEG' } };
    expect(civLuxury(issuesOf(mace))).toHaveLength(1);
    expect(civLuxury(issuesOf(mace, extra, more))).toEqual([]);
  });

  it('a resource of a civilization of this mod whose ability hands out unique luxuries is given; names are typed names', () => {
    const p = newProject('Rules', 'T', { typePrefix: 'ABC' });
    p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
    const civ = newCivilization('Atlantis');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, UniqueLuxuryCities: 1, UniqueLuxuryQuantity: 2 };
    const civType = componentTypeName('civilization', civ, 'ABC');
    const pearl = { ...newResource('Sea Pearl'), row: { new: 'RESOURCE_PEARLS' }, columns: { CivilizationType: civType } };
    const second = { ...newResource('Sea Glass'), row: { new: 'RESOURCE_PEARLS' }, columns: { CivilizationType: civType } };
    p.components.push(civ, pearl, second);
    const issues = validateProject(p);
    expect(issues.filter((i) => i.componentId === pearl.id && /unique|random map scripts/.test(i.message))).toEqual([]);
    const said = issues.filter((i) => i.componentId === second.id && /come first, so this one is never given/.test(i.message));
    expect(said.map((i) => i.message)).toEqual([expect.stringMatching(/: Sea Pearl come first/)]);
    expect(said[0]!.message).not.toMatch(/ABC|SEA_PEARL/);
  });

  it('an ability’s first cities cannot hold a resource only city-states get', () => {
    const lacquer = { ...newResource('Lacquer'), row: { new: 'RESOURCE_PORCELAIN' }, columns: { OnlyMinorCivs: 1 } };
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Trait_FreeResourceFirstXCities: { added: [{ ResourceType: own(lacquer), ResourceQuantity: 1, NumCities: 1 }] } };
    expect(issuesOf(lacquer, civ).filter((i) => /“Atlantis” \(its first cities\) would put it on a tile, but .* so that never happens/.test(i.message))).toHaveLength(1);
  });

  it('a copy of a city-state luxury that sets the box itself is not told it kept it', () => {
    const lacquer = { ...newResource('Lacquer'), row: { new: 'RESOURCE_PORCELAIN' }, columns: { OnlyMinorCivs: 1 } };
    expect(issuesOf(lacquer).filter((i) => /it keeps “Given by mercantile city-states”/.test(i.message))).toEqual([]);
  });
});
