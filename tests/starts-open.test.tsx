// @vitest-environment jsdom
/**
 * Every creation preset in the Add chooser,
 * carried out in the real app: it adds its preset (or a new component of its
 * kind), the new component's editor opens, and focus lands in the box the
 * start names. tests/wiring-editors.test.tsx checks the field key exists
 * somewhere in the kind's editor; this checks the start really gets there.
 */
import { describe, expect, it } from 'vitest';
import React from 'react';
import { act } from 'react';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState, type Action } from '../src/renderer/src/state';
import { addStart } from '../src/renderer/src/openStart';
import { fieldCandidates } from '../src/renderer/src/editors/shared/widgets';
import { STARTS } from '../src/core/starts';
import { newProject } from '../src/core/factory';
import { click, fakeFiveCam, openAdd, openFoldsAround, render, wait } from './support/renderer';
import { type ModComponent, type NewKind, kindOf } from '../src/core/types';

const grab: { dispatch: React.Dispatch<Action> | null; state?: ReturnType<typeof useAppState>['state'] } = { dispatch: null };
function Grab() {
  const { dispatch, state } = useAppState();
  grab.dispatch = dispatch;
  grab.state = state;
  return null;
}

/** The `data-field` keys around an element, innermost first. */
function fieldKeysAround(el: Element | null): string[] {
  const out: string[] = [];
  for (let e = el?.closest('[data-field]'); e; e = e.parentElement?.closest('[data-field]') ?? null) out.push(e.getAttribute('data-field')!);
  return out;
}

describe('every start opens the box it names', () => {
  it('adds its preset and focuses its field', async () => {
    fakeFiveCam(newProject('Starts', 'T'));
    await render(React.createElement(StateProvider, null, React.createElement(App), React.createElement(Grab)));
    await act(async () => {
      await Promise.resolve();
    });
    const missed: string[] = [];
    for (const start of STARTS) {
      let components: ModComponent[] = [];
      await act(async () => {
        components = addStart(grab.dispatch!, start);
      });
      const wanted = new Set(fieldCandidates(start.field));
      let ok = false;
      for (let i = 0; i < 80 && !ok; i++) {
        await wait(25);
        ok = fieldKeysAround(document.activeElement).some((k) => wanted.has(k));
      }
      expect(kindOf(components[0]!), start.id).toBe(start.kind);
      if (!ok) missed.push(`${start.id}: focus on ${document.activeElement?.outerHTML.slice(0, 80)} (fields ${fieldKeysAround(document.activeElement).join(' > ') || 'none'})`);
    }
    expect(missed).toEqual([]);
  }, 300_000);
});

// Independent of the renderer catalogue and its description attributes.
const expected: Record<string, NewKind> = {
  'Create a building': 'building', 'Create a world wonder': 'building', 'Create a city focus': 'process', 'Create a project': 'project',
  'Create a civilization': 'civilization', 'Create a unit': 'unit', 'Create a combat type': 'unitCombat', 'Create a promotion': 'promotion',
  'Create a city-state': 'cityState', 'Create a leaning for computer players': 'aiLeaning', 'Create an improvement': 'improvement',
  'Create a goal for computer players': 'flavor',
  'Add entries to another mod’s list': 'otherModList',
  'Create a resource': 'resource', 'Create an ancient ruin reward': 'goodyHut', 'Create a technology': 'technology', 'Create an era': 'era',
  'Create a social policy': 'policy', 'Create a Great Work': 'greatWork', 'Create a Civilopedia page': 'concept',
  'Create a religion': 'religion', 'Create a religious belief': 'belief', 'Create a game speed': 'gameSpeed',
  'Create a difficulty level': 'handicap', 'Create a victory': 'victory', 'Create a victory points award': 'victoryAward',
  'Create a World Congress resolution': 'resolution', 'Create a World Congress special session': 'leagueSession',
  'Create a World Congress name': 'leagueName', 'Create a World Congress project': 'leagueProject',
  'Create a World Congress project reward': 'leagueReward',
};

it('explains each goal and opens exactly one new item at its first decision', async () => {
  fakeFiveCam(newProject('Goals', 'T'));
  const c = await render(<StateProvider><App /><Grab /></StateProvider>);
  await act(async () => { await Promise.resolve(); });
  await openAdd(c, 'Everything you can create');
  const main = c.querySelector('#main')!;
  for (const fold of main.querySelectorAll<HTMLDetailsElement>('details[id="page:add:create"] details')) await click(fold.querySelector('summary')!);
  const buttons = Array.from(main.querySelectorAll('button[data-create]'));
  expect(buttons.map(b => b.textContent).sort()).toEqual(Object.keys(expected).sort());
  const descriptions = new Set<string>();
  for (const b of buttons) {
    expect(b.classList.contains('rj-add'), b.textContent!).toBe(true);
    const hint = document.getElementById(b.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent?.trim(), b.textContent!).toBeTruthy();
    expect(hint?.closest('[hidden], details:not([open])')).toBeNull();
    descriptions.add(hint!.textContent!);
  }
  expect(descriptions.size).toBe(31);
  const goalOf = new Map(buttons.map(b => [b.textContent!, b.getAttribute('data-create')!]));
  const items = () => grab.state!.project!.components;
  for (const [label, kind] of Object.entries(expected)) {
    const before = items();
    if (before.length) await openAdd(c, 'Everything you can create');
    const button = main.querySelector<HTMLButtonElement>(`button[data-create="${goalOf.get(label)}"]`)!;
    await openFoldsAround(button);
    await act(async () => {
      button.click();
      button.click();
    });
    expect(items().length, label).toBe(before.length + 1);
    const added = items()[before.length]!;
    expect(grab.state!.selection, label).toBe(added.id);
    expect(kindOf(added), label).toBe(kind);
    if (kind === 'building') {
      const wonder = label === 'Create a world wonder';
      expect(added).toMatchObject({
        row: { new: wonder ? 'BUILDING_STONEHENGE' : 'BUILDING_LIBRARY' },
        ext: { availability: { mode: wonder ? 'wonder' : 'everyone' } },
      });
    }
    const field = kind === 'unit' ? 'row' : 'name';
    for (let i = 0; i < 40 && !fieldKeysAround(document.activeElement).includes(field); i++) await wait(25);
    expect(fieldKeysAround(document.activeElement), label).toContain(field);
  }
}, 300_000);
