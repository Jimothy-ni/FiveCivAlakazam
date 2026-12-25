import { expect, it } from 'vitest';
import { DB_DEFINES } from '../src/core/schema/civ5db.generated';
import { BROWSE_RULES, GOAL_TOPICS, LIVE_RULES_BY_TOPIC, MOST_CHANGED_RULES, RULE_TOPICS, RULES_BY_TOPIC, RULES_OF_EMPTY_GOALS, ruleIsLive, ruleReader, ruleTitle } from '../src/core/schema/ruleTopics';
import { RULE_WORDS } from '../src/core/schema/defineWords';

/** The goals that name an area (the rule browser lists the items of those areas beside a goal's rules). */
const topicsFor = (area: string) => RULE_TOPICS.filter((topic) => topic.areas.includes(area as never));
import { POST_DEFINE_NAMES, TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { COMPONENT_KINDS } from '../src/core/registry';

it('places every writable global rule once and leaves game-resolved defaults to their item pickers', () => {
  const names = DB_DEFINES.filter((r) => !POST_DEFINE_NAMES.has(r.name)).map((r) => r.name);
  expect(names.length).toBeGreaterThanOrEqual(1655);
  const all = [...RULES_BY_TOPIC.values()].flat();
  expect(all.map((r) => r.name).sort()).toEqual(names.sort());
  expect(all.filter((r) => !ruleTitle(r) || ruleTitle(r).includes('_'))).toEqual([]);
  expect(RULE_TOPICS.filter((t) => !RULES_BY_TOPIC.get(t)?.length)).toEqual([]);
  expect(new Set(RULE_TOPICS.map((t) => t.title)).size).toBe(RULE_TOPICS.length);
});

it('connects every new item and change area to related goals', () => {
  const areas = new Set([...TWEAK_TARGETS.map((a) => a.target), ...COMPONENT_KINDS]);
  expect([...areas].filter((a) => a !== 'tweak' && a !== 'defines' && !topicsFor(a).length)).toEqual([]);
  for (const [area, name] of Object.entries({
    cityState: 'FRIENDS_CULTURE_BONUS_AMOUNT_ANCIENT', building: 'CITY_STRENGTH_DEFAULT', technology: 'BASE_RESEARCH_RATE',
    promotion: 'EXPERIENCE_PER_LEVEL', religion: 'RELIGION_ADJACENT_CITY_DISTANCE', gameSpeed: 'GOLDEN_AGE_LENGTH',
    resolution: 'LEAGUE_MEMBER_VOTES_BASE', victory: 'SCORE_WONDER_FACTOR', worldSize: 'MIN_CITY_RANGE',
  })) expect(topicsFor(area), area).toContain(BROWSE_RULES.find((r) => r.name === name)?.topic);
});

it('puts a rule whose game name misleads in the goal its words name', () => {
  const goal = (name: string) => BROWSE_RULES.find((r) => r.name === name)?.topic?.title;
  expect(Object.fromEntries(['WITHDRAW_MOD_ENEMY_MOVES', 'GREAT_GENERAL_STRENGTH_MOD', 'STRATEGIC_RESOURCE_EXHAUSTED_PENALTY', 'MINOR_CIV_GROWTH_PERCENT', 'AI_STRATEGY_EARLY_EXPANSION_NUM_CITIES_LIMIT'].map((n) => [n, goal(n)]))).toEqual({
    WITHDRAW_MOD_ENEMY_MOVES: 'Fight and recover',
    GREAT_GENERAL_STRENGTH_MOD: 'Fight and recover',
    STRATEGIC_RESOURCE_EXHAUSTED_PENALTY: 'Fight and recover',
    MINOR_CIV_GROWTH_PERCENT: 'Grow cities',
    AI_STRATEGY_EARLY_EXPANSION_NUM_CITIES_LIMIT: 'Weigh personalities and goals',
  });
  // Every goal a rule's words name exists.
  const titles = new Set(RULE_TOPICS.map((t) => t.title));
  expect(Object.entries(RULE_WORDS).filter(([, w]) => w.topic && !titles.has(w.topic)).map(([n]) => n)).toEqual([]);
});

it('lists only goals with a rule that changes the game, and gathers the rest in one place', () => {
  expect(GOAL_TOPICS.map((t) => t.title)).not.toContain('Cooperate with another leader');
  expect(RULE_TOPICS.filter((t) => !GOAL_TOPICS.includes(t)).map((t) => t.title)).toEqual(['Cooperate with another leader']);
  expect(RULES_OF_EMPTY_GOALS.length).toBe(31);
  expect(RULES_OF_EMPTY_GOALS.filter((r) => ruleIsLive(r.name))).toEqual([]);
  for (const t of GOAL_TOPICS) expect(LIVE_RULES_BY_TOPIC.get(t)!.every((r) => ruleIsLive(r.name)), t.title).toBe(true);
});

it('shows no rule under A few to start with that changes nothing', () => {
  expect(MOST_CHANGED_RULES.filter((m) => !ruleIsLive(m.name)).map((m) => `${m.name}: ${ruleReader(m.name)}`)).toEqual([]);
  const names = MOST_CHANGED_RULES.map((m) => m.name);
  for (const gone of ['BASE_RESEARCH_RATE', 'UNIT_VISIBILITY_RANGE', 'MAX_EXPERIENCE_PER_COMBAT', 'MIN_CIV_STARTING_DISTANCE']) expect(names).not.toContain(gone);
  for (const added of ['GREAT_PERSON_THRESHOLD_BASE', 'CULTURE_COST_LATER_PLOT_MULTIPLIER', 'BASE_UNIT_UPGRADE_COST', 'TRADE_ROUTE_BASE_GOLD', 'BARBARIAN_CAMP_ODDS_OF_NEW_CAMP_SPAWNING']) {
    expect(names).toContain(added);
    expect(RULE_WORDS[added]?.title, added).toBeTruthy();
  }
  // Every rule shown first has hand words.
  expect(names.filter((n) => !RULE_WORDS[n]?.title)).toEqual([]);
});
