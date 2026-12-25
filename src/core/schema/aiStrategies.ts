/**
 * How the computer players behave: the words of the game's AI strategy tables, read from the
 * game's code (docs/reference/game-code/setup-lists-and-strategies.md, "How the computer plays" and "What 5CAM offers: how the computer plays").
 *
 * The game switches each of its 109 economic, military and city strategies on and off with a test written in its code
 * for that strategy's name (CvEconomicAI.cpp 634-713, CvMilitaryAI.cpp 2491-2540, CvCityStrategyAI.cpp 1186-1274).
 * While one is on, its lists of goals are added to the player's (or the city's) goals. A mod can change those lists,
 * the strategy's timing and its trigger number, never the test: each strategy below has one sentence for its test,
 * derived from that code (`cite` names the function), shown on its change. Pure data and functions, browser-safe.
 */

import type { TweakTarget } from '../types';

/** One game strategy in words: its name, when its test says it is on, and what its trigger number means where the test reads it. */
interface StrategyWords {
  label: string;
  /** When the game's test says it is on, for the game's own settings ("On while …"). */
  on: string;
  /** What its trigger number (WeightThreshold) means; absent: the test never reads it. */
  trigger?: string;
  /** The code of its test, for the notes in docs/reference/game-code and the tests; never shown. */
  cite: string;
}

