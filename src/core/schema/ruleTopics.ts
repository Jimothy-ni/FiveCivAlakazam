/** One index of the shipped rules, shared by the sidebar, individual items and a Global rules change.
 * Each rule belongs to the first matching goal. The coverage test checks for gaps against the export.
 * The patterns organise names, not claims that the game reads every value.
 */
import { DB_DEFINES } from './civ5db.generated';
import { POST_DEFINE_NAMES } from './tweaks';
import { COMMON_DEFINES } from './civ5data';
import { DEFINE_READERS, DEFINES_READ_AS_DECIMALS, type DefineReader } from './defineReaders.generated';
import { READER_NOTES, RULE_WORDS } from './defineWords';
import { joinHints } from '../hintParts';
import { plainSigns } from '../format';
import { BELOW_NONE, countsFromNone, limitHint, limitRefusal, RULE_LIMITS, WHY_NOT_LESS, type AddedCount } from './ruleLimits';
import { isNew, type Area, type ModComponent } from '../types';
interface Topic {
  group: string;
  title: string;
  hint: string;
  areas: Area[];
  pattern: RegExp;
}

/** What holds for every rule of a goal, said once at its head rather than in each rule's words. */
export const TOPIC_HEADS: Readonly<Record<string, string>> = {
  // CvDiplomacyAI.cpp 5037-5330 (DoUpdatePeaceTreatyWillingness).
  'Negotiate peace':
    'A computer player at war, unless it aims to conquer its enemy, keeps a peace offer score and a peace demand score. The higher the first, the more it gives up for peace; the higher the second, the more it asks of its enemy. Between two computer players, peace needs each side’s offer to meet what the other demands.',
  // CvDiplomacyAI.cpp 5970-6150 (DoUpdateWarProjections).
  'Judge how a war is going':
    'A computer player works out a war score for every rival it knows, at war or not: the parts below for military and economic strength, war damage and a reckless expander, plus up to 50 either way for the two players’ game scores, less a little for a long war.',
};

const section = (group: string) => (title: string, hint: string, areas: Area[], pattern: RegExp): Topic =>
  ({ group, title, hint, areas, pattern });

const cities = section('Cities and land');
const people = section('Culture, science and faith');
const units = section('Units and movement');
const states = section('City-states');
const players = section('Computer players');
const diplomacy = section('Diplomacy');
const war = section('War and peace');
const game = section('Setup and victory');

