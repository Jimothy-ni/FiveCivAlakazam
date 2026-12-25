// @vitest-environment jsdom
// Undo and Redo as a person meets them: the buttons in the top bar, Ctrl+Z and Ctrl+Y, the Edit menu, and what a text box
// takes back itself. jsdom has no undo of its own, so where the browser's matters it is played here as Chromium does it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newCivilization, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { buttonByText, click, key, mountApp, wait } from './support/renderer';
import type { FiveCamApi } from '../src/preload/api';

const project = (): ModProject => ({ ...newProject('Mod', 'me'), components: [{ ...newUnit('Rider'), id: 'unit' }, { ...newBuilding('Hall'), id: 'hall' }] });
const history = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.fc-history button'));
const said = () => document.querySelector('.fc-history-said')!.textContent;
const open = (c: HTMLElement, name: string) => click(Array.from(c.querySelectorAll('#side button')).find((b) => b.textContent!.startsWith(name))!);
const heading = () => document.querySelector('#editor-heading')!.textContent;
const box = (field: string) => document.querySelector<HTMLInputElement>(`#main [data-field="${field}"] input, #main input[data-field="${field}"], #main [data-field="${field}"] textarea`)!;
const ctrl = (k: string, more: KeyboardEventInit = {}) => key(document.activeElement ?? document.body, { key: k, ctrlKey: true, ...more });

/** Type at the end, letter by letter, with the events a browser sends. */
const type = async (el: HTMLInputElement | HTMLTextAreaElement, letters: string, inputType = 'insertText') => {
  await act(async () => { if (document.activeElement !== el) el.focus(); });
  // Each key by itself, as each is a press of its own.
  for (const l of inputType === 'insertText' ? letters : [letters]) await act(async () => {
    el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType, data: l }));
    put(el, el.value + l, inputType, l);
  });
};
const backspace = (el: HTMLInputElement) => act(async () => {
  el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'deleteContentBackward' }));
  put(el, el.value.slice(0, -1), 'deleteContentBackward');
});
const put = (el: HTMLInputElement | HTMLTextAreaElement, value: string, inputType: string, data: string | null = null) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
  if (el instanceof HTMLTextAreaElement || el.type === 'text') el.setSelectionRange(value.length, value.length);
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data }));
};

/** The browser's own list of typing, for the whole window: here one entry, the value to go back to and the one to go forward to. */
function browserUndo(el: () => HTMLInputElement, from: string, to: string) {
  const doc = document as unknown as Record<string, unknown>;
  doc.queryCommandEnabled = (c: string) => (c === 'undo' ? el().value !== from : el().value !== to);
  doc.execCommand = vi.fn((c: string) => { put(el(), c === 'undo' ? from : to, c === 'undo' ? 'historyUndo' : 'historyRedo'); return true; });
  return doc.execCommand as ReturnType<typeof vi.fn>;
}
/** So much time has gone by since the last key. */
const later = (ms: number) => { const now = performance.now() + ms; vi.spyOn(performance, 'now').mockImplementation(() => now); };
afterEach(() => {
  delete (document as unknown as Record<string, unknown>).queryCommandEnabled;
  delete (document as unknown as Record<string, unknown>).execCommand;
  vi.restoreAllMocks();
});

