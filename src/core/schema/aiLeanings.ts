/**
 * A leaning of every computer player (docs/reference/game-code/setup-lists-and-strategies.md, 16.6 and
 * "What 5CAM offers: how the computer plays"): one strategy row of this mod's own. The game switches each strategy on with a test written for
 * its name; for an economic or military strategy whose name it does not know, "Never found it? Assume it is
 * scenario-specific and should be on" (CvEconomicAI.cpp 715-718, CvMilitaryAI.cpp 2542-2545), so the row is on for
 * every player who runs it, and its lists are added to that player's goals and its cities' while it is on.
 *
 * What 5CAM writes, and why:
 * - who: every computer civilization (an economic strategy with NoMinorCivs 1), those and every city-state (NoMinorCivs
 *   0), or every city-state only (a military strategy with OnlyMinorCivs 1: the economic table has no such column,
 *   CvMilitaryAI.cpp 2421-2423). Human players run them too, but a human's goals only feed the advisors.
 * - "from" a technology: TechPrereq; "not before turn": FirstTurnExecuted (both only hold back its start).
 * - "until" a technology: TechObsolete, which switches it off only when it is tested again (CvEconomicAI.cpp 594-623):
 *   with CheckTriggerTurnCount 0 it would never be tested again, so 5CAM always writes 1, which tests it every turn (the
 *   test of an unknown name always says "on", so it stays on until then).
 * A city strategy of its own would never be on: that chain has no such default (CvCityStrategyAI.cpp 1173, 1186-1274),
 * and a second row with a name the game knows cannot be added (AICityStrategies.Type is unique). Every city of the
 * player leans through the leaning's city list instead.
 */

import type { AiLeaningComponent, AiLeaningWho } from '../types';

/** The three choices of "Who leans this way", in words. */
export const AI_LEANING_WHO: readonly { value: AiLeaningWho; label: string; hint: string }[] = [
  { value: 'civilizations', label: 'Every computer player', hint: 'Every civilization the game plays itself, not city-states.' },
  { value: 'everyone', label: 'Every computer player and city-state', hint: 'City-states too: they lean the same way in what their cities build.' },
  { value: 'cityStates', label: 'Every city-state only', hint: 'Only city-states, not the civilizations.' },
];

/** The game tables a leaning is written to, by who it is for. */
export function aiLeaningTables(who: AiLeaningWho): { main: string; player: string; city: string; parent: string } {
  return who === 'cityStates'
    ? { main: 'AIMilitaryStrategies', player: 'AIMilitaryStrategy_Player_Flavors', city: 'AIMilitaryStrategy_City_Flavors', parent: 'AIMilitaryStrategyType' }
    : { main: 'AIEconomicStrategies', player: 'AIEconomicStrategy_Player_Flavors', city: 'AIEconomicStrategy_City_Flavors', parent: 'AIEconomicStrategyType' };
}

/** The lists a leaning edits (stored under the economic tables' names whoever it is for: one list, one key). */
export const AI_LEANING_LISTS = { player: 'AIEconomicStrategy_Player_Flavors', city: 'AIEconomicStrategy_City_Flavors' } as const;

/** Who a leaning is for, in words ("every computer civilization"). */
export function aiLeaningWhoWords(c: Pick<AiLeaningComponent, 'ext'>): string {
  return (AI_LEANING_WHO.find((w) => w.value === c.ext.who) ?? AI_LEANING_WHO[0]!).label.replace(/^Every/, 'every');
}

/** The columns 5CAM writes for a leaning itself (never set by a box): its name, who it is for, and how often it is tested. */
export const AI_LEANING_MANAGED = ['ID', 'Type', 'NoMinorCivs', 'CheckTriggerTurnCount', 'MinimumNumTurnsExecuted', 'WeightThreshold', 'AdvisorCounsel'] as const;
