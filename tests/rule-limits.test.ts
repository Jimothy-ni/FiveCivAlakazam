/**
 * The values of a global rule the game cannot take (src/core/schema/ruleLimits.ts, the divisors of ruleTopics.ts, and the
 * pairs of src/core/validate/rulePairs.ts): the value just past each limit is refused with the rule's name and the fix,
 * the limit itself and the game's own value are not, and the hint says the limit.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newGameSpeed, newProject, newResource, newTechnology, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { GAME_RESOURCES, GAME_TECHNOLOGIES, RULE_LIMITS } from '../src/core/schema/ruleLimits';
import type { ModComponent } from '../src/core/types';
import { addedByMod, BROWSE_RULES, divisorLimit, isDivisorRule, ruleHint, ruleIsLive, ruleRange, ruleReadsWholeNumbers, ruleRefusal, ruleTitleByName } from '../src/core/schema/ruleTopics';
import { RULE_PAIRS } from '../src/core/validate/rulePairs';

const byName = new Map(BROWSE_RULES.map((r) => [r.name, r]));
const change = (columns: Record<string, number>) => Object.assign(newTweak('Rules'), { area: 'defines' as const, columns });
/** What is said of a mod that sets these rules, one change to each. */
function said(...changes: Record<string, number>[]): { severity: string; field?: string | undefined; message: string }[] {
  const p = newProject('Limits', 'T', { typePrefix: '' });
  p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
  p.components.push(...changes.map(change));
  return validateProject(p).filter((i) => p.components.some((c) => c.id === i.componentId));
}
const step = (name: string) => (ruleReadsWholeNumbers(name) || !/EXPONENT|ANNEX/.test(name) ? 1 : 0.01);

describe('a limit of a rule', () => {
  const limits = [...RULE_LIMITS].map(([name, limit]) => ({ name, ...limit }));

  it('is of a rule the game uses and takes the game’s own value', () => {
    for (const { name, min = -Infinity, max = Infinity } of limits) {
      expect(byName.has(name) && ruleIsLive(name), name).toBe(true);
      expect(Number(byName.get(name)!.value), name).toBeGreaterThanOrEqual(min);
      expect(Number(byName.get(name)!.value), name).toBeLessThanOrEqual(max);
    }
  });

  it.each(limits)('$name', ({ name, min, max, low, high, hideLow, soft }) => {
    const of = (value: number) => said({ [name]: value }).filter((i) => i.field === name && / be at (least|most) /.test(i.message));
    for (const [edge, past, words] of [[min, (min ?? 0) - step(name), 'least'], [max, (max ?? 0) + step(name), 'most']] as const) {
      if (edge === undefined) continue;
      expect(of(edge), `${edge}`).toEqual([]);
      const issues = of(past);
      expect(issues.map((i) => i.severity), `${past}`).toEqual([soft ? 'warning' : 'error']);
      expect(issues[0]!.message).toContain(`“${ruleTitleByName(name)}” (Modders: ${name}) is `);
      expect(issues[0]!.message).toContain(`be at ${words} ${edge}: `);
      expect(issues[0]!.message).toMatch(new RegExp(`Type ${String(edge).replace('.', '\\.')} or (more|less), or remove it to keep the game’s`));
    }
    const hint = ruleHint(byName.get(name)!);
    if (high) expect(hint).toContain(high);
    if (low && !hideLow && !(min === 0 && max === 1)) expect(hint).toContain(low);
  });

  it('holds for every rule whose name says it is a roll and that the game rolls', () => {
    // Percent chances are compared with a roll of 100, not rolled, and the others are no roll by their hints.
    const NOT_A_ROLL = new Set(['DEMAND_RAND', 'MC_SOMETIMES_GIFT_RAND_MULTIPLIER']);
    const rolls = BROWSE_RULES.filter((r) => ruleIsLive(r.name) && /_RAND(_|$|\d)|_VARIATION$|_RANDOMNESS$|_POSSIBLE(_EXTRA|$)|_ROLL$/.test(r.name) && !NOT_A_ROLL.has(r.name));
    expect(rolls.length).toBeGreaterThan(25);
    expect(rolls.filter((r) => RULE_LIMITS.get(r.name)?.min !== 0).map((r) => r.name)).toEqual([]);
  });
});