export const RULE_TOPICS: Topic[] = [
  players('Choose a victory plan', 'How computer players compare paths to victory and guess what rivals want.', ['grandStrategy', 'victory', 'aiLeaning'], /^AI_(GRAND_STRATEGY|GS_)/),
  players('Manage cities', 'How computer players choose what a city produces and where its citizens work.', ['cityStrategy', 'citySpecialization', 'specialist', 'building', 'aiLeaning'], /^AI_(CITY|CITIZEN|PRODUCTION|ATTEMPT|SHOULDNT)|^INITIAL_AI_CITY/),
  players('Improve land and spend gold', 'How computer players value tiles, improvements and purchases.', ['economicStrategy', 'build', 'improvement', 'route', 'resource', 'aiLeaning'], /^(BUILDER_|AI_(GOLD|BUY|PLOT|STRATEGY_(NEED_IMPROVEMENT|EARLY)))/),
  players('Plan campaigns', 'When computer players gather units and how they judge military needs.', ['militaryStrategy', 'formation', 'unitCombat', 'aiLeaning'], /^AI_(MILITARY|OPERATIONAL|STRATEGY_MILITARY|CAN_DISBAND)/),
  players('Choose moves in battle', 'How computer players prioritise actions on the battlefield.', ['tacticalMove', 'militaryStrategy', 'formation', 'unitCombat'], /^AI_TACTICAL/),
  players('Move units at home', 'Which tasks computer players send their own units to do.', ['automation', 'unitAction', 'tacticalMove', 'unit', 'aiLeaning'], /^AI_HOMELAND/),
  players('Weigh personalities and goals', 'How computer players weigh research, policies, resources and threats.', ['aiLeaning', 'leader', 'trait', 'policy', 'technology', 'economicStrategy', 'grandStrategy', 'flavor'], /^(AI_|FLAVOR|DEFAULT_FLAVOR|PERSONALITY_FLAVOR|TECH_(WEIGHT|PRIORITY)|POLICY_WEIGHT)/),
  diplomacy('React to promises', 'How leaders respond to a broken promise or a request to stop settling nearby.', ['leader', 'civilization'], /PROMISE|^DONT_SETTLE/),
  diplomacy('Form opinions of rivals', 'What leaders remember about rivals and how they weigh past actions.', ['leader', 'civilization', 'resolution'], /^OPINION|^DECLARED_WAR_ON_FRIEND|^IC_MEMORY/),
  diplomacy('Choose a diplomatic stance', 'When a leader acts friendly, guarded, hostile or deceptive.', ['leader', 'grandStrategy'], /^APPROACH/),
  diplomacy('Cooperate with another leader', 'What makes a leader willing to work with a rival.', ['leader', 'civilization'], /^COOPERATION/),
  diplomacy('Compete for land and influence', 'How leaders judge nearby expansion, border pressure and competition for wonders or victory.', ['leader', 'building', 'cityState', 'victory'], /DISPUTE|^EXPANSION_|^PLOT_BUYING|^PROXIMITY|^CRAMPED/),
  diplomacy('Make deals and friendships', 'When leaders make demands, how soon they offer friendship again, and how they value gold in deals.', ['leader', 'civilization', 'technology'], /^(DOF_|DENUNCIATION|EACH_GOLD|DEAL_VALUE|COMMON_FOE|WANT_RESEARCH|DEMAND_|STOP_SPYING)/),
  war('Negotiate peace', 'When a leader offers or accepts peace and what an armistice costs.', ['leader', 'militaryStrategy'], /^(REQUEST_PEACE_|PEACE_|ARMISTICE|TURNS_SINCE_PEACE|NORMAL_ANNEX|AGGRESSIVE_ANNEX)/),
  war('Choose a war or a rival', 'How leaders evaluate potential opponents and decide whether to fight.', ['leader', 'militaryStrategy', 'grandStrategy'], /^(TARGET_|EVALUATE_WAR|COOP_WAR|DEFAULT_WAR)/),
  war('Judge how a war is going', 'How leaders weigh victories, losses, damage and their aims in a war.', ['leader', 'militaryStrategy'], /^WAR_/),
  war('Compare strength and threats', 'How computer players judge aggression and compare military and economic strength.', ['leader', 'militaryStrategy', 'economicStrategy'], /^(MILITARY_|ECONOMIC_|GAME_THREAT|WARMONGER)/),
  states('Choose how to treat city-states', 'How a computer player chooses between friendship, protection or conquest.', ['cityState', 'leader'], /^MINOR_APPROACH|^MC_/),
  states('Offer quests', 'Which quests appear and how much influence they award.', ['cityState', 'resource', 'route'], /(^|_)QUESTS?(_|$)/),
  states('Reward friends and allies', 'Food, culture, faith, happiness and gifts for friends and allies.', ['cityState', 'belief', 'policy', 'era'], /^(FRIENDS_|ALLIES_|UNIT_SPAWN|TXT_KEY_MINOR|MAX_MINOR_ADDITIONAL)/),
  states('Gain or lose influence', 'How city-states respond to contact, gifts, war or protection.', ['cityState', 'trait', 'leader', 'cityStateKind', 'cityStateStatus'], /^(MAX_INFLUENCE_FROM_MINOR_GIFTS|GOLD_GIFT_FRIENDSHIP_|MINOR_|PERMANENT_WAR|FRIENDSHIP|LANDMARK_MINOR|CULTURE_BOMB_MINOR|RETURN_CIVILIAN_FRIENDSHIP)/),
  units('Handle fallout', 'City, terrain and unit effects after a nuclear strike in the game.', ['project', 'unit', 'feature'], /^NUKE/),
  units('Encounter barbarians', 'Camp placement, unit spawning and camps near cities.', ['handicap', 'goodyHut', 'worldSize', 'gameOption', 'unit'], /^BARBARIAN_(?!MAX_XP|PLAYER|TEAM)|^MAX_BARBARIANS|^GOLD_FROM_BARBARIAN/),
  units('Upgrade units', 'What it costs to upgrade a unit.', ['unit', 'unitCombat', 'specialUnit', 'technology'], /UPGRADE|CONSCRIPT/),
  units('Defend or capture cities', 'City strength, healing, damage, occupation and captured populations.', ['building', 'unit', 'civilization', 'promotion'], /^CITY_(HIT|HEAL|STRENGTH|ATTACK|DEFENSE|CAPTURE|RANGED|STRIKE|USE_INDIRECT)|^MAX_CITY_(HIT|DEFENSE)|^CAN_CITY_USE|^MIN_CITY_STRIKE|^ATTACKING_CITY|PUPPET|RAZES|SAPPED_CITY/),
  game('Win and score points', 'Which achievements count towards the score and when victory is checked.', ['victory', 'victoryAward', 'historicRanking', 'replayGraph', 'gameOption'], /^OWNERSHIP_SCORE|^SCORE_|VICTORY_POINT|^NUM_VICTORY|^MIN_GAME_TURNS|^ALLOW_EXTENDED_PLAY/),
  game('Run the World Congress', 'When sessions happen, who gets votes and how project rewards are earned.', ['leagueSession', 'leagueName', 'leagueProject', 'leagueReward', 'resolution', 'victory'], /LEAGUE|UNITED_NATIONS|^DIPLO_V|^TEAM_VOTE/),
  game('Choose starting places', 'How far apart civilizations begin and which sites settlers prefer.', ['worldSize', 'civilization', 'terrain', 'feature', 'naturalWonder', 'resource'], /START_AREA|START_FOUND|STARTING_DISTANCE|^SETTLER_|^CITY_RING|^BUILD_ON|STRATEGIC_VALUE|^MIN_DISTANCE_OTHER|^MAJOR_CIV_FOOD/),
  game('Start a game', 'The year a game starts in and how its dates are counted.', ['gameSpeed', 'gameOption', 'handicap', 'worldSize', 'turnTimer', 'month', 'era', 'civilization', 'postDefine', 'otherModList'], /^(START_|WEEKS_|HIDDEN_START|ADVANCED_START|MIN_TIMER|MAX_(CIV|MAJOR|MINOR|PLAYERS|TEAMS)|BARBARIAN_(PLAYER|TEAM))/),
  game('Change the view and messages', 'Map display, messages and the city screen.', ['concept', 'command', 'control', 'interfaceMode', 'replayGraph'], /MESSAGE|QUICKSAVE|MINIMAP|CITY_SCREEN|ZOOM|PROGRESS_POPUP|TEXT_DELAY|MAX_YIELD_STACK/),
  people('Research technologies', 'How much science players earn and how research costs change.', ['technology', 'gameSpeed', 'era', 'specialist'], /TECH_PREREQS|^TECH_COST|^BASE_RESEARCH|^SCIENCE_PER|^RESEARCH_AGREEMENT|^UNRESEARCHED/),
  people('Adopt policies and ideologies', 'Culture costs and the effects of switching policies.', ['policy', 'policyBranch', 'era', 'gameSpeed'], /POLICY_BRANCH|POLICY_COST|^IDEOLOGY/),
  people('Spread religion', 'Faith costs, religious pressure, beliefs and conversion.', ['religion', 'belief', 'cityState', 'unit'], /^RELIGION_/),
  people('Gain culture and tourism', 'Great Works, archaeological sites and influences on tourism.', ['greatWork', 'policyBranch', 'resource', 'building', 'greatWorkSlot'], /TOURISM|GREAT_WORK|DIG_SITES|HIDDEN_SITES|SITES_HIDDEN|CULTURE_LEVEL|TEMPORARY_CULTURE/),
  people('Use spies', 'How spies collect information, influence elections and stage coups.', ['cityState', 'technology', 'leader'], /^ESPIONAGE/),
  people('Train specialists and Great People', 'How many specialists a building can hold and how many points a Great Person needs.', ['specialist', 'building', 'greatWork'], /SPECIALIST|^GREAT_PERSON/),
  cities('Grow cities', 'How much food cities need to grow, how much each citizen eats, and “We Love the King Day”. Lower numbers for the food needed make growth faster.', ['building', 'yield', 'specialist', 'gameSpeed', 'civilization'], /CITY_GROWTH|FOOD_CONSUMPTION|INITIAL_CITY_POPULATION|WLTKD|RESOURCE_DEMAND/),
  cities('Manage happiness', 'How population, luxuries and occupied cities affect happiness, unrest and revolts.', ['resource', 'naturalWonder', 'building', 'policy', 'handicap'], /^FREE_UNIT_HAPPINESS|^((VERY_|SUPER_)?UNHAPP|HAPPINESS|UPRISING|REVOLT)/),
  cities('Start golden ages', 'How much happiness starts a golden age, its duration and its rewards.', ['gameSpeed', 'policy', 'trait', 'era'], /GOLDEN_AGE/),
  cities('Found cities and expand borders', 'Set city spacing, tile prices and the reach of cultural expansion.', ['worldSize', 'civilization', 'terrain', 'yield', 'improvement'], /MIN_CITY_RANGE|^CITY_(HOME|PLOTS|MIN_SIZE)|^NUM_CITY_PLOTS|INFLUENCE|PLOT_(BASE|ADDITIONAL|COST|BUY|DISTANCE)|CULTURE_COST|BUY_PLOTS|CULTURE_BOMB|CITY_DIST/),
  cities('Build and buy things', 'Production costs, purchases, building limits and unfinished work.', ['building', 'project', 'process', 'unit', 'gameSpeed', 'yield'], /HURRY|PURCHAS|PRODUCTION|BUILDING|WONDERS_PER_CITY|MAXED_|PRODMOD/),
  cities('Trade and collect gold', 'Trade, upkeep, city connections and selling or disbanding items.', ['route', 'building', 'resource', 'unit', 'yield', 'process'], /GOLD|TRADE|CONNECTIONS|MAINTENANCE|OUTSIDE_UNITS|DISBAND|EXOTIC_GOODS/),
  cities('Shape the map', 'Rivers, lakes, oceans, resource amounts and tile yields.', ['feature', 'terrain', 'naturalWonder', 'lakeRiver', 'resource', 'improvement', 'build', 'yield', 'worldSize'], /RESOURCE|LAKE|RIVER_SOURCE|PLOTS_PER_RIVER|^(WATER_|CAN_WORK_WATER_|MIN_WATER_SIZE_)|FEATURE_GROWTH|EXTRA_YIELD/),
  units('Gain experience', 'How units earn promotions and contribute towards Great Generals.', ['promotion', 'unit', 'unitCombat'], /EXPERIENCE|_XP_|GREAT_GENERAL/),
  units('Move and explore', 'Movement costs, sight range, stacking, automation and travel by sea.', ['unit', 'unitAction', 'automation', 'promotion', 'route', 'terrain', 'movementRate', 'command', 'interfaceMode', 'build'], /MOVES?|MOVEMENT|VISIBILITY|SEE_FROM|SEE_THROUGH|EMBARKED|UNIT_LIMIT|REBASE|AUTO_|AUTOMATION|DELETE_DISABLED|BUILDERS|ZONE_OF_CONTROL|BLOCKADE|STACKING|PATH_DAMAGE/),
  units('Fight and recover', 'Combat, damage, healing, fortification and retreat.', ['unit', 'unitCombat', 'promotion', 'specialUnit', 'tacticalMove', 'formation'], /MAX_HIT_POINTS|COMBAT|HEAL|DEFENSE|ATTACK|STRIKE|INTERCEPTION|FORTIFY|DAMAGE|SAPPER|EVASION|WITHDRAW|AIR_SWEEP|FIRE_SUPPORT|ADJACENT_FRIEND/),
];