describe('Undo and Redo in the top bar', () => {
  it('say what they do, go to where it was done, keep the focus, and say why there is nothing', async () => {
    const c = await mountApp(project());
    const [undo, redo] = history();
    expect([undo!.getAttribute('aria-label'), undo!.getAttribute('aria-disabled'), undo!.parentElement!.title]).toEqual(['Undo', 'true', 'Nothing to undo: no change since the project was opened.']);
    await open(c, 'Rider');
    await type(box('name'), 's');
    await open(c, 'Hall');
    expect(undo!.getAttribute('aria-label')).toMatch(/^Undo: Unit name, Riders$/);
    await click(undo!);
    expect(heading()).toMatch(/^Rider /);
    expect(said()).toBe('Undone: Unit name, Rider');
    expect(document.activeElement).toBe(undo);
    await wait(30);
    expect(box('name').closest('.fc-shown')).not.toBeNull();
    // Its words for the mouse are not on the button, where a screen reader would say them again.
    expect([redo!.title, redo!.parentElement!.title, redo!.getAttribute('aria-keyshortcuts')]).toEqual(['', 'Redo: Unit name, Rider (Ctrl+Y)', 'Control+Y']);
    // Nothing left: the button stays, so the focus does.
    expect([undo!.getAttribute('aria-disabled'), undo!.disabled]).toEqual(['true', false]);
    await click(undo!);
    expect(said()).toBe('Undone: Unit name, Rider');
    await click(redo!);
    expect(box('name').value).toBe('Riders');
    expect(said()).toBe('Redone: Unit name, Riders');
    // Gone with the next thing done.
    await open(c, 'Hall');
    expect(said()).toBe('');
  });

  it('go back to the tab the change was made on, also in the same item', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    const tabs = () => Array.from(c.querySelectorAll('.editor-tabs [role=tab]'));
    const at = () => tabs().findIndex((t) => t.getAttribute('aria-selected') === 'true');
    await click(tabs()[1]!);
    const number = c.querySelector<HTMLInputElement>('.editor-tabpanel input[type=number]')!;
    await act(async () => { number.focus(); put(number, '7', 'insertText'); });
    await click(tabs()[0]!);
    await click(history()[0]!);
    expect(at()).toBe(1);
    // And to the first tab, which nobody had to choose.
    await open(c, 'Hall');
    await type(box('name'), 'x');
    await click(tabs()[1]!);
    await click(history()[0]!);
    expect(at()).toBe(0);
  });
});