const none = addedByMod([]);
it('a rule’s box takes what the check does not refuse, and no less', () => {
  for (const { name, value } of BROWSE_RULES.filter((r) => Number.isFinite(Number(r.value)))) {
    const { min, max } = ruleRange(name, none);
    const refused = (n: number) => ruleRefusal(name, n, none)?.soft === false;
    expect(Number(value), name).toBeGreaterThanOrEqual(min ?? -Infinity);
    expect(Number(value), name).toBeLessThanOrEqual(max ?? Infinity);
    for (const edge of [min, max]) if (edge !== undefined) expect(refused(edge), `${name} ${edge}`).toBe(false);
    if (min === undefined ? refused(-1000) : !refused(min - step(name))) throw new Error(`${name}: the least the box takes is not the check’s`);
    if (max === undefined ? refused(1e9) : !refused(max + step(name))) throw new Error(`${name}: the most the box takes is not the check’s`);
  }
});

it('the box grows with what the mod adds, as the check does', () => {
  const added = addedByMod([newTechnology('Weaving'), newTechnology('Dyeing')]);
  expect(ruleRange('NUM_AND_TECH_PREREQS', added).max).toBe(GAME_TECHNOLOGIES + 2);
  expect(ruleRefusal('NUM_AND_TECH_PREREQS', GAME_TECHNOLOGIES + 2, added)).toBeUndefined();
});

describe('a limit that is a number of the game’s rows', () => {
  const past = (...added: ModComponent[]) => {
    const p = newProject('Limits', 'T', { typePrefix: '' });
    const rules = change({ NUM_AND_TECH_PREREQS: 82, NUM_BUILDING_RESOURCE_PREREQS: 43 });
    p.components.push(rules, ...added);
    return validateProject(p).filter((i) => i.componentId === rules.id && / be at most /.test(i.message)).map((i) => i.field);
  };
  it('is the game’s own count', () => {
    const rows = (table: string) => readFileSync(join(__dirname, `../docs/reference/civ5db/${table}.csv`), 'utf8').trim().split(/\r?\n(?=\d+,)/).length - 1;
    expect([GAME_TECHNOLOGIES, GAME_RESOURCES]).toEqual([rows('Technologies'), rows('Resources')]);
  });
  it('grows with what the mod adds', () => {
    expect(past()).toEqual(['NUM_AND_TECH_PREREQS', 'NUM_BUILDING_RESOURCE_PREREQS']);
    expect(past(newTechnology('Weaving'))).toEqual(['NUM_BUILDING_RESOURCE_PREREQS']);
    expect(past(newTechnology('Weaving'), newResource('Amber'))).toEqual([]);
  });
});

describe('the first policy’s price', () => {
  it('is rounded at the cheapest game speed of the mod', () => {
    const p = newProject('Limits', 'T', { typePrefix: '' });
    const rules = change({ BASE_POLICY_COST: 20 });
    const fast = { ...newGameSpeed('Blitz'), columns: { CulturePercent: 20 } };
    const said = () => validateProject(p).filter((i) => i.componentId === rules.id && /take no policies at all/.test(i.message));
    p.components.push(rules);
    expect(said()).toEqual([]);
    p.components.push(fast);
    expect(said()[0]?.message).toMatch(/Make the first cost at least 25/);
  });
});

