// @vitest-environment jsdom
/**
 * A 0.5.0 project's translations under roles this version gives otherwise, opened in the editor: each shows in the box of its own text, and none is listed as a translation of a text it no longer
 * writes.
 */
import { afterEach, expect, it } from 'vitest';
import { act } from 'react';
import type { ModProject } from '../src/core/types';
import { tab } from './support/clonedEditor';
import { buttonByText, click, mountApp, unmountAll } from './support/renderer';
import { reopened, savedBy050 } from './support/oldRoles';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

async function openTranslations(p: ModProject, name: string, tabName: string) {
  const c = await mountApp(p);
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(name))!);
  await tab(c, tabName);
  const body = c.querySelector<HTMLElement>('.editor [data-fields="translations"]')!;
  const details = body.querySelector('details')!;
  if (!details.open)
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
  return body;
}
const valueIn = (body: HTMLElement, label: string) => body.querySelector<HTMLElement>(`section[aria-label="${label}"]`)?.querySelector<HTMLInputElement>('input[type=text], textarea')?.value;

it('a civilization called as its leader shows the leader’s speech line and texts in their boxes', async () => {
  const body = await openTranslations(reopened(savedBy050().civ).p, 'Bob', 'Cities, text and speech');
  expect(valueIn(body, 'Hello there.')).toBe('Bonjour.');
  expect(body.querySelector('section[aria-label="Translations of texts it no longer writes"]')).toBeNull();
  expect(Array.from(body.querySelectorAll<HTMLInputElement>('input[type=text], textarea')).map((i) => i.value)).toEqual(expect.arrayContaining(['Bobu', 'Bob menait les Bob.']));
});

it('a unit called Help shows its help text’s translation in the Help text box', async () => {
  const body = await openTranslations(reopened(savedBy050().help).p, 'Help', 'Text, art and sound');
  expect(valueIn(body, 'Help text')).toBe('S’il vous plaît');
  expect(valueIn(body, 'Unit name')).toBe('Aide');
  expect(body.querySelector('section[aria-label="Translations of texts it no longer writes"]')).toBeNull();
});

it('a unit called Unit shows its name and help text’s translations in their boxes', async () => {
  const body = await openTranslations(reopened(savedBy050().unit).p, 'Unit', 'Text, art and sound');
  expect(valueIn(body, 'Help text')).toBe('Je vous prie');
  expect(valueIn(body, 'Unit name')).toBe('Unité');
  expect(body.querySelector('section[aria-label="Translations of texts it no longer writes"]')).toBeNull();
});
