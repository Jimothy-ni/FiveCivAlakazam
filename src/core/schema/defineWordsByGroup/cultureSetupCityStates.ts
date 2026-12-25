/**
 * Hand words for the global rules of the goal groups: Culture, science and faith; Setup and victory; City-states.
 * Same shape and rules as RULE_WORDS in ../defineWords.ts, which spreads this in: each entry checked against the
 * released game code (CvGameCoreDLL_Expansion2 of the Firaxis DLL source) at the file and line its comment
 * names, with the game's UI scripts (Assets/DLC/Expansion2/UI) where a screen reads the rule too.
 * A rule appears in exactly one source (tests/rule-words.test.tsx). Pure data.
 *
 * Rules that mean something else than their name says:
 * - ADVANCED_START_CITY_COST and ADVANCED_START_POPULATION_COST price every Settler (the Settler's own cost is 0,
 *   CvPlayer.cpp 619, 7649, 22929-22975), so they live; the other Advanced Start rules are read only by Advanced Start,
 *   which a Brave New World game never uses (CvPlayer.cpp 774).
 * - The PERMANENT_WAR_* chances decide whether a city-state becomes wary of an attacker; permanent war is switched off
 *   in the code (CvMinorCivAI.h 18, CvMinorCivAI.cpp 9090-9215).
 * - TOURISM_MODIFIER_SHARED_RELIGION is also the trade-route and open-borders tourism bonus; those two rules are never
 *   read (CvCultureClasses.cpp 3017-3032).
 * - Read but able to change nothing: the three ZERO_SUM_* (their setters have no caller), MINOR_CIV_SCIENCE_BONUS_MULTIPLIER
 *   (SetGetsScienceFromPlayer has no caller), NUM_POLICY_BRANCHES_ALLOWED, OWNERSHIP_SCORE_DURATION_THRESHOLD,
 *   MAX_YIELD_STACK, ALREADY_OWNED_STRATEGIC_VALUE and the Advanced Start rules.
 */
import type { RuleWords } from '../defineWords';

// CvGame.cpp 697: CvStartPositioner runs only for a map saved from World Builder.
const WHY_WORLD_BUILDER = 'The starting places of a random map are chosen by the map scripts, which do not read it.';
const WORLD_BUILDER = `Used only on maps saved from World Builder.\n${WHY_WORLD_BUILDER}`;
// CvPlayerAI.cpp 192, 405 (AI_foundValue); CvLuaPlayer.cpp 8597 (GetRecommendedFoundCityPlots, InGame.lua 954).
const SETTLER_TOO = 'The suggested city sites shown when you select a Settler use the same score.';
const SETTLE = `Higher: computer players look for this more when they found a city.\n${SETTLER_TOO}`;
// CvPlayer.cpp 774, 19999-20780: every player starts with -1 Advanced Start points; only a script could grant them.
const NO_ADVANCED_START = 'Only Advanced Start reads it, and a Brave New World game never gives Advanced Start points: every player starts with none and no setup screen offers them.';
// CvDiplomacyAI.cpp 3690-4170 (GetBestApproachTowardsMinorCiv): the stance with the highest weight wins.
const HIGHEST_WINS = 'A computer player weighs how to treat each city-state; the stance with the highest weight wins.';
const STANCE = `Higher makes this stance likelier; below 0, less likely.\n${HIGHEST_WINS}`;
// CvDiplomacyAI.cpp 12105-12270: a gift is made when the score is above "How much a computer player must want to gift a city-state gold".
const GIVES = 'It gives when the score is above the gift threshold.';
const GIVES_AND_SPIES = `${GIVES} The same weight scores which city-state it sends a spy to.`;
const GIFT = `Higher makes computer players likelier to give it gold.\n${GIVES}`;
const GIFT_AND_SPY = `Higher makes computer players likelier to give it gold.\n${GIVES_AND_SPIES}`; // CvEspionageClasses.cpp 5150-5200
// CvMinorCivAI.cpp 3883-4200 (GetPersonalityQuestBias): percent multipliers on a quest's chance.
const CONQUER_TARGET = '100 changes nothing; lower makes conquest less likely, higher more likely.\nIt counts when the city-state looks like this kind of target to the leader.'; // CvDiplomacyAI.cpp 4141-4168
const QUEST_WEIGHT = '100 leaves its chance as it is; 0: never picked.';
// CvMinorCivAI.cpp 6685-7120: the era is the receiving civilization's; an ally is also a friend, so it gets both amounts.
const ALSO_FRIEND = 'An ally is also a friend, so it gets this and the friend amount.';