const common = new Map(COMMON_DEFINES.map((rule) => [rule.name, rule]));
const topicByTitle = new Map(RULE_TOPICS.map((topic) => [topic.title, topic]));
/** A rule's goal: the one its hand words name (`topic`, by title), else the first whose pattern fits its game name. */
function topicOf(name: string): Topic | undefined {
  const named = RULE_WORDS[name]?.topic;
  return (named ? topicByTitle.get(named) : undefined) ?? RULE_TOPICS.find((topic) => topic.pattern.test(name));
}
export const BROWSE_RULES = DB_DEFINES.filter((r) => !POST_DEFINE_NAMES.has(r.name)).map((rule) => ({
  ...rule,
  common: common.get(rule.name),
  topic: topicOf(rule.name),
}));

export type BrowseRule = (typeof BROWSE_RULES)[number];

const phrase: Record<string, string> = {
  AI: 'computer player', XP: 'experience', GPT: 'gold per turn', GP: 'Great Person',
  DOF: 'declaration of friendship', MOD: 'modifier', MODS: 'modifiers', MC: 'city-state', CS: 'city-state',
  NW: 'natural wonder', WLTKD: 'We Love the King Day', POP: 'population', TECH: 'technology', NUM: 'number of',
  MIN: 'minimum', MAX: 'maximum', PROB: 'chance', RAND: 'random amount', CIV: 'civilization', CIVS: 'civilizations',
  PLOT: 'tile', PLOTS: 'tiles', SS: 'spaceship', CITYSTRATEGY: 'city strategy', DIV: 'divisor', DIPLO: 'diplomatic',
  DONT: 'do not', SHOULDNT: 'should not', CANT: 'cannot', GA: 'golden age', MINIUMUM: 'minimum', FLAVOR: 'priority',
  OCC: 'One-City Challenge', PRODMOD: 'production modifier', EXP: 'expansion', DIST: 'distance', EVAL: 'evaluation',
  MINORCIV: 'city-state', MAJORCIV: 'major civilization', AIGS: 'victory plan of computer players', WEIGHT: 'importance', DEFENSE: 'defence',
};

// Two-word game names first (MINOR_CIV is "city-state", wherever it stands), then each word.
const readable = (s: string) => s.replace(/(?<![A-Z])(AI_GS|MINOR_CIV|MAJOR_CIV)(?![A-Z])/g, (key) => key.replace('_', ''))
  .split('_').map((part) => phrase[part] ?? part.toLowerCase()).join(' ');
const sentence = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Who reads a rule (tools/define-readers.mjs), or "noEffect" when its words say it can change nothing. */
export function ruleReader(name: string): DefineReader | 'noEffect' {
  if (RULE_WORDS[name]?.noEffect) return 'noEffect';
  return DEFINE_READERS[name]?.reader ?? 'dll';
}

/**
 * Whether changing a rule can change the game: the game's code reads it (or a game DLL shipped with a scenario, or the
 * map scripts when a map is made). Every other rule (never used, replaced when the game loads, read only by a screen or
 * the program, or worded as having no effect) is folded away on the Game rules page and warned about when set.
 */
export function ruleIsLive(name: string): boolean {
  const reader = ruleReader(name);
  return reader === 'dll' || reader === 'shippedDll' || reader === 'mapScript';
}

/**
 * What validation says of a rule that changes nothing when a mod sets it (validate/validateTweak.ts), worded as a
 * column that does nothing is (validate/shared.ts): `fixed` is an error (the game always writes over it), the rest a
 * warning. Undefined for a rule the game uses.
 */
