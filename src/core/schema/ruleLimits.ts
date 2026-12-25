/**
 * The values of a global rule the game cannot take, each worked out from the game's code. One source for the rule's hint
 * (ruleTopics.ts ruleHint) and for the check that refuses it (validate/validateTweak.ts), so the two cannot disagree. The
 * rules the game divides by have a table of their own (ruleTopics.ts DIVISOR_LIMITS); rules that depend on each other are
 * in validate/rulePairs.ts. Pure data, no imports.
 */

interface RuleLimit {
  min?: number;
  max?: number;
  /** What a value below `min` does, after "At least N: ". */
  low?: string;
  /** Refused, but too unlikely to say in the hint. */
  hideLow?: true;
  /** What a value above `max` does, after "At most N: ". Without it the hint says nothing of the largest value. */
  high?: string;
  /** `max` is a count of the game's rows of this kind: each one the mod adds makes it one more. */
  grows?: 'technology' | 'resource';
  /** What 0 does, a sentence of its own, where a player would guess otherwise. */
  zero?: string;
  /** The game takes the value and nothing breaks, but not what anyone means by it: a warning, not an error. */
  soft?: true;
}

/**
 * A random roll takes its size as a 16-bit number without a sign (CvRandom::get, CvRandom.cpp 115-121, called with an int
 * by CvGame::getJonRandNum, CvGame.cpp 8992-8995): -1 is read as 65535. A size of 0 always comes up 0.
 */
const ROLL_MAX = 65535;
const ROLL_LOW = 'the game would read it as about 65,000';
const roll = (more: Partial<RuleLimit> = {}): RuleLimit => ({ min: 0, max: ROLL_MAX, low: ROLL_LOW, ...more });

/**
 * Rules the game looks around by: it goes through every tile of a square (2 × the number + 1) wide, for each tile, unit
 * or city it asks about. At 20 that is 1,681 tiles a time against the 25 of the usual 2; a Huge map has 10,240 tiles, so
 * one look from every tile is 17 million steps. In the hundreds it is the whole map, every time.
 */
const RADIUS_MAX = 20;
const radius = (): RuleLimit => ({ max: RADIUS_MAX, high: 'the game looks through every tile that near, and more makes turns very slow' });
/** Sight: added and taken away for every tile a player owns, over every ring out to one more than the number (CvPlot.cpp 1381-1396). */
const sight = (): RuleLimit => ({ max: 10, high: 'the game works out the view from every tile, and more makes turns very slow' });

/** A price or a need raised to a power: past the largest whole number (2,147,483,647) it comes out below 0. */
const OVERFLOW = 'past that the largest sums are more than the game can hold and come out below 0';
const exponent = (max: number): RuleLimit => ({ min: 0, max, low: 'a power below 0 gives nonsense for the first step', hideLow: true, high: OVERFLOW });

/**
 * An opinion penalty kept as (this × the speed's opinion percent) in a 16-bit number, at most 32,767 (CvDiplomacyAI.h
 * 1424-1429): at Marathon (300) 109 × 300 = 32,700 is the last that fits.
 */
const opinionKept = (): RuleLimit => ({ max: 100, high: 'the game keeps it in a small number, and at Marathon speed a bigger one turns into no penalty at all' });
/** What is taken off such a number each turn. Below 0 it is added instead, for every leader and from nothing; past 32,767 the sum goes round and comes out large again. */
const fading = (low: string): RuleLimit => ({ min: 0, max: 30000, low });
const GRUDGE = 'the grudge would grow by itself, against everyone';

/** The rules that say how many entries of a list the game reads, against the length it gives that list. */
const listLength = (count: number, grows: 'technology' | 'resource', many: string): RuleLimit => ({
  max: count,
  grows,
  high: `the game’s lists are as long as there are ${many} (each one you add makes them longer), and it would read past their end`,
});
/** The game's own, as many as docs/reference/civ5db has (tests/rule-limits.test.ts). */
export const GAME_TECHNOLOGIES = 81;
export const GAME_RESOURCES = 42;

