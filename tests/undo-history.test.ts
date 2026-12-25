/**
 * The undo history in the store: what one step is, what Undo and Redo give back, what an export fixes for good, which
 * files a step keeps, and a long run of random edits. The keys and buttons are in undo-keys.test.tsx, every editor in
 * undo-every-editor.test.tsx.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import { freezeDatabaseIds, loadProject } from '../src/core/migrate';
import type { ModComponent, ModProject } from '../src/core/types';
import { historyFiles, MOST_STEPS, sameData } from '../src/renderer/src/history';
import type { Press } from '../src/renderer/src/presses';
import { reducer, type Action, type AppState } from '../src/renderer/src/state';

const load = (project: ModProject) => reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/x', project });
let turn = 0;
const press = (more: Partial<Press> = {}): Press => ({ turn: ++turn, ...more });
const run = (s: AppState, ...actions: Action[]) => actions.reduce(reducer, s);
const undo = (s: AppState) => reducer(s, { type: 'undo' });
const redo = (s: AppState) => reducer(s, { type: 'redo' });
const patch = (id: string, change: Partial<ModComponent>, p = press()): Action => ({ type: 'updateComponent', id, patch: change, press: p });
const steps = (s: AppState) => s.history?.past.length ?? 0;
const image = (id: string) => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 });
const exported = (s: AppState): Action => ({ type: 'adoptFrozenIds', exported: freezeDatabaseIds(s.project!), session: s.session });

function world() {
  const hall = { ...newBuilding('Hall'), id: 'hall' };
  hall.columns = { ...hall.columns, FreeBuilding: 'BUILDINGCLASS_GATE' };
  return load({ ...newProject('M', 'me'), assets: [image('old')], components: [hall, { ...newBuilding('Gate'), id: 'gate' }, { ...newUnit('Rider'), id: 'unit' }] });
}
const part = (s: AppState, id: string) => s.project!.components.find((c) => c.id === id)!;

describe('a step', () => {
  it('is everything one press sends', () => {
    const s = world();
    const p = press({ what: 'Import picture' });
    const after = run(s, { type: 'addAsset', asset: image('new'), session: s.session, press: p }, patch('unit', { assets: { icon: 'new' } }, p));
    expect(steps(after)).toBe(1);
    expect(undo(after).project).toBe(s.project);
    expect(redo(undo(after)).project).toEqual(after.project);
  });

  it('is one press also where it changes two items', () => {
    const s = world();
    const p = press();
    const after = run(s, patch('unit', { name: 'A' }, p), patch('gate', { name: 'B' }, p));
    expect(steps(after)).toBe(1);
    expect(undo(after).project).toBe(s.project);
  });

  it('is one run of typing, until another change', () => {
    const type = (name: string, run: number) => patch('unit', { name }, press({ run, stay: 1 }));
    const s = world();
    const one = run(s, type('A', 1), type('Ab', 1), type('Abc', 1));
    expect(steps(one)).toBe(1);
    expect(part(undo(one), 'unit').name).toBe('Rider');
    expect(steps(run(one, type('Abcd', 2)))).toBe(2);
    expect(steps(run(one, patch('gate', { name: 'Arch' }), type('Abcd', 1)))).toBe(3);
    // After an Undo typing begins a step of its own.
    expect(steps(run(undo(run(one, patch('gate', { name: 'Arch' }))), type('Abcd', 1)))).toBe(2);
  });

  it('is nothing where nothing changed', () => {
    const s = world();
    expect(steps(run(s, patch('unit', { name: 'Rider' })))).toBe(0);
    const typed = run(s, patch('unit', { name: 'R' }, press({ run: 1 })), patch('unit', { name: 'Rider' }, press({ run: 1 })));
    expect(steps(typed)).toBe(0);
    expect(typed.project).toEqual(s.project);
  });

  it('typing deleted again by hand stays to go back to; typing its box refused on leaving does not', () => {
    const type = (name: string, run: number, left = false) => patch('unit', { name }, press({ run, stay: 1, left }));
    const typed = run(world(), type('Riders', 1), type('Riders of', 2), type('Rider', 3));
    expect(steps(typed)).toBe(3);
    expect(part(undo(typed), 'unit').name).toBe('Riders of');
    expect(steps(run(world(), type('Riders', 1), type('Riders of', 2), type('Rider', 2, true)))).toBe(0);
  });

  it('a picture that lands in the middle of typing is one between two', () => {
    const type = (name: string, run: number) => patch('unit', { name }, press({ run, stay: 1 }));
    const p = press({ late: true });
    const s = run(world(), type('Riders', 1), patch('unit', { assets: { icon: 'old' } }, p), type('Riders of', 1));
    expect([undo(s), undo(undo(s)), undo(undo(undo(s)))].map((x) => [part(x, 'unit').name, part(x, 'unit').assets.icon])).toEqual([['Riders', 'old'], ['Riders', undefined], ['Rider', undefined]]);
  });

  it('knows where the caret was before the run and after it', () => {
    const type = (name: string, to: number) => patch('unit', { name }, press({ run: 1, stay: 1, caret: { from: 5, to } }));
    const s = run(world(), type('Riders', 6), type('Riders of', 9));
    expect(undo(s).history!.said!.caret).toBe(5);
    expect(redo(undo(s)).history!.said!.caret).toBe(9);
  });

  it('is not opening, searching the game rules of a change, or what was read from the file', () => {
    const s = world();
    expect(steps(run(s, { type: 'select', selection: 'unit', press: press() }, { type: 'dropAssets', ids: ['old'] }))).toBe(0);
    expect(s.history).toBeUndefined();
    const rules: ModComponent = { ...newTweak('Rules'), area: 'defines', id: 'rules', row: { existing: '' } };
    const change = load({ ...newProject('M', 'me'), components: [rules] });
    expect(steps(run(change, patch('rules', { ext: { ...rules.ext, ruleFilter: 'city' } } as Partial<ModComponent>)))).toBe(0);
  });

  it('ends with the project', () => {
    const s = run(world(), patch('unit', { name: 'A' }));
    expect(reducer(s, { type: 'closeProject' }).history).toBeUndefined();
    expect(load(s.project!).history).toBeUndefined();
    // Another project offered while this one is open is not taken, and nothing of this one goes.
    expect(reducer(s, { type: 'loadProject', projectDir: '/y', project: newProject('N', 'me'), ifNoneOpen: true })).toBe(s);
  });

  it('is kept for the last ones only', () => {
    let s = world();
    for (let i = 0; i < MOST_STEPS + 20; i++) s = run(s, patch('unit', { name: `N${i}` }));
    expect(steps(s)).toBe(MOST_STEPS);
  });
});

describe('Undo and Redo', () => {
  it('take back a delete with its links, its line under Deleted and its message', () => {
    const s = world();
    const gone = run(s, { type: 'removeComponent', id: 'gate', press: press() });
    const back = undo(gone);
    expect(back.project).toBe(s.project);
    expect([back.removed ?? [], back.deletedNotice]).toEqual([[], undefined]);
    expect(redo(back).removed).toHaveLength(1);
    expect(redo(back).project).toEqual(gone.project);
  });

  it('an Undo beside the thing itself, straight after, counts as undoing it', () => {
    const gone = run(world(), patch('unit', { name: 'A' }), { type: 'removeComponent', id: 'gate', press: press() });
    const back = run(gone, { type: 'undoRemove', key: gone.removed![0]!.key, press: press({ what: 'Undo deleting Gate', undoes: true }) });
    expect(steps(back)).toBe(1);
    // So the next Undo goes on to the change before, and never deletes it again.
    expect(undo(back).project!.components.map((c) => c.name)).toEqual(['Hall', 'Gate', 'Rider']);
    expect(redo(back).project!.components.map((c) => c.name)).toEqual(['Hall', 'A']);
    // Later, it is a change like any other.
    const later = run(gone, patch('unit', { name: 'B' }), { type: 'undoRemove', key: gone.removed![0]!.key, press: press({ what: 'Undo deleting Gate', undoes: true }) });
    expect(steps(later)).toBe(4);
    expect(undo(later).history!.said!.words).toBe('Undone: Put back Gate');
  });

  it('an Undo beside it that sends several changes counts so too', () => {
    const s = world();
    const p = press({ what: 'Make a new promotion' });
    const made = run(s, { type: 'addComponent', component: { ...newPromotion('Swift'), id: 'swift' }, keepSelection: true, press: p }, patch('unit', { texts: { Help: 'swift' } } as Partial<ModComponent>, p));
    const q = press({ what: 'Undo: remove “Swift”', undoes: true });
    const back = run(made, patch('unit', { texts: part(s, 'unit').texts }, q), { type: 'removeComponent', id: 'swift', quiet: true, press: q });
    expect([steps(back), sameData(back.project, s.project)]).toEqual([0, true]);
    expect(redo(back).project).toEqual(made.project);
  });

  it('go back to where the change was made, or to the item a slow one landed in', () => {
    let s = run(world(), { type: 'select', selection: 'unit', press: press() }, { type: 'editorTab', key: 'unit', id: 'combat', press: press() });
    s = run(s, patch('unit', { name: 'A' }, press({ what: 'Unit name', control: { field: 'name', name: 'Unit name', tag: 'INPUT', nth: 0 } })), { type: 'select', selection: 'gate', press: press() });
    const back = undo(s);
    expect([back.selection, back.editorTab?.id, back.history!.said]).toMatchObject(['unit', 'combat', { words: 'Undone: Unit name, Rider', field: 'name' }]);
    expect(redo(back).history!.said!.words).toBe('Redone: Unit name, A');
    const late = run(s, patch('unit', { assets: { icon: 'old' } }, press({ late: true })), { type: 'select', selection: 'hall', press: press() });
    expect(undo(late)).toMatchObject({ selection: 'unit', history: { said: { field: 'assets.icon' } } });
  });

  it('are named after the page when made on one', () => {
    const s = run(world(), { type: 'select', selection: 'unit', press: press() }, { type: 'select', selection: 'page:rules', press: press() });
    const rule: ModComponent = { ...newTweak('Rules'), area: 'defines', id: 'rules', row: { existing: '' } };
    const made = run(s, { type: 'addComponent', component: rule, keepSelection: true, press: press({ what: 'City strength' }) });
    expect(undo(made)).toMatchObject({ selection: 'page:rules', history: { said: { words: 'Undone: City strength, Game rules' } } });
    expect(undo(run(made, patch('rules', { columns: { X: 1 } }, press({ what: 'City strength' })))).history!.said!.words).toBe('Undone: City strength, Game rules');
  });

  it('are saved like any edit, and say so when there is nothing', () => {
    const s = run(world(), patch('unit', { name: 'A' }));
    expect(undo(s).editRevision).toBe(s.editRevision + 1);
    const none = undo(undo(s));
    expect(none.history!.said!.words).toBe('Nothing to undo.');
    expect(none.editRevision).toBe(undo(s).editRevision);
  });

  it('a new change ends what could be redone', () => {
    const s = undo(run(world(), patch('unit', { name: 'A' })));
    expect(redo(s).project!.components[2]!.name).toBe('A');
    expect(run(s, patch('gate', { name: 'B' })).history!.future).toEqual([]);
  });
});

describe('what an export fixed', () => {
  it('stays with the items in every state from before it, links following', () => {
    let s = run(world(), patch('gate', { name: 'Arch' }), patch('unit', { name: 'Knight' }));
    s = run(s, exported(s));
    const first = undo(undo(s));
    expect(first.project!.components.map((c) => [c.name, c.dbName])).toEqual([['Hall', 'HALL'], ['Gate', 'ARCH'], ['Rider', 'KNIGHT']]);
    expect(part(first, 'hall').columns).toMatchObject({ FreeBuilding: 'BUILDINGCLASS_ARCH' });
    expect(redo(redo(first)).project).toEqual(s.project);
  });

  it('is put into an item that was undone while the export ran, or deleted before', () => {
    const s = run(world(), { type: 'addComponent', component: { ...newPromotion('Swift'), id: 'swift' }, press: press() });
    const back = run(undo(s), exported(s));
    expect(part(redo(back), 'swift').dbName).toBe('SWIFT');
    const gone = run(s, exported(s), { type: 'removeComponent', id: 'swift', press: press() });
    expect(part(undo(gone), 'swift').dbName).toBe('SWIFT');
  });

  it('is put into an undone item also when it fixes nothing in what is open', () => {
    let s = run(world(), patch('gate', { name: 'Arch' }));
    s = run(s, exported(s), { type: 'addComponent', component: { ...newPromotion('Swift'), id: 'swift' }, press: press() });
    expect(part(redo(run(undo(s), exported(s))), 'swift').dbName).toBe('SWIFT');
  });

  it('does not come back over a prefix accepted after it', () => {
    let s = run(world(), patch('unit', { name: 'A' }), { type: 'setProperties', properties: { typePrefix: 'MFM' }, press: press() });
    s = run(s, exported(s), { type: 'setProperties', properties: { typePrefix: 'XY', frozenTypePrefix: 'XY' }, press: press() });
    expect(undo(s).project!.properties.frozenTypePrefix).toBe('MFM');
    expect(redo(undo(s)).project!.properties.frozenTypePrefix).toBe('XY');
  });

  it('keeps the prefix of the published mod, so a prefix from before it cannot be exported unseen', () => {
    const s = run(world(), { type: 'setProperties', properties: { typePrefix: 'MFM' }, press: press() });
    const back = undo(run(s, exported(s)));
    expect(back.project!.properties).toMatchObject({ frozenTypePrefix: 'MFM' });
    expect(back.project!.properties.typePrefix ?? '').not.toBe('MFM');
  });
});

describe('files', () => {
  it('of every state Undo or Redo can give are named to the save', () => {
    const s = world();
    const p = press();
    const added = run(s, { type: 'addAsset', asset: image('new'), session: s.session, press: p }, patch('unit', { assets: { icon: 'new' } }, p));
    expect(historyFiles(undo(added).history)).toContain('new.png');
    expect(historyFiles(undefined)).toEqual([]);
  });
});

/** mulberry32. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** A link and the id of what it names, side by side, so both travel together. */
const linkTo = (s: AppState, target: ModComponent) => ({ FreeBuilding: classOf(s.project!, target) });
const classOf = (p: ModProject, c: ModComponent) => componentTypeName('buildingClass', c, normalizeTypePrefix(p.properties.typePrefix));
/** The project without what an export fixes: links by the item they name. */
const plain = (p: ModProject) => JSON.stringify({
  ...p, properties: { ...p.properties, frozenTypePrefix: undefined },
  components: p.components.map((c) => ({ ...c, dbName: undefined, columns: { ...c.columns, ...('FreeBuilding' in c.columns ? { FreeBuilding: c.texts.Help } : {}) } })),
});

