// @vitest-environment jsdom
/**
 * Keyboard shortcuts and the rules the game sets after loading, on screen: the
 * key boxes of a game build, a new promotion and a new improvement's build; Mod properties, Keyboard shortcuts, with
 * its link to the key box; and a rule's one box, whose choices are its table's rows and this mod's new ones.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newHandicap, newImprovement, newProject, newTweak } from '../src/core/factory';
import type { ModComponent, TweakComponent, TweakTarget } from '../src/core/types';
import { field, mountOn } from './support/clonedEditor';
import { buttonByText, click, mountApp, unmountAll } from './support/renderer';
import { act } from 'react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';
const change = (area: TweakTarget, existing: string, name: string, columns: TweakComponent['columns'] = {}): TweakComponent => ({ ...newTweak(name), name, area, row: { existing }, columns });
const openTab = async (c: HTMLElement, label: string) => click(Array.from(c.querySelectorAll('[role=tab]')).find((t) => t.textContent?.startsWith(label)) as HTMLElement);

describe('the key boxes', () => {
  it('a game build: both keys, held keys, priorities and its place on the Keyboard tab, in words', async () => {
    const { c } = await mountOn([change('build', 'BUILD_CAMP', 'Camp changes')], 'Camp changes');
    await openTab(c, 'Keyboard');
    for (const key of ['HotKey', 'ShiftDown', 'CtrlDown', 'AltDown', 'HotKeyPriority']) expect(field(c, key), key).toBeTruthy();
    // The second key and the place among the buttons are folds, open once set.
    expect(text(c)).toMatch(/Priority of the key.*Second key.*Its button/s);
    expect(text(c)).not.toMatch(/KB_|HotKey/);
  });

  it('a new improvement: its build’s keys on How it is built', async () => {
    const mill = newImprovement('Snow Mill');
    const { c } = await mountOn([mill], 'Snow Mill');
    await openTab(c, 'How it is built');
    for (const key of ['ext.buildKeys.HotKey', 'ext.buildKeys.ShiftDown', 'ext.buildKeys.HotKeyPriority', 'ext.buildKeys.HotKeyAlt', 'ext.buildKeys.OrderPriority']) expect(field(c, key), key).toBeTruthy();
    // Its place is kept from the Farm's build (97) until set.
    expect(field(c, 'ext.buildKeys.OrderPriority')!.querySelector('input')!.placeholder).toMatch(/97/);
  });
});

describe('Mod properties, Keyboard shortcuts', () => {
  it('lists the mod’s keys, what shares each and who wins, links to the key box, and the keys in use folded', async () => {
    const p = newProject('Keys', 'T');
    p.components.push(change('command', 'COMMAND_UPGRADE', 'Upgrade changes', { HotKey: 'KB_F' }) as ModComponent);
    const c = await mountApp(p);
    await click(buttonByText(c, /Mod properties/)!);
    const page = text(c);
    expect(page).toMatch(/Keyboard shortcuts/);
    expect(page).toMatch(/The unit command “Upgrade”’s key: F \(set by “Upgrade changes”\)/);
    expect(page).toMatch(/the unit action “Fortify”, which a unit may also be able to do/);
    expect(page).toMatch(/When all of them can be done, the unit command “Upgrade” wins\./);
    expect(page).toMatch(/5CAM cannot always tell/);
    expect(page).toMatch(/Keys already in use/);
    expect(page).not.toMatch(/KB_|COMMAND_/);
    await click(buttonByText(c, /^The unit command “Upgrade”’s key$/)!);
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(document.activeElement?.closest('[data-field="HotKey"]')).toBeTruthy();
  });
});

describe('a rule the game sets after loading', () => {
  it('offers its table’s rows and this mod’s new difficulty, keeps the game’s in words', async () => {
    const hard = newHandicap('Grim');
    hard.row = { new: 'HANDICAP_DEITY' };
    const { c } = await mountOn([hard, change('postDefine', 'AI_HANDICAP', 'Computer difficulty')], 'Computer difficulty');
    const box = field(c, 'Key')!;
    expect(box).toBeTruthy();
    expect(box.textContent).toMatch(/Points at/);
    await act(async () => { box.querySelector<HTMLInputElement>('[role=combobox]')!.focus(); box.querySelector<HTMLInputElement>('[role=combobox]')!.click(); });
    const options = Array.from(box.querySelectorAll('[role=option]')).map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(['Keep (Computer players’ own level)', 'Deity', 'Grim (this mod)']));
    expect(options).not.toContain('Ancient Era');
    expect(text(c)).not.toMatch(/HANDICAP_|AI_HANDICAP/);
  });
});

describe('unknown key names, and links told apart', () => {
  it('a key name the game does not know is shown with Remove, not as a choice', async () => {
    const { c } = await mountOn([change('command', 'COMMAND_UPGRADE', 'Upgrade changes', { HotKey: 'KB_FOO' })], 'Upgrade changes');
    await openTab(c, 'Keyboard');
    const box = field(c, 'HotKey')!;
    expect(box.querySelector('input')!.value).toBe('Keep (U)');
    expect(box.textContent).toMatch(/Holds “KB_FOO”, which this box cannot show/);
    expect(box.querySelector('button[aria-label="Remove the value of Key"]')).toBeTruthy();
  });

  it('Mod properties names each link and list after its action and key, none twice', async () => {
    const p = newProject('Keys', 'T');
    p.components.push(change('command', 'COMMAND_UPGRADE', 'Upgrade changes', { HotKey: 'KB_F', HotKeyAlt: 'KB_F', ShiftDownAlt: 1 }) as ModComponent);
    p.components.push(change('command', 'COMMAND_WAKE', 'Wake changes', { HotKey: 'KB_F', HotKeyPriority: 3 }) as ModComponent);
    const c = await mountApp(p);
    await click(buttonByText(c, /Mod properties/)!);
    const list = c.querySelector('[aria-label="Keys this mod sets"]')!;
    const links = Array.from(list.querySelectorAll('button')).map((b) => b.textContent);
    expect(links).toEqual(['The unit command “Upgrade”’s key', 'The unit command “Upgrade”’s second key', 'The unit command “Wake”’s key']);
    const lists = Array.from(list.querySelectorAll('ul[aria-label]')).map((u) => u.getAttribute('aria-label'));
    expect(new Set(lists).size).toBe(lists.length);
    expect(lists[0]).toBe('What shares the unit command “Upgrade”’s key');
    await click(buttonByText(list as HTMLElement, /second key$/)!);
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(document.activeElement?.closest('[data-field="HotKeyAlt"]')).toBeTruthy();
  });
});