export const RULE_LIMITS: ReadonlyMap<string, RuleLimit> = new Map<string, RuleLimit>([
  // Random rolls.
  ['UPRISING_COUNTER_POSSIBLE', roll()], // CvPlayer.cpp 10313
  // (cities - 1) × this + 100 is the size of the roll: 61 cities × 1000 + 100 fits.
  ['UPRISING_NUM_CITY_COUNT', roll({ max: 1000 })], // CvPlayer.cpp 10340-10342
  ['RESOURCE_DEMAND_COUNTDOWN_RAND', roll()], // CvCity.cpp 3313-3314
  ['LAKE_PLOT_RAND', roll({ zero: '0 or 1: every such tile.' })], // MapGenerator.lua 560-567: Map.Rand(this) == 0
  ['NUKE_UNIT_DAMAGE_RAND_1', roll()], // CvUnitCombat.cpp 2097
  ['NUKE_UNIT_DAMAGE_RAND_2', roll()], // CvUnitCombat.cpp 2097
  ['NUKE_LEVEL1_POPULATION_DEATH_RAND_1', roll()], // CvUnitCombat.cpp 2024
  ['NUKE_LEVEL1_POPULATION_DEATH_RAND_2', roll()], // CvUnitCombat.cpp 2025
  ['NUKE_LEVEL2_POPULATION_DEATH_RAND_1', roll()], // CvUnitCombat.cpp 2030
  ['NUKE_LEVEL2_POPULATION_DEATH_RAND_2', roll()], // CvUnitCombat.cpp 2031
  ['CAPTURE_GOLD_RAND1', roll()], // CvPlayer.cpp 1815
  ['CAPTURE_GOLD_RAND2', roll()], // CvPlayer.cpp 1816
  ['BARBARIAN_CAMP_ODDS_OF_NEW_CAMP_SPAWNING', roll()], // CvBarbarians.cpp 319
  ['BARBARIAN_CAMP_COASTAL_SPAWN_ROLL', roll({ zero: '0 or 1 puts every new camp on the coast.' })], // CvBarbarians.cpp 339, 376, 482
  ['ATTACK_SAME_STRENGTH_POSSIBLE_EXTRA_DAMAGE', roll()], // CvUnit.cpp 2812
  ['RANGE_ATTACK_SAME_STRENGTH_POSSIBLE_EXTRA_DAMAGE', roll()], // CvUnit.cpp 10801, 10908; CvCity.cpp 14339
  ['AIR_STRIKE_SAME_STRENGTH_POSSIBLE_EXTRA_DEFENSE_DAMAGE', roll()], // CvUnit.cpp 10975; CvCity.cpp 14394
  ['INTERCEPTION_SAME_STRENGTH_POSSIBLE_EXTRA_DAMAGE', roll()], // CvUnit.cpp 11175
  // The size is twice this plus 1.
  ['FLAVOR_RANDOMIZATION_RANGE', roll({ max: 32767 })], // CvFlavorManager.cpp 470; CvDiplomacyAI.cpp 1906
  ['AI_GS_RAND_ROLL', roll()], // CvGrandStrategyAI.cpp 287
  ['AI_TACTICAL_BARBARIAN_RELEASE_VARIATION', roll()], // CvGame.cpp 713
  ['AI_TACTICAL_MOVE_PRIORITY_RANDOMNESS', roll({ zero: '0 gives a fixed order.' })], // CvTacticalAI.cpp 1281
  ['FRIENDS_RAND_TURNS_UNIT_SPAWN', roll()], // CvMinorCivAI.cpp 7307-7308
  ['MINOR_TURNS_GREAT_PEOPLE_SPAWN_RAND', roll()], // CvPlayer.cpp 13015-13016
  ['MINOR_CIV_GLOBAL_QUEST_FIRST_POSSIBLE_TURN_RAND', roll()], // CvMinorCivAI.cpp 4321-4322
  ['MINOR_CIV_PERSONAL_QUEST_FIRST_POSSIBLE_TURN_RAND', roll()], // CvMinorCivAI.cpp 4382-4383
  // Multiplied by the hostile city-states' percent before the roll: 6,500 × 1,000 / 100 = 65,000 fits.
  ['MINOR_CIV_GLOBAL_QUEST_RAND_TURNS_BETWEEN', roll({ max: 6500 })], // CvMinorCivAI.cpp 4328-4334
  ['MINOR_CIV_GLOBAL_QUEST_RAND_TURNS_BETWEEN_HOSTILE_MULTIPLIER', roll({ max: 1000, zero: '0 means no random wait.' })], // CvMinorCivAI.cpp 4331-4334
  ['MINOR_CIV_PERSONAL_QUEST_RAND_TURNS_BETWEEN', roll({ max: 6500 })], // CvMinorCivAI.cpp 4389-4395
  ['MINOR_CIV_PERSONAL_QUEST_RAND_TURNS_BETWEEN_HOSTILE_MULTIPLIER', roll({ max: 1000, zero: '0 means no random wait.' })], // CvMinorCivAI.cpp 4392-4395
  ['DEMAND_TURN_LIMIT_RAND', roll()], // CvDiplomacyAI.cpp 18630
  ['DONT_SETTLE_RAND', roll({ zero: '0 makes it agree whenever it has any chance to.' })], // CvDiplomacyAI.cpp 18794-18797
  // A stance's weight in hundredths × this / 100 is the size of the roll, and one of 0 or less is not rolled: 200 points × 300 = 60,000.
  ['APPROACH_RANDOM_PERCENT', { max: 300 }], // CvDiplomacyAI.cpp 3406-3412, 4240-4246

  // How far the game looks.
  ['NAVAL_PLOT_BLOCKADE_RANGE', radius()], // CvCityCitizens.cpp 1786-1809
  ['MIN_CITY_RANGE', radius()], // CvSiteEvaluationClasses.cpp 150-168
  ['GREAT_GENERAL_RANGE', radius()], // CvUnit.cpp 15300-15334, 15432-15471
  ['SAPPER_BONUS_RANGE', radius()], // CvUnit.cpp 15671-15680
  ['CITY_ATTACK_RANGE', radius()], // CvUnit.cpp 13386-13389 (every step of every unit); CvCity.cpp 14047, 14446; CvDangerPlots.cpp 170
  ['BARBARIAN_CAMP_MINIMUM_DISTANCE_CAPITAL', radius()], // CvBarbarians.cpp 341-415
  ['BARBARIAN_CAMP_MINIMUM_DISTANCE_ANOTHER_CAMP', radius()], // CvBarbarians.cpp 342-428
  ['MAX_BARBARIANS_FROM_CAMP_NEARBY_RANGE', radius()], // CvBarbarians.cpp 662-716
  ['CRAMPED_RANGE_FROM_CITY', radius()], // CvPlayer.cpp 16244-16250
  ['MINOR_CIV_QUEST_KILL_CAMP_RANGE', radius()], // CvMinorCivAI.cpp 4636-4644
  ['NUKE_BLAST_RADIUS', radius()], // CvUnitCombat.cpp 1939-1979, 2057-2122
  ['AI_DIPLO_PLOT_RANGE_FROM_CITY_HOME_FRONT', radius()], // CvDangerPlots.cpp 273-280
  ['PLOT_VISIBILITY_RANGE', sight()], // CvPlot.cpp 1753
  ['ESPIONAGE_SURVEILLANCE_SIGHT_RANGE', sight()], // CvPlot.cpp 1763
  ['RECON_VISIBILITY_RANGE', sight()], // CvPlot.cpp 1797-1806; CvUnit.cpp 13587-13603
  // A route search for every free tile. The tiles that tie for cheapest go into a list of 20 with no check (CvCity.cpp
  // 10668, 10885-10888); a border 10 rings out has 60 tiles just beyond it, one 5 rings out 30.
  ['MAXIMUM_ACQUIRE_PLOT_DISTANCE', { max: 10, high: 'the game searches a route to every tile that near, and has room for only 20 tiles that cost the same, so far borders can crash it' }], // CvCity.cpp 10668, 10704-10741, 10885-10888
  ['MAXIMUM_BUY_PLOT_DISTANCE', { max: 10, high: 'the game searches a route to every tile that near, and more makes turns very slow' }], // CvCity.cpp 11040-11050, 10919-10930

  // Powers, at the worst ordinary sums of a Marathon game (units, buildings and culture × 3).
  // The dearest upgrade is some 125 production apart: (125 × 3 × 2 + 10) = 760 gold, 1,000 with room; 1,000 ^ 3 = 1,000,000,000.
  ['UNIT_UPGRADE_COST_EXPONENT', exponent(3)], // CvUnit.cpp 9060-9104
  // A spaceship part: 1,500 × 3 × 30 = 135,000; ^ 1.4 = 15.2 million, × 100 percent = 1.5 billion.
  ['HURRY_GOLD_PRODUCTION_EXPONENT', exponent(1.4)], // CvCity.cpp 4777-4799
  // 40 policies × 3 = 120; ^ 3 = 1.7 million; with 30 cities × 3.9, × 300 percent = 2.0 billion.
  ['POLICY_COST_EXPONENT', exponent(3)], // CvPolicyClasses.cpp 2784-2819
  // 90 tiles × 10 = 900; ^ 2 = 810,000; for a city-state × 150, then / 100 × 300 = 365 million.
  ['CULTURE_COST_LATER_PLOT_EXPONENT', exponent(2)], // CvCity.cpp 7423-7475
  // 60 citizens: 59 ^ 3.5 = 1.6 million × 300 percent = 475 million.
  ['CITY_GROWTH_EXPONENT', exponent(3.5)], // CvPlayer.cpp 22984-23000
  // A gift of 1,000 gold ^ 2.5 = 32 million, / 9.8 × 250 percent = 807 million.
  ['GOLD_GIFT_FRIENDSHIP_EXPONENT', exponent(2.5)], // CvMinorCivAI.cpp 8774-8800
  // 5.5 ^ 5 = 5,033 × 100, then × 200 percent = 101 million.
  ['CITY_STRENGTH_TECH_EXPONENT', exponent(5)], // CvCity.cpp 10362-10385

  // Opinions kept in 16 bits.
  ['OPINION_WEIGHT_EXPANSION_PROMISE_BROKE_MAX', opinionKept()], // CvDiplomacyAI.cpp 20222
  ['OPINION_WEIGHT_EXPANSION_PROMISE_IGNORED_MAX', opinionKept()], // CvDiplomacyAI.cpp 17015
  ['OPINION_WEIGHT_BORDER_PROMISE_BROKE_MAX', opinionKept()], // CvDiplomacyAI.cpp 20250
  ['OPINION_WEIGHT_BORDER_PROMISE_IGNORED_MAX', opinionKept()], // CvDiplomacyAI.cpp 17061
  ['OPINION_WEIGHT_WAR_FRIEND_EACH', opinionKept()], // CvDiplomacyAI.cpp 9511
  ['EXPANSION_PROMISE_BROKEN_PER_TURN_DECAY', fading(GRUDGE)], // CvDiplomacyAI.cpp 2044, 7590-7600
  ['EXPANSION_PROMISE_IGNORED_PER_TURN_DECAY', fading(GRUDGE)], // CvDiplomacyAI.cpp 2046, 7616-7626
  ['BORDER_PROMISE_BROKEN_PER_TURN_DECAY', fading(GRUDGE)], // CvDiplomacyAI.cpp 2058, 7643-7653
  ['BORDER_PROMISE_IGNORED_PER_TURN_DECAY', fading(GRUDGE)], // CvDiplomacyAI.cpp 2060, 7669-7678
  ['DECLARED_WAR_ON_FRIEND_PER_TURN_DECAY', fading('every leader would come to hate everyone')], // CvDiplomacyAI.cpp 2071, 7688-7697
  ['DEAL_VALUE_PER_TURN_DECAY', fading('every leader would come to like everyone as if they had traded')], // CvDiplomacyAI.cpp 2030-2041, 7726-7743
  ['COMMON_FOE_VALUE_PER_TURN_DECAY', fading('every leader would come to like everyone as if they had fought beside them')], // CvDiplomacyAI.cpp 2031, 7755-7771
  // Caps used with a sign: the wrong one makes trades and shared enemies count for nothing, and help count as harm.
  ['OPINION_WEIGHT_TRADE_MAX', { max: 0, soft: true, high: 'trades would count for nothing' }], // CvDiplomacyAI.cpp 7734-7743, 21914-21922
  ['OPINION_WEIGHT_COMMON_FOE_MAX', { max: 0, soft: true, high: 'a shared enemy would count for nothing' }], // CvDiplomacyAI.cpp 7762-7771, 21929-21937
  ['OPINION_WEIGHT_ASSIST_MAX', { min: 0, soft: true, low: 'help would count as harm' }], // CvDiplomacyAI.cpp 7791-7799, 21944-21955

  // Shares of a list of cities, sorted by production; outside 0 to 1 the game reads past its end.
  ['NORMAL_ANNEX', { min: 0, max: 1, low: 'it is a share of the list, and the game would read past the list’s end and probably crash', high: '1 is every city, and more reads past the end of the list and probably crashes the game' }], // CvPlayerAI.cpp 587, 619-624
  ['AGGRESSIVE_ANNEX', { min: 0, max: 1, low: 'it is a share of the list, and the game would read past the list’s end and probably crash', high: '1 is every city, and more reads past the end of the list and probably crashes the game' }], // CvPlayerAI.cpp 616, 619-624

  // Lengths of lists.
  ['NUM_OR_TECH_PREREQS', listLength(GAME_TECHNOLOGIES, 'technology', 'technologies')], // CvTechClasses.cpp 161, 528; CvPlayer.cpp 8784; CvTechAI.cpp 321
  ['NUM_AND_TECH_PREREQS', listLength(GAME_TECHNOLOGIES, 'technology', 'technologies')], // CvTechClasses.cpp 184, 534, 1150; CvPlayer.cpp 18640; CvGame.cpp 6841
  ['NUM_UNIT_AND_TECH_PREREQS', listLength(GAME_TECHNOLOGIES, 'technology', 'technologies')], // CvUnitClasses.cpp 303, 937; CvPlayer.cpp 6752; CvBarbarians.cpp 579
  ['NUM_BUILDING_AND_TECH_PREREQS', listLength(GAME_TECHNOLOGIES, 'technology', 'technologies')], // CvBuildingClasses.cpp 483, 1771; CvPlayer.cpp 7013
  ['NUM_BUILDING_RESOURCE_PREREQS', listLength(GAME_RESOURCES, 'resource', 'resources')], // CvBuildingClasses.cpp 484-485, 1835, 1843; CvCity.cpp 3018, 3041
  // Every row is written, the first even with none (CvInfos.cpp 4689-4706). A longer list of this mod's own is refused on its resource (settingsRules.ts).
  ['NUM_RESOURCE_QUANTITY_TYPES', { min: 2, max: 100, low: 'the game’s own resources list up to 2, and with less room it writes past the list as it loads and very likely crashes' }], // CvInfos.cpp 4689-4706
  ['NUM_VICTORY_POINT_AWARDS', { min: 1, max: 100, low: 'the game looks at the last place each time it checks for a winner' }], // CvGame.cpp 1214, 6565, 8815
  ['MAX_SPECIALISTS_FROM_BUILDING', { min: 0, max: 100, low: 'the game makes a list that long for every building of every city, and very likely crashes as the first city is founded' }], // CvCity.cpp 910-916

  // Sites are placed one at a time with no check that a tile is left (CvGame.cpp 11433-11505): 22 civilizations × 30 is
  // 660 of the 2,500 or so land tiles of a Huge map, each spaced from the last by its weight.
  ['MIN_DIG_SITES_PER_MAJOR_CIV', { max: 30, high: 'the game keeps placing them even when no tile is left, and would crash' }], // CvGame.cpp 11306-11308, 11433-11505
  ['MAX_DIG_SITES_PER_MAJOR_CIV', { max: 30, high: 'the game keeps placing them even when no tile is left, and would crash' }], // CvGame.cpp 11306-11308, 11433-11505

  // Counts that must be there.
  ['INITIAL_CITY_POPULATION', { min: 1, max: 1000, low: 'the game does not expect a city without citizens' }], // CvCity.cpp 408; CvPlayer.cpp 22978-22989
  ['PLOT_UNIT_LIMIT', { min: 1, low: 'with 0 no tile can hold even one unit, and the game removes them all' }], // CvPlayer.cpp 4559-4562; CvPlot.cpp 740-744
  ['UNIT_SPAWN_NUM_CHOICES', { min: 1, low: 'with none to pick from, every gift is a Settler' }], // CvGame.cpp 7859; CvWeightedVector.h 222-259
  // Delivered as the count reaches 0 from above; set at 0 it is never counted, and the next gift is taken away too (CvPlayer.cpp 17259-17290, 17336-17343).
  ['MINOR_UNIT_GIFT_TRAVEL_TURNS', { min: 1, max: 1000, low: 'with 0 the unit is taken from you and never arrives' }], // CvPlayer.cpp 17259-17290, 17336-17343

  // Nothing breaks, but it is not what the box seems to offer.
  ['PLOT_INFLUENCE_DISTANCE_MULTIPLIER', { min: 1, soft: true, low: 'at 0 or below no city gains a tile by culture' }], // CvCity.cpp 10741-10743
  ['COMBAT_CAPTURE_HEALTH', { max: 99, soft: true, high: 'at 100 the captured unit dies at once' }], // CvUnit.cpp 1600-1603, 13737-13753
  ['WARMONGER_THREAT_PER_TURN_DECAY', { max: 0, soft: true, high: 'every leader’s warmonger tally of everyone would grow by itself' }], // CvDiplomacyAI.cpp 7132, 10025-10030
]);

