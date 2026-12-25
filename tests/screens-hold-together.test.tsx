// @vitest-environment jsdom
/**
 * What the check of every screen found: names over one another, things that touch, a list of choices past the edge, a
 * list open before anyone asked, numbers without their place. jsdom draws nothing: a rule of the stylesheet is read.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBuilding, newCivilization, newProcess, newProject, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { oneEnd, shortened, signedNumber, withMinus } from '../src/core/format';
import { WORDS } from '../src/core/vocabulary';
import { translatableTexts } from '../src/core/languages';
import { kindNoun } from '../src/core/registry';
import { baseChildRows, shownOnce } from '../src/core/schema/baseRows';
import { nameLabelOf } from '../src/core/schema/editorLayout';
import type { TweakComponent } from '../src/core/types';
import { CodeList, WithCodeNames } from '../src/renderer/src/ui';
import { listPlace } from '../src/renderer/src/pickerPlace';
import { linksOf, plainNumber, reference } from '../src/renderer/src/tableBrowser';
import { cost, placesAround } from '../src/renderer/src/tipPlace';
import { requestGoTo } from '../src/renderer/src/editors/shared/widgets';
import { mountOn, savedComponent, tab } from './support/clonedEditor';
import { click, typeInto, unmountAll, wait } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);
const read = (name: string) => readFileSync(join(process.cwd(), 'src/renderer/src', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (css: string, selector: string) => css.split('}').find((r) => r.split('{').at(-2)?.trim() === selector)?.split('{').at(-1) ?? '';
const links = (table: string, type: string, label: string) => linksOf(table, reference[table]!.find((r) => r.Type === type)!, false).find((g) => g.label === label)!.to.map((t) => t.words);

describe('things keep apart', () => {
  const css = read('styles.css');
  it('a tick list’s rows are as high as their names, though the list’s own height is limited', () => {
    expect(rule(css, '.checkbox-grid')).toMatch(/max-height/);
    expect(rule(css, '.checkbox-grid')).toMatch(/grid-auto-rows:\s*max-content/);
  });
  it('a button under a number box keeps the gap, though the box’s rule for a screen reader is between them', () => {
    const gap = css.split('}').find((r) => /margin-top:\s*var\(--space-8\)/.test(r) && r.includes(':where(.rj-field, .rj-field > .fc-through) >'))!;
    const selectors = gap.split('{')[0]!;
    document.body.innerHTML = '<div class="editor"><div class="rj-field"><label class="rj-name">Cost</label><input><span class="rj-visually-hidden">A whole number.</span><button>Use it</button><span class="rj-note">Why</span></div></div>';
    expect([...document.querySelectorAll(selectors)].map((e) => e.textContent)).toEqual(['Use it']);
    document.body.innerHTML = '';
  });
  it('a notice and a list for modders look alike whatever their tags', () => {
    expect(rule(css, '.fc-app .rj-notice')).toMatch(/font-family:\s*var\(--font-sans\)/);
    const one = css.split('}').find((r) => r.includes('.fc-app :is(.rj-notice, .fc-note)'))!;
    expect(one).toMatch(/font:\s*inherit/);
    document.body.innerHTML = '<div class="fc-app"><div class="rj-notice"><p>a</p><ul><li>b</li></ul><ul class="fc-problems"></ul></div><section class="fc-note"><p>c</p><ol><li>d</li></ol></section><p>e</p></div>';
    expect([...document.querySelectorAll(one.split('{')[0]!.trim())].map((e) => e.textContent)).toEqual(['a', 'b', 'b', 'c', 'd', 'd']);
    const help = css.split('}').find((r) => r.includes('.fc-plain-list, .rj-body) {'))!;
    document.body.innerHTML = '<div class="fc-inspect"><ol class="rj-body"><li>a</li></ol></div>';
    expect(document.querySelector(help.split('{')[0]!.trim())?.tagName).toBe('OL');
    document.body.innerHTML = '';
  });
  it('a file’s name keeps its comma where it wraps; “(this item)” never breaks', async () => {
    expect(rule(css, '.fc-with-comma::after')).toMatch(/content:\s*','/);
    expect(rule(css, '.fc-explain-group > h3 > .fc-muted')).toMatch(/white-space:\s*nowrap/);
    const { c } = await mountOn([newBuilding('Mill'), newBuilding('Barn')], 'Mill');
    const files = [...c.querySelectorAll('#preview .fc-note')].filter((p) => p.textContent!.startsWith('Files: '));
    expect(files.length).toBeGreaterThan(1);
    for (const p of files) {
      const names = [...p.querySelectorAll('button')];
      // Inside the button that wraps, so it follows the last letter; none after the last name.
      expect(names.map((b) => !!b.querySelector('.fc-with-comma'))).toEqual(names.map((_, i) => i < names.length - 1));
      expect(p.textContent).not.toContain(',');
    }
  });
  it('names break where they may: a code name at its underscores, a setting’s never inside a word', async () => {
    // The column of names is as wide as their longest word; the style's other lists of the kind keep their own columns.
    expect(rule(css, '.fc-app .rj-kv[class="rj-kv"]')).toMatch(/grid-template-columns:\s*minmax\(min-content,/);
    // The browser rounds the column's width down: without the pixel its longest word broke before the last letter.
    expect(rule(css, '.fc-app .rj-kv[class="rj-kv"] > dt')).toMatch(/width:\s*calc\(100% \+ 1px\)/);
    const { c } = await mountOn([newBuilding('Mill')], 'Mill');
    expect(rule(css, '.fc-code-name')).toMatch(/display:\s*inline-block/);
    const line = [...c.querySelectorAll('#preview .fc-plain-list li')].find((li) => li.textContent!.startsWith('Name in the game: '))!;
    expect(line.querySelectorAll('wbr').length).toBe(line.textContent!.split(/(?<=[_/])/).length - 1);
    expect(line.querySelectorAll('.fc-code-name wbr').length).toBeGreaterThan(0);
  });
  it('a code name wider than a line runs on in it, and one that fits moves whole, at the width and text size of the moment', () => {
    let tell = () => {};
    vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { tell = f; } observe() {} disconnect() {} });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: (w: string) => ({ width: w.length * 10 }) } as never);
    let width = 0;
    vi.spyOn(HTMLLIElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    const c = document.createElement('div');
    const root = createRoot(c);
    act(() => root.render(<CodeList><li><WithCodeNames text="It is BUILDING_MILL, then." /></li></CodeList>));
    const boxed = () => c.querySelectorAll('.fc-code-name').length;
    try {
      act(tell); expect(boxed()).toBe(1); // in a closed fold
      width = 100; act(tell); expect(boxed()).toBe(0);
      width = 300; act(tell); expect(boxed()).toBe(1);
      expect(c.textContent).toBe('It is BUILDING_MILL, then.');
    } finally { act(() => root.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); }
  });
  it('a list of settings with no room for two columns has each value under its name', () => {
    expect(rule(css, '.fc-app :has(> .rj-kv[class="rj-kv"])')).toMatch(/container-type:\s*inline-size/);
    expect(css).toMatch(/@container \(max-width: 13rem\) \{\s*\.fc-app \.rj-kv\[class="rj-kv"\] \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });
  it('what the app focuses wears its ring; a tick in a row of boxes stands in the boxes’ row', () => {
    expect(rule(css, ':where(.fc-app [tabindex="-1"]:not(h1, h2, h3, h4):focus-visible)')).toMatch(/outline:\s*var\(--focus-width\) solid var\(--accent\)/);
    expect(rule(css, '.rj-form-grid:has(> .rj-field) > .rj-check')).toMatch(/subgrid/);
    // The boxes are in row 3 of the style's grid.
    expect(rule(css, '.rj-form-grid:has(> .rj-field) > .rj-check > *')).toMatch(/grid-row:\s*3/);
    // One in a row of its own (the grammar of a name) is still nearer to its language's boxes than to the next one's.
    expect(rule(css, '.fc-language-row + .fc-language-row')).toMatch(/margin-top:\s*var\(--space-12\)/);
  });
  it('an open list of choices lies over a message at the foot', () => {
    // The style's own rule for a list has four classes' weight.
    expect(rule(css, '.fc-app .rj-anchor > .rj-popover.fc-picker-list:not([popover])')).toMatch(/z-index:\s*calc\(var\(--z-dock\) \+ 1\)/);
  });
  it('an element there for a “Go to” alone is a class, so what it holds keeps the gap under the name', async () => {
    const { c } = await mountOn([{ ...newTweak('A change'), area: 'building', row: { existing: 'BUILDING_CATHEDRAL' } } as TweakComponent], 'A change');
    await tab(c, 'What it gives');
    const food = c.querySelector('[data-field="Building_YieldChanges.YIELD_FOOD"]')!;
    expect(food.className).toBe('fc-through');
    expect(food.previousElementSibling!.className).toBe('rj-name');
    expect(rule(css, '.editor .rj-field > .rj-name + .fc-through > :first-child')).toMatch(/margin-top/);
  });
});

it('“Go to” opens the group of the setting, not the section of what an item keeps, which names it too', async () => {
  const focus = newProcess('Harvest');
  // Based on nothing, as a damaged file has it: only then are both there with the setting's group shut.
  const { c } = await mountOn([{ ...focus, row: {} } as unknown as typeof focus], 'Harvest');
  expect(c.querySelectorAll('[data-fields~="Process_Flavors"]').length).toBe(2);
  requestGoTo('Process_Flavors', focus.id);
  await wait(200);
  expect(document.activeElement!.closest('[data-field="Process_Flavors"]')).not.toBeNull();
});

describe('a list of choices', () => {
  const room = { top: 60, bottom: 700 };
  it('opens under its box where there is room, over it where there is more above, and never higher than the room', () => {
    expect(listPlace({ top: 100, bottom: 136 }, room)).toEqual({});
    expect(listPlace({ top: 600, bottom: 636 }, room)).toMatchObject({ top: 'auto', bottom: '100%', maxHeight: 260 });
    expect(listPlace({ top: 200, bottom: 236 }, { top: 60, bottom: 400 })).toEqual({ maxHeight: 154 });
    expect(listPlace({ top: 200, bottom: 236 }, { top: 60, bottom: 300 })).toMatchObject({ bottom: '100%', maxHeight: 130 });
  });
  it('stays closed when a “Go to” leads to its box, and opens on a press or a key', async () => {
    const { c } = await mountOn([newUnit('Ranger')], 'Ranger');
    await act(async () => requestGoTo('row.new'));
    await wait(100);
    const box = document.activeElement as HTMLInputElement;
    expect(box.getAttribute('role')).toBe('combobox');
    expect(c.querySelector('.fc-picker-list')).toBeNull();
    await click(box);
    expect(c.querySelector('.fc-picker-list')).not.toBeNull();
  });
});

it('a tip keeps clear of the window’s edge', () => {
  const window = { width: 1000, height: 700 };
  const size = { width: 300, height: 100 };
  const at = (left: number) => ({ left, top: 100, right: left + 300, bottom: 200 });
  expect(cost(at(700), [], [], window)).toBeGreaterThan(cost(at(690), [], [], window));
  const best = placesAround({ left: 940, right: 990, top: 100, bottom: 120 }, size, [], window).find((p) => cost(p, [], [], window) === 0)!;
  expect(window.width - best.right).toBeGreaterThanOrEqual(8);
});

describe('words', () => {
  it('a text with the game’s code for a line break keeps the name of its box in Other languages', () => {
    for (const words of ['First.[NEWLINE][NEWLINE]Second.', 'First.\n\nSecond.', 'First.\n\n\nSecond.']) {
      const [t] = translatableTexts([{ tag: 'T', text: 'First.[NEWLINE][NEWLINE]Second.', key: 'TXT_KEY_{ITEM}_PEDIA' }], [{ key: 'texts.Civilopedia', label: 'Civilopedia text', words }]);
      expect(t!.box, words).toBe('Civilopedia text');
    }
  });
  it('a game speed’s steps are numbered from 1', () => {
    expect(links('GameSpeeds', 'GAMESPEED_QUICK', 'Game length').slice(0, 2)).toEqual(['Step 1: 50 turns of 60 years each', 'Step 2: 30 turns of 40 years each']);
  });
  it('a row the game holds twice is shown once; steps of a placed list that say the same each stay', async () => {
    expect(baseChildRows('Unit_AITypes', 'UNIT_INQUISITOR')).toHaveLength(2);
    expect(shownOnce(baseChildRows('Unit_AITypes', 'UNIT_INQUISITOR'))).toHaveLength(1);
    const army = baseChildRows('MultiUnitFormation_SlotEntries', 'MUFORMATION_BASIC_CITY_ATTACK_FORCE');
    expect(shownOnce(army)).toEqual(army);
    const { c, saveProject } = await mountOn([{ ...newTweak('A change'), area: 'unit', row: { existing: 'UNIT_INQUISITOR' } } as TweakComponent], 'A change');
    await tab(c, 'Type and role');
    const rows = c.querySelectorAll('[data-field="Unit_AITypes"] [data-kept-row]');
    expect([...rows].map((r) => r.querySelector('.rj-grow')!.textContent)).toEqual(['Role: Inquisitor']);
    // Its one Remove takes both of the game's rows out: they have one key.
    await click(rows[0]!.querySelector('button')!);
    expect((await savedComponent(saveProject, 'A change')).lists!.Unit_AITypes!.removed).toHaveLength(1);
  });
  it('a value in words stands after a colon; a resource’s improvement is named once', () => {
    const p = newProject('P', 'D');
    p.components.push(
      { ...newTweak('A'), area: 'promotion', row: { existing: 'PROMOTION_BLITZ' }, ext: { noPrereqOr: true } } as unknown as TweakComponent,
      { ...newTweak('B'), area: 'unit', row: { existing: 'UNIT_WARRIOR' }, columns: { PrereqTech: 'TECH_MINING', Combat: 9 } } as TweakComponent,
      { ...newTweak('C'), area: 'resource', row: { existing: 'RESOURCE_WHEAT' }, lists: { Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_MINE' }] } } } as TweakComponent
    );
    const said = generateMod(p).explain.flatMap((e) => e.details).join('\n');
    expect(said).toMatch(/Needs one of these first: .+ → none/);
    expect(said).toMatch(/: none → Mining/);
    expect(said).toMatch(/[a-z)] 8 → 9/);
    expect(said).toContain('Improvement that connects it: Mine');
  });
  it('words cut short or quoted end once', () => {
    expect(shortened('I see everyone, you know. Do not hide.', 26)).toBe('I see everyone, you know…');
    expect(shortened('the Knight it replaces, which', 25)).toBe('the Knight it replaces…');
    expect(shortened('Short.', 6)).toBe('Short.');
    expect(oneEnd('Its words: Help text “Every city begins with a free Granary.”.')).toBe('Its words: Help text “Every city begins with a free Granary.”');
    expect(oneEnd('Says “One.”. Then “two”.')).toBe('Says “One.” Then “two”.');
    const p = newProject('P', 'D');
    p.components.push({ ...newBuilding('Mill'), texts: { Help: 'Every city begins with a free Granary.', Strategy: `${'It grinds. '.repeat(5)}Then, it grinds more and more.` } });
    const said = generateMod(p).explain.flatMap((e) => e.details).find((d) => d.startsWith('Its words: '))!;
    expect(said).toMatch(/free Granary\.”/);
    expect(said).toMatch(/[^.,]…”$/);
  });
  it('the summary does not claim an effect for a number that has none', () => {
    const says = (value: number) => {
      const p = newProject('P', 'D');
      p.components.push(
        ...([['building', 'BUILDING_LIBRARY', 'CapturePlunderModifier'], ['technology', 'TECH_MINING', 'UnitBaseHealModifier'], ['trait', 'TRAIT_AMPHIB_WARLORD', 'PlunderModifier']] as const)
          .map(([area, existing, column]) => ({ ...newTweak(area), area, row: { existing }, columns: { [column]: value } }) as TweakComponent)
      );
      return generateMod(p).explain.flatMap((e) => e.details).filter((d) => d.startsWith('Changes: '));
    };
    expect(says(50).map((d) => d.endsWith('50 (only whole hundreds count: this does nothing).'))).toEqual([true, true, true]);
    expect(says(-50).map((d) => d.endsWith('-50 (only whole hundreds count: this takes all of it away).'))).toEqual([true, true, true]);
    expect(says(100).map((d) => d.endsWith('100.'))).toEqual([true, true, true]);
    // A new civilization's own ability says its settings on one line.
    const ability = (value: number) => {
      const p = newProject('P', 'D');
      const civ = newCivilization('Frisia');
      civ.ext.ability = { ...civ.ext.ability, name: 'Raiders', columns: { ...civ.ext.ability.columns, PlunderModifier: value } };
      p.components.push(civ);
      return generateMod(p).explain.flatMap((e) => e.details).find((d) => d.startsWith('Raiders: '));
    };
    expect(ability(50)).toBe('Raiders: Gold from plunder: 50% (only whole hundreds count: this does nothing).');
    expect(ability(100)).toBe('Raiders: Gold from plunder: 100%.');
  });
  it('names in one spelling, numbers as people write them', () => {
    expect([WORDS.keep(-1), WORDS.keep('-15 (as before)'), WORDS.keep('Sub-Saharan'), signedNumber(-2), signedNumber(3)]).toEqual(['Keep (−1)', 'Keep (−15 (as before))', 'Keep (Sub-Saharan)', '−2', '+3']);
    expect(links('UnitPromotions', 'PROMOTION_DEFENSIVE_EMBARKATION', 'Units that start with it')).toContain('Marine');
    expect(kindNoun('concept')).toBe('Civilopedia page');
    expect(['0.0', '0.0f', '0.75f', '1.50', '12', 'IV.2'].map(plainNumber)).toEqual(['0', '0', '0.75', '1.5', '12', 'IV.2']);
    expect(withMinus('University 160. -1: none (-2), 8-1')).toBe('University 160. −1: none (−2), 8-1');
    const wonder = newBuilding('Oracle');
    expect(nameLabelOf(wonder, 'Building name')).toBe('Building name');
    wonder.ext.availability = { ...wonder.ext.availability, mode: 'wonder' } as typeof wonder.ext.availability;
    expect(nameLabelOf(wonder, 'Building name')).toBe('Wonder name');
  });
  it('a translation’s box grows with it and stays one line of text', async () => {
    const unit = newUnit('Ranger');
    unit.translations = [];
    const { c, saveProject } = await mountOn([unit], 'Ranger');
    await tab(c, 'Text, art and sound');
    const fold = c.querySelector<HTMLElement>('.editor [data-fields="translations"] details') as HTMLDetailsElement;
    await act(async () => { fold.open = true; fold.dispatchEvent(new Event('toggle')); });
    await click([...fold.querySelectorAll('label')].find((l) => l.textContent === 'French')!.querySelector('input')!);
    const box = fold.querySelector<HTMLTextAreaElement>('textarea.fc-grows')!;
    await typeInto(box, 'Le garde\nforestier');
    expect((await savedComponent(saveProject, 'Ranger')).translations![0]!.words.fr_FR).toBe('Le garde forestier');
  });
});
