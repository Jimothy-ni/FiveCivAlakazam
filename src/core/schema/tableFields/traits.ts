/**
 * The Traits table's friendly fields: every column of a civilization's unique
 * ability, grouped by what a player wants it to do (the tweak editor's groups
 * fold into these).
 *
 * The civilization editor shows each group as a fold of its "Unique ability"
 * tab, with the typed controls for the ability's child tables (yields, free
 * promotions, more of a resource …) in the same folds; a tweak of a base
 * ability reads the same groups. `FreeBuilding`, `FreeUnit` and
 * `FreeUnitPrereqTech` are placed first in their folds by the civilization
 * editor (TRAIT_OWN_BOXES), and stay in their groups so a change can set them.
 *
 * Every base value a hint cites is in {@link CITED} (checked against
 * docs/reference/civ5db by tests/cited-values.test.ts), with the leader
 * personality examples of civ5data's PERSONALITY_FIELDS.
 */

import { RARELY_USED } from '../../vocabulary';
import { PERSONALITY_FIELDS } from '../civ5data';
import { f, n, pick, yes } from './build';
import { BUILDINGS, IMPROVEMENTS, TECHS, GIVEN_UNIT_CLASSES } from './choices';
import type { CitedValue, TableFields } from './types';

/** The fold ids of the "Unique ability" tab, in the order shown. */
/**
 * What any bonus above 0 to influence with city-states also does: CvMinorCivAI::IsPlayerHasOpenBordersAutomatically
 * (CvMinorCivAI.cpp 6290) asks only whether the ability's CityStateFriendshipModifier is above 0.
 */
const CITY_STATE_ENTRY = 'Any number above 0 also lets its units enter city-states’ land freely, as a friend’s do.';

export const TRAIT_GOALS = ['yields', 'military', 'growth', 'greatPeople', 'wonders', 'diplomacy', 'resources', 'freeUnits', 'naturalWonders', 'rare'] as const;
export type TraitGoal = (typeof TRAIT_GOALS)[number];

/**
 * Traits columns a new civilization's editor places itself, first in their goal's fold (its free building, its free
 * unit and the technology that gives it), so they are left out of these groups there. They are columns of its
 * `ext.ability.columns` with the words below, as a change to a game ability sets them in its groups.
 */
export const TRAIT_OWN_BOXES: ReadonlySet<string> = new Set(['FreeBuilding', 'FreeUnit', 'FreeUnitPrereqTech']);