export const WORDS: Record<string, RuleWords> = {
  // ─── Setup and victory · Start a game ───
  HIDDEN_START_TURN_OFFSET: { title: 'Turns added before the date is shown', hint: 'Changes only the date shown, not the turn.\nThe date stands in the top bar, saves and Great Work dates.' }, // CvGameTextMgr.cpp 60-67
  MIN_TIMER_UNIT_DOUBLE_MOVES: { title: 'Multiplayer: wait before a moved unit joins a group selection', hint: 'Leaves a unit that has just moved out of a group selection. Not tried in a game yet.\nWith simultaneous turns, this is for selecting every unit on a tile (or every hurt one). The time is counted in ticks, tiny parts of a second. Very likely it guards against moving a unit twice.', topic: 'Move and explore' }, // CvGame.cpp 2767, 3309
  ADVANCED_START_CITY_COST: { title: 'Settler cost: base production', hint: 'Production a Settler costs before the citizens and later-era extras below are added.\nA Settler’s own cost is 0: its price is this, times the game speed’s growth percent, plus the population cost below, plus the value of the free buildings of a later starting era. In an Ancient start at Standard speed that is 84 + 22 = 106 for a human player; a computer player’s citizen part is scaled by the difficulty’s growth rate for computer players (about 96 in all on Deity). Also priced cities in Advanced Start, which a Brave New World game never uses.', search: 'settler cost production price found city', topic: 'Build and buy things' }, // CvPlayer.cpp 619, 7649, 22966, 23005-23008
  ADVANCED_START_POPULATION_COST: { title: 'Settler cost per starting citizen (percent of its food)', hint: 'Share of the food its first citizens need, added to a Settler’s cost: 150 adds 22 at Standard speed.\nIt is a share of the food the city would need to grow at that size, so that food changes Settler costs too. Computer players on higher difficulties pay less (12 on Deity). Worked out once, when the game starts.', search: 'settler cost production price', topic: 'Build and buy things' }, // CvPlayer.cpp 22968-22972, 23005-23008
  ADVANCED_START_CITY_COST_INCREASE: { title: 'Advanced Start: extra city price per city (percent)', noEffect: true, hint: NO_ADVANCED_START }, // CvPlayer.cpp 20210-20219
  ADVANCED_START_POPULATION_COST_INCREASE: { title: 'Advanced Start: extra citizen price per citizen', noEffect: true, hint: NO_ADVANCED_START }, // CvPlayer.cpp 20263-20269
  ADVANCED_START_ALLOW_UNITS_OUTSIDE_CITIES: { title: 'Advanced Start: units outside cities', noEffect: true, hint: NO_ADVANCED_START }, // CvPlayer.cpp 20043
  ADVANCED_START_MAX_UNITS_PER_CITY: { title: 'Advanced Start: units per city', noEffect: true, hint: NO_ADVANCED_START }, // CvPlayer.cpp 20069
  ADVANCED_START_VISIBILITY_COST: { title: 'Advanced Start: price to reveal a tile', noEffect: true, hint: NO_ADVANCED_START }, // CvPlayer.cpp 20722
  ADVANCED_START_VISIBILITY_COST_INCREASE: { title: 'Advanced Start: extra reveal price per tile seen', noEffect: true, hint: NO_ADVANCED_START }, // CvPlayer.cpp 20754-20774
  ADVANCED_START_CITY_PLACEMENT_MAX_RANGE: { title: 'Advanced Start: furthest city from the start', noEffect: true, hint: NO_ADVANCED_START }, // CvPlayer.cpp 20168-20184
  // Written over by the game when it loads (CvDllDatabaseUtility.cpp 254): the engine's fixed player slots.
  MAX_CIV_PLAYERS: { title: 'Player slots for civilizations and city-states' },
  MAX_CIV_TEAMS: { title: 'Team slots for civilizations and city-states' },
  MAX_MAJOR_CIVS: { title: 'Most civilizations in a game' },
  MAX_MINOR_CIVS: { title: 'Most city-states in a game' },
  MAX_PLAYERS: { title: 'Player slots, barbarians included' },
  MAX_TEAMS: { title: 'Team slots, barbarians included' },
  BARBARIAN_PLAYER: { title: 'Barbarians’ player number' },
  BARBARIAN_TEAM: { title: 'Barbarians’ team number' },

  // ─── Setup and victory · Place starting positions (CvSiteEvaluationClasses.cpp) ───
  MIN_START_AREA_TILES: { title: 'Smallest landmass a civilization may start on (tiles)', hint: `Smaller landmasses get no start. Used only on maps saved from World Builder.\nNor do landmasses with no good city sites. ${WHY_WORLD_BUILDER}` }, // CvStartPositioner.cpp 60
  MIN_DISTANCE_OTHER_AREA_PERCENT: { title: 'Start spacing across water (percent of the land spacing)', hint: `100: as far apart as on the same land. Used only on maps saved from World Builder.\nIt is a share of the spacing two starts on the same land need. ${WHY_WORLD_BUILDER}` }, // CvStartPositioner.cpp 712
  MAJOR_CIV_FOOD_REQUIREMENT: { title: 'Food a start needs on a neighbouring tile', hint: `Higher: civilizations start on better land. Used only on maps saved from World Builder.\nOne tile next to the start must have this much food before improvements. ${WHY_WORLD_BUILDER}` }, // CvStartPositioner.cpp 596, 727-753
  MINOR_CIV_FOOD_REQUIREMENT: { title: 'Food a city-state start needs on a neighbouring tile', hint: `Higher: city-states start on better land. Used only on maps saved from World Builder.\nOne tile next to the start must have this much food before improvements. A civilization uses it too when no start meets its own rule. ${WHY_WORLD_BUILDER}`, topic: 'Choose starting places' }, // CvStartPositioner.cpp 595, 637-640
  MIN_START_FOUND_VALUE_AS_PERCENT_OF_BEST: { title: 'Worst start allowed, percent of the best site on the map', hint: `Higher: only better sites become starts. Used only on maps saved from World Builder.\nA start must score more than this share of the best site. ${WHY_WORLD_BUILDER}` }, // CvStartPositioner.cpp 599, 660
  START_AREA_FOOD_MULTIPLIER: { title: 'Start site score: weight of food', hint: `Higher: starts with much food are preferred. Used only on maps saved from World Builder.\nEach tile’s food, times its ring weight, times this. ${WHY_WORLD_BUILDER}` }, // CvSiteEvaluationClasses.cpp 1178
  START_AREA_HAPPINESS_MULTIPLIER: { title: 'Start site score: weight of luxuries and happiness', hint: `Higher: starts near luxuries are preferred. Used only on maps saved from World Builder.\nEach tile’s happiness value, times its ring weight, times this. ${WHY_WORLD_BUILDER}` }, // CvSiteEvaluationClasses.cpp 1179
  START_AREA_PRODUCTION_MULTIPLIER: { title: 'Start site score: weight of production', hint: WORLD_BUILDER }, // CvSiteEvaluationClasses.cpp 1180
  START_AREA_GOLD_MULTIPLIER: { title: 'Start site score: weight of gold', hint: WORLD_BUILDER }, // CvSiteEvaluationClasses.cpp 1181
  START_AREA_SCIENCE_MULTIPLIER: { title: 'Start site score: weight of science', hint: WORLD_BUILDER }, // CvSiteEvaluationClasses.cpp 1182
  START_AREA_FAITH_MULTIPLIER: { title: 'Start site score: weight of faith', hint: WORLD_BUILDER }, // CvSiteEvaluationClasses.cpp 1183
  START_AREA_RESOURCE_MULTIPLIER: { title: 'Start site score: weight of tradeable resources', hint: WORLD_BUILDER }, // CvSiteEvaluationClasses.cpp 1184
  START_AREA_STRATEGIC_MULTIPLIER: { title: 'Start site score: weight of defensive value', hint: `Higher: starts near hills and mountains are preferred. Used only on maps saved from World Builder.\nHills next to the site, mountains two tiles away, and the starting-site weight of features next to it (Jungle and Marsh -10; a feature’s own setting). ${WHY_WORLD_BUILDER}` }, // CvSiteEvaluationClasses.cpp 1185, 1011-1050
  START_AREA_BUILD_ON_COAST_PERCENT: { title: 'Start site score: bonus on the coast (percent)', hint: WORLD_BUILDER }, // CvSiteEvaluationClasses.cpp 1223-1226
  SETTLER_FOOD_MULTIPLIER: { title: 'City site score: weight of food', hint: `Higher: computer players sooner settle where there is food.\nEach tile’s food, times its ring weight, times this. A tile worth nothing at all scores its ring weight × this × 2 below zero. ${SETTLER_TOO}`, search: 'settle city site location ai', topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 376, 416-420
  SETTLER_HAPPINESS_MULTIPLIER: { title: 'City site score: weight of luxuries and happiness', hint: `Higher: computer players sooner settle near luxuries nobody owns.\n${SETTLER_TOO}`, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 397-399
  SETTLER_PRODUCTION_MULTIPLIER: { title: 'City site score: weight of production', hint: SETTLE, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 380
  SETTLER_GOLD_MULTIPLIER: { title: 'City site score: weight of gold', hint: SETTLE, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 384
  SETTLER_SCIENCE_MULTIPLIER: { title: 'City site score: weight of science', hint: SETTLE, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 388
  SETTLER_FAITH_MULTIPLIER: { title: 'City site score: weight of faith', hint: SETTLE, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 392
  SETTLER_RESOURCE_MULTIPLIER: { title: 'City site score: weight of tradeable resources', hint: `Higher: computer players sooner settle near resources nobody owns.\n${SETTLER_TOO}`, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 400
  SETTLER_STRATEGIC_MULTIPLIER: { title: 'City site score: weight of defensive value', hint: `Higher: computer players sooner settle near hills and mountains.\nHills next to the site, mountains two tiles away, and the starting-site weight of features next to it (Jungle and Marsh -10; a feature’s own setting), on tiles nobody owns. ${SETTLER_TOO}`, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 402, 1011-1050
  SETTLER_BUILD_ON_COAST_PERCENT: { title: 'City site score: bonus on the coast (percent)', hint: `Higher: computer players sooner settle on the coast.\nGiven twice to a leader who cares much for the navy. ${SETTLER_TOO}`, topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 603-613
  SETTLER_EVALUATION_DISTANCE: { title: 'How far from a Settler sites are suggested (tiles)', hint: 'The suggested sites shown for a Settler lie within this many tiles of it.\nComputer players score the whole map and use this only to scale how much distance lowers a site’s score (it grows with the turn and the map size, ×2/3 for a Settler without escort).', topic: 'Found cities and expand borders' }, // CvLuaPlayer.cpp 8542-8599; CvPlayer.cpp 23611-23634, 23682
  SETTLER_DISTANCE_DROPOFF_MODIFIER: { title: 'Site score lost at the furthest distance (percent)', hint: 'Higher: computer players found their cities nearer home.\nIt is lost at the distance above; a nearer site loses proportionally less.', topic: 'Found cities and expand borders' }, // CvLuaPlayer.cpp 8543, 8598-8599; CvPlayer.cpp 23612, 23682-23684
  SETTLER_PRODUCTION_SPEED: { title: 'Fixed Settler cost (0: worked out)', hint: 'Above 0, a Settler costs exactly this much production.\nIt takes the place of the price worked out from the Settler cost rules (city, citizens and free buildings).', search: 'settler cost production price', topic: 'Build and buy things' }, // CvPlayer.cpp 22931-22934, 619
  CITY_RING_1_MULTIPLIER: { title: 'Site score: weight of tiles next to the city', hint: 'Higher: the tiles next to a city site matter more when the site is judged.\nEvery tile’s value is multiplied by the weight of its ring, for city sites and for World Builder starts alike.' }, // CvSiteEvaluationClasses.cpp 39, 362
  CITY_RING_2_MULTIPLIER: { title: 'Site score: weight of tiles two away', hint: 'Higher: tiles two away matter more when a city site is judged.' }, // CvSiteEvaluationClasses.cpp 40
  CITY_RING_3_MULTIPLIER: { title: 'Site score: weight of tiles three away', hint: 'Higher: tiles three away matter more when a city site is judged.' }, // CvSiteEvaluationClasses.cpp 41
  CITY_RING_4_MULTIPLIER: { title: 'Site score: weight of tiles four away', hint: 'Higher: computer players care more about luxuries and resources four tiles from a city site.\nOnly computer players’ city sites (and the Settler’s suggested sites) reach this far; yields count only to three away. It weights luxuries and tradeable resources on tiles nobody owns, and the penalty for a worthless tile: its weight × the food weight × 2 below zero (about −30 a tile in the game).', topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 42, 370-394, 396-401, 416-420
  CITY_RING_5_MULTIPLIER: { title: 'Site score: weight of tiles five away', hint: 'Higher: computer players care more about luxuries and resources five tiles from a city site.\nOnly luxuries and tradeable resources on tiles nobody owns count. The penalty for a worthless tile is weighted too (about −30 a tile in the game).', topic: 'Found cities and expand borders' }, // CvSiteEvaluationClasses.cpp 43, 396-401, 416-420
  BUILD_ON_RESOURCE_PERCENT: { title: 'Site score change on a resource (percent)', hint: 'Negative: computer players settle less often on top of a resource.\nOnly a resource the player can see counts. Also for World Builder starts.' }, // CvSiteEvaluationClasses.cpp 593-596, 1213-1216
  BUILD_ON_RIVER_PERCENT: { title: 'Site score bonus beside a river (percent)', hint: 'Also for World Builder starts.' }, // CvSiteEvaluationClasses.cpp 598-601, 1218-1221
  CHOKEPOINT_STRATEGIC_VALUE: { title: 'Defensive value of a mountain two tiles from a site', hint: 'Or any tile that cannot be entered; then times the defensive value weight.' }, // CvSiteEvaluationClasses.cpp 1018-1022
  HILL_STRATEGIC_VALUE: { title: 'Defensive value of a hill next to a site' }, // CvSiteEvaluationClasses.cpp 1025-1028
  ALREADY_OWNED_STRATEGIC_VALUE: { title: 'Defensive value of a city near a site', noEffect: true, hint: 'Counted only on tiles nobody owns, and a city’s tile always has an owner; World Builder starts skip it.' }, // CvSiteEvaluationClasses.cpp 396-403, 1041-1046

  // ─── Setup and victory · Win and score points ───
  OWNERSHIP_SCORE_DURATION_THRESHOLD: { title: 'Turns a tile must be owned to count for land score', noEffect: true, hint: 'It feeds only a count nothing reads: the score counts every tile owned, at once (Score points per tile).' }, // CvPlot.cpp 4265-4290; CvPlayer.cpp 4945-4952
  NUM_VICTORY_POINT_AWARDS: { title: 'Places that earn points in a race victory', hint: 'Only for a victory that does not end the game. The game has none.\nNone of the game’s victories awards points, so it changes nothing unless a mod adds one.' }, // CvGame.cpp 6563-6620, 8785-8830; CvInfos.cpp 2640
  MIN_GAME_TURNS_ELAPSED_TO_TEST_VICTORY: { title: 'Turns before any victory can be won', hint: 'Victories are not checked until more than this many turns have passed.' }, // CvGame.cpp 8436
  SCORE_POPULATION_MULTIPLIER: { title: 'Score points per citizen', hint: 'Then adjusted for map size.' }, // CvPlayer.cpp 4933-4940
  SCORE_LAND_MULTIPLIER: { title: 'Score points per tile owned', hint: 'Then adjusted for map size.' }, // CvPlayer.cpp 4945-4952
  SCORE_WONDER_MULTIPLIER: { title: 'Score points per wonder' }, // CvPlayer.cpp 4957-4961
  SCORE_TECH_MULTIPLIER: { title: 'Score points per technology', hint: 'None with science turned off for the game.' }, // CvPlayer.cpp 5005-5015
  SCORE_FUTURE_TECH_MULTIPLIER: { title: 'Score points per Future Tech', hint: 'Each time a repeating technology is finished, every player of the team gains this.' }, // CvTeam.cpp 5053-5069
  SCORE_POLICY_MULTIPLIER: { title: 'Score points per social policy', hint: 'None with policies turned off for the game.' }, // CvPlayer.cpp 4965-4973
  SCORE_GREAT_WORK_MULTIPLIER: { title: 'Score points per Great Work' }, // CvPlayer.cpp 4977-4981
  SCORE_BELIEF_MULTIPLIER: { title: 'Score points per belief of your religion', hint: 'Only for the civilization that founded a religion, not a pantheon alone.' }, // CvPlayer.cpp 4985-5000
  SCORE_RELIGION_CITIES_MULTIPLIER: { title: 'Score points per city following your religion', hint: 'Cities anywhere that follow the religion you founded.' }, // CvPlayer.cpp 4998
  ZERO_SUM_COMPETITION_WONDERS_VICTORY_POINTS: { title: 'Victory points for the most wonders', noEffect: true, hint: 'Read only by a step that nothing in the game calls.' }, // CvGame.cpp 10412-10414
  ZERO_SUM_COMPETITION_POLICIES_VICTORY_POINTS: { title: 'Victory points for the most policies', noEffect: true, hint: 'Read only by a step that nothing in the game calls.' }, // CvGame.cpp 10474-10476
  ZERO_SUM_COMPETITION_GREAT_PEOPLE_VICTORY_POINTS: { title: 'Victory points for the most Great People', noEffect: true, hint: 'Read only by a step that nothing in the game calls.' }, // CvGame.cpp 10536-10538
  VICTORY_POINTS_NEEDED_TO_WIN: { title: 'Victory points to win' },
  VICTORY_POINTS_PER_ERA: { title: 'Victory points per era' },
  SCORE_POPULATION_FACTOR: { title: 'Old score weight of population' },
  SCORE_LAND_FACTOR: { title: 'Old score weight of land' },
  SCORE_WONDER_FACTOR: { title: 'Old score weight of wonders' },
  SCORE_TECH_FACTOR: { title: 'Old score weight of technologies' },
  SCORE_FREE_PERCENT: { title: 'Old score: free share (percent)' },
  SCORE_VICTORY_PERCENT: { title: 'Old score: bonus for a victory (percent)' },
  SCORE_HANDICAP_PERCENT_OFFSET: { title: 'Old score: difficulty adjustment, base' },
  SCORE_HANDICAP_PERCENT_PER: { title: 'Old score: difficulty adjustment per level' },
  ALLOW_EXTENDED_PLAY: { title: 'Play on after a victory' },

  // ─── Setup and victory · Run the World Congress ───
  OWN_UNITED_NATIONS_VOTE_BONUS: { title: 'Extra vote for the United Nations’ builder (old count)', hint: 'Very likely changes nothing: World Congress delegates are counted elsewhere. Not tried in a game yet.\nIt is added only to an old count of votes that no screen of the game shows.' }, // CvTeam.cpp 1914-1935; VictoryProgress.lua 847-932 (commented out)
  DIPLO_VICTORY_CIV_DELEGATES_COEFFICIENT: { title: 'Delegates to win: weight of the number of civilizations', hint: 'Higher: a diplomatic victory needs more delegates, the more civilizations there are.\nThe number needed grows ever more slowly: the game takes the natural logarithm of the number of civilizations, times this, plus the constant, plus the same for city-states. A dead civilization counts half. The result is kept between one more than the host’s and one civilization’s delegates and all delegates there are.' }, // CvGame.cpp 5060-5118
  DIPLO_VICTORY_CIV_DELEGATES_CONSTANT: { title: 'Delegates to win: civilizations part, constant', hint: 'Added to the civilizations part; a part below 0 counts as 0.' }, // CvGame.cpp 5103-5107
  DIPLO_VICTORY_CS_DELEGATES_COEFFICIENT: { title: 'Delegates to win: weight of the number of city-states', hint: 'Higher: a diplomatic victory needs more delegates, the more city-states there are.\nIt grows ever more slowly (the natural logarithm of their number, times this). A destroyed one counts half, one bought out not at all.' }, // CvGame.cpp 5068-5080, 5108
  DIPLO_VICTORY_CS_DELEGATES_CONSTANT: { title: 'Delegates to win: city-states part, constant', hint: 'Added to the city-states part; a part below 0 counts as 0.' }, // CvGame.cpp 5108-5112
  LEAGUE_SESSION_SOON_WARNING_TURNS: { title: 'Warning before a Congress session (turns)', hint: 'Players are told a session is coming when this many turns are left.' }, // CvVotingClasses.cpp 1890-1893
  LEAGUE_MEMBER_PROPOSALS_BASE: { title: 'Proposals each proposing member may make', hint: 'For the host and each member with the right to propose this session.' }, // CvVotingClasses.cpp 5555-5576
  DIPLO_VOTE_SECRETARY_GENERAL_INTERVAL: { title: 'Turns between Secretary-General votes' },
  TEAM_VOTE_MIN_CANDIDATES: { title: 'Fewest candidates in a team vote' },
  UNITED_NATIONS_COUNTDOWN_TURNS: { title: 'Old United Nations vote countdown (turns)' },
  DIPLO_VICTORY_ALGORITHM_THRESHOLD: { title: 'Old votes-to-win formula: threshold' },
  DIPLO_VICTORY_BEYOND_ALGORITHM_MULTIPLIER: { title: 'Old votes-to-win formula: above the threshold' },
  DIPLO_VICTORY_TEAM_MULTIPLIER: { title: 'Old votes-to-win formula: teams' },
  DIPLO_VICTORY_DEFAULT_VOTE_PERCENT: { title: 'Old share of votes for a diplomatic victory (percent)' },

  // ─── Setup and victory · Change the view and messages ───
  MAX_YIELD_STACK: { title: 'Most yield icons stacked on a tile', noEffect: true, hint: 'Read only by a helper that nothing in the game calls.' }, // CvGameCoreUtils.cpp 838-848
  POST_COMBAT_TEXT_DELAY: { title: 'Delay before floating text after a fight', hint: 'Damage and experience numbers wait this long before they show. Not tried in a game yet.\nOther floating numbers wait too: this, times 1 to 3. Very likely seconds.' }, // CvUnit.cpp 6955, 13953; CvPlot.cpp 8193; CvUnitCombat.cpp 3095
  CITY_ZOOM_LEVEL_1: { title: 'City view camera zoom, first level', hint: 'Handed to the game’s graphics engine, which the rules never read.' }, // CvDllContext.cpp 562-565
  CITY_ZOOM_LEVEL_2: { title: 'City view camera zoom, second level', hint: 'Handed to the game’s graphics engine.' }, // CvDllContext.cpp 567-570
  CITY_ZOOM_LEVEL_3: { title: 'City view camera zoom, third level', hint: 'Handed to the game’s graphics engine.' }, // CvDllContext.cpp 572-575
  CITY_ZOOM_OFFSET: { title: 'City view camera offset', hint: 'Handed to the game’s graphics engine.' }, // CvDllContext.cpp 557-560
  PROGRESS_POPUP_TURN_FREQUENCY: { title: 'Turns between “Who is winning” screens', hint: 'Single-player only, adjusted for game speed (Quick shows it sooner).' }, // CvGame.cpp 7619-7636
  MINIMAP_RENDER_SIZE: { title: 'Minimap picture size' },
  CITY_SCREEN_CLICK_WILL_EXIT: { title: 'Clicking the map leaves the city screen', hint: '1: a click on the map closes the city screen; 0: it does not.' }, // CityView.lua 135

  // ─── Culture, science and faith · Research technologies ───
  NUM_OR_TECH_PREREQS: { title: 'How many “any one of” prerequisites are checked', hint: 'For technologies and social policies.\nNo technology or policy in the game has any. Computer players also look at this many of a technology’s or policy’s required ones when they plan ahead, so 0 makes them stop planning towards later ones.' }, // CvTechClasses.cpp 1126, 161; CvPolicyClasses.cpp 2902; CvTechAI.cpp 321-335; CvPolicyAI.cpp 749-760
  NUM_AND_TECH_PREREQS: { title: 'How many required technologies are checked', hint: 'Keep it at 6 or more: a technology’s further requirements are ignored, and one of the game’s has 6.\n0 removes every required technology. It also counts a policy’s required policies (2 at most in the game).' }, // CvTechClasses.cpp 1150, 184; CvPolicyClasses.cpp 2922, 2949
  NUM_UNIT_AND_TECH_PREREQS: { title: 'How many extra technologies a unit may need', hint: 'Beyond its own required technology. No unit in the game has any.', dormantUntil: { table: 'Unit_TechTypes', needs: 'a unit of your mod needs extra technologies' } }, // CvPlayer.cpp 6752; CvUnitClasses.cpp 303-317
  NUM_BUILDING_AND_TECH_PREREQS: { title: 'How many extra technologies a building may need', hint: 'Beyond its own required technology. No building in the game has any.', dormantUntil: { table: 'Building_TechAndPrereqs', needs: 'a building of your mod needs extra technologies' } }, // CvPlayer.cpp 7013; CvBuildingClasses.cpp 483
  TECH_COST_EXTRA_TEAM_MEMBER_MODIFIER: { title: 'Research cost per extra team member (percent)', hint: 'Each civilization on a team beyond the first raises the team’s technology costs by this.' }, // CvTechClasses.cpp 2052-2053
  SCIENCE_PER_POPULATION: { title: 'Science per citizen' }, // CvCity.cpp 7162
  RESEARCH_AGREEMENT_MOD: { title: 'Science bonus per research agreement (percent)', hint: '0: agreements give science only when they end.\nIt is a share of your cities’ science, for each agreement in force.' }, // CvPlayer.cpp 16670-16678, 16592
  RESEARCH_AGREEMENT_TIMER: { title: 'Research agreement length (turns)' },
  UNRESEARCHED_TECH_BONUS_FROM_KILLS_SLOPE: { title: 'Science from kills for unknown technologies (slope)' },
  UNRESEARCHED_TECH_BONUS_FROM_KILLS_INTERCEPT: { title: 'Science from kills for unknown technologies (base)' },

  // ─── Culture, science and faith · Adopt policies and ideologies ───
  NUM_POLICY_BRANCHES_ALLOWED: { title: 'Policy branches open at once', noEffect: true, hint: 'It only limits an old list of chosen branches that nothing fills: any number of branches can be opened.' }, // CvPolicyClasses.cpp 3559-3592
  POLICY_COST_INCREASE_TO_BE_EXPONENTED: { title: 'Policy cost step per policy owned', hint: 'Higher: each policy you own makes the next one cost more.\nPolicies owned times this is raised to the policy cost curve, then the first policy’s cost is added (free policies are not counted).' }, // CvPolicyClasses.cpp 2771-2791
  SWITCH_POLICY_BRANCHES_ANARCHY_TURNS: { title: 'Turns of anarchy when changing ideology', hint: 'Turns without government after an ideological revolution, for everyone.\nAlso when a civilization opens a policy branch that another branch blocks. No branch of the game blocks another, but a branch’s blocking list can be changed.' }, // CvDllNetMessageHandler.cpp 564; CvPolicyAI.cpp 613; CvPolicyClasses.cpp 3223-3228
  SWITCH_POLICY_BRANCHES_TENETS_LOST: { title: 'Tenets lost when changing ideology', hint: 'The new ideology gives as many free tenets as you had in the old one, less this, never below 0.\nCulture saved towards the next policy is lost too.' }, // CvPolicyClasses.cpp 3397-3400
  POLICY_COST_DISCOUNT_MAX: { title: 'Biggest policy cost discount (percent)', hint: 'Negative: all discounts together never cut the cost by more than this.\nPolicies, buildings, city-states and unique abilities can give discounts.' }, // CvPlayer.cpp 12679-12690
  IDEOLOGY_PERCENT_CLEAR_VICTORY_PREF: { title: 'Ideology choice: lead that rules out an ideology (percent)', hint: 'A victory wanted this much more than any other rules out the ideology that does not suit it.\nFreedom does not suit conquest, Order diplomacy, nor Autocracy science. It is for computer players.', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 348-367, 576
  IDEOLOGY_SCORE_GRAND_STRATS: { title: 'Ideology choice: points shared by victory plans', hint: 'Higher: the victory a computer player wants matters more for its ideology.\nThey are shared between the three ideologies by how well each suits the victories it wants.', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 369-381
  IDEOLOGY_SCORE_PER_FREE_TENET: { title: 'Ideology choice: points per free tenet it would give', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 386-388
  IDEOLOGY_SCORE_HOSTILE: { title: 'Ideology choice: points against a hostile rival’s ideology', hint: 'Added to the two other ideologies.', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 404-421
  IDEOLOGY_SCORE_GUARDED: { title: 'Ideology choice: points against a guarded rival’s ideology', hint: 'Added to the two other ideologies.', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 422-438
  IDEOLOGY_SCORE_AFRAID: { title: 'Ideology choice: points for a feared rival’s ideology', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 439-452
  IDEOLOGY_SCORE_FRIENDLY: { title: 'Ideology choice: points for a friendly rival’s ideology', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 453-466
  IDEOLOGY_SCORE_HAPPINESS: { title: 'Ideology choice: weight of happiness from tenets and public opinion', topic: 'Weigh personalities and goals' }, // CvPolicyAI.cpp 479-512

  // ─── Culture, science and faith · Spread religion ───
  RELIGION_GAME_FAITH_DELTA_NEXT_PANTHEON: { title: 'Extra faith for each later pantheon', hint: 'Added for every pantheon already founded, by anyone.\nAdjusted for game speed. A ruin that gives pantheon faith gives the cost plus twice this.' }, // CvReligionClasses.cpp 697-702; CvPlayer.cpp 5952
  RELIGION_FAITH_DELTA_NEXT_PROPHET: { title: 'Rise in Great Prophet faith cost', hint: 'The second costs this much more than the first, the third twice this more than the second, and so on.' }, // CvReligionClasses.cpp 1773-1789, 2192
  RELIGION_MIN_FAITH_FIRST_GREAT_PERSON: { title: 'Faith for the first Great Person bought with faith', hint: 'The first of each kind, once a policy or belief lets you buy it.' }, // CvReligionClasses.cpp 1793-1801; CvCity.cpp 4600-4625
  RELIGION_FAITH_DELTA_NEXT_GREAT_PERSON: { title: 'Rise in faith cost of each Great Person bought', hint: 'The second costs this much more than the first, the third twice this more than the second, and so on.' }, // CvReligionClasses.cpp 1805
  RELIGION_ATHEISM_PRESSURE_PER_POP: { title: 'Religious pressure worth one citizen', hint: 'Higher: cities change religion more slowly. The game’s screens show a tenth of this.\nA nearby city of a religion adds 60 a turn at Standard speed. Each new citizen adds this for the city’s main religion; a new pantheon adds twice this per citizen in its founder’s cities.' }, // CvReligionClasses.cpp 2999, 710, 3325-3332, 3523; CvCity.cpp 564
  RELIGION_INITIAL_FOUNDING_CITY_PRESSURE: { title: 'Pressure in a new holy city, per citizen', hint: 'Five times one citizen’s worth in the game, so the holy city follows its religion at once.' }, // CvReligionClasses.cpp 3008-3018
  RELIGION_PER_TURN_FOUNDING_CITY_PRESSURE: { title: 'Holy city’s own pressure each turn (times a city’s)', hint: '5: a holy city presses on itself as hard as five nearby cities would.' }, // CvReligionClasses.cpp 3263-3275, 2919-2925
  RELIGION_MISSIONARY_PRESSURE_MULTIPLIER: { title: 'Pressure per point of a missionary’s strength', hint: 'A Missionary or Great Prophet spreads its religious strength times this.\nScreens divide pressure by it too, so they show a tenth of the game’s own numbers.' }, // CvUnit.cpp 7144, 6931; CvTradeClasses.cpp 4082; InfoTooltipInclude.lua 1239
  RELIGION_DIPLO_HIT_INITIAL_CONVERT_FRIENDLY_CITY: { title: 'Grudge points for converting a leader’s city', hint: 'Higher: converting a leader’s city makes it dislike you more.\nIt counts when your religion becomes the main one in a city of a leader who founded a pantheon or religion, and theirs was not its main one. At the threshold, the points make the leader ask you to stop.' }, // CvReligionClasses.cpp 3784-3815; CvDiplomacyAI.cpp 21355-21358
  RELIGION_DIPLO_HIT_RELIGIOUS_FLIP_FRIENDLY_CITY: { title: 'Grudge points for converting a city of their religion', hint: 'When the city followed the leader’s own religion before.' }, // CvReligionClasses.cpp 3810-3813
  RELIGION_DIPLO_HIT_CONVERT_HOLY_CITY: { title: 'Grudge points for converting their holy city' }, // CvReligionClasses.cpp 3804-3807
  RELIGION_DIPLO_HIT_THRESHOLD: { title: 'Grudge points before a leader asks you to stop converting', hint: 'Promising to stop sets your points to one below this.' }, // CvDiplomacyAI.cpp 13187, 17588
  RELIGION_BELIEF_SCORE_WORKED_PLOT_MULTIPLIER: { title: 'Belief choice: weight of worked tiles', hint: 'How much a computer player values a belief on tiles its cities work, within 3 of a city.', topic: 'Weigh personalities and goals' }, // CvReligionClasses.cpp 5118-5121
  RELIGION_BELIEF_SCORE_OWNED_PLOT_MULTIPLIER: { title: 'Belief choice: weight of owned tiles not worked', topic: 'Weigh personalities and goals' }, // CvReligionClasses.cpp 5122-5125
  RELIGION_BELIEF_SCORE_UNOWNED_PLOT_MULTIPLIER: { title: 'Belief choice: weight of tiles nobody owns', topic: 'Weigh personalities and goals' }, // CvReligionClasses.cpp 5126-5129
  RELIGION_BELIEF_SCORE_CITY_MULTIPLIER: { title: 'Belief choice: weight of what it gives each city', topic: 'Weigh personalities and goals' }, // CvReligionClasses.cpp 5140-5143
  RELIGION_MISSIONARY_RANGE_IN_TURNS: { title: 'Computer players’ missionary reach (turns of moves)', hint: 'Higher: computer players buy missionaries for cities further away.\nA city it could convert must lie within a Missionary’s moves times this of its capital.', topic: 'Weigh personalities and goals' }, // CvReligionClasses.cpp 5833
  RELIGION_MAX_MISSIONARIES: { title: 'Missionaries above which a computer player buys no more', hint: 'With this many it still buys one more.', topic: 'Weigh personalities and goals' }, // CvReligionClasses.cpp 4794

  // ─── Culture, science and faith · Gain culture and tourism ───
  BASE_CULTURE_PER_GREAT_WORK: { title: 'Culture per Great Work', hint: 'Before policies and beliefs add to it, and before theming bonuses.' }, // CvBuildingClasses.cpp 3080-3084; CvCultureClasses.cpp 196
  BASE_TOURISM_PER_GREAT_WORK: { title: 'Tourism per Great Work' }, // CvCultureClasses.cpp 198, 4066, 4316
  TOURISM_MODIFIER_SHARED_RELIGION: { title: 'Tourism bonus: shared religion, trade route, open borders (percent)', hint: 'Each of the three adds this much tourism towards that civilization.\nThe rules named for a trade route and for open borders are never read: the game uses this one for all three. Policies add to each.' }, // CvCultureClasses.cpp 2837-2850, 3017-3032
  TOURISM_MODIFIER_DIPLOMAT: { title: 'Tourism bonus from a diplomat, different ideology (percent)', hint: 'Towards a civilization of another ideology where your diplomat is.' }, // CvCultureClasses.cpp 2849-2856
  TOURISM_MODIFIER_TRADE_ROUTE: { title: 'Tourism bonus with a trade route (percent)', hint: 'The game uses the shared religion bonus for this instead.' },
  TOURISM_MODIFIER_OPEN_BORDERS: { title: 'Tourism bonus with open borders (percent)', hint: 'The game uses the shared religion bonus for this instead.' },
  MINIUMUM_TOURISM_BLAST_STRENGTH: { title: 'Least influence from a Great Musician’s concert tour', hint: 'A concert tour gives its tourism-based amount, or this if that is less.', search: 'minimum tourism bomb' }, // CvCultureClasses.cpp 3081-3089
  CULTURE_LEVEL_EXOTIC: { title: 'Influence level: exotic (percent)', hint: 'You are exotic from this share of all the culture the other civilization has ever made.' }, // CvCultureClasses.cpp 2469-2493
  CULTURE_LEVEL_FAMILIAR: { title: 'Influence level: familiar (percent)', hint: 'Your influence in percent of all the culture the other civilization has ever made.' }, // CvCultureClasses.cpp 2487
  CULTURE_LEVEL_POPULAR: { title: 'Influence level: popular (percent)', hint: 'Your influence in percent of all the culture the other civilization has ever made.' }, // CvCultureClasses.cpp 2483
  CULTURE_LEVEL_INFLUENTIAL: { title: 'Influence level: influential (percent)', hint: 'Influential on every other living civilization wins a cultural victory.', search: 'culture victory' }, // CvCultureClasses.cpp 2479, 2574; CvGame.cpp 8596
  CULTURE_LEVEL_DOMINANT: { title: 'Influence level: dominant (percent)', hint: 'Your influence in percent of all the culture the other civilization has ever made.' }, // CvCultureClasses.cpp 2475
  MIN_DIG_SITES_PER_MAJOR_CIV: { title: 'Fewest antiquity sites per civilization', hint: 'Never more than the most per civilization: raise that too.\nThey are placed once a game. Their number is between this and the most per civilization, times the civilizations in the game.', search: 'archaeology dig sites artifacts' }, // CvGame.cpp 11304-11308
  MAX_DIG_SITES_PER_MAJOR_CIV: { title: 'Most antiquity sites per civilization', hint: 'Never less than the fewest.', search: 'archaeology dig sites artifacts' }, // CvGame.cpp 11307-11308
  PERCENT_SITES_HIDDEN: { title: 'Hidden antiquity sites (percent)', hint: 'Each antiquity site has this chance to be hidden.' }, // CvGame.cpp 11428, 11453
  PERCENT_HIDDEN_SITES_WRITING: { title: 'Hidden sites that hold writing (percent)', hint: 'Hidden antiquity sites with a Great Work of Writing, while there are writings left to place.' }, // CvGame.cpp 11429-11430
  TEMPORARY_CULTURE_BOOST_MOD: { title: 'Culture bonus during World’s Fair bonus turns (percent)', hint: 'Extra culture, as a percent of the rest, while the turns a World Congress project gives last.' }, // CvPlayer.cpp 9430-9447; CvVotingClasses.cpp 6172
  TEMPORARY_TOURISM_BOOST_MOD: { title: 'Tourism bonus during International Games bonus turns (percent)', hint: 'In every city, while the turns a World Congress project gives last.' }, // CvCultureClasses.cpp 4160-4163; CvVotingClasses.cpp 6176-6178

  // ─── Culture, science and faith · Use spies ───
  ESPIONAGE_GATHERING_INTEL_RATE_BASE_PERCENT: { title: 'Spy theft progress per turn (percent of the city’s science)', hint: 'Then adjusted for game speed and espionage modifiers.' }, // CvEspionageClasses.cpp 1327-1336
  ESPIONAGE_GATHERING_INTEL_RATE_BY_SPY_RANK_PERCENT: { title: 'Spy theft speed per spy rank (percent)', hint: 'Added for each rank above Recruit (cultural influence can add ranks).' }, // CvEspionageClasses.cpp 1338-1344
  ESPIONAGE_TURNS_BETWEEN_CITY_STATE_ELECTIONS: { title: 'Turns between city-state elections', hint: 'Adjusted for game speed.' }, // CvGame.cpp 10051-10057
  ESPIONAGE_INFLUENCE_GAINED_FOR_RIGGED_ELECTION: { title: 'Influence for winning a rigged election' }, // CvMinorCivAI.cpp 8568
  ESPIONAGE_INFLUENCE_LOST_FOR_RIGGED_ELECTION: { title: 'Influence others lose in a rigged election', hint: 'Every other civilization with influence there loses this, never below 0.' }, // CvMinorCivAI.cpp 8613-8617
  ESPIONAGE_SURVEILLANCE_SIGHT_RANGE: { title: 'Tiles a spy reveals around its city' }, // CvEspionageClasses.cpp 727, 1232; CvPlot.cpp 1763
  ESPIONAGE_COUP_OTHER_PLAYERS_INFLUENCE_DROP: { title: 'Influence others lose after a coup succeeds', hint: 'Every other civilization there, the old ally included. It never goes below 0.' }, // CvEspionageClasses.cpp 1839-1860
  ESPIONAGE_COUP_MULTIPLY_CONSTANT: { title: 'Coup odds: weight of the influence gap', hint: 'Higher makes coups harder.\nA coup’s chance is 100, less the gap between the ally’s influence and yours times (this + the ally’s spy value − your spy value) times “Coup odds: factor on the weight of the influence gap”, between 0 and 85.' }, // CvEspionageClasses.cpp 1716, 1765-1781
  ESPIONAGE_COUP_NOBODY_BONUS: { title: 'Coup odds: factor on the weight of the influence gap', hint: 'Lower makes coups easier.\nMeant for an ally with no spy in the city, but the game applies it to every coup.' }, // CvEspionageClasses.cpp 1694-1701, 1766-1769
  ESPIONAGE_COUP_SPY_LEVEL_DELTA_ZERO: { title: 'Coup odds: value of a Recruit', hint: 'Taken from the weight for your spy, added for the ally’s.' }, // CvEspionageClasses.cpp 1717, 1730-1762
  ESPIONAGE_COUP_SPY_LEVEL_DELTA_ONE: { title: 'Coup odds: value of an Agent', hint: 'Higher: such a spy helps your coup more, and an ally’s stops it more.' }, // CvEspionageClasses.cpp 1718
  ESPIONAGE_COUP_SPY_LEVEL_DELTA_TWO: { title: 'Coup odds: value of a Special Agent', hint: 'Higher: such a spy helps your coup more, and an ally’s stops it more.' }, // CvEspionageClasses.cpp 1719
  ESPIONAGE_COUP_SPY_LEVEL_DELTA_THREE: { title: 'Coup odds: value of your spy one rank above Special Agent', hint: 'Only with ranks from cultural influence; an ally’s spy this high counts 0.' }, // CvEspionageClasses.cpp 1720, 1739-1760
  ESPIONAGE_COUP_SPY_LEVEL_DELTA_FOUR: { title: 'Coup odds: value of your spy two ranks above Special Agent', hint: 'Higher: such a spy helps your coup more.' }, // CvEspionageClasses.cpp 1721

  // ─── Culture, science and faith · Train specialists and Great People ───
  MAX_SPECIALISTS_FROM_BUILDING: { title: 'Most specialists in one building', hint: 'A building’s slots above this stay empty; buildings in the game have at most 2.' }, // CvCityCitizens.cpp 2027-2031; CvCity.cpp 910
  GREAT_PERSON_THRESHOLD_INCREASE: { title: 'Rise in Great Person points after each one born', hint: 'Higher: each further Great Person takes longer.\nIt is multiplied by the number already born (Writers, Artists and Musicians count their own kind), then adjusted for game speed and starting era.' }, // CvCityCitizens.cpp 2389-2420
  SPECIALISTS_DIVERT_POPULATION_ENABLED: { title: 'Specialists taken from working citizens' },

  // ─── City-states · Gain or lose influence ───
  CULTURE_BOMB_MINOR_FRIENDSHIP_CHANGE: { title: 'Influence change when you take a city-state’s tiles', hint: 'Negative: the influence you lose when a Citadel, or another build that takes land, takes a city-state’s tiles.' }, // CvUnit.cpp 7995-8052
  MINOR_CIV_CONTACT_GOLD_FIRST: { title: 'Gold for the first civilization to meet a city-state', hint: 'Not for a civilization that has attacked city-states (see aggressor).\nA religious city-state also gives 8 faith.' }, // CvMinorCivAI.cpp 2125-2133
  MINOR_CIV_CONTACT_GOLD_OTHER: { title: 'Gold for each later civilization to meet a city-state', hint: 'A religious city-state also gives 4 faith.' }, // CvMinorCivAI.cpp 2136-2140
  MINOR_CIV_PRODUCTION_PERCENT: { title: 'Production costs for city-states (percent)', hint: 'Units, buildings and projects cost city-states this share of the normal price.', topic: 'Build and buy things' }, // CvPlayer.cpp 7617-7621, 7676, 7755, 7804; CvCityStrategyAI.cpp 1044
  MINOR_CIV_GOLD_PERCENT: { title: 'Tile prices for city-states (percent)', hint: 'Only the price a city-state would pay for a tile, and city-states never buy any.', noEffect: true, topic: 'Found cities and expand borders' }, // CvPlayer.cpp 23246-23251; CvEconomicAI.cpp 1799-1802
  MINOR_CIV_TECH_PERCENT: { title: 'Civilizations that must know a technology for city-states (percent)', hint: 'City-states get a technology once this share of the civilizations know it (at least one).', topic: 'Research technologies' }, // CvTeam.cpp 880-883
  MINOR_CIV_PLOT_CULTURE_COST_MULTIPLIER: { title: 'Culture a city-state needs for new tiles (percent)', topic: 'Found cities and expand borders' }, // CvCity.cpp 7439-7444
  MINOR_POLICY_RESOURCE_MULTIPLIER: { title: 'Resources from city-states with Cultural Diplomacy (percent)', hint: '200 doubles the resources your city-states give you.\nIt takes the policy that boosts city-state resources.', topic: 'Reward friends and allies' }, // CvPlayer.cpp 17799-17813
  MINOR_POLICY_RESOURCE_HAPPINESS_MULTIPLIER: { title: 'Happiness from city-state luxuries with Cultural Diplomacy (percent)', topic: 'Reward friends and allies' }, // CvPlayer.cpp 10859-10864
  MINOR_GOLD_GIFT_LARGE: { title: 'Large gold gift to a city-state', hint: 'The largest gift button on a city-state’s screen.\nComputer players weigh the same three amounts.', search: 'give gold gift 1000' }, // CityStateDiploPopup.lua 760; CvDiplomacyAI.cpp 11872
  MINOR_GOLD_GIFT_MEDIUM: { title: 'Medium gold gift to a city-state', hint: 'The middle gift button on a city-state’s screen.', search: 'give gold gift 500' }, // CityStateDiploPopup.lua 761; CvDiplomacyAI.cpp 11873
  MINOR_GOLD_GIFT_SMALL: { title: 'Small gold gift to a city-state', hint: 'The smallest gift button on a city-state’s screen.', search: 'give gold gift 250' }, // CityStateDiploPopup.lua 762; CvDiplomacyAI.cpp 11874
  MINOR_CIV_TILE_IMPROVEMENT_GIFT_COST: { title: 'Gold to improve a city-state’s tile for it', hint: 'The price of building an improvement on a city-state’s resource as a gift.' }, // CvMinorCivAI.cpp 8915-8922
  MINOR_CIV_BUYOUT_COST: { title: 'Gold to annex an allied city-state', hint: 'For a unique ability like Austria’s. The city-state’s units add to it.\nAustria’s is the only one in the game. The price is adjusted for game speed and rounded.', search: 'buyout annex austria diplomatic marriage' }, // CvMinorCivAI.cpp 7643-7670
  MINOR_CIV_BUYOUT_TURNS: { title: 'Turns allied before a city-state can be annexed' }, // CvMinorCivAI.cpp 7631
  MINOR_FRIENDSHIP_FROM_TRADE_MISSION: { title: 'Influence from a Great Merchant’s trade mission', hint: 'Before modifiers that raise it.' }, // CvUnit.cpp 7525-7540
  MINOR_FRIENDSHIP_ANCHOR_DEFAULT: { title: 'Resting influence with a city-state', hint: 'Influence moves back towards this each turn.\nPledges, being wary of you, policies and religion move it. A World Congress resolution that lifts influence to neutral (none in the game does) lifts it to this.' }, // CvMinorCivAI.cpp 5452-5480; CvVotingClasses.cpp 1304
  MINOR_FRIENDSHIP_ANCHOR_MOD_PROTECTED: { title: 'Resting influence change while you protect it', hint: 'Added while you have pledged to protect the city-state.' }, // CvMinorCivAI.cpp 5464-5468
  MINOR_FRIENDSHIP_ANCHOR_MOD_WARY_OF: { title: 'Resting influence change while it is wary of you', hint: 'Negative: a city-state you have made wary, by attacking city-states, likes you this much less in the long run.' }, // CvMinorCivAI.cpp 5470-5474, 9090-9215
  MINOR_UNIT_GIFT_TRAVEL_TURNS: { title: 'Turns a gifted unit takes to reach a city-state', hint: 'For a unit you give a city-state from afar.' }, // CvPlayer.cpp 17334-17339
  MINOR_BULLY_GOLD: { title: 'Gold taken by demanding tribute (base)', hint: 'Plus up to 350 more as the game goes on, then adjusted for game speed and rounded.', search: 'bully tribute' }, // CvMinorCivAI.cpp 7782-7805
  MINOR_FRIENDSHIP_RATE_MOD_SHARED_RELIGION: { title: 'Influence drift change with a shared religion (percent)', hint: '50: with your religion there, your influence falls 25% slower and recovers 50% faster.\nYour influence falls towards the resting point from above, and recovers towards it from below. The fall slows by only half this much.' }, // CvMinorCivAI.cpp 5263-5306
  MINOR_FRIENDSHIP_DROP_PER_TURN: { title: 'Influence lost each turn above resting (hundredths)', hint: 'Negative, in hundredths: -100 loses 1 a turn. Policies, unique abilities and a shared religion change it.', search: 'influence decay' }, // CvMinorCivAI.cpp 5283-5297
  MINOR_FRIENDSHIP_DROP_PER_TURN_HOSTILE: { title: 'Influence lost each turn, hostile city-state (hundredths)', hint: 'In place of the normal loss for a city-state with a hostile personality.', search: 'influence decay' }, // CvMinorCivAI.cpp 5277-5278
  MINOR_FRIENDSHIP_DROP_PER_TURN_AGGRESSOR: { title: 'Influence lost each turn by an aggressor (hundredths)', hint: 'In place of the normal loss for a civilization that has attacked city-states.', search: 'influence decay' }, // CvMinorCivAI.cpp 5280-5281
  MINOR_FRIENDSHIP_NEGATIVE_INCREASE_PER_TURN: { title: 'Influence recovered each turn below resting (hundredths)', hint: 'In hundredths: 100 recovers 1 a turn.' }, // CvMinorCivAI.cpp 5298-5310
  MINOR_FRIENDSHIP_DROP_DISHONOR_PLEDGE_TO_PROTECT: { title: 'Influence lost for breaking a pledge to protect (hundredths)', hint: 'Negative, in hundredths: -2000 is 20 influence.' }, // CvMinorCivAI.cpp 6371-6377
  MINOR_FRIENDSHIP_DROP_BULLY_GOLD_SUCCESS: { title: 'Influence lost for demanding gold tribute (hundredths)', hint: 'Negative, in hundredths.', search: 'bully tribute' }, // CvMinorCivAI.cpp 8304, 8363-8374
  MINOR_FRIENDSHIP_DROP_BULLY_WORKER_SUCCESS: { title: 'Influence lost for demanding a worker (hundredths)', hint: 'Negative, in hundredths.', search: 'bully tribute' }, // CvMinorCivAI.cpp 8350
  MINOR_FRIENDSHIP_DROP_BULLY_GOLD_FAILURE: { title: 'Influence lost for a refused gold demand (hundredths)' },
  MINOR_FRIENDSHIP_DROP_BULLY_WORKER_FAILURE: { title: 'Influence lost for a refused worker demand (hundredths)' },
  MINOR_FRIENDSHIP_RATE_MOD_MAXIMUM: { title: 'Most change to influence drift (percent)' },
  MINOR_FRIENDSHIP_AT_WAR: { title: 'Influence while at war, and the lowest it can go', hint: 'Negative. Declaring war sets your influence to this; influence never falls below it.' }, // CvMinorCivAI.cpp 5357, 5383-5385, 9086
  MINOR_CIV_AGGRESSOR_THRESHOLD: { title: 'City-states attacked before you count as an aggressor', hint: 'An aggressor gets no gold for meeting city-states, loses influence faster and may make them wary.' }, // CvTeam.cpp 2325-2331
  MINOR_CIV_WARMONGER_THRESHOLD: { title: 'City-states attacked before you count as a warmonger', hint: 'A city-state you attack then always becomes wary of you, and others likely.' }, // CvTeam.cpp 2336-2342; CvMinorCivAI.cpp 9091-9100
  PERMANENT_WAR_AGGRESSOR_CHANCE: { title: 'Chance an attacked city-state becomes wary of an aggressor', nameNote: 'it never causes a permanent war, which is switched off in the game', hint: '100: always, 0: never. Your influence with a wary city-state settles lower.' }, // CvMinorCivAI.cpp 9102-9113
  PERMANENT_WAR_OTHER_WARMONGER_CHANCE_DISTANT: { title: 'Chance other city-states grow wary of a warmonger: distant', nameNote: 'it never causes a permanent war, which is switched off in the game', hint: 'For city-states distant from the one attacked, each on its own, in percent.' }, // CvMinorCivAI.cpp 9180-9183
  PERMANENT_WAR_OTHER_WARMONGER_CHANCE_FAR: { title: 'Chance other city-states grow wary of a warmonger: far' }, // CvMinorCivAI.cpp 9184
  PERMANENT_WAR_OTHER_WARMONGER_CHANCE_CLOSE: { title: 'Chance other city-states grow wary of a warmonger: close' }, // CvMinorCivAI.cpp 9186
  PERMANENT_WAR_OTHER_WARMONGER_CHANCE_NEIGHBORS: { title: 'Chance other city-states grow wary of a warmonger: neighbours' }, // CvMinorCivAI.cpp 9188
  PERMANENT_WAR_OTHER_CHANCE_DISTANT: { title: 'Chance other city-states grow wary of an aggressor: distant', nameNote: 'it never causes a permanent war, which is switched off in the game', hint: 'For an aggressor not yet a warmonger, in percent.' }, // CvMinorCivAI.cpp 9191-9195
  PERMANENT_WAR_OTHER_CHANCE_FAR: { title: 'Chance other city-states grow wary of an aggressor: far' }, // CvMinorCivAI.cpp 9196
  PERMANENT_WAR_OTHER_CHANCE_CLOSE: { title: 'Chance other city-states grow wary of an aggressor: close' }, // CvMinorCivAI.cpp 9198
  PERMANENT_WAR_OTHER_CHANCE_NEIGHBORS: { title: 'Chance other city-states grow wary of an aggressor: neighbours' }, // CvMinorCivAI.cpp 9200
  PERMANENT_WAR_OTHER_AT_WAR: { title: 'Extra chance to grow wary if already at war with the attacker', hint: 'Percent, added for another city-state already at war with the attacker.' }, // CvMinorCivAI.cpp 9203-9206
  FRIENDSHIP_THRESHOLD_NEUTRAL: { title: 'Influence below which a city-state is angry with you', hint: 'Screens show you as angry below this.' }, // CityStateStatusHelper.lua 72, 194; CvMinorCivAI.cpp 2036
  FRIENDSHIP_THRESHOLD_FRIENDS: { title: 'Influence to be a city-state’s friend' }, // CvMinorCivAI.cpp 5915-5919
  FRIENDSHIP_THRESHOLD_ALLIES: { title: 'Influence to be a city-state’s ally', hint: 'The civilization with the most influence at or above this is the ally.' }, // CvMinorCivAI.cpp 5934-5938
  FRIENDSHIP_THRESHOLD_MAX: { title: 'Top of the influence bar in an ally’s tooltip' }, // CityStateStatusHelper.lua 239
  FRIENDSHIP_NEUTRAL_ON_DEATH: { title: 'Influence kept when a city-state falls: neutral', hint: 'Counts only if the city-state is freed again.\nInfluence above the angry level but below friends becomes this when the city-state is destroyed.' }, // CvMinorCivAI.cpp 2036-2039
  FRIENDSHIP_FRIENDS_ON_DEATH: { title: 'Influence kept when a city-state falls: friends', hint: 'For a friend that was not an ally.' }, // CvMinorCivAI.cpp 2032-2035
  FRIENDSHIP_ALLIES_ON_DEATH: { title: 'Influence kept when a city-state falls: allies' }, // CvMinorCivAI.cpp 2028-2031
  FRIENDSHIP_THRESHOLD_CAN_BULLY: { title: 'Least influence for a tribute demand to work', hint: 'Below this your demand for tribute always fails.', search: 'bully tribute' }, // CvMinorCivAI.cpp 8006-8010
  FRIENDSHIP_THRESHOLD_CAN_PLEDGE_TO_PROTECT: { title: 'Least influence to pledge to protect' }, // CvMinorCivAI.cpp 6400
  MINOR_FRIENDSHIP_CLOSE_AMOUNT: { title: 'Margin counted as about to lose a status (influence)', hint: 'This close to losing friend or ally status, you are warned and computer players send gold.\nThe warning comes from your advisors; computer players also send spies.' }, // CvMinorCivAI.cpp 5780-5797; CvAdvisorCounsel.cpp 1409; CvDiplomacyAI.cpp 12238
  MINOR_CIV_SCIENCE_BONUS_MULTIPLIER: { title: 'Science shared by a friendly city-state (percent)', noEffect: true, hint: 'The game never turns this bonus on for anyone, so screens always show 0.' }, // CvMinorCivAI.cpp 6667-6681; CvPlayer.cpp 16748 (no caller)
  MINOR_TURNS_GREAT_PEOPLE_SPAWN_BASE: { title: 'Turns between Great People from allies (Patronage)', hint: 'With the Patronage branch finished. Changed by game speed. Only allied city-states give them.', topic: 'Reward friends and allies' }, // CvPlayer.cpp 12986-13034; CvMinorCivAI.cpp 5670-5686
  MINOR_TURNS_GREAT_PEOPLE_SPAWN_RAND: { title: 'Random extra turns between Great People from allies', hint: 'A random number below this is added.', topic: 'Reward friends and allies' }, // CvPlayer.cpp 13015-13016
  MINOR_TURNS_GREAT_PEOPLE_SPAWN_BIAS_MULTIPLY: { title: 'First Great Person from allies sooner (percent of the wait)', hint: 'The first wait is this share of the normal one.', topic: 'Reward friends and allies' }, // CvPlayer.cpp 13018-13025
  MINOR_ADDITIONAL_ALLIES_GP_CHANGE: { title: 'Wait change per extra ally (turns)', hint: 'Negative: with more allies, Great People from allies come sooner.\nEach ally beyond the first shortens the wait, and so does each new ally while it runs.', topic: 'Reward friends and allies' }, // CvPlayer.cpp 13006-13012, 13039-13045
  MAX_MINOR_ADDITIONAL_ALLIES_GP_CHANGE: { title: 'Most the extra allies can shorten the wait (turns)', hint: 'Negative: the extra allies never take off more than this.' }, // CvPlayer.cpp 13010
  MINOR_CIV_GOLD_GIFT_GAME_MULTIPLIER: { title: 'How much later gold gifts lose influence (multiplier)', hint: 'Higher: gifts late in the game bring less influence.\nInfluence from a gold gift is multiplied by 1 − game progress × this ÷ the divisor below: with 2 and 3, a gift at the end of the game gives a third of what it gives at the start.' }, // CvMinorCivAI.cpp 8778-8787
  MINOR_CIV_GOLD_GIFT_GAME_DIVISOR: { title: 'How much later gold gifts lose influence (divided by this)', hint: 'Higher: gifts late in the game keep more of their influence.' }, // CvMinorCivAI.cpp 8784
  MINOR_CIV_GOLD_GIFT_VISIBLE_DIVISOR: { title: 'Round city-state gold and influence down to a multiple of', hint: 'For gifts, tribute and the price of annexing.\nIt is the influence gifts bring, and the gold tribute and annexing are worth.' }, // CvMinorCivAI.cpp 7667, 7802, 8815
  MINOR_CIV_GOLD_GIFT_MINIMUM_FRIENDSHIP_REWARD: { title: 'Least influence from any gold gift', hint: 'Use a multiple of 5: gifts are rounded down to one, so 1 to 4 gives none.\nThe number gifts are rounded to is a rule of its own (5 in the game).' }, // CvMinorCivAI.cpp 8812; 8815-8817
  MINOR_CIV_BEST_RELATIONS_HAPPINESS_BONUS: { title: 'Happiness for a city-state’s best friend' },
  MINOR_CIV_RESOURCE_SEARCH_RADIUS: { title: 'Reach of a city-state’s resource list (tiles)', hint: 'Its screens list resources, and offer tile improvements as gifts, within this many tiles.' }, // CityStateDiploPopup.lua 286; InGame.lua 721
  FRIENDSHIP_PER_UNIT_INTRUDING: { title: 'Influence change per unit in a city-state’s land', hint: 'Negative: what each unit of yours there costs you every turn, without open borders.\nNone while you are at war with it or barbarians threaten it, and none for units that cause no anger.' }, // CvMinorCivAI.cpp 6142-6215
  FRIENDSHIP_PER_BARB_KILLED: { title: 'Influence for killing a barbarian threatening it' }, // CvMinorCivAI.cpp 2680-2687
  FRIENDSHIP_PER_UNIT_GIFTED: { title: 'Influence per military unit gifted', hint: 'Twice this while the city-state asks for help in a war.' }, // CvMinorCivAI.cpp 8700-8709
  MINOR_LIBERATION_FRIENDSHIP: { title: 'Influence for freeing a city-state', hint: 'The liberator gets this above whoever had the most, and at least the allies level.' }, // CvMinorCivAI.cpp 6343-6345
  RETURN_CIVILIAN_FRIENDSHIP: { title: 'Influence for returning a captured civilian' }, // CvPlayer.cpp 17224-17228
  MINOR_CIV_THREATENED_BY_BARBS_NOTIF_THRESHOLD: { title: 'Barbarians near a city-state before it asks for help', hint: 'From this many, nearby civilizations are told, and killing them earns influence.' }, // CvMinorCivAI.cpp 2575, 2623
  MINOR_CIV_MERCANTILE_RESOURCES_QUANTITY: { title: 'Amount of a mercantile city-state’s special luxury', topic: 'Reward friends and allies' }, // CvMinorCivAI.cpp 2424-2427
  MINOR_CIV_MERCANTILE_RESOURCES_KEEP_ON_CAPTURE_DISABLED: { title: 'Mercantile city-state’s special luxury lost on capture', hint: '1: the luxury is gone when the city-state is captured. Any other number keeps it.\nIt is gone when the city-state is destroyed too.', topic: 'Reward friends and allies' }, // CvMinorCivAI.cpp 2446-2460

  // ─── City-states · Reward friends and allies (CvMinorCivAI.cpp 6685-7290) ───
  FRIENDS_CULTURE_BONUS_AMOUNT_ANCIENT: { title: 'Culture for a cultured city-state’s friends, early eras', hint: 'Each turn, while the friend is in the Ancient or Classical era.', search: 'city-state culture friendship bonus' }, // CvMinorCivAI.cpp 6710-6713, 6763-6773
  FRIENDS_CULTURE_BONUS_AMOUNT_MEDIEVAL: { title: 'Culture for a cultured city-state’s friends, Medieval–Renaissance' }, // CvMinorCivAI.cpp 6704-6707
  FRIENDS_CULTURE_BONUS_AMOUNT_INDUSTRIAL: { title: 'Culture for a cultured city-state’s friends, Industrial on' }, // CvMinorCivAI.cpp 6698-6701
  ALLIES_CULTURE_BONUS_AMOUNT_ANCIENT: { title: 'Culture for a cultured city-state’s allies, early eras', hint: ALSO_FRIEND }, // CvMinorCivAI.cpp 6744-6747
  ALLIES_CULTURE_BONUS_AMOUNT_MEDIEVAL: { title: 'Culture for a cultured city-state’s allies, Medieval–Renaissance' }, // CvMinorCivAI.cpp 6738-6741
  ALLIES_CULTURE_BONUS_AMOUNT_INDUSTRIAL: { title: 'Culture for a cultured city-state’s allies, Industrial on' }, // CvMinorCivAI.cpp 6732-6735
  FRIENDS_CAPITAL_FOOD_BONUS_AMOUNT_PRE_RENAISSANCE: { title: 'Capital food for maritime friends (hundredths)', hint: '200 is 2 food. Until the Renaissance.\nIt is for friends of a maritime city-state, until they reach the Renaissance.' }, // CvMinorCivAI.cpp 7176-7178; 5962-5983
  FRIENDS_CAPITAL_FOOD_BONUS_AMOUNT_POST_RENAISSANCE: { title: 'Capital food for maritime friends, Renaissance on (hundredths)' }, // CvMinorCivAI.cpp 7180-7182
  FRIENDS_OTHER_CITIES_FOOD_BONUS_AMOUNT_PRE_RENAISSANCE: { title: 'Food in every city for maritime friends (hundredths)', hint: 'In hundredths, in every city (the capital too), until the friend reaches the Renaissance.' }, // CvMinorCivAI.cpp 7206-7208; CvPlot.cpp 7451
  FRIENDS_OTHER_CITIES_FOOD_BONUS_AMOUNT_POST_RENAISSANCE: { title: 'Food in every city for maritime friends, Renaissance on (hundredths)' }, // CvMinorCivAI.cpp 7210-7212
  ALLIES_CAPITAL_FOOD_BONUS_AMOUNT: { title: 'Capital food for maritime allies (hundredths)', hint: ALSO_FRIEND }, // CvMinorCivAI.cpp 7225-7238
  ALLIES_OTHER_CITIES_FOOD_BONUS_AMOUNT: { title: 'Food in every city for maritime allies (hundredths)', hint: `In hundredths (100 is 1 food), in every city, the capital too.\n${ALSO_FRIEND}` }, // CvMinorCivAI.cpp 7241-7254; CvPlot.cpp 7451-7462
  FRIENDS_RAND_TURNS_UNIT_SPAWN: { title: 'Random extra turns between units from a militaristic friend', hint: 'A random number below this is added each time.' }, // CvMinorCivAI.cpp 7307-7308
  ALLIES_EXTRA_TURNS_UNIT_SPAWN: { title: 'Turn change between units for a militaristic ally', hint: 'Negative: allies get units this many turns sooner.\nTake off fewer turns than there are between units from a friend, or allies get no units at all.' }, // CvMinorCivAI.cpp 7543-7546
  UNIT_SPAWN_BIAS_MULTIPLIER: { title: 'First unit from a new militaristic friend (percent of the wait)', hint: 'The first wait after becoming friends is this share of the normal one.' }, // CvMinorCivAI.cpp 7310-7315; 5956
  UNIT_SPAWN_NUM_CHOICES: { title: 'Units a militaristic city-state picks a gift from', hint: 'The gift is one of this many strongest land units you can build. Higher: weaker gifts too.\nIt picks at random, stronger ones more often. An ally who has the technology gets the city-state’s own unique unit instead.' }, // CvGame.cpp 7859-7861; CvMinorCivAI.cpp 7441-7469
  FRIENDS_HAPPINESS_FLAT_BONUS_AMOUNT_ANCIENT: { title: 'Happiness for a mercantile city-state’s friends, early eras', hint: 'While the friend is in the Ancient or Classical era.' }, // CvMinorCivAI.cpp 6866-6868, 6895-6915
  FRIENDS_HAPPINESS_FLAT_BONUS_AMOUNT_MEDIEVAL: { title: 'Happiness for a mercantile city-state’s friends, Medieval–Renaissance' }, // CvMinorCivAI.cpp 6862-6864
  FRIENDS_HAPPINESS_FLAT_BONUS_AMOUNT_INDUSTRIAL: { title: 'Happiness for a mercantile city-state’s friends, Industrial on' }, // CvMinorCivAI.cpp 6859-6860
  ALLIES_HAPPINESS_FLAT_BONUS_AMOUNT_ANCIENT: { title: 'Happiness for a mercantile city-state’s allies, early eras', hint: ALSO_FRIEND }, // CvMinorCivAI.cpp 6889-6891
  ALLIES_HAPPINESS_FLAT_BONUS_AMOUNT_MEDIEVAL: { title: 'Happiness for a mercantile city-state’s allies, Medieval–Renaissance' }, // CvMinorCivAI.cpp 6885-6887
  ALLIES_HAPPINESS_FLAT_BONUS_AMOUNT_INDUSTRIAL: { title: 'Happiness for a mercantile city-state’s allies, Industrial on' }, // CvMinorCivAI.cpp 6881-6883
  FRIENDS_HAPPINESS_PER_LUXURY_BONUS_AMOUNT_ANCIENT: { title: 'Happiness per luxury, mercantile friends, early eras', hint: 'Times the luxuries you have; the game uses 0 in every era.' }, // CvMinorCivAI.cpp 6919-6955, 6998-7018
  FRIENDS_HAPPINESS_PER_LUXURY_BONUS_AMOUNT_MEDIEVAL: { title: 'Happiness per luxury, mercantile friends, Medieval–Renaissance' }, // CvMinorCivAI.cpp 6950
  FRIENDS_HAPPINESS_PER_LUXURY_BONUS_AMOUNT_INDUSTRIAL: { title: 'Happiness per luxury, mercantile friends, Industrial on' }, // CvMinorCivAI.cpp 6946
  ALLIES_HAPPINESS_PER_LUXURY_BONUS_AMOUNT_ANCIENT: { title: 'Happiness per luxury, mercantile allies, early eras', hint: ALSO_FRIEND }, // CvMinorCivAI.cpp 6994
  ALLIES_HAPPINESS_PER_LUXURY_BONUS_AMOUNT_MEDIEVAL: { title: 'Happiness per luxury, mercantile allies, Medieval–Renaissance' }, // CvMinorCivAI.cpp 6990
  ALLIES_HAPPINESS_PER_LUXURY_BONUS_AMOUNT_INDUSTRIAL: { title: 'Happiness per luxury, mercantile allies, Industrial on' }, // CvMinorCivAI.cpp 6986
  FRIENDS_FAITH_FLAT_BONUS_AMOUNT_ANCIENT: { title: 'Faith for a religious city-state’s friends, Ancient era', hint: 'Each turn, by the friend’s era.' }, // CvMinorCivAI.cpp 7069-7072, 7123-7150
  FRIENDS_FAITH_FLAT_BONUS_AMOUNT_CLASSICAL: { title: 'Faith for a religious city-state’s friends, Classical era' }, // CvMinorCivAI.cpp 7063-7066
  FRIENDS_FAITH_FLAT_BONUS_AMOUNT_MEDIEVAL: { title: 'Faith for a religious city-state’s friends, Medieval era' }, // CvMinorCivAI.cpp 7057-7060
  FRIENDS_FAITH_FLAT_BONUS_AMOUNT_RENAISSANCE: { title: 'Faith for a religious city-state’s friends, Renaissance era' }, // CvMinorCivAI.cpp 7051-7054
  FRIENDS_FAITH_FLAT_BONUS_AMOUNT_INDUSTRIAL: { title: 'Faith for a religious city-state’s friends, Industrial on' }, // CvMinorCivAI.cpp 7045-7048
  ALLIES_FAITH_FLAT_BONUS_AMOUNT_ANCIENT: { title: 'Faith for a religious city-state’s allies, Ancient era', hint: ALSO_FRIEND }, // CvMinorCivAI.cpp 7115-7118
  ALLIES_FAITH_FLAT_BONUS_AMOUNT_CLASSICAL: { title: 'Faith for a religious city-state’s allies, Classical era' }, // CvMinorCivAI.cpp 7109-7112
  ALLIES_FAITH_FLAT_BONUS_AMOUNT_MEDIEVAL: { title: 'Faith for a religious city-state’s allies, Medieval era' }, // CvMinorCivAI.cpp 7103-7106
  ALLIES_FAITH_FLAT_BONUS_AMOUNT_RENAISSANCE: { title: 'Faith for a religious city-state’s allies, Renaissance era' }, // CvMinorCivAI.cpp 7097-7100
  ALLIES_FAITH_FLAT_BONUS_AMOUNT_INDUSTRIAL: { title: 'Faith for a religious city-state’s allies, Industrial on' }, // CvMinorCivAI.cpp 7091-7094

  // ─── City-states · Offer quests (CvMinorCivAI.cpp) ───
  MINOR_CIV_ROUTE_QUEST_WEIGHT: { title: 'How much computer players’ Workers want a road a city-state asks for', hint: 'Higher: computer players sooner build the road a city-state’s quest asks for.\nIt is shared over the tiles the road still needs.' }, // CvBuilderTaskingAI.cpp 267-273, 383-386; CvCityConnections.cpp 515-557
  MAX_DISTANCE_MINORS_BARB_QUEST: { title: 'Furthest capital told of a city-state’s barbarian threat (tiles)', hint: 'A civilization on another landmass is told only if its capital is this close.' }, // CvMinorCivAI.cpp 2638-2672
  MINOR_QUEST_FRIENDSHIP_KILL_CAMP: { title: 'Influence for clearing a barbarian camp it names' }, // CvMinorCivAI.cpp 176-178, 1210
  MINOR_QUEST_FRIENDSHIP_CONNECT_RESOURCE: { title: 'Influence for connecting a resource it asks for' }, // CvMinorCivAI.cpp 179-181
  MINOR_QUEST_FRIENDSHIP_CONSTRUCT_WONDER: { title: 'Influence for building a wonder it asks for' }, // CvMinorCivAI.cpp 182-184
  MINOR_QUEST_FRIENDSHIP_GREAT_PERSON: { title: 'Influence for getting a Great Person it asks for' }, // CvMinorCivAI.cpp 185-187
  MINOR_QUEST_FRIENDSHIP_KILL_CITY_STATE: { title: 'Influence for conquering a city-state it names', hint: 'The game has this quest off: set “Turn off the conquer-a-city-state quest” to 0 as well.' }, // CvMinorCivAI.cpp 188-190
  MINOR_QUEST_FRIENDSHIP_FIND_PLAYER: { title: 'Influence for meeting a civilization it names' }, // CvMinorCivAI.cpp 191-193
  MINOR_QUEST_FRIENDSHIP_FIND_NATURAL_WONDER: { title: 'Influence for finding a natural wonder' }, // CvMinorCivAI.cpp 194-196
  MINOR_QUEST_FRIENDSHIP_GIVE_GOLD: { title: 'Influence for the gold-gift quest', hint: 'On top of the gift’s own influence.' }, // CvMinorCivAI.cpp 197-199
  MINOR_QUEST_FRIENDSHIP_PLEDGE_TO_PROTECT: { title: 'Influence for the pledge-to-protect quest' }, // CvMinorCivAI.cpp 200-202
  MINOR_QUEST_FRIENDSHIP_CONTEST_CULTURE: { title: 'Influence for winning a culture contest' }, // CvMinorCivAI.cpp 203-205
  MINOR_QUEST_FRIENDSHIP_CONTEST_FAITH: { title: 'Influence for winning a faith contest' }, // CvMinorCivAI.cpp 206-208
  MINOR_QUEST_FRIENDSHIP_CONTEST_TECHS: { title: 'Influence for winning a technology contest' }, // CvMinorCivAI.cpp 209-211
  MINOR_QUEST_FRIENDSHIP_INVEST: { title: 'Influence for the investment quest', hint: 'Given when it ends.\nThe quest’s real reward is that gold gifts give half as much influence again while it runs.' }, // CvMinorCivAI.cpp 212-215, 8800-8806
  MINOR_QUEST_FRIENDSHIP_BULLY_CITY_STATE: { title: 'Influence for demanding tribute from a city-state it names' }, // CvMinorCivAI.cpp 216-218
  MINOR_QUEST_FRIENDSHIP_DENOUNCE_MAJOR: { title: 'Influence for denouncing a civilization it names' }, // CvMinorCivAI.cpp 219-221
  MINOR_QUEST_FRIENDSHIP_SPREAD_RELIGION: { title: 'Influence for spreading your religion to it' }, // CvMinorCivAI.cpp 222-224
  MINOR_QUEST_FRIENDSHIP_TRADE_ROUTE: { title: 'Influence for a trade route to it' }, // CvMinorCivAI.cpp 225-227
  MINOR_QUEST_STANDARD_CONTEST_LENGTH: { title: 'Turns a contest or timed quest lasts', hint: 'For example the culture and faith contests, and the gold-gift and tribute quests.\nAlso the technology contest, and the investment, protection and denouncing quests. Adjusted for game speed.' }, // CvMinorCivAI.cpp 80-131
  MINOR_CIV_GLOBAL_QUEST_FIRST_POSSIBLE_TURN: { title: 'First turn city-states may offer quests to everyone', hint: 'Then a random wait (below) before the first.\nTurns since the start, not adjusted for game speed.' }, // CvMinorCivAI.cpp 2897-2901, 4317-4323
  MINOR_CIV_GLOBAL_QUEST_FIRST_POSSIBLE_TURN_RAND: { title: 'Random wait for the first quest to everyone (turns)', hint: 'A random number below this, adjusted for game speed.' }, // CvMinorCivAI.cpp 4319-4323
  MINOR_CIV_GLOBAL_QUEST_MIN_TURNS_BETWEEN: { title: 'Fewest turns between a city-state’s quests to everyone', hint: 'Plus a random wait; adjusted for game speed.' }, // CvMinorCivAI.cpp 4324-4339
  MINOR_CIV_GLOBAL_QUEST_RAND_TURNS_BETWEEN_HOSTILE_MULTIPLIER: { title: 'Random wait for quests to everyone, hostile city-states (percent)', hint: 'A hostile city-state’s random wait is this share of the normal one.' }, // CvMinorCivAI.cpp 4328-4333
  MINOR_CIV_PERSONAL_QUEST_FIRST_POSSIBLE_TURN: { title: 'First turn city-states may offer you a quest of your own', hint: 'Then a random wait (below).\nTurns since the start, not adjusted for game speed.' }, // CvMinorCivAI.cpp 2891-2895, 4380-4384
  MINOR_CIV_PERSONAL_QUEST_FIRST_POSSIBLE_TURN_RAND: { title: 'Random wait for your first own quest (turns)', hint: 'A random number below this, adjusted for game speed.' }, // CvMinorCivAI.cpp 4382-4383
  MINOR_CIV_PERSONAL_QUEST_MIN_TURNS_BETWEEN: { title: 'Fewest turns between a city-state’s quests for you', hint: 'Plus a random wait; adjusted for game speed.' }, // CvMinorCivAI.cpp 4385-4400
  MINOR_CIV_PERSONAL_QUEST_RAND_TURNS_BETWEEN: { title: 'Random extra turns between a city-state’s quests for you', hint: 'A random number below this; more for hostile city-states.' }, // CvMinorCivAI.cpp 4389-4394
  MINOR_CIV_PERSONAL_QUEST_RAND_TURNS_BETWEEN_HOSTILE_MULTIPLIER: { title: 'Random wait for your quests, hostile city-states (percent)', hint: 'A hostile city-state’s random wait is this share of the normal one.' }, // CvMinorCivAI.cpp 4390-4393
  MINOR_CIV_QUEST_KILL_CAMP_RANGE: { title: 'How far a city-state searches for a camp to clear (tiles)', hint: 'Camps on its own landmass within this many tiles; nearer ones are likelier.' }, // CvMinorCivAI.cpp 4636-4670
  MINOR_CIV_QUEST_WONDER_COMPLETION_THRESHOLD: { title: 'A wonder this far along anywhere is not asked for (percent)', hint: 'A city-state does not ask for a wonder any city has built this share of.' }, // CvMinorCivAI.cpp 4781, 4815-4818
  MINOR_CIV_MAX_GLOBAL_QUESTS_FOR_PLAYER: { title: 'Most quests to everyone at once' },
  MINOR_CIV_MAX_PERSONAL_QUESTS_FOR_PLAYER: { title: 'Most quests of your own at once' },
  // QUEST_DISABLED_*: each "== 1" turns its quest off (CvMinorCivAI.cpp 3327-3446); the family hint says 1 and 0.
  QUEST_DISABLED_ROUTE: { title: 'Turn off the road quest' }, // CvMinorCivAI.cpp 3329
  QUEST_DISABLED_KILL_CAMP: { title: 'Turn off the barbarian camp quest' }, // CvMinorCivAI.cpp 3335
  QUEST_DISABLED_CONNECT_RESOURCE: { title: 'Turn off the resource quest' }, // CvMinorCivAI.cpp 3341
  QUEST_DISABLED_CONSTRUCT_WONDER: { title: 'Turn off the wonder quest' }, // CvMinorCivAI.cpp 3347
  QUEST_DISABLED_GREAT_PERSON: { title: 'Turn off the Great Person quest' }, // CvMinorCivAI.cpp 3353
  QUEST_DISABLED_KILL_CITY_STATE: { title: 'Turn off the conquer-a-city-state quest', hint: 'The game has this quest turned off.' }, // CvMinorCivAI.cpp 3359
  QUEST_DISABLED_FIND_PLAYER: { title: 'Turn off the meet-a-civilization quest' }, // CvMinorCivAI.cpp 3365
  QUEST_DISABLED_NATURAL_WONDER: { title: 'Turn off the natural wonder quest' }, // CvMinorCivAI.cpp 3371
  QUEST_DISABLED_GIVE_GOLD: { title: 'Turn off the gold-gift quest' }, // CvMinorCivAI.cpp 3377
  QUEST_DISABLED_PLEDGE_TO_PROTECT: { title: 'Turn off the pledge-to-protect quest' }, // CvMinorCivAI.cpp 3383
  QUEST_DISABLED_CONTEST_CULTURE: { title: 'Turn off the culture contest' }, // CvMinorCivAI.cpp 3392
  QUEST_DISABLED_CONTEST_FAITH: { title: 'Turn off the faith contest' }, // CvMinorCivAI.cpp 3401
  QUEST_DISABLED_CONTEST_TECHS: { title: 'Turn off the technology contest' }, // CvMinorCivAI.cpp 3410
  QUEST_DISABLED_INVEST: { title: 'Turn off the investment quest' }, // CvMinorCivAI.cpp 3416
  QUEST_DISABLED_BULLY_CITY_STATE: { title: 'Turn off the tribute quest' }, // CvMinorCivAI.cpp 3422
  QUEST_DISABLED_DENOUNCE_MAJOR: { title: 'Turn off the denounce quest' }, // CvMinorCivAI.cpp 3428
  QUEST_DISABLED_SPREAD_RELIGION: { title: 'Turn off the religion quest' }, // CvMinorCivAI.cpp 3437
  QUEST_DISABLED_TRADE_ROUTE: { title: 'Turn off the trade route quest' }, // CvMinorCivAI.cpp 3443
  MINOR_CIV_QUEST_WEIGHT_DEFAULT: { title: 'Base likelihood of each quest', hint: 'Every quest starts from this, before the percents below.\nThe percents are for the city-state’s kind and personality.' }, // CvMinorCivAI.cpp 3883-3886
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_FRIENDLY_ROUTE: { title: 'Road quest likelihood, friendly city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3898-3902
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_HOSTILE_ROUTE: { title: 'Road quest likelihood, hostile city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3903-3907
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MARITIME_ROUTE: { title: 'Road quest likelihood, maritime city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3908-3912
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MERCANTILE_ROUTE: { title: 'Road quest likelihood, mercantile city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3913-3917
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MILITARISTIC_KILL_CAMP: { title: 'Barbarian camp quest likelihood, militaristic (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 4155-4158
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MARITIME_CONNECT_RESOURCE: { title: 'Resource quest likelihood, maritime city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3922-3926
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MERCANTILE_CONNECT_RESOURCE: { title: 'Resource quest likelihood, mercantile city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3927-3931
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_CULTURED_CONSTRUCT_WONDER: { title: 'Wonder quest likelihood, cultured city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3936-3940
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_CULTURED_GREAT_PERSON: { title: 'Great Person quest likelihood, cultured city-states (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3945-3949
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MILITARISTIC_KILL_CITY_STATE: { title: 'Conquer quest likelihood, militaristic (percent)', hint: `${QUEST_WEIGHT} The game has this quest turned off.\nIt matters only if you also set “Turn off the conquer-a-city-state quest” to 0.` }, // CvMinorCivAI.cpp 3954-3958
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_HOSTILE_KILL_CITY_STATE: { title: 'Conquer quest likelihood, hostile city-states (percent)', hint: `${QUEST_WEIGHT} The game has this quest turned off.\nIt matters only if you also set “Turn off the conquer-a-city-state quest” to 0.` }, // CvMinorCivAI.cpp 3959-3963
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_NEUTRAL_KILL_CITY_STATE: { title: 'Conquer quest likelihood, neutral city-states (percent)', hint: `${QUEST_WEIGHT} The game has this quest turned off.\nIt matters only if you also set “Turn off the conquer-a-city-state quest” to 0.` }, // CvMinorCivAI.cpp 3964-3968
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MARITIME_FIND_PLAYER: { title: 'Meet-a-civilization quest likelihood, maritime (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3973-3977
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MERCANTILE_FIND_PLAYER: { title: 'Meet-a-civilization quest likelihood, mercantile (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3978-3982
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MILITARISTIC_FIND_NATURAL_WONDER: { title: 'Natural wonder quest likelihood, militaristic (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3987-3991
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_HOSTILE_FIND_NATURAL_WONDER: { title: 'Natural wonder quest likelihood, hostile (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 3992-3996
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MILITARISTIC_GIVE_GOLD: { title: 'Gold-gift quest likelihood, militaristic (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 4002-4006
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MERCANTILE_GIVE_GOLD: { title: 'Gold-gift quest likelihood, mercantile (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 4007-4011
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_OTHER_GIVE_GOLD: { title: 'Gold-gift quest likelihood, other kinds (percent)', hint: `For maritime, cultured and religious city-states. ${QUEST_WEIGHT}` }, // CvMinorCivAI.cpp 4012-4016
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MILITARISTIC_PLEDGE_TO_PROTECT: { title: 'Pledge quest likelihood, militaristic (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 4021-4025
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_CULTURED_PLEDGE_TO_PROTECT: { title: 'Pledge quest likelihood, cultured (percent)', hint: QUEST_WEIGHT }, // CvMinorCivAI.cpp 4026-4030
  MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_OTHER_PLEDGE_TO_PROTECT: { title: 'Pledge quest likelihood, other kinds (percent)', hint: `For maritime, mercantile and religious city-states. ${QUEST_WEIGHT}` }, // CvMinorCivAI.cpp 4031-4035

  // ─── City-states · Choose how to treat city-states: gold gifts (CvDiplomacyAI.cpp) ───
  MC_ALWAYS_GIFT_DIPLO_THRESHOLD: { title: 'Diplomacy goal from which a leader always seeks to gift', hint: 'From 0 to 10. Lower: more leaders look for a city-state to give gold every turn.\nIt is compared with the leader’s diplomacy goal. A computer player also seeks one every turn when it aims for a diplomatic or cultural victory, saves for a gift, has a gold-gift quest, or makes over 100 gold a turn; others roll a chance.' }, // CvDiplomacyAI.cpp 11792-11801
  MC_SOMETIMES_GIFT_RAND_MULTIPLIER: { title: 'Chance to seek a gift, per diplomacy point (percent)', hint: 'Each turn, for a leader below the threshold: its diplomacy goal times this, out of 100.' }, // CvDiplomacyAI.cpp 11802-11812
  MC_SMALL_GIFT_WEIGHT_PASS_OTHER_PLAYER: { title: 'City-state gift score · a small gift makes it the ally', nameNote: 'the gift never passes anyone', hint: `Higher: computer players sooner give it gold when the smallest gift makes them its ally.\nIt counts for each rival with some influence there but less than the leader’s own. ${GIVES}` }, // CvDiplomacyAI.cpp 12201-12206; 12208-12220
  MC_GIFT_WEIGHT_PASS_OTHER_PLAYER: { title: 'City-state gift score · a medium gift makes it the ally', nameNote: 'the gift never passes anyone', hint: `Higher: computer players sooner give it gold when a medium gift makes them its ally.\nIt counts for each rival with some influence there but less than the leader’s own, when the smallest gift is not enough. ${GIVES}` }, // CvDiplomacyAI.cpp 12208-12212; 12208-12226
  MC_GIFT_WEIGHT_MARITIME_GROWTH: { title: 'City-state gift score · maritime, per growth goal', hint: `Higher: leaders who like growth sooner give gold to maritime city-states.\nIt is multiplied by the leader’s growth goal and a third of its cities (at least 1). It counts for nothing while its empire is unhappy. ${GIVES_AND_SPIES}` }, // CvDiplomacyAI.cpp 12160-12162
  MC_GIFT_WEIGHT_DIPLO_VICTORY: { title: 'City-state gift score · aiming for a diplomatic victory', hint: `Higher: computer players aiming for that victory sooner give it gold.\nIt is also added for any leader once the United Nations meets, and for a leader whose unique ability favours city-states. ${GIVES}` }, // CvDiplomacyAI.cpp 12118-12125, 12153-12156
  MC_GIFT_WEIGHT_CULTURE_VICTORY: { title: 'City-state gift score · cultured one, aiming for culture', hint: GIFT }, // CvDiplomacyAI.cpp 12127-12131
  MC_GIFT_WEIGHT_CONQUEST_VICTORY: { title: 'City-state gift score · militaristic one, aiming for conquest', hint: GIFT }, // CvDiplomacyAI.cpp 12133-12137
  MC_GIFT_WEIGHT_MILITARISTIC: { title: 'City-state gift score · militaristic one otherwise', hint: `Negative. ${GIFT_AND_SPY}` }, // CvDiplomacyAI.cpp 12164-12166
  MC_GIFT_WEIGHT_RESOURCE_WE_NEED: { title: 'City-state gift score · per resource the leader lacks', hint: GIFT_AND_SPY }, // CvDiplomacyAI.cpp 12168-12171
  MC_GIFT_WEIGHT_PROTECTIVE: { title: 'City-state gift score · when protecting it', hint: GIFT_AND_SPY }, // CvDiplomacyAI.cpp 12173-12175
  MC_GIFT_WEIGHT_HOSTILE: { title: 'City-state gift score · a hostile city-state', hint: `Negative. ${GIFT_AND_SPY}` }, // CvDiplomacyAI.cpp 12177-12179
  MC_GIFT_WEIGHT_NEIGHBORS: { title: 'City-state gift score · a neighbour', hint: GIFT_AND_SPY }, // CvDiplomacyAI.cpp 12181-12182
  MC_GIFT_WEIGHT_CLOSE: { title: 'City-state gift score · close by', hint: GIFT_AND_SPY }, // CvDiplomacyAI.cpp 12183-12184
  MC_GIFT_WEIGHT_FAR: { title: 'City-state gift score · far away', hint: GIFT_AND_SPY }, // CvDiplomacyAI.cpp 12185-12186
  MC_GIFT_WEIGHT_ALMOST_NOT_ALLIES: { title: 'City-state gift score · about to stop being its ally', hint: `An ally not close to losing it scores nothing. ${GIFT}` }, // CvDiplomacyAI.cpp 12234-12245
  MC_GIFT_WEIGHT_ALMOST_NOT_FRIENDS: { title: 'City-state gift score · about to stop being its friend', hint: GIFT }, // CvDiplomacyAI.cpp 12247-12258
  MC_GIFT_WEIGHT_NEUTRAL_VICTORY_ROLL: { title: 'City-state gift score · neutral victory roll' },

  // ─── City-states · Choose how to treat city-states: stances (CvDiplomacyAI.cpp GetBestApproachTowardsMinorCiv) ───
  MINOR_APPROACH_IGNORE_DEFAULT: { title: 'City-state stance · leave alone, base weight', hint: STANCE }, // CvDiplomacyAI.cpp 3714
  MINOR_APPROACH_BIAS_FOR_CURRENT: { title: 'City-state stance · keep the current stance', hint: `Higher: it changes its stance less often. Below 0: more often.\n${HIGHEST_WINS}` }, // CvDiplomacyAI.cpp 3729
  MINOR_APPROACH_IGNORE_CURRENTLY_WAR: { title: 'City-state stance · leave alone, while set on conquering it', hint: STANCE }, // CvDiplomacyAI.cpp 3732-3735
  MINOR_APPROACH_WAR_CURRENTLY_PROTECTIVE: { title: 'City-state stance · conquer, while protecting it', hint: STANCE }, // CvDiplomacyAI.cpp 3745-3748
  MINOR_APPROACH_PROTECTIVE_CURRENTLY_PROTECTIVE: { title: 'City-state stance · protect, while protecting it', hint: STANCE }, // CvDiplomacyAI.cpp 3748
  MINOR_APPROACH_PROTECTIVE_CURRENTLY_WAR: { title: 'City-state stance · protect, while at war with it', hint: STANCE }, // CvDiplomacyAI.cpp 3753-3756
  MINOR_APPROACH_FRIENDLY_CURRENTLY_WAR: { title: 'City-state stance · befriend, while at war with it', hint: STANCE }, // CvDiplomacyAI.cpp 3756
  MINOR_APPROACH_FRIENDLY_RESOURCES: { title: 'City-state stance · befriend, per resource it has the leader lacks', hint: STANCE }, // CvDiplomacyAI.cpp 3763-3768
  MINOR_APPROACH_PROTECTIVE_RESOURCES: { title: 'City-state stance · protect, per resource it has the leader lacks', hint: `Higher makes this stance likelier; below 0, less likely.\nConquering gets 1 for each such resource too. ${HIGHEST_WINS}` }, // CvDiplomacyAI.cpp 3763-3768
  MINOR_APPROACH_WAR_FRIENDS: { title: 'City-state stance · conquer, when already its friend', hint: STANCE }, // CvDiplomacyAI.cpp 3775-3778
  MINOR_APPROACH_FRIENDLY_FRIENDS: { title: 'City-state stance · befriend, when already its friend', hint: STANCE }, // CvDiplomacyAI.cpp 3778
  MINOR_APPROACH_PROTECTIVE_FRIENDS: { title: 'City-state stance · protect, when already its friend', hint: STANCE }, // CvDiplomacyAI.cpp 3779
  MINOR_APPROACH_WAR_CONQUEST_GRAND_STRATEGY: { title: 'City-state stance · conquer, aiming for conquest', hint: STANCE }, // CvDiplomacyAI.cpp 3806-3812
  MINOR_APPROACH_PROTECTIVE_CONQUEST_GRAND_STRATEGY: { title: 'City-state stance · protect, aiming for conquest', hint: STANCE }, // CvDiplomacyAI.cpp 3813
  MINOR_APPROACH_FRIENDLY_CONQUEST_GRAND_STRATEGY: { title: 'City-state stance · befriend, aiming for conquest', hint: STANCE }, // CvDiplomacyAI.cpp 3814
  MINOR_APPROACH_WAR_CONQUEST_GRAND_STRATEGY_NEIGHBORS: { title: 'City-state stance · conquer, a good target', hint: `Higher makes this stance likelier; below 0, less likely.\nA good target is a neighbour of a leader aiming for conquest; or, for a leader aiming for science or culture (then not a cultured city-state), one next to both it and a rival it plans war on. ${HIGHEST_WINS}` }, // CvDiplomacyAI.cpp 3817-3820, 3864-3911
  MINOR_APPROACH_WAR_DIPLO_GRAND_STRATEGY: { title: 'City-state stance · conquer, aiming for diplomacy', hint: STANCE }, // CvDiplomacyAI.cpp 3827-3830
  MINOR_APPROACH_IGNORE_DIPLO_GRAND_STRATEGY: { title: 'City-state stance · leave alone, aiming for diplomacy', hint: STANCE }, // CvDiplomacyAI.cpp 3831
  MINOR_APPROACH_PROTECTIVE_DIPLO_GRAND_STRATEGY_NEIGHBORS: { title: 'City-state stance · protect a nearby one, aiming for diplomacy', hint: `For a neighbour or a close city-state. ${STANCE}` }, // CvDiplomacyAI.cpp 3834-3837
  MINOR_APPROACH_WAR_CULTURE_GRAND_STRATEGY: { title: 'City-state stance · conquer, aiming for culture', hint: STANCE }, // CvDiplomacyAI.cpp 3843-3846
  MINOR_APPROACH_IGNORE_CULTURE_GRAND_STRATEGY: { title: 'City-state stance · leave alone, aiming for culture', hint: STANCE }, // CvDiplomacyAI.cpp 3847
  MINOR_APPROACH_PROTECTIVE_CULTURE_GRAND_STRATEGY_CST: { title: 'City-state stance · protect a cultured one, aiming for culture', hint: STANCE }, // CvDiplomacyAI.cpp 3850-3853
  MINOR_APPROACH_WAR_PLANNING_WAR_WITH_ANOTHER_PLAYER: { title: 'City-state stance · conquer, per other war planned', hint: `Higher makes this stance likelier; below 0, less likely.\nA player it has set out to conquer counts too. ${HIGHEST_WINS}` }, // CvDiplomacyAI.cpp 4005-4024
  MINOR_APPROACH_PROTECTIVE_WITH_ANOTHER_PLAYER: { title: 'City-state stance · protect, per other one it protects', hint: STANCE }, // CvDiplomacyAI.cpp 4025-4029
  MINOR_APPROACH_IGNORE_PROXIMITY_NEIGHBORS: { title: 'City-state stance · leave alone a neighbour', hint: STANCE }, // CvDiplomacyAI.cpp 4041-4047
  MINOR_APPROACH_FRIENDLY_PROXIMITY_NEIGHBORS: { title: 'City-state stance · befriend a neighbour', hint: STANCE }, // CvDiplomacyAI.cpp 4044
  MINOR_APPROACH_PROTECTIVE_PROXIMITY_NEIGHBORS: { title: 'City-state stance · protect a neighbour', hint: STANCE }, // CvDiplomacyAI.cpp 4045
  MINOR_APPROACH_CONQUEST_PROXIMITY_NEIGHBORS: { title: 'City-state stance · conquer a neighbour', hint: STANCE }, // CvDiplomacyAI.cpp 4046
  MINOR_APPROACH_IGNORE_PROXIMITY_CLOSE: { title: 'City-state stance · leave alone a close one', hint: STANCE }, // CvDiplomacyAI.cpp 4049-4050
  MINOR_APPROACH_PROTECTIVE_PROXIMITY_CLOSE: { title: 'City-state stance · protect a close one', hint: STANCE }, // CvDiplomacyAI.cpp 4051
  MINOR_APPROACH_CONQUEST_PROXIMITY_CLOSE: { title: 'City-state stance · conquer a close one', hint: STANCE }, // CvDiplomacyAI.cpp 4052
  MINOR_APPROACH_FRIENDLY_PROXIMITY_FAR: { title: 'City-state stance · befriend a far one', hint: STANCE }, // CvDiplomacyAI.cpp 4055-4056
  MINOR_APPROACH_CONQUEST_PROXIMITY_FAR: { title: 'City-state stance · conquer a far one', hint: STANCE }, // CvDiplomacyAI.cpp 4057
  MINOR_APPROACH_FRIENDLY_PROXIMITY_DISTANT: { title: 'City-state stance · befriend a distant one', hint: STANCE }, // CvDiplomacyAI.cpp 4059-4060
  MINOR_APPROACH_CONQUEST_PROXIMITY_DISTANT: { title: 'City-state stance · conquer a distant one', hint: STANCE }, // CvDiplomacyAI.cpp 4061
  MINOR_APPROACH_FRIENDLY_PERSONALITY_FRIENDLY: { title: 'City-state stance · befriend a friendly city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4071-4073
  MINOR_APPROACH_PROTECTIVE_PERSONALITY_PROTECTIVE: { title: 'City-state stance · protect a friendly city-state', nameNote: 'no city-state has a protective personality', hint: STANCE }, // CvDiplomacyAI.cpp 4074
  MINOR_APPROACH_FRIENDLY_PERSONALITY_NEUTRAL: { title: 'City-state stance · befriend a neutral city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4076-4077
  MINOR_APPROACH_PROTECTIVE_PERSONALITY_NEUTRAL: { title: 'City-state stance · protect a neutral city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4078
  MINOR_APPROACH_FRIENDLY_PERSONALITY_HOSTILE: { title: 'City-state stance · befriend a hostile city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4080-4081
  MINOR_APPROACH_PROTECTIVE_PERSONALITY_HOSTILE: { title: 'City-state stance · protect a hostile city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4082
  MINOR_APPROACH_CONQUEST_PERSONALITY_HOSTILE: { title: 'City-state stance · conquer a hostile city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4083
  MINOR_APPROACH_FRIENDLY_PERSONALITY_IRRATIONAL: { title: 'City-state stance · befriend an irrational city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4086-4087
  MINOR_APPROACH_PROTECTIVE_PERSONALITY_IRRATIONAL: { title: 'City-state stance · protect an irrational city-state', hint: STANCE }, // CvDiplomacyAI.cpp 4088
  MINOR_APPROACH_WAR_TARGET_IMPOSSIBLE: { title: 'City-state stance · conquer an impossible target (percent)', hint: '10 leaves a tenth of its wish to conquer such a city-state; 100 changes nothing.\nThere is such a percent for each step of how easy the city-state seems to take. Unique abilities that help against city-states make it one step easier.' }, // CvDiplomacyAI.cpp 4140-4152
  MINOR_APPROACH_WAR_TARGET_BAD: { title: 'City-state stance · conquer a bad target (percent)', hint: CONQUER_TARGET }, // CvDiplomacyAI.cpp 4153-4156
  MINOR_APPROACH_WAR_TARGET_AVERAGE: { title: 'City-state stance · conquer an average target (percent)', hint: CONQUER_TARGET }, // CvDiplomacyAI.cpp 4157-4160
  MINOR_APPROACH_WAR_TARGET_FAVORABLE: { title: 'City-state stance · conquer a favourable target (percent)', hint: CONQUER_TARGET }, // CvDiplomacyAI.cpp 4161-4164
  MINOR_APPROACH_WAR_TARGET_SOFT: { title: 'City-state stance · conquer a soft target (percent)', hint: CONQUER_TARGET }, // CvDiplomacyAI.cpp 4165-4168
};
