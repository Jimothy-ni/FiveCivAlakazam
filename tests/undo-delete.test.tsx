// @vitest-environment jsdom
// Undo of a delete: the part comes back exactly, after a save too, and its files are never cleaned up meanwhile.
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newBuilding, newCivilization, newProject, newUnit } from '../src/core/factory';
import type { ModComponent, ModProject } from '../src/core/types';
import { compactAssetRecords, removeUnreferencedAssets, writeProjectFileAtomic } from '../src/main/projectFiles';
import { reducer, type Action, type AppState } from '../src/renderer/src/state';
import { keptFiles } from '../src/renderer/src/removals';
import { buttonByText, click, fakeAnimationFrames, mountApp, nextFrame } from './support/renderer';

const load = (project: ModProject) => reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/x', project });
const run = (s: AppState, ...actions: Action[]) => actions.reduce(reducer, s);
const remove = (id: string): Action => ({ type: 'removeComponent', id });
const undoLast = (s: AppState) => reducer(s, { type: 'undoRemove', key: s.removed!.at(-1)!.key });
const undoOf = (s: AppState, id: string) => reducer(s, { type: 'undoRemove', key: s.removed!.find((r) => 'component' in r && r.component.id === id)!.key });
const image = (id: string) => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 });

function world() {
  const civ = { ...newCivilization('Folk'), id: 'civ', assets: { icon: 'flag' } } as unknown as ModComponent;
  const unit = newUnit('Rider');
  unit.id = 'unit';
  unit.ext = { ...unit.ext, availability: { mode: 'unique', civilizationComponentId: 'civ' } };
  const hall = { ...newBuilding('Hall'), id: 'hall' };
  const gate = { ...newBuilding('Gate'), id: 'gate' };
  hall.columns = { ...hall.columns, FreeBuilding: 'BUILDINGCLASS_GATE' };
  const p = newProject('M', 'me');
  return load({ ...p, assets: [image('flag')], components: [civ, unit, hall, gate] });
}

describe('undoing a delete in the store', () => {
  it('puts a civilization back exactly: id, place, pictures and the unique item it had', () => {
    const s = world();
    const gone = reducer(s, remove('civ'));
    expect(gone.project!.components[0]).toMatchObject({ ext: { availability: { civilizationComponentId: null } } });
    const back = undoLast(gone);
    expect(back.project).toEqual(s.project);
    expect(back.selection).toBe('civ');
    expect(back.removed).toEqual([]);
    expect(back.editRevision).toBeGreaterThan(gone.editRevision); // saved again
  });

  it.each([[['civ', 'unit']], [['unit', 'civ']]])('several deleted (%s) come back in any order', (order) => {
    const s = world();
    const gone = run(s, ...order.map(remove), remove('gate'), remove('hall'));
    expect(gone.project!.components).toHaveLength(0);
    for (const back of [['civ', 'unit', 'hall', 'gate'], ['gate', 'unit', 'civ', 'hall'], ['hall', 'gate', 'unit', 'civ'], ['unit', 'hall', 'civ', 'gate']])
      expect(back.reduce(undoOf, gone).project).toEqual(s.project);
  });

  it('keeps what was chosen meanwhile, and follows names changed meanwhile', () => {
    const s = world();
    const unit = s.project!.components[1]!;
    const everyone = run(s, remove('civ'), { type: 'updateComponent', id: 'unit', patch: { ext: { ...unit.ext, availability: { mode: 'everyone' } } } as Partial<ModComponent> });
    expect(undoLast(everyone).project!.components[1]).toMatchObject({ ext: { availability: { mode: 'everyone' } } });
    // The deleted hall names the gate; the gate is renamed while the hall is away.
    const renamed = run(s, remove('hall'), { type: 'updateComponent', id: 'gate', patch: { name: 'Arch' } });
    expect(undoLast(renamed).project!.components[2]!.columns).toMatchObject({ FreeBuilding: 'BUILDINGCLASS_ARCH' });
    // The deleted gate is named by the hall; the prefix changes while the gate is away.
    const prefixed = run(s, remove('gate'), { type: 'setProperties', properties: { typePrefix: 'ZZ' } });
    expect(undoLast(prefixed).project!.components[2]!.columns).toMatchObject({ FreeBuilding: 'BUILDINGCLASS_ZZ_GATE' });
  });

  it('a name taken by a part added since gets the next number; nothing else does', () => {
    const s = world();
    const taken = run(s, remove('gate'), { type: 'addComponent', component: newBuilding('Gate') });
    expect(undoLast(taken).project!.components.map((c) => c.name)).toEqual(['Folk', 'Rider', 'Hall', 'Gate 2', 'Gate']);
  });

  it('is forgotten when the project closes or another opens', () => {
    const gone = reducer(world(), remove('civ'));
    expect(reducer(gone, { type: 'closeProject' }).removed).toBeUndefined();
    expect(reducer(gone, { type: 'loadProject', projectDir: '/y', project: newProject('N', 'me') }).removed).toBeUndefined();
  });

  it('puts a file under Maps and media back in its place', () => {
    const p = newProject('M', 'me');
    const file = (id: string) => ({ sourceAssetId: id, name: `${id}.mp3`, purpose: 'track' as const, target: '' });
    const s = load({ ...p, assets: [image('a'), image('b')], pack: { files: [file('a'), file('b')] } });
    const gone = reducer(s, { type: 'removeFile', id: 'a' });
    expect(gone.project!.pack!.files).toHaveLength(1);
    expect(undoLast(gone).project).toEqual(s.project);
  });
});

