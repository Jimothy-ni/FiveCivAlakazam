// @vitest-environment jsdom
/**
 * What fails while the project or the window waits to close is told once, by an answer that is still listened to,
 * whatever was asked to close and in which order (src/renderer/src/exportsInFlight.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FailedMeanwhile } from '../src/core/failureWords';
import { act } from 'react';
import { newProject, newUnit } from '../src/core/factory';
import { closeQuestionText } from '../src/main/closeGuard';
import { beginClosing, forgetFailures, trackExport, trackFile } from '../src/renderer/src/exportsInFlight';
import type { ArtAsset, ModProject } from '../src/core/types';
import { buttonByText, click, mountApp, typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => { await unmountAll(); forgetFailures(); });

const tick = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const later = <T,>() => { let settle!: (v: T) => void; let fail!: (e: unknown) => void; const done = new Promise<T>((r, j) => { settle = r; fail = j; }); return { done, settle, fail }; };

describe('who tells it', () => {
  /** A request that answers as the app does: nothing when another answers in its place. */
  const ask = (what: 'project' | 'window') => {
    const closing = beginClosing(what);
    return closing.settled().then(() => { const said = closing.overtaken() ? null : closing.tell().map((f) => f.words); closing.end(); return said; });
  };
  it.each([
    [['window', 'window'], [null, ['a']]],
    [['project', 'window'], [null, ['a']]],
    [['window', 'project'], [['a'], null]],
    [['project', 'window', 'window'], [null, null, ['a']]],
  ] as const)('%j', async (order, said) => {
    const [file, slow] = [later<string>(), later<void>()];
    trackFile(file.done);
    trackFile(slow.done);
    const asked = [ask(order[0])];
    file.settle('a');
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 5));
    for (const what of order.slice(1)) asked.push(ask(what));
    slow.settle();
    expect(await Promise.all(asked)).toEqual(said);
    // Once: the next close has nothing to tell.
    expect(await ask('window')).toEqual([]);
  });

  it('one that breaks instead of answering is told too, and one before any close is not', async () => {
    const [early, broken] = [later<string>(), later<string>()];
    trackFile(early.done);
    early.settle('said on the page');
    await new Promise((r) => setTimeout(r, 5));
    trackExport(broken.done);
    const asked = ask('project');
    broken.fail(new TypeError('x is not a function'));
    expect(await asked).toEqual(['A file could not be added.']);
  });
});

