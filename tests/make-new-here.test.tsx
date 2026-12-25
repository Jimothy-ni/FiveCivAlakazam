// @vitest-environment jsdom
/**
 * "Make a new promotion" (or unit) at the list or box that gives one: it is added and chosen there at once, it opens on
 * request with a way back to that list, and its Undo puts back what the place held.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newPolicy, newProject, newUnit } from '../src/core/factory';
import { allChildTableSpecs } from '../src/core/schema/childTables';
import { CHANGE_ONLY_WORDS } from '../src/core/schema/tableFields/changeOnly';
import { TABLE_FIELDS } from '../src/core/schema/tableFields';
import { groupSpecs, madeSource, ownChoiceSources, type ColumnChoices } from '../src/core/schema/tableFields/types';
import type { ModComponent } from '../src/core/types';
import { reducer, type AppState } from '../src/renderer/src/state';
import { buttonByText, click, unmountAll, wait } from './support/renderer';
import { editorTabs, field, mountOn, savedComponent } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);

const make = (c: HTMLElement, key: string) => field(c, key)?.querySelector<HTMLButtonElement>('[data-make]');
/** Opens the tab and folds that hold a list or box with the button. */
async function at(c: HTMLElement, key: string): Promise<HTMLButtonElement> {
  for (const t of editorTabs(c)) {
    await click(t);
    for (const d of c.querySelectorAll<HTMLDetailsElement>(`[data-fields~="${key}"] details`)) {
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
    }
    await wait(20);
    if (make(c, key)) return make(c, key)!;
  }
  throw new Error(`no “Make a new” at ${key}`);
}
const press = async (b: HTMLElement) => { b.focus(); await click(b); await wait(80); };
const rowsOf = (c: ModComponent, table: string) => c.lists?.[table]?.added;

