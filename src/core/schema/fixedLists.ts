/**
 * The traps of a change to the game's fixed lists and setup tables: a yield's
 * citizens count, a game option no setup lists, a turn timer that gives no time. Their rows are never new, so the checks
 * stay with the change (validate/validateTweak.ts), as a road's do (./routes.ts). Read in the game's code
 * (docs/reference/game-code/setup-lists-and-strategies.md, "What 5CAM offers: fixed lists, map and setup"). Browser-safe.
 */

import { isYes as yes } from '../yes';
import type { ItemView } from '../itemView';
import type { TweakTarget } from '../types';
import { num } from '../cells';

interface FixedListCheck {
  severity: 'error' | 'warning';
  message: string;
  field: string;
}

/** The one reading of a Yes/No column (the map script's `GameInfo` booleans are the same), for the natural wonder's editor part too. */
export { yes };

/** The checks of a change to a fixed list or setup table, over the row as it ends (the change's values, else the game's). */
export function fixedListChecks(area: TweakTarget, type: string, view: ItemView): FixedListCheck[] {
  const out: FixedListCheck[] = [];
  if (area === 'yield') {
    // CvPlot::calculateYield (CvPlot.cpp 7341-7344): the citizens count is skipped while its divisor is 0.
    if (view.changed('PopulationChangeOffset') && num(view.get('PopulationChangeOffset')) !== 0 && num(view.get('PopulationChangeDivisor')) === 0) {
      out.push({
        severity: 'warning',
        message: '“Citizens added before the count below” does nothing while “One more for every this many citizens” is 0: the game skips both. Set that count too.',
        field: 'PopulationChangeOffset',
      });
    }
    // CvCity::getBaseYieldRateModifier (CvCity.cpp 9231-9242) applies it; culture and faith are summed on their own
    // (getJONSCulturePerTurn 7489-7519, GetFaithPerTurn 7635-7661), which never call it.
    if ((type === 'YIELD_CULTURE' || type === 'YIELD_FAITH') && view.changed('GoldenAgeYieldMod') && num(view.get('GoldenAgeYieldMod')) !== 0) {
      out.push({
        severity: 'warning',
        message: `“In a golden age, more in every city (%)” does nothing for ${type === 'YIELD_CULTURE' ? 'Culture' : 'Faith'}: the game adds it up on its own and applies this percentage only to food, production, gold and science.`,
        field: 'GoldenAgeYieldMod',
      });
    }
    // CvPlot::calculateYield (7484-7490): the golden-age extra needs an amount; a threshold alone changes nothing.
    if (view.changed('GoldenAgeYieldThreshold') && num(view.get('GoldenAgeYield')) === 0) {
      out.push({
        severity: 'warning',
        message: '“In a golden age, only on tiles making at least” does nothing while “In a golden age, extra on tiles that make some” is 0. Set that extra too.',
        field: 'GoldenAgeYieldThreshold',
      });
    }
  }
  if (area === 'worldSize') {
    // The game's largest map is Huge's 128 by 80: the map scripts, the computer players and the turn times were made
    // for the six sizes (setup-lists-and-strategies.md 15.1).
    for (const [column, most, what] of [['GridWidth', 128, 'wide'], ['GridHeight', 80, 'tall']] as const) {
      if (view.changed(column) && num(view.get(column)) > most) {
        out.push({
          severity: 'warning',
          message: `The map would be ${num(view.get(column))} tiles ${what}, more than the game’s largest (Huge: 128 by 80). The map scripts and computer players were made for the game’s sizes, and a bigger map takes more memory and longer turns; try it in a game before sharing it.`,
          field: column,
        });
      }
    }
  }
  if (area === 'worldSize') {
    // What the map scripts do on a map smaller than the game's smallest is not read anywhere and not tried.
    for (const [column, least, what] of [['GridWidth', 40, 'wide'], ['GridHeight', 24, 'tall']] as const) {
      if (view.changed(column) && num(view.get(column)) > 0 && num(view.get(column)) < least) {
        out.push({
          severity: 'warning',
          message: `The map would be ${num(view.get(column))} tiles ${what}, less than the game’s smallest (Duel: 40 by 24). There may be no room for every civilization to start; try it in a game before sharing it.`,
          field: column,
        });
      }
    }
  }
  if (area === 'gameOption') {
    // AdvancedSetup.lua 183-186 and MPGameOptions.lua 1056-1058: each setup lists only the options it supports.
    const touched = ['Visible', 'SupportsSinglePlayer', 'SupportsMultiplayer'].some((c) => view.changed(c));
    if (touched && yes(view.get('Visible')) && !yes(view.get('SupportsSinglePlayer')) && !yes(view.get('SupportsMultiplayer'))) {
      out.push({
        severity: 'warning',
        message: 'It is shown at game setup but offered in neither single-player nor multiplayer games, so no setup screen lists it. Turn one of them on.',
        field: view.changed('Visible') ? 'Visible' : view.changed('SupportsSinglePlayer') ? 'SupportsSinglePlayer' : 'SupportsMultiplayer',
      });
    }
  }
  if (area === 'turnTimer') {
    // CvGame::getMaxTurnLen (CvGame.cpp 4611-4614): the seconds are the base plus the counts' shares.
    const touched = ['BaseTime', 'CityResource', 'UnitResource'].some((c) => view.changed(c));
    if (touched && num(view.get('BaseTime')) === 0 && num(view.get('CityResource')) === 0 && num(view.get('UnitResource')) === 0) {
      out.push({
        severity: 'warning',
        message: 'Every turn gets no time at all: with the turn timer on and no time typed at setup, each turn would end at once. Give it some seconds.',
        field: view.changed('BaseTime') ? 'BaseTime' : view.changed('CityResource') ? 'CityResource' : 'UnitResource',
      });
    }
  }
  return out;
}