export const ECONOMIC_STRATEGY_WORDS: Readonly<Record<string, StrategyWords>> = {
  ECONOMICAISTRATEGY_NEED_RECON: {"label": "Needs land scouts", "on": "On while the player is not at war with another civilization, and it knows too little of the land for the number of explorers it has.", "cite": "CvEconomicAI.cpp 2787-2800 (scouting score: 1870-2006)"},
  ECONOMICAISTRATEGY_ENOUGH_RECON: {"label": "Has enough land scouts", "on": "On while the player has plenty of explorers for the unexplored land it knows of.", "cite": "CvEconomicAI.cpp 2803-2806 (scouting score: 1870-2006)"},
  ECONOMICAISTRATEGY_NEED_RECON_SEA: {"label": "Needs sea scouts", "on": "On while the player is not losing its wars and its sea-scouting score says it knows too little of the nearby sea for the scout ships it has.", "cite": "CvEconomicAI.cpp 2902-2915 (sea scouting score: 2008-2087)"},
  ECONOMICAISTRATEGY_ENOUGH_RECON_SEA: {"label": "Has enough sea scouts", "on": "On while the player has plenty of scout ships for the unexplored sea it knows of, or has no coastal city at all.", "cite": "CvEconomicAI.cpp 2918-2921 (sea scouting score: 2008-2087)"},
  ECONOMICAISTRATEGY_EARLY_EXPANSION: {"label": "Early expansion", "on": "On while the capital’s landmass is still one of the two best places to settle, less than 50% of it is owned, it has at least 25 unowned tiles, and the player’s cities plus settlers (built or in training) are fewer than its early city target (8, scaled by its expansion goal against its growth goal, difficulty and map size).", "cite": "CvEconomicAI.cpp 3043-3107"},
  ECONOMICAISTRATEGY_ENOUGH_EXPANSION: {"label": "Has expanded enough", "on": "On when there is no good land left to settle, or the player already has at least its trigger number (1 in the game) settlers, built or in training, plus up to 4 extra allowed when it is happy and strongly expansionist or reaching for other continents.", "trigger": "the number of settlers (built or being trained) at which it goes on", "cite": "CvEconomicAI.cpp 3110-3169"},
  ECONOMICAISTRATEGY_NEED_HAPPINESS: {"label": "Needs happiness", "on": "On while the player has some unhappiness and its spare happiness is no more than its happiness personality divided by its trigger number (2 in the game), so 0 to 5 for personalities 0 to 10.", "trigger": "the bigger it is, the later this goes on. Its leader’s liking for happiness (times its personality changes) is divided by it, and this is on while spare happiness is at or below the result. Never use 0: the game would stop working", "cite": "CvEconomicAI.cpp 3172-3195"},
  ECONOMICAISTRATEGY_NEED_HAPPINESS_CRITICAL: {"label": "Needs happiness badly", "on": "On while the player has some unhappiness, is not losing its wars overall, and its spare happiness is at or below its trigger number (-3 in the game).", "trigger": "the spare happiness at or below which it is on", "cite": "CvEconomicAI.cpp 3198-3221"},
  ECONOMICAISTRATEGY_CITIES_NEED_NAVAL_GROWTH: {"label": "Cities need growth from the sea", "on": "On while more than about one city in three needs growth from the sea (it has many sea tiles to work). With a higher trigger number (25 in the game), or a leader who likes growth from the sea more, fewer cities are enough.", "trigger": "the higher it is, the fewer cities must need growth from the sea. Its personality changes are added first. Never let the total be 0: the game would stop working", "cite": "CvEconomicAI.cpp 3224-3267"},
  ECONOMICAISTRATEGY_CITIES_NEED_NAVAL_TILE_IMPROVEMENT: {"label": "Cities need work boats", "on": "On while more than about one city in three has more unimproved sea resources than there are work boats for them. With a higher trigger number (25 in the game), or a leader who likes improving sea tiles more, fewer cities are enough.", "trigger": "the higher it is, the fewer cities must need work boats. Its personality changes are added first. Never let the total be 0: the game would stop working", "cite": "CvEconomicAI.cpp 3270-3312"},
  ECONOMICAISTRATEGY_FOUND_CITY: {"label": "Founding a city", "on": "On when a computer player with at least one city has a settler that is not already in a group and there is at least one good area to settle; each time this passes it also sends the settler off to found a city.", "cite": "CvEconomicAI.cpp 3317-3413"},
  ECONOMICAISTRATEGY_TRADE_WITH_CITY_STATE: {"label": "Sending a Great Merchant to a city-state", "on": "On when a computer player has at least one Great Merchant that it has decided to use for a trade mission and that is not already in a group, scoring 10 per merchant against its trigger number (10 in the game); passing also sends it to a city-state.", "trigger": "the score needed, 10 for each waiting Great Merchant, with its personality changes added", "cite": "CvEconomicAI.cpp 3417-3458"},
  ECONOMICAISTRATEGY_NEED_IMPROVEMENT_FOOD: {"label": "Needs improvements that give food", "on": "On while at least 34% of the player’s cities work tiles that give less than 2 food each on average, it has a worker, and no improvement it can build on its own land adds food.", "cite": "CvEconomicAI.cpp 3505-3628 (yield = food)"},
  ECONOMICAISTRATEGY_NEED_IMPROVEMENT_PRODUCTION: {"label": "Needs improvements that give production", "on": "On while at least 34% of the player’s cities work tiles that give enough food (2 each or more on average) but less than 0.8 production each, it has a worker, and no improvement it can build on its own land adds production.", "cite": "CvEconomicAI.cpp 3505-3628 (yield = production)"},
  ECONOMICAISTRATEGY_ONE_OR_FEWER_COASTAL_CITIES: {"label": "One coastal city or none", "on": "On while the player has no more than one city beside a body of water of at least 10 tiles.", "cite": "CvEconomicAI.cpp 3631-3644"},
  ECONOMICAISTRATEGY_LOSING_MONEY: {"label": "Losing money", "on": "On when the game is past its “Stays on at least (turns)” number of turns (5 in the game) and the player’s average gold income per turn over that many past turns is below its trigger number (2 in the game).", "trigger": "the gold per turn below which it is on", "cite": "CvEconomicAI.cpp 3647-3660, the turn count read as both the wait and the window (CvTreasury.cpp 830-850)"},
  ECONOMICAISTRATEGY_HALT_GROWTH_BUILDINGS: {"label": "Holding off a growth building a wonder will give", "on": "On while the next wonder the player wants to build gives a free building that itself adds food (so it stops building that building).", "cite": "CvEconomicAI.cpp 3663-3699"},
  ECONOMICAISTRATEGY_TOO_MANY_UNITS: {"label": "Too many units", "on": "On while the player has more units (not counting trade units) than its free unit supply, so its production is being cut.", "cite": "CvEconomicAI.cpp 3702-3705 (CvPlayer.cpp 8658-8667, 8710-8727)"},
  ECONOMICAISTRATEGY_ISLAND_START: {"label": "Started on an island", "on": "On when, before turn 25 and before the player can embark, its starting landmass has fewer tiles than its trigger number (200 in the game) and it has seen a good part of it (more tiles than 80% of its coast).", "trigger": "the number of land tiles below which its starting land counts as an island", "cite": "CvEconomicAI.cpp 3708-3750"},
  ECONOMICAISTRATEGY_EXPAND_TO_OTHER_CONTINENTS: {"label": "Expanding to other continents", "on": "On while, after the player has Optics, one of its two best places to settle is a landmass other than the capital’s, and it is not losing its wars, and neither “Started on an island” nor “Early expansion” is on.", "cite": "CvEconomicAI.cpp 3753-3805"},
  ECONOMICAISTRATEGY_REALLY_EXPAND_TO_OTHER_CONTINENTS: {"label": "Expanding to other continents, strongly", "on": "On while, after Optics, “Expanding to other continents” is on, the very best place to settle is not the capital’s landmass, the player leans more to expansion than growth, is not unhappy, is not losing its wars, and is not at war with another civilization (on a map made for settling overseas, it may be).", "cite": "CvEconomicAI.cpp 3809-3863"},
  ECONOMICAISTRATEGY_EXPAND_LIKE_CRAZY: {"label": "Expanding hard", "on": "On while the player’s liking for expansion is at least its trigger number (10 in the game). Never on while it is going for a cultural victory, except on a map size where more cities do not make policies cost more (the game has none).", "trigger": "how much its leader must like expansion (adjusted by its victory plan)", "cite": "CvEconomicAI.cpp 3888-3917"},
  ECONOMICAISTRATEGY_GROW_LIKE_CRAZY: {"label": "Growing hard", "on": "On while the player’s growth goal (personality plus victory-plan adjustment) is at least its trigger number (10 in the game).", "trigger": "how much its leader must like growth (adjusted by its victory plan)", "cite": "CvEconomicAI.cpp 3919-3929"},
  ECONOMICAISTRATEGY_GS_CULTURE: {"label": "Going for a cultural victory", "on": "On while the player’s chosen victory plan is a cultural victory.", "cite": "CvEconomicAI.cpp 3935-3948"},
  ECONOMICAISTRATEGY_GS_CONQUEST: {"label": "Going for a domination victory", "on": "On while the player’s chosen victory plan is a domination victory.", "cite": "CvEconomicAI.cpp 3951-3964"},
  ECONOMICAISTRATEGY_GS_DIPLOMACY: {"label": "Going for a diplomatic victory", "on": "On while the player’s chosen victory plan is a diplomatic (United Nations) victory.", "cite": "CvEconomicAI.cpp 3967-3980"},
  ECONOMICAISTRATEGY_GS_SPACESHIP: {"label": "Going for a science victory", "on": "On while the player’s chosen victory plan is a science victory.", "cite": "CvEconomicAI.cpp 3983-3996"},
  ECONOMICAISTRATEGY_GS_SPACESHIP_HOMESTRETCH: {"label": "Science victory, last stretch", "on": "On when the player’s team has built the Apollo Program.", "cite": "CvEconomicAI.cpp 3999-4012"},
  ECONOMICAISTRATEGY_REALLY_NEED_RECON_SEA: {"label": "Needs ocean scouts badly", "on": "On when the sea-scouting score says more is needed, the player can at least embark, and it has no scout ship (one able to cross ocean, once it has Astronomy) afloat or in training.", "cite": "CvEconomicAI.cpp 2809-2899"},
  ECONOMICAISTRATEGY_MOSTLY_ON_THE_COAST: {"label": "Mostly on the coast", "on": "On while the player has some population in cities beside a body of water of at least 100 tiles and that population is at least as large as the population of its other cities.", "cite": "CvEconomicAI.cpp 3867-3886"},
  ECONOMICAISTRATEGY_NAVAL_MAP: {"label": "On a water map", "on": "On while the player is a computer player and the map script marks the map as a naval map.", "cite": "CvEconomicAI.cpp 2924-2932"},
  ECONOMICAISTRATEGY_OFFSHORE_EXPANSION_MAP: {"label": "On a map for settling overseas", "on": "On while the player is a computer player and the map script marks the map as one where settling overseas is expected.", "cite": "CvEconomicAI.cpp 2935-2943"},
  ECONOMICAISTRATEGY_DEVELOPING_RELIGION: {"label": "Building up a religion", "on": "On while a computer player that has Pottery but not Industrialization has founded a religion, or has a pantheon while religions are still left to found.", "cite": "CvEconomicAI.cpp 2946-2970"},
  ECONOMICAISTRATEGY_TECH_LEADER: {"label": "Leading in technology", "on": "On while a computer player that has had its first spy is ahead in technology: the share of other civilizations knowing more technologies than its team is below 5% × its leader’s liking for espionage.", "cite": "CvEconomicAI.cpp 2973-3040"},
  ECONOMICAISTRATEGY_NEED_ARCHAEOLOGISTS: {"label": "Needs archaeologists", "on": "On while the player can see more antiquity sites than it has archaeologists, built or in training.", "cite": "CvEconomicAI.cpp 4015-4026 (site count: 2090-2110)"},
  ECONOMICAISTRATEGY_ENOUGH_ARCHAEOLOGISTS: {"label": "Has enough archaeologists", "on": "On while the player has more archaeologists, built or in training, than half the antiquity sites on the whole map plus 1 (hidden sites count too once it has the Exploration finisher).", "cite": "CvEconomicAI.cpp 4029-4050 (CvGame.cpp 11162-11202)"},
  ECONOMICAISTRATEGY_NEED_MUSEUMS: {"label": "Needs museums", "on": "On while the player can see more antiquity sites than it has empty art and artifact slots in its cities.", "cite": "CvEconomicAI.cpp 4053-4065"},
  ECONOMICAISTRATEGY_NEED_GUILDS: {"label": "Needs guilds", "on": "On while the player’s team knows the technology for the Writers’, Artists’ or Musicians’ Guild and the player has not yet built that guild.", "cite": "CvEconomicAI.cpp 4068-4112"},
  ECONOMICAISTRATEGY_CONCERT_TOUR: {"label": "Sending a Great Musician on tour", "on": "On when a computer player has at least one Great Musician that it has decided to use for a concert tour and that is not already in a group, scoring 10 per musician against its trigger number (10 in the game); passing also sends it on tour.", "trigger": "the score needed, 10 for each waiting Great Musician, with its personality changes added", "cite": "CvEconomicAI.cpp 3461-3502"},
  ECONOMICAISTRATEGY_STARTED_PIETY: {"label": "Opened Piety", "on": "On when the player has opened the Piety policy branch.", "cite": "CvEconomicAI.cpp 4115-4129"},
};