describe('Ctrl+Z', () => {
  it('outside a text box takes back the last change; Ctrl+Y and Ctrl+Shift+Z put it back; on any keyboard', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    await type(box('name'), 's');
    await act(async () => box('name').blur());
    await ctrl('z');
    expect(box('name').value).toBe('Rider');
    await ctrl('y');
    expect(box('name').value).toBe('Riders');
    await key(document.body, { key: 'я', code: 'KeyZ', metaKey: true });
    expect(box('name').value).toBe('Rider');
    await ctrl('Z', { shiftKey: true });
    expect(box('name').value).toBe('Riders');
    await ctrl('z', { altKey: true });
    expect(box('name').value).toBe('Riders');
  });

  it('in a box of the project is the same as the button, with one Redo, and never the browser’s', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    const exec = browserUndo(() => box('name'), 'Rider', 'Riders');
    await type(box('name'), 's');
    await ctrl('z');
    expect([box('name').value, said()]).toEqual(['Rider', 'Undone: Unit name, Rider']);
    // Left, and another box gone to: the typing is still there to put back.
    await act(async () => box('name').blur());
    expect(history()[1]!.getAttribute('aria-label')).toBe('Redo: Unit name, Rider');
    await click(history()[1]!);
    expect(box('name').value).toBe('Riders');
    await click(history()[0]!);
    await act(async () => box('name').focus());
    await ctrl('y');
    expect(box('name').value).toBe('Riders');
    expect(exec).not.toHaveBeenCalled();
  });

  it('takes back typing in pieces: a pause, a new line, deleting, a paste, and some words at a time', async () => {
    await mountApp(project());
    const steps = async (go: () => Promise<unknown>) => {
      await go();
      const seen: string[] = [];
      while (history()[0]!.getAttribute('aria-disabled') !== 'true') { await ctrl('z'); seen.push(box('description').value); }
      return seen;
    };
    const el = () => box('description');
    expect(await steps(async () => { await type(el(), 'one'); later(1200); await type(el(), ' two'); })).toEqual(['one', '']);
    expect(await steps(async () => { await type(el(), 'one'); await type(el(), '\n', 'insertLineBreak'); await type(el(), 'two'); })).toEqual(['one', '']);
    expect(await steps(async () => { await type(el(), 'one'); await backspace(el()); await backspace(el()); await type(el(), 'x'); })).toEqual(['o', 'one', '']);
    expect(await steps(async () => { await type(el(), 'one'); await type(el(), ' pasted', 'insertFromPaste'); await type(el(), ' on'); })).toEqual(['one pasted', 'one', '']);
    expect(await steps(() => type(el(), 'The sleigh flies over hills and rivers and brings a gift to every city'))).toEqual(['The sleigh flies over hills and rivers and brings a gift to every ', 'The sleigh flies over hills and ', '']);
  });

  it('takes what was typed over a selection, or after the caret was moved, as a step of its own', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    await type(box('name'), 's');
    await act(async () => box('name').setSelectionRange(0, 6));
    await act(async () => {
      box('name').dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'insertText', data: 'K' }));
      put(box('name'), 'K', 'insertText', 'K');
    });
    await ctrl('z');
    expect(box('name').value).toBe('Riders');
    await ctrl('z');
    expect(box('name').value).toBe('Rider');
  });

  it('goes on in the text it changed, the caret where the change was', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    await act(async () => { box('name').focus(); box('name').setSelectionRange(2, 2); });
    await act(async () => {
      box('name').dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'insertText', data: 'X' }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box('name'), 'RiXder');
      box('name').setSelectionRange(3, 3);
      box('name').dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'X' }));
    });
    await open(c, 'Hall');
    await ctrl('z');
    await wait(30);
    expect(document.activeElement).toBe(box('name'));
    expect([box('name').value, box('name').selectionStart]).toEqual(['Rider', 2]);
    await ctrl('y');
    await wait(30);
    expect([box('name').value, box('name').selectionStart]).toEqual(['RiXder', 3]);
  });

  it('held down goes on through one box and stops before another', async () => {
    const c = await mountApp(project());
    await open(c, 'Hall');
    await type(box('name'), 'x');
    await open(c, 'Rider');
    await type(box('name'), 's');
    later(1200);
    await type(box('name'), ' two');
    await ctrl('z');
    for (let i = 0; i < 4; i++) await ctrl('z', { repeat: true });
    expect([heading(), box('name').value]).toEqual([expect.stringMatching(/^Rider /), 'Rider']);
    await ctrl('z');
    expect(heading()).toMatch(/^Hall /);
  });

  it('in a search box is the browser’s, for what was typed there', async () => {
    const many = project();
    many.components.push(...Array.from({ length: 8 }, (_, i) => ({ ...newUnit(`Unit ${i}`), id: `u${i}` })));
    const c = await mountApp(many);
    await open(c, 'Rider');
    await type(box('name'), 's');
    const search = () => c.querySelector<HTMLInputElement>('#side input[type=search]')!;
    const exec = browserUndo(search, '', 'Ha');
    await type(search(), 'Ha');
    await ctrl('z');
    expect([exec.mock.calls.length, search().value, box('name').value]).toEqual([1, '', 'Riders']);
    await ctrl('y');
    expect([exec.mock.calls.length, search().value]).toEqual([2, 'Ha']);
  });

  it('and so in the search of a change to the game rules, whose words are kept with it', async () => {
    const rules = { ...newTweak('Rules'), id: 'rules', area: 'defines', row: { existing: '' } } as ModProject['components'][number];
    const c = await mountApp({ ...project(), components: [rules] });
    await open(c, 'Rules');
    const search = () => c.querySelector<HTMLInputElement>('#main [data-field="ext.ruleFilter"] input, #main input[type=search]')!;
    const exec = browserUndo(search, '', 'c');
    await type(search(), 'c');
    await ctrl('z');
    expect([exec.mock.calls.length, search().value]).toEqual([1, '']);
  });
});

