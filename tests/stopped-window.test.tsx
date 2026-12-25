// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import App from '../src/renderer/src/App';
import { StateProvider, useAppDispatch, type Action } from '../src/renderer/src/state';
import { buttonByText, click, fakeFiveCam, mountApp, render, typeInto, unmountAll, wait } from './support/renderer';

/** The part that throws while it is drawn, and for which item only. */
const broken = vi.hoisted(() => ({ part: '', item: '' }));
const throwFor = (part: string) => {
  if (broken.part === part) throw new Error(`the ${part} could not be drawn`);
};
vi.mock('../src/renderer/src/editors/registry', async (real) => {
  const m = await real<typeof import('../src/renderer/src/editors/registry')>();
  return { ...m, ComponentEditor: (p: Parameters<typeof m.ComponentEditor>[0]) => { if (p.component.name === broken.item || p.component.id === broken.item) throwFor('editor'); return m.ComponentEditor(p); } };
});
vi.mock('../src/renderer/src/PreviewPane', async (real) => {
  const m = await real<typeof import('../src/renderer/src/PreviewPane')>();
  return { ...m, PreviewPane: () => { throwFor('preview'); return m.PreviewPane(); } };
});
vi.mock('../src/renderer/src/Sidebar', async (real) => {
  const m = await real<typeof import('../src/renderer/src/Sidebar')>();
  return { ...m, Sidebar: (p: Parameters<typeof m.Sidebar>[0]) => { throwFor('side list'); return m.Sidebar(p); } };
});
vi.mock('../src/renderer/src/MediaPage', async (real) => {
  const m = await real<typeof import('../src/renderer/src/MediaPage')>();
  return { ...m, MediaPage: () => { throwFor('page'); return m.MediaPage(); } };
});
vi.mock('../src/renderer/src/Welcome', async (real) => {
  const m = await real<typeof import('../src/renderer/src/Welcome')>();
  return { ...m, Welcome: (p: Parameters<typeof m.Welcome>[0]) => { throwFor('start page'); return m.Welcome(p); } };
});
vi.mock('../src/core/references', async (real) => {
  const m = await real<typeof import('../src/core/references')>();
  return { ...m, settleTypes: (...a: Parameters<typeof m.settleTypes>) => { throwFor('edit'); return m.settleTypes(...a); } };
});
vi.mock('../src/core/itemView', async (real) => {
  const m = await real<typeof import('../src/core/itemView')>();
  return { ...m, classAsWritten: (...a: Parameters<typeof m.classAsWritten>) => { throwFor('choices'); return m.classAsWritten(...a); } };
});

const project = (): ModProject => ({ ...newProject('Isles', 'T'), components: [{ ...newUnit('Raider'), id: 'u1' }, { ...newUnit('Scout Boat'), id: 'u2' }] });
const side = (c: HTMLElement) => c.querySelector<HTMLElement>('#side')!;
const openItem = (c: HTMLElement, name: RegExp) => click(buttonByText(side(c), name)!);
const main = (c: HTMLElement) => c.querySelector<HTMLElement>('#main')!;

async function start(saveProject?: () => Promise<void>) {
  const saved: ModProject[] = [];
  const closing: { ask?: (() => Promise<unknown>) | undefined } = {};
  const opened: string[] = [];
  let served = false;
  const c = await mountApp(null, {
    // Served once, as the main process does.
    initialProject: async () => { if (served) return null; served = true; return { projectDir: '/tmp/x', project: project() }; },
    saveProject: async (_dir, p) => { await saveProject?.(); saved.push(p); },
    onCloseRequest: (ask) => { closing.ask = ask; return () => { closing.ask = undefined; }; },
    openRecentProject: async (dir) => { opened.push(dir); return { projectDir: dir, project: saved.at(-1) ?? project() }; },
  });
  return { c, saved, closing, opened };
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { broken.part = ''; broken.item = ''; vi.restoreAllMocks(); });

