/**
 * The words of the global rules (the Defines table) that are written by hand: one source, read by the Game rules
 * page's titles and hints (ruleTopics.ts ruleTitle and ruleHint), its search, the "Find" box of the side list and the
 * preview's "What this mod does". (ruleWords.ts is another thing: the words of the gameplay script
 * rules.) The featured rules' words are here too (civ5data COMMON_DEFINES keeps only their heading and scale); a rule
 * with no words here gets its title from the templates and word expansion in ruleTopics.ts.
 *
 * Each entry was checked against the released game code (CvGameCoreDLL_Expansion2 of the Firaxis DLL source) at the
 * file and line its comment names. Who reads each rule at all is
 * defineReaders.generated.ts (tools/define-readers.mjs); the notes for the rules nobody reads are READER_NOTES below.
 * A title is plain, sentence case and under 70 characters, with its unit in brackets; a sign or a scale goes in the hint.
 * Pure data.
 */
import type { DefineReader } from './defineReaders.generated';
import { WORDS } from '../vocabulary';
import { WORDS as CITIES_UNITS } from './defineWordsByGroup/citiesUnits';
import { WORDS as CULTURE_SETUP_CITY_STATES } from './defineWordsByGroup/cultureSetupCityStates';
import { WORDS as DIPLOMACY } from './defineWordsByGroup/diplomacy';
import { WORDS as WAR_COMPUTER } from './defineWordsByGroup/warComputer';

export interface RuleWords {
  /** The box's title. */
  title?: string;
  /** What the rule does, before "Game value N." */
  hint?: string;
  /** What its game name says wrongly, in a few words without brackets: said beside that name, so only while game names show. */
  nameNote?: string;
  /** Words players use that are in neither the title nor the game name (search only). */
  search?: string;
  /** The game reads it, but nothing in the game lets it change anything (the hint says why). */
  noEffect?: true;
  /** The goal it is listed under, by the goal's title, when its game name would put it in the wrong one (ruleTopics.ts). */
  topic?: string;
  /**
   * The game reads it, but no row of the game as shipped lets it change anything; a row a mod can add wakes it. Not "(no effect)": the box says so softly while the mod has no such row, and validation warns
   * only when the mod sets the rule without one (src/core/dormantRules.ts reads the mod's items).
   */
  dormantUntil?: DormantUntil;
}

/** The row that wakes a dormant rule, checked against the mod's items as they end (src/core/itemView.ts). */
export interface DormantUntil {
  /** The game table of the row: an item's own table (Units) or one of its lists (Trait_ExtraYieldThresholds). */
  table: string;
  /** A column of the item's own row that must be above 0; without one, any row of the list wakes it. */
  column?: string;
  /** Only the list of this item counts, and only a row that has these values (a forest that gives gold). */
  of?: { type: string; row: Readonly<Record<string, string>> };
  /** What the mod needs, after "unless" or "once": "a unit of your mod has its own culture bomb". */
  needs: string;
  /** The list is an ability's (a trait's): it counts only for an ability some leader holds, the game's or the mod's. */
  heldBy?: 'leader';
  /** Only a value above 0 waits for the row; 0 or below acts now, or does nothing (FREE_UNIT_HAPPINESS below 0 adds unhappiness). */
  dormantFor?: 'positive';
}

/** What the page says of a rule by who reads it; `tag` ends the title. A rule the game code reads gets none. */
export const READER_NOTES: Record<Exclude<DefineReader, 'dll' | 'shippedDll'> | 'noEffect', { note: string; tag?: string }> = {
  unused: { note: 'The game never uses it, so changing it does nothing.', tag: WORDS.noEffectTag },
  none: { note: 'The game never uses it, so changing it does nothing.', tag: WORDS.noEffectTag },
  fixed: { note: 'Changing it does nothing: the game replaces it when it loads.', tag: '(fixed by the game)' },
  program: { note: 'Read only by the game’s program, not by its rules.', tag: '(program setting)' },
  screen: { note: 'It changes only what a screen shows, not the rule itself.', tag: '(screens only)' },
  mapScript: { note: 'For new maps only.' },
  noEffect: { note: 'Changing it does nothing in the game.', tag: WORDS.noEffectTag },
};

const WHY_WORLD_BUILDER = 'The starting places of a random map are chosen by the map scripts, which do not read it.';
const WORLD_BUILDER = `Used only on maps saved from World Builder.\n${WHY_WORLD_BUILDER}`; // CvGame.cpp 697