export function ruleDoesNothing(name: string): { severity: 'error' | 'warning'; why: string } | undefined {
  const reader = ruleReader(name);
  switch (reader) {
    case 'dll':
    case 'shippedDll':
    case 'mapScript':
      return undefined;
    case 'fixed':
      return { severity: 'error', why: 'the game writes its own value over a mod’s when it loads' };
    case 'unused':
      return { severity: 'warning', why: 'it is loaded, but no game code reads it' };
    case 'none':
      return { severity: 'warning', why: 'nothing in the game reads it' };
    case 'screen':
      return { severity: 'warning', why: 'only a screen reads it, so it changes what that screen shows, not the rule' };
    case 'program':
      return { severity: 'warning', why: 'only a part of the game outside its rules reads it, such as the one that draws the screen, so nothing in play changes' };
    case 'noEffect':
      return { severity: 'warning', why: 'nothing in the game lets it change anything (its hint says why)' };
  }
}

/** The words a rule's title ends with when the game never uses it ("(no effect)"), or nothing. */
function readerTag(name: string): string | undefined {
  const reader = ruleReader(name);
  return reader === 'dll' || reader === 'shippedDll' ? undefined : READER_NOTES[reader].tag;
}

const OPINION_LEVEL: Record<string, string> = {
  UNFORGIVABLE: 'unforgivable', ENEMY: 'an enemy', COMPETITOR: 'a competitor', FAVORABLE: 'favourable', FRIEND: 'a friend', ALLY: 'an ally',
};

/** Rules with no box (postDefines.ts says why), named here and there all the same: by the choice they were for, not their game name. */
const TITLES_OF_LEFT_OUT: Readonly<Record<string, string>> = {
  MANHATTAN_PROJECT: 'Which project is the Manhattan Project',
  STANDARD_HANDICAP_QUICK: 'Difficulty a quick game starts with',
  STANDARD_TURNTIMER: 'Turn timer a new game starts with',
  STANDARD_CLIMATE: 'Climate a new game starts with',
  STANDARD_WORLD_SIZE: 'Map size a new game starts with',
  STANDARD_SEALEVEL: 'Sea level a new game starts with',
  STANDARD_CALENDAR: 'Calendar a new game starts with',
};

/**
 * A title by family template (applied to every rule whose game name fits, not chosen by hand): round-down divisors,
 * other divisors, hundredths, opinion thresholds and the gift, quest and goal prefixes.
 */
function templateTitle(name: string): string | undefined {
  if (TITLES_OF_LEFT_OUT[name]) return TITLES_OF_LEFT_OUT[name];
  // "Round … down to a multiple of": every *_VISIBLE_*DIVISOR and *_APPEARANCE_DIVISOR divides and multiplies back
  // (CvCity.cpp 4515, 7477, 10949; CvPlayer.cpp 12242; CvUnit.cpp 9100; CvMinorCivAI.cpp 7667; CvPolicyClasses.cpp 2821).
  const round = /^(.+?)_(?:VISIBLE_(.+_)?|APPEARANCE_)DIVISOR$/.exec(name);
  if (round) return `Round ${readable(round[1]! + (round[2] ? '_' + round[2].slice(0, -1) : ''))} down to a multiple of`;
  const divisor = /^(.+)_DIVISOR$/.exec(name);
  if (divisor) return `${sentence(readable(divisor[1]!))} (divided by this)`;
  const hundredths = /^(.+)_TIMES_?100$/.exec(name);
  if (hundredths) return `${sentence(readable(hundredths[1]!))} (hundredths)`;
  const forgiven = /^OPINION_WEIGHT_(.+?)(_RECENTLY)?_NUM_TURNS(_UNTIL_FORGIVEN)?$/.exec(name);
  if (forgiven) return `${forgiven[3] ? 'Turns until forgiven' : 'Turns remembered'} · ${readable(forgiven[1]!.replace(/MINOR$/, 'MINORCIV'))}`;
  const level = /^OPINION_THRESHOLD_(\w+)$/.exec(name);
  if (level && OPINION_LEVEL[level[1]!]) {
    const friendly = ['FAVORABLE', 'FRIEND', 'ALLY'].includes(level[1]!);
    return `Opinion score ${friendly ? 'below which' : 'from which'} a leader sees you as ${OPINION_LEVEL[level[1]!]}`;
  }
  const gift = /^(FRIENDS|ALLIES)_(.+?)_BONUS_AMOUNT(?:_(.+))?$/.exec(name);
  if (gift) return `${sentence(readable(gift[2]!.replace('_FLAT', '')))} for ${readable(gift[1]!)}${gift[3] ? ' in the ' + sentence(readable(gift[3])) + ' era' : ''}`;
  const quest = /^MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_([^_]+)_(.+)$/.exec(name);
  if (quest) return `${sentence(readable(quest[1]!))} city-states · frequency of ${readable(quest[2]!)} quests`;
  for (const [prefix, label] of [
    ['MINOR_QUEST_FRIENDSHIP_', 'Influence from a quest'], ['QUEST_DISABLED_', 'Disable quest'],
    ['AI_HOMELAND_MOVE_PRIORITY_', 'Home territory priority'], ['AI_TACTICAL_BARBARIAN_PRIORITY_', 'Barbarian priority'],
    ['OPINION_WEIGHT_', 'Effect on opinion'],
    ['AI_CITY_SPECIALIZATION_', 'City role'], ['AI_GRAND_STRATEGY_', 'Victory plan'],
    ['EXPERIENCE_ATTACKING_', 'Experience when attacking'], ['EXPERIENCE_DEFENDING_', 'Experience when defending'],
    ['WAR_PROJECTION_', 'Expected course of war'], ['COOPERATION_DESIRE_', 'Willingness to cooperate'],
    ['PEACE_WILLINGNESS_OFFER_', 'Willingness to offer peace'], ['PEACE_WILLINGNESS_ACCEPT_', 'Willingness to accept peace'],
  ] as const) {
    if (name.startsWith(prefix)) return label + ' · ' + readable(name.slice(prefix.length));
  }
  return undefined;
}

/** Where a rule's title comes from: its hand words (RULE_WORDS), a family template, or its game name in words. */
export function ruleTitleSource(name: string): 'hand' | 'template' | 'words' {
  return RULE_WORDS[name]?.title ? 'hand' : templateTitle(name) ? 'template' : 'words';
}

/** A rule's title: its hand words (RULE_WORDS), a family template, or its game name in words. */
export function ruleTitle(rule: Pick<BrowseRule, 'name'>): string {
  const name = rule.name;
  const words = RULE_WORDS[name]?.title ?? templateTitle(name) ?? sentence(readable(name));
  const tag = readerTag(name);
  return tag ? `${words} ${tag}` : words;
}

/** The title of a rule known only by its game name (the preview's "What this mod does"). */
export function ruleTitleByName(name: string): string {
  return ruleTitle({ name });
}

