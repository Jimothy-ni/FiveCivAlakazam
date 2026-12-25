// @vitest-environment jsdom
/** A name is found however its apostrophe, quotation marks, hyphen or minus sign is written, in every search of the app. */
import { afterEach, describe, expect, it } from 'vitest';
import { plainSigns } from '../src/core/format';
import { newProject, newUnit } from '../src/core/factory';
import { searchRules } from '../src/core/schema/ruleTopics';
import { searchAdd, searchAddByWords } from '../src/renderer/src/addChoices';
import { findByValue, findItems } from '../src/renderer/src/tableBrowser';
import { choiceMatches, foldSearch } from '../src/renderer/src/ui';
import { buttonByText, click, mountApp, typeInto, unmountAll } from './support/renderer';

afterEach(() => unmountAll());
const APOSTROPHES = ["'", '’', '‘', 'ʼ', '`', '´', '′', '＇'];

describe('a search takes signs that look alike as one', () => {
  it('apostrophes, double quotes, and hyphens, dashes and minus signs', () => {
    for (const a of APOSTROPHES) expect(foldSearch(`satrap${a}s court`), a).toBe(foldSearch('Satrap’s Court'));
    for (const q of ['"', '“', '”', '„', '«', '»']) expect(foldSearch(`${q}Toy`), q).toBe(foldSearch('“Toy'));
    for (const h of ['-', '‐', '‑', '–', '—', '−', '']) expect(foldSearch(`City${h}state`), h).toBe('citystate');
    expect(plainSigns('−5 “it’s”')).toBe('-5 "it\'s"');
    // Other letters stay apart.
    expect(foldSearch('Satrap’s')).not.toBe(foldSearch('Satraps'));
  });

  it('in Add to your mod, in a list of choices and among the game rules', () => {
    for (const a of APOSTROPHES) {
      const found = (q: string) => searchAdd(q, [], false).map((r) => r.words).join('|');
      expect(found(`satrap${a}s court`), a).toContain('Satrap’s Court');
      expect(found(`hwach${a}a`), a).toContain('Hwach’a');
      expect(found(`king solomon${a}s mines`), a).toContain('King Solomon’s Mines');
      expect(searchAddByWords(`make satrap${a}s cheaper`, [], false).length).toBe(searchAddByWords('make satrap’s cheaper', [], false).length);
      expect(choiceMatches({ value: 'BUILDING_X', label: 'Satrap’s Court' }, foldSearch(`satrap${a}s`))).toBe(true);
      expect(searchRules(`city${a}s strength`)?.map((r) => r.name)).toEqual(searchRules('city’s strength')?.map((r) => r.name));
    }
    expect(searchRules('city’s')!.length).toBeGreaterThan(0);
    expect(searchRules('city–state')?.length).toBe(searchRules('city-state')?.length);
  });

  it('in Look up the game', () => {
    for (const a of APOSTROPHES) {
      const term = foldSearch(`satrap${a}s court`);
      expect(findItems(term, false).map((f) => f.label), a).toContain('Satrap’s Court');
      expect(findByValue('Civilization_BuildingClassOverrides', term).length, a).toBeGreaterThan(0);
    }
  });

  it('in the side list and in a file of the preview', async () => {
    const project = newProject('P', 'T');
    for (let i = 0; i < 9; i++) project.components.push(newUnit(i ? `Ship ${i}` : 'King’s Own'));
    const c = await mountApp(project);
    await typeInto(c.querySelector<HTMLInputElement>('#find-component')!, "king's");
    expect([...c.querySelectorAll('#component-rows .fc-nav-name')].map((e) => e.textContent)).toEqual(['King’s Own']);
    await click(buttonByText(c.querySelector('#preview')!, /^Files/)!);
    await typeInto(c.querySelector<HTMLInputElement>('[aria-label="Find in this file"]')!, "king's own");
    expect(c.querySelectorAll('#preview .fc-hit').length).toBeGreaterThan(0);
  });
});