/** Begin the reason for a limit behind "More"; the limit itself is in the line above it. */
export const WHY_NOT_LESS = 'Why not less:';
const WHY_NOT_MORE = 'Why not more:';

/** The hint words of a rule's limit: "Not below 0.", "At least 1.", "At most 20." and what 0 does; behind "More", why. */
export function limitHint(name: string): string | undefined {
  const limit = RULE_LIMITS.get(name);
  if (!limit) return undefined;
  const out: string[] = [];
  const why: string[] = [];
  // A list's share says both ends at once.
  if (limit.min === 0 && limit.max === 1) {
    out.push('From 0 to 1.');
    why.push(`${WHY_NOT_MORE} ${limit.high}.`);
  } else {
    if (limit.min !== undefined && !limit.hideLow) {
      const words = limit.min === 0 ? 'Not below 0' : `At least ${limit.min}`;
      out.push(`${words}.`);
      why.push(`${WHY_NOT_LESS} ${limit.low}.`);
    }
    if (limit.max !== undefined && limit.high) {
      const words = limit.max === 0 ? 'Not above 0' : `At most ${limit.max}`;
      out.push(`${words}.`);
      why.push(`${WHY_NOT_MORE} ${limit.high}.`);
    }
  }
  if (limit.zero) out.push(limit.zero);
  return out.length ? out.join(' ') + (why.length ? `\n${why.join(' ')}` : '') : undefined;
}