/** The hand words of this file. */
const BASE_WORDS: Record<string, RuleWords> = {
  // The featured rules (A few to start with and the change picker's common rules; civ5data COMMON_DEFINES keeps their heading
  // and scale). They are here and not in COMMON_DEFINES, so every rule's words have one source.
  MIN_CITY_RANGE: { title: 'No new city within this many tiles of another', hint: 'Higher keeps cities further apart. Across water the limit is one tile less.', search: 'city spacing settle closer founding cities settler distance' },
  INITIAL_CITY_POPULATION: { title: 'Size of a new city', hint: 'Citizens a new city starts with. A later starting era adds its own.' },
  CITY_STRENGTH_DEFAULT: { title: 'Base city strength', hint: 'Combat strength every city starts with, in whole points.' }, // Its box adds "Game value 8." (ruleHint)
  MAX_CITY_HIT_POINTS: { title: 'City hit points', hint: 'How much damage a city can take.' },
  CITY_HIT_POINTS_HEALED_PER_TURN: { title: 'City healing per turn', hint: 'Hit points a city recovers each turn.' },
  CITY_ATTACK_RANGE: { title: 'City ranged attack range', hint: 'How many tiles away a city can shoot.' },
  BASE_CITY_GROWTH_THRESHOLD: { title: 'Food for first growth', hint: 'Food a city of 1 citizen needs to grow. Lower it, the step and the curve for faster growth everywhere.', search: 'city growth grow faster food needed' },
  CITY_GROWTH_MULTIPLIER: { title: 'How fast food needs grow (step)', hint: 'Extra food each bigger size needs.', search: 'city growth grow faster food needed' },
  CITY_GROWTH_EXPONENT: { title: 'How fast food needs grow (curve)', hint: 'How steeply the food needed rises with city size.', search: 'city growth grow faster food needed' },
  FOOD_CONSUMPTION_PER_POPULATION: { title: 'Food eaten per citizen', hint: 'Food each citizen eats every turn.', search: 'city growth food consumption per citizen' },
  UNHAPPINESS_PER_CITY: { title: 'Unhappiness per city', hint: 'Higher: an empire of many cities is harder to keep happy.' },
  UNHAPPINESS_PER_POPULATION: { title: 'Unhappiness per citizen', hint: 'Higher: big cities are harder to keep happy.' },
  GOLDEN_AGE_LENGTH: { title: 'Golden age length', hint: 'Turns at Standard speed.' },
  GOLDEN_AGE_BASE_THRESHOLD_HAPPINESS: { title: 'Happiness for the first golden age', hint: 'Happiness to collect.' },
  HAPPINESS_PER_NATURAL_WONDER: { title: 'Happiness for each natural wonder', hint: 'For each one your team has found.' },
  MAX_HIT_POINTS: { title: 'Unit hit points', hint: 'Damage a unit can take before it is lost.' },
  MAX_EXPERIENCE_PER_COMBAT: { title: 'Experience of units gifted by city-states', nameNote: 'no longer a limit on the experience from one fight', hint: 'Only for a unique ability like Siam’s, which raises city-state bonuses.\nSiam’s is the only one in the game. The units are those a militaristic city-state gives.' },
  BARBARIAN_MAX_XP_VALUE: { title: 'Most experience from fighting barbarians', hint: 'Past this, a unit earns nothing more from barbarians.' },
  GREAT_GENERALS_THRESHOLD: { title: 'Great General threshold', hint: 'Combat experience needed for the first Great General, and at sea for the first Great Admiral.' }, // CvPlayer.cpp 8901, 8917
  EMBARKED_UNIT_MOVEMENT: { title: 'Embarked unit moves', hint: 'Movement points of a land unit at sea.' },
  BASE_POLICY_COST: { title: 'First policy cost', hint: 'Culture for the first policy. Keep it at 10 or more: at a cost of 0, computer players take no policies.' }, // CvPolicyClasses.cpp 3994
  POLICY_COST_EXPONENT: { title: 'How fast policy costs rise', hint: 'How steeply each further policy costs more.' },
  CULTURE_COST_FIRST_PLOT: { title: "Culture for a city’s first new tile", hint: 'Lower: cities get their first new tile sooner.' },
  RELIGION_MIN_FAITH_FIRST_PANTHEON: { title: 'Faith for a pantheon', hint: 'Faith the first pantheon costs.' },
  RELIGION_MIN_FAITH_FIRST_PROPHET: { title: 'Faith for a Great Prophet', hint: 'Faith your first Great Prophet costs.' },
  GOLD_PURCHASE_GOLD_PER_PRODUCTION: { title: 'Gold per production when buying', hint: 'Higher makes buying with gold cost more.' },
  PLOT_BASE_COST: { title: 'Gold to buy a tile', hint: 'The starting price, before distance and tiles already bought.' },
  START_YEAR: { title: 'Year the game starts', hint: 'Negative years are BC.' },
  // Units and movement
  HILLS_EXTRA_MOVEMENT: { title: 'Extra movement cost to enter hills', hint: 'In whole moves, on top of the land’s own cost.\nThey are added to the cost of the land or feature on the hill. A hill with a city on it costs nothing extra.', search: 'hills extra movement costs moving into hills' }, // CvUnitMovement.cpp 34-38
  RIVER_EXTRA_MOVEMENT: { title: 'Extra movement cost to cross a river', hint: 'In whole moves. 10 is more than any unit has, so crossing a river ends the move.', search: 'river extra movement costs crossing rivers' }, // CvUnitMovement.cpp 52-55
  UNIT_VISIBILITY_RANGE: { title: 'How far sight is rechecked when a tile changes (tiles)', noEffect: true, hint: 'Not how far units see: that is each unit’s own sight (2 for most units) and its promotions.\nWhen a tile’s land or feature changes, the game rechecks what units near it see, always 8 tiles around: this number is added to the sight of every promotion in the game, which is past 8 already.' }, // CvPlot.cpp 1818; CvUnit.cpp 9343; CvPlot.cpp 1818-1830
  NAVAL_PLOT_BLOCKADE_RANGE: { title: 'How far enemy ships block a city’s sea tiles (tiles)', hint: 'A city cannot work a water tile with an enemy unit this close on the same water.' }, // CvCityCitizens.cpp 1786-1806
  // CvUnit.cpp 19997-20001: times (attacker's moves − 2) for any attacker with a move, so a 1-move attacker counts −1.
  WITHDRAW_MOD_ENEMY_MOVES: { title: 'Withdraw chance per attacker move, counted from 2 (percent)', hint: 'Negative: fast attackers are harder to escape, slow ones easier.\nAdded to a unit’s chance to withdraw from a melee attack for each move the attacker has above 2, and taken away for each move below 2: an attacker with 1 move counts as −1.', topic: 'Fight and recover' },
  AIR_UNIT_REBASE_RANGE_MULTIPLIER: { title: 'Aircraft rebase range, percent of attack range', hint: '200 lets an aircraft move to a city or carrier twice its attack range away.' }, // CvUnit.cpp 6089
  MOVE_DENOMINATOR: { title: 'Movement units per movement point', hint: 'An internal scale: one move is this many movement units. Do not change it.' },
  PLOT_UNIT_LIMIT: { title: 'Unit limit on a tile', hint: 'How many of your units of one kind (military, or civilian) may share a tile.' }, // CvPlayer.cpp 4559-4562; CvPlot.cpp 740-744
  // Fight and recover
  GREAT_GENERAL_STRENGTH_MOD: { title: 'Combat bonus near a Great General (percent)', hint: 'For land units near a Great General of yours, and ships near a Great Admiral.', topic: 'Fight and recover' }, // CvUnit.cpp 10503; CvPlayer.cpp 631; CvUnit.cpp 15329-15332
  EXPERIENCE_PER_LEVEL: { title: 'Experience needed per promotion level', hint: '10 means 10, 30, 60, then 100 experience in all for each next promotion.\nA unit needs this times 1, 3, 6, 10… in all. Unique abilities can change it afterwards.', search: 'promotions promotion cost xp needed level up' }, // CvUnit.cpp 11326-11334
  FORTIFY_MODIFIER_PER_TURN: { title: 'Defence bonus per turn fortified (percent)', hint: 'For each turn a unit has been fortified, up to the most fortify turns.' }, // CvUnit.cpp 11300, 14298
  COMBAT_DAMAGE: { title: 'Weight of first strikes when picking a defender', noEffect: true, hint: 'Only multiplies a unit’s first strikes when the game picks which unit defends a tile, and nothing in the game gives first strikes, so it is always multiplied by zero.' }, // CvUnit.cpp 1838-1875, 11383-11394
  STRATEGIC_RESOURCE_EXHAUSTED_PENALTY: { title: 'Combat penalty when short of a strategic resource (percent)', hint: 'Negative: units that need a resource you are short of fight worse, down to this at most.\nThe more of it you lack, the closer to this.', topic: 'Fight and recover' }, // CvUnit.cpp 9804-9810
  LAND_UNITS_CAN_ATTACK_WATER_CITIES: { title: 'Land units attacking cities on water' },
  NUKE_UNIT_DAMAGE_RAND_1: { title: 'Random damage near a weaker nuclear blast (first roll)', hint: 'Up to this much more damage, at random, for units near the target.\nThe target tile itself is not included. It comes on top of the base damage, and the second roll on top of both.' }, // CvUnitCombat.cpp 2097
  NUKE_UNIT_DAMAGE_RAND_2: { title: 'Random damage near a weaker nuclear blast (second roll)', hint: 'Added to the base damage and the first roll.' }, // CvUnitCombat.cpp 2097
  BASE_UNIT_UPGRADE_COST: { title: 'Base gold to upgrade a unit', hint: 'Before the gold per extra production and the increase for later units.' }, // CvUnit.cpp 9060-9072
  AI_CAN_DISBAND_UNITS: { title: 'Computer players may refuse units they capture', hint: '1: a computer player decides whether to keep a unit it captures; 0: it always keeps it.' }, // CvUnit.cpp 1499
  // Cities and land
  MIN_CIV_STARTING_DISTANCE: { title: 'Minimum starting distance between civilizations', hint: `In tiles. ${WORLD_BUILDER}` }, // CvStartPositioner.cpp 192, 781
  STARTING_DISTANCE_PERCENT: { title: 'Spacing between starts, percent of map size', hint: `Higher: starts lie further apart. Used only on maps saved from World Builder.\nIt is a share of the map’s longest distance plus 10, never less than the minimum starting distance. ${WHY_WORLD_BUILDER}` }, // CvStartPositioner.cpp 764-781
  NUM_CITY_PLOTS: { title: 'Tiles in a city’s area' },
  PLOT_COST_APPEARANCE_DIVISOR: { title: 'Round tile prices down to a multiple of' }, // CvCity.cpp 10949
  CULTURE_COST_LATER_PLOT_MULTIPLIER: { title: 'Extra culture per tile already gained', hint: 'Higher: each tile a city gained by culture makes the next one cost more.' }, // CvCity.cpp 7434-7436
  MAXIMUM_BUY_PLOT_DISTANCE: { title: 'Furthest tile a city can buy', hint: 'In tiles from the city.' }, // CvCity.cpp 10919
  MAXIMUM_ACQUIRE_PLOT_DISTANCE: { title: 'Furthest tile a city can acquire', hint: 'In tiles from the city.' },
  CITY_CAPTURE_POPULATION_PERCENT: { title: 'Population kept when a city is captured (percent)', hint: 'Your cultural influence over the old owner keeps more.' }, // CvPlayer.cpp 2148-2150
  PUPPET_SCIENCE_MODIFIER: { title: 'Science change in a puppet city (percent)', hint: 'Negative: puppets make less.' }, // CvCity.cpp 9276
  PUPPET_GOLD_MODIFIER: { title: 'Gold change in a puppet city (percent)', hint: 'Negative: puppets make less.\nThe game adds it to the science of puppet cities too, on top of their own science change.' }, // CvCity.cpp 9281
  PUPPET_CULTURE_MODIFIER: { title: 'Culture change in a puppet city (percent)', hint: 'Negative: puppets make less.' }, // CvCity.cpp 7515
  PUPPET_FAITH_MODIFIER: { title: 'Faith change in a puppet city (percent)', hint: 'Negative: puppets make less.' }, // CvCity.cpp 7655
  MAX_BUILDINGS_PER_CITY: { title: 'Building limit per city', hint: '-1: no limit. Wonders and the Palace count, but only ordinary buildings are stopped.\nIt does not stop you in a One-City Challenge.' }, // CvCity.cpp 2293; CvBuildingClasses.cpp 2615
  MAX_WORLD_WONDERS_PER_CITY: { title: 'World wonder limit per city', hint: '-1: no limit.' }, // CvCity.cpp 2232-2237
  MAX_NATIONAL_WONDERS_PER_CITY: { title: 'National wonder limit per city', hint: '-1: no limit.' }, // CvCity.cpp 2273-2275
  MAX_NATIONAL_WONDERS_PER_CITY_FOR_OCC: { title: 'National wonder limit per city in a One-City Challenge', hint: 'For the human player only. -1: no limit.' }, // CvCity.cpp 2273-2275
  INDUSTRIAL_ROUTE_PRODUCTION_MOD: { title: 'Production bonus for a railroad to the capital (percent)' }, // CvCity.cpp 4947
  NEW_HURRY_MODIFIER: { title: 'Extra hurry cost for items not yet started (percent)', noEffect: true, hint: 'Only the old hurry orders read it, and no hurry in the game can be used. Buying with gold does not use it.\nEach hurry needs a policy, and none names one.' }, // CvCity.cpp 6753, 5388; CvPlayer.cpp 18333, 20965
  WLTKD_GROWTH_MULTIPLIER: { title: 'Growth bonus during We Love the King Day (percent)', hint: 'Extra food towards growth while the city celebrates, unless the empire is unhappy.' }, // CvCity.cpp 6654
  VERY_UNHAPPY_THRESHOLD: { title: 'Happiness at which the empire is very unhappy', hint: 'Negative: at or below this total happiness.' }, // CvPlayer.cpp 10235
  UPRISING_NUM_BASE: { title: 'Rebels in an uprising (hundredths)', hint: 'In hundredths: 100 is one rebel unit, before a random extra for each city beyond the first.\nAn uprising always has at least two rebels, so 0 does not stop them.' }, // CvPlayer.cpp 10339-10343; 10446-10463
  HEAVY_RESOURCE_THRESHOLD: { title: 'Amount at which a resource shows heavy map art', hint: 'Changes only the picture on the map, very likely. Not tried in a game yet.\nThe number is handed to the game’s graphics engine, and the rules never read it. The picture is very likely the larger art of a resource, shown from this amount on a tile.' }, // CvDllContext.cpp 604
  // Gold
  INITIAL_GOLD_PER_UNIT_TIMES_100: { title: 'Gold upkeep per unit at the start (hundredths)', hint: 'For each unit above the free ones, before upkeep rises later in the game.' }, // CvPlayer.cpp 579; CvTreasury.cpp 517
  TRADE_ROUTE_BASE_GOLD: { title: 'Base gold from a city connection (hundredths)', hint: 'For each city connected to the capital, before the gold per citizen. -100 is one gold less.', search: 'city connection trade route gold roads' }, // CvTreasury.cpp 233-239
  TRADE_ROUTE_CITY_POP_GOLD_MULTIPLIER: { title: 'Gold per citizen of a connected city (hundredths)', hint: 'Per citizen of a city connected to the capital: 100 is one gold.' }, // CvTreasury.cpp 235, 239
  TRADE_ROUTE_CAPITAL_POP_GOLD_MULTIPLIER: { title: 'Gold per citizen of the capital, per connection (hundredths)' }, // CvTreasury.cpp 234, 238
  // Growth, happiness and golden ages
  GOLDEN_AGE_THRESHOLD_CITY_MULTIPLIER: { title: 'Extra happiness for a golden age per city (fraction)', hint: 'Each city beyond the first raises the happiness needed by this share: 0.01 is 1% more per city.' }, // CvPlayer.cpp 12228
  GOLDEN_AGE_CULTURE_MODIFIER: { title: 'Culture bonus during a golden age (percent)' }, // CvPlayer.cpp 9258
  MINOR_CIV_GROWTH_PERCENT: { title: 'Food city-states need to grow (percent)', hint: '150 means half as much again as a city of a civilization.', search: 'city-state growth', topic: 'Grow cities' }, // CvPlayer.cpp 22995
  // Culture, science and faith
  BASE_RESEARCH_RATE: { title: 'Base research rate', hint: 'It is not the science a civilization starts with.' },
  SCORE_CITY_MULTIPLIER: { title: 'Score points per city', hint: 'Then adjusted for map size.' }, // CvPlayer.cpp 4923
  POLICY_COST_VISIBLE_DIVISOR: { title: 'Round policy costs down to a multiple of', hint: 'Keep it well below the first policy cost, or that policy is free.\nIf it is larger than that, computer players never take any policy.' }, // CvPolicyClasses.cpp 2821; 3994
  TECH_COST_KNOWN_PREREQ_MODIFIER: { title: 'Research bonus per known alternative prerequisite (percent)', hint: 'For a technology with an “any one of” list, which none of the game’s has.\nThese are “any one of” prerequisites, so it changes nothing unless a mod adds them.' }, // CvPlayer.cpp 8784-8797
  TECH_COST_TOTAL_KNOWN_TEAM_MODIFIER: { title: 'Research bonus when others know the technology (percent)', hint: 'The most you can get, when every civilization alive is known to you and knows it.\nIt grows with how many of the civilizations you have met already know it, out of all civilizations alive.' }, // CvPlayer.cpp 8760-8780
  RESEARCH_AGREEMENT_BOOST_DIVISOR: { title: 'Research agreement reward: smaller side’s science divided by', hint: 'Lower: more science when the agreement ends. 3 is a third of the smaller side’s.\nEach side gets the smaller of the two sides’ science over the agreement’s length, divided by this and adjusted by technology costs.' }, // CvDealClasses.cpp 2775-2776
  GREAT_PERSON_THRESHOLD_BASE: { title: 'Great Person points needed before any is born', hint: 'The points a city’s specialists collect for a Great Person.\nEach one born raises it: Great Writers, Artists and Musicians count their own kind, every other Great Person counts all the others born. Then adjusted for game speed and starting era.', search: 'great people points threshold' }, // CvCityCitizens.cpp 2389-2422
  RELIGION_BASE_CHANCE_PROPHET_SPAWN: { title: 'Great Prophet chance each turn once faith is enough (percent)', hint: 'Plus 1 for each faith above the cost.' }, // CvReligionClasses.cpp 1944-1946
  ESPIONAGE_GATHERING_INTEL_COST_PERCENT: { title: 'Spy work to steal a technology (percent of its cost)', hint: 'Of the cost of the most expensive technology the spy could steal.' }, // CvEspionageClasses.cpp 1418-1424
  TOURISM_MODIFIER_DIFFERENT_IDEOLOGIES: { title: 'Tourism change towards a different ideology (percent)', hint: 'Negative: less tourism towards a civilization that follows another ideology.' }, // CvCultureClasses.cpp 2850
  LEAGUE_PROJECT_REWARD_TIER_1_THRESHOLD: { title: 'World Congress project: share for the first reward (fraction)', hint: 'Of a project’s cost per player: 0.5 means a civilization must give half its share.' }, // CvVotingClasses.cpp 3782
  LEAGUE_PROJECT_REWARD_TIER_2_THRESHOLD: { title: 'World Congress project: share for the second reward (fraction)', hint: 'Of a project’s cost per player.' }, // CvVotingClasses.cpp 3787
  LEAGUE_SESSION_INTERVAL_BASE_TURNS: { title: 'Base turns between Congress sessions', hint: 'The turns between sessions are set on each World Congress session instead.', noEffect: true }, // CvVotingClasses.cpp 1979-1996: replaced whenever a session kind is set, which is from the founding on
  LEAGUE_MEMBER_VOTES_BASE: { title: 'Starting votes for each member', hint: 'Each member’s delegates are set on each World Congress session instead.', noEffect: true }, // CvVotingClasses.cpp 3208-3220, 3239-3249
  LEAGUE_MEMBER_VOTES_FOR_HOST: { title: 'Extra votes for the host', hint: 'The host’s extra delegates are set on each World Congress session instead (Extra delegates for the host).' }, // CvVotingClasses.cpp 3259
  LEAGUE_MEMBER_VOTES_PER_CITY_STATE_ALLY: { title: 'Votes per allied city-state', hint: 'The delegates for city-state allies are set on each World Congress session instead (Delegates for each city-state ally).' }, // CvVotingClasses.cpp 3259
  RELIGION_ADJACENT_CITY_DISTANCE: { title: 'Distance for religious pressure between cities' },
  // Barbarians
  BARBARIAN_CAMP_MINIMUM_DISTANCE_CAPITAL: { title: 'No barbarian camp within this many tiles of a capital', hint: 'For the capitals of civilizations, not city-states.' }, // CvBarbarians.cpp 399-412
  BARBARIAN_CAMP_MINIMUM_DISTANCE_ANOTHER_CAMP: { title: 'No new barbarian camp within this many tiles of another', hint: 'Higher means fewer camps, further apart.' }, // CvBarbarians.cpp 415-428
  BARBARIAN_CAMP_ODDS_OF_NEW_CAMP_SPAWNING: { title: 'Odds of a new barbarian camp each turn', hint: 'Higher is likelier: 2 is 1 in 2, 4 is 3 in 4. 1 stops new camps after the first turn; 0 stops them all.\nOnly while there are fewer camps than the target. A new one stays away with 1 chance in this many.' }, // CvBarbarians.cpp 308-319
  LAKE_PLOT_RAND: { title: 'Chance of a lake on a land tile (1 in N)', hint: 'Higher means fewer lakes; for almost none, type 60000.\nIt is the chance of each land tile away from the coast and rivers: 1 in this many.' }, // Gameplay/Lua/MapGenerator.lua 560-566
  RIVER_SOURCE_MIN_RIVER_RANGE: { title: 'Closest a new river may start to other rivers (tiles)', hint: 'Halved in the later passes of the map generator.' }, // Gameplay/Lua/MapGenerator.lua 531-541
  RIVER_SOURCE_MIN_SEAWATER_RANGE: { title: 'Closest a new river may start to the sea (tiles)', hint: 'Halved in the later passes of the map generator.' }, // Gameplay/Lua/MapGenerator.lua 532-542
  TRAIT_WOUNDED_DAMAGE_MOD: { title: 'Wounded penalty change for Japan-like abilities (percent)', hint: 'Negative: damaged units of an ability like Japan’s fight better.\nIt is added to how much worse the civilization’s wounded units fight.' }, // CvTraitClasses.cpp 1384-1389
  // City-states
  MAX_INFLUENCE_FROM_MINOR_GIFTS: { title: 'Most influence from city-state gifts', hint: 'Influence from gold gifts comes from the gold gift rules (divided by, exponent) instead.' },
  GOLD_GIFT_FRIENDSHIP_DIVISOR: { title: 'Influence from gold gifts to city-states (divided by this)' },
  GOLD_GIFT_FRIENDSHIP_EXPONENT: { title: 'Influence from gold gifts to city-states (exponent)' },
  TXT_KEY_MINOR_GIFT_UNITS_REMINDER: { title: 'City-state unit gift reminder' },
  MINOR_CIV_GLOBAL_QUEST_RAND_TURNS_BETWEEN: { title: 'Random extra turns between a city-state’s global quests', hint: 'Added, at random, to the least number of turns. More for hostile city-states. The random number is below this.' }, // CvMinorCivAI.cpp 4326-4333
  MINOR_QUEST_FRIENDSHIP_ROUTE: { title: 'Influence for connecting a city-state by road', hint: 'The reward for its quest to build a road to it.' }, // CvMinorCivAI.cpp 174
  FRIENDS_BASE_TURNS_UNIT_SPAWN: { title: 'Turns between units from a militaristic friend', hint: 'Allies get them sooner. Adjusted for game speed.' }, // CvMinorCivAI.cpp 7541-7545
  LANDMARK_MINOR_FRIENDSHIP_CHANGE: { title: 'Influence for a landmark built in a city-state’s land' }, // CvCultureClasses.cpp 1980
  MC_GIFT_WEIGHT_THRESHOLD: { title: 'City-state gift score to start from, and to pass', hint: 'Almost no effect: the score starts here and must pass here too.\nThis is a computer player’s score for giving gold to a city-state. It gives when what is added comes to more than 0. For fewer gifts, lower the “City-state gift score” rules instead.' }, // CvDiplomacyAI.cpp 12270; 12101
  // Diplomacy
  DOF_EXPIRATION_TIME: { title: 'Friendship turns shown on the relationships screen', hint: 'Only the turns left that the relationships and declare war screens show.\nHow long a declaration of friendship lasts is set on each game speed (How long friendships and denouncements last).', search: 'declaration of friendship expiration time how long friendship lasts duration' }, // DiploGlobalRelationships.lua 139; CvInfos.cpp 3514
  DENUNCIATION_EXPIRATION_TIME: { title: 'Denunciation turns shown on the relationships screen', hint: 'Only the turns left that the relationships and declare war screens show.\nHow long a denunciation lasts is set on each game speed.', search: 'denounce denunciation expiration time how long' }, // DiploGlobalRelationships.lua 213
  OPINION_WEIGHT_LAND_FIERCE: { title: 'Effect on opinion · fierce competition for land' }, // CvDiplomacyAI.cpp 2533
  // The opinion caps (not weights): each limits one part of the score, so the family's sign hint does not apply.
  OPINION_WEIGHT_TRADE_MAX: { title: 'Effect on opinion · most from recent trades', hint: 'A cap, not a weight: closer to 0 means trades matter less.' }, // CvDiplomacyAI.cpp 21910-21922, 7734
  OPINION_WEIGHT_COMMON_FOE_MAX: { title: 'Effect on opinion · most from a shared enemy', hint: 'A cap, not a weight: closer to 0 means a shared enemy matters less.' }, // CvDiplomacyAI.cpp 21924-21935, 7762
  OPINION_WEIGHT_ASSIST_MAX: { title: 'Effect on opinion · most from help or harm given', hint: 'A cap both ways: recent help or harm changes a leader’s opinion by at most this much.' }, // CvDiplomacyAI.cpp 21937-21952
  OPINION_WEIGHT_BROKEN_MILITARY_PROMISE: { title: 'Effect on opinion · broke a promise to move troops away', hint: 'Only when you declare war soon after the promise.\nLeaving them at its border does not break the promise.' }, // CvDiplomacyAI.cpp 21438; 9521-9522
  APPROACH_RANDOM_PERCENT: { title: 'Randomness in choosing a stance (percent)', hint: 'Each stance’s weight is raised by up to this share at random.' }, // CvDiplomacyAI.cpp 3406
  MILITARY_STRENGTH_BASE: { title: 'Base added to armies when comparing strength', hint: 'Added to both sides’ military might so small armies do not look very different.' }, // CvDiplomacyAI.cpp 6389
  DOF_THRESHOLD: { title: 'How much a leader must want to work with you to befriend you', hint: 'Higher means fewer declarations of friendship.' }, // CvDiplomacyAI.cpp 19091
  PEACE_TREATY_LENGTH: { title: 'Turns after peace in which war breaks the treaty', hint: 'Declaring war this soon after making peace counts as breaking a peace treaty.\nHow long a peace treaty lasts is set on each game speed (Peace treaty length).' }, // CvTeam.cpp 1140; CvDealAI.cpp 3224
  TURNS_SINCE_PEACE_WEIGHT_DAMPENER: { title: 'Turns after peace with less wish for war', hint: 'How long a computer player holds back from attacking you again.\nIts wish for war with you is cut for this many turns.' }, // CvDiplomacyAI.cpp 3371
  TARGET_BAD_THRESHOLD: { title: 'Score at which a war target looks bad', hint: 'Higher scores are worse targets.' }, // CvDiplomacyAI.cpp 6704
  COOP_WAR_LOCKED_LENGTH: { title: 'Turns locked into a war joined at a friend’s request' }, // CvDiplomacyAI.cpp 5545
  WAR_PROJECTION_THRESHOLD_GOOD: { title: 'War score at which a war is going well', hint: 'From this score, a computer player expects the war to go well.' }, // CvDiplomacyAI.cpp 5994
  CRAMPED_USABLE_PLOT_PERCENT: { title: 'Usable land at which a player feels cramped (percent)', hint: 'Of the tiles near its cities; at or below this a player is cramped.' }, // CvPlayer.cpp 16275
  PROXIMITY_CLOSE_DISTANCE_MAP_MULTIPLIER: { title: 'Distance counted as close, percent of map size', hint: 'Never more than the close distance maximum.' }, // CvPlayer.cpp 17049-17053
  // Computer players
  AI_PRODUCTION_WEIGHT_BASE_MOD: { title: 'How much computer players avoid long builds (base)', hint: 'Higher: computer players choose long builds less often. A fraction, such as 0.15.\nIt is the power of the build time that divides a choice’s weight, before the part added per turn.' }, // CvCityStrategyAI.cpp 1967
  TECH_WEIGHT_PROPAGATION_PERCENT: { title: 'Share of a technology’s priority passed to prerequisites (percent)' }, // CvTechClasses.cpp 856; CvTechAI.cpp 318
  AI_MILITARY_THREAT_WEIGHT_MAJOR: { title: 'Weight of a major threat and of each barbarian camp seen' }, // CvMilitaryAI.cpp 1562, 1581
  AI_GS_RAND_ROLL: { title: 'Randomness in choosing a victory plan', hint: 'A random number below this is added to each plan’s score. 0 turns the randomness off.' }, // CvGrandStrategyAI.cpp 287
  AI_STRATEGY_EARLY_EXPANSION_NUM_CITIES_LIMIT: { title: 'Cities a computer player aims for early', hint: 'Before its personality scales it up or down.', topic: 'Weigh personalities and goals' }, // CvEconomicAI.cpp 341
  AI_TACTICAL_OVERKILL_PERCENT: { title: 'Extra damage computer players plan for in an attack (percent)' }, // CvTacticalAI.cpp 6020
  AI_HOMELAND_MAX_UPGRADE_MOVE_TURNS: { title: 'How far a computer player sends a unit to upgrade (turns)', hint: 'The game loads it and never looks at it: a computer player sends its best unit to upgrade to the closest city, however far.', noEffect: true }, // CvHomelandAI.cpp 57
  // The screens and the game
  EVENT_MESSAGE_TIME: { title: 'How long event messages stay on screen', hint: 'Handed to the game’s message display; very likely seconds. Not tried in a game yet.' }, // CvPlot.cpp 488
  WEEKS_PER_MONTHS: { title: 'Weeks per month', hint: 'For the date shown when the calendar counts in weeks.' }, // CvGameCoreUtils.cpp 962; CvGameTextMgr.cpp 156
  QUICKSAVE: { title: 'Quick save name', hint: 'Very likely the quick save’s file name. Not tried in a game yet.' },
};

/** Every hand-worded rule: this file's own, then those of defineWordsByGroup/. A name in two sources is a test failure. */
export const RULE_WORD_SOURCES: Record<string, Record<string, RuleWords>> = {
  base: BASE_WORDS,
  citiesUnits: CITIES_UNITS,
  cultureSetupCityStates: CULTURE_SETUP_CITY_STATES,
  diplomacy: DIPLOMACY,
  warComputer: WAR_COMPUTER,
};

export const RULE_WORDS: Record<string, RuleWords> = Object.assign({}, ...Object.values(RULE_WORD_SOURCES));
