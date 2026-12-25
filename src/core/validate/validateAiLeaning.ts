/** A leaning of every computer player (src/core/schema/aiLeanings.ts). */

import type { AiLeaningComponent, TweakComponent } from '../types';
import { textOf } from '../types';
import { componentChecks, type V } from './shared';
import { AI_LEANING_LISTS, AI_LEANING_WHO } from '../schema/aiLeanings';
import { writtenTranslation } from '../languages';
import { ADVISORS } from '../schema/tableFields/aiStrategies';

/** The most bytes an advisor's advice may take, in any language: CvAdvisorCounsel.cpp 124–183, 2019 copies the localized
 * UTF-8 string into char[512] (CvAdvisorCounsel.h 32) with strcpy_s, which ends the game when it does not fit. One byte
 * is its terminator's. */
export const ADVICE_BYTES = 511;
/** How many bytes words take as the game is given them (a line break is written as [NEWLINE]). */
export const adviceBytes = (words: string) => new TextEncoder().encode(writtenTranslation(words)).length;

export function checkAdvisor(c: AiLeaningComponent | TweakComponent, err: ReturnType<typeof componentChecks>['err']): void {
  const advisor = c.columns.Advisor;
  if (advisor && !ADVISORS.some((a) => a.value === advisor)) err('the advisor is not one the game knows. Choose an advisor or remove the choice.', 'Advisor');
  const advice = textOf(c, 'AdvisorCounsel').trim();
  if (!advice) return;
  const bytes = adviceBytes(advice);
  if (bytes > ADVICE_BYTES) err(`the advice is too long, and the game crashes on it: it takes ${bytes} of the ${ADVICE_BYTES} places the game has (an accented letter takes two, some letters more). Shorten the advice.`, 'texts.AdvisorCounsel');
}

export function validateAiLeaning(v: V, c: AiLeaningComponent): void {
  const { err, warn, checkColumns, todo } = componentChecks(v, c);
  if (!AI_LEANING_WHO.some((w) => w.value === c.ext.who)) err('“Who leans this way” is not one of its three choices: choose one.', 'ext.who');
  // The columns 5CAM writes itself (aiLeanings.ts, MANAGED_COLUMNS) are refused here as for every new item.
  checkColumns(c.columns, 'AIEconomicStrategies', true);
  const added = (table: string) => (c.lists?.[table]?.added ?? []).filter((r) => Number(r.Flavor ?? 0) !== 0);
  if (added(AI_LEANING_LISTS.player).length + added(AI_LEANING_LISTS.city).length === 0) {
    todo('it leans towards nothing yet: add a goal to what the players lean towards, or to what their cities lean towards.', AI_LEANING_LISTS.player);
  }
  const from = c.columns.TechPrereq;
  const until = c.columns.TechObsolete;
  if (from && until && from === until) err('it starts and goes out of date with the same technology, so it is never on: choose another, or remove one.', 'TechObsolete');
  checkAdvisor(c, err);
  const advice = textOf(c, 'AdvisorCounsel').trim();
  if (advice && !c.columns.Advisor) warn('it has advice but no advisor to give it, so the advice is never shown: choose an advisor.', 'Advisor');
  // Advice is shown to the player at this computer while the leaning is on for them: a city-state's never is.
  if (advice && c.ext.who === 'cityStates') warn('it has advice, but it is for city-states only, and you are never a city-state, so the advice is never shown: choose another “Who leans this way”, or remove the advice.', 'texts.AdvisorCounsel');
  if (!advice && c.columns.Advisor) warn('an advisor is chosen but has nothing to say: write its advice, or remove the advisor.', 'texts.AdvisorCounsel');
}