describe('“Make a new promotion” where one is given', () => {
  it('a unit’s Free promotions: made, ticked, opened with a way back, and taken back', async () => {
    const { c, saveProject } = await mountOn([newUnit('Raider')], 'Raider');
    await press(await at(c, 'Unit_FreePromotions'));
    const list = () => field(c, 'Unit_FreePromotions')!;
    expect(c.querySelector('#editor-heading')!.textContent).toContain('Raider');
    expect(list().querySelector('[role=status]:not(.rj-visually-hidden)')!.textContent).toMatch(/“New Promotion” was added to your mod and chosen here\. It does nothing yet/);
    expect(rowsOf(await savedComponent(saveProject, 'Raider'), 'Unit_FreePromotions')).toHaveLength(1);
    const [row] = rowsOf(await savedComponent(saveProject, 'Raider'), 'Unit_FreePromotions')!;
    expect(row!.PromotionType).toMatch(/^PROMOTION_.*NEW_PROMOTION$/);

    await press(buttonByText(list(), /^Open “New Promotion”/)!);
    expect(c.querySelector('#editor-heading')!.textContent).toContain('New Promotion');
    await press(buttonByText(c.querySelector('main')!, /^Back to Raider$/)!);
    expect(c.querySelector('#editor-heading')!.textContent).toContain('Raider');
    expect(list().contains(document.activeElement)).toBe(true);
  });

  it('Undo takes the promotion out of the list and the mod, and nothing else', async () => {
    const unit = { ...newUnit('Raider'), lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_MEDIC' }] } } };
    const { c, saveProject } = await mountOn([unit], 'Raider');
    await press(await at(c, 'Unit_FreePromotions'));
    await press(buttonByText(field(c, 'Unit_FreePromotions')!, /^Undo/)!);
    const saved = await savedComponent(saveProject, 'Raider');
    expect(rowsOf(saved, 'Unit_FreePromotions')).toEqual([{ PromotionType: 'PROMOTION_MEDIC' }]);
    expect(saveProject.mock.lastCall![1].components).toHaveLength(1);
    // Said where it was made: no “Deleted” message over the editor. The keyboard stays on the button.
    expect(c.querySelector('[data-notice=deleted]')).toBeNull();
    expect(document.activeElement).toBe(make(c, 'Unit_FreePromotions'));
  });

  it('a building’s one box: Undo puts back the promotion it had', async () => {
    const b = { ...newBuilding('Camp'), columns: { TrainedFreePromotion: 'PROMOTION_MORALE' } };
    const { c, saveProject } = await mountOn([b], 'Camp');
    await press(await at(c, 'TrainedFreePromotion'));
    expect(String((await savedComponent(saveProject, 'Camp')).columns.TrainedFreePromotion)).toMatch(/NEW_PROMOTION$/);
    await press(buttonByText(field(c, 'TrainedFreePromotion')!, /^Undo/)!);
    expect((await savedComponent(saveProject, 'Camp')).columns.TrainedFreePromotion).toBe('PROMOTION_MORALE');
  });

  it('a civilization’s ability: a row with the promotion, and focus on the combat type still to choose', async () => {
    const { c, saveProject } = await mountOn([newCivilization('Norden')], 'Norden');
    await press(await at(c, 'Trait_FreePromotionUnitCombats'));
    expect(document.activeElement!.getAttribute('aria-label')).toMatch(/^Combat type, entry 1/);
    expect(rowsOf(await savedComponent(saveProject, 'Norden'), 'Trait_FreePromotionUnitCombats')).toEqual([{ PromotionType: expect.stringMatching(/NEW_PROMOTION$/) }]);
  });

  it('a policy, and a building’s free unit by its own Type', async () => {
    const { c, saveProject } = await mountOn([newPolicy('Oath'), newBuilding('Camp')], 'Oath');
    await press(await at(c, 'Policy_FreePromotions'));
    expect(rowsOf(await savedComponent(saveProject, 'Oath'), 'Policy_FreePromotions')).toHaveLength(1);
    await click(buttonByText(c.querySelector('.fc-side')!, /Camp/)!);
    await press(await at(c, 'Building_FreeUnits'));
    expect(field(c, 'Building_FreeUnits')!.textContent).toMatch(/“New Unit” was added.*the same as the Swordsman/);
    expect(rowsOf(await savedComponent(saveProject, 'Camp'), 'Building_FreeUnits')).toEqual([{ UnitType: expect.stringMatching(/^UNIT_.*NEW_UNIT$/), NumUnits: 1 }]);
  });
});

describe('which places offer it', () => {
  // Not places that give one: what a promotion needs first, what takes one away, and a box the game does not act on.
  const NOT_GIVEN = new Set(['UnitPromotions.PromotionPrereq', 'Buildings.FreePromotionRemoved', 'Units.LeaderPromotion', ...Array.from({ length: 9 }, (_, i) => `UnitPromotions.PromotionPrereqOr${i + 1}`)]);
  it('every list and box that gives a promotion', () => {
    const missing: string[] = [];
    for (const s of allChildTableSpecs()) if (!s.noEffect && s.columns.some((c) => ownChoiceSources(c.ref).includes('promotion')) && s.make !== 'promotion') missing.push(s.table);
    for (const [table, f] of Object.entries(TABLE_FIELDS)) for (const g of f?.groups ?? []) for (const x of groupSpecs(g)) {
      const choices = ('choices' in x ? x.choices : x) as ColumnChoices;
      if (ownChoiceSources(choices).includes('promotion') && choices.make !== 'promotion' && !NOT_GIVEN.has(`${table}.${x.column}`)) missing.push(`${table}.${x.column}`);
    }
    // The boxes only a change has (a natural wonder's “Promotion for units that pass next to it”).
    for (const [table, words] of Object.entries(CHANGE_ONLY_WORDS)) for (const x of [...(words.selects ?? []), ...(words.texts ?? [])]) {
      const choices = ('choices' in x ? x.choices : x) as ColumnChoices;
      if (ownChoiceSources(choices).includes('promotion') && choices.make !== 'promotion' && !NOT_GIVEN.has(`${table}.${x.column}`)) missing.push(`${table}.${x.column}`);
    }
    expect(missing).toEqual([]);
  });
  it('a list that offers it has a column that can name the new item', () => {
    const offering = allChildTableSpecs().filter((s) => s.make);
    expect(offering.length).toBeGreaterThan(8);
    // A list the game ignores gives nothing, so nothing is made for it (a policy’s “Promotion for units of a type”).
    expect(offering.filter((s) => s.noEffect).map((s) => s.table)).toEqual([]);
    for (const s of offering) expect(s.columns.some((c) => madeSource(c.ref, s.make!)), s.table).toBe(true);
  });
});

it('the way back is kept over a page visited meanwhile, and gone once another item is opened', () => {
  const [a, b, other] = [newUnit('A'), newUnit('B'), newUnit('C')];
  const project = { ...newProject('P', 'T'), components: [a, b, other] };
  let s = { projectDir: '/p', project, selection: a.id, editRevision: 0, savedRevision: 0, session: 1 } as unknown as AppState;
  const select = (selection: string, from?: { to: string; field: string }) => (s = reducer(s, { type: 'select', selection, ...(from ? { from } : {}) }));
  select(b.id, { to: a.id, field: 'Unit_FreePromotions' });
  select('page:tables');
  select(b.id);
  expect(s.cameFrom).toEqual({ at: b.id, to: a.id, field: 'Unit_FreePromotions' });
  select(other.id);
  select(b.id);
  expect(s.cameFrom).toBeUndefined();
});
