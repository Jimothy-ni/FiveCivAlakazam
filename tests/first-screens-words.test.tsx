// @vitest-environment jsdom
/** What a first-time modder reads on the way to a civilization of their own: nothing meant for others, nothing twice, no loose ends. */
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newPromotion, newResource, newUnique, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { analyzeProject } from '../src/core/analyze';
import { goalAnswers } from '../src/core/goalAnswers';
import { rowKind, rowKindWords } from '../src/renderer/src/Sidebar';
import type { ModComponent, ModProject } from '../src/core/types';
import { installTips } from './support/popover';
import { click, mountApp, wait } from './support/renderer';

const projectOf = (...components: ModComponent[]): ModProject => ({ ...newProject('M', 'me', { typePrefix: 'M' }), components });
const details = (p: ModProject) => generateMod(p).explain.flatMap((e) => e.details);
const main = () => document.getElementById('main')!;
const openAll = (root: Element) => act(async () => root.querySelectorAll('details').forEach((d) => { d.open = true; d.dispatchEvent(new Event('toggle')); }));
const tab = async (name: string) => { await click([...main().querySelectorAll('[role=tab]')].find((t) => t.textContent!.startsWith(name))!); await wait(20); await openAll(main()); await wait(20); };

describe('What this mod does', () => {
  it('a bonus to city-state influence also says the free entry it brings (CvMinorCivAI.cpp 6290)', () => {
    const civ = newCivilization('Frisia');
    civ.ext.ability.columns = { CityStateFriendshipModifier: 50 };
    const lines = details(projectOf(civ)).join('\n');
    expect(lines).toContain('City-state influence: 50%');
    expect(lines).toMatch(/enter city-states’ land freely/);
    civ.ext.ability.columns = {};
    expect(details(projectOf(civ)).join('\n')).not.toMatch(/land freely/);
  });
});

describe('the editors', () => {
  it('Mod properties explains key priorities only to a mod that sets a key', async () => {
    await mountApp(projectOf(newUnit('Blade')));
    await click([...document.querySelectorAll('.fc-nav')].find((b) => b.textContent!.startsWith('Mod properties'))!);
    await wait(20);
    expect(main().textContent).toContain('Keyboard shortcuts');
    expect(main().textContent).not.toMatch(/highest key priority/);
    expect(main().textContent).toMatch(/changes no keys/);
  });

  it('the names of the game’s tables stay out of the Computer player tab until they are asked for', async () => {
    const c = await mountApp(projectOf(newCivilization('Frisia')));
    await click([...c.querySelectorAll('.fc-nav')].find((b) => b.textContent!.includes('Frisia'))!);
    await wait(20);
    await tab('Computer player');
    expect(main().textContent).toMatch(/How much the computer cares about each goal|cares about each goal/);
    expect(main().textContent).not.toMatch(/Leader_Flavors|Modders:/);
  });

  it('a promotion based on nothing has no words about what it keeps', async () => {
    const c = await mountApp(projectOf(newPromotion('Bold')));
    await click([...c.querySelectorAll('.fc-nav')].find((b) => b.textContent!.includes('Bold'))!);
    await wait(20);
    expect(main().textContent).not.toMatch(/own values in the boxes|What it keeps|no copied effects/);
  });

  it('the ready-made maps are named once or twice on the tab where a resource appears, with all that “More” opens, not at every box', async () => {
    const c = await mountApp(projectOf(newResource('Tin')));
    await click([...c.querySelectorAll('.fc-nav')].find((b) => b.textContent!.includes('Tin'))!);
    await wait(20);
    await tab('Where it appears');
    // Each “More” opened in turn: a tip's words, or the rest of a paragraph.
    installTips();
    const said: string[] = [];
    for (const more of [...main().querySelectorAll<HTMLElement>('.rj-help')].filter((h) => h.textContent === 'More')) {
      await click(more);
      said.push(more.nextElementSibling?.querySelector('.fc-tip-words')?.textContent ?? '');
      await click(more);
    }
    expect(said.filter(Boolean).length).toBeGreaterThan(3);
    for (const more of main().querySelectorAll('.rj-more-btn[aria-expanded=false]')) await click(more);
    // Beside the to-do that names them.
    const words = main().textContent!.replace(main().querySelector('.fc-problems-fold')!.textContent!, '') + said.join('\n');
    const named = words.match(/Earth \(every size\)/g) ?? [];
    expect(named.length).toBeGreaterThanOrEqual(1);
    expect(named.length).toBeLessThanOrEqual(2);
  });
});

it('the side list says which units and improvements are one civilization’s, as it does of buildings', () => {
  const civ = newCivilization('Frisia');
  expect((['unit', 'building', 'improvement'] as const).map((k) => rowKindWords(rowKind(newUnique(k, civ.id))))).toEqual(['Unique unit', 'Unique building', 'Unique improvement']);
  expect(rowKindWords(rowKind(newUnit('Blade')))).toBe('Unit');
});

it('a problem of the open part has a Go to in the list beside the form too', async () => {
  const c = await mountApp(projectOf(newCivilization('Frisia')));
  await click([...c.querySelectorAll('.fc-nav')].find((b) => b.textContent!.includes('Frisia'))!);
  await wait(400);
  const preview = document.getElementById('preview')!;
  await openAll(preview);
  const row = [...preview.querySelectorAll('.fc-issue')].find((li) => /leader still has the name/.test(li.textContent!))!;
  const go = row.querySelector('button')!;
  expect(go.textContent).toBe('Go to');
  await click(go);
  await wait(50);
  expect((document.activeElement as HTMLInputElement).value).toBe('New Leader');
});

it('a message about a part with no name calls it unnamed', () => {
  const civ = newCivilization('');
  for (const i of analyzeProject(projectOf(civ)).allIssues) expect(i.message).not.toMatch(/^(""|“”)?: /);
});

it('the answer about sharing points to a button by its place, not to one “above”', () => {
  expect(goalAnswers('steam workshop').map((a) => a.says).join(' ')).not.toMatch(/button above/);
});
