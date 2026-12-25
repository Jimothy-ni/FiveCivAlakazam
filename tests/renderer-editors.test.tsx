// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { newBuilding, newProject } from '../src/core/factory';
import { field, mountOn } from './support/clonedEditor';
import { addNew, buttonByText, chooseOption, click, mountApp, openAdd, typeInto } from './support/renderer';

const mount = () => mountApp(newProject('Smoke Mod', 'Tester'));

const buttons = (c: HTMLElement) => Array.from(c.querySelectorAll('button'));
const nameInput = (c: HTMLElement) =>
  c.querySelector('.editor .rj-field input[type=text]') as HTMLInputElement | null;

// Exercise creation and changes to existing game items through the main chooser.
const ADD_LABELS = [
  'Civilization',
  'Unit',
  'Building',
  'Improvement',
  'Resource',
  'Technology',
  'Era',
  'Promotion',
  'Social policy',
  'Religious belief',
  'Game speed',
  'Difficulty level',
  'Change a game item',
];

async function add(c: HTMLElement, label: string) {
  if (label !== 'Change a game item') return addNew(c, label);
  await openAdd(c, label);
  for (const [column, name] of [['area', 'Unit'], ['row', 'Scout']]) await click(Array.from(c.querySelectorAll(`#main [data-field="${column}"] .rj-browse-row`)).find((b) => b.querySelector('span')!.textContent === name)!);
  await click(buttonByText(c, 'Change the game’s Scout')!);
}

describe('editor smoke tests', () => {
  for (const label of ADD_LABELS) {
    it(`mounts an editor for “${label}” without crashing`, async () => {
      const c = await mount();
      await add(c, label);
      // The chooser also has a heading. Check that a component actually opened.
      const selected = c.querySelector('.fc-side section .rj-browse-list [aria-current="true"]');
      expect(selected).not.toBeNull();
      if (label === 'Change a game item') expect(selected!.textContent).toContain('Scout');
      const editor = c.querySelector('.editor');
      expect(editor).not.toBeNull();
      expect(c.querySelector('.editor h1')?.textContent?.trim().length ?? 0).toBeGreaterThan(0);
    });
  }

  // The rich editors expose a name field; editing it must flow through the
  // reducer's patchComponent path and stick for each component kind.
  for (const label of ['Civilization', 'Unit', 'Building', 'Improvement', 'Resource']) {
    it(`renames the component added via “${label}”`, async () => {
      const c = await mount();
      await addNew(c, label);
      const input = nameInput(c);
      expect(input).not.toBeNull();
      await typeInto(input!, 'Renamed Thing');
      expect(nameInput(c)!.value).toBe('Renamed Thing');
    });
  }

  // The smoke test above only sees the default (first) tab. Every editor's
  // remaining tabs — including the friendly grouped column tabs — must render
  // without crashing when switched to, so click through each one.
  for (const label of ADD_LABELS) {
    it(`renders every tab for “${label}”`, async () => {
      const c = await mount();
      await add(c, label);
      const tabButtons = buttons(c).filter((b) => b.classList.contains('rj-tab') && b.closest('.editor'));
      // Every editor has tabs; if the selector stops matching, fail rather
      // than check nothing.
      expect(tabButtons.length).toBeGreaterThan(0);
      let foldedGroups = 0;
      for (let i = 0; i < tabButtons.length; i++) {
        // Re-query: switching tabs remounts the tablist's panel, not the buttons,
        // but re-reading keeps this robust if that ever changes.
        const current = buttons(c).filter((b) => b.classList.contains('rj-tab') && b.closest('.editor'))[i]!;
        await click(current);
        const panel = c.querySelector('.editor-tabpanel');
        expect(panel).not.toBeNull();
        expect(panel!.childElementCount).toBeGreaterThan(0);
        // Column groups are folded in "More settings" and mount only when
        // opened: open each one and check its fields render.
        for (const details of Array.from(panel!.querySelectorAll('details.rj-disclosure')) as HTMLDetailsElement[]) {
          await act(async () => {
            details.open = true;
            details.dispatchEvent(new Event('toggle'));
          });
          expect(details.querySelector('.rj-body')!.childElementCount).toBeGreaterThan(0);
          foldedGroups++;
        }
      }
      // Every editor folds some groups into "More settings" (1 to 8 of them); if the disclosure selector stops matching, fail rather
      // than check nothing.
      expect(foldedGroups).toBeGreaterThan(0);
    });
  }
});


it('follows the actual building limit in the heading and the introduction as availability changes', async () => {
  const { c } = await mountOn([newBuilding('Forum')], 'Forum');
  const who = field(c, 'ext.availability')!.querySelector('select')!;
  for (const [mode, title, consequence] of [
    ['everyone', 'Building', 'no world, team or player limit'],
    ['wonder', 'World wonder', 'only one can be built in the whole world'],
    ['national', 'National wonder', 'Each player can build one'],
  ] as const) {
    if (who.value !== mode) await chooseOption(who, mode);
    if (mode === 'national') {
      expect(c.querySelector('#editor-heading')?.textContent).toBe('Forum · World wonder');
      await click(buttonByText(c, 'Apply change')!);
    }
    expect(c.querySelector('#editor-heading')?.textContent).toBe(`Forum · ${title}`);
    expect(c.querySelector('.editor .fc-intro')?.textContent).toContain(consequence);
  }
});
