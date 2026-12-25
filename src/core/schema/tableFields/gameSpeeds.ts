/**
 * The GameSpeeds table's friendly fields: every column not in `featured`, placed in a group.
 * Three tabs (Basics, Costs, Timing). The six pacing percents (`pace`) show on Basics, after
 * "Overall speed" and "Game length" (src/renderer/src/editors/cloned/gameSpeed.tsx). Every
 * example a hint gives is in CITED.
 */

import { RARELY_USED, TAB_NAMES, WORDS } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { n } from './build';

/** The editor's tab ids, in order. */
const SPEED_TABS = { basics: 'basics', costs: 'costs', timing: 'timing' } as const;

/**
 * The percents the game's speeds scale together (Marathon 300, Epic 150,
 * Standard 100, Quick 67 in every one): what "Overall speed" sets.
 * tests/techs-eras-cloned-core.test.ts checks the list against the CSV.
 * UnitDiscoverPercent also scales with them in the game's data but the game
 * never reads it (its words carry `noEffect`), so "Overall speed" leaves it.
 */
export const OVERALL_SPEED_COLUMNS = [
  'GrowthPercent', 'TrainPercent', 'ConstructPercent', 'CreatePercent', 'ResearchPercent', 'GoldPercent', 'BuildPercent',
  'ImprovementPercent', 'GreatPeoplePercent', 'CulturePercent', 'FaithPercent', 'FeatureProductionPercent',
  'UnitHurryPercent', 'UnitTradePercent', 'VictoryDelayPercent', 'MinorCivElectionFreqMod', 'OpinionDurationPercent', 'LeaguePercent',
];

