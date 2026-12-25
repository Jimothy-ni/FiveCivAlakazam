// @vitest-environment jsdom
/**
 * The editors read an item as it ends in this mod (based on this mod's own item, or on a game row this mod changes), a
 * box shows what was typed, and what a choice takes out can be put back.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newBelief, newBuilding, newCivilization, newOtherModList, newPolicy, newProject, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import type { ArtAsset, ImprovementComponent, ModComponent, ModProject, OtherModListComponent, TweakComponent, TweakTarget, UnitComponent } from '../src/core/types';
import { reducer, type Action, type AppState } from '../src/renderer/src/state';
import { keptFiles } from '../src/renderer/src/removals';
import { exportHintFor } from '../src/renderer/src/useProjectExport';
import { saveProblem } from '../src/renderer/src/saveProblem';
import { category } from '../src/renderer/src/tableBrowser';
import { buttonByText, chooseOption, click, mountApp, openFoldsAround, typeInto, unmountAll } from './support/renderer';
import { field, mountOn, savedComponent, tab } from './support/clonedEditor';
import { NEEDED_MOD_RULE } from './support/otherMod';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);

const editor = (c: HTMLElement) => c.querySelector<HTMLElement>('.editor')!;
const change = (area: TweakTarget, existing: string, name: string, more: Partial<TweakComponent> = {}): TweakComponent => ({ ...newTweak(name), area, row: { existing }, ...more });
const type = (kind: Parameters<typeof componentTypeName>[0], c: ModComponent) => componentTypeName(kind, c);

describe('an item based on this mod’s own', () => {
  it('a belief shows the kind it ends as, and picking another writes it', async () => {
    const alpha = { ...newBelief('Alpha'), row: { new: 'BELIEF_CATHEDRALS' } };
    const beta = { ...newBelief('Beta'), row: { new: type('belief', alpha) } };
    const { c, saveProject } = await mountOn([alpha, beta], 'Beta');
    const kind = field(c, 'beliefType')!.querySelector('select')!;
    expect(kind.value).toBe('Follower');
    await chooseOption(kind, 'Pantheon');
    expect((await savedComponent(saveProject, 'Beta')).columns).toMatchObject({ Pantheon: 1, Follower: 0 });
  });

  it('a policy ends in its base’s branch: no warning, its values under Keep, and it can be required', async () => {
    const alpha = { ...newPolicy('Alpha'), row: { new: 'POLICY_ARISTOCRACY' }, columns: { GridX: 2, GridY: 1 } };
    const beta = { ...newPolicy('Beta'), row: { new: type('policy', alpha) }, columns: {} };
    const gamma = { ...newPolicy('Gamma'), row: { new: 'POLICY_ARISTOCRACY' }, columns: { GridX: 4, GridY: 1 } };
    const { c } = await mountOn([alpha, beta, gamma], 'Beta');
    expect(editor(c).textContent).not.toMatch(/It has no branch/);
    expect(field(c, 'PolicyBranchType')!.querySelector<HTMLInputElement>('[role=combobox]')!.value).toBe('Keep (Tradition)');
    expect(field(c, 'GridX')!.querySelector('input')!.placeholder).toBe('Keep (2)');
    // It kept its base's square.
    expect(editor(c).textContent).toMatch(/Taken by Alpha \(this mod\)/);
    await click(buttonByText(c.querySelector('.fc-side')!, /Gamma/)!);
    const requires = [...field(c, 'Policy_PrereqPolicies')!.querySelectorAll('option')].map((o) => o.textContent);
    expect(requires).toEqual(expect.arrayContaining(['Alpha (this mod)', 'Beta (this mod)']));
  });
});

describe('a box shows what was typed', () => {
  it('a decimal in a setting with no box of its own stays as typed, key by key', async () => {
    const unit = { ...newUnit('Rider'), columns: { FixtureSetting: 2 } } as UnitComponent;
    const { c, saveProject } = await mountOn([unit], 'Rider');
    const more = [...c.querySelectorAll<HTMLElement>('.editor [role=tab]')].find((t) => /More settings/.test(t.textContent ?? ''))!;
    await click(more);
    const box = () => field(c, 'FixtureSetting')!.querySelector('input')!;
    for (const text of ['1', '1.', '1.0', '1.05']) {
      await typeInto(box(), text);
      expect(box().value).toBe(text);
    }
    expect((await savedComponent(saveProject, 'Rider')).columns.FixtureSetting).toBe(1.05);
  });

  it('“citizens for +1” keeps what is typed until the box is left, then says what it is kept as', async () => {
    const { c, saveProject } = await mountOn([newBuilding('Mill')], 'Mill');
    for (const t of c.querySelectorAll<HTMLElement>('.editor [role=tab]')) {
      await click(t);
      for (const s of c.querySelectorAll<HTMLElement>('.editor [role=tabpanel] summary')) if (!s.closest('details')!.open) await click(s);
      if (field(c, 'Building_YieldChangesPerPop')) break;
    }
    const list = () => field(c, 'Building_YieldChangesPerPop')!;
    const box = () => field(c, 'Building_YieldChangesPerPop.YIELD_SCIENCE')!.querySelector('input')!;
    await act(async () => { box().focus(); box().click(); });
    await typeInto(box(), '15');
    expect(box().value).toBe('15');
    await act(async () => box().blur());
    expect(box().value).toBe('14');
    expect(list().textContent).toMatch(/15 is kept as 7 Science for every 100 citizens/);
    expect((await savedComponent(saveProject, 'Mill')).lists?.Building_YieldChangesPerPop?.added).toEqual([{ YieldType: 'YIELD_SCIENCE', Yield: 7 }]);
  });
});

describe('what a choice takes out can be put back', () => {
  it('another mod’s list: the lines typed come back, and choosing the same list again takes nothing', async () => {
    const list = newOtherModList('Extras') as OtherModListComponent;
    const learned = {
      version: 1, columns: [], unread: [],
      tables: ['FixtureOne', 'FixtureTwo'].map((table) => ({ table, columns: [{ table, column: 'Words', kind: 'text' as const }] })),
    };
    list.ext = { mod: 'aaaa-1', table: 'FixtureOne' };
    list.lists = { FixtureOne: { added: [{ Words: 'Winter' }, { Words: 'Summer' }] } };
    const p = newProject('P', 'T');
    p.properties.modRelationships = [{ ...NEEDED_MOD_RULE, id: 'aaaa-1', title: 'Seasons', learned } as never];
    p.components.push(list);
    const saveProject = vi.fn<(dir: string, x: ModProject) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(p, { saveProject });
    await click(buttonByText(c.querySelector('.fc-side')!, /Extras/)!);
    const select = () => field(c, 'ext.table')!.querySelector('select')!;
    const other = [...select().options].find((o) => /two/i.test(o.textContent ?? ''))!.value;
    await chooseOption(select(), other);
    expect((await savedComponent(saveProject, 'Extras')).lists).toBeUndefined();
    // Through a third choice with nothing typed, the lines are still on offer.
    await chooseOption(select(), '');
    expect(field(c, 'ext.table')!.textContent).toMatch(/The 2 entries you had in .* went with the change of list/);
    await click(buttonByText(field(c, 'ext.table')!, /^Undo: put back/)!);
    expect(await savedComponent(saveProject, 'Extras')).toMatchObject({ ext: { table: 'FixtureOne' }, lists: list.lists });
  });

  it('a change of area: all it set comes back, and its pictures’ files are kept for it', async () => {
    const t = change('unit', 'UNIT_WARRIOR', 'Warrior changes', { columns: { Combat: 9 }, translations: [{ key: 'X', of: 'a', words: {} }] as never });
    const { c, saveProject } = await mountOn([t], 'Warrior changes');
    const fold = [...c.querySelectorAll('.editor summary')].find((s) => /Change target/.test(s.textContent ?? ''))!;
    await click(fold);
    const input = field(c, 'area')!.querySelector<HTMLInputElement>('[role=combobox]')!;
    await act(async () => { input.focus(); input.click(); });
    const option = [...input.closest('.fc-combobox')!.querySelectorAll('[role=option]')].find((o) => /uilding/.test(o.textContent ?? ''))!;
    await act(async () => { option.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    const dialog = document.querySelector('dialog, [role=dialog], [role=alertdialog]')!;
    expect(dialog.textContent).toMatch(/translation/);
    await click(buttonByText(dialog, 'Change area')!);
    await click(buttonByText(editor(c), /^Undo: put back/)!);
    expect(await savedComponent(saveProject, 'Warrior changes')).toMatchObject({ area: 'unit', row: { existing: 'UNIT_WARRIOR' }, columns: { Combat: 9 }, translations: t.translations });
  });

  it('a rule about another mod comes back where it was', async () => {
    const p = newProject('P', 'T');
    p.properties.modRelationships = ['One', 'Two'].map((title) => ({ relation: 'dependency' as const, target: 'mod' as const, id: `id-${title}`, title }));
    const saveProject = vi.fn<(dir: string, x: ModProject) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(p, { saveProject });
    await click(c.querySelector('[aria-label="Remove rule 1"]')!);
    expect(c.querySelectorAll('.fc-entry-form')).toHaveLength(1);
    await click(buttonByText(c, 'Undo: put back the rule')!);
    expect([...c.querySelectorAll<HTMLInputElement>('.fc-entry-form input[aria-label$="mod name"]')].map((i) => i.value)).toEqual(['One', 'Two']);
  });

  it('a game rule cleared says what it was and comes back', async () => {
    const { c, saveProject } = await mountOn([change('defines', '', 'Game rules', { columns: { MIN_CITY_RANGE: 5 } })], 'Game rules');
    const box = () => field(c, 'MIN_CITY_RANGE')!.querySelector('input')!;
    await act(async () => { box().focus(); box().click(); });
    await typeInto(box(), '');
    await act(async () => box().blur());
    await click(c.querySelector('[aria-label^="Undo clearing"]')!);
    expect((await savedComponent(saveProject, 'Game rules')).columns).toEqual({ MIN_CITY_RANGE: 5 });
  });
});

describe('a kept thing stays kept', () => {
  it('setting the discovery chance on an Oil-based resource keeps both its improvements', async () => {
    const { c, saveProject } = await mountOn([{ ...newResource('Tar'), row: { new: 'RESOURCE_OIL' } }], 'Tar');
    await tab(c, 'What it gives');
    await typeInto(field(c, 'DiscoveryRand')!.querySelector('input')!, '20');
    const edit = (await savedComponent(saveProject, 'Tar')).lists?.Improvement_ResourceTypes;
    expect(edit?.removed).toBeUndefined();
    expect(edit?.added).toHaveLength(1);
    expect(field(c, 'connectedBy')!.querySelector<HTMLInputElement>('[role=combobox]')!.value).toMatch(/^Keep \(.*, .*\)$/);
    await typeInto(field(c, 'DiscoveryRand')!.querySelector('input')!, '');
    expect((await savedComponent(saveProject, 'Tar')).lists?.Improvement_ResourceTypes).toBeUndefined();
  });

  it('“Nobody (only given free)” and back leaves the upkeep of its base', async () => {
    const { c, saveProject } = await mountOn([{ ...newBuilding('Mill'), row: { new: 'BUILDING_MARKET' } }], 'Mill');
    const who = () => field(c, 'ext.availability')!.querySelector('select')!;
    const apply = async () => { const b = buttonByText(editor(c), /^Apply/); if (b) await click(b); };
    await chooseOption(who(), 'freeOnly');
    await apply();
    expect((await savedComponent(saveProject, 'Mill')).columns.GoldMaintenance).toBe(0);
    await chooseOption(who(), 'everyone');
    await apply();
    expect((await savedComponent(saveProject, 'Mill')).columns.GoldMaintenance).toBeUndefined();
  });

  it('an upkeep typed as 3 and then 0 stays when the building is no longer only given free', async () => {
    const { c, saveProject } = await mountOn([{ ...newBuilding('Mill'), row: { new: 'BUILDING_MARKET' } }], 'Mill');
    const who = () => field(c, 'ext.availability')!.querySelector('select')!;
    const apply = async () => { const b = buttonByText(editor(c), /^Apply/); if (b) await click(b); };
    await chooseOption(who(), 'freeOnly');
    await apply();
    // Its box is on the tab of that choice, so the choice sees every number typed.
    for (const n of ['3', '0']) await typeInto(field(c, 'GoldMaintenance')!.querySelector('input')!, n);
    await chooseOption(who(), 'everyone');
    await apply();
    expect((await savedComponent(saveProject, 'Mill')).columns.GoldMaintenance).toBe(0);
  });

  it('“No preference” for a game civilization’s religion is shown as picked', async () => {
    const t = change('civilization', 'CIVILIZATION_AMERICA', 'America changes', { lists: { Civilization_Religions: { removed: [{ ReligionType: 'RELIGION_PROTESTANTISM' }] } } });
    const { c } = await mountOn([t], 'America changes');
    for (const x of c.querySelectorAll<HTMLElement>('.editor [role=tab]')) {
      await click(x);
      if (field(c, 'Civilization_Religions')) break;
    }
    await openFoldsAround(field(c, 'Civilization_Religions')!);
    const box = field(c, 'Civilization_Religions')!.querySelector<HTMLInputElement>('[role=combobox]')!;
    expect(box.value).toBe('No preference');
  });
});

describe('a technology’s square and what needs it', () => {
  it('a square a change moved a game technology to is taken, and every box that names it is listed', async () => {
    const tech = newTechnology('Lore');
    tech.columns = { ...tech.columns, GridX: 3, GridY: 9 };
    const mining = change('technology', 'TECH_MINING', 'Mining moved', { columns: { GridX: 3, GridY: 9 } });
    const iron = change('resource', 'RESOURCE_IRON', 'Iron later', { columns: { TechReveal: type('technology', tech) } });
    const { c } = await mountOn([tech, mining, iron], 'Lore');
    expect(editor(c).textContent).toMatch(/Taken by Mining: one would hide the other/);
    for (const x of c.querySelectorAll<HTMLElement>('.editor [role=tab]')) {
      await click(x);
      if (field(c, 'unlockedBy')) break;
    }
    expect(field(c, 'unlockedBy')!.textContent).toMatch(/Iron later/);
  });
});

describe('the store', () => {
  const load = (project: ModProject) => reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/x', project });
  const run = (s: AppState, ...actions: Action[]) => actions.reduce(reducer, s);
  const picture = (id: string): ArtAsset => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 }) as ArtAsset;

  it('an import that ends after other edits changes only its picture', () => {
    const civ = newCivilization('Folk');
    const p = newProject('P', 'T');
    p.components.push(civ);
    const typed = { ...civ.ext, leader: { ...civ.ext.leader, name: 'Ada' } };
    const s = run(
      load(p),
      { type: 'updateComponent', id: civ.id, patch: { ext: typed } as Partial<ModComponent> },
      { type: 'updateComponent', id: civ.id, patch: (now) => ({ ext: { ...(now as typeof civ).ext, leader: { ...(now as typeof civ).ext.leader, assets: { icon: 'pic' } } } }) as Partial<ModComponent> }
    );
    expect((s.project!.components[0] as typeof civ).ext.leader).toMatchObject({ name: 'Ada', assets: { icon: 'pic' } });
    // One imported into a project closed since goes nowhere.
    expect(reducer(s, { type: 'addAsset', asset: picture('pic'), session: s.session - 1 }).project!.assets).toEqual([]);
  });

  it('the files of pictures an undoable edit takes out are kept', () => {
    const t = change('unit', 'UNIT_WARRIOR', 'Changes', { assets: { icon: 'pic' } });
    const p = { ...newProject('P', 'T'), assets: [picture('pic')], components: [t] as ModComponent[] };
    const s = reducer(load(p), { type: 'updateComponent', id: t.id, patch: { assets: {} } });
    expect(keptFiles(s.removed, s.undoFiles)).toEqual(['pic.png']);
  });

  it('a leader brought back beside one of the same name gets a name of its own', () => {
    const first = newCivilization();
    const p = newProject('P', 'T');
    p.components.push(first);
    const gone = run(load(p), { type: 'removeComponent', id: first.id }, { type: 'addComponent', component: newCivilization() });
    const back = reducer(gone, { type: 'undoRemove', key: gone.removed!.at(-1)!.key });
    const leaders = back.project!.components.map((c) => (c as typeof first).ext.leader.name);
    expect(new Set(leaders).size).toBe(2);
  });
});

describe('plain words for a failure', () => {
  it('a held folder has its cure, and words for a person are shown as they are', () => {
    expect(exportHintFor('EBUSY: locked, rename')).toMatch(/^The mod folder is locked/);
    expect(exportHintFor('“flag.png” in the project’s assets folder could not be read.\nThe system said: EACCES: permission denied')).toBe('“flag.png” in the project’s assets folder could not be read.');
  });

  it('an import keeps the reason it was given, never the system’s own', () => {
    expect(saveProblem(new Error("Error invoking remote method 'project:saveMedia': Error: That image is 9000×9000 pixels."), 'Else.')).toBe('That image is 9000×9000 pixels.');
    expect(saveProblem(new Error('ENOSPC: no space left'), 'Else.')).toBe('Else.');
  });

  it('every game table is under the heading of its kind', () => {
    expect(['BuildFeatures', 'MajorCivApproachTypes', 'Flavors', 'Regions', 'Natural_Wonder_Placement'].map(category)).not.toContain('Other settings and screens');
  });
});

describe('“Replace its lists”', () => {
  it('on an improvement: its own lists come back', async () => {
    const { newImprovement } = await import('../src/core/factory');
    const farm = { ...newImprovement('Paddy'), row: { new: 'IMPROVEMENT_FARM' } } as ImprovementComponent;
    farm.lists = { Improvement_ValidTerrains: { added: [{ TerrainType: 'TERRAIN_SNOW' }] } };
    const { c, saveProject } = await mountOn([farm], 'Paddy');
    await click(buttonByText(editor(c), /^Use .* terrains, features, resources and yields/)!);
    await click(buttonByText(document.querySelector('dialog, [role=dialog], [role=alertdialog]')!, 'Replace lists')!);
    expect((await savedComponent(saveProject, 'Paddy')).lists?.Improvement_ValidTerrains?.added).not.toEqual([{ TerrainType: 'TERRAIN_SNOW' }]);
    await click(buttonByText(editor(c), 'Undo: put back its own lists')!);
    expect((await savedComponent(saveProject, 'Paddy')).lists).toEqual(farm.lists);
  });
});