describe('a rule that says how far or how long', () => {
  it('is warned about below 0, and taken at 0', () => {
    for (const name of ['MIN_CITY_RANGE', 'NUKE_BLAST_RADIUS', 'MAXIMUM_BUY_PLOT_DISTANCE', 'MAX_DIG_SITES_PER_MAJOR_CIV', 'CITY_RESOURCE_WLTKD_TURNS']) {
      expect(ruleRefusal(name, -9999, none), name).toMatchObject({ soft: true, why: expect.stringContaining('should be at least 0') });
      expect(ruleRefusal(name, 0, none), name).toBeUndefined();
    }
    expect(said({ MIN_CITY_RANGE: -9999 }).filter((i) => i.field === 'MIN_CITY_RANGE').map((i) => i.severity)).toEqual(['warning']);
  });
  it('leaves a rule that may go below 0 alone', () => {
    for (const name of ['OPINION_WEIGHT_WAR_FRIEND_EACH', 'RESOURCE_DEMAND_COUNTDOWN_CAPITAL_ADD', 'MIN_DISTANCE_OTHER_AREA_PERCENT', 'COOP_WAR_LOCKED_TURNS_WAR_WEIGHT']) expect(ruleRefusal(name, -5, none), name).toBeUndefined();
  });
});

describe('a rule the game divides by', () => {
  it('is refused below its least value, below 0 too, and the hint says it', () => {
    for (const { name } of BROWSE_RULES.filter((r) => isDivisorRule(r.name))) {
      const { min } = divisorLimit(name)!;
      for (const value of [0, min - 1, -60]) expect(said({ [name]: value }).filter((i) => i.severity === 'error' && i.message.includes(`must be at least ${min}: the game divides by it`)), `${name} ${value}`).toHaveLength(1);
      expect(said({ [name]: min }).filter((i) => i.severity === 'error'), name).toEqual([]);
    }
  });
});

describe('two rules that depend on each other', () => {
  it.each([
    ['fewest sites above the most', { MIN_DIG_SITES_PER_MAJOR_CIV: 10 }, 'error', /more than “Most antiquity sites/, { MAX_DIG_SITES_PER_MAJOR_CIV: 12 }],
    ['most sites below the fewest', { MAX_DIG_SITES_PER_MAJOR_CIV: 4 }, 'error', /freeze or crash/, { MIN_DIG_SITES_PER_MAJOR_CIV: 2 }],
    ['trades past what is kept', { DEAL_VALUE_PER_OPINION_WEIGHT: 1093 }, 'error', /trades stop counting/, { OPINION_WEIGHT_TRADE_MAX: -5, OPINION_WEIGHT_ASSIST_MAX: 5 }],
    ['a shared enemy past what is kept', { COMMON_FOE_VALUE_PER_OPINION_WEIGHT: 700 }, 'error', /a shared enemy stops counting/, { OPINION_WEIGHT_COMMON_FOE_MAX: -10 }],
    ['allies with no units', { ALLIES_EXTRA_TURNS_UNIT_SPAWN: -30 }, 'warning', /no units at all/, { FRIENDS_BASE_TURNS_UNIT_SPAWN: 40 }],
    ['a free first policy', { BASE_POLICY_COST: 5 }, 'warning', /take no policies at all/, { POLICY_COST_VISIBLE_DIVISOR: 1 }],
    ['a policy price rounded to nothing', { POLICY_COST_VISIBLE_DIVISOR: 50 }, 'warning', /take no policies at all/, { BASE_POLICY_COST: 100 }],
    ['the reward of a quest that is off', { MINOR_QUEST_FRIENDSHIP_KILL_CITY_STATE: 100 }, 'warning', /has that quest turned off/, { QUEST_DISABLED_KILL_CITY_STATE: 0 }],
  ] as const)('%s, and not once another change of the mod sets the other', (_, one, severity, words, other) => {
    const of = (...c: Record<string, number>[]) => said(...c).filter((i) => words.test(i.message));
    expect(of(one).map((i) => i.severity)).toContain(severity);
    expect(of(one)[0]!.field).toBe(Object.keys(one)[0]);
    expect(of(one, other)).toEqual([]);
  });

  it('the game’s own values go together, but for the quest it has turned off', () => {
    const game = (name: string) => Number(byName.get(name)!.value);
    expect(RULE_PAIRS.filter((p) => !p.onlyFirst && p.check(game(p.rules[0]), game(p.rules[1]), 67)).map((p) => p.rules)).toEqual([]);
  });
});