export const GAME_SPEEDS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Help', 'IconAtlas', 'PortraitIndex'],
  tabs: [
    { id: SPEED_TABS.basics, label: TAB_NAMES.basics },
    { id: SPEED_TABS.costs, label: 'Costs' },
    { id: SPEED_TABS.timing, label: 'Timing' },
  ],
  groups: [
    {
      id: 'pace',
      label: 'Pacing',
      tab: SPEED_TABS.basics,
      fold: 'open',
      numbers: [
        n('GrowthPercent', 'City growth cost (%)', /* game test G502 */ '100 is Standard. Higher means slower and dearer.\nMarathon 300, Epic 150, Quick 67. It also places the speed on the Set Up Game speed screen, smallest first.', 0),
        // CvPlayer.cpp 7626 (units); CvGame.cpp 5739 (Faith prices), CvReligionClasses.cpp 286, 700, 2215 (pantheon, prophet); CvPlayer.cpp 1276, 1285 (start); CvUnit.cpp 3252 (disbanding)
        n('TrainPercent', 'Unit cost (%)', 'The production cost of units. 100 is Standard. Higher means slower and dearer.\nIt also scales every faith price, the faith a pantheon and each Great Prophet needs, the gold and culture a player starts with, and the gold for disbanding a unit. Marathon 300, Epic 150, Quick 67.', 0),
        n('ConstructPercent', 'Building cost (%)', '100 is Standard. Higher means slower and dearer. Marathon 300, Epic 150, Quick 67.', 0),
        n('ResearchPercent', 'Research cost (%)', '100 is Standard. Higher means slower and dearer. Marathon 300, Epic 150, Quick 67.', 0),
        // CvPolicyClasses.cpp 2813, CvCity.cpp 7473 (costs); CvPlayer.cpp 5930, CvUnit.cpp 8211, 8300, CvCultureClasses.cpp 1847, 2045, 3086 (gains)
        n('CulturePercent', 'Culture cost (%)', 'For policies and new tiles, and culture from ruins. Standard 100, Marathon 300, Quick 67.\nHigher means slower and dearer, but gains grow too: culture from ancient ruins, from a Great Writer and from an artifact, and the tourism of a Great Musician’s concert. Epic 150.', 0),
        n('GoldenAgePercent', 'Golden age length (%)', '100 is Standard. Marathon 200, Quick 80.', 0),
      ],
    },
    {
      id: 'costs',
      label: 'Other costs and times',
      tab: SPEED_TABS.costs,
      fold: 'open',
      intro: '100 is Standard. Marathon 300, Epic 150, Quick 67 unless the box says otherwise.\nEach box says what a higher number does: for most, slower and dearer.',
      numbers: [
        n('CreatePercent', 'Project cost (%)', 'Scales the production cost of projects such as the Manhattan Project and the Apollo Program.', 0),
        n('BuildPercent', 'Tile improvement build time (%)', 'Scales how many turns Workers take to build improvements and roads and to clear forests and jungle.', 0),
        n('ImprovementPercent', 'Improvement upgrade time (%)', 'Changes nothing in the game as it is: no improvement grows and no Worker job costs gold.\nIt scales the time an improvement takes to grow into another, and the gold price of Worker jobs.', 0),
        n('GreatPeoplePercent', 'Great Person cost (%)', 'Scales the points needed for a Great Person and the golden age points needed.\nGreat General and Great Admiral points scale by this box divided by Unit cost. It also stretches some city-state timers, such as how long quests last.', 0),
        n('FaithPercent', 'Faith from ancient ruins (%)', 'The only thing it scales is the faith an ancient ruin gives; faith prices do not use it.', 0),
        n('GoldPercent', 'Gold cost (%)', 'Tiles, research agreements and buying out city-states, not units or buildings.\nIt scales the gold from clearing a barbarian camp too.', 0),
        n('FeatureProductionPercent', 'Production from clearing forests and jungle (%)', 'Scales the production a city gets when a forest or jungle near it is cleared.', 0),
        { ...n('UnitDiscoverPercent', `Great Scientist science (%) ${WORDS.noEffectTag}`, 'The game never uses it: a Great Scientist’s science follows Research cost instead.', 0), noEffect: 'the game never uses it; a Great Scientist’s science follows Research cost' },
        n('UnitTradePercent', 'Great Merchant trade mission gold (%)', 'Scales the gold a trade mission to a city-state gives, such as a Great Merchant’s.', 0),
        n('HurryPercent', 'Gold purchase cost (%)', 'For units, buildings and projects, on top of “Unit cost” and “Building cost”.\nThose two already raise the price. 100 on every speed of the game.', 0), // CvCity.cpp 4771-4799
        n('BarbPercent', 'Turns between barbarian units leaving a camp (%)', 'Higher: barbarians come less often. Marathon 400, Quick 67.\nWithout this the wait is 8 to 12 turns, halved with Raging Barbarians, a turn shorter for each unit the camp has sent (up to 3), plus the difficulty’s delay. Epic 150.', 0), // CvBarbarians.cpp 89-128 (DoCampActivationNotice); also handed to the game's program (CvDllGameSpeedInfo.cpp 90-93), whose use is not in the code read
      ],
    },
    {
      id: 'rarely',
      label: RARELY_USED,
      tab: SPEED_TABS.costs,
      numbers: [
        // CvUnit.cpp 7356-7366 (getMaxHurryProduction) is its only reader; only UNIT_ENGINEER has a hurry (Units.csv BaseHurry 300, HurryMultiplier 30).
        n('UnitHurryPercent', 'Great Engineer hurry (%)', 'How much production a Great Engineer adds. Marathon 300, Quick 67.\nAny unit with a hurry counts, when it hurries production in a city. Nothing else uses it.', 0),
        // CvTreasury.cpp 673-712: CalculateInflationRate reads both, and its only caller (CalculateInflatedCosts, 715-724) has the call commented out.
        { ...n('InflationPercent', `Inflation (%) ${WORDS.noEffectTag}`, 'The game never uses it: gold upkeep has no inflation in Brave New World. Marathon 10, Quick 45.', 0), noEffect: 'the game never uses it; gold upkeep has no inflation in Brave New World' },
        { ...n('InflationOffset', `Inflation offset (turns) ${WORDS.noEffectTag}`, 'The game never uses it: gold upkeep has no inflation in Brave New World. Marathon -270, Quick -60.'), noEffect: 'the game never uses it; gold upkeep has no inflation in Brave New World' },
      ],
    },
    {
      id: 'timing',
      label: 'Deals and diplomacy',
      tab: SPEED_TABS.timing,
      fold: 'open',
      numbers: [
        n('DealDuration', 'Trade deal length (turns)', 'Standard 30, Marathon 90.', 0),
        n('PeaceDealDuration', 'Peace treaty length (turns)', 'Standard 10, Marathon 30.', 0),
        n('RelationshipDuration', 'How long friendships and denouncements last (turns)', 'Standard 50, Marathon 150.', 0),
        n('OpinionDurationPercent', 'How long leaders hold broken promises against you (%)', 'Higher is longer. Standard 100, Marathon 300. It is also how long such promises bind.\nThese are promises about settling or buying land near them, broken or refused, and a war on a friend. Their other grudges do not follow it.', 0),
        n('VictoryDelayPercent', 'Place in the Advanced Setup list', /* game test G502; CvGame.cpp 4039-4042, asked only by a method no screen calls; AdvancedSetup.lua 520 */ 'Smallest first. Standard 100, Marathon 300.\nSo a speed can sit in another place there than on the Set Up Game speed screen. It changes nothing else: no victory has a delay.', 0),
        n('SpyRatePercent', 'How fast spies steal technologies (%)', 'Higher is faster. Standard 100, Quick 50. A spy’s travelling, surveillance, elections and coups do not follow it.', 0),
        {
          // Below 0 it eats a city's pressure away; once the total is above 0 but below its number of citizens the game
          // divides by total / citizens = 0 (CvReligionClasses.cpp 3500-3534; added at 1695, 2922, 3271).
          ...n('ReligiousPressureAdjacentCity', 'Religious pressure on nearby cities', 'Higher spreads religion faster. Standard 60, Quick 90.', 0),
          limitWhy: 'below 0 it wears away the pressure in a city until the game divides by 0 and stops working',
        },
        n('LeaguePercent', 'World Congress pacing (%)', 'Higher is slower. Standard 100, Marathon 300.\nIt scales the turns between World Congress sessions, and the turns a diplomat needs to settle in.', 0),
        n('GoldGiftMod', 'Value of gold gifts to city-states (%)', 'How much influence a gift brings, how fast it fades, and the gold of a tribute. Standard 100, Marathon 67.'),
        n('MinorCivElectionFreqMod', 'Time between city-state elections (%)', 'Standard 100, Marathon 300.'),
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'GrowthPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'GrowthPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'GrowthPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'GrowthPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'TrainPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'TrainPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'TrainPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'TrainPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'ConstructPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'ConstructPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'ConstructPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'ConstructPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'ResearchPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'ResearchPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'ResearchPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'ResearchPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'CulturePercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'CulturePercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'CulturePercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'CulturePercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'GoldenAgePercent', value: 200 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'GoldenAgePercent', value: 80 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'CreatePercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'CreatePercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'CreatePercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'CreatePercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'BuildPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'BuildPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'BuildPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'BuildPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'ImprovementPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'ImprovementPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'ImprovementPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'ImprovementPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'GreatPeoplePercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'GreatPeoplePercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'GreatPeoplePercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'GreatPeoplePercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'FaithPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'FaithPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'FaithPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'FaithPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'GoldPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'GoldPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'GoldPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'GoldPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'FeatureProductionPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'FeatureProductionPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'FeatureProductionPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'FeatureProductionPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'UnitDiscoverPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'UnitDiscoverPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'UnitDiscoverPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'UnitDiscoverPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'UnitTradePercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'UnitTradePercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'UnitTradePercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'UnitTradePercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'HurryPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'HurryPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'BarbPercent', value: 400 },
  { table: 'GameSpeeds', type: 'GAMESPEED_EPIC', column: 'BarbPercent', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'BarbPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'UnitHurryPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'UnitHurryPercent', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'InflationPercent', value: 10 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'InflationPercent', value: 45 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'InflationOffset', value: -270 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'InflationOffset', value: -60 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'DealDuration', value: 30 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'DealDuration', value: 90 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'PeaceDealDuration', value: 10 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'PeaceDealDuration', value: 30 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'RelationshipDuration', value: 50 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'RelationshipDuration', value: 150 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'OpinionDurationPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'OpinionDurationPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'VictoryDelayPercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'VictoryDelayPercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'SpyRatePercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'SpyRatePercent', value: 50 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'ReligiousPressureAdjacentCity', value: 60 },
  { table: 'GameSpeeds', type: 'GAMESPEED_QUICK', column: 'ReligiousPressureAdjacentCity', value: 90 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'LeaguePercent', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'LeaguePercent', value: 300 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'GoldGiftMod', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'GoldGiftMod', value: 67 },
  { table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column: 'MinorCivElectionFreqMod', value: 100 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'MinorCivElectionFreqMod', value: 300 },
];