export const TRAITS_FIELDS: TableFields = {
  featured: ['ID', 'Type'],
  hidden: [
    { column: 'Description', reason: 'Written from the ability description on the Unique ability tab.' },
    { column: 'ShortDescription', reason: 'Written from the ability name on the Unique ability tab.' },
  ],
  tabs: [{ id: 'ability', label: 'Unique ability' }],
  groups: [
    {
      id: 'yields',
      label: 'Extra yields',
      tab: 'ability',
      numbers: [
        n('CityCultureBonus', 'Culture per city', 'Culture every city makes each turn on top of its own. No civilization of the game uses it.'),
        n('CityConnectionTradeRouteChange', 'Gold per connected city', 'Extra gold from each city connected to the capital by road or harbour. No civilization of the game uses it.'),
        n('NumTradeRoutesModifier', 'More trade routes (%)', 'Percent more trade route slots. Venice uses 100, which doubles them.'),
        n('TradeRouteResourceModifier', 'Trade route gold from differing resources (%)', 'For the part of the route’s gold that comes from resources only one of the two cities has. Portugal: 100.\nIt is for routes to another civilization. 100 doubles that part.'),
        n('LandTradeRouteRangeBonus', 'Longer land trade routes', 'Extra tiles a caravan can reach. Arabia uses 5.'),
        n('TradeReligionModifier', 'Religion spread by trade routes (%)', 'Percent more religious pressure carried by trade routes. Arabia uses 100.'),
        n('TradeBuildingModifier', 'Trade route bonus from buildings (%)', 'No civilization of the game uses it.'),
        n('CultureBuildingYieldChange', 'Extra culture from culture buildings', 'Every building that makes culture makes this much more. No civilization of the game uses it.'),
      ],
      flags: [
        f('FaithFromUnimprovedForest', 'Faith from forests near cities', 'Cities next to unimproved forests make more faith. The Celts use it.'),
        f('TechBoostFromCapitalScienceBuildings', 'Science for building science buildings in the capital', 'Korea uses it.'),
        f('MayaCalendarBonuses', 'The Maya calendar (only for the Maya)', 'A free Great Person each cycle. No other civilization can have it.\nThe cycle is that of the Maya long count, once the ability’s technology is known. It works only for the first ability in the game that has it, the Maya’s.'),
        f('RiverTradeRoad', 'Caravans prefer rivers', 'Trade units choose paths along rivers as they do along roads.\nIt does not connect cities. No civilization of the game uses it.'),
      ],
    },
    {
      id: 'military',
      label: 'Military',
      tab: 'ability',
      numbers: [
        n('LevelExperienceModifier', 'Experience needed to promote (%)', 'Negative means faster promotions: -25 means 25% less experience. The Zulus use -25.'),
        n('GreatGeneralRateModifier', 'Great General rate (%)', 'Percent faster Great Generals. China uses 50.'),
        n('GreatGeneralExtraBonus', 'Great General combat bonus (%)', 'Extra combat bonus for units near a Great General. China uses 15.'),
        n('CombatBonusVsLargerCiv', 'Combat bonus against bigger civilizations (%)', 'Against civilizations with more cities, but not in ranged attacks; Ethiopia uses 20.'),
        // CvUnit.cpp GetGenericMaxStrengthModifier (10006-10020): only on a tile its owner owns, and per unit
        // (IsHigherTechThan compares the two units' own technologies), not per civilization.
        n(
          'CombatBonusVsHigherTech',
          'Combat bonus in your land against units of a costlier technology (%)',
          'Only on tiles you own, against a unit whose technology costs more than the one your unit needs.\nIt does not count for ranged attacks. No civilization of the game uses it.'
        ),
        n('CityStateCombatModifier', 'Combat bonus against city-states (%)', 'Mongolia uses 30.'),
        n('CultureFromKills', 'Culture from kills (% of enemy strength)', 'Culture for each enemy unit killed, as a percent of its strength. The Aztecs use 100.'),
        n('FaithFromKills', 'Faith from kills (% of enemy strength)', 'No civilization of the game uses it.'),
        n('ExtraEmbarkMoves', 'Extra embarked movement', 'Extra moves for units carried on water. England uses 2, Denmark 1.'),
        n('LandUnitMaintenanceModifier', 'Land unit upkeep (%)', 'Negative means cheaper. Germany uses -25.'),
        n('NavalUnitMaintenanceModifier', 'Naval unit upkeep (%)', 'Negative means cheaper. The Ottomans use -66.'),
        n('LandBarbarianConversionPercent', 'Chance to win over a barbarian camp (%)', 'Chance that the units of a barbarian camp you clear join you. Germany uses 67.'),
        n('LandBarbarianConversionExtraUnits', 'Extra units won from a barbarian camp', 'More copies of the unit guarding the camp.\nNeeds a chance above 0 in the box above. No civilization of the game uses it.'),
        n('SeaBarbarianConversionPercent', 'Chance to win over a barbarian ship (%)', 'No civilization of the game uses it.'),
        n('PlunderModifier', 'Gold from plunder (%)', 'Only whole hundreds count: 100 doubles gold from camps and captured cities, -1 to -199 leaves none.\n-200 or less costs you gold instead. Songhai: 200. 200 gives three times as much, 1 to 99 do nothing.'),
        n('RazeSpeedModifier', 'Razing speed (%)', 'Percent faster razing of captured cities. The Huns use 100.'),
        n('NearbyImprovementCombatBonus', 'Combat bonus near an improvement (%)', 'For units close to the improvement picked below; Polynesia uses 10 near its Moai.'),
        { ...n('NearbyImprovementBonusRange', 'How near, in tiles', 'Polynesia uses 2.'), max: 20, limitWhy: 'the game looks through every tile that near in each fight, and more makes turns very slow' },
        n('UnresearchedTechBonusFromKills', 'Science from kills (% of a technology)', 'For a unit whose technology you do not know, this share of what the technology costs.\nYou gain it towards that technology. No civilization of the game uses it.'),
      ],
      texts: [pick('CombatBonusImprovement', 'Improvement that gives the combat bonus', 'Needed for “Combat bonus near an improvement” above. Polynesia uses its Moai.', IMPROVEMENTS, 'None')],
      flags: [
        f('FightWellDamaged', 'Units fight at full strength when damaged', 'Japan uses it.'),
        f('MoveFriendlyWoodsAsRoad', 'Forests and jungles in your land act as roads', 'The Iroquois use it.'),
        f('FasterInHills', 'Faster movement in hills', 'The Inca use it.'),
        f('FasterAlongRiver', 'Faster movement along rivers', 'No civilization of the game uses it.'),
        f('EmbarkedAllWater', 'Embarked units may enter deep ocean from the start', 'Polynesia uses it.'),
        f('EmbarkedToLandFlatCost', 'Landing from the sea costs one move', 'Denmark uses it.'),
        f('CrossesMountainsAfterGreatGeneral', 'Crosses mountains once it has a Great General', 'Carthage uses it.'),
        f('TechFromCityConquer', 'A technology for each city captured', 'Assyria uses it.'),
      ],
    },
    {
      id: 'growth',
      label: 'Growth, land and happiness',
      tab: 'ability',
      numbers: [
        n('PlotBuyCostModifier', 'Tile purchase cost (%)', 'Negative means cheaper: -50 halves the price. America uses -50.'),
        n('PlotCultureCostModifier', 'Culture needed for borders to grow (%)', 'Negative means borders grow faster. No civilization of the game uses it.'),
        n('ExtraFoundedCityTerritoryClaimRange', 'Extra land for new cities', 'New cities start with this many more tiles. The Shoshone use 8.'),
        n('CityUnhappinessModifier', 'Unhappiness from number of cities change (%)', 'Percent more unhappiness from each city; negative means less. India uses 100.'),
        n('PopulationUnhappinessModifier', 'Unhappiness from population change (%)', 'Negative means less. India uses -50.'),
        n('LuxuryHappinessRetention', 'Happiness kept from traded-away luxuries (%)', 'The Netherlands use 50.'),
        n('ImprovementMaintenanceModifier', 'Road and railway upkeep (%)', 'Negative means cheaper. The Inca use -50.'),
        n('WorkerSpeedModifier', 'Worker speed (%)', 'Percent faster improvement building. No civilization of the game uses it.'),
      ],
      flags: [
        f('NoHillsImprovementMaintenance', 'No road upkeep on hills', 'The Inca use it.'),
        f('StaysAliveZeroCities', 'Stays in the game with no cities', 'No civilization of the game uses it.'),
      ],
    },
    {
      id: 'greatPeople',
      label: 'Great people and golden ages',
      tab: 'ability',
      numbers: [
        n('GreatPeopleRateModifier', 'Great People rate (%)', 'For example, 25 means Great People appear 25% faster.'),
        n('GreatScientistRateModifier', 'Great Scientist rate (%)', 'Babylon uses 50.'),
        n('DOFGreatPersonModifier', 'Great People rate with each friend (%)', 'For each declared friendship, for both of you. Sweden uses 10.'),
        n('GoldenAgeDurationModifier', 'Golden age duration (%)', 'For example, 50 means golden ages last 50% longer. Persia uses 50.'),
        n('GoldenAgeMoveChange', 'Golden age movement', 'Extra moves for every unit during a golden age. Persia uses 1.'),
        n('GoldenAgeCombatModifier', 'Golden age combat bonus (%)', 'Persia uses 10.'),
        n('GoldenAgeTourismModifier', 'Golden age tourism (%)', 'Brazil uses 100.'),
        n('GoldenAgeGreatArtistRateModifier', 'Golden age Great Artist rate (%)', 'Brazil uses 50.'),
        n('GoldenAgeGreatMusicianRateModifier', 'Golden age Great Musician rate (%)', 'Brazil uses 50.'),
        n('GoldenAgeGreatWriterRateModifier', 'Golden age Great Writer rate (%)', 'Brazil uses 50.'),
      ],
    },
    {
      id: 'wonders',
      label: 'Wonders, buildings, policies and religion',
      tab: 'ability',
      numbers: [
        n('WonderProductionModifier', 'Wonder production (%)', 'For example, 20 means 20% faster on all wonders; Egypt uses 20.'),
        n('CapitalBuildingModifier', 'Faster buildings the capital already has (%)', 'In your other cities. Rome uses 25.'),
        n('CapitalThemingBonusModifier', 'Capital theming bonus (%)', 'Percent more from themed Great Work collections in the capital. France uses 100.'),
        n('PolicyCostModifier', 'Policy cost change (%)', 'Negative means cheaper: -10 makes social policies 10% cheaper. No civilization of the game uses it.'),
      ],
      texts: [
        pick(
          'FreeBuilding',
          'Free building in every city',
          'Every city gets this building free where it could be built.\nFor example, Carthage: a free Harbor in every coastal city. To give every city an effect no setting here offers (+1 Production, say), make a building nobody can build (“Nobody (only given free)” under Who can build it?), give it the effect, and pick it here.',
          BUILDINGS,
          'None'
        ),
      ],
      flags: [yes('FreeSocialPoliciesPerEra', 'A free social policy each era', 'Each time a new era is reached. Any number gives only one. Poland uses it.'), f('BonusReligiousBelief', 'Extra belief when founding a religion', 'Byzantium uses it.')],
    },
    {
      id: 'diplomacy',
      label: 'Diplomacy, city-states and spies',
      tab: 'ability',
      numbers: [
        n('CityStateFriendshipModifier', 'City-state influence (%)', `Influence with city-states falls slower and recovers faster; Greece uses 100.\n${CITY_STATE_ENTRY}`),
        n('CityStateBonusModifier', 'More from friendly city-states (%)', 'Percent more food, culture and faith from friendly city-states. Siam uses 50.'),
        n('GreatPersonGiftInfluence', 'Influence for giving a Great Person to a city-state', 'Only an ability with a number here lets a player give one at all. Sweden: 90.\nAny Great Person may be given except a Great Prophet, or another that spreads or defends a religion.'),
        n('AfraidMinorPerTurnInfluence', 'Influence each turn with afraid city-states (hundredths)', '100 is 1 influence a turn, with each city-state afraid enough to give you tribute.\nYou must have met them. No civilization of the game uses it.'),
        n('ExtraSpies', 'Extra spies', 'England uses 1.'),
      ],
      flags: [
        f('AbleToAnnexCityStates', 'Can take over allied city-states', 'Austria uses it.'),
        f('NoAnnexing', 'Only one city, the rest puppets', 'Captured cities stay puppets, and it can never found a second city: add the Settler to “Cannot train” too.\nIt can still train Settlers, which could found nothing. Venice has the Settler on that list.'),
        f('AngerFreeIntrusionOfCityStates', 'City-states do not mind its units in their land', '“City-state influence (%)” above 0 gives this too. No civilization of the game uses it.'),
      ],
    },
    {
      id: 'resources',
      label: 'Resources',
      tab: 'ability',
      numbers: [
        n('UniqueLuxuryCities', 'Cities that get a unique luxury', 'The first this many cities each get a luxury that “Belongs to a civilization’s ability”. Indonesia: 3.\nThe cities are those it founds. That is a setting of each resource. To give one of the game’s resources instead, use “A resource in your first cities”.'),
        n('UniqueLuxuryQuantity', 'Copies of each unique luxury', 'Indonesia uses 2.'),
      ],
      flags: [f('UniqueLuxuryRequiresNewArea', 'Unique luxuries only on other landmasses', 'Only one city on each landmass gets one, and none on that of the capital. Indonesia uses it.')],
    },
    {
      id: 'freeUnits',
      label: 'Free units',
      tab: 'ability',
      texts: [
        pick('FreeUnit', 'Free unit', 'One unit of this kind, given once.\nIf the civilization has its own version of that unit, it gets that one. For example, Babylon: a free Great Scientist.', GIVEN_UNIT_CLASSES, 'None'),
        pick('FreeUnitPrereqTech', 'Given when you research', 'None: it comes at the start of the game. Babylon gets its Great Scientist at Writing.', TECHS, 'None: at the start of the game'),
      ],
    },
    {
      id: 'naturalWonders',
      label: 'Natural wonders',
      tab: 'ability',
      numbers: [
        n('NaturalWonderFirstFinderGold', 'Gold for finding a natural wonder first', 'Spain uses 500.'),
        n('NaturalWonderSubsequentFinderGold', 'Gold for finding a natural wonder later', 'Spain uses 100.'),
        n('NaturalWonderYieldModifier', 'Natural wonder yields (%)', 'Spain uses 100.'),
        n('NaturalWonderHappinessModifier', 'Happiness from natural wonders (%)', 'Spain uses 100.'),
      ],
    },
    {
      id: 'rare',
      label: RARELY_USED,
      tab: 'ability',
      numbers: [
        n('MaxGlobalBuildingProductionModifier', 'Extra world wonder production (%)', 'Adds to the wonder bonus, world wonders only. No civilization of the game uses it.'),
        n('MaxTeamBuildingProductionModifier', 'Extra team wonder production (%)', 'No civilization of the game uses it.'),
        n('MaxPlayerBuildingProductionModifier', 'Extra national wonder production (%)', 'No civilization of the game uses it.'),
      ],
      texts: [
        pick('PrereqTech', 'Starts working at', 'The ability does nothing until this technology.\nThe Maya calendar starts at Theology. With a technology here these never start, as the game gives them once, when a game begins: extra yield in every city, percent more of a yield, +1 on tiles that make plenty, the free building in every city, the wonder production bonuses, the experience needed to promote, the prices of tiles in gold and culture, gold per connected city and road upkeep.', TECHS, 'None: works from the start'),
        pick('ObsoleteTech', 'Stops working at', 'No civilization of the game uses it.\nThese are given once, when a game begins, and are kept after it: extra yield in every city, percent more of a yield, +1 on tiles that make plenty, the free building in every city, the wonder production bonuses, the experience needed to promote, the prices of tiles in gold and culture, gold per connected city and road upkeep.', TECHS, 'None: never stops working'),
        pick('FreeBuildingOnConquest', 'Free building in every captured city', /* game test G498 */ 'Given even where it could not be built, such as a Harbor inland.\nA city given to it or bought counts too. The free building in every city is not given where it could not be built. No civilization of the game uses it.', BUILDINGS, 'None'),
      ],
    },
  ],
};

