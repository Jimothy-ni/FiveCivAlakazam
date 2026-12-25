// @vitest-environment jsdom
/**
 * A change's own icons in the editor: a named picker per icon on Basics, Go to lands on
 * it, Remove keeps focus, a command's "Button picture" says it is not used while its own icon is set, and switching
 * the area takes the pictures with the rest (asked first).
 */
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newProject, newTweak } from '../src/core/factory';
import type { ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { OWN_ICON_WINS } from '../src/core/schema/fieldLabels';
import { chooseOption, click, mountApp } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function project(area: TweakTarget, row: string, assets: Record<string, string>, columns: TweakComponent['columns'] = {}): ModProject {
  const p = newProject('Icons', 'T');
  for (const id of Object.values(assets)) p.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 });
  const t = newTweak('Own look');
  t.area = area;
  t.row = { existing: row };
  t.assets = assets;
  t.columns = columns;
  p.components.push(t);
  return p;
}

async function mount(p: ModProject) {
  const c = await mountApp(p, { saveProject: vi.fn(() => Promise.resolve()) });
  await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Own look'))!);
  return c;
}
const field = (c: Element, key: string) => c.querySelector(`.editor [data-field="${key}"]`) as HTMLElement | null;
const names = (c: Element) => Array.from(c.querySelectorAll('.editor button:not(.rj-help)')).map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');

describe('a change’s own icons in the editor', () => {
  it('a unit change has its icon and its map flag, each button named for its picture, no name twice', async () => {
    const c = await mount(project('unit', 'UNIT_WARRIOR', {}));
    for (const key of ['assets.icon', 'assets.flag']) expect(field(c, key), key).toBeTruthy();
    expect(names(c)).toEqual(expect.arrayContaining(['Import PNG for Icon…', 'Import PNG for Map flag symbol…']));
    const all = names(c);
    expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([]);
  });

  it('a civilization change has its icon, symbol and pictures, no name twice', async () => {
    const c = await mount(project('civilization', 'CIVILIZATION_ROME', { alphaIcon: 'a' }));
    for (const key of ['assets.icon', 'assets.alphaIcon', 'assets.map', 'assets.dawnOfMan']) expect(field(c, key), key).toBeTruthy();
    expect(names(c)).toEqual(expect.arrayContaining(['Import PNG for Icon…', 'Replace Symbol (white on transparent)…', 'Remove Symbol (white on transparent) image']));
    const all = names(c);
    expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([]);
  });

  it('Remove keeps focus on the picker: its button, now Import', async () => {
    const c = await mount(project('building', 'BUILDING_GRANARY', { icon: 'i' }));
    const remove = c.querySelector('button[aria-label="Remove Icon image"]') as HTMLButtonElement;
    remove.focus();
    await click(remove);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Import PNG for Icon…');
  });

  it('a command’s button picture says its own icon is shown instead, and keeps its choice', async () => {
    const withIcon = await mount(project('command', 'COMMAND_UPGRADE', { icon: 'i' }, { IconAtlas: 'UNIT_ACTION_ATLAS', IconIndex: 44 }));
    expect(field(withIcon, 'buttonPicture')!.textContent).toContain(OWN_ICON_WINS);
    expect(field(withIcon, 'buttonPicture')!.querySelector('select, .fc-combobox input')).toBeTruthy();
  });

  it('without its own icon the button picture says nothing about one', async () => {
    const c = await mount(project('command', 'COMMAND_UPGRADE', {}, { IconAtlas: 'UNIT_ACTION_ATLAS', IconIndex: 44 }));
    expect(field(c, 'buttonPicture')!.textContent).not.toContain(OWN_ICON_WINS);
  });

  it('changing the area says its own picture goes, and takes it', async () => {
    const p = project('unit', 'UNIT_WARRIOR', { icon: 'i' });
    const c = await mount(p);
    const box = field(c, 'area')!;
    const native = box.querySelector('select');
    if (native) await chooseOption(native, 'building');
    else {
      const input = box.querySelector<HTMLInputElement>('.fc-combobox input')!;
      await act(async () => { input.focus(); input.click(); });
      const option = Array.from(box.querySelectorAll<HTMLElement>('[role=option]')).find((o) => o.textContent === 'Building or wonder')!;
      await act(async () => {
        option.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      });
    }
    const dialog = c.ownerDocument.querySelector('dialog') as HTMLElement;
    expect(dialog.textContent).toContain('Its own picture for the unit Warrior');
    expect(dialog.textContent).toContain('is cleared, because it does not apply');
    expect(dialog.textContent).not.toMatch(/\bIts its\b/);
    await click(Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Change area')!);
    expect(c.querySelector('button[aria-label="Remove Icon image"]')).toBeNull();
    expect(c.querySelector('button[aria-label="Import PNG for Icon…"]')).toBeTruthy();
  });
});
