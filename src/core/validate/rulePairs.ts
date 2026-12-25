/**
 * Global rules that depend on each other: a value that is fine alone and breaks the game, or does nothing, beside
 * another. Read over the rules as the whole mod leaves them, and said on a change that sets one of the pair. (The limits
 * of a single rule: schema/ruleLimits.ts.)
 */

import { DEFINE_BY_NAME } from '../schema/tweaks';
import { ruleTitleByName } from '../schema/ruleTopics';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { gameRowView, itemView, type ItemViewContext } from '../itemView';
import { isNew, isTweak, type ModComponent } from '../types';

/** A game rule as this mod leaves it: its last change to it, else the game's value. */
export function ruleEndsAs(name: string, components: readonly ModComponent[]): number {
  const own = components.filter((c) => isTweak(c) && c.area === 'defines').map((c) => c.columns[name]).filter((v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)));
  return Number(own.at(-1) ?? DEFINE_BY_NAME.get(name)?.value ?? 0);
}

interface RulePair {
  rules: readonly [string, string];
  severity: 'error' | 'warning';
  /** Said only on a change that sets the first of the two. */
  onlyFirst?: true;
  /** The message when the two values do not go together. `culture`: the lowest culture cost (%) of the game speeds. */
  check: (a: number, b: number, culture: number) => string | undefined;
}

const title = (name: string) => `“${ruleTitleByName(name)}”`;

/**
 * The remembered value of trades, help and a shared fight is held to (value for one point × most points) in a 16-bit
 * number, at most 32,767 (CvDiplomacyAI.cpp 7734, 7762, 7791). Half of that leaves room for the next deal, which is
 * added before the number is held to its cap.
 */
const KEPT = 16000;
const kept = (each: string, most: string, what: string): RulePair => ({
  rules: [each, most],
  severity: 'error',
  check: (a, b) => (a > 0 && a * Math.abs(b) > KEPT ? `${title(each)} (${a}) times ${title(most)} (${b}) is ${(a * Math.abs(b)).toLocaleString('en-US')}, but the game has room for about ${KEPT.toLocaleString('en-US')}: past that ${what}. Lower one of them` : undefined),
});

const CONQUEST_QUEST_OFF = 'QUEST_DISABLED_KILL_CITY_STATE';
/** The quest is asked for only while its "turn off" rule is not 1 (CvMinorCivAI.cpp 3357-3361); the game has it at 1. */
const conquestQuest = (name: string): RulePair => ({
  rules: [name, CONQUEST_QUEST_OFF],
  severity: 'warning',
  onlyFirst: true,
  check: (_, off) => (off === 1 ? `${title(name)} does nothing while the game has that quest turned off. Set ${title(CONQUEST_QUEST_OFF)} to 0 too` : undefined),
});

/** The lowest culture cost (%) of a game speed, as the mod leaves the game's and its own: 67, Quick's, without one. */
function lowestCulturePercent(components: readonly ModComponent[], ctx: ItemViewContext): number {
  const game = Object.keys(BASE_MAIN.GameSpeeds?.rows ?? {}).map((type) => gameRowView('gameSpeed', type, ctx));
  const own = components.filter((c) => isNew(c, 'gameSpeed')).map((c) => itemView(c, ctx));
  return Math.min(...[...game, ...own].map((v) => Number(v.get('CulturePercent'))).filter(Number.isFinite));
}

export const RULE_PAIRS: readonly RulePair[] = [
  {
    // The number of sites is the fewest plus two rolls of ((most - fewest) × civilizations / 2): below 0 a roll is read as
    // about 65,000, and sites are placed until the number is reached with no check that a tile is left (CvGame.cpp 11306-11308, 11433-11505).
    rules: ['MIN_DIG_SITES_PER_MAJOR_CIV', 'MAX_DIG_SITES_PER_MAJOR_CIV'],
    severity: 'error',
    check: (fewest, most) => (fewest > most ? `${title('MIN_DIG_SITES_PER_MAJOR_CIV')} is ${fewest}, more than ${title('MAX_DIG_SITES_PER_MAJOR_CIV')}, ${most}. The game would then try to place tens of thousands of sites, and freeze or crash the turn they appear. Make the most at least ${fewest}, or the fewest at most ${most}` : undefined),
  },
  kept('DEAL_VALUE_PER_OPINION_WEIGHT', 'OPINION_WEIGHT_TRADE_MAX', 'trades stop counting'),
  kept('DEAL_VALUE_PER_OPINION_WEIGHT', 'OPINION_WEIGHT_ASSIST_MAX', 'help can count as harm'),
  kept('COMMON_FOE_VALUE_PER_OPINION_WEIGHT', 'OPINION_WEIGHT_COMMON_FOE_MAX', 'a shared enemy stops counting'),
  {
    // A wait below 0 is never counted down, and the unit comes only when the count is exactly 0 (CvMinorCivAI.cpp 7516-7524, 7541-7556).
    rules: ['FRIENDS_BASE_TURNS_UNIT_SPAWN', 'ALLIES_EXTRA_TURNS_UNIT_SPAWN'],
    severity: 'warning',
    check: (base, extra) => (base + extra < 0 ? `${title('ALLIES_EXTRA_TURNS_UNIT_SPAWN')} (${extra}) takes off more turns than ${title('FRIENDS_BASE_TURNS_UNIT_SPAWN')} (${base}), and the game then gives most allies no units at all. Take off ${Math.max(0, base)} or fewer` : undefined),
  },
  {
    // Computer players choose policies only while the next one costs more than 0 (CvPolicyClasses.cpp 3994); the cost is
    // cut by the game speed and then rounded down (2813, 2821-2823). The first is the cheapest.
    rules: ['BASE_POLICY_COST', 'POLICY_COST_VISIBLE_DIVISOR'],
    severity: 'warning',
    check: (cost, round, culture) => (round >= 1 && Math.trunc((cost * culture) / 100) < round ? `the first social policy (${title('BASE_POLICY_COST')}, ${cost}) can come out at 0 culture, as the game rounds it down to a multiple of ${round} (${title('POLICY_COST_VISIBLE_DIVISOR')}). Computer players take no policies at all while the next one costs 0. ${culture > 0 ? `Make the first cost at least ${Math.ceil((round * 100) / culture)}` : 'Give every game speed a culture cost above 0'}` : undefined),
  },
  ...['MINOR_QUEST_FRIENDSHIP_KILL_CITY_STATE', 'MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_MILITARISTIC_KILL_CITY_STATE', 'MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_HOSTILE_KILL_CITY_STATE', 'MINOR_CIV_QUEST_WEIGHT_MULTIPLIER_NEUTRAL_KILL_CITY_STATE'].map(conquestQuest),
];

/** The pairs that do not go together, for a change that sets the rules `changed`, each at the first of its two it sets. */
export function rulePairIssues(changed: readonly string[], components: readonly ModComponent[], ctx: ItemViewContext): { severity: 'error' | 'warning'; field: string; message: string }[] {
  const out: { severity: 'error' | 'warning'; field: string; message: string }[] = [];
  let culture: number | undefined;
  const lowest = () => (culture ??= lowestCulturePercent(components, ctx));
  for (const { rules, severity, onlyFirst, check } of RULE_PAIRS) {
    const field = (onlyFirst ? rules.slice(0, 1) : rules).find((name) => changed.includes(name));
    if (!field) continue;
    const message = check(ruleEndsAs(rules[0], components), ruleEndsAs(rules[1], components), lowest());
    if (message) out.push({ severity, field, message: `${message}.` });
  }
  return out;
}