/** The five parts of "betrayed a friend" (CvDiplomacyAI.cpp 2403-2408). */
const BETRAYALS: ReadonlySet<string> = new Set([
  'OPINION_WEIGHT_DENOUNCED_BY_FRIEND_EACH', 'OPINION_WEIGHT_DENOUNCED_FRIEND_EACH', 'OPINION_WEIGHT_DENOUNCED_ME_FRIENDS', 'OPINION_WEIGHT_WAR_FRIEND_EACH', 'OPINION_WEIGHT_WAR_ME_FRIENDS',
]);

/**
 * Family hints (applied by game name to every rule that fits): the opinion scores' sign, hundredths and round-down
 * divisors. Each was checked against the code: every OPINION_WEIGHT_* is added to the score that
 * GetMajorCivOpinion compares with the thresholds (CvDiplomacyAI.cpp 2269-2283), where higher is less friendly.
 */
function templateHint(name: string): string | undefined {
  // A dormant rule: no row of the game wakes it, a row a mod adds does (dormantRules.ts).
  const dormant = RULE_WORDS[name]?.dormantUntil;
  if (dormant) return `${dormant.dormantFor === 'positive' ? 'Above 0, it' : 'It'} matters only once ${dormant.needs}.`;
  // Only the largest of these five counts, and never less than 0 (CvDiplomacyAI.cpp 2403-2408).
  if (BETRAYALS.has(name)) return 'Positive makes the leader like you less; 0 or below does nothing.\nOnly the largest of the five betrayal penalties counts, never less than 0.';
  // The *_MAX caps are not weights (ASSIST_MAX is used negated, TRADE_MAX and COMMON_FOE_MAX are lower caps:
  // CvDiplomacyAI.cpp 21917-21949, 7734, 7762); their words are by hand.
  if (/^OPINION_WEIGHT_/.test(name) && !/TURNS|_MAX$/.test(name)) return 'Positive makes the leader like you less; negative, more.';
  if (/^OPINION_THRESHOLD_/.test(name)) return 'Lower scores are friendlier: a friend’s are negative.';
  if (/_TIMES_?100$/.test(name)) return 'In hundredths: 100 means 1.';
  // Every divisor is divided by (CvCity.cpp 4515-4517, 10949-10951; CvPlayer.cpp 12242; CvUnit.cpp 9100; CvMinorCivAI.cpp
  // 7667 among them): 0 is refused by validation (validateTweak.ts).
  // Only a divisor the game reads and does not guard (isDivisorRule): a guarded or unused one is not told "at least 1".
  if (/_(VISIBLE_(.+_)?|APPEARANCE_)DIVISOR$/.test(name)) return joinHints('Makes the number look neat; 1 shows the exact number.', divisorHint(name));
  if (isDivisorRule(name)) return divisorHint(name);
  if (GUARDED_DIVISORS.has(name)) return '0 is read as 1.';
  if (/^QUEST_DISABLED_/.test(name)) return '1 turns this quest off; 0 allows it.';
  return undefined;
}

/**
 * Divisors whose 0 the game's code turns into something safe before dividing, with the line that does it. Of the 19
 * rules named *_DIVISOR or *_DENOMINATOR, each use was read in the game's code: this is
 * the only guarded one the game reads; WAR_QUEST_UNITS_TO_KILL_DIVISOR is never read (ruleIsLive), and the other 17
 * divide with no check.
 */
export const GUARDED_DIVISORS: ReadonlyMap<string, string> = new Map([
  ['INTERNATIONAL_TRADE_CITY_GPT_DIVISOR', 'CvTradeClasses.cpp 1865-1869: a 0 divisor is set to 1'],
]);

/**
 * Rules the game divides by with no check whose game name does not say so, with the line
 * that does it.
 */
export const UNNAMED_DIVISORS: ReadonlyMap<string, string> = new Map([
  ['AI_MILITARY_BARBARIANS_FOR_MINOR_THREAT', 'CvMilitaryAI.cpp 1565: the barbarians a computer player sees are divided by it every turn'],
  // Diplomacy: each stored penalty or value is divided by (this × the speed's opinion percent), or by this alone.
  ['BROKEN_EXPANSION_PROMISE_PER_OPINION_WEIGHT', 'CvDiplomacyAI.cpp 21481'],
  ['IGNORED_EXPANSION_PROMISE_PER_OPINION_WEIGHT', 'CvDiplomacyAI.cpp 21499'],
  ['BROKEN_BORDER_PROMISE_PER_OPINION_WEIGHT', 'CvDiplomacyAI.cpp 21518'],
  ['IGNORED_BORDER_PROMISE_PER_OPINION_WEIGHT', 'CvDiplomacyAI.cpp 21546'],
  ['DECLARED_WAR_ON_FRIEND_PER_OPINION_WEIGHT', 'CvDiplomacyAI.cpp 21854'],
  ['DEAL_VALUE_PER_OPINION_WEIGHT', 'CvDiplomacyAI.cpp 21916, 21946'],
  ['COMMON_FOE_VALUE_PER_OPINION_WEIGHT', 'CvDiplomacyAI.cpp 21931'],
  ['EACH_GOLD_PER_TURN_VALUE_PERCENT', 'CvDealAI.cpp 1017 (the divisor when gold per turn is worked out from a value), 1146'],
  // Divided by after the game shrinks them (DIVISOR_LIMITS says how far).
  ['SETTLER_EVALUATION_DISTANCE', 'CvPlayer.cpp 23611-23631, 23682'],
  ['PROGRESS_POPUP_TURN_FREQUENCY', 'CvGame.cpp 7624-7630'],
  // From a scan of every division by a rule's getter in the game's code.
  ['MAX_HIT_POINTS', 'CvUnit.cpp 2806, 2814, 2821, 3246, 9862, 10796-11184; CvAStar.cpp 1044, 1700: damage and strength are divided by a unit’s hit points'],
  ['MAX_CITY_HIT_POINTS', 'CvDiplomacyAI.cpp 6609; CvTacticalAnalysisMap.cpp 772: a city’s damage and strength are divided by its hit points'],
  ['RELIGION_MISSIONARY_PRESSURE_MULTIPLIER', 'CvTradeClasses.cpp 4082-4083; CvUnit.cpp 6931: pressure is divided by it'],
  ['WEEKS_PER_MONTHS', 'CvGameCoreUtils.cpp 962; CvGameTextMgr.cpp 156-158: only when a game counts its calendar in weeks'],
  // Divided by after the game adds to it or shares it out (DIVISOR_LIMITS says how).
  ['MILITARY_STRENGTH_BASE', 'CvDiplomacyAI.cpp 6389-6402'],
  ['RELIGION_ATHEISM_PRESSURE_PER_POP', 'CvReligionClasses.cpp 3514-3534'],
]);

