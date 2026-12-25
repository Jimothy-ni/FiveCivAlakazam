// @vitest-environment jsdom
import { useEffect } from 'react';
import { expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { field, mountOn, pickOption, savedComponent, tab } from './support/clonedEditor';
import { newProject, newTweak } from '../src/core/factory';
import { autoTweakName, TWEAK_TARGETS, tweakTargetInfo } from '../src/core/schema/tweaks';
import { ChangeGameItem } from '../src/renderer/src/ChangeGameItem';
import { existingItemChange } from '../src/renderer/src/existingItemChange';
import { StateProvider, useAppState, type AppState } from '../src/renderer/src/state';
import { buttonByText, click, openAdd, render, typeInto } from './support/renderer';

async function chooser(project = newProject('Changes', 'Modder')) {
  let current: AppState;
  function Probe() {
    const { state, dispatch } = useAppState();
    current = state;
    useEffect(() => {
      dispatch({ type: 'loadProject', project, projectDir: '/test' });
    }, [dispatch]);
    return state.project && <ChangeGameItem />;
  }
  const root = await render(<StateProvider><Probe /></StateProvider>);
  const { rows, pick } = columns(root);
  // One button from start to end, whatever it says.
  const open = buttonByText(root, 'Choose an item first')!;
  const search = (words: string) => typeInto(root.querySelector<HTMLInputElement>('input[type=search]')!, words);
  return { root, rows, pick, open, search, state: () => current };
}
const rowName = (b: Element) => b.querySelector('span')!.textContent!;
/** The two columns: the kinds and the items of the chosen kind. */
function columns(root: ParentNode) {
  const rows = (column: 'area' | 'row') => Array.from(root.querySelectorAll<HTMLButtonElement>(`[data-field="${column}"] .rj-browse-row`));
  return {
    rows,
    pick: async (column: 'area' | 'row', name: string) => {
      const row = rows(column).find((b) => rowName(b) === name);
      expect(row, name).toBeTruthy();
      await click(row!);
    },
  };
}
const chosenIn = (rows: HTMLButtonElement[]) => rows.filter((r) => r.getAttribute('aria-current') === 'true').map(rowName);

it('offers every item area and leaves both kinds of global rule to the rules task', async () => {
  const { root, rows, open, state } = await chooser();
  expect(open.getAttribute('aria-disabled')).toBe('true');
  // “All kinds” is chosen first, and its number of items is there, in the order of the kinds.
  expect(rows('row').length).toBe(Number(rows('area')[0]!.querySelector(':scope > :last-child')!.textContent!.replace(/,/g, '')));
  expect(rowName(rows('row')[0]!)).toBe('Cathedral');
  // Every kind once, grouped by purpose (the advanced ones last), each named by its areaLabel.
  const labels = rows('area').map(rowName);
  expect(labels[0]).toBe('All kinds');
  expect(labels.slice(1).sort()).toEqual(TWEAK_TARGETS.filter(t => !['defines', 'postDefine'].includes(t.target)).map(t => t.areaLabel).sort());
  expect(labels.at(-1)).toMatch(/^Army of computer players/);
  expect(root.querySelector('select, [role=combobox]')).toBeNull();
  expect(Array.from(root.querySelectorAll('[role=group]'), (g) => g.getAttribute('aria-label'))).toEqual(['Kind', 'Item']);
  await click(open);
  expect(state().editRevision).toBe(0);
});

it('finds a game item from one word, across kinds, and confirms before adding anything', async () => {
  const { rows, open, pick, search, state } = await chooser();
  await search('swordsman');
  // Both columns narrow: a kind with nothing left goes, and the best match is first.
  expect(rows('area').map(rowName).slice(0, 2)).toEqual(['All kinds', 'Unit']);
  expect(rows('area').length).toBeLessThan(5);
  expect(rowName(rows('row')[0]!)).toBe('Swordsman');
  await pick('row', 'Swordsman');
  expect(state().project!.components).toHaveLength(0);
  expect(open.textContent).toBe('Change the game’s Swordsman');
  await click(open);
  expect(state().project!.components).toMatchObject([{ area: 'unit', row: { existing: 'UNIT_SWORDSMAN' }, name: 'Swordsman changes' }]);
});

it('finds an item by another name players know and by its game name, and gives way to all kinds when the chosen one has nothing', async () => {
  const { rows, pick, search } = await chooser();
  await search('barbarian camp');
  expect(rows('row').map(rowName)).toContain('Encampment');
  await search('UNIT_SCOUT');
  expect(rows('row').map(rowName)).toEqual(['Scout']);
  await search('');
  await pick('area', 'Unit');
  expect(rows('row')).toHaveLength(tweakTargetInfo('unit').types.size);
  await search('granary');
  expect(chosenIn(rows('area'))).toEqual(['All kinds']);
  expect(rows('row').map(rowName)).toContain('Granary');
  await search('zzqqx');
  expect(rows('row')).toEqual([]);
  // The kind is still chosen when the search goes.
  await search('');
  expect(chosenIn(rows('area'))).toEqual(['Unit']);
});

it('clears a choice that a search or another kind hides', async () => {
  const { pick, open, search } = await chooser();
  await pick('area', 'Unit');
  await pick('row', 'Scout');
  await search('warrior');
  expect(open.textContent).toBe('Choose an item first');
  expect(open.getAttribute('aria-disabled')).toBe('true');
  await search('');
  await pick('area', 'Resource');
  expect(open.textContent).toBe('Choose an item first');
});

it('requires an explicit row after every area switch and preserves the distance in a movement rate', async () => {
  const { rows, pick, open, state } = await chooser();
  await pick('area', 'Unit');
  expect(open.getAttribute('aria-disabled')).toBe('true');
  await pick('row', 'Scout');
  expect(open.getAttribute('aria-disabled')).toBe('false');
  const rates = tweakTargetInfo('movementRate');
  await pick('area', rates.areaLabel);
  expect(open.getAttribute('aria-disabled')).toBe('true');
  const row = rates.groups[0]!.options[11]!.value;
  await click(rows('row')[11]!);
  expect(state().project!.components).toHaveLength(0);
  expect(state().editRevision).toBe(0);
  await click(open);
  expect(state().project!.components).toMatchObject([{
    area: 'movementRate', row: { existing: row }, name: autoTweakName('movementRate', row), id: state().selection,
  }]);
  expect(state().editRevision).toBe(1);
});

it('reopens a named change without editing the project or adding a duplicate', async () => {
  const project = newProject('Changes', 'Modder');
  const scout = newTweak('Trailblazer');
  scout.row = { existing: 'UNIT_SCOUT' };
  scout.columns = { Moves: 4 };
  project.components.push(scout);
  const { pick, open, state } = await chooser(project);
  await pick('area', 'Unit');
  await pick('row', 'Scout');
  expect(open.textContent).toBe('Open Trailblazer');
  await click(open);
  expect(state().selection).toBe(scout.id);
  expect(state().project!.components).toEqual([scout]);
  expect(state().editRevision).toBe(0);
});

it('prefers the origin when browsing and the last column writer when setting a value', () => {
  const first = newTweak('First');
  const last = newTweak('Last');
  first.columns = { PrereqTech: 'TECH_MINING' };
  last.columns = { PrereqTech: null };
  const items = [first, last];
  expect(existingItemChange(items, 'unit', first.row.existing, { originId: undefined })).toBe(last);
  expect(existingItemChange(items, 'unit', first.row.existing, { originId: first.id })).toBe(first);
  expect(existingItemChange(items, 'unit', first.row.existing, { column: 'PrereqTech' })).toBe(last);
});


it('gives existing Scouts a starting promotion, keeps the original one and reopens the same change', async () => {
  const { c, saveProject } = await mountOn([newTweak('Other unit')], 'Other unit');
  const chooseScout = async () => {
    await openAdd(c, 'Change a game item');
    const { pick } = columns(c.querySelector('#main')!);
    await pick('area', 'Unit');
    await pick('row', 'Scout');
  };
  await chooseScout();
  await click(buttonByText(c, 'Change the game’s Scout')!);
  expect(c.querySelector('#editor-heading')?.textContent).toBe('Scout · Unit');
  expect(field(c, 'area')!.closest('details')?.open).toBe(false);
  expect(field(c, 'Combat')!.querySelector('input')!.placeholder).toBe('Keep (5)');
  expect(c.querySelector('#main')!.textContent).not.toContain('this change does nothing yet');
  await tab(c, 'Abilities');
  const promotions = field(c, 'Unit_FreePromotions')!;
  expect(promotions.querySelector<HTMLInputElement>('input[aria-label*="(it has it)"]')?.checked).toBe(true);
  await click(promotions.querySelector('input[aria-label^="Drill I "]')!);
  const scout = await savedComponent<ReturnType<typeof newTweak>>(saveProject, 'Scout changes');
  expect(scout.lists?.Unit_FreePromotions).toEqual({ added: [{ PromotionType: 'PROMOTION_DRILL_1' }] });
  const project = saveProject.mock.calls.at(-1)![1];
  const sql = generateMod(project).files.map(f => f.content).join('\n');
  expect(sql).toMatch(/INSERT INTO Unit_FreePromotions .*'UNIT_SCOUT'.*'PROMOTION_DRILL_1'/);
  await chooseScout();
  await click(buttonByText(c, 'Open Scout changes')!);
  expect((await savedComponent(saveProject, 'Scout changes')).id).toBe(scout.id);
  expect(saveProject.mock.calls.at(-1)![1].components).toHaveLength(2);
});

it('cancels a populated target move without transferring settings or losing the custom name', async () => {
  const scout = { ...newTweak('Trailblazer'), row: { existing: 'UNIT_SCOUT' }, columns: { Combat: 7 } };
  const { c, saveProject } = await mountOn([scout], 'Trailblazer');
  await click(field(c, 'area')!.closest('details')!.querySelector('summary')!);
  await pickOption(field(c, 'row')!.querySelector('input')!, 'Archer');
  expect(c.querySelector('dialog')!.textContent).toContain('from Scout to Archer');
  await click(buttonByText(c.querySelector('dialog')!, 'Cancel')!);
  // The question gives the focus back to the picker, which shows the saved choice.
  const row = field(c, 'row')!.querySelector('input')!;
  expect(document.activeElement).toBe(row);
  expect(row.value).toBe('Scout');
  expect(field(c, 'Combat')!.querySelector('input')!.value).toBe('7');
  expect(field(c, 'name')!.querySelector('input')!.value).toBe('Trailblazer');
  expect(saveProject).not.toHaveBeenCalled();
});

it('distinguishes an earlier Scout override from the stock value and names a later writer', async () => {
  const row = { existing: 'UNIT_SCOUT' };
  const first = { ...newTweak('Training'), row, columns: { Combat: 7, Moves: 3 } };
  const last = { ...newTweak('Speed'), row, columns: { Moves: 4 } };
  const { c } = await mountOn([first, last], 'Speed');
  expect(field(c, 'Combat')!.querySelector('input')!.placeholder).toBe('Keep (7)');
  expect(field(c, 'Combat')!.textContent).toContain('from “Training”');
  await click(buttonByText(c.querySelector('#side')!, /Training/)!);
  expect(field(c, 'Moves')!.textContent).toContain('“Speed” sets this later');
});

it('names a change by the item alone, without what the picker says of it', () => {
  expect(autoTweakName('unit', 'UNIT_KRIS_SWORDSMAN')).toBe('Kris Swordsman changes');
  expect(autoTweakName('building', 'BUILDING_IKANDA')).toBe('Ikanda changes');
  // The picker still says whose it is.
  expect(tweakTargetInfo('unit').groups.flatMap((g) => g.options).find((o) => o.value === 'UNIT_KRIS_SWORDSMAN')!.label).toMatch(/Indonesia.*unique Swordsman/);
});

it('says nothing under the lists until an item is chosen', async () => {
  const { root, pick } = await chooser();
  const note = () => root.querySelector('.fc-change-item > .rj-note[role=status]')!.textContent;
  expect(note()).toBe('');
  await pick('area', 'Unit');
  await pick('row', 'Scout');
  expect(note()).toBe('This adds a change of Scout to your mod.');
});