export const MILITARY_STRATEGY_WORDS: Readonly<Record<string, StrategyWords>> = {
  MILITARYAISTRATEGY_NEED_RANGED: {"label": "Needs ranged units", "on": "On while the player has too few ranged units beside its melee units for its leader’s taste (its victory plan counts too). With a liking of 6 for ranged units, it is on while fewer than 4 in 10 of them are ranged.", "cite": "CvMilitaryAI.cpp 4579-4584 (unit counts from UpdateBaseData 2054-2117; preference from CvGrandStrategyAI.cpp 763-773)"},
  MILITARYAISTRATEGY_ENOUGH_MILITARY_UNITS: {"label": "Has enough military units", "on": "On while its land army (land units able to attack; scouts not counted) is at least 1.25 times its recommended army size (worked out from its cities and settlers, the threats it faces, its leader’s personality, its victory plan and the difficulty level).", "cite": "CvMilitaryAI.cpp 4298-4322 (army size: UpdateBaseData 2054-2196; defense state: UpdateDefenseState 2199-2246; percent: 1681-1691)"},
  MILITARYAISTRATEGY_EMPIRE_DEFENSE: {"label": "Defending the empire", "on": "On while its land army (land units able to attack; scouts not counted) is at least its defensive reserve (worked out from its cities and settlers, the threats it faces, its leader’s personality and the difficulty level) but smaller than its recommended army size (worked out from its cities and settlers, the threats it faces, its leader’s personality, its victory plan and the difficulty level).", "cite": "CvMilitaryAI.cpp 4325-4333 (UpdateBaseData 2054-2196, UpdateDefenseState 2210-2225)"},
  MILITARYAISTRATEGY_EMPIRE_DEFENSE_CRITICAL: {"label": "Defending the empire, urgently", "on": "On while its land army (land units able to attack; scouts not counted) is smaller than its defensive reserve (worked out from its cities and settlers, the threats it faces, its leader’s personality and the difficulty level); a city-state’s reserve is halved.", "cite": "CvMilitaryAI.cpp 4336-4344 (UpdateBaseData 2128-2155, 2187-2193; UpdateDefenseState 2210-2213)"},
  MILITARYAISTRATEGY_ENOUGH_NAVAL_UNITS: {"label": "Has enough ships", "on": "On while its warships (scout ships not counted) number more than 1.25 times its wanted navy size (worked out from its coastal cities, the threats it faces, its leader’s liking for ships, the map and its victory plan).", "cite": "CvMilitaryAI.cpp 4347-4355 (UpdateDefenseState 2229-2245; ComputeRecommendedNavySize 4756-4813)"},
  MILITARYAISTRATEGY_NEED_NAVAL_UNITS: {"label": "Needs ships", "on": "On while its warships (scout ships not counted) number more than half of its wanted navy size (worked out from its coastal cities, the threats it faces, its leader’s liking for ships, the map and its victory plan), but not more than all of it.", "cite": "CvMilitaryAI.cpp 4358-4366 (UpdateDefenseState 2229-2236; ComputeRecommendedNavySize 4756-4813)"},
  MILITARYAISTRATEGY_NEED_NAVAL_UNITS_CRITICAL: {"label": "Needs ships badly", "on": "On while its warships (scout ships not counted) number no more than half of its wanted navy size (worked out from its coastal cities, the threats it faces, its leader’s liking for ships, the map and its victory plan).", "cite": "CvMilitaryAI.cpp 4369-4377 (UpdateDefenseState 2229-2233; ComputeRecommendedNavySize 4756-4813)"},
  MILITARYAISTRATEGY_AT_WAR: {"label": "At war", "on": "On while the player is at war with at least one major civilization it has met that is still alive with at least one city (wars with city-states do not count).", "cite": "CvMilitaryAI.cpp 4449-4452 (GetNumberCivsAtWarWith 1595-1617; war states set in CvDiplomacyAI.cpp 5671-5916)"},
  MILITARYAISTRATEGY_WAR_MOBILIZATION: {"label": "Getting ready for war", "on": "On while it is not at war with a civilization and its war-readiness score reaches its trigger number (100 in the game): 100 for each civilization it plans a surprise war on (always enough while it gathers an army for a planned attack), 50 for each it wants war with, is hostile to or fears, 25 for each it is guarded or deceptive towards, and 25 more when it is going for a domination victory.", "trigger": "the war-readiness score needed", "cite": "CvMilitaryAI.cpp 4380-4446"},
  MILITARYAISTRATEGY_NEED_RANGED_EARLY: {"label": "Needs ranged units early", "on": "On while “Getting ready for war” is on (it stops being started, and is switched off at its next check, once the player’s team knows Archery).", "cite": "CvMilitaryAI.cpp 4587-4598 (TechObsolete handling 2440-2444, 2480-2483)"},
  MILITARYAISTRATEGY_ENOUGH_RANGED: {"label": "Has enough ranged units", "on": "On while the player has as many ranged units beside its melee units as its leader likes (its victory plan counts too). With a liking of 6 for ranged units, it is on from 6 in 10.", "cite": "CvMilitaryAI.cpp 4571-4576 (UpdateBaseData 2054-2117)"},
  MILITARYAISTRATEGY_MINOR_CIV_GENERAL_DEFENSE: {"label": "City-state: everyday defence", "on": "On for every city-state at all times (the test always says yes).", "cite": "CvMilitaryAI.cpp 4455-4458"},
  MILITARYAISTRATEGY_MINOR_CIV_THREAT_ELEVATED: {"label": "City-state: under threat", "on": "On while the city-state’s danger score is 10 to 19: nearby civilizations that have attacked city-states, or are at war with this one, add 10 or 20 each.", "cite": "CvMilitaryAI.cpp 4461-4469 (status set in CvMinorCivAI.cpp 2284-2365)"},
  MILITARYAISTRATEGY_MINOR_CIV_THREAT_CRITICAL: {"label": "City-state: in danger", "on": "On while the city-state’s danger score is 20 or more: nearby civilizations that have attacked city-states, or are at war with this one, add 10 or 20 each.", "cite": "CvMilitaryAI.cpp 4472-4480 (status set in CvMinorCivAI.cpp 2284-2365)"},
  MILITARYAISTRATEGY_ERADICATE_BARBARIANS: {"label": "Clearing out barbarians", "on": "On when barbarians hold one of its captured settlers or workers, or when its barbarian score (50 for each camp it has seen, much more for camps in or near its land, and 25 for each tile it sees with barbarians on it) reaches its trigger number (200 in the game; twice that while it plans a surprise war); off while its wars with civilizations are going neither well nor badly.", "trigger": "the barbarian score needed, with its personality changes added", "cite": "CvMilitaryAI.cpp 4483-4548 (threshold modifier 4273-4295; counts from ScanForBarbarians 2248-2309)"},
  MILITARYAISTRATEGY_WINNING_WARS: {"label": "Winning its wars", "on": "On while the player’s wars with major civilizations are going well overall: adding 2 for each such war it has nearly won and 1 for each where it is on the offensive, minus 1 for each where it is on the defensive, gives more than 0, and it is not nearly defeated in any of them nor on the defensive in one while its capital is damaged.", "cite": "CvMilitaryAI.cpp 4551-4558 (overall war state set in CvDiplomacyAI.cpp 5671-5916)"},
  MILITARYAISTRATEGY_LOSING_WARS: {"label": "Losing its wars", "on": "On while the player’s wars with major civilizations are going badly overall: it is nearly defeated in any of them, or on the defensive in one while its capital is damaged, or 2 per war nearly won plus 1 per war on the offensive minus 1 per war on the defensive gives less than 0.", "cite": "CvMilitaryAI.cpp 4561-4568 (CvDiplomacyAI.cpp 5671-5916)"},
  MILITARYAISTRATEGY_NEED_MOBILE: {"label": "Needs fast units", "on": "On while the player has too few fast land units (more than 2 moves, not ranged or anti-air) beside its melee units for its leader’s taste (its victory plan counts too). With a liking of 6 for fast units, it is on while fewer than 4 in 10 of them are fast.", "cite": "CvMilitaryAI.cpp 4609-4614 (UpdateBaseData 2054-2117)"},
  MILITARYAISTRATEGY_ENOUGH_MOBILE: {"label": "Has enough fast units", "on": "On while the player has as many fast land units (more than 2 moves, not ranged or anti-air) beside its melee units as its leader likes (its victory plan counts too). With a liking of 6 for fast units, it is on from 6 in 10.", "cite": "CvMilitaryAI.cpp 4601-4606 (UpdateBaseData 2054-2117)"},
  MILITARYAISTRATEGY_NEED_AIR: {"label": "Needs aircraft", "on": "On while the player has too few aircraft beside its melee land units for its leader’s taste (its victory plan counts too). With a liking of 6 for aircraft, it is on while fewer than 4 in 10 of them are aircraft.", "cite": "CvMilitaryAI.cpp 4625-4630 (UpdateBaseData 2113-2116)"},
  MILITARYAISTRATEGY_NEED_NUKE: {"label": "Wants nuclear weapons", "on": "On while the game allows nuclear weapons and the player owns fewer nuclear weapons (atomic bombs and nuclear missiles) than a third, rounded down, of its leader’s liking for them (its victory plan counts too).", "cite": "CvMilitaryAI.cpp 4633-4644 (nuke count: CvUnit.cpp 462-465, CvPlayer.cpp 13574-13586)"},
  MILITARYAISTRATEGY_ENOUGH_AIR: {"label": "Has enough aircraft", "on": "On while the player has as many aircraft beside its melee land units as its leader likes (its victory plan counts too). With a liking of 6 for aircraft, it is on from 6 in 10.", "cite": "CvMilitaryAI.cpp 4617-4622 (UpdateBaseData 2113-2116)"},
  MILITARYAISTRATEGY_NEED_ANTIAIR: {"label": "Needs anti-aircraft units", "on": "On while another civilization the player has met has aircraft, and fewer than 3 in 10 of the player’s anti-air and melee land units are anti-air.", "cite": "CvMilitaryAI.cpp 4676-4702 (HasAirforce CvMilitaryAI.h 248-251; anti-air = extra interception, 2090-2094)"},
  MILITARYAISTRATEGY_ENOUGH_ANTIAIR: {"label": "Has enough anti-aircraft units", "on": "On while no other civilization the player has met has aircraft, or while at least 3 in 10 of the player’s anti-air and melee land units are anti-air.", "cite": "CvMilitaryAI.cpp 4647-4673"},
  MILITARYAISTRATEGY_NEED_AIR_CARRIER: {"label": "Needs carriers", "on": "On while the player has more aircraft that can land on carriers (fighters, bombers, atomic bombs and others of the fighter class) than it has carrier slots for them on its own units.", "cite": "CvMilitaryAI.cpp 4705-4752"},
};

