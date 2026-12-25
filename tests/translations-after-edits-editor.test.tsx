// @vitest-environment jsdom
/**
 * The "Other languages" fold under real typing: the untranslated filter keeps the
 * text being typed until the typist leaves it; texts of one English translated differently are shown and can be made
 * one; a name's grammar is offered for a long name too.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newUnit } from '../src/core/factory';
import type { UnitComponent } from '../src/core/types';
import { mountOn, savedComponent, tab } from './support/clonedEditor';
import { buttonByText, click, typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const ranger = (name = 'Ranger', translations?: UnitComponent['translations']) => {
  const unit = newUnit(name);
  unit.row = { ...unit.row, new: 'UNIT_MUSKETMAN' };
  unit.texts = { Help: 'A frontier marksman.' };
  unit.translations = translations;
  return unit;
};
const fold = (c: HTMLElement) => c.querySelector<HTMLElement>('.editor [data-fields="translations"]')!;
async function openFold(c: HTMLElement) {
  const details = fold(c).querySelector('details')!;
  if (!details.open)
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
  return fold(c);
}
const check = async (body: HTMLElement, label: string) => {
  const choice = Array.from(body.querySelectorAll('label.rj-check')).find((x) => x.textContent?.startsWith(label))!;
  await click(choice.querySelector('input')!);
};
const boxes = (body: HTMLElement) => Array.from(body.querySelectorAll<HTMLInputElement>('textarea.fc-grows'));
/** Move focus the way a Tab press or a click does: the old box loses it (focusout), the new one gets it. */
const moveFocus = (to: HTMLElement) =>
  act(async () => {
    to.focus();
  });

describe('the untranslated filter and the typist', () => {
  it('keeps the box being typed in, letter by letter and by paste, until focus leaves its text', async () => {
    const { c, saveProject } = await mountOn([ranger()], 'Ranger');
    await tab(c, 'Text, art and sound');
    const body = await openFold(c);
    await check(body, 'French');
    await check(body, 'Show untranslated');
    const [name, help] = boxes(body);
    await moveFocus(help!);
    let typed = '';
    for (const ch of 'Un tireur.') {
      typed += ch;
      await typeInto(help!, typed);
      expect(help!.isConnected).toBe(true);
      expect(document.activeElement).toBe(help);
    }
    expect(boxes(body)).toHaveLength(2);
    // A paste replaces the words at once.
    await typeInto(help!, 'Un tireur des bois.');
    expect(help!.isConnected).toBe(true);
    expect(help!.value).toBe('Un tireur des bois.');
    // Moving on (Tab, or a click into the next text): the translated text leaves the list, the next box keeps focus.
    await moveFocus(name!);
    expect(help!.isConnected).toBe(false);
    expect(name!.isConnected).toBe(true);
    expect(document.activeElement).toBe(name);
    await typeInto(name!, 'Rôdeur');
    expect(name!.isConnected).toBe(true);
    const saved = await savedComponent<UnitComponent>(saveProject, 'Ranger');
    expect(saved.translations!.find((t) => t.key === 'TXT_KEY_UNIT_{ITEM}_HELP')!.words.fr_FR).toBe('Un tireur des bois.');
  });

  it('keeps a text while its last missing language is typed', async () => {
    const { c } = await mountOn([ranger('Ranger', [{ key: 'TXT_KEY_UNIT_{ITEM}', of: 'Ranger', words: { fr_FR: 'Rôdeur' } }])], 'Ranger');
    await tab(c, 'Text, art and sound');
    const body = await openFold(c);
    await check(body, 'German');
    await check(body, 'Show untranslated');
    const name = body.querySelector<HTMLElement>('[data-field="translations#TXT_KEY_UNIT_{ITEM}"]')!;
    const german = boxes(name)[1]!;
    await moveFocus(german);
    await typeInto(german, 'W');
    await typeInto(german, 'Waldläufer');
    expect(german.isConnected).toBe(true);
    expect(document.activeElement).toBe(german);
    // Focus leaving the fold altogether lets the translated text go.
    await act(async () => {
      german.blur();
    });
    expect(german.isConnected).toBe(false);
  });
});

describe('texts of one English translated differently', () => {
  it('shows each translation and makes them one with the one chosen', async () => {
    const unit = ranger('Ranger', [
      { key: 'TXT_KEY_UNIT_{ITEM}_HELP', of: 'A frontier marksman.', words: { fr_FR: 'Allez' } },
      { key: 'TXT_KEY_UNIT_{ITEM}_STRATEGY', of: 'A frontier marksman.', words: { fr_FR: 'Venez' } },
    ]);
    const { c, saveProject } = await mountOn([unit], 'Ranger');
    await tab(c, 'Text, art and sound');
    const body = await openFold(c);
    const help = body.querySelector<HTMLElement>('[data-field="translations#TXT_KEY_UNIT_{ITEM}_HELP"]')!;
    expect(help.textContent).toMatch(/3 texts have this English but different translations/);
    expect(help.textContent).toMatch(/French “Allez”/);
    expect(help.textContent).toMatch(/French “Venez”/);
    expect(help.textContent).toMatch(/no translation: the English shows/);
    await click(buttonByText(help, /Use French “Venez” for all/)!);
    const saved = await savedComponent<UnitComponent>(saveProject, 'Ranger');
    expect(saved.translations!.map((t) => [t.key, t.words.fr_FR]).sort()).toEqual([
      ['TXT_KEY_UNIT_{ITEM}_HELP', 'Venez'],
      ['TXT_KEY_UNIT_{ITEM}_PEDIA', 'Venez'],
      ['TXT_KEY_UNIT_{ITEM}_STRATEGY', 'Venez'],
    ]);
    expect(fold(c).textContent).not.toMatch(/different translations/);
  });

  it('counts a text untranslated while one of its roles has no words', async () => {
    const unit = ranger('Ranger', [{ key: 'TXT_KEY_UNIT_{ITEM}_HELP', of: 'A frontier marksman.', words: { fr_FR: 'Allez' } }]);
    const { c } = await mountOn([unit], 'Ranger');
    await tab(c, 'Text, art and sound');
    const body = await openFold(c);
    expect(body.textContent).toMatch(/Show untranslated texts only \(2 of 2\)/);
  });
});

describe('a long name keeps its grammar', () => {
  for (const length of [80, 81]) {
    it(`offers the grammar of a name of ${length} letters`, async () => {
      const name = `R${'a'.repeat(length - 1)}`;
      const { c } = await mountOn([ranger(name)], name.slice(0, 20));
      await tab(c, 'Text, art and sound');
      const body = await openFold(c);
      await check(body, 'French');
      expect(Array.from(body.querySelectorAll('summary')).map((s) => s.textContent)).toContain('Grammar of a name');
    });
  }
});