describe('in the app', () => {
  type Answer = boolean | FailedMeanwhile | null;
  async function open(over: Parameters<typeof mountApp>[1] = {}) {
    let onClose!: () => Promise<boolean | FailedMeanwhile>;
    const closeProject = vi.fn(() => Promise.resolve());
    const project = newProject('Rivers', 'T');
    project.components.push(newUnit('Tiger'));
    const c = await mountApp(project, { closeProject, onCloseRequest: (h) => { onClose = h; return () => undefined; }, ...over });
    const closeWindow = async () => { const said: { answer: Answer } = { answer: null }; await act(async () => { void onClose().then((a) => { said.answer = a; }); }); return said; };
    return { c, closeProject, closeWindow };
  }
  async function dropMap(c: HTMLElement, name = 'Banks.lua') {
    await click(buttonByText(c.querySelector<HTMLElement>('.fc-side')!, /^Maps and media/)!);
    const bytes = new TextEncoder().encode('function GetMapScriptInfo() return { Name = "Banks" } end');
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [{ name, size: bytes.length, arrayBuffer: async () => bytes.slice().buffer }] } });
    await act(async () => { c.querySelector('.fc-file-drop')!.dispatchEvent(event); });
    await tick();
  }

  it('Close project, then the window: the window asks, the project stays, and nothing is asked twice', async () => {
    const file = later<ArtAsset>();
    const { c, closeProject, closeWindow } = await open({ saveMedia: () => file.done });
    await dropMap(c);
    await click(buttonByText(c, 'Close project')!);
    const window = await closeWindow();
    await act(async () => file.fail(new Error('There is no room.')));
    await tick(60);
    expect(window.answer).toEqual({ words: expect.stringMatching(/^Banks\.lua: .*There is no room\./) as string, exported: false });
    expect(closeProject).not.toHaveBeenCalled();
    expect(document.querySelector('dialog[open]')).toBeNull();
    // Kept open: asked again, there is nothing left to tell, and it closes.
    const again = await closeWindow();
    await tick(60);
    expect(again.answer).toBe(true);
  });

  it('an export that fails while the project closes is told, and the project stays open', async () => {
    const run = later<never>();
    const { c, closeProject } = await open({ exportMod: () => run.done });
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true })); });
    await click(buttonByText(c, 'Close project')!);
    await act(async () => run.fail(new Error('The mod could not be written to “/MODS”, because the disk is full. Make some room on it, then export again.')));
    await tick(60);
    expect(closeProject).not.toHaveBeenCalled();
    const dialog = document.querySelector('dialog[open]')!;
    expect(dialog.textContent).toMatch(/Close the project anyway\?Your mod was not exported\. The mod could not be written to “\/MODS”, because the disk is full\..*Everything else is saved\. Keep the project open to try again\./);
    const text = closeQuestionText('file', false, { words: 'Not exported, whatever these words are. The disk is full.', exported: true });
    expect([text.message, text.detail]).toEqual(['Not everything was finished.', 'Not exported, whatever these words are. The disk is full. Everything else is saved. Keep the window open to try again.']);
  });

  it('an export that stops at a question while the project closes: only that question is asked', async () => {
    const run = later<{ conflict: { items: { kind: 'foreign'; path: string }[]; fingerprint: string } }>();
    const { c, closeProject } = await open({ exportMod: () => run.done as never });
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true })); });
    await click(buttonByText(c, 'Close project')!);
    await act(async () => run.settle({ conflict: { items: [{ kind: 'foreign', path: '/MODS/Rivers (v 1)' }], fingerprint: 'f'.repeat(64) } }));
    await tick(60);
    expect(closeProject).not.toHaveBeenCalled();
    const dialogs = document.querySelectorAll('dialog[open]');
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]!.textContent).toMatch(/Something is in the way/);
    expect(buttonByText(c, 'Close project')).toBeTruthy();
  });

  it('an example added from the search is waited for, and saved', async () => {
    const picture = later<ArtAsset>();
    let n = 0;
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const { c, closeProject } = await open({ saveProject, saveMedia: async (_d, name) => { const a = await picture.done; return { ...a, id: `p${n++}`, fileName: `p${n}.png`, originalName: name }; } });
    await click(buttonByText(c.querySelector('.fc-side')!, /Add to your mod/)!);
    await typeInto(c.querySelector<HTMLInputElement>('main input')!, 'north pole');
    const result = [...c.querySelectorAll<HTMLElement>('.fc-add-results button')].find((b) => b.querySelector('.fc-result-example'))!;
    await click(result);
    await tick(60);
    await click(buttonByText(c, 'Close project')!);
    await tick(60);
    expect(closeProject).not.toHaveBeenCalled();
    await act(async () => picture.settle({ id: '', fileName: '', originalName: '', width: 1, height: 1 }));
    for (let i = 0; i < 40 && !closeProject.mock.calls.length; i++) await tick(50);
    expect(document.querySelector('dialog[open]')?.textContent).toBeUndefined();
    expect(closeProject).toHaveBeenCalled();
    expect((saveProject.mock.lastCall as unknown as [string, ModProject])[1].components.length).toBeGreaterThan(1);
  });

  it('a project being made from an example: closing the window waits, and its first save holds the example', async () => {
    const picture = later<void>();
    let n = 0;
    let onClose!: () => Promise<boolean | FailedMeanwhile>;
    const createProject = vi.fn((name: string, author: string, folder: string, toFill?: boolean) => Promise.resolve({ projectDir: folder, project: newProject(name, author + (toFill ? '' : '!')) }));
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(null, { createProject, saveProject, newProjectFolder: async (name) => ({ parent: '/m', folder: `/m/${name}` }), onCloseRequest: (h) => { onClose = h; return () => undefined; },
      saveMedia: async (_d, name) => { await picture.done; n++; return { id: `p${n}`, fileName: `p${n}.png`, originalName: name, width: 1, height: 1 }; } });
    await click(buttonByText(c, /^Make a project from it/)!);
    await tick(60);
    await click(buttonByText(document.querySelector('dialog[open]')!, 'Create project')!);
    await tick(60);
    expect(createProject.mock.lastCall![3]).toBe(true);
    let answer: Answer = null;
    await act(async () => { void onClose().then((a) => { answer = a; }); });
    await tick(60);
    expect(answer).toBeNull();
    expect(saveProject).not.toHaveBeenCalled();
    await act(async () => picture.settle());
    for (let i = 0; i < 40 && answer === null; i++) await tick(50);
    expect(answer).toBe(true);
    expect(saveProject.mock.calls[0]![1].components.length).toBeGreaterThan(0);
  });

  it('a mod being read for a rule is waited for, and what it gave is saved', async () => {
    const read = later<unknown>();
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const { c, closeProject } = await open({ saveProject, learnMod: () => read.done as never });
    await click(buttonByText(c.querySelector('.fc-side')!, /Mod properties/)!);
    for (const d of c.querySelectorAll<HTMLDetailsElement>('main details')) { d.open = true; d.dispatchEvent(new Event('toggle')); }
    await tick();
    await click(buttonByText(c, 'Add a rule')!);
    await click(buttonByText(c, /^Choose an installed mod/)!);
    await click(buttonByText(c, 'Close project')!);
    await tick();
    expect(closeProject).not.toHaveBeenCalled();
    const id = '11111111-1111-4111-8111-111111111111';
    await act(async () => read.settle({ file: 'x', id, name: 'Seasons', learned: { version: 3, columns: [], tables: [], unread: [] } }));
    await tick(60);
    expect(closeProject).toHaveBeenCalled();
    expect((saveProject.mock.lastCall as unknown as [string, ModProject])[1].properties.modRelationships).toMatchObject([{ id, title: 'Seasons' }]);
  });
});
