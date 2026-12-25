// @vitest-environment jsdom
/**
 * A new civilization's city and spy names keep the numbers of their text keys (TXT_KEY_CITY_NAME_<civ>_<n>), which a
 * saved game holds for each city (CvPlayer.cpp 2917-2922). Every name already in the list keeps
 * its number while it stays, whatever is removed, edited or added around it; a removed name leaves a gap and gets its
 * number back if it returns; a new name takes a number above every one used; a plain new list is numbered 0, 1, …
 * (core/schema/civilizationLists.ts numberedNames, ChildRowsEdit.keyNumbers).
 */

import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newCivilization, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { numberedNames, type NameList } from '../src/core/schema/civilizationLists';
import type { ChildRowsEdit, ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { mountOn, savedComponent, tab } from './support/clonedEditor';
import { unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const CITY: NameList = 'Civilization_CityNames';
const rows = (names: string[]): ChildRowsEdit => ({ added: names.map((CityName) => ({ CityName })) });

/** Each city name with the number of its text key, as the mod writes them. */
function keysOf(p: ModProject, kind: 'CITY' | 'SPY' = 'CITY'): string[] {
  // The English table's rows only: every text is written again in the nine other languages.
  const text = generateMod(p).files.find((f) => f.path === 'XML/GameText.xml')?.content ?? '';
  return [...text.matchAll(new RegExp(`Tag="TXT_KEY_${kind}_NAME_[A-Z_]+?_(\\d+)">\\s*<Text>([^<]*)<`, 'g'))].map((m) => `${m[2]}=${m[1]}`);
}
const projectOf = (edit: ChildRowsEdit | undefined, table: NameList = CITY) => {
  const p = newProject('P', 'T');
  const civ = newCivilization('Atlantis');
  civ.lists = { [table]: edit ?? {} };
  p.components.push(civ);
  return p;
};

describe('the numbers of the names', () => {
  it('a plain new list is numbered 0, 1, … in order', () => {
    expect(keysOf(projectOf(rows(['Alpha', 'Beta', 'Gamma'])))).toEqual(['Alpha=0', 'Beta=1', 'Gamma=2']);
  });

  it('append, delete in the middle, edit in the middle, paste and undo keep every other name its number', () => {
    let edit: ChildRowsEdit = rows(['Alpha', 'Beta', 'Gamma']);
    const step = (names: string[], renamed?: { from: string; to: string }) => (edit = numberedNames(CITY, edit, { ...rows(names) }, renamed));
    step(['Alpha', 'Beta', 'Gamma', 'Delta']);
    expect(keysOf(projectOf(edit))).toEqual(['Alpha=0', 'Beta=1', 'Gamma=2', 'Delta=3']);
    step(['Alpha', 'Gamma', 'Delta']);
    expect(keysOf(projectOf(edit))).toEqual(['Alpha=0', 'Gamma=2', 'Delta=3']);
    // A line typed over in place is that name, renamed: it keeps its number.
    step(['Alpha', 'Gamma Bay', 'Delta'], { from: 'Gamma', to: 'Gamma Bay' });
    expect(keysOf(projectOf(edit))).toEqual(['Alpha=0', 'Gamma Bay=2', 'Delta=3']);
    // Pasted names come after every number the list has used (Beta's 1 is never given to another).
    step(['Alpha', 'Epsilon', 'Zeta', 'Gamma Bay', 'Delta']);
    expect(keysOf(projectOf(edit))).toEqual(['Alpha=0', 'Epsilon=4', 'Zeta=5', 'Gamma Bay=2', 'Delta=3']);
    // Undo brings Beta back, with its own number.
    step(['Alpha', 'Beta', 'Epsilon', 'Zeta', 'Gamma Bay', 'Delta']);
    expect(keysOf(projectOf(edit))).toEqual(['Alpha=0', 'Beta=1', 'Epsilon=4', 'Zeta=5', 'Gamma Bay=2', 'Delta=3']);
    expect(validateProject(projectOf(edit)).filter((i) => /hidden numbers 5CAM gives .* are damaged/.test(i.message))).toEqual([]);
  });

  it('a list a format-7 repeat left a gap in keeps the gap when a name is added', () => {
    // Format 7 wrote Alpha, Alpha, Beta as _0, _1, _2; format 8 holds Alpha once (_0) and Beta as _2.
    const migrated: ChildRowsEdit = { ...rows(['Alpha', 'Beta']), keyNumbers: { Alpha: 0, Beta: 2 }, keyNext: 3 };
    expect(keysOf(projectOf(migrated))).toEqual(['Alpha=0', 'Beta=2']);
    const appended = numberedNames(CITY, migrated, rows(['Alpha', 'Beta', 'Gamma']));
    expect(keysOf(projectOf(appended))).toEqual(['Alpha=0', 'Beta=2', 'Gamma=3']);
  });

  it('two names on one number (a hand edit) are refused, and any edit gives each its own', () => {
    const broken: ChildRowsEdit = { ...rows(['Alpha', 'Beta']), keyNumbers: { Alpha: 0, Beta: 0 } };
    expect(validateProject(projectOf(broken)).some((i) => i.field === CITY && /hidden numbers 5CAM gives .* are damaged/.test(i.message))).toBe(true);
    const mended = numberedNames(CITY, broken, rows(['Alpha', 'Beta', 'Gamma']));
    expect(keysOf(projectOf(mended))).toEqual(['Alpha=0', 'Beta=1', 'Gamma=2']);
  });

  it('a name such as "constructor" is a name like any other', () => {
    const edit = numberedNames(CITY, rows(['constructor']), rows(['constructor', '__proto__']));
    expect(keysOf(projectOf(edit))).toEqual(['constructor=0', '__proto__=1']);
  });
});

describe('typing in the box of names', () => {
  const typeArea = (ta: HTMLTextAreaElement, text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, text);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });

  for (const [table, kind] of [
    [CITY, 'CITY'],
    ['Civilization_SpyNames', 'SPY'],
  ] as const) {
    it(`${table}: an appended, a removed and a retyped name leave every other name its key`, async () => {
      const civ = newCivilization('Atlantis');
      const column = table === CITY ? 'CityName' : 'SpyName';
      // As a format-7 file with a name twice leaves it: Beta keeps _2.
      civ.lists = { [table]: { added: [{ [column]: 'Alpha' }, { [column]: 'Beta' }], keyNumbers: { Alpha: 0, Beta: 2 }, keyNext: 3 } };
      const { c, saveProject } = await mountOn([civ], 'Atlantis');
      await tab(c, 'Cities, text and speech');
      const box = () => c.querySelector<HTMLTextAreaElement>(`[data-field="${table}"] textarea`)!;
      const saved = async () => {
        await savedComponent(saveProject, 'Atlantis');
        return keysOf(saveProject.mock.calls.at(-1)![1] as ModProject, kind);
      };
      await typeArea(box(), 'Alpha\nBeta\nGamma');
      expect(await saved()).toEqual(['Alpha=0', 'Beta=2', 'Gamma=3']);
      await typeArea(box(), 'Beta\nGamma');
      expect(await saved()).toEqual(['Beta=2', 'Gamma=3']);
      await typeArea(box(), 'Beta\nGammas');
      expect(await saved()).toEqual(['Beta=2', 'Gammas=3']);
      await typeArea(box(), 'Alpha\nBeta\nGammas');
      expect(await saved()).toEqual(['Alpha=0', 'Beta=2', 'Gammas=3']);
    });
  }
});