/** What a divisor needs: the smallest safe value, and what 0 does when it does not stop the game. */
interface DivisorLimit {
  /**
   * The least value (default 1). A number below 0 is refused too: it does not stop the game, but it turns the sum round
   * (movement points or hit points below 0, CvUnit.cpp 9404, 13648), or reaches 0 as the game adds to it.
   */
  min: number;
  /** Words after "the game divides by it, " saying what the game does to it first. */
  after?: string;
  /** What 0 does when the division is of decimals, which gives infinity instead of stopping the game. */
  zeroBreaks?: string;
  /** The game's code that shows it. */
  lines: string;
}

/**
 * The divisors that need more than "at least 1", checked in the game's code. The hint ("At least 2.", and behind "More"
 * "Why not less: the game divides by it, …") and the refusal (validateTweak.ts) both read this, so they cannot disagree.
 */
const DIVISOR_LIMITS: ReadonlyMap<string, DivisorLimit> = new Map<string, DivisorLimit>([
  ['SETTLER_EVALUATION_DISTANCE', { min: 2, after: 'after adding 1 for every 20 turns and taking two thirds for a Settler without escort, so 1, or a number below 0, reaches 0', lines: 'CvPlayer.cpp 23611 (read), 23614 (+ turn × 5 / 100), 23629-23631 (×2/3 when not escorted), 23682 (divided by)' }],
  ['PROGRESS_POPUP_TURN_FREQUENCY', { min: 2, after: 'after the game speed adjustment, and 1 becomes 0 at Quick speed', lines: 'CvGame.cpp 7624-7630: ×67/100 at Quick (its train percent), then turns % it' }],
  ['UNIT_MAINTENANCE_GAME_EXPONENT_DIVISOR', { min: 1, zeroBreaks: 'breaks unit upkeep: the division gives infinity, so the gold units cost comes out as nonsense', lines: 'CvTreasury.cpp 569, 633: a division of decimals, so 0 gives infinity (or not-a-number on the first turn), not a crash' }],
  ['AI_STRATEGY_EARLY_EXPLORATION_EXPLORERS_WEIGHT_DIVISOR', { min: 1, after: 'after adding the number of explorers, so a number below 0 can reach 0 too', lines: 'CvEconomicAI.cpp 1966-1967, 2044-2045: the sum squared' }],
  ['MILITARY_STRENGTH_BASE', { min: 1, after: 'after adding the army’s might, and a player without an army has none', lines: 'CvDiplomacyAI.cpp 6389-6402, for every player met, each turn' }],
  // Rebuilt from this alone when a city has no pressure left, then shared among its citizens (3523, 3529) and divided by (3534): 100 is more than a city ever has.
  ['RELIGION_ATHEISM_PRESSURE_PER_POP', { min: 100, after: 'after sharing it among the citizens of a city', lines: 'CvReligionClasses.cpp 3514-3534' }],
  ['WEEKS_PER_MONTHS', { min: 1, lines: 'CvGameCoreUtils.cpp 962 (CALENDAR_WEEKS only); no Brave New World game counts in weeks' }],
]);

/**
 * A rule the game divides by, so a value below its least is refused (validateTweak.ts) and its hint says "at least N":
 * its game name ends in DIVISOR or DENOMINATOR (or it is in UNNAMED_DIVISORS), the game reads it (ruleIsLive)
 * and does not guard it (GUARDED_DIVISORS).
 */
export function isDivisorRule(name: string): boolean {
  return (/_(DIVISOR|DENOMINATOR)$/.test(name) || UNNAMED_DIVISORS.has(name)) && ruleIsLive(name) && !GUARDED_DIVISORS.has(name);
}

/** A divisor rule's limit (DIVISOR_LIMITS, else "at least 1"), or undefined for a rule that is not one. */
export function divisorLimit(name: string): DivisorLimit | undefined {
  if (!isDivisorRule(name)) return undefined;
  return DIVISOR_LIMITS.get(name) ?? { min: 1, lines: UNNAMED_DIVISORS.get(name) ?? '' };
}

/** The hint words of a divisor rule: "At least 1: the game divides by it."; a longer reason goes behind "More". */
function divisorHint(name: string): string | undefined {
  const limit = divisorLimit(name);
  if (!limit) return undefined;
  if (!limit.zeroBreaks && !limit.after) return `At least ${limit.min}: the game divides by it.`;
  return `At least ${limit.min}.\n${WHY_NOT_LESS} the game divides by it, ${limit.zeroBreaks ? `and 0 ${limit.zeroBreaks}` : limit.after}.`;
}

/** Why a value of a divisor rule is refused, or undefined when it is safe. Worded from DIVISOR_LIMITS, as the hint is. */
function divisorRefusal(name: string, value: number): string | undefined {
  const limit = divisorLimit(name);
  if (!limit || !Number.isFinite(value) || value >= limit.min) return undefined;
  const why = limit.zeroBreaks ? `the game divides by it, and 0 ${limit.zeroBreaks}` : `the game divides by it${limit.after ? ', ' + limit.after : ''}`;
  return `is ${value}, but it must be at least ${limit.min}: ${why}. Type ${limit.min} or more`;
}

/**
 * Why a rule cannot be, or (`soft`) had better not be, set to a value: what the game divides by (DIVISOR_LIMITS), rolls,
 * looks around by, raises to a power or keeps in a small number (ruleLimits.ts; `added`: how many technologies or resources the mod adds). A rule that changes nothing has no limit.
 */
export function ruleRefusal(name: string, value: number, added: AddedCount): { soft: boolean; why: string } | undefined {
  const divided = divisorRefusal(name, value);
  if (divided) return { soft: false, why: divided };
  if (!ruleIsLive(name)) return undefined;
  if (value < 0 && countsFromNone(name, GAME_VALUES.get(name) ?? NaN)) return { soft: true, why: `is ${value}, but it should be at least 0: ${BELOW_NONE}. Type 0 or more` };
  return limitRefusal(name, value, added);
}
const GAME_VALUES: ReadonlyMap<string, number> = new Map(BROWSE_RULES.map((r) => [r.name, Number(r.value)]));

/** How many technologies or resources a mod adds to the game's: a limit that is their number grows by it. */
export const addedByMod = (components: readonly ModComponent[]): AddedCount => (kind) => components.filter((c) => isNew(c, kind)).length;

/**
 * The least and the most a rule's box may take, as the game stores it: what {@link ruleRefusal} refuses outright. A value
 * that is only unwise (`soft`) has no limit here: it is saved, and a warning says why.
 */
