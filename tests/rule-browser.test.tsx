// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { expect, it } from 'vitest';
import { newProject, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import type { ModProject, TweakComponent } from '../src/core/types';
import { RuleBrowser } from '../src/renderer/src/RuleBrowser';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { mountOn, pickOption, savedComponent } from './support/clonedEditor';
import { buttonByText, chooseOption, click, openAdd, render, typeInto } from './support/renderer';
import { GAME_RULES_CHANGE } from '../src/core/schema/tweaks';

async function setup(project: ModProject) {
  let latest = project;
  function Test() {
    const { state, dispatch } = useAppState();
    useEffect(() => { dispatch({ type: 'loadProject', projectDir: '/demo', project }); }, [dispatch]);
    if (!state.project) return null;
    latest = state.project;
    return <><output>{state.selection}</output><RuleBrowser /></>;
  }
  const c = await render(<StateProvider><Test /></StateProvider>);
  const input = (name: string) => c.querySelector<HTMLInputElement>(`[data-rule="${name}"] input`)!;
  const press = (text: RegExp) => click(buttonByText(c, text)!);
  return { c, input, press, current: () => latest };
}

it('edits from a goal without needing game names, search, or a pre-existing change', async () => {
  const p = newProject('Demo', 'Player');
  p.components.push(newUnit('Explorer'));
  const { c, input, press, current } = await setup(p);
  await press(/^Defend or capture cities/);
  expect(current().components).toHaveLength(1);
  expect(c.textContent).not.toContain('CITY_STRENGTH_DEFAULT');
  expect(input('CITY_STRENGTH_DEFAULT').placeholder).toBe('Keep (8)');
  await typeInto(input('CITY_STRENGTH_DEFAULT'), '12');
  expect(current().components).toHaveLength(2);
  expect(current().components[1]!.columns.CITY_STRENGTH_DEFAULT).toBe(1200);
  expect(c.querySelector('output')!.textContent).toBe('properties');
  expect(generateMod(current()).files.some((f) => f.content.includes("SET Value = 1200 WHERE Name = 'CITY_STRENGTH_DEFAULT'"))).toBe(true);
  await press(/^Changed rules/);
  await typeInto(input('CITY_STRENGTH_DEFAULT'), '11');
  expect(current().components).toHaveLength(2);
  // Its own page needs no way to its own change.
  expect(buttonByText(c, /^Open Game rules/)).toBeUndefined();
});

it('edits the last existing writer, pages beyond the first matches, and clears a change', async () => {
  const p = newProject('Demo', 'Player');
  const rule = (n: number): TweakComponent => ({ ...newTweak('City ' + n), area: 'defines', row: { existing: '' }, columns: { MIN_CITY_RANGE: n } });
  p.components.push(rule(5), rule(7));
  const { c, input, press, current } = await setup(p);
  await press(/^Found cities/);
  expect(input('MIN_CITY_RANGE').value).toBe('7');
  expect(input('MIN_CITY_RANGE').placeholder).toBe('Keep (5)');
  expect(c.querySelector('[data-rule="MIN_CITY_RANGE"]')!.textContent).toContain('Clearing restores 5 from “City 5”.');
  expect(c.querySelectorAll('[data-rule]')).toHaveLength(24);
  await press(/^Show .* more rules/);
  expect(c.querySelectorAll('[data-rule]').length).toBeGreaterThan(24);
  await typeInto(input('MIN_CITY_RANGE'), '');
  expect(current().components[1]!.columns).toEqual({});
  expect(input('MIN_CITY_RANGE').value).toBe('5');
  expect(input('MIN_CITY_RANGE').placeholder).toBe('Keep (3)');
  expect(c.querySelector('[data-rule="MIN_CITY_RANGE"]')!.textContent).toContain('Editing this value updates “City 5”.');
});

it('offers game-resolved defaults as item choices and writes the reference', async () => {
  const { c, press, current } = await setup(newProject('Demo', 'Player'));
  await press(/^Choose game defaults/);
  const select = c.querySelector('select')!;
  const key = select.options[1]!.value;
  await chooseOption(select, key);
  expect(current().components[0]).toMatchObject({ area: 'postDefine', columns: { Key: key } });
});

it('opens a game-table link on the exact rule and links back to related rules', async () => {
  const project = newProject('Demo', 'Player');
  function Linked() {
    const { dispatch } = useAppState();
    useEffect(() => { dispatch({ type: 'loadProject', projectDir: '/demo', project }); }, [dispatch]);
    return <RuleBrowser initialRule="CITY_STRENGTH_DEFAULT" />;
  }
  const c = await render(<StateProvider><Linked /></StateProvider>);
  expect(c.querySelectorAll('[data-rule]')).toHaveLength(1);
  expect(c.textContent).toContain('Base city strength');
  await click(buttonByText(c, 'In: Defend or capture cities')!);
  expect(c.querySelector('[data-rule="CITY_ATTACK_RANGE"]')).toBeTruthy();
  expect(c.querySelector('.fc-rule-list [aria-current=true]')!.textContent).toMatch(/^Defend or capture cities/);
});

it('returns to the original item after saving a global change through Add', async () => {
  const { c, saveProject } = await mountOn([newUnit('River Scout')], 'River Scout');
  await openAdd(c, 'Change a game rule');
  await click(buttonByText(c, /^Gain experience/)!);
  await typeInto(c.querySelector<HTMLInputElement>('[data-rule="EXPERIENCE_PER_LEVEL"] input')!, '18');
  expect(c.querySelector('.fc-rule-browser')?.textContent).toContain('These rules apply across the game');
  expect(c.querySelector('[data-rule="EXPERIENCE_PER_LEVEL"]')?.textContent).not.toContain('Editing this value updates “Game rules”.');
  // The rules were reached from the side list's chooser, not from the unit: no back link; the side list leads back.
  expect(Array.from(c.querySelectorAll('#main button:not(.rj-split-back)')).find(b => /^(Back|Return) to/.test(b.textContent!))).toBeUndefined();
  await click(buttonByText(c.querySelector('#component-rows')!, /^River Scout/)!);
  expect(c.querySelector('.fc-rule-browser')).toBeNull();
  expect(c.querySelector('#main [role="tablist"]')).toBeTruthy();
  const saved = await savedComponent<TweakComponent>(saveProject, 'Game rules');
  expect(saved.columns.EXPERIENCE_PER_LEVEL).toBe(18);
  await openAdd(c, 'Change a game rule');
  await click(buttonByText(c, /^Changed rules/)!);
  expect(c.querySelector<HTMLInputElement>('[data-rule="EXPERIENCE_PER_LEVEL"] input')!.value).toBe('18');
});

it('uses one field and reuses the existing owner when browsing goals in a different change', async () => {
  const prior: TweakComponent = { ...newTweak('City settings'), area: 'defines', row: { existing: '' }, columns: { CITY_STRENGTH_DEFAULT: 900 } };
  const active: TweakComponent = { ...newTweak('Unit settings'), area: 'defines', row: { existing: '' }, columns: { MAX_HIT_POINTS: 123 } };
  const { c, saveProject } = await mountOn([prior, active], 'Unit settings');
  const box = () => c.querySelectorAll<HTMLInputElement>('[data-field="CITY_STRENGTH_DEFAULT"] input');
  expect(box()).toHaveLength(1);
  expect(box()[0]!.value).toBe('9');
  await click(buttonByText(c, /^Defend or capture cities/)!);
  expect(box()).toHaveLength(1);
  expect(box()[0]!.value).toBe('9');
  expect(c.textContent).toContain('Editing this value updates “City settings”');
  await typeInto(box()[0]!, '11');
  await typeInto(c.querySelector<HTMLInputElement>('[data-field="CITY_ATTACK_RANGE"] input')!, '4');
  const updated = await savedComponent<TweakComponent>(saveProject, 'City settings');
  const selected = await savedComponent<TweakComponent>(saveProject, 'Unit settings');
  expect(updated.columns).toEqual({ CITY_STRENGTH_DEFAULT: 1100 });
  expect(selected.columns).toEqual({ MAX_HIT_POINTS: 123, CITY_ATTACK_RANGE: 4 });
});

it('reuses a game default with an existing choice even when a later blank change mentions that default', async () => {
  const project = newProject('Demo', 'Player');
  const choice: TweakComponent = { ...newTweak('Difficulty'), area: 'postDefine', row: { existing: 'AI_HANDICAP' }, columns: { Key: 'HANDICAP_KING' } };
  project.components.push(choice, { ...choice, id: 'blank', name: 'Empty', columns: {} });
  const { c, current, press } = await setup(project);
  await press(/^Choose game defaults/);
  const select = c.querySelector<HTMLInputElement>('[data-field="AI_HANDICAP"] [role=combobox]')!;
  expect(select.value).toBe('King');
  await pickOption(select, 'Prince');
  expect(current().components.map((item) => item.columns)).toEqual([{ Key: 'HANDICAP_PRINCE' }, {}]);
});

it('updates the existing game default from a second blank Change something editor', async () => {
  const choice: TweakComponent = { ...newTweak('Difficulty'), area: 'postDefine', row: { existing: 'AI_HANDICAP' }, columns: { Key: 'HANDICAP_KING' } };
  const { c, saveProject } = await mountOn([choice, { ...choice, id: 'blank', name: 'Empty', columns: {} }], 'Empty');
  const select = c.querySelector<HTMLInputElement>('[data-field="Key"] [role=combobox]')!;
  expect(select.value).toBe('King');
  expect(c.textContent).toContain('Editing this value updates “Difficulty”');
  await pickOption(select, 'Prince');
  expect((await savedComponent<TweakComponent>(saveProject, 'Difficulty')).columns).toEqual({ Key: 'HANDICAP_PRINCE' });
  expect((await savedComponent<TweakComponent>(saveProject, 'Empty')).columns).toEqual({});
});

it.each([null, ''])('ignores a later rule value of %j that would not be written', async (blank) => {
  const project = newProject('Demo', 'Player');
  const first: TweakComponent = { ...newTweak('City'), area: 'defines', row: { existing: '' }, columns: { MIN_CITY_RANGE: 7 } };
  project.components.push(first, { ...first, id: 'blank', name: 'Empty', columns: { MIN_CITY_RANGE: blank } });
  const { input, press, current } = await setup(project);
  await press(/^Found cities/);
  expect(input('MIN_CITY_RANGE').value).toBe('7');
  expect(input('MIN_CITY_RANGE').placeholder).toBe('Keep (3)');
  await typeInto(input('MIN_CITY_RANGE'), '9');
  expect(current().components.map((item) => item.columns.MIN_CITY_RANGE)).toEqual([9, blank]);
});

it('shows one picker for the same default when moving between the tool and item', async () => {
  const choice: TweakComponent = { ...newTweak('Computer difficulty'), area: 'postDefine', row: { existing: 'AI_HANDICAP' }, columns: {} };
  const { c } = await mountOn([choice], 'Computer difficulty');
  await openAdd(c, 'Change a game rule');
  await click(buttonByText(c, /^Choose game defaults/)!);
  expect(c.querySelectorAll('[data-field="AI_HANDICAP"] [role=combobox]')).toHaveLength(1);
  expect(c.querySelector('[data-field="Key"]')).toBeNull();
  expect(c.querySelectorAll('.fc-rule-browser select, .fc-rule-browser [role=combobox]').length).toBeGreaterThan(1);
  await click(buttonByText(c.querySelector('#component-rows')!, /^Computer difficulty/)!);
  expect(c.querySelectorAll('[data-field="Key"] [role=combobox]')).toHaveLength(1);
});

it.each([false, true])('keeps a cleared rule focused for retyping with an earlier writer = %s', async earlier => {
  const project = newProject('Demo', 'Player');
  const rule = (n: number): TweakComponent => ({
    ...newTweak('City ' + n), area: 'defines', row: { existing: '' }, columns: { CITY_STRENGTH_DEFAULT: n },
  });
  if (earlier) project.components.push(rule(900));
  project.components.push(rule(1200));
  const { input, press, current } = await setup(project);
  await press(/^Changed rules/);
  const name = 'CITY_STRENGTH_DEFAULT';
  const box = input(name);
  await act(async () => { box.focus(); box.click(); });
  await typeInto(box, '');
  expect(current().components.at(-1)!.columns).toEqual({});
  expect(document.activeElement).toBe(box);
  expect(box.value).toBe('');
  expect(box.placeholder).toBe(earlier ? 'Keep (9)' : 'Keep (8)');
  // The empty box shows what it keeps; the game's own value is said under it when that is another.
  expect(box.closest('[data-rule]')!.textContent!.includes('Game value 8.')).toBe(earlier);
  await typeInto(box, '15');
  expect(current().components.at(-1)!.columns[name]).toBe(1500);
  if (earlier) expect(current().components[0]!.columns[name]).toBe(900);
  await typeInto(box, '');
  await act(async () => box.blur());
  expect(input(name)?.value).toBe(earlier ? '9' : undefined);
});

it('shows city spacing, its owner and invalid draft feedback in the rule itself', async () => {
  const project = newProject('Spacing', 'Player');
  project.components.push({ ...newTweak('Settlement'), area: 'defines', row: { existing: '' }, columns: { MIN_CITY_RANGE: 5 } });
  const { c, input, current } = await setup(project);
  const search = c.querySelector<HTMLInputElement>('[data-field="ext.ruleFilter"] input')!;
  expect(c.textContent).toContain('Try city spacing');
  await typeInto(search, 'city spacing');
  expect(c.querySelectorAll('[data-rule]')).toHaveLength(1);
  const box = input('MIN_CITY_RANGE');
  const field = box.closest('[data-rule]')!;
  expect(box.value).toBe('5');
  expect(field.textContent).toContain('Game value 3.');
  expect(field.textContent).toContain('Editing this value updates “Settlement”.');
  await typeInto(box, '3.5');
  expect(box.getAttribute('aria-invalid')).toBe('true');
  expect(field.querySelector('.rj-error')?.textContent).toContain('whole number');
  expect(current().components[0]!.columns.MIN_CITY_RANGE).toBe(5);
  await typeInto(box, '4');
  expect(field.querySelector('.rj-error')).toBeNull();
  expect(current().components.map(c => c.columns.MIN_CITY_RANGE)).toEqual([4]);
});

it('puts a new rule in the one Game rules change, never silently into the latest change, and leaves owned rules where they are', async () => {
  const project = newProject('Demo', 'Player');
  const seafaring: TweakComponent = { ...newTweak('Seafaring World'), area: 'defines', row: { existing: '' }, columns: { EMBARKED_UNIT_MOVEMENT: 4 } };
  project.components.push(seafaring);
  const { c, input, current } = await setup(project);
  expect(c.textContent).toContain(`Your first rule change adds “${GAME_RULES_CHANGE}” to your mod, to keep them in. Rules already set in “Seafaring World” stay there.`);
  // A rule Seafaring World sets stays in it.
  await typeInto(input('EMBARKED_UNIT_MOVEMENT'), '5');
  expect(current().components).toHaveLength(1);
  expect(current().components[0]!.columns.EMBARKED_UNIT_MOVEMENT).toBe(5);
  // A new rule goes into a change of its own, named Game rules.
  await typeInto(input('GOLDEN_AGE_LENGTH'), '15');
  expect(current().components).toHaveLength(2);
  expect(current().components[1]).toMatchObject({ name: GAME_RULES_CHANGE, area: 'defines', columns: { GOLDEN_AGE_LENGTH: 15 } });
  expect(current().components[0]!.columns).toEqual({ EMBARKED_UNIT_MOVEMENT: 5 });
  await typeInto(input('MIN_CITY_RANGE'), '4');
  expect(current().components).toHaveLength(2);
  expect(current().components[1]!.columns).toEqual({ GOLDEN_AGE_LENGTH: 15, MIN_CITY_RANGE: 4 });
  expect(c.textContent).toContain(`Your rule changes are kept in “${GAME_RULES_CHANGE}” in your mod.`);
});

it('keeps writing new rules into a project’s “Rule changes”, the name the Game rules change had before', async () => {
  const project = newProject('Demo', 'Player');
  const older: TweakComponent = { ...newTweak('Rule changes'), area: 'defines', row: { existing: '' }, columns: { MIN_CITY_RANGE: 4 } };
  const later: TweakComponent = { ...newTweak('Seafaring World'), area: 'defines', row: { existing: '' }, columns: { EMBARKED_UNIT_MOVEMENT: 4 } };
  project.components.push(older, later);
  const { input, current } = await setup(project);
  await typeInto(input('GOLDEN_AGE_LENGTH'), '15');
  expect(current().components.map((item) => item.columns)).toEqual([{ MIN_CITY_RANGE: 4, GOLDEN_AGE_LENGTH: 15 }, { EMBARKED_UNIT_MOVEMENT: 4 }]);
});

it('shows the most changed rules first as boxes, with every topic beside them and how computer players think folded', async () => {
  const { c } = await setup(newProject('Demo', 'Player'));
  const headings = Array.from(c.querySelectorAll('h2'), (h) => h.textContent);
  expect(headings).toEqual(['A few to start with']);
  // 27 featured rules and 14 more.
  expect(c.querySelectorAll('[data-rule]')).toHaveLength(41);
  const fold = Array.from(c.querySelectorAll('details')).find((d) => /^How computer players and city-states think \(advanced\)$/.test(d.querySelector('summary')!.textContent!))!;
  expect(fold.open).toBe(false);
  expect(Array.from(fold.querySelectorAll('.rj-browse-group'), (h) => h.textContent)).toEqual(['City-states', 'Diplomacy', 'War and peace', 'Computer players']);
  const outside = Array.from(c.querySelectorAll('.fc-rule-list .rj-browse-group')).filter((h) => !fold.contains(h)).map((h) => h.textContent);
  expect(outside).toEqual(['Cities and land', 'Units and movement', 'Culture, science and faith', 'Setup and victory']);
});

it('keeps the topics beside the boxes, with how many rules of each the mod changes', async () => {
  const { c, input, press } = await setup(newProject('Demo', 'Player'));
  const column = c.querySelector('.fc-rule-list')!;
  const topics = Array.from(column.querySelectorAll('.rj-browse-row'), (b) => b.querySelector('span')!.textContent);
  const label = (words: RegExp) => buttonByText(column, words)!.getAttribute('aria-label');
  expect(label(/^Defend or capture cities/)).toBe('Defend or capture cities, 22 rules');
  await press(/^Defend or capture cities/);
  // Several rules of one topic, one after the other.
  await typeInto(input('CITY_STRENGTH_DEFAULT'), '12');
  await typeInto(input('CITY_ATTACK_RANGE'), '3');
  expect(c.querySelector('.fc-rule-list')).toBe(column);
  expect(label(/^Defend or capture cities/)).toBe('Defend or capture cities, 22 rules, 2 changed');
  expect(label(/^Changed rules/)).toBe('Changed rules, 2 rules');
  expect(topics.every((t) => Array.from(column.querySelectorAll('.rj-browse-row')).some((b) => b.textContent!.startsWith(t!)))).toBe(true);
  // One is open at a time, none while a search shows rules of any.
  const open = () => Array.from(column.querySelectorAll('[aria-current=true]'), (b) => b.querySelector('span')!.firstChild!.textContent);
  expect(open()).toEqual(['Defend or capture cities']);
  await typeInto(c.querySelector<HTMLInputElement>('.fc-rule-search input')!, 'golden age');
  expect(open()).toEqual([]);
  await press(/^Changed rules/);
  expect(open()).toEqual(['Changed rules']);
  expect(c.querySelectorAll('.fc-rule-boxes [data-rule]')).toHaveLength(2);
  expect(c.querySelector<HTMLInputElement>('.fc-rule-search input')!.value).toBe('');
});

it('says on the closed fold that it holds changed rules, and opens it for one of its topics', async () => {
  const project = newProject('Demo', 'Player');
  const { c, press, input } = await setup(project);
  const fold = c.querySelector<HTMLDetailsElement>('.fc-rule-list details')!;
  await press(/^Offer quests/);
  expect(fold.open).toBe(true);
  const name = c.querySelector('.fc-rule-boxes [data-rule]')!.getAttribute('data-rule')!;
  await typeInto(input(name), '1');
  await press(/^A few to start with/);
  expect(fold.querySelector('summary')!.textContent).toBe('How computer players and city-states think (advanced), 1 changed');
});