describe('random edits, undos, redos, deletes, exports and saves', () => {
  const SEEDS = Number(process.env.SEEDS || 60);
  it.each(Array.from({ length: SEEDS }, (_, i) => i + 1))('seed %i', (seed) => {
    const r = random(seed);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
    let n = 0;
    const p0 = newProject('M', 'me');
    p0.components = [{ ...newBuilding('Start'), id: 'b0' }, { ...newUnit('Rider'), id: 'u0' }];
    let s = load(p0);
    const first = plain(s.project!);
    /** What each Undo must give, oldest first. */
    let was: string[] = [];
    let running: ModProject | null = null;
    const published = new Map<string, string>();
    const publish = (p: ModProject) => { for (const c of p.components) if (!published.has(c.id)) published.set(c.id, c.dbName!); };

    for (let i = 0; i < 160; i++) {
      const before = s;
      const { components } = s.project!;
      const buildings = components.filter((c) => c.area === 'building');
      const any = components.length ? pick(components) : undefined;
      const x = r();
      if (x < 0.2 && s.history) {
        const count = steps(s);
        s = undo(s);
        if (count) {
          expect(plain(s.project!), `undo at ${i}`).toBe(was.pop());
          // There and back again, exactly.
          expect(redo(s).project, `redo at ${i}`).toEqual(before.project);
        }
      } else if (x < 0.3 && s.history?.future.length) {
        was.push(plain(s.project!));
        s = redo(s);
      } else {
        const p = press({ what: 'Box' });
        if (x < 0.42 || !any) s = run(s, { type: 'addComponent', component: { ...pick([newBuilding, newUnit, newPromotion])(`Item ${++n}`), id: `i${n}` }, press: p });
        else if (x < 0.5) s = run(s, { type: 'removeComponent', id: any.id, press: p });
        else if (x < 0.56 && s.removed?.length) s = run(s, { type: 'undoRemove', key: pick(s.removed).key, press: { ...p, undoes: true } });
        else if (x < 0.66) s = run(s, patch(any.id, { name: `Named ${++n}` }, p));
        else if (x < 0.76) s = run(s, patch(any.id, { name: `${any.name}${pick(['a', 'b'])}` }, { ...p, run: Number(any.id.slice(1)) * 1000 + Math.floor(i / 4) }));
        else if (x < 0.86 && buildings.length > 1) {
          const [a, b] = [pick(buildings), pick(buildings)];
          s = run(s, patch(a.id, { columns: { ...a.columns, ...linkTo(s, b) }, texts: { ...a.texts, Help: b.id } } as Partial<ModComponent>, p));
        } else if (x < 0.89) s = run(s, { type: 'addAsset', asset: image(`a${++n}`), session: s.session, press: p }, patch(any.id, { assets: { icon: `a${n}` } }, p));
        else if (x < 0.91 && !published.size) s = run(s, { type: 'setProperties', properties: { typePrefix: pick(['AA', 'BB', '']) }, press: p });
        else if (x < 0.95) running ??= freezeDatabaseIds(s.project!);
        else if (running) {
          publish(running);
          s = run(s, { type: 'adoptFrozenIds', exported: running, session: s.session });
          running = null;
        } else s = run(s, { type: 'markSaved', revision: s.editRevision });
        const more = steps(s) - steps(before);
        if (more === 1) was.push(plain(before.project!));
        else if (more < 0) was = was.slice(0, more);
      }

      const { project } = s;
      // It is a project 5CAM opens again as it is.
      const onDisk = JSON.parse(JSON.stringify(project)) as ModProject;
      expect(sameData(loadProject(onDisk), project), `opens at ${i}`).toBe(true);
      // Every link names its item, whatever that is called now.
      for (const c of project!.components) {
        const target = 'FreeBuilding' in c.columns && project!.components.find((t) => t.id === c.texts.Help);
        if (target) expect(c.columns.FreeBuilding, `link at ${i}`).toBe(classOf(project!, target));
      }
      // What was published keeps its name, deleted or not.
      for (const c of [...project!.components, ...(s.removed ?? []).flatMap((d) => ('component' in d ? [d.component] : []))])
        if (published.has(c.id)) expect(c.dbName, `published at ${i}`).toBe(published.get(c.id));
      const files = new Set([...historyFiles(s.history), ...project!.assets.map((a) => a.fileName)]);
      for (const c of project!.components) if (c.assets.icon) expect(files.has(`${c.assets.icon}.png`)).toBe(true);
    }
    while (steps(s)) s = undo(s);
    expect(plain(s.project!)).toBe(first);
  });
});
