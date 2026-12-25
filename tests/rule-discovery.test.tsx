// @vitest-environment jsdom
import { useEffect } from 'react';
import { expect, it } from 'vitest';
import { newProject } from '../src/core/factory';
import { LIVE_RULES_BY_TOPIC, searchRules } from '../src/core/schema/ruleTopics';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { RuleBrowser } from '../src/renderer/src/RuleBrowser';
import { buttonByText, click, render, typeInto } from './support/renderer';

const names = (query: string) => searchRules(query)?.map((r) => r.name);

it('ranks the intended settings ahead of words from broad headings', () => {
  expect(names('movement cost')).toEqual(['HILLS_EXTRA_MOVEMENT', 'RIVER_EXTRA_MOVEMENT']);
  expect(names('city spacing')).toEqual(['MIN_CITY_RANGE']);
  expect(names('settle closer')).toEqual(['MIN_CITY_RANGE']);
  expect(names('grow faster')).toEqual(['BASE_CITY_GROWTH_THRESHOLD', 'CITY_GROWTH_EXPONENT', 'CITY_GROWTH_MULTIPLIER']);
  expect(names('city growth')?.slice(0, 4)).toContain('FOOD_CONSUMPTION_PER_POPULATION');
  for (const query of ['promotion', 'promotions', 'promotion cost', 'xp needed']) {
    expect(names(query)?.[0]).toBe('EXPERIENCE_PER_LEVEL');
  }
  expect(names('xp')).toContain('BARBARIAN_MAX_XP_VALUE');
  expect(names('xp')).not.toContain('DOF_EXPIRATION_TIME');
  for (const query of ['friendship duration', 'how long friendship lasts', 'declaration of friendship expiration time']) {
    expect(names(query)?.[0]).toBe('DOF_EXPIRATION_TIME');
  }
  // The turns before a leader will declare friendship (DOF_TURN_BUFFER) changes the game, so it comes first; the
  // screens-only friendship turns follow the rules that change the game, still found.
  expect(names('friendship turns')?.[0]).toBe('DOF_TURN_BUFFER');
  expect(names('friendship turns')).toContain('DOF_EXPIRATION_TIME');
  // The words docs/global-rules.md tells a player to type.
  expect(names('friendship turns shown')?.[0]).toBe('DOF_EXPIRATION_TIME');
  // Read only by two screens, so it comes after the rules that change the game, still found.
  expect(names('denounce')).toContain('DENUNCIATION_EXPIRATION_TIME');
  expect(names('denounce')?.[0]).not.toBe('DENUNCIATION_EXPIRATION_TIME');
});

it('keeps game identifiers, mixed goal words and comma alternatives searchable', () => {
  expect(names(' ,  ')).toBeUndefined();
  const matches = names('MIN_CITY_RANGE, min city range, DOF_EXPIRATION_TIME')!;
  // Both are exact game names (rank 0); a tie goes to A few to start with first, then the name.
  expect(matches.slice(0, 2)).toEqual(['MIN_CITY_RANGE', 'DOF_EXPIRATION_TIME']);
  expect(new Set(matches).size).toBe(matches.length);
  expect(names('gain experience melee')).toContain('EXPERIENCE_ATTACKING_UNIT_MELEE');
  expect(names('friends, allies')).toEqual(expect.arrayContaining(['FRIENDS_CULTURE_BONUS_AMOUNT_ANCIENT', 'ALLIES_FAITH_FLAT_BONUS_AMOUNT_ANCIENT']));
});

it('routes requests, gifts and visibility by their meaning', () => {
  for (const [name, title] of Object.entries({
    REQUEST_PEACE_TURN_THRESHOLD: 'Negotiate peace',
    QUEST_DISABLED_GIVE_GOLD: 'Offer quests',
    MAX_INFLUENCE_FROM_MINOR_GIFTS: 'Gain or lose influence',
    GOLD_GIFT_FRIENDSHIP_DIVISOR: 'Gain or lose influence',
    GOLD_GIFT_FRIENDSHIP_EXPONENT: 'Gain or lose influence',
    SEAWATER_SEE_FROM_CHANGE: 'Move and explore',
    SEAWATER_SEE_THROUGH_CHANGE: 'Move and explore',
    LAND_UNITS_CAN_ATTACK_WATER_CITIES: 'Fight and recover',
  })) expect(searchRules(name)?.[0]?.topic?.title, name).toBe(title);
});

it('shows the chosen result first in its goal and keeps guidance for empty searches', async () => {
  const project = newProject('Discovery', 'Player');
  function LoadedRules() {
    const { dispatch } = useAppState();
    useEffect(() => { dispatch({ type: 'loadProject', projectDir: '/demo', project }); }, [dispatch]);
    return <RuleBrowser />;
  }
  const browser = await render(<StateProvider><LoadedRules /></StateProvider>);
  const input = browser.querySelector<HTMLInputElement>('[data-field="ext.ruleFilter"] input')!;
  await typeInto(input, 'missingword');
  expect(browser.textContent).toContain('Try fewer words or browse the topics.');
  await click(buttonByText(browser, 'Clear the search')!);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('');
  expect(buttonByText(browser, /^Found cities/)).toBeTruthy();
  expect(project.components).toEqual([]);
  await typeInto(input, 'cities');
  const ranked = names('cities')!;
  expect(ranked.length).toBeGreaterThan(80);
  const shown = () => Array.from(browser.querySelectorAll('[data-rule]'), el => el.getAttribute('data-rule'));
  expect(shown()).toEqual(ranked.slice(0, 80));
  expect(browser.textContent).toContain(`Showing 80 of ${ranked.length} rules`);
  expect(browser.textContent).toContain('narrow the results');
  await click(buttonByText(browser, /^Show .* more rules/)!);
  expect(shown()).toEqual(ranked.slice(0, 160));
  expect(document.activeElement?.closest('[data-rule]')?.getAttribute('data-rule')).toBe(ranked[80]);
  expect(input.value).toBe('cities');
  await typeInto(input, 'zone of control');
  expect(browser.textContent).not.toContain('narrow the results');
  const rule = searchRules('zone of control')![0]!;
  expect(LIVE_RULES_BY_TOPIC.get(rule.topic!)!.indexOf(rule)).toBeGreaterThanOrEqual(24);
  await click(buttonByText(browser, 'In: Move and explore')!);
  expect(input.value).toBe('');
  expect(browser.querySelector('[data-rule]')?.getAttribute('data-rule')).toBe('ZONE_OF_CONTROL_ENABLED');
  await click(buttonByText(browser, /^Show .* more rules/)!);
  expect(browser.querySelectorAll('[data-rule="ZONE_OF_CONTROL_ENABLED"]')).toHaveLength(1);
  expect(browser.querySelectorAll('[data-rule]')).toHaveLength(LIVE_RULES_BY_TOPIC.get(rule.topic!)!.length);
});
