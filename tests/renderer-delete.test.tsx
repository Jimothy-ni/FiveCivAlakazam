// @vitest-environment jsdom
// The native confirm() dialog throws here (tests/support/setup.ts): the app must
// use the page's own dialog, because confirm() steals renderer focus in Electron.
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { newProject } from '../src/core/factory';
import { addNew, buttonByText, chooseOption, click, fakeAnimationFrames, mountApp, nextFrame, typeInto } from './support/renderer';

const mount = () => mountApp(newProject('Delete Mod', 'Tester'));

const nameInput = (c: HTMLElement) =>
  c.querySelector('.editor .rj-field input[type=text]') as HTMLInputElement;
const heading = (c: HTMLElement) => c.querySelector('.editor h1')?.textContent;
// The side list's component rows (Mod properties is not one of them).
const rows = (c: HTMLElement) => Array.from(c.querySelectorAll('.fc-side section .rj-browse-list button')) as HTMLButtonElement[];
const selectAt = (c: HTMLElement, i: number) => click(rows(c)[i]!);
// Delete: open the component, press Delete at the foot of its editor, then
// confirm in the page's own dialog (Cancel is focused first, so this is a real click).
const deleteAt = async (c: HTMLElement, i: number) => {
  await selectAt(c, i);
  await click(c.querySelector('.fc-delete .rj-btn.rj-danger')!);
  const confirmBtn = c.querySelector('dialog.rj-dialog .rj-btn.rj-danger') as HTMLButtonElement;
  if (!confirmBtn) throw new Error('confirm dialog did not appear');
  await click(confirmBtn);
};

describe('delete scenarios', () => {
  it('delete earlier improvement while editing a later improvement', async () => {
    const c = await mount();
    await addNew(c, 'Improvement'); // imp1, selected
    await addNew(c, 'Improvement'); // imp2, selected
    expect(heading(c)).toMatch(/ · Improvement$/);
    // delete imp1, then open imp2 (now the first row) and edit it
    await deleteAt(c, 0);
    await selectAt(c, 0);
    expect(heading(c)).toMatch(/ · Improvement$/);
    const inp = nameInput(c);
    await typeInto(inp, 'Second Imp');
    expect(nameInput(c).value).toBe('Second Imp');
  });

  it.each(['unique', 'exclusive'])('B: delete a civ that a %s unit references, then edit the unit', async (mode) => {
    const c = await mount();
    await addNew(c, 'Civilization'); // civ, selected
    await addNew(c, 'Unit'); // unit, selected
    const availability = () => c.querySelector<HTMLSelectElement>('.editor [data-field="ext.availability"] select')!;
    await chooseOption(availability(), mode);
    // With just one civilization the preview proposes it. Commit before testing the reference.
    const proposed = availability().value;
    expect(proposed).toBeTruthy();
    await click(buttonByText(c.querySelector('.editor')!, 'Apply change')!);
    expect(availability().value).toBe(proposed);
    // delete the civ, then open the unit (now the first row) and edit it
    await deleteAt(c, 0);
    await selectAt(c, 0);
    expect(availability().value).toBe('');
    const inp = nameInput(c);
    await typeInto(inp, 'My Unit');
    expect(nameInput(c).value).toBe('My Unit');
  });

  it('the dialog deletes only on its button; Enter, Cancel and Escape keep the component', async () => {
    fakeAnimationFrames();
    const c = await mount();
    await addNew(c, 'Unit');
    // Adding moves focus to the new editor's heading on the next frame; let that
    // happen first, or (on a slow machine) it lands after the opener is focused
    // and the dialog takes the heading as its opener.
    await nextFrame();
    const opener = () => c.querySelector('.fc-delete .rj-btn.rj-danger') as HTMLButtonElement;
    const ask = async () => {
      opener().focus();
      await click(opener());
    };
    const dialog = () => c.querySelector('dialog.rj-dialog');
    // The question names the kind and the thing.
    await ask();
    expect(dialog()!.querySelector('h2')!.textContent).toMatch(/^Delete the unit /);
    // Enter pressed anywhere does not confirm.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(rows(c)).toHaveLength(1);
    // Cancel closes without acting.
    await click(Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!);
    expect(dialog()).toBeNull();
    expect(rows(c)).toHaveLength(1);
    // Focus goes back to the button that opened the dialog.
    expect(document.activeElement).toBe(opener());
    // Escape (the dialog's cancel event) closes without acting.
    await ask();
    await act(async () => {
      dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    expect(dialog()).toBeNull();
    expect(rows(c)).toHaveLength(1);
  });

  it('deleting the open component opens the next one and focuses its heading', async () => {
    const c = await mount();
    await addNew(c, 'Unit');
    await addNew(c, 'Building');
    await addNew(c, 'Era');
    fakeAnimationFrames(); // focus moves on the next frame
    await deleteAt(c, 1); // the building, in the middle
    await nextFrame();
    expect(heading(c)).toMatch(/ · Era$/); // the next one, not the previous
    // Focus is on this app's heading (no other app is mounted to match by id).
    const h = c.querySelector('#editor-heading');
    expect(h).not.toBeNull();
    expect(document.activeElement).toBe(h);
    expect(c.contains(document.activeElement)).toBe(true);
    expect(rows(c)).toHaveLength(2);
  });

  it('select earlier, delete later selected, re-add and edit', async () => {
    const c = await mount();
    await addNew(c, 'Civilization');
    await addNew(c, 'Improvement'); // selected
    await deleteAt(c, 1); // delete the improvement (the last row): its neighbour, the civ, opens
    expect(heading(c)).toMatch(/ · Civilization$/);
    await deleteAt(c, 0); // delete the only component left: Mod properties opens
    expect(heading(c)).toBe('Mod properties');
    await addNew(c, 'Unit');
    const inp = nameInput(c);
    await typeInto(inp, 'Unit X');
    expect(nameInput(c).value).toBe('Unit X');
  });
});