describe('a value the box refuses', () => {
  const start = async () => {
    const c = await mountApp(project());
    await open(c, 'Hall');
    await type(box('name'), 'x');
    await open(c, 'Rider');
    const moves = c.querySelector<HTMLInputElement>('#main [data-field="Moves"] input')!;
    const was = moves.value;
    await act(async () => { moves.focus(); put(moves, '1', 'insertText', '1'); put(moves, '1.5', 'insertText', '5'); });
    return { c, moves, was };
  };

  it('is what the button names and takes back, and nothing before it', async () => {
    const { moves, was } = await start();
    const undo = history()[0]!;
    expect(undo.getAttribute('aria-label')).toBe('Undo: Moves, Rider');
    // The mouse takes the focus from the box before the click.
    await act(async () => { undo.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    await act(async () => { undo.focus(); });
    await act(async () => { undo.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); });
    expect([moves.value, said(), heading()]).toEqual([was, 'Undone: Moves, Rider', expect.stringMatching(/^Rider /)]);
    expect(undo.getAttribute('aria-label')).toBe('Undo: Building name, Hallx');
  });

  it('is named by the button before any of it could be saved', async () => {
    const c = await mountApp(project());
    await open(c, 'Hall');
    await type(box('name'), 'x');
    await open(c, 'Rider');
    const moves = c.querySelector<HTMLInputElement>('#main [data-field="Moves"] input')!;
    await act(async () => { moves.focus(); put(moves, '1.5', 'insertFromPaste', '1.5'); });
    expect(history()[0]!.getAttribute('aria-label')).toBe('Undo: Moves, Rider');
  });

  it('is what Ctrl+Z takes back', async () => {
    const { moves, was } = await start();
    await ctrl('z');
    expect([moves.value, said(), history()[0]!.getAttribute('aria-label')]).toEqual([was, 'Undone: Moves, Rider', 'Undo: Building name, Hallx']);
  });
});

describe('what is shown', () => {
  it('is the very box of a list, not the whole list', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    const tabs = () => Array.from(c.querySelectorAll('.editor-tabs [role=tab]'));
    await click(tabs()[1]!);
    for (const d of c.querySelectorAll<HTMLDetailsElement>('#main details')) await act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')); });
    const gold = () => c.querySelector<HTMLInputElement>('#main [data-field="Unit_YieldFromKills.YIELD_GOLD"]')!;
    const input = () => (gold().matches('input') ? gold() : gold().querySelector('input')!);
    await act(async () => { input().focus(); put(input(), '5', 'insertText', '5'); });
    await click(tabs()[0]!);
    await click(history()[0]!);
    await wait(60);
    const marked = c.querySelectorAll('.fc-shown');
    expect(marked).toHaveLength(1);
    expect(Array.from(marked[0]!.matches('input') ? [marked[0]!] : marked[0]!.querySelectorAll('input'))).toEqual([input()]);
    expect(said()).toBe('Undone: Gold, in Yield from kills, Rider');
  });

  it('is the one tick of many', async () => {
    const c = await mountApp({ ...project(), components: [{ ...newPromotion('Swift'), id: 'swift' }] });
    await open(c, 'Swift');
    const ticks = () => Array.from(c.querySelectorAll<HTMLInputElement>('#main [data-field="UnitPromotions_UnitCombats"] input[type=checkbox]'));
    expect(ticks().length).toBeGreaterThan(5);
    await click(ticks()[4]!);
    await click(history()[0]!);
    await wait(60);
    const marked = c.querySelector('.fc-shown')!;
    expect(marked.contains(ticks()[4]!) && marked.querySelectorAll('input').length <= 1).toBe(true);
  });

  it('is the box, not a word of the game in its name that is called the same', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    const combat = () => c.querySelector<HTMLInputElement>('#main [data-field="Combat"] input')!;
    expect(c.querySelector('#main [data-field="Combat"] button')?.textContent).toBe('Combat strength');
    await act(async () => { combat().focus(); put(combat(), '9', 'insertText', '9'); });
    await act(async () => combat().blur());
    await ctrl('z');
    expect(document.activeElement).toBe(combat());
  });

  it('says which list a line is in where its own name does not', async () => {
    const c = await mountApp({ ...project(), components: [{ ...newCivilization('Norse'), id: 'civ' }] });
    await open(c, 'Norse');
    await click(Array.from(c.querySelectorAll('.editor-tabs [role=tab]')).find((t) => t.textContent!.startsWith('Computer player'))!);
    const offence = c.querySelector<HTMLInputElement>('#main [data-field="Leader_Flavors.FLAVOR_OFFENSE"] input, #main input[data-field="Leader_Flavors.FLAVOR_OFFENSE"]')!;
    await act(async () => { offence.focus(); put(offence, '7', 'insertText', '7'); });
    await click(history()[0]!);
    expect(said()).toBe('Undone: Offence, What it focuses on, Norse');
  });

  it('is a game rule under its own topic, from another topic and from another item', async () => {
    const c = await mountApp(project());
    await open(c, 'Game rules');
    const rule = () => c.querySelector<HTMLElement>('#main [data-rule="MINOR_CIV_GROWTH_PERCENT"]');
    const topic = (name: string) => click(Array.from(c.querySelectorAll('#main button')).find((b) => b.textContent!.startsWith(name))!);
    await topic('Grow cities');
    const number = rule()!.querySelector('input')!;
    await act(async () => { number.focus(); put(number, '7', 'insertText', '7'); });
    await topic('Fight and recover');
    expect(rule()).toBeNull();
    await click(history()[0]!);
    await wait(60);
    expect(rule()?.querySelector('.fc-shown')).toBeTruthy();
    expect(said()).toBe('Undone: Food city-states need to grow (percent), Game rules');
    await open(c, 'Rider');
    await click(history()[1]!);
    await wait(60);
    expect(rule()?.querySelector('.fc-shown')).toBeTruthy();
  });

  it('are two colours, picked one after the other in one stay', async () => {
    const civ = { ...newCivilization('Norse'), id: 'civ' };
    const c = await mountApp({ ...project(), components: [civ] });
    await open(c, 'Norse');
    const colour = () => c.querySelector<HTMLInputElement>('#main input[type=color]')!;
    const first = colour().value;
    await act(async () => { colour().focus(); put(colour(), '#ff0000', ''); });
    later(1200);
    await act(async () => put(colour(), '#0000ff', ''));
    await click(history()[0]!);
    expect(colour().value).toBe('#ff0000');
    await click(history()[0]!);
    expect(colour().value).toBe(first);
  });
});

