// @vitest-environment jsdom
/**
 * The Game rules page: a goal counts and lists the rules that change the game, folds the
 * rest away with the reason said once, a goal with none leaves the list for one closed section, and A few to start with holds
 * no rule that changes nothing.
 */
import { useEffect } from 'react';
import { expect, it } from 'vitest';
import { newProject } from '../src/core/factory';
import { RuleBrowser } from '../src/renderer/src/RuleBrowser';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { buttonByText, click, render } from './support/renderer';
import { DEAD_RULES_BY_TOPIC, DEAD_RULES_NOTE, LIVE_RULES_BY_TOPIC, RULE_TOPICS, TOPIC_HEADS, ruleHint } from '../src/core/schema/ruleTopics';

async function setup() {
  const project = newProject('Rules', 'Player');
  function Test() {
    const { state, dispatch } = useAppState();
    useEffect(() => { dispatch({ type: 'loadProject', projectDir: '/demo', project }); }, [dispatch]);
    return state.project ? <RuleBrowser /> : null;
  }
  return render(<StateProvider><Test /></StateProvider>);
}
const goal = (title: string) => RULE_TOPICS.find((t) => t.title === title)!;

it('counts a goal by the rules that change the game, and folds the rest away, closed, with the reason once', async () => {
  const c = await setup();
  const win = goal('Win and score points');
  const live = LIVE_RULES_BY_TOPIC.get(win)!.length;
  const dead = DEAD_RULES_BY_TOPIC.get(win)!.length;
  expect(dead).toBeGreaterThan(0);
  const button = buttonByText(c, /^Win and score points/)!;
  expect(button.getAttribute('aria-label')).toBe(`Win and score points, ${live} rules`);
  await click(button);
  const fold = [...c.querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent?.startsWith('Rules that change nothing'))!;
  expect(fold.querySelector('summary')!.textContent).toBe(`Rules that change nothing (${dead})`);
  expect(fold.open).toBe(false);
  // The goal's own list holds none of them.
  const outside = [...c.querySelectorAll('[data-rule]')].filter((el) => !fold.contains(el)).map((el) => el.getAttribute('data-rule'));
  expect(outside.some((n) => DEAD_RULES_BY_TOPIC.get(win)!.some((r) => r.name === n))).toBe(false);
  fold.open = true;
  fold.dispatchEvent(new Event('toggle'));
  await new Promise((r) => setTimeout(r, 0));
  expect(fold.textContent!.split(DEAD_RULES_NOTE).length - 1).toBe(1);
  expect(fold.querySelectorAll('[data-rule]').length).toBe(dead);
});

it('drops a goal with no rule that changes anything, and keeps its rules in a topic of their own, folded with how computer players think', async () => {
  const c = await setup();
  expect(buttonByText(c, /^Cooperate with another leader/)).toBeFalsy();
  const nothing = buttonByText(c, /^Rules that change nothing/)!;
  expect(nothing.getAttribute('aria-label')).toBe('Rules that change nothing, 31 rules');
  expect(nothing.closest('details')!.open).toBe(false);
  await click(nothing);
  expect(c.textContent!.split(DEAD_RULES_NOTE).length - 1).toBe(1);
  // More than one page of them: the rest by “Show … more rules”.
  expect(c.querySelector('.fc-rule-boxes h2')!.textContent).toBe('Rules that change nothing (31)');
  expect(c.querySelectorAll('.fc-rule-boxes [data-rule]')).toHaveLength(24);
});

it('shows no rule under A few to start with that changes nothing', async () => {
  const c = await setup();
  for (const name of ['BASE_RESEARCH_RATE', 'UNIT_VISIBILITY_RANGE', 'MAX_EXPERIENCE_PER_COMBAT', 'MIN_CIV_STARTING_DISTANCE']) {
    expect(c.querySelector(`[data-rule="${name}"]`), name).toBeNull();
  }
  for (const name of ['GREAT_PERSON_THRESHOLD_BASE', 'TRADE_ROUTE_BASE_GOLD', 'BARBARIAN_CAMP_ODDS_OF_NEW_CAMP_SPAWNING']) {
    expect(c.querySelector(`[data-rule="${name}"]`), name).not.toBeNull();
  }
});

it('says what holds for a whole goal once, at its head, and not in each rule', async () => {
  const c = await setup();
  for (const [title, head] of Object.entries(TOPIC_HEADS)) {
    await click(buttonByText(c, new RegExp(`^${title}`))!);
    expect(c.textContent!.split(head).length - 1, title).toBe(1);
    const rules = LIVE_RULES_BY_TOPIC.get(goal(title))!;
    const last = head.split('. ').at(-1)!;
    expect(rules.filter((r) => ruleHint(r).includes(last)).map((r) => r.name)).toEqual([]);
  }
});