/** How many new items of a kind the mod adds. */
export type AddedCount = (kind: 'technology' | 'resource') => number;

/** Why a value of a rule is refused (or, `soft`, warned about), or undefined when the game can take it with what the mod adds. */
export function limitRefusal(name: string, value: number, added: AddedCount): { soft: boolean; why: string } | undefined {
  const limit = RULE_LIMITS.get(name);
  if (!limit || !Number.isFinite(value)) return undefined;
  const { min } = limit;
  const max = limit.max !== undefined && limit.grows ? limit.max + added(limit.grows) : limit.max;
  const be = limit.soft ? 'should' : 'must';
  if (min !== undefined && value < min) return { soft: !!limit.soft, why: `is ${value}, but it ${be} be at least ${min}: ${limit.low}. Type ${min} or more` };
  if (max !== undefined && value > max) return { soft: !!limit.soft, why: `is ${value}, but it ${be} be at most ${max}: ${limit.high ?? 'more is past what the game can work with'}. Type ${max} or less` };
  return undefined;
}

/** Tiles, turns: a rule named for how far or how long. A percent, a share or a weight of one may go below 0. */
const HOW_FAR_OR_LONG = /_(RANGE|RADIUS|DISTANCE|TURNS|LENGTH)(_|$)|_DIST_/;
const NOT_A_COUNT = /^OPINION_WEIGHT_(?!.*TURNS)|PERCENT|MULTIPL|MODIFIER|DAMPENER|_WEIGHT$|_DAMAGE$/;

/**
 * Whether a rule counts something that cannot be less than none (tiles, turns, sites), whose limit does not say so: the
 * game takes a number below 0 there without a word and finds nothing within it (MIN_CITY_RANGE: a loop from -range to
 * range, CvSiteEvaluationClasses.cpp 152-154), so it is warned about, not refused.
 */
export function countsFromNone(name: string, gameValue: number): boolean {
  const limit = RULE_LIMITS.get(name);
  if (limit?.min !== undefined || !(gameValue >= 0) || NOT_A_COUNT.test(name)) return false;
  return HOW_FAR_OR_LONG.test(name) || (limit?.max !== undefined && limit.max > 0 && !limit.soft);
}
export const BELOW_NONE = 'it says how far, how long or how many, and none of these goes below 0';