describe('an error while a part of the window is drawn', () => {
  it('leaves the side list, says what happened, and another item opens', async () => {
    const { c, closing } = await start();
    Object.assign(broken, { part: 'editor', item: 'Raider' });
    await openItem(c, /Raider/);
    expect(main(c).querySelector('[role=alert]')!.textContent).toContain('This page stopped working.');
    expect(main(c).querySelector('details code')!.textContent).toContain('the editor could not be drawn');
    expect(closing.ask).toBeDefined();
    expect(c.querySelector('#preview')!.textContent).not.toContain('stopped working');
    await openItem(c, /Scout Boat/);
    expect(main(c).textContent).not.toContain('stopped working');
    expect(document.getElementById('editor-heading')!.textContent).toContain('Scout Boat');
  });

  it('caused by what was typed: that is saved, the words take the focus, and the project opens again as saved', async () => {
    const { c, saved, opened } = await start();
    await openItem(c, /Raider/);
    const name = [...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!;
    // Longer than an editor just opened follows its heading (analysis.tsx).
    await wait(900);
    name.focus();
    Object.assign(broken, { part: 'editor', item: 'Raiders' });
    await typeInto(name, 'Raiders');
    expect(document.activeElement?.textContent).toBe('This page stopped working.');
    await wait(700);
    expect(saved.at(-1)!.components[0]!.name).toBe('Raiders');
    broken.part = '';
    await click(buttonByText(main(c), 'Open the project again')!);
    expect(opened).toEqual(['/tmp/x']);
    expect(main(c).textContent).not.toContain('stopped working');
    expect(side(c).textContent).toContain('Raiders');
  });

  it('an Undo that mends it brings the page back', async () => {
    const { c } = await start();
    await openItem(c, /Raider/);
    Object.assign(broken, { part: 'editor', item: 'Raiders' });
    await typeInto([...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!, 'Raiders');
    expect(main(c).textContent).toContain('This page stopped working.');
    await click(c.querySelector('.fc-history button')!);
    expect(main(c).textContent).not.toContain('stopped working');
    expect([...main(c).querySelectorAll<HTMLInputElement>('input')].some((i) => i.value === 'Raider')).toBe(true);
  });

  it('a page: the item it was opened from is kept, and opens', async () => {
    const { c } = await start();
    await openItem(c, /Raider/);
    broken.part = 'page';
    await openItem(c, /Maps and media/);
    expect(main(c).querySelector('[role=alert]')!.textContent).toContain('This page stopped working.');
    await openItem(c, /Raider/);
    expect(document.getElementById('editor-heading')!.textContent).toContain('Raider');
  });

  it('the preview: the editor beside it goes on, and the preview comes back with the next change', async () => {
    const { c } = await start();
    broken.part = 'preview';
    await openItem(c, /Raider/);
    const preview = c.querySelector('#preview')!;
    expect(preview.querySelector('[role=alert]')!.textContent).toContain('The preview stopped working.');
    broken.part = '';
    await typeInto([...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!, 'Raid');
    expect(preview.textContent).not.toContain('stopped working');
  });

  it('the rest of the window: what was typed is saved, the window still closes, and the start page is a way on', async () => {
    const { c, saved, closing } = await start();
    await openItem(c, /Raider/);
    broken.part = 'side list';
    await typeInto([...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!, 'Raid');
    expect(c.querySelector('[role=alert]')!.textContent).toContain('5CAM’s window stopped working.');
    let answer: unknown;
    await act(async () => { answer = await closing.ask!(); });
    expect(answer).toBe(true);
    expect(saved.at(-1)!.components[0]!.name).toBe('Raid');
    await click(buttonByText(c, 'Go to the start page')!);
    await wait(20);
    expect(c.querySelector('#welcome-title')).not.toBeNull();
  });

  it('the rest of the window, and the changes cannot be saved: nothing is lost without a question', async () => {
    const { c, opened } = await start(() => Promise.reject(new Error('Not saved: the disk is full.')));
    await openItem(c, /Raider/);
    broken.part = 'side list';
    await typeInto([...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!, 'Raid');
    await click(buttonByText(c, 'Open the project again')!);
    expect(opened).toEqual([]);
    expect(c.querySelector('.fc-stopped [role=status]')!.textContent).toMatch(/could not be opened again/);
    await click(buttonByText(c, 'Go to the start page')!);
    await wait(20);
    expect(c.querySelector('dialog')!.textContent).toContain('Close the project without saving?');
  });

  it('an edit that cannot be worked out leaves the project as it was, and the window says so', async () => {
    const { c, closing } = await start();
    await openItem(c, /Raider/);
    broken.part = 'edit';
    await typeInto([...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!, 'Raid');
    broken.part = '';
    expect(c.querySelector('[role=alert]')!.textContent).toContain('5CAM’s window stopped working.');
    expect(c.querySelector('.fc-stopped details')!.textContent).toContain('the edit could not be drawn');
    expect(await closing.ask!()).toBe(true);
    await click(buttonByText(c, 'Open the project again')!);
    expect(side(c).textContent).toContain('Raider');
  });

  it('items the lists of choices cannot be made from stop the editor, not the window', async () => {
    const { c } = await start();
    await openItem(c, /Raider/);
    broken.part = 'choices';
    // The lists are made anew when the project changes.
    await typeInto(main(c).querySelector<HTMLInputElement>('[data-field="name"] input')!, 'Raiders');
    expect(main(c).querySelector('[role=alert]')!.textContent).toContain('This page stopped working.');
    expect(side(c).textContent).toContain('Raider');
  });

  it('with no project open: it starts again', async () => {
    broken.part = 'start page';
    const c = await mountApp(null);
    expect(c.querySelector('[role=alert]')!.textContent).toBe('5CAM’s window stopped working.Start again to go on.');
    broken.part = '';
    await click(buttonByText(c, 'Start again')!);
    expect(c.querySelector('#welcome-title')).not.toBeNull();
  });

  it('an edit that failed is forgotten on the start page, and by “Start again” with no project open', async () => {
    const { c } = await start();
    await openItem(c, /Raider/);
    broken.part = 'edit';
    await typeInto([...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!, 'Raid');
    broken.part = '';
    await click(buttonByText(c, 'Go to the start page')!);
    await wait(20);
    expect(c.querySelector('#welcome-title')).not.toBeNull();
    expect(c.querySelector('.fc-stopped')).toBeNull();
    await unmountAll();
    // A project that cannot be taken: the edit fails while none is open.
    fakeFiveCam(null);
    let send!: React.Dispatch<Action>;
    function Reach() { send = useAppDispatch(); return null; }
    const app = await render(<StateProvider><Reach /><App /></StateProvider>);
    await act(async () => send({ type: 'loadProject', projectDir: '/tmp/y', project: project(), then: () => { throw new Error('no'); } }));
    expect(app.querySelector('.fc-stopped')!.textContent).toContain('Start again to go on.');
    await click(buttonByText(app, 'Start again')!);
    expect(app.querySelector('.fc-stopped')).toBeNull();
    expect(app.querySelector('#welcome-title')).not.toBeNull();
  });

  it('does not call the project saved when the last save failed', async () => {
    const { c } = await start(() => Promise.reject(new Error('Not saved: the disk is full.')));
    await openItem(c, /Raider/);
    await typeInto([...main(c).querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === 'Raider')!, 'Raid');
    await wait(700);
    broken.part = 'page';
    await openItem(c, /Maps and media/);
    const said = main(c).querySelector('[role=alert]')!.textContent!;
    expect(said).not.toContain('is on your disk as it was last saved');
    expect(said).toContain('Not saved');
    expect(said).toContain('while this window stays open');
  });
});