/** Base values the hints above (and the leader personality hints) cite. */
export const CITED: CitedValue[] = [
  { table: 'Traits', type: 'TRAIT_SUPER_CITY_STATE', column: 'NumTradeRoutesModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_EXTRA_TRADE', column: 'TradeRouteResourceModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_LAND_TRADE_GOLD', column: 'LandTradeRouteRangeBonus', value: 5 },
  { table: 'Traits', type: 'TRAIT_LAND_TRADE_GOLD', column: 'TradeReligionModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_FAITH_FROM_NATURE', column: 'FaithFromUnimprovedForest', value: 1 },
  { table: 'Traits', type: 'TRAIT_SCHOLARS_JADE_HALL', column: 'TechBoostFromCapitalScienceBuildings', value: 1 },
  { table: 'Traits', type: 'TRAIT_LONG_COUNT', column: 'MayaCalendarBonuses', value: 1 },
  { table: 'Traits', type: 'TRAIT_BUFFALO_HORNS', column: 'LevelExperienceModifier', value: -25 },
  { table: 'Traits', type: 'TRAIT_ART_OF_WAR', column: 'GreatGeneralRateModifier', value: 50 },
  { table: 'Traits', type: 'TRAIT_ART_OF_WAR', column: 'GreatGeneralExtraBonus', value: 15 },
  { table: 'Traits', type: 'TRAIT_BONUS_AGAINST_TECH', column: 'CombatBonusVsLargerCiv', value: 20 },
  { table: 'Traits', type: 'TRAIT_TERROR', column: 'CityStateCombatModifier', value: 30 },
  { table: 'Traits', type: 'TRAIT_CULTURE_FROM_KILLS', column: 'CultureFromKills', value: 100 },
  { table: 'Traits', type: 'TRAIT_OCEAN_MOVEMENT', column: 'ExtraEmbarkMoves', value: 2 },
  { table: 'Traits', type: 'TRAIT_VIKING_FURY', column: 'ExtraEmbarkMoves', value: 1 },
  { table: 'Traits', type: 'TRAIT_CONVERTS_LAND_BARBARIANS', column: 'LandUnitMaintenanceModifier', value: -25 },
  { table: 'Traits', type: 'TRAIT_CONVERTS_SEA_BARBARIANS', column: 'NavalUnitMaintenanceModifier', value: -66 },
  { table: 'Traits', type: 'TRAIT_CONVERTS_LAND_BARBARIANS', column: 'LandBarbarianConversionPercent', value: 67 },
  { table: 'Traits', type: 'TRAIT_AMPHIB_WARLORD', column: 'PlunderModifier', value: 200 },
  { table: 'Traits', type: 'TRAIT_RAZE_AND_HORSES', column: 'RazeSpeedModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_WAYFINDING', column: 'NearbyImprovementCombatBonus', value: 10 },
  { table: 'Traits', type: 'TRAIT_WAYFINDING', column: 'NearbyImprovementBonusRange', value: 2 },
  { table: 'Traits', type: 'TRAIT_WAYFINDING', column: 'CombatBonusImprovement', value: 'IMPROVEMENT_MOAI' },
  { table: 'Traits', type: 'TRAIT_FIGHT_WELL_DAMAGED', column: 'FightWellDamaged', value: 1 },
  { table: 'Traits', type: 'TRAIT_IGNORE_TERRAIN_IN_FOREST', column: 'MoveFriendlyWoodsAsRoad', value: 1 },
  { table: 'Traits', type: 'TRAIT_GREAT_ANDEAN_ROAD', column: 'FasterInHills', value: 1 },
  { table: 'Traits', type: 'TRAIT_WAYFINDING', column: 'EmbarkedAllWater', value: 1 },
  { table: 'Traits', type: 'TRAIT_VIKING_FURY', column: 'EmbarkedToLandFlatCost', value: 1 },
  { table: 'Traits', type: 'TRAIT_PHOENICIAN_HERITAGE', column: 'CrossesMountainsAfterGreatGeneral', value: 1 },
  { table: 'Traits', type: 'TRAIT_SLAYER_OF_TIAMAT', column: 'TechFromCityConquer', value: 1 },
  { table: 'Traits', type: 'TRAIT_RIVER_EXPANSION', column: 'PlotBuyCostModifier', value: -50 },
  { table: 'Traits', type: 'TRAIT_GREAT_EXPANSE', column: 'ExtraFoundedCityTerritoryClaimRange', value: 8 },
  { table: 'Traits', type: 'TRAIT_POPULATION_GROWTH', column: 'CityUnhappinessModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_POPULATION_GROWTH', column: 'PopulationUnhappinessModifier', value: -50 },
  { table: 'Traits', type: 'TRAIT_LUXURY_RETENTION', column: 'LuxuryHappinessRetention', value: 50 },
  { table: 'Traits', type: 'TRAIT_GREAT_ANDEAN_ROAD', column: 'ImprovementMaintenanceModifier', value: -50 },
  { table: 'Traits', type: 'TRAIT_GREAT_ANDEAN_ROAD', column: 'NoHillsImprovementMaintenance', value: 1 },
  { table: 'Traits', type: 'TRAIT_INGENIOUS', column: 'GreatScientistRateModifier', value: 50 },
  { table: 'Traits', type: 'TRAIT_DIPLOMACY_GREAT_PEOPLE', column: 'DOFGreatPersonModifier', value: 10 },
  { table: 'Traits', type: 'TRAIT_ENHANCED_GOLDEN_AGES', column: 'GoldenAgeDurationModifier', value: 50 },
  { table: 'Traits', type: 'TRAIT_ENHANCED_GOLDEN_AGES', column: 'GoldenAgeMoveChange', value: 1 },
  { table: 'Traits', type: 'TRAIT_ENHANCED_GOLDEN_AGES', column: 'GoldenAgeCombatModifier', value: 10 },
  { table: 'Traits', type: 'TRAIT_CARNIVAL', column: 'GoldenAgeTourismModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_CARNIVAL', column: 'GoldenAgeGreatArtistRateModifier', value: 50 },
  { table: 'Traits', type: 'TRAIT_CARNIVAL', column: 'GoldenAgeGreatMusicianRateModifier', value: 50 },
  { table: 'Traits', type: 'TRAIT_CARNIVAL', column: 'GoldenAgeGreatWriterRateModifier', value: 50 },
  { table: 'Traits', type: 'TRAIT_WONDER_BUILDER', column: 'WonderProductionModifier', value: 20 },
  { table: 'Traits', type: 'TRAIT_CAPITAL_BUILDINGS_CHEAPER', column: 'CapitalBuildingModifier', value: 25 },
  { table: 'Traits', type: 'TRAIT_ENHANCED_CULTURE', column: 'CapitalThemingBonusModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_SOLIDARITY', column: 'FreeSocialPoliciesPerEra', value: 1 },
  { table: 'Traits', type: 'TRAIT_PHOENICIAN_HERITAGE', column: 'FreeBuilding', value: 'BUILDING_HARBOR' },
  { table: 'Traits', type: 'TRAIT_EXTRA_BELIEF', column: 'BonusReligiousBelief', value: 1 },
  { table: 'Traits', type: 'TRAIT_CITY_STATE_FRIENDSHIP', column: 'CityStateFriendshipModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_CITY_STATE_BONUSES', column: 'CityStateBonusModifier', value: 50 },
  { table: 'Traits', type: 'TRAIT_DIPLOMACY_GREAT_PEOPLE', column: 'GreatPersonGiftInfluence', value: 90 },
  { table: 'Traits', type: 'TRAIT_OCEAN_MOVEMENT', column: 'ExtraSpies', value: 1 },
  { table: 'Traits', type: 'TRAIT_ANNEX_CITY_STATE', column: 'AbleToAnnexCityStates', value: 1 },
  { table: 'Traits', type: 'TRAIT_SUPER_CITY_STATE', column: 'NoAnnexing', value: 1 },
  { table: 'Traits', type: 'TRAIT_SPICE', column: 'UniqueLuxuryCities', value: 3 },
  { table: 'Traits', type: 'TRAIT_SPICE', column: 'UniqueLuxuryQuantity', value: 2 },
  { table: 'Traits', type: 'TRAIT_SPICE', column: 'UniqueLuxuryRequiresNewArea', value: 1 },
  { table: 'Traits', type: 'TRAIT_INGENIOUS', column: 'FreeUnit', value: 'UNITCLASS_SCIENTIST' },
  { table: 'Traits', type: 'TRAIT_INGENIOUS', column: 'FreeUnitPrereqTech', value: 'TECH_WRITING' },
  { table: 'Traits', type: 'TRAIT_SEVEN_CITIES', column: 'NaturalWonderFirstFinderGold', value: 500 },
  { table: 'Traits', type: 'TRAIT_SEVEN_CITIES', column: 'NaturalWonderSubsequentFinderGold', value: 100 },
  { table: 'Traits', type: 'TRAIT_SEVEN_CITIES', column: 'NaturalWonderYieldModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_SEVEN_CITIES', column: 'NaturalWonderHappinessModifier', value: 100 },
  { table: 'Traits', type: 'TRAIT_LONG_COUNT', column: 'PrereqTech', value: 'TECH_THEOLOGY' },
  // Leader personality examples (civ5data PERSONALITY_FIELDS).
  ...PERSONALITY_FIELDS.flatMap((p) => p.examples.map((e): CitedValue => ({ table: 'Leaders', type: e.leader, column: p.column, value: e.value }))),
  // The leader flavour note: "Montezuma has Offence 9 and Darius 3".
  { table: 'Leader_Flavors', type: 'LEADER_MONTEZUMA', column: 'Flavor', value: 9, where: { FlavorType: 'FLAVOR_OFFENSE' } },
  { table: 'Leader_Flavors', type: 'LEADER_DARIUS', column: 'Flavor', value: 3, where: { FlavorType: 'FLAVOR_OFFENSE' } },
];
