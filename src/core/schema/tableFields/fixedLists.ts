/**
 * The words of the columns of the game's fixed lists and setup tables that a change to the game's own edits: the yields, the map sizes, the game options and the timer of timed turns. Part of the one
 * word source for the tables only a change edits (./changeOnly.ts spreads them in): where each box sits is the change
 * area's (src/core/schema/tweaks.ts).
 *
 * Behaviour stated here is read from the game's code
 * (docs/reference/game-code/setup-lists-and-strategies.md, and its "What 5CAM offers: fixed lists, map and setup" section); every value a hint cites is in {@link CITED}.
 */

import type { CitedValue, ColumnWordSpecs } from './types';
import { n, f } from './build';
import { WORDS } from '../../vocabulary';
import { RESEARCH_LIMIT_WHY } from '../gameLimits';

export const FIXED_LIST_WORDS: Readonly<Record<string, ColumnWordSpecs>> = {
  // The yields (CvPlot::calculateNatureYield, CvPlot::calculateYield, CvCity::getBaseYieldRateModifier).
  Yields: {
    numbers: [
      n('HillsChange', 'Extra on every hills tile', 'Added to this yield on every hills tile, for every player.\nA forest on the hill replaces the land’s yield with its own, this included; a jungle adds to it. No yield in the game has any.'),
      n(
        'MountainChange',
        'Extra on a natural wonder on a mountain',
        'Changes nothing unless a natural wonder’s “Its yields replace the land’s” is No.\nMountains make nothing, and every natural wonder of the game replaces the tile’s yield. No yield in the game has any.'
      ),
      n('LakeChange', 'Extra on every lake tile', 'Added to this yield on every lake tile, for every player. Food: 1.'),
      n('CityChange', 'Extra on every city’s own tile', 'Added to this yield on the tile each city stands on, for every player. No yield in the game has any.'),
      n(
        'PopulationChangeOffset',
        'Citizens added before the count below',
        'Used only with “One more for every this many citizens”.\nThe city’s tile gets (citizens + this) ÷ that number, the fraction dropped (towards zero, so a negative result is cut up to the whole number nearer 0). No yield in the game has any.'
      ),
      {
        ...n(
          'PopulationChangeDivisor',
          'One more for every this many citizens',
          'For the tile the city stands on. 0: none.\nThe number above is added to the citizens first. No yield in the game has any.',
          0
        ),
        limitWhy: 'the game skips it at 0, and a negative count would take this yield away as the city grows',
      },
      {
        ...n('MinCity', 'A city’s own tile makes at least', 'For the tile the city stands on, whatever the land. Food: 2, production: 1.\nIt is a floor: a lower number takes nothing away from a tile that makes more.', 0),
        limitWhy: 'it is a floor, and no tile makes less than nothing',
      },
      n(
        'GoldenAgeYield',
        'In a golden age, extra on tiles that make some',
        'For tiles that already make at least the number below. Gold: 1.'
      ),
      {
        ...n(
          'GoldenAgeYieldThreshold',
          'In a golden age, only on tiles making at least',
          'For the golden-age extra above. 0: every tile. Gold: 1.\nWith 0, even tiles that make none get the extra.',
          0
        ),
        warnAt: [{ value: 0, why: 'every tile counts, even one that makes none of this yield, so with an extra above every worked tile gets it' }],
      },
      n('GoldenAgeYieldMod', 'In a golden age, more in every city (%)', 'Every city makes this much more. Only for food, production, gold and science. Production: 20.\nThe game adds up culture and faith on their own and never applies it to them.'),
    ],
  },
  // The unit panel's buttons (Missions, Automates) take the screen controls' words (./changeOnly.ts, actionWords).
  // The map sizes (CvWorldInfo; setup-lists-and-strategies.md 15.1).
  Worlds: {
    numbers: [
      {
        ...n('DefaultPlayers', 'Civilizations the setup suggests', 'How many the setup screens start with; players can change it. Duel: 2, Standard: 8, Huge: 12.', 1),
        max: 22,
        limitWhy: 'a game holds at most 22 civilizations',
      },
      {
        ...n('DefaultMinorCivs', 'City-states the setup suggests', 'Players can change it at setup. Duel: 4, Standard: 16, Huge: 24.', 0),
        max: 41,
        limitWhy: 'a game holds at most 41 city-states',
      },
      {
        ...n(
          'MaxActiveReligions',
          'Religions that can be founded',
          'Never more than there are religions: 13, and this mod’s own. Duel: 2, Standard: 5, Huge: 7.\nIt also limits how many pantheons can be founded once a religion is enhanced. A new religion of this mod does not raise it.',
          1
        ),
        limitWhy: 'computer players divide by it when they choose beliefs, so with 0 the game would stop working',
      },
      { ...n('ResearchPercent', 'Technology cost (%)', 'Every technology costs this percentage on this map size. Duel: 100, Standard: 110, Huge: 130.', 1), max: 500, limitWhy: RESEARCH_LIMIT_WHY },
      n(
        'NumCitiesUnhappinessPercent',
        'Unhappiness from the number of cities (%)',
        'How much of the usual unhappiness each city adds just by existing. Duel to Standard: 100, Large: 80, Huge: 60.',
        0
      ),
      n(
        'NumCitiesPolicyCostMod',
        'Policy cost added for each city (%)',
        'Each city after the first (not counting puppets) makes every social policy this much dearer.\nThe game reads whole numbers: Large’s 7.5 counts as 7. Duel to Standard: 10, Huge: 5.',
        0
      ),
      {
        ...n(
        'NumCitiesTechCostMod',
        'Technology cost added for each city (%)',
        'Each city, puppet cities too, makes every technology this much dearer.\nThe game reads whole numbers: Large’s 3.75 counts as 3, Huge’s 2.5 as 2. Duel to Standard: 5.',
        0
        ),
        max: 25,
        limitWhy: RESEARCH_LIMIT_WHY,
      },
      {
        ...n(
          'FogTilesPerBarbarianCamp',
          'Unseen tiles for each barbarian camp',
          'Lower: more camps. 0: no new camps. Duel: 13, Standard: 27, Huge: 35.\nUnseen means that nobody can see them. The game aims for one camp for every this many.',
          0
        ),
        warnAt: [{ value: 0, why: 'no new barbarian camps appear in a game on this map size' }],
      },
      {
        ...n(
          'GridWidth',
          'Map width (tiles)',
          'Only for some map scripts, such as Continents and Pangaea. Duel: 40, Standard: 80, Huge: 128.\nThey are the scripts that use the size’s own grid: Archipelago, Continents, Fractal, Pangaea, Small Continents and Tiny Islands. The other twelve, Terra among them, set their own. The map scripts and the computer players were made for the game’s sizes, and a bigger map costs memory and time each turn.',
          1
        ),
        limitWhy: 'a map has at least one tile',
      },
      {
        ...n('GridHeight', 'Map height (tiles)', 'How tall the map is, for the same six map scripts as the width. Duel: 24, Standard: 52, Huge: 80.', 1),
        limitWhy: 'a map has at least one tile',
      },
      n(
        'FeatureGrainChange',
        'Forest and jungle clumping',
        'Higher: smaller, more scattered patches. Duel: -1, Standard: 0, Huge: 1.\nIt is for the map scripts that lay forest and jungle. Tiny: -1, Small: 0, Large: 1.'
      ),
      n(
        'TargetNumCities',
        'City sites planned on a ready-made map',
        'Only on ready-made maps without starting places. Duel: 4, Standard: 5, Huge: 6.\nSuch a map comes from World Builder. It is how many cities the game plans room for when it places each player; the map scripts place players themselves.',
        0
      ),
      n(
        'EstimatedNumCities',
        'Cities computer players expect in a game',
        'Higher: taking a city counts as more warmongering. Duel: 13, Standard: 52, Huge: 132.\nThe game divides it by the cities there really are: with fewer cities on the map than this, taking one counts for more.',
        1
      ),
      n(
        'BuildingClassPrereqModifier',
        'More of a building needed first (%)',
        'Changes nothing unless a building of the mod needs a number of another building first.\nIt raises that number by this percentage, but not for a building needed “in every city”. Duel: 0, Standard: 50, Huge: 100.'
      ),
      // CvInternalGameCoreUtils.cpp 63-70 reads it for a policy's draft limit, but CvCity.cpp 1846-1848 is the only way to a
      // draft (TASK_CONSCRIPT), and nothing in the game sends it.
      {
        ...n(
          'MaxConscriptModifier',
          `More units from conscription (%) ${WORDS.noEffectTag}`,
          'Only for a policy that lets cities draft units: how many more or fewer it allows.\nNothing in the game ever orders a draft: there is no draft button and computer players never draft; only a script of your own can. Duel: -50, Standard: 25, Huge: 75.'
        ),
        noEffect: 'nothing in the game ever orders a draft (no draft button, and computer players never draft); only a script can',
      },
    ],
  },
  // The game options (AdvancedSetup.lua 166-186, MPGameOptions.lua 1035-1060, CvPreGame.cpp 975-994).
  GameOptions: {
    flags: [
      f(
        'Visible',
        'Shown at game setup',
        'No: the game hides it, but runs it when ticked. Showing a hidden one: not tried in a game yet.\nThe hidden ones include No science, No happiness and Always war; showing one lets players tick it.'
      ),
      f(
        'Default',
        'Ticked when a game starts',
        'Ticked at setup until a player changes it, even when it is not shown there.\nA choice a player made in an earlier game wins. It is also on in a game started without choosing options, as a quick start does, so it can turn an option on even when it is not shown. Only Simultaneous turns is ticked in the game.'
      ),
      f('SupportsSinglePlayer', 'Offered in single-player and hot-seat games', 'Most options are; the multiplayer turn settings are not.'),
      f('SupportsMultiplayer', 'Offered in multiplayer games', 'Whether multiplayer setup lists it. Most options are; New random seed when a game is loaded is not.'),
    ],
  },
  // Timed turns in multiplayer (CvGame::getMaxTurnLen, CvGame.cpp 4575-4617; the row CvPreGame.cpp 1931 names, which the
  // engine's setTurnTimer may change: unconfirmed until G311).
  TurnTimers: {
    numbers: [
      n(
        'BaseTime',
        'Seconds for every turn',
        'Only in multiplayer, if the game uses this timer and no time was typed at setup. Not tried in a game yet.\nThe extra seconds below are added. 25 in the game.',
        0
      ),
      n('CityResource', 'Extra seconds for each city', 'By the player with the most cities. Its effect: not tried in a game yet.\nThe seconds count for every turn, for all players. 9 in the game.', 0),
      n('UnitResource', 'Extra seconds for each unit', 'By the player with the most units. Its effect: not tried in a game yet.\nThe seconds count for every turn, for all players. 3 in the game.', 0),
    ],
  },
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts): `shown` is the words each stands in, so a figure is tied to its row. */
export const CITED: CitedValue[] = [
  // Yields.
  { table: 'Yields', type: 'YIELD_FOOD', column: 'LakeChange', value: 1, hint: 'column:Yields.LakeChange', shown: 'Food: 1' },
  { table: 'Yields', type: 'YIELD_FOOD', column: 'MinCity', value: 2, hint: 'column:Yields.MinCity', shown: 'Food: 2' },
  { table: 'Yields', type: 'YIELD_PRODUCTION', column: 'MinCity', value: 1, hint: 'column:Yields.MinCity', shown: 'production: 1' },
  { table: 'Yields', type: 'YIELD_GOLD', column: 'GoldenAgeYield', value: 1, hint: 'column:Yields.GoldenAgeYield', shown: 'Gold: 1' },
  { table: 'Yields', type: 'YIELD_GOLD', column: 'GoldenAgeYieldThreshold', value: 1, hint: 'column:Yields.GoldenAgeYieldThreshold', shown: 'Gold: 1' },
  { table: 'Yields', type: 'YIELD_PRODUCTION', column: 'GoldenAgeYieldMod', value: 20, hint: 'column:Yields.GoldenAgeYieldMod', shown: 'Production: 20' },
  { table: 'Yields', type: 'YIELD_FOOD', column: 'HillsChange', value: 0, hint: 'column:Yields.HillsChange', shown: 'No yield in the game has any' },
  { table: 'Yields', type: 'YIELD_FOOD', column: 'CityChange', value: 0, hint: 'column:Yields.CityChange', shown: 'No yield in the game has any' },
  { table: 'Features', type: 'FEATURE_FOREST', column: 'YieldNotAdditive', value: 1, hint: 'column:Yields.HillsChange', shown: 'A forest on the hill replaces the land’s yield' },
  { table: 'Features', type: 'FEATURE_JUNGLE', column: 'YieldNotAdditive', value: 0, hint: 'column:Yields.HillsChange', shown: 'a jungle adds to it' },
  // The unit panel's buttons.
  { table: 'Missions', type: 'MISSION_FORTIFY', column: 'Sound', value: 1, hint: 'column:Missions.Sound', shown: 'Fortify: Yes' },
  // Map sizes: each figure with the size it is for.
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'DefaultPlayers', value: 2, hint: 'column:Worlds.DefaultPlayers', shown: 'Duel: 2' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'DefaultPlayers', value: 8, hint: 'column:Worlds.DefaultPlayers', shown: 'Standard: 8' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'DefaultPlayers', value: 12, hint: 'column:Worlds.DefaultPlayers', shown: 'Huge: 12' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'DefaultMinorCivs', value: 4, hint: 'column:Worlds.DefaultMinorCivs', shown: 'Duel: 4' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'DefaultMinorCivs', value: 16, hint: 'column:Worlds.DefaultMinorCivs', shown: 'Standard: 16' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'DefaultMinorCivs', value: 24, hint: 'column:Worlds.DefaultMinorCivs', shown: 'Huge: 24' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'MaxActiveReligions', value: 2, hint: 'column:Worlds.MaxActiveReligions', shown: 'Duel: 2' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'MaxActiveReligions', value: 5, hint: 'column:Worlds.MaxActiveReligions', shown: 'Standard: 5' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'MaxActiveReligions', value: 7, hint: 'column:Worlds.MaxActiveReligions', shown: 'Huge: 7' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'ResearchPercent', value: 100, hint: 'column:Worlds.ResearchPercent', shown: 'Duel: 100' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'ResearchPercent', value: 110, hint: 'column:Worlds.ResearchPercent', shown: 'Standard: 110' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'ResearchPercent', value: 130, hint: 'column:Worlds.ResearchPercent', shown: 'Huge: 130' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'NumCitiesUnhappinessPercent', value: 100, hint: 'column:Worlds.NumCitiesUnhappinessPercent', shown: 'Duel to Standard: 100' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'NumCitiesUnhappinessPercent', value: 100, hint: 'column:Worlds.NumCitiesUnhappinessPercent', shown: 'Duel to Standard: 100' },
  { table: 'Worlds', type: 'WORLDSIZE_LARGE', column: 'NumCitiesUnhappinessPercent', value: 80, hint: 'column:Worlds.NumCitiesUnhappinessPercent', shown: 'Large: 80' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'NumCitiesUnhappinessPercent', value: 60, hint: 'column:Worlds.NumCitiesUnhappinessPercent', shown: 'Huge: 60' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'NumCitiesPolicyCostMod', value: 10, hint: 'column:Worlds.NumCitiesPolicyCostMod', shown: 'Duel to Standard: 10' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'NumCitiesPolicyCostMod', value: 10, hint: 'column:Worlds.NumCitiesPolicyCostMod', shown: 'Duel to Standard: 10' },
  { table: 'Worlds', type: 'WORLDSIZE_LARGE', column: 'NumCitiesPolicyCostMod', value: '7.5', hint: 'column:Worlds.NumCitiesPolicyCostMod', shown: 'Large’s 7.5' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'NumCitiesPolicyCostMod', value: 5, hint: 'column:Worlds.NumCitiesPolicyCostMod', shown: 'Huge: 5' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'NumCitiesTechCostMod', value: 5, hint: 'column:Worlds.NumCitiesTechCostMod', shown: 'Duel to Standard: 5' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'NumCitiesTechCostMod', value: 5, hint: 'column:Worlds.NumCitiesTechCostMod', shown: 'Duel to Standard: 5' },
  { table: 'Worlds', type: 'WORLDSIZE_LARGE', column: 'NumCitiesTechCostMod', value: '3.75', hint: 'column:Worlds.NumCitiesTechCostMod', shown: 'Large’s 3.75' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'NumCitiesTechCostMod', value: '2.5', hint: 'column:Worlds.NumCitiesTechCostMod', shown: 'Huge’s 2.5' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'FogTilesPerBarbarianCamp', value: 13, hint: 'column:Worlds.FogTilesPerBarbarianCamp', shown: 'Duel: 13' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'FogTilesPerBarbarianCamp', value: 27, hint: 'column:Worlds.FogTilesPerBarbarianCamp', shown: 'Standard: 27' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'FogTilesPerBarbarianCamp', value: 35, hint: 'column:Worlds.FogTilesPerBarbarianCamp', shown: 'Huge: 35' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'GridWidth', value: 40, hint: 'column:Worlds.GridWidth', shown: 'Duel: 40' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'GridWidth', value: 80, hint: 'column:Worlds.GridWidth', shown: 'Standard: 80' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'GridWidth', value: 128, hint: 'column:Worlds.GridWidth', shown: 'Huge: 128' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'GridHeight', value: 24, hint: 'column:Worlds.GridHeight', shown: 'Duel: 24' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'GridHeight', value: 52, hint: 'column:Worlds.GridHeight', shown: 'Standard: 52' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'GridHeight', value: 80, hint: 'column:Worlds.GridHeight', shown: 'Huge: 80' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'FeatureGrainChange', value: -1, hint: 'column:Worlds.FeatureGrainChange', shown: 'Duel: -1' },
  { table: 'Worlds', type: 'WORLDSIZE_TINY', column: 'FeatureGrainChange', value: -1, hint: 'column:Worlds.FeatureGrainChange', shown: 'Tiny: -1' },
  { table: 'Worlds', type: 'WORLDSIZE_SMALL', column: 'FeatureGrainChange', value: 0, hint: 'column:Worlds.FeatureGrainChange', shown: 'Small: 0' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'FeatureGrainChange', value: 0, hint: 'column:Worlds.FeatureGrainChange', shown: 'Standard: 0' },
  { table: 'Worlds', type: 'WORLDSIZE_LARGE', column: 'FeatureGrainChange', value: 1, hint: 'column:Worlds.FeatureGrainChange', shown: 'Large: 1' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'FeatureGrainChange', value: 1, hint: 'column:Worlds.FeatureGrainChange', shown: 'Huge: 1' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'TargetNumCities', value: 4, hint: 'column:Worlds.TargetNumCities', shown: 'Duel: 4' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'TargetNumCities', value: 5, hint: 'column:Worlds.TargetNumCities', shown: 'Standard: 5' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'TargetNumCities', value: 6, hint: 'column:Worlds.TargetNumCities', shown: 'Huge: 6' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'EstimatedNumCities', value: 13, hint: 'column:Worlds.EstimatedNumCities', shown: 'Duel: 13' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'EstimatedNumCities', value: 52, hint: 'column:Worlds.EstimatedNumCities', shown: 'Standard: 52' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'EstimatedNumCities', value: 132, hint: 'column:Worlds.EstimatedNumCities', shown: 'Huge: 132' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'BuildingClassPrereqModifier', value: 0, hint: 'column:Worlds.BuildingClassPrereqModifier', shown: 'Duel: 0' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'BuildingClassPrereqModifier', value: 50, hint: 'column:Worlds.BuildingClassPrereqModifier', shown: 'Standard: 50' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'BuildingClassPrereqModifier', value: 100, hint: 'column:Worlds.BuildingClassPrereqModifier', shown: 'Huge: 100' },
  { table: 'Worlds', type: 'WORLDSIZE_DUEL', column: 'MaxConscriptModifier', value: -50, hint: 'column:Worlds.MaxConscriptModifier', shown: 'Duel: -50' },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'MaxConscriptModifier', value: 25, hint: 'column:Worlds.MaxConscriptModifier', shown: 'Standard: 25' },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'MaxConscriptModifier', value: 75, hint: 'column:Worlds.MaxConscriptModifier', shown: 'Huge: 75' },
  // Game options and the turn timer.
  { table: 'GameOptions', type: 'GAMEOPTION_SIMULTANEOUS_TURNS', column: 'Default', value: 1, hint: 'column:GameOptions.Default', shown: 'Only Simultaneous turns is ticked' },
  { table: 'GameOptions', type: 'GAMEOPTION_NO_SCIENCE', column: 'Visible', value: 0, hint: 'column:GameOptions.Visible', shown: 'No science' },
  { table: 'GameOptions', type: 'GAMEOPTION_NO_HAPPINESS', column: 'Visible', value: 0, hint: 'column:GameOptions.Visible', shown: 'No happiness' },
  { table: 'GameOptions', type: 'GAMEOPTION_ALWAYS_WAR', column: 'Visible', value: 0, hint: 'column:GameOptions.Visible', shown: 'Always war' },
  { table: 'GameOptions', type: 'GAMEOPTION_NEW_RANDOM_SEED', column: 'SupportsMultiplayer', value: 0, hint: 'column:GameOptions.SupportsMultiplayer', shown: 'New random seed when a game is loaded is not' },
  { table: 'GameOptions', type: 'GAMEOPTION_SIMULTANEOUS_TURNS', column: 'SupportsSinglePlayer', value: 0, hint: 'column:GameOptions.SupportsSinglePlayer', shown: 'the multiplayer turn settings are not' },
  { table: 'TurnTimers', type: 'TURNTIMER_FAST', column: 'BaseTime', value: 25, hint: 'column:TurnTimers.BaseTime', shown: '25 in the game' },
  { table: 'TurnTimers', type: 'TURNTIMER_FAST', column: 'CityResource', value: 9, hint: 'column:TurnTimers.CityResource', shown: '9 in the game' },
  { table: 'TurnTimers', type: 'TURNTIMER_FAST', column: 'UnitResource', value: 3, hint: 'column:TurnTimers.UnitResource', shown: '3 in the game' },
];
