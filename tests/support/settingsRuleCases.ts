/**
 * The cases of the rules of src/core/validate/classOwners.ts and settingsRules.ts, one on a new item and one on a change
 * to a game row each, as tests/item-rules.test.ts asks of every rule.
 */
import { newBelief, newBuilding, newCivilization, newGoodyHut, newImprovement, newPolicy, newPromotion, newResource, newTechnology, newTweak, newUnit } from '../../src/core/factory';
import { componentTypeName } from '../../src/core/ids';
import type { ModComponent, TweakComponent, TweakTarget, UnitComponent } from '../../src/core/types';

interface Case {
  make: () => { item: ModComponent; others?: ModComponent[] };
  says: RegExp;
  field: string;
  severity: 'error' | 'warning';
}
type Cases = Record<string, { new: Case | { none: string }; change: Case | { none: string } }>;

export function changeOf(target: TweakTarget, targetType: string, fill: Partial<Pick<TweakComponent, 'columns' | 'lists' | 'texts'>>): TweakComponent {
  const t = newTweak(`${targetType} changes`);
  t.area = target;
  t.row = { existing: targetType };
  return Object.assign(t, fill);
}

/** A unit only one new civilization has, and that civilization. */
export function onlyOneCivsUnit(): { unit: UnitComponent; civ: ReturnType<typeof newCivilization>; cls: string; type: string } {
  const civ = newCivilization('Atlantis');
  const unit = newUnit('Trident Guard');
  unit.row = { ...unit.row, new: 'UNIT_WARRIOR' };
  unit.ext.availability = { mode: 'exclusive', civilizationComponentId: civ.id };
  return { unit, civ, cls: componentTypeName('unitClass', unit, ''), type: componentTypeName('unit', unit, '') };
}