export function ruleRange(name: string, added: AddedCount): { min?: number; max?: number } {
  const divisor = divisorLimit(name);
  if (divisor) return { min: divisor.min };
  const limit = ruleIsLive(name) ? RULE_LIMITS.get(name) : undefined;
  if (!limit || limit.soft) return {};
  return { ...(limit.min !== undefined ? { min: limit.min } : {}), ...(limit.max !== undefined ? { max: limit.max + (limit.grows ? added(limit.grows) : 0) } : {}) };
}

/**
 * Whether the game reads a rule as a whole number: every rule its code reads, but the few read as decimals
 * (defineReaders.generated.ts DEFINES_READ_AS_DECIMALS). getDefineINT takes the database value with GetInt, so a
 * fraction is cut (CvGlobals.cpp getDefineValue(int&)): 0.5 is read as 0.
 */
export function ruleReadsWholeNumbers(name: string): boolean {
  return ruleReader(name) === 'dll' && !DECIMAL_RULES.has(name);
}
const DECIMAL_RULES: ReadonlySet<string> = new Set(DEFINES_READ_AS_DECIMALS);

/** The game's value of a rule as its box shows it (a featured rule in its scale: city strength in whole points). */
export function ruleGameValue(rule: Pick<BrowseRule, 'name' | 'value'>): string | number {
  const scale = common.get(rule.name)?.scale ?? 1;
  return Number.isFinite(Number(rule.value)) ? Number(rule.value) / scale : rule.value;
}

/**
 * A rule's hint: its hand hint (RULE_WORDS), its family's hint, its limits (ruleLimits.ts), and the note for a rule the game never uses or reads
 * only on its screens or map scripts. With `game`, the whole hint its box shows, ending with "Game value N.": the one source the box, the settings index and search read.
 */
export function ruleHint(rule: Pick<BrowseRule, 'name'> & Partial<Pick<BrowseRule, 'value'>>, opts: { game?: boolean; note?: string | undefined } = {}): string {
  const reader = ruleReader(rule.name);
  const note = reader === 'dll' || reader === 'shippedDll' ? undefined : READER_NOTES[reader].note;
  const words = RULE_WORDS[rule.name]?.hint;
  // What a rule would do, and why it changes nothing, open from "More": the note under the box says that it does nothing.
  const behind = (hint: string | undefined) => hint && note && !ruleIsLive(rule.name) ? `\n${hint}` : hint;
  // What nobody has tried is said in sight.
  const own = /not tried in a game/i.test(words ?? '') ? words : behind(words);
  const game = opts.game && rule.value !== undefined ? `Game value ${ruleGameValue(rule as Pick<BrowseRule, 'name' | 'value'>)}.` : undefined;
  // `note`: what the box adds about this mod (a dormant rule's soft note), kept by its family's words, before the game's value.
  const limit = ruleIsLive(rule.name) ? limitHint(rule.name) : undefined;
  // A dormant rule's two sentences stay together ("It matters only once …. Your mod has none yet …").
  const middle = RULE_WORDS[rule.name]?.dormantUntil ? [limit, templateHint(rule.name)] : [templateHint(rule.name), limit];
  return joinHints(own, ...middle.map(behind), opts.note, note, game);
}

export const RULES_BY_TOPIC = new Map(RULE_TOPICS.map((topic) =>
  [topic, BROWSE_RULES.filter((r) => r.topic === topic).sort((a, b) => Number(!!b.common) - Number(!!a.common))]));

/** A goal's rules that can change the game, and those that cannot (folded away on the page, `ruleIsLive`). */
export const LIVE_RULES_BY_TOPIC = new Map(RULE_TOPICS.map((topic) => [topic, RULES_BY_TOPIC.get(topic)!.filter((r) => ruleIsLive(r.name))]));
export const DEAD_RULES_BY_TOPIC = new Map(RULE_TOPICS.map((topic) => [topic, RULES_BY_TOPIC.get(topic)!.filter((r) => !ruleIsLive(r.name))]));
/** The goals a player browses: those with a rule that changes the game ("Cooperate with another leader" has none). */
export const GOAL_TOPICS = RULE_TOPICS.filter((topic) => LIVE_RULES_BY_TOPIC.get(topic)!.length > 0);
/** The rules of the goals that have no live rule: one closed section, "Rules that change nothing". */
export const RULES_OF_EMPTY_GOALS = RULE_TOPICS.filter((topic) => !GOAL_TOPICS.includes(topic)).flatMap((topic) => RULES_BY_TOPIC.get(topic)!);
/** Said once at the top of each goal's fold of the rules that change nothing. */
export const DEAD_RULES_NOTE =
  'Changing these does nothing in the game: the game never uses them, writes its own value over them when it loads, or reads them only on a screen. Each title says which.';

const startsAWord = (text: string, word: string) => {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!)) return true;
  }
  return false;
};
/**
 * A word without its plural ending, so "settlers", "policies" and "great generals" find what their singulars do: -ies → -y, -sses/-shes/-ches/-xes lose -es, and -s goes unless the word ends -ss, -us or -is.
 * Applied alike to the search words and to the words searched.
 */
