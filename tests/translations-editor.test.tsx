// @vitest-environment jsdom
/**
 * An item's "Other languages" fold, as a beginner sees it: placed at the end of the tab that
 * holds its words, never a tab of its own; every text the item writes listed once with its box's words; a box per
 * ticked language, its blank saying the English shows; typing saves a translation; a translation of words the item no
 * longer writes is listed to move or remove.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newCivilization, newUnit } from '../src/core/factory';
import { namesEdit } from './support/lists';
import { areaLayout, TRANSLATIONS_SLOT } from '../src/core/schema/editorLayout';
import type { UnitComponent } from '../src/core/types';
import { mountOn, savedComponent, tab, tabNames } from './support/clonedEditor';
import { click, typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const ranger = (translations?: UnitComponent['translations']) => {
  const unit = newUnit('Ranger');
  unit.row = { ...unit.row, new: 'UNIT_MUSKETMAN' };
  unit.texts = { Help: 'A frontier marksman.' };
  unit.translations = translations;
  return unit;
};
const fold = (c: HTMLElement) => c.querySelector<HTMLElement>('.editor [data-fields="translations"]');
async function openFold(c: HTMLElement) {
  const details = fold(c)!.querySelector('details')!;
  await act(async () => {
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
  });
  return fold(c)!;
}

describe('the Other languages fold', () => {
  it('closes the tab of the item’s words, with no tab of its own', async () => {
    expect(areaLayout('unit', 'new')!.tabs.find((t) => t.slots.includes(TRANSLATIONS_SLOT))!.label).toBe('Text, art and sound');
    expect(areaLayout('defines', 'change')!.tabs.some((t) => t.slots.includes(TRANSLATIONS_SLOT))).toBe(false);
    const { c } = await mountOn([ranger()], 'Ranger');
    expect(tabNames(c)).not.toContain('Other languages');
    await tab(c, 'Text, art and sound');
    expect(fold(c)!.querySelector('summary')!.textContent).toBe('Other languages');
  });

  it('lists each text once by its box, a box per ticked language, and saves what is typed under the text’s role', async () => {
    const { c, saveProject } = await mountOn([ranger()], 'Ranger');
    await tab(c, 'Text, art and sound');
    const body = await openFold(c);
    expect(body.textContent).toMatch(/A text you leave empty shows that player your English words/);
    expect(body.textContent).toMatch(/Tick a language above to translate its 2 texts/);
    const french = Array.from(body.querySelectorAll<HTMLLabelElement>('label.rj-check')).find((l) => l.textContent === 'French')!;
    await click(french.querySelector('input')!);
    // Its help text is also its blank Strategy and Civilopedia texts: one entry, translated once for all three.
    expect(Array.from(body.querySelectorAll('h3')).map((h) => h.textContent)).toEqual(['Unit name', 'Help text']);
    const boxes = body.querySelectorAll<HTMLInputElement>('textarea.fc-grows');
    expect(boxes).toHaveLength(2);
    expect(body.textContent).toMatch(/someone playing in French sees the English above\./);
    await typeInto(boxes[1]!, 'Un tireur.');
    const saved = await savedComponent<UnitComponent>(saveProject, 'Ranger');
    expect(saved.translations!.map((t) => t.key).sort()).toEqual(['TXT_KEY_UNIT_{ITEM}_HELP', 'TXT_KEY_UNIT_{ITEM}_PEDIA', 'TXT_KEY_UNIT_{ITEM}_STRATEGY']);
    expect(saved.translations![0]).toMatchObject({ of: 'A frontier marksman.', words: { fr_FR: 'Un tireur.' } });
    expect(fold(c)!.querySelector('summary')!.textContent).toBe('Other languages 1 of 2 translated');
  });

  it('keeps the line break of a short translation while it is typed in; a name typed anew stays on one line', async () => {
    const entry = (role: string, of: string, fr_FR: string) => ({ key: `TXT_KEY_UNIT_{ITEM}${role}`, of, words: { fr_FR } });
    const { c, saveProject } = await mountOn([ranger([entry('_HELP', 'A frontier marksman.', 'Un tireur[NEWLINE]des bois.'), entry('', 'Ranger', 'Rôdeur')])], 'Ranger');
    await tab(c, 'Text, art and sound');
    const box = (words: RegExp) => [...fold(c)!.querySelectorAll('textarea')].find((b) => words.test(b.value))!;
    const french = async (role: string) => (await savedComponent<UnitComponent>(saveProject, 'Ranger')).translations!.find((t) => t.key === `TXT_KEY_UNIT_{ITEM}${role}`)!.words.fr_FR;
    await typeInto(box(/tireur/), `${box(/tireur/).value}!`);
    expect((await french('_HELP'))!.replace('[NEWLINE]', '\n')).toBe('Un tireur\ndes bois.!');
    await typeInto(box(/Rôdeur/), 'Rôdeur\ngris');
    expect(await french('')).toBe('Rôdeur gris');
  });

  it('Enter puts no line break into an adjective or any other text of one line; a sentence takes one', async () => {
    const civ = newCivilization('Frisia');
    civ.texts = { ...civ.texts, Adjective: 'Frisian' };
    civ.translations = [{ key: 'TXT_KEY_CIVILIZATION_{ITEM}_ADJECTIVE', of: 'Frisian', words: { fr_FR: 'frison' } }];
    const { c, saveProject } = await mountOn([civ], 'Frisia');
    for (const name of tabNames(c)) { await tab(c, name.replace(/\d+$/, '').trim()); if (fold(c)) break; }
    const body = await openFold(c);
    const kept = async (english: string) => {
      const section = [...body.querySelectorAll('.fc-one-text')].find((s) => s.querySelector('.rj-words')!.textContent === english)!;
      await typeInto(section.querySelector<HTMLTextAreaElement>('textarea')!, 'un\ndeux');
      return (await savedComponent(saveProject, 'Frisia')).translations!.find((x) => x.of === english)!.words.fr_FR!.replace('[NEWLINE]', '\n');
    };
    expect(await kept('Frisian')).toBe('un deux');
    // Filled in by 5CAM: a heading of one line, and a sentence.
    expect(await kept('Leader of Frisia')).toBe('un deux');
    expect(await kept('Frisia awaits its history.')).toBe('un\ndeux');
  });

  it('marks a text whose English changed, keeps it on Keep; lists a text gone and words in an unknown language, each removable', async () => {
    const { c, saveProject } = await mountOn(
      [
        ranger([
          { key: 'TXT_KEY_UNIT_{ITEM}', of: 'Old Ranger', words: { fr_FR: 'Rôdeur' } },
          { key: 'TXT_KEY_UNIT_{ITEM}_GONE', of: 'Old words', words: { de_DE: 'Alte Wörter' } },
          { key: 'TXT_KEY_UNIT_{ITEM}_HELP', of: 'A frontier marksman.', words: { pt_BR: 'Um atirador.' } },
        ]),
      ],
      'Ranger'
    );
    await tab(c, 'Text, art and sound');
    const body = fold(c)!;
    expect(body.querySelector('details')!.open).toBe(true);
    expect(body.querySelector<HTMLInputElement>('textarea.fc-grows')!.value).toBe('Rôdeur');
    const name = body.querySelector<HTMLElement>('[data-field="translations#TXT_KEY_UNIT_{ITEM}"]')!;
    expect(name.textContent).toMatch(/Its English has changed since you translated it\. It was “Old Ranger”/);
    expect(body.querySelector('section[aria-label="Translations of texts it no longer writes"]')!.textContent).toMatch(/For “Old words”: German: Alte Wörter/);
    const unknown = body.querySelector('section[aria-label="Words in a language the game does not have"]')!;
    expect(unknown.textContent).toMatch(/“pt_BR” for “A frontier marksman\.”: Um atirador\./);
    await click(Array.from(name.querySelectorAll('button')).find((b) => b.textContent === 'Keep the translation')!);
    await click(unknown.querySelector('button')!);
    const saved = await savedComponent<UnitComponent>(saveProject, 'Ranger');
    expect(saved.translations).toEqual([
      { key: 'TXT_KEY_UNIT_{ITEM}', of: 'Ranger', words: { fr_FR: 'Rôdeur' } },
      { key: 'TXT_KEY_UNIT_{ITEM}_GONE', of: 'Old words', words: { de_DE: 'Alte Wörter' } },
    ]);
  });

  it('puts a list’s words under one heading, and can show the untranslated texts only', async () => {
    const civ = newCivilization('Frontier Folk');
    civ.lists = { Civilization_CityNames: namesEdit('CityName', ['Homestead', 'Prairie']) };
    civ.translations = [{ key: 'TXT_KEY_CIVILIZATION_{ITEM}_SHORT_DESC', of: 'Frontier Folk', words: { fr_FR: 'Gens de la Frontière' } }];
    const { c } = await mountOn([civ], 'Frontier Folk');
    await tab(c, 'Cities, text and speech');
    const body = fold(c)!;
    const cities = body.querySelector('section[aria-label="City names"]')!;
    expect(cities.querySelectorAll('h3')).toHaveLength(1);
    expect(Array.from(cities.querySelectorAll('section')).map((s) => s.getAttribute('aria-label'))).toEqual(['Homestead', 'Prairie']);
    const only = Array.from(body.querySelectorAll<HTMLLabelElement>('label.rj-check')).find((l) => l.textContent?.startsWith('Show untranslated texts only'))!;
    await click(only.querySelector('input')!);
    expect(body.textContent).not.toMatch(/Gens de la Frontière/);
    expect(body.querySelector('section[aria-label="City names"]')).not.toBeNull();
  });

  it('Go to on a translation’s problem lands on that text, from another tab', async () => {
    const unit = ranger([{ key: 'TXT_KEY_UNIT_{ITEM}_HELP', of: 'Old help.', words: { fr_FR: 'Un tireur.' } }]);
    const { c } = await mountOn([unit], 'Ranger');
    const { issueField, focusField } = await import('../src/renderer/src/editors/shared/widgets');
    const { validateProject } = await import('../src/core/validate');
    const { newProject } = await import('../src/core/factory');
    const p = newProject('P', 'T');
    p.components.push(unit);
    const issue = validateProject(p).find((i) => i.componentId === unit.id && i.field?.startsWith('translations'))!;
    expect(issue.field).toBe('translations#TXT_KEY_UNIT_{ITEM}_HELP');
    await tab(c, 'Text, art and sound');
    await act(async () => {
      focusField(issueField(issue)!);
      await new Promise((r) => setTimeout(r, 60));
    });
    const text = c.querySelector('[data-field="translations#TXT_KEY_UNIT_{ITEM}_HELP"]')!;
    expect(text.contains(document.activeElement)).toBe(true);
  });
});