describe('Ctrl+Z', () => {
  it('leaves the project alone behind a dialog', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    await type(box('name'), 's');
    await click(buttonByText(c, 'Delete unit')!);
    expect(document.querySelector('dialog[open]')).not.toBeNull();
    await ctrl('z');
    expect(box('name').value).toBe('Riders');
  });

  it('from the Edit menu does the same', async () => {
    let menu: Parameters<FiveCamApi['onHistoryRequest']>[0] | undefined;
    const c = await mountApp(project(), { onHistoryRequest: (h) => { menu = h; return () => { menu = undefined; }; } });
    await open(c, 'Rider');
    await type(box('name'), 's');
    await act(async () => box('name').blur());
    await act(async () => menu!('undo'));
    expect(box('name').value).toBe('Rider');
    await act(async () => menu!('redo'));
    expect(box('name').value).toBe('Riders');
  });
});

describe('an Undo beside a change', () => {
  it('and Ctrl+Z never bring back each other’s work', async () => {
    const c = await mountApp(project());
    await open(c, 'Rider');
    await click(buttonByText(c, 'Delete unit')!);
    await click(document.querySelector('dialog[open] .rj-danger')!);
    await click(c.querySelector('[data-notice=deleted] .rj-secondary')!);
    expect(heading()).toMatch(/^Rider /);
    // The delete is undone already: there is nothing before it.
    await act(async () => (document.activeElement as HTMLElement).blur());
    await ctrl('z');
    expect(said()).toBe('Nothing to undo.');
    expect(heading()).toMatch(/^Rider /);
    // And the other way round: no message offers what Ctrl+Z took back.
    await ctrl('y');
    expect(c.querySelector('#side')!.textContent).toContain('Deleted');
    await ctrl('z');
    expect(c.querySelector('[data-notice=deleted]')).toBeNull();
  });
});

describe('a save', () => {
  it('names the files Undo and Redo may put back, so none is cleaned up', async () => {
    const saveProject = vi.fn<FiveCamApi['saveProject']>(() => Promise.resolve());
    const c = await mountApp(project(), { saveProject, importAsset: () => Promise.resolve({ id: 'new', fileName: 'new.png', originalName: 'new.png', width: 256, height: 256 }) });
    await open(c, 'Rider');
    const tabs = Array.from(c.querySelectorAll('.editor-tabs [role=tab]'));
    await click(tabs.find((t) => t.textContent!.startsWith('Text'))!);
    await click(c.querySelector('#main [data-field="assets.icon"] button')!);
    await click(history()[0]!);
    expect(history()[1]!.getAttribute('aria-label')).toMatch(/^Redo: .*, Rider$/);
    await wait(700);
    expect(saveProject).toHaveBeenCalled();
    expect(saveProject.mock.lastCall![2]).toContain('new.png');
  });
});

describe('the keys', () => {
  it('are in the list of keys under Settings', async () => {
    const c = await mountApp(project());
    await click(c.querySelector('#settings-head')!);
    expect(c.querySelector('.fc-key-help')!.textContent).toMatch(/Ctrl\+Z.*Ctrl\+Y/s);
  });
});