function singular(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (/(ss|sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}
const singulars = (text: string) => text.replace(/[\p{L}\p{N}]+/gu, singular);
const normalise = (s: string) => plainSigns(s).toLowerCase().replace(/[\s_-]+/g, ' ').trim();
const searchIndex = BROWSE_RULES.map((rule) => {
  const name = normalise(rule.name);
  const label = normalise(ruleTitle(rule));
  // The hand words only: a reader's note ("never uses") would make every unused rule match. The title, game name and
  // search words name the rule; the hint is prose about it, so a word found only there ranks below.
  const titled = singulars(normalise([name, label, RULE_WORDS[rule.name]?.search].join(' ')));
  const direct = singulars(normalise([titled, RULE_WORDS[rule.name]?.hint].join(' ')));
  const goal = singulars(normalise(rule.topic?.title ?? ''));
  const group = singulars(normalise(rule.topic?.group ?? ''));
  return { rule, name, label, titled, direct, withGoal: goal + ' ' + titled, withGoalAndHint: goal + ' ' + direct, group };
});

/** A rule found by a search, its rank (lower is better) and whether any query word was found only in its hint. */
interface RuleHit { rule: BrowseRule; rank: number; viaHint: boolean }

let tieOrder: Map<string, number> | undefined;
/** Among equal ranks: A few to start with first, then the player's goal groups before the computer players', then the name. */
function tieKey(rule: BrowseRule): number {
  tieOrder ??= new Map(BROWSE_RULES.map((r) => [r.name,
    (MOST_CHANGED_RULES.some((m) => m.name === r.name) ? 0 : 2) + ((PLAYER_RULE_GROUPS as readonly string[]).includes(r.topic?.group ?? '') ? 0 : 1)]));
  return tieOrder.get(rule.name) ?? 3;
}

/**
 * Rules matching a search, best first. Ranks found without the hint: 0 the whole game name or title; 1 the search as a
 * phrase in the title, game name or search words; 2 every word there; 3 with the goal's title; 4 the group heading.
 * With the hint's words: 2.5 the phrase, 2.7 every word, 3.5 with the goal's title. A rule takes its best rank, and is
 * `viaHint` only when no rank without the hint finds it, so a word found only in a rule's hint ranks below every rule
 * found by its title, game name or search words (hand hints are long and true, and "city look" would
 * find war rules by "a city" and "looks"). Words match the start of a word, plurals as singulars. A rule that changes
 * nothing comes after every live one; ties go to A few to start with, then the player's goal groups, then the name.
 */
export function searchRulesRanked(filter: string): RuleHit[] | undefined {
  const choices = filter.split(',').map(normalise).filter(Boolean).map((raw) => {
    const query = singulars(raw);
    return { raw, query, words: query.split(' ') };
  });
  if (!choices.length) return undefined;
  const hits: RuleHit[] = [];
  // A rule that changes nothing stays findable, after every rule that does (an exact title or game name aside).
  const last = (rule: BrowseRule, rank: number) => (rank === 0 || ruleIsLive(rule.name) ? rank : 10 + rank);
  for (const { rule, name, label, titled, direct, withGoal, withGoalAndHint, group } of searchIndex) {
    let free = Infinity;
    let hinted = Infinity;
    for (const { raw, query, words } of choices) {
      if (raw === name || raw === label) { free = 0; break; }
      // Short XP searches must not match “expand”, “explore” or “expiration”. A word matches the start of a word, so
      // “look” does not find “onlookers”.
      const contains = (text: string) => words.every((word) => word === 'xp'
        ? /\b(xp|experience)\b/.test(text) : startsAWord(text, word));
      const phrase = (text: string) => (' ' + text + ' ').includes(' ' + query + ' ');
      if (phrase(titled)) free = Math.min(free, 1);
      else if (contains(titled)) free = Math.min(free, 2);
      else if (contains(withGoal)) free = Math.min(free, 3);
      // A heading like “Units and movement” cannot supply “movement” to every cost rule.
      else if (contains(group) || (group && query.includes(group) && contains(group + ' ' + withGoal))) free = Math.min(free, 4);
      if (phrase(direct)) hinted = Math.min(hinted, 2.5);
      else if (contains(direct)) hinted = Math.min(hinted, 2.7);
      else if (contains(withGoalAndHint)) hinted = Math.min(hinted, 3.5);
    }
    const rank = Math.min(free, hinted);
    if (Number.isFinite(rank)) hits.push({ rule, rank: last(rule, rank), viaHint: !Number.isFinite(free) });
  }
  return hits.sort((a, b) => a.rank - b.rank || tieKey(a.rule) - tieKey(b.rule) || a.rule.name.localeCompare(b.rule.name));
}

/** An empty filter leaves browsing intact. Commas separate alternatives in saved projects. */
export function searchRules(filter: string): BrowseRule[] | undefined {
  return searchRulesRanked(filter)?.map(({ rule }) => rule);
}

/**
 * The goal groups a player meets first on the Game rules page, and the ones about how computer players and
 * city-states think, folded under "advanced". Every group of RULE_TOPICS is in exactly one of the two.
 */
export const PLAYER_RULE_GROUPS = ['Cities and land', 'Units and movement', 'Culture, science and faith', 'Setup and victory'] as const;
export const THINKING_RULE_GROUPS = ['City-states', 'Diplomacy', 'War and peace', 'Computer players'] as const;

/** The headings of "A few to start with", in order. */
export const MOST_CHANGED_GROUPS = ['Cities', 'Growth and happiness', 'Units and combat', 'Culture, science and faith', 'Gold', 'Setup'] as const;
type MostChangedGroup = (typeof MOST_CHANGED_GROUPS)[number];
const fromCommon: Record<(typeof COMMON_DEFINES)[number]['group'], MostChangedGroup> = {
  Cities: 'Cities', 'Growth and happiness': 'Growth and happiness', Combat: 'Units and combat',
  'Culture and policies': 'Culture, science and faith', Religion: 'Culture, science and faith', Gold: 'Gold', 'The game': 'Setup',
};

/**
 * "A few to start with": the rules shown first, as boxes, on the Game rules page. They were chosen by hand:
 * the featured rules (COMMON_DEFINES, chosen for beginner goals) and, below them, others a player would name (capture
 * population, experience, golden age culture, sight, hills and rivers, tile buying, wonders per city, units per tile).
 * Not among them: rules that change nothing or not what their names say (research rate,
 * never used; sight recheck and city-state gift experience, read but not what a player means), nor the starting distance, which
 * only World Builder maps read. tests/rule-topics.test.ts refuses a rule here that changes nothing.
 */
export const MOST_CHANGED_RULES: readonly { name: string; group: MostChangedGroup }[] = [
  ...COMMON_DEFINES.map((rule) => ({ name: rule.name, group: fromCommon[rule.group] })),
  { name: 'CITY_CAPTURE_POPULATION_PERCENT', group: 'Cities' },
  { name: 'MAX_WORLD_WONDERS_PER_CITY', group: 'Cities' },
  { name: 'MAX_NATIONAL_WONDERS_PER_CITY', group: 'Cities' },
  { name: 'MAXIMUM_BUY_PLOT_DISTANCE', group: 'Gold' },
  { name: 'GOLDEN_AGE_CULTURE_MODIFIER', group: 'Growth and happiness' },
  { name: 'EXPERIENCE_PER_LEVEL', group: 'Units and combat' },
  { name: 'HILLS_EXTRA_MOVEMENT', group: 'Units and combat' },
  { name: 'RIVER_EXTRA_MOVEMENT', group: 'Units and combat' },
  { name: 'PLOT_UNIT_LIMIT', group: 'Units and combat' },
  { name: 'BASE_UNIT_UPGRADE_COST', group: 'Units and combat' },
  { name: 'BARBARIAN_CAMP_ODDS_OF_NEW_CAMP_SPAWNING', group: 'Units and combat' },
  { name: 'CULTURE_COST_LATER_PLOT_MULTIPLIER', group: 'Culture, science and faith' },
  { name: 'GREAT_PERSON_THRESHOLD_BASE', group: 'Culture, science and faith' },
  { name: 'TRADE_ROUTE_BASE_GOLD', group: 'Gold' },
];