const freeUnit = (UnitType: string) => ({ Building_FreeUnits: { added: [{ UnitType, NumUnits: 1 }] } });
const hall = (over: object) => ({ ...newBuilding('Hall'), row: { new: 'BUILDING_MONUMENT' }, ...over }) as ModComponent;
/** A theming set no game building has. */
const themeSet = { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_1', Bonus: 3, SameEra: 1, RequiresOwner: 1, RequiresAnyButOwner: 1 };
/** A new civilization whose unique ability sets these. */
const ability = (columns: Record<string, string | number>) => {
  const c = newCivilization('Lemuria');
  c.ext.ability.columns = { ...c.ext.ability.columns, ...columns };
  return c;
};
const wonderHasNoNew = { none: 'where a natural wonder is placed has no new item' };
/** Two promotions that need each other: the first and the second. */
export function promotionPair(): [ReturnType<typeof newPromotion>, ReturnType<typeof newPromotion>] {
  const [a, b] = [newPromotion('Alpha'), newPromotion('Beta')];
  for (const p of [a, b]) p.lists = { ...p.lists, UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE' }] } };
  a.columns = { ...a.columns, PromotionPrereqOr1: componentTypeName('promotion', b, '') };
  b.columns = { ...b.columns, PromotionPrereq: componentTypeName('promotion', a, '') };
  return [a, b];
}

export const SETTINGS_RULE_CASES: Cases = {
  'building.freeUnitsOwned': {
    new: {
      make: () => {
        const { unit, civ, type } = onlyOneCivsUnit();
        return { item: hall({ lists: freeUnit(type) }), others: [civ, unit] };
      },
      says: /only Atlantis has the Trident Guard, and the game crashes when a civilization without it finishes this building/,
      field: 'Building_FreeUnits',
      severity: 'error',
    },
    change: { make: () => ({ item: changeOf('building', 'BUILDING_LIBRARY', { lists: freeUnit('UNIT_SCOUT') }) }), says: /city-states have no Scout/, field: 'Building_FreeUnits', severity: 'error' },
  },
  'building.freeBuildingOwned': {
    new: { make: () => ({ item: hall({ columns: { FreeBuilding: 'BUILDINGCLASS_WRITERS_GUILD' } }) }), says: /city-states have no Writers.? Guild/, field: 'FreeBuilding', severity: 'error' },
    change: { make: () => ({ item: changeOf('building', 'BUILDING_CN_TOWER', { columns: { FreeBuilding: 'BUILDINGCLASS_NATIONAL_EPIC' } }) }), says: /when a city-state captures a city with this building/, field: 'FreeBuilding', severity: 'warning' },
  },
  'policy.freeUnitsOwned': {
    new: {
      make: () => {
        const p = newPolicy('Shore Leave');
        p.columns = { ...p.columns, IncludesOneShotFreeUnits: 1 };
        p.lists = { ...p.lists, Policy_FreeUnitClasses: { added: [{ UnitClassType: 'UNITCLASS_GALLEY', Count: 1 }] } };
        return { item: p };
      },
      says: /no civilization has the Galley, only the barbarians/,
      field: 'Policy_FreeUnitClasses',
      severity: 'error',
    },
    change: {
      make: () => {
        const { unit, civ, cls } = onlyOneCivsUnit();
        return { item: changeOf('policy', 'POLICY_CITIZENSHIP', { lists: { Policy_FreeUnitClasses: { added: [{ UnitClassType: cls, Count: 1 }] } } }), others: [civ, unit] };
      },
      says: /only Atlantis has the Trident Guard, and the game crashes when a civilization without it adopts this policy/,
      field: 'Policy_FreeUnitClasses',
      severity: 'error',
    },
  },
  'trait.uniqueLuxuriesExist': {
    new: { make: () => ({ item: ability({ UniqueLuxuryCities: 3, UniqueLuxuryQuantity: 2 }) }), says: /3 cities get a unique luxury, but no resource belongs to Lemuria, so nothing is given/, field: 'UniqueLuxuryCities', severity: 'warning' },
    change: { make: () => ({ item: changeOf('trait', 'TRAIT_SPICE', { columns: { UniqueLuxuryCities: 5 } }) }), says: /only 3 resources belong to Indonesia, so the rest get none/, field: 'UniqueLuxuryCities', severity: 'warning' },
  },
  'trait.freeUnitOwned': {
    new: {
      make: () => {
        const c = newCivilization('Lemuria');
        c.ext.ability.columns = { ...c.ext.ability.columns, FreeUnit: 'UNITCLASS_GALLEY', FreeUnitPrereqTech: 'TECH_SAILING' };
        return { item: c };
      },
      says: /the free unit is one Lemuria cannot have: no civilization has the Galley/,
      field: 'FreeUnit',
      severity: 'error',
    },
    change: {
      make: () => {
        const { unit, civ, cls } = onlyOneCivsUnit();
        return { item: changeOf('trait', 'TRAIT_INGENIOUS', { columns: { FreeUnit: cls } }), others: [civ, unit] };
      },
      says: /the free unit is one Babylon cannot have: only Atlantis has the Trident Guard/,
      field: 'FreeUnit',
      severity: 'error',
    },
  },
  'civilization.startingUnitsOwned': {
    new: {
      make: () => {
        const c = newCivilization('Lemuria');
        c.lists = { ...c.lists, Civilization_FreeUnits: { added: [{ UnitClassType: 'UNITCLASS_GALLEY', Count: 1, UnitAIType: 'UNITAI_ATTACK_SEA' }] } };
        return { item: c };
      },
      says: /only the barbarians, so this civilization does not start with it/,
      field: 'Civilization_FreeUnits',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: changeOf('civilization', 'CIVILIZATION_AMERICA', { lists: { Civilization_FreeUnits: { added: [{ UnitClassType: 'UNITCLASS_GALLEY', Count: 1, UnitAIType: 'UNITAI_ATTACK_SEA' }] } } }) }),
      says: /only the barbarians, so this civilization does not start with it/,
      field: 'Civilization_FreeUnits',
      severity: 'warning',
    },
  },
  'gift.unitNotEveryones': {
    new: {
      make: () => {
        const { unit, civ, cls } = onlyOneCivsUnit();
        const t = newTechnology('Tides');
        t.columns = { ...t.columns, FirstFreeUnitClass: cls };
        return { item: t, others: [civ, unit] };
      },
      says: /any other civilization that is first to research this gets no unit/,
      field: 'FirstFreeUnitClass',
      severity: 'warning',
    },
    change: {
      make: () => ({ item: changeOf('leagueReward', 'LEAGUE_PROJECT_REWARD_ISS_2', { columns: { FreeUnitClass: 'UNITCLASS_GALLEY' } }) }),
      says: /no civilization has the Galley, only the barbarians, so a civilization that earns this reward gets no unit/,
      field: 'FreeUnitClass',
      severity: 'warning',
    },
  },
  'goodyHut.barbariansHaveIt': {
    new: { make: () => ({ item: { ...newGoodyHut('Ambush'), columns: { BarbarianUnitClass: 'UNITCLASS_KNIGHT', MinBarbarians: 1, BarbarianUnitProb: 50 } } }), says: /the barbarians have no Knight/, field: 'BarbarianUnitClass', severity: 'warning' },
    change: { make: () => ({ item: changeOf('goodyHut', 'GOODY_BARBARIANS_WEAK', { columns: { BarbarianUnitClass: 'UNITCLASS_KNIGHT' } }) }), says: /the barbarians have no Knight/, field: 'BarbarianUnitClass', severity: 'warning' },
  },
  'promotion.ring': {
    new: {
      make: () => {
        const [a, b] = promotionPair();
        return { item: a, others: [b] };
      },
      says: /come back to it \(Alpha needs Beta needs Alpha\)/,
      field: 'PromotionPrereqOr1',
      severity: 'error',
    },
    // Shock II needs Shock I in the game.
    change: { make: () => ({ item: changeOf('promotion', 'PROMOTION_SHOCK_1', { columns: { PromotionPrereqOr1: 'PROMOTION_SHOCK_2' } }) }), says: /Shock I needs Shock II needs Shock I/, field: 'PromotionPrereqOr1', severity: 'error' },
  },
  'promotion.extraAttacksNeedMoves': {
    new: { make: () => ({ item: { ...newPromotion('Flurry'), columns: { ExtraAttacks: 1 } } as ModComponent }), says: /turn ends with its first attack/, field: 'CanMoveAfterAttacking', severity: 'warning' },
    change: { make: () => ({ item: changeOf('promotion', 'PROMOTION_SHOCK_1', { columns: { ExtraAttacks: 1 } }) }), says: /turn ends with its first attack/, field: 'CanMoveAfterAttacking', severity: 'warning' },
  },
  'promotion.weakenRange': {
    new: { make: () => ({ item: { ...newPromotion('Dread'), columns: { NearbyEnemyCombatMod: -10, NearbyEnemyCombatRange: 5 } } as ModComponent }), says: /looks no further than 2 tiles/, field: 'NearbyEnemyCombatRange', severity: 'warning' },
    change: { make: () => ({ item: changeOf('promotion', 'PROMOTION_SHOCK_1', { columns: { NearbyEnemyCombatRange: 3 } }) }), says: /looks no further than 2 tiles/, field: 'NearbyEnemyCombatRange', severity: 'warning' },
  },
  'improvement.adjacentCultureNeedsCulture': {
    new: { make: () => ({ item: { ...newImprovement('Totem'), columns: { CultureAdjacentSameType: 1 } } as ModComponent }), says: /works only on an improvement that gives culture itself/, field: 'Improvement_Yields', severity: 'warning' },
    change: { make: () => ({ item: changeOf('improvement', 'IMPROVEMENT_FARM', { columns: { CultureAdjacentSameType: 1 } }) }), says: /works only on an improvement that gives culture itself/, field: 'Improvement_Yields', severity: 'warning' },
  },
  'improvement.terrainOfItsKind': {
    new: { none: 'a new improvement’s sea or land follows its terrains (generate/improvement.ts)' },
    change: { make: () => ({ item: changeOf('improvement', 'IMPROVEMENT_FARM', { lists: { Improvement_ValidTerrains: { added: [{ TerrainType: 'TERRAIN_COAST' }] } } }) }), says: /it is a land improvement/, field: 'Improvement_ValidTerrains', severity: 'warning' },
  },
  'resource.quantityRoom': {
    new: { make: () => ({ item: { ...newResource('Moonsteel'), lists: { Resource_QuantityTypes: { added: [11, 12, 13, 14, 15].map((Quantity) => ({ Quantity })) } } } as ModComponent }), says: /the game has room for 4/, field: 'Resource_QuantityTypes', severity: 'error' },
    change: { make: () => ({ item: changeOf('resource', 'RESOURCE_IRON', { lists: { Resource_QuantityTypes: { added: [11, 12, 13].map((Quantity) => ({ Quantity })) } } }) }), says: /it has 5 amounts per tile, but the game has room for 4/, field: 'Resource_QuantityTypes', severity: 'error' },
  },
  'resource.luxuryWithoutHappiness': {
    new: { none: 'a new luxury starts with 4 happiness (itemView.ts resourceKindColumns)' },
    change: { make: () => ({ item: changeOf('resource', 'RESOURCE_WHEAT', { columns: { ResourceClassType: 'RESOURCECLASS_LUXURY' } }) }), says: /it is a luxury now, but it gives no happiness/, field: 'Happiness', severity: 'warning' },
  },
  'resource.tradeEraNeedsStrategic': {
    new: { make: () => ({ item: { ...newResource('Amber'), columns: { ResourceClassType: 'RESOURCECLASS_LUXURY', AIStopTradingEra: 'ERA_MODERN' } } as ModComponent }), says: /read only for a strategic resource/, field: 'AIStopTradingEra', severity: 'warning' },
    change: { make: () => ({ item: changeOf('resource', 'RESOURCE_SILK', { columns: { AIStopTradingEra: 'ERA_MODERN' } }) }), says: /read only for a strategic resource/, field: 'AIStopTradingEra', severity: 'warning' },
  },
  'naturalWonder.tileThrownOut': {
    new: wonderHasNoNew,
    change: { make: () => ({ item: changeOf('naturalWonder', 'FEATURE_FUJI', { columns: { CoreTileCanBeShallowWater: 1 } }) }), says: /“Coast” does nothing while “Goes on land” is on/, field: 'CoreTileCanBeShallowWater', severity: 'warning' },
  },
  'naturalWonder.waterBesideThrownOut': {
    new: wonderHasNoNew,
    change: { make: () => ({ item: changeOf('naturalWonder', 'FEATURE_FUJI', { columns: { AdjacentTilesCareAboutPlotTypes: 1, AdjacentTilesRequireOcean: 1, RequiredNumberOfAdjacentOcean: 1 } }) }), says: /wants water beside it, but “Avoids the coast” is on/, field: 'AdjacentTilesRequireOcean', severity: 'warning' },
  },
  'building.themingRoom': {
    new: { make: () => ({ item: { ...newBuilding('Gallery'), row: { new: 'BUILDING_MUSEUM' }, lists: { Building_ThemingBonuses: { added: [themeSet] } } } as ModComponent }), says: /it has 13 theming bonuses, but the game has room for 12/, field: 'Building_ThemingBonuses', severity: 'error' },
    change: { make: () => ({ item: changeOf('building', 'BUILDING_MUSEUM', { lists: { Building_ThemingBonuses: { added: [themeSet] } } }) }), says: /Remove 1\./, field: 'Building_ThemingBonuses', severity: 'error' },
  },
  'building.themingNeedsSlots': {
    new: { make: () => ({ item: hall({ lists: { Building_ThemingBonuses: { added: [themeSet] } } }) }), says: /theming bonuses but no Great Work slots/, field: 'GreatWorkCount', severity: 'error' },
    change: { make: () => ({ item: changeOf('building', 'BUILDING_LIBRARY', { lists: { Building_ThemingBonuses: { added: [themeSet] } } }) }), says: /theming bonuses but no Great Work slots/, field: 'GreatWorkCount', severity: 'error' },
  },
  'belief.buildingBoughtWithFaith': {
    new: { make: () => ({ item: { ...newBelief('Bazaars'), lists: { Belief_BuildingClassFaithPurchase: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET' }] } } } as ModComponent }), says: /Market cannot be bought with faith yet/, field: 'Belief_BuildingClassFaithPurchase', severity: 'warning' },
    change: { make: () => ({ item: changeOf('belief', 'BELIEF_CATHEDRALS', { lists: { Belief_BuildingClassFaithPurchase: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET' }] } } }) }), says: /Market cannot be bought with faith yet/, field: 'Belief_BuildingClassFaithPurchase', severity: 'warning' },
  },
  'civilization.placedFirstNeedsCoast': {
    new: { make: () => ({ item: Object.assign(newCivilization('Lemuria'), { lists: { Civilization_Start_Place_First_Along_Ocean: { added: [{ PlaceFirst: 1 }] } } }) }), says: /does not start on the coast/, field: 'Civilization_Start_Place_First_Along_Ocean', severity: 'warning' },
    change: { make: () => ({ item: changeOf('civilization', 'CIVILIZATION_AMERICA', { lists: { Civilization_Start_Place_First_Along_Ocean: { added: [{ PlaceFirst: 1 }] } } }) }), says: /does not start on the coast/, field: 'Civilization_Start_Place_First_Along_Ocean', severity: 'warning' },
  },
  'improvement.featureStillCleared': {
    new: { none: 'a new improvement’s own worker action keeps its features (generate/improvement.ts)' },
    change: { make: () => ({ item: changeOf('improvement', 'IMPROVEMENT_FARM', { lists: { Improvement_ValidFeatures: { added: [{ FeatureType: 'FEATURE_FOREST' }] } } }) }), says: /its worker action still clears that first/, field: 'Improvement_ValidFeatures', severity: 'warning' },
  },
  'trait.moreOfAResource': {
    new: { make: () => ({ item: Object.assign(newCivilization('Lemuria'), { lists: { Trait_Terrains: { added: [{ TerrainType: 'TERRAIN_GRASS', StrategicResourceQuantityModifier: 10 }] } } }) }), says: /adds nothing: a tile usually holds 2 to 8/, field: 'Trait_Terrains', severity: 'warning' },
    change: { make: () => ({ item: changeOf('trait', 'TRAIT_STRATEGIC_RICHES', { lists: { Trait_ResourceQuantityModifiers: { added: [{ ResourceType: 'RESOURCE_COAL', ResourceQuantityModifier: 10 }] } } }) }), says: /adds nothing: a tile usually holds 3 to 7/, field: 'Trait_ResourceQuantityModifiers', severity: 'warning' },
  },
  faithPriceRoundedAway: {
    new: { make: () => ({ item: { ...newUnit('Pilgrim'), columns: { FaithCost: 9 } } as ModComponent }), says: /“Faith cost” is 9, .* what costs 0 cannot be bought/, field: 'FaithCost', severity: 'warning' },
    change: { make: () => ({ item: changeOf('building', 'BUILDING_PAGODA', { columns: { FaithCost: 14 } }) }), says: /“Faith price” is 14, .* what costs 0 cannot be bought/, field: 'FaithCost', severity: 'warning' },
  },
  'trait.extraBarbariansNeedChance': {
    new: { make: () => ({ item: ability({ LandBarbarianConversionExtraUnits: 1 }) }), says: /does nothing while “Chance to win over a barbarian camp/, field: 'LandBarbarianConversionPercent', severity: 'warning' },
    change: { make: () => ({ item: changeOf('trait', 'TRAIT_INGENIOUS', { columns: { LandBarbarianConversionExtraUnits: 1 } }) }), says: /does nothing while “Chance to win over a barbarian camp/, field: 'LandBarbarianConversionPercent', severity: 'warning' },
  },
  'trait.improvementBonusNeedsOne': {
    new: { make: () => ({ item: ability({ NearbyImprovementCombatBonus: 10 }) }), says: /near an improvement but names none/, field: 'CombatBonusImprovement', severity: 'error' },
    change: { make: () => ({ item: changeOf('trait', 'TRAIT_INGENIOUS', { columns: { NearbyImprovementCombatBonus: 10 } }) }), says: /near an improvement but names none/, field: 'CombatBonusImprovement', severity: 'error' },
  },
  'trait.mayaCalendarIsTheirs': {
    new: { make: () => ({ item: ability({ MayaCalendarBonuses: 1 }) }), says: /which is the Maya’s/, field: 'MayaCalendarBonuses', severity: 'warning' },
    change: { make: () => ({ item: changeOf('trait', 'TRAIT_INGENIOUS', { columns: { MayaCalendarBonuses: 1 } }) }), says: /which is the Maya’s/, field: 'MayaCalendarBonuses', severity: 'warning' },
  },
  'trait.givenOnceAtStart': {
    new: { make: () => ({ item: ability({ WonderProductionModifier: 20, PrereqTech: 'TECH_SAILING' }) }), says: /only starts working at Sailing, so you never get it/, field: 'PrereqTech', severity: 'warning' },
    change: { make: () => ({ item: changeOf('trait', 'TRAIT_WONDER_BUILDER', { columns: { ObsoleteTech: 'TECH_SAILING' } }) }), says: /so you keep it after the ability stops working at Sailing/, field: 'ObsoleteTech', severity: 'warning' },
  },
  'unit.resourceTestIsForShips': {
    new: { make: () => ({ item: { ...newUnit('Delver'), row: { new: 'UNIT_WARRIOR' }, columns: { PrereqResources: 1 } } as ModComponent }), says: /is only for ships/, field: 'PrereqResources', severity: 'warning' },
    change: { make: () => ({ item: changeOf('unit', 'UNIT_WARRIOR', { columns: { PrereqResources: 1 } }) }), says: /is only for ships/, field: 'PrereqResources', severity: 'warning' },
  },
  'unit.cargoNeedsRoom': {
    new: { make: () => ({ item: { ...newUnit('Barge'), row: { new: 'UNIT_TRIREME' }, columns: { SpecialCargo: 'SPECIALUNIT_FIGHTER' } } as ModComponent }), says: /has no room for any/, field: 'Unit_FreePromotions', severity: 'warning' },
    change: { make: () => ({ item: changeOf('unit', 'UNIT_TRIREME', { columns: { DomainCargo: 'DOMAIN_AIR' } }) }), says: /has no room for any/, field: 'Unit_FreePromotions', severity: 'warning' },
  },
  'unitAction.wordsReplaced': {
    new: { none: 'a unit action has no new item' },
    change: { make: () => ({ item: changeOf('unitAction', 'MISSION_DISCOVER', { texts: { Help: 'Study.' } }) }), says: /its new help is never shown/, field: 'texts.Help', severity: 'warning' },
  },
};
