// @vitest-environment jsdom
/**
 * What a screen says at the box itself: a number that is refused, an error of the open item, a line break, a blank that
 * keeps nothing, a project that was not closed; and where focus lands when something is opened or fails.
 */
import { act, useState } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newImprovement, newLeagueName, newProject, newPromotion, newUnit } from '../src/core/factory';
import { typedText, writtenText } from '../src/core/gameText';
import { renderModinfo } from '../src/core/modinfo';
import { validateProject } from '../src/core/validate';
import type { ModComponent } from '../src/core/types';
import { searchAdd } from '../src/renderer/src/addChoices';
import { Field, NumberInput } from '../src/renderer/src/ui';
import { field, mountOn, savedComponent, tab } from './support/clonedEditor';
import { buttonByText, click, mountApp, mountElement, typeInto, unmountAll, wait } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const leave = (el: HTMLElement) => act(async () => { el.focus(); el.blur(); });

describe('a number box', () => {
  const box = async (start: number | null, props: Partial<Parameters<typeof NumberInput>[0]>) => {
    const saved: (number | null)[] = [];
    function One() {
      const [value, setValue] = useState(start);
      return <Field label="N"><NumberInput value={value} {...props} onChange={(v) => { saved.push(v); setValue(v); }} /></Field>;
    }
    const c = await mountElement(<One />);
    return { c, input: c.querySelector('input')!, saved, said: () => c.querySelector('.rj-error')?.textContent };
  };

  it.each([
    ['above', { max: 20, integer: true }, '9999', '9999 was not saved, so this is still 3. Type a whole number of 20 or less.'],
    ['below', { min: 1, integer: true }, '-50', '-50 was not saved, so this is still 3. Type a whole number of 1 or more.'],
    ['a fraction', { integer: true }, '2.5', '2.5 was not saved, so this is still 3. Type a whole number.'],
    ['nothing', {}, '', 'No number was typed, so this is still 3. Type a number.'],
  ])('puts its value back and says so: %s', async (_n, props, typed, words) => {
    const { input, saved, said } = await box(3, props);
    await act(async () => input.focus());
    // A number on the way to the one refused is within the limits, and must not stay.
    if (typed.length > 1) await typeInto(input, typed.slice(0, 1) === '-' ? '5' : typed.slice(0, 1));
    await typeInto(input, typed);
    await leave(input);
    expect(input.value).toBe('3');
    expect(saved.at(-1) ?? 3).toBe(3);
    expect(said()).toBe(words);
    await typeInto(input, '4');
    expect(said()).toBeUndefined();
    expect(saved.at(-1)).toBe(4);
  });

  it('is empty again when it was empty', async () => {
    const { input, saved, said } = await box(null, { max: 20, integer: true, allowEmpty: true });
    await act(async () => input.focus());
    await typeInto(input, '9');
    await typeInto(input, '99');
    await leave(input);
    expect([input.value, saved.at(-1)]).toEqual(['', null]);
    expect(said()).toBe('99 was not saved, so the box is still empty. Type a whole number of 20 or less.');
  });
});

describe('an error of the open item', () => {
  it('is said at its box, which is marked, until it is put right', async () => {
    const { c } = await mountOn([newUnit('Raider')], 'Raider');
    const input = () => field(c, 'name')!.querySelector('input')!;
    await typeInto(input(), '');
    await wait(20);
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(field(c, 'name')!.querySelector('.rj-error')!.textContent).toMatch(/no name/);
    await typeInto(input(), 'Rider');
    await wait(20);
    expect(input().hasAttribute('aria-invalid')).toBe(false);
    expect(field(c, 'name')!.querySelector('.rj-error')).toBeNull();
  });

  it('is gone to from “Show it”, on the tab that holds it, at the line its list cannot draw', async () => {
    const unit: ModComponent = { ...newUnit('Sleigh'), lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_XMAS_REINDEER_FLIGHT' }] } } };
    const project = { ...newProject('P', 'T', { typePrefix: 'XMAS' }), components: [unit] };
    expect(validateProject(project).map((i) => i.message)).toContainEqual(expect.stringContaining('is set to “Reindeer Flight” (Modders: PROMOTION_XMAS_REINDEER_FLIGHT), which neither the game nor this mod has'));
    const c = await mountApp(project);
    await click(c.querySelector('#export-blocked-show')!);
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(c.querySelector('.editor [role=tab][aria-selected=true]')!.textContent).toMatch(/^Abilities/);
    expect(document.activeElement!.getAttribute('aria-label')).toMatch(/^Remove “Reindeer Flight”, which this mod does not have from /);
  });
});

describe('a line break in a text', () => {
  it('shows as one, whichever way it is kept, and only where the export stays the same', () => {
    expect(typedText('A[NEWLINE][NEWLINE]B')).toBe('A\n\nB');
    expect(writtenText(typedText('A[NEWLINE]B'))).toBe('A[NEWLINE]B');
    expect(typedText('A[NEWLINE][NEWLINE][NEWLINE]B')).toBe('A[NEWLINE][NEWLINE][NEWLINE]B');
    expect(typedText('[NEWLINE]A')).toBe('[NEWLINE]A');
  });

  it('is typed with Enter, and a mark typed by hand stays while it is typed in', async () => {
    const { c, saveProject } = await mountOn([{ ...newUnit('Raider'), texts: { Help: 'One.[NEWLINE]Two.' } }], 'Raider');
    await tab(c, 'Text');
    const area = field(c, 'texts.Help')!.querySelector('textarea')! as unknown as HTMLInputElement;
    expect(area.value).toBe('One.\nTwo.');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'One.[NEWLINE]Two.!');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(area.value).toBe('One.[NEWLINE]Two.!');
    expect((await savedComponent(saveProject, 'Raider')).texts.Help).toBe('One.[NEWLINE]Two.!');
  });

  it('reaches the Mods screen’s description as the game’s own', () => {
    const p = newProject('P', 'T');
    p.properties.description = 'One.\n\nTwo.';
    expect(renderModinfo({ properties: p.properties, files: [], updateDatabase: [] } as unknown as Parameters<typeof renderModinfo>[0])).toContain('<Description>One.[NEWLINE][NEWLINE]Two.</Description>');
  });
});