describe('the files of a deleted part', () => {
  it('survive every save while Undo is offered, and go once it is not', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-undo-'));
    try {
      await mkdir(join(dir, 'assets'));
      await writeFile(join(dir, 'assets', 'flag.png'), 'png');
      const save = async (s: AppState, keep: string[]) => {
        const { project } = await compactAssetRecords(dir, s.project!, new Set(keep));
        await writeProjectFileAtomic(dir, project);
        await removeUnreferencedAssets(dir, project, new Set(keep));
      };
      const s = world();
      await save(s, []);
      const gone = reducer(s, remove('civ'));
      for (let i = 0; i < 3; i++) await save(gone, keptFiles(gone.removed)); // past the backup too
      expect(await readdir(join(dir, 'assets'))).toEqual(['flag.png']);
      for (let i = 0; i < 3; i++) await save(gone, []); // the project was closed and opened again
      expect(await readdir(join(dir, 'assets'))).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('records the save left out come back with the part', () => {
    const gone = reducer(world(), remove('civ'));
    expect(reducer(gone, { type: 'dropAssets', ids: ['flag'], session: gone.session }).project!.assets).toHaveLength(1);
    expect(undoLast({ ...gone, project: { ...gone.project!, assets: [] } }).project!.assets).toHaveLength(1);
  });
});

describe('the message', () => {
  it('stays, takes no focus, names its files in the save, and Undo brings the part back after an autosave', async () => {
    fakeAnimationFrames();
    const saveProject = vi.fn<(dir: string, p: ModProject, keep?: string[]) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(world().project!, { saveProject });
    const rows = () => Array.from(c.querySelectorAll<HTMLButtonElement>('#component-rows button'));
    await click(rows()[0]!);
    await click(c.querySelector('.fc-delete .rj-danger')!);
    await click(c.querySelector('dialog .rj-danger')!);
    await nextFrame();
    expect(rows()).toHaveLength(3);
    const box = () => c.querySelector('[data-notice=deleted]');
    expect(box()!.textContent).toContain('Deleted the civilization “Folk”.');
    expect(document.activeElement).toBe(c.querySelector('#editor-heading'));
    await act(async () => { await new Promise((r) => setTimeout(r, 750)); });
    expect(saveProject.mock.calls.at(-1)![2]).toEqual(['flag.png']);
    expect(box()).not.toBeNull();
    // Dismissing loses nothing: the side list still has it.
    await click(buttonByText(box()!, 'Dismiss')!);
    expect(box()).toBeNull();
    const list = Array.from(c.querySelectorAll('.fc-side details')).find((d) => /^Deleted/.test(d.textContent!)) as HTMLDetailsElement;
    await act(async () => { list.open = true; list.dispatchEvent(new Event('toggle')); });
    await click(list.querySelector('[aria-label="Undo deleting Folk"]')!);
    await nextFrame();
    expect(rows()).toHaveLength(4);
    expect(c.querySelector('.editor h1')!.textContent).toMatch(/^Folk/);
    expect(document.activeElement).toBe(c.querySelector('#editor-heading'));
  });
});