export const CITY_STRATEGY_WORDS: Readonly<Record<string, StrategyWords>> = {
  AICITYSTRATEGY_SMALL_CITY: {"label": "Small city", "on": "On while the city has 2 to 4 citizens (at least 2, fewer than 5).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2026-2036 (thresholds: small-city size 2, medium-city size 5)"},
  AICITYSTRATEGY_MEDIUM_CITY: {"label": "Medium city", "on": "On while the city has 5 to 11 citizens (at least 5, fewer than 12) and is not the capital.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 1190-1191 (branch calls the medium-city test, not the culture-building test), 2039-2055"},
  AICITYSTRATEGY_LARGE_CITY: {"label": "Large city", "on": "On while the city has 12 or more citizens.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2058-2067"},
  AICITYSTRATEGY_LANDLOCKED: {"label": "Landlocked city", "on": "On when the city is not next to a body of water of at least 10 tiles (the minimum ocean size), so a city touching only a small lake counts as landlocked; once on it stays on for good.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2070-2079; CvCity.cpp 6535-6539; CvPlot.cpp 953-989"},
  AICITYSTRATEGY_NEED_TILE_IMPROVERS: {"label": "Empire needs workers", "on": "On, in every city at once, after turn 30 (on Standard speed) while the civilization has fewer workers (counting ones being built) than three quarters of its cities; not while it disbanded a worker in the last 25 turns, is losing its wars, or has one city and is busy fighting barbarians. Its trigger number (67 in the game) only matters when raised above about 133.", "trigger": "the percent at which its workers are counted against its cities; only above about 133 does it change anything", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2082-2143"},
  AICITYSTRATEGY_WANT_TILE_IMPROVERS: {"label": "Wants more workers", "on": "On while the city has at least 2 citizens and the civilization has too few workers (counting ones being built): fewer than its trigger number (40 in the game, in hundredths of a worker) for each city, plus extra for forest or jungle cities, unimproved resources and settlers. Not while it disbanded a worker in the last 10 turns, is losing its wars, has more than 1.5 workers per city, or loses 10 gold a turn or more.", "trigger": "workers wanted for each city, in hundredths of a worker, with its personality changes added", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2146-2312"},
  AICITYSTRATEGY_ENOUGH_TILE_IMPROVERS: {"label": "Has enough workers", "on": "On when the civilization disbanded a worker in the last 10 turns, or (while “Empire needs workers” is off) when its workers, counting ones being built, reach its trigger number (125 in the game, in hundredths of a worker) for each city, forest or jungle cities counting twice.", "trigger": "workers for each city, in hundredths of a worker, at which it has enough, with its personality changes added", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2315-2356"},
  AICITYSTRATEGY_NEED_NAVAL_GROWTH: {"label": "Needs growth from the sea", "on": "On while enough of the tiles within 3 of the city that its civilization owns are sea (not lakes, and not counting city tiles): at least the percent in its trigger number (40 in the game).", "trigger": "the percent of the tiles it owns within 3 of the city that must be sea, with its personality changes added", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2359-2403"},
  AICITYSTRATEGY_NEED_NAVAL_TILE_IMPROVEMENT: {"label": "Needs work boats", "on": "On while the city can work more unimproved water tiles with a resource on them (any resource, even one the civilization cannot yet see) than the civilization has Work Boats (counting ones being built).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2406-2446"},
  AICITYSTRATEGY_ENOUGH_NAVAL_TILE_IMPROVEMENT: {"label": "Has enough work boats", "on": "On while “Needs work boats” is off for this city (that one is checked first in the same turn).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2449-2462"},
  AICITYSTRATEGY_NEED_IMPROVEMENT_FOOD: {"label": "Needs food from its tiles", "on": "On while the tiles the city works (including the city tile) average less than 2 food each (2 food is the deficient-food line; a city working no tiles counts as 0).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2465-2473; GetDeficientYield/GetYieldAverage/GetDeficientYieldValue 617-726"},
  AICITYSTRATEGY_NEED_IMPROVEMENT_PRODUCTION: {"label": "Needs production from its tiles", "on": "On while the tiles the city works average at least 2 food each but less than 0.8 production each (0.8 is the deficient-production line; food shortage is checked first and wins).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2465-2473; GetDeficientYield/GetYieldAverage/GetDeficientYieldValue 617-726"},
  AICITYSTRATEGY_HAVE_TRAINING_FACILITY: {"label": "Has a training building", "on": "On when the city gives free experience to land units it trains (for example from a Barracks); once on it stays on for good, even if that bonus is later lost.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2476-2484; CvCity.cpp 9803-9809"},
  AICITYSTRATEGY_CAPITAL_NEED_SETTLER: {"label": "Capital needs a settler", "on": "On while the city is a civilization’s capital and its cities plus settlers (counting ones being built) are fewer than 3, once the game turn passes a quarter of its trigger number (130 in the game) with 1 city, or half of it with 2; off while it gets ready for war, or after turn 50 while its capital was under threat.", "trigger": "a game turn: it is on after a quarter of it with one city, half of it with two; its personality changes are added", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2487-2534"},
  AICITYSTRATEGY_CAPITAL_UNDER_THREAT: {"label": "Capital under threat", "on": "On while the city is a major civilization’s capital, that civilization is at war with someone, and the capital is its most threatened city with an enemy danger score above 200; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2537-2556; CvMilitaryAI.cpp 1621-1675"},
  AICITYSTRATEGY_FIRST_CULTURE_BUILDING: {"label": "First culture building", "on": "On while the city gets no culture per turn from buildings, or, for the capital, at most 1.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2559-2572"},
  AICITYSTRATEGY_FIRST_CULTURE_BUILDING_EMERGENCY: {"label": "First culture building, urgently", "on": "On while the city has at least 5 citizens and gets no culture per turn from buildings.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2575-2583"},
  AICITYSTRATEGY_UNDER_BLOCKADE: {"label": "Under blockade", "on": "On while an enemy unit stands on water within 2 tiles of one of the city’s workable tiles, in the same body of water.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2647-2655; CvCityCitizens.cpp 1783-1842"},
  AICITYSTRATEGY_IS_PUPPET: {"label": "Puppet city", "on": "On while the city is a puppet.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2658-2666"},
  AICITYSTRATEGY_MEDIUM_CITY_HIGH_DIFFICULTY: {"label": "Medium city at a high difficulty level", "on": "On while the city has at least 5 citizens and the game’s difficulty level is above King (Emperor, Immortal or Deity); never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2669-2677"},
  AICITYSTRATEGY_ORIGINAL_CAPITAL: {"label": "Original capital", "on": "On while the city stands on the original capital spot of the civilization that founded it (so a captured original capital counts too); never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2680-2688; CvCity.cpp 6483-6493"},
  AICITYSTRATEGY_FIRST_SCIENCE_BUILDING: {"label": "First science building", "on": "On while the civilization knows Writing, the city has at least 4 citizens, and it has no building giving science per citizen (such as a Library).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2586-2594"},
  AICITYSTRATEGY_FIRST_GOLD_BUILDING: {"label": "First gold building", "on": "On while the civilization knows Currency, the city has at least 4 citizens, and the city has no percentage gold bonus (such as a Market’s).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2597-2605"},
  AICITYSTRATEGY_FIRST_FAITH_BUILDING: {"label": "First faith building", "on": "On while the civilization knows Pottery, the city has at least 2 citizens and no faith from buildings, and the leader’s religion personality value is above 6, or above 4 once the civilization has founded a pantheon; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2619-2644"},
  AICITYSTRATEGY_FIRST_PRODUCTION_BUILDING: {"label": "First production building", "on": "On while the civilization knows The Wheel, the city has at least 4 citizens, and it gets no flat production from buildings and no percentage production bonus.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2608-2616"},
  AICITYSTRATEGY_RIVER_CITY: {"label": "River city", "on": "On when the city tile is next to a river.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2692-2700"},
  AICITYSTRATEGY_MOUNTAIN_CITY: {"label": "Mountain city", "on": "On when at least one of the 6 tiles touching the city is a mountain.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2733-2751"},
  AICITYSTRATEGY_FOREST_CITY: {"label": "Forest city", "on": "On while at least 2 forest tiles owned by the city’s civilization lie within 2 tiles of the city.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2754-2782"},
  AICITYSTRATEGY_HILL_CITY: {"label": "Hill city", "on": "On while at least 2 hill tiles owned by the city’s civilization lie within 2 tiles of the city (the city tile itself counts).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2703-2730"},
  AICITYSTRATEGY_JUNGLE_CITY: {"label": "Jungle city", "on": "On while at least 2 jungle tiles owned by the city’s civilization lie within 2 tiles of the city.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2785-2813"},
  AICITYSTRATEGY_COAST_CITY: {"label": "Coastal city", "on": "On when the city is next to a body of water of at least 10 tiles (the minimum ocean size). It is the exact opposite of “Landlocked city”.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2817-2825; CvPlot.cpp 953-989"},
  AICITYSTRATEGY_TINY_CITY: {"label": "Tiny city", "on": "On while the city has only 1 citizen (fewer than the small-city size of 2).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2014-2023"},
  AICITYSTRATEGY_MANY_TECHS_STOLEN: {"label": "Technologies stolen here", "on": "On once an enemy spy has completed a technology theft in this city at least once; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2827-2858; CvEspionageClasses.cpp 582"},
  AICITYSTRATEGY_KEY_SCIENCE_CITY: {"label": "Key science city", "on": "On while the civilization has had a spy and few of its cities make more science than this one. How few depends on its leader’s liking for espionage, 5% for each point: with 5, under a quarter of its cities may beat it.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2860-2918"},
  AICITYSTRATEGY_GOOD_GP_CITY: {"label": "Good Great People city", "on": "On while the city earns at least 8 Great People points a turn from its specialists and buildings, after its Great People rate bonuses; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2921-2996"},
  AICITYSTRATEGY_NEED_INTERNATIONAL_LAND_TRADE_ROUTE: {"label": "Can start a land trade route", "on": "On while the civilization has a free trade route slot and this city could start a new land trade route (to a foreign city, or a food or production route to one of its own cities).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2998-3014; CvTradeClasses.cpp 78-215, 2505-2527, 2755-2795, 3367-3399"},
  AICITYSTRATEGY_NO_NEED_INTERNATIONAL_LAND_TRADE_ROUTE: {"label": "Cannot start a land trade route", "on": "On while the civilization has no free trade route slot, or this city cannot start any new land trade route (the exact opposite of “Can start a land trade route”); never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 3016-3032"},
  AICITYSTRATEGY_NEED_INTERNATIONAL_SEA_TRADE_ROUTE: {"label": "Can start a sea trade route", "on": "On while the civilization has a free trade route slot and this city could start a new sea trade route (to a foreign city, or a food or production route to one of its own cities).", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 2998-3014; CvTradeClasses.cpp 78-215, 2505-2527, 2755-2795, 3367-3399"},
  AICITYSTRATEGY_NO_NEED_INTERNATIONAL_SEA_TRADE_ROUTE: {"label": "Cannot start a sea trade route", "on": "On while the civilization has no free trade route slot, or this city cannot start any new sea trade route (the exact opposite of “Can start a sea trade route”); never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 3016-3032"},
  AICITYSTRATEGY_INTERNATIONAL_TRADE_DESTINATION: {"label": "Foreign trade routes end here", "on": "On while at least 2 international trade routes (between different teams, from anyone) end in this city; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 3034-3045; CvTradeClasses.cpp 752-783"},
  AICITYSTRATEGY_INTERNATIONAL_TRADE_ORIGIN: {"label": "Foreign trade routes start here", "on": "On while at least 2 international trade routes (between different teams) start from this city; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 3047-3058; CvTradeClasses.cpp 717-748"},
  AICITYSTRATEGY_NEED_CULTURE_BUILDING: {"label": "Needs a Great Work building", "on": "On while the civilization knows Drama and Poetry, and the cheapest non-wonder Great Work building this city can still build has a slot type of which the civilization has 2 or fewer empty slots across all its cities; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 3060-3077; CvCultureClasses.cpp 850-861, 4022-4052; CvBuildingClasses.cpp GetNumAvailableGreatWorkSlots"},
  AICITYSTRATEGY_NEED_TOURISM_BUILDING: {"label": "Needs a tourism building", "on": "On while the civilization knows Drama and Poetry and the city’s culture from world wonders, plus culture from natural wonder tiles and improved tiles it works, plus its base tourism, adds up to more than 10; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 3079-3093; CvCultureClasses.cpp 4147-4200, 4816-4920"},
  AICITYSTRATEGY_GOOD_AIRLIFT_CITY: {"label": "Good airlift city", "on": "On while the civilization knows Radar and the city is the capital, is on a different landmass from the capital, or is more than 20 tiles from the capital; never for city-states.", "cite": "CvGameCoreDLL_Expansion2/CvCityStrategyAI.cpp 3095-3115"},
};
/** The strategy tables, by change area. */
export const STRATEGY_AREAS = {
  economicStrategy: { table: 'AIEconomicStrategies', words: ECONOMIC_STRATEGY_WORDS },
  militaryStrategy: { table: 'AIMilitaryStrategies', words: MILITARY_STRATEGY_WORDS },
  cityStrategy: { table: 'AICityStrategies', words: CITY_STRATEGY_WORDS },
} as const satisfies Partial<Record<TweakTarget, { table: string; words: Readonly<Record<string, StrategyWords>> }>>;

export type StrategyArea = keyof typeof STRATEGY_AREAS;

/** Whether a change area is one of the three strategy tables. */
export function isStrategyArea(area: string): area is StrategyArea {
  return area in STRATEGY_AREAS;
}

/** A game strategy's words, or undefined for a Type the game does not have. */
export function strategyWords(area: StrategyArea, type: string): StrategyWords | undefined {
  return (STRATEGY_AREAS[area].words as Readonly<Record<string, StrategyWords>>)[type];
}

/**
 * The note at the top of a change to a game strategy: its test in words, and what its trigger number means. The test
 * itself is the game's code and cannot change; what a change does is what the player leans toward while it is on.
 */
export function strategyNote(area: StrategyArea, type: string): string | undefined {
  const w = strategyWords(area, type);
  if (!w) return undefined;
  const who = area === 'cityStrategy' ? 'a computer player’s city' : 'a computer player';
  // Its first sentence stays in sight; a trigger number of 0, which would stop the game, blocks the export (computerPlayerRules.ts).
  const [first, ...more] = w.on.split(/(?<=\.\)?) (?=[A-Z])/);
  const trigger = w.trigger ? `Its trigger number: ${w.trigger}.` : 'Its test does not read a trigger number.';
  return `When the game switches it on for ${who}: ${first!.charAt(0).toLowerCase()}${first!.slice(1)}\n${[...more, trigger].join(' ')} This test is written in the game’s code; a mod changes what it leans towards while it is on, and when it is checked.`;
}

/**
 * The four victory plans a computer player chooses between (AIGrandStrategies, CvGrandStrategyAI.cpp 269-284): each is
 * tested by its name throughout the computer players' code, so a fifth would be chosen with no victory behind it.
 */
export const GRAND_STRATEGY_LABELS: Readonly<Record<string, string>> = {
  AIGRANDSTRATEGY_CONQUEST: 'Domination victory',
  AIGRANDSTRATEGY_CULTURE: 'Cultural victory',
  AIGRANDSTRATEGY_UNITED_NATIONS: 'Diplomatic victory',
  AIGRANDSTRATEGY_SPACESHIP: 'Science victory',
};

/**
 * The roles a computer player gives its cities (CitySpecializations, CvCitySpecializationAI.cpp): the production roles
 * are matched to the code's list of roles by their order (1080-1098), the rest by their yield and flags.
 */
export const CITY_SPECIALIZATION_LABELS: Readonly<Record<string, string>> = {
  CITYSPECIALIZATION_SETTLER_PUMP: 'Grows and trains settlers (food)',
  CITYSPECIALIZATION_MILITARY_TRAINING: 'Trains the army',
  CITYSPECIALIZATION_EMERGENCY_UNITS: 'Trains units in an emergency',
  CITYSPECIALIZATION_MILITARY_NAVAL: 'Builds the navy',
  CITYSPECIALIZATION_PRODUCTION_WONDER: 'Builds wonders',
  CITYSPECIALIZATION_PRODUCTION_SPACESHIP: 'Builds spaceship parts',
  CITYSPECIALIZATION_COMMERCE: 'Makes gold',
  CITYSPECIALIZATION_SCIENCE: 'Makes science',
  CITYSPECIALIZATION_GENERAL_ECONOMIC: 'A bit of everything',
};

/**
 * The computer players' moves in battle (TacticalMoves): each is a routine of the game's code, found by its name
 * (CvTacticalAI.cpp 259-300, 1708-ff). Named here by what the routine does.
 */
export const TACTICAL_MOVE_LABELS: Readonly<Record<string, string>> = {
  TACTICAL_UNASSIGNED: 'Units with no move yet',
  TACTICAL_MOVE_NONCOMBATANTS_TO_SAFETY: 'Move civilians to safety',
  TACTICAL_CAPTURE_CITY: 'Capture a city',
  TACTICAL_DAMAGE_CITY: 'Damage a city',
  TACTICAL_DESTROY_HIGH_UNIT: 'Destroy an enemy unit, first importance (could take a city, or holds a citadel)',
  TACTICAL_DESTROY_MEDIUM_UNIT: 'Destroy an enemy unit, second importance (can hurt a city, or attacks from range)',
  TACTICAL_DESTROY_LOW_UNIT: 'Destroy any other enemy unit',
  TACTICAL_TO_SAFETY: 'Pull hurt units back to safety',
  TACTICAL_ATTRIT_HIGH_UNIT: 'Wear down an enemy unit, first importance (could take a city, or holds a citadel)',
  TACTICAL_ATTRIT_MEDIUM_UNIT: 'Wear down an enemy unit, second importance (can hurt a city, or attacks from range)',
  TACTICAL_ATTRIT_LOW_UNIT: 'Wear down any other enemy unit',
  TACTICAL_REPOSITION: 'Move idle units to better places',
  TACTICAL_BARBARIAN_CAMP: 'Clear a barbarian camp',
  TACTICAL_PILLAGE: 'Pillage an improvement',
  TACTICAL_SAFE_BOMBARDS: 'Ranged attacks that are safe to make',
  TACTICAL_HEAL: 'Heal hurt units',
  TACTICAL_ANCIENT_RUINS: 'Take ancient ruins',
  TACTICAL_GARRISON_TO_ALLOW_BOMBARD: 'Garrison a city so it can attack',
  TACTICAL_BASTION_ALREADY_THERE: 'Hold a strong point (already there)',
  TACTICAL_GARRISON_ALREADY_THERE: 'Garrison a city (already there)',
  TACTICAL_GUARD_IMPROVEMENT_ALREADY_THERE: 'Guard an improvement (already there)',
  TACTICAL_BASTION_1_TURN: 'Hold a strong point (one turn away)',
  TACTICAL_GARRISON_1_TURN: 'Garrison a city (one turn away)',
  TACTICAL_GUARD_IMPROVEMENT_1_TURN: 'Guard an improvement (one turn away)',
  TACTICAL_AIR_SWEEP: 'Air sweep',
  TACTICAL_AIR_INTERCEPT: 'Set aircraft to intercept',
  TACTICAL_AIR_REBASE: 'Rebase aircraft',
  TACTICAL_POSTURE_WITHDRAW: 'Battle area: withdraw',
  TACTICAL_POSTURE_HEDGEHOG: 'Battle area: dig in around a city',
  TACTICAL_POSTURE_SHORE_BOMBARDMENT: 'Battle area: bombard from the sea',
  TACTICAL_CLOSE_ON_TARGET: 'Battle area: close in on the target',
  TACTICAL_MOVE_OPERATIONS: 'Move armies on their missions',
  TACTICAL_EMERGENCY_PURCHASES: 'Battle area: buy units in an emergency',
  TACTICAL_ATTACK_VERY_HIGH_PRIORITY_CIVILIAN: 'Capture a civilian (very important)',
  TACTICAL_ATTACK_HIGH_PRIORITY_CIVILIAN: 'Capture a civilian (important)',
  TACTICAL_ATTACK_MEDIUM_PRIORITY_CIVILIAN: 'Capture a civilian (somewhat important)',
  TACTICAL_ATTACK_LOW_PRIORITY_CIVILIAN: 'Capture a civilian (least important)',
  TACTICAL_ESCORT_EMBARKED_UNIT: 'Escort an embarked unit',
  TACTICAL_PLUNDER_TRADE_UNIT: 'Plunder a trade unit',
  TACTICAL_PARK_ON_TRADE_ROUTE: 'Guard a trade route',
  TACTICAL_OFFENSIVE_POSTURE_MOVES: 'Battle area: attack as the area calls for',
  TACTICAL_POSTURE_SIT_AND_BOMBARD: 'Attack plan: stay and bombard',
  TACTICAL_POSTURE_ATTRIT_FROM_RANGE: 'Attack plan: wear down from range',
  TACTICAL_POSTURE_EXPLOIT_FLANKS: 'Attack plan: use the flanks',
  TACTICAL_POSTURE_STEAMROLL: 'Attack plan: overrun',
  TACTICAL_POSTURE_SURGICAL_CITY_STRIKE: 'Attack plan: strike the city',
  TACTICAL_POSTURE_COUNTERATTACK: 'Attack plan: counterattack',
  TACTICAL_DEFENSIVE_AIRLIFT: 'Battle area: airlift units in to defend',
  TACTICAL_PILLAGE_CITADEL: 'Pillage a citadel',
  TACTICAL_PILLAGE_RESOURCE: 'Pillage an improved resource',
  TACTICAL_PILLAGE_CITADEL_NEXT_TURN: 'Pillage a citadel next turn',
  TACTICAL_PILLAGE_RESOURCE_NEXT_TURN: 'Pillage an improved resource next turn',
  TACTICAL_PILLAGE_NEXT_TURN: 'Pillage an improvement next turn',
};

/**
 * The battle moves the game's code never takes from the list by their place: the six attack plans are carried out
 * inside “Battle area: attack as the area calls for”, with its place (CvTacticalAI.cpp 1644-1674), and a move for units
 * with no move is no routine at all. Given a place of their own they would run outside any battle area.
 */
export const TACTICAL_MOVES_RUN_BY_ANOTHER: readonly string[] = [
  'TACTICAL_UNASSIGNED',
  'TACTICAL_POSTURE_SIT_AND_BOMBARD',
  'TACTICAL_POSTURE_ATTRIT_FROM_RANGE',
  'TACTICAL_POSTURE_EXPLOIT_FLANKS',
  'TACTICAL_POSTURE_STEAMROLL',
  'TACTICAL_POSTURE_SURGICAL_CITY_STRIKE',
  'TACTICAL_POSTURE_COUNTERATTACK',
];

/** The armies computer players gather for their missions (MultiUnitFormations), in British spelling. */
export const FORMATION_LABELS: Readonly<Record<string, string>> = {
  MUFORMATION_BASIC_CITY_ATTACK_FORCE: 'City strike force',
  MUFORMATION_CITY_STATE_ATTACK_FORCE: 'City-state strike force',
  MUFORMATION_FAST_PILLAGERS: 'Fast pillagers',
  MUFORMATION_ANTI_BARBARIAN_TEAM: 'Barbarian hunters',
  MUFORMATION_RAPID_RESPONSE_FORCE: 'Rapid response force',
  MUFORMATION_CLOSE_CITY_DEFENSE: 'Close city defence',
  MUFORMATION_SETTLER_ESCORT: 'Settler escort',
  MUFORMATION_SMALL_CITY_ATTACK_FORCE: 'Small city strike force',
  MUFORMATION_MERCHANT_ESCORT: 'Merchant escort',
  MUFORMATION_NAVAL_SQUADRON: 'Naval squadron',
  MUFORMATION_COLONIZATION_PARTY: 'Settlers by sea',
  MUFORMATION_QUICK_COLONY_SETTLER: 'Quick settler by sea',
  MUFORMATION_NAVAL_INVASION: 'Invasion by sea',
  MUFORMATION_CITY_STATE_INVASION: 'City-state invasion by sea',
  MUFORMATION_NUKE_ATTACK: 'Nuclear attack',
  MUFORMATION_EARLY_RUSH: 'Early rush',
  MUFORMATION_NAVAL_BOMBARDMENT: 'Naval bombardment',
  MUFORMATION_PURE_NAVAL_CITY_ATTACK: 'City strike by sea only',
  MUFORMATION_BIGGER_CITY_ATTACK_FORCE: 'Big city strike force',
  MUFORMATION_CONCERT_TOUR: 'Concert tour',
};

/** The places of a unit in an army (MultiUnitPositions): names the army code compares (CvArmyAI.cpp 463). */
export const POSITION_LABELS: Readonly<Record<string, string>> = {
  MUPOSITION_FRONT_LINE: 'Front line',
  MUPOSITION_BOMBARD: 'Behind the front, attacking from range',
  MUPOSITION_CIVILIAN_SUPPORT: 'Civilian it protects',
  MUPOSITION_NAVAL_ESCORT: 'Escorting at sea',
};

/** Columns of the computer players' tables no box offers, each with the game's reason (a new item and a change alike). */
export const TACTICAL_MOVES_HIDDEN: readonly { column: string; reason: string }[] = [
    {
      column: 'DominanceZoneMove',
      reason:
        /* CvTacticalAI.cpp 1608-1674 */ 'Whether the move is made in each battle area in turn: the game’s code matches only its own area moves by name there, so switching it on for another move stops that move, and off for an area move runs it outside any area.',
    },
    { column: 'OffenseFlavorWeight', reason: /* CvTacticalAI.cpp 59 */ 'The game reads it but nothing uses it.' },
    { column: 'DefenseFlavorWeight', reason: /* CvTacticalAI.cpp 60 */ 'The game reads it but nothing uses it.' },
  ];
export const CITY_SPECIALIZATIONS_HIDDEN: readonly { column: string; reason: string }[] = [
    {
      column: 'YieldType',
      reason:
        /* CvCitySpecializationAI.cpp 1080-1098 */ 'Which yield the role is for: the game’s code matches the production roles to its own list of roles by their order among production roles, so another yield would give the roles after it the wrong meaning.',
    },
    { column: 'Subtype', reason: /* CvCitySpecializationAI.cpp 52 */ 'The game reads it but never uses it.' },
    { column: 'IsWonder', reason: /* CvCitySpecializationAI.cpp 1045-1059 */ 'Marks the role that builds wonders. The game takes the first role marked, and its place among the production roles matters too, so it keeps the game’s.' },
    { column: 'IsDefault', reason: /* CvCitySpecializationAI.cpp 1062-1077 */ 'The role every city without one has: the game takes the first role with it.' },
  ];
export const FORMATIONS_HIDDEN: readonly { column: string; reason: string }[] = [
    { column: 'Description', reason: 'A name of the game’s code, not a text: no screen shows it.' },
    { column: 'Name', reason: /* CvInfos.cpp 1526-1557 */ 'The game reads it but nothing uses it.' },
  ];
export const SPECIAL_UNITS_HIDDEN: readonly { column: string; reason: string }[] = [{ column: 'Description', reason: 'No screen and none of the game’s code shows it.' }];