describe('a new item that keeps nothing', () => {
  it('says “None yet” in the yields an improvement does not take from its base', async () => {
    const { c } = await mountOn([newImprovement('Grove')], 'Grove');
    await tab(c, 'What it gives');
    const boxes = [...field(c, 'Improvement_Yields')!.querySelectorAll('input')];
    expect(new Set(boxes.map((b) => b.placeholder))).toEqual(new Set(['None yet']));
  });

  it('has no “What it keeps” for an empty promotion or a World Congress name', async () => {
    for (const item of [newPromotion('Drill X'), newLeagueName('Moot')]) {
      const { c } = await mountOn([item], item.name);
      expect(c.querySelector('.editor')!.textContent).not.toMatch(/What it keeps from|Start with no copied effects|in its list below/);
      await unmountAll();
    }
  });

  it('is deleted and duplicated by its kind’s name as written', async () => {
    const { c } = await mountOn([newLeagueName('Moot')], 'Moot');
    expect([...c.querySelectorAll('.fc-delete button')].map((b) => b.textContent)).toEqual(['Duplicate World Congress name', 'Delete World Congress name']);
  });
});

it('“Close project” that could not save says the project was not closed, until a save works', async () => {
  let fail = true;
  const { c } = await mountOn([newUnit('Raider')], 'Raider', { saveProject: () => (fail ? Promise.reject(new Error('EACCES: permission denied')) : Promise.resolve()) });
  await typeInto(field(c, 'name')!.querySelector('input')!, 'Rider');
  await click(buttonByText(c, 'Close project')!);
  await wait(50);
  expect(c.querySelector('.rj-save [role=alert]')!.textContent).toMatch(/^The project was not closed, so your last changes are not lost\. /);
  fail = false;
  await click(buttonByText(c.querySelector('.rj-save')!, 'Try again')!);
  await wait(900);
  expect(c.querySelector('.rj-save')!.textContent).not.toMatch(/not closed/);
});

describe('“Close project” that can never save (its folder is gone)', () => {
  const gone = 'Not saved: the project folder “/x” is not there any more. Put it back, then try again. Your changes are kept while this window stays open.';
  async function refused() {
    const closeProject = vi.fn(() => Promise.resolve());
    const { c } = await mountOn([newUnit('Raider')], 'Raider', { closeProject, saveProject: () => Promise.reject(new Error(gone)) });
    await typeInto(field(c, 'name')!.querySelector('input')!, 'Rider');
    await wait(900);
    // A save that fails by itself asks nothing.
    expect(c.querySelector('dialog')).toBeNull();
    await click(buttonByText(c, 'Close project')!);
    await wait(50);
    return { c, closeProject, dialog: c.querySelector('dialog')! };
  }

  it('asks, says why and what is lost, and closes without saving when told to', async () => {
    const { c, closeProject, dialog } = await refused();
    expect(dialog.textContent).toMatch(/is not there any more.*the changes since the last save are lost/);
    expect(closeProject).not.toHaveBeenCalled();
    await click(buttonByText(dialog, 'Close without saving')!);
    expect(closeProject).toHaveBeenCalledTimes(1);
    expect(c.querySelector('#welcome-title')).toBeTruthy();
    expect(c.querySelector('dialog')).toBeNull();
  });

  it('stays open with the changes when told to, and asks again the next time', async () => {
    const { c, closeProject, dialog } = await refused();
    await click(buttonByText(dialog, 'Keep the project open')!);
    expect(c.querySelector('dialog')).toBeNull();
    expect(closeProject).not.toHaveBeenCalled();
    expect(field(c, 'name')!.querySelector('input')!.value).toBe('Rider');
    await click(buttonByText(c, 'Close project')!);
    await wait(50);
    expect(c.querySelector('dialog')).toBeTruthy();
  });
});

it('a start that fails is said where focus goes', async () => {
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  const c = await mountApp(null, { createProject: () => Promise.reject(new Error('EACCES: permission denied')) });
  await click(buttonByText(c, 'Create project')!);
  await wait(20);
  expect(document.activeElement).toBe(c.querySelector('.rj-notice.rj-bad'));
  expect(scrolled.mock.instances).toContain(document.activeElement);
});

it('the search finds the examples, by what is in them too', () => {
  expect(searchAdd('candy cane', [], false)[0]!.act).toEqual({ example: 'candy-canes' });
  expect(searchAdd('reindeer', [], false).map((r) => r.key)).toContain('example:north-pole');
});

it('the enlarged picture has its own width and its picture’s shape, not the 440px of other dialogs', () => {
  const css = readFileSync('src/renderer/src/styles.css', 'utf8');
  expect(css).toMatch(/dialog\.fc-picture-dialog \{\s*width: fit-content;/);
  const full = /\.fc-picture-full \{([^}]*)\}/g;
  const rule = [...css.matchAll(full)].map((m) => m[1]!).find((r) => r.includes('aspect-ratio'))!;
  expect(rule).not.toMatch(/max-height|(^|\s)height:/);
});
