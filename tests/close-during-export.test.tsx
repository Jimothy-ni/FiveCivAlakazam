// @vitest-environment jsdom
/**
 * Closing the project (or the window) while a first export is still running waited for saves only; the export's
 * frozen identities arrived after the project had closed and were dropped, so a rename after reopening changed
 * a Type the shipped mod already used. Closing now waits for the export, and the identities are saved first.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FailedMeanwhile } from '../src/core/failureWords';
import { act } from 'react';
import { newProject, newUnit } from '../src/core/factory';
import { freezeDatabaseIds } from '../src/core/migrate';
import type { ArtAsset, ModProject } from '../src/core/types';
import type { ExportReport } from '../src/preload/api';
import { buttonByText, click, mountApp, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const tick = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

function delayedExport() {
  let finish: (() => void) | null = null;
  const exportMod = vi.fn(
    (_dir: string, project: ModProject) =>
      new Promise<ExportReport>((resolve) => {
        finish = () => resolve({ modDir: '/MODS/X', fileCount: 1, warnings: [], explain: [], project: freezeDatabaseIds(project) });
      })
  );
  return { exportMod, finish: () => finish!() };
}

describe('closing waits for a running export', () => {
  it('Close project during a first export: the frozen identities are saved before the project closes', async () => {
    const project = newProject('Saga', 'T');
    project.components.push(newUnit('Tiger'));
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const closeProject = vi.fn(() => Promise.resolve());
    const { exportMod, finish } = delayedExport();
    const c = await mountApp(project, { saveProject, closeProject, exportMod });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }));
    });
    expect(exportMod).toHaveBeenCalledTimes(1);
    await click(buttonByText(c, 'Close project')!);
    await tick();
    // Still waiting for the export: the project is not closed yet.
    expect(closeProject).not.toHaveBeenCalled();
    await act(async () => finish());
    await tick(60);
    expect(closeProject).toHaveBeenCalled();
    const saved = (saveProject.mock.calls.at(-1) as unknown as [string, ModProject])[1];
    expect(saved.components[0]!.dbName).toBe('TIGER');
    // The save came before the close.
    expect(saveProject.mock.invocationCallOrder.at(-1)!).toBeLessThan(closeProject.mock.invocationCallOrder[0]!);
  });

  it('closing the window during an export waits for it and saves its identities', async () => {
    const project = newProject('Saga', 'T');
    project.components.push(newUnit('Tiger'));
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const { exportMod, finish } = delayedExport();
    let onClose: (() => Promise<boolean | FailedMeanwhile>) | null = null;
    await mountApp(project, {
      saveProject,
      exportMod,
      onCloseRequest: (h) => {
        onClose = h;
        return () => undefined;
      },
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }));
    });
    let answered: boolean | FailedMeanwhile | null = null;
    await act(async () => {
      void onClose!().then((ok) => (answered = ok));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(answered).toBeNull();
    await act(async () => finish());
    await tick(60);
    expect(answered).toBe(true);
    expect(((saveProject.mock.calls.at(-1) as unknown as [string, ModProject])[1]).components[0]!.dbName).toBe('TIGER');
  });
});

describe('closing waits for a file still being added', () => {
  /** A write into the project folder that ends when told to. */
  function delayedSave() {
    let finish: (() => void) | null = null;
    const saveMedia = vi.fn((_dir: string, name: string, _bytes: Uint8Array, kind: string) =>
      new Promise<ArtAsset>((resolve) => { finish = () => resolve({ id: 'new', originalName: name, fileName: `new.${kind}`, width: 0, height: 0 }); }));
    return { saveMedia, finish: () => finish!() };
  }
  async function dropMap(c: HTMLElement) {
    await click(buttonByText(c.querySelector<HTMLElement>('.fc-side')!, /^Maps and media/)!);
    const bytes = new TextEncoder().encode('function GetMapScriptInfo() return { Name = "Banks" } end');
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [{ name: 'Banks.lua', size: bytes.length, arrayBuffer: async () => bytes.slice().buffer }] } });
    await act(async () => { c.querySelector('.fc-file-drop')!.dispatchEvent(event); });
    await tick();
  }
  const lastSaved = (saveProject: ReturnType<typeof vi.fn>) => (saveProject.mock.calls.at(-1) as unknown as [string, ModProject])[1];

  it('Close project: the file is in the project that is saved, then it closes', async () => {
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const closeProject = vi.fn(() => Promise.resolve());
    const { saveMedia, finish } = delayedSave();
    const c = await mountApp(newProject('Rivers', 'T'), { saveProject, closeProject, saveMedia });
    await dropMap(c);
    expect(saveMedia).toHaveBeenCalledTimes(1);
    await click(buttonByText(c, 'Close project')!);
    await tick();
    expect(closeProject).not.toHaveBeenCalled();
    await act(async () => finish());
    await tick(60);
    expect(closeProject).toHaveBeenCalled();
    expect(lastSaved(saveProject).pack?.files.map((f) => f.name)).toEqual(['Banks.lua']);
    expect(lastSaved(saveProject).assets.map((a) => a.id)).toEqual(['new']);
  });

  it('the window: it answers only once the file is saved, and says so when the file cannot be added', async () => {
    for (const works of [true, false]) {
      const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
      const slow = delayedSave();
      let fail: (() => void) | null = null;
      const saveMedia = works ? slow.saveMedia : vi.fn(() => new Promise<ArtAsset>((_, reject) => { fail = () => reject(new Error('There is no room.')); }));
      let onClose: (() => Promise<boolean | FailedMeanwhile>) | null = null;
      const c = await mountApp(newProject('Rivers', 'T'), { saveProject, saveMedia, onCloseRequest: (h) => { onClose = h; return () => undefined; } });
      await dropMap(c);
      let answered: boolean | FailedMeanwhile | null = null;
      await act(async () => { void onClose!().then((ok) => (answered = ok)); });
      await tick();
      expect(answered).toBeNull();
      await act(async () => (works ? slow.finish() : fail!()));
      await tick(60);
      if (works) expect(answered).toBe(true);
      else expect(answered).toEqual({ words: expect.stringMatching(/^Banks\.lua: .*There is no room\./) as string, exported: false });
      if (works) expect(lastSaved(saveProject).pack?.files).toHaveLength(1);
      await unmountAll();
    }
  });

  /** A new unit's icon, through the system's file picker (which answers when told to). */
  async function importIcon(over: Parameters<typeof mountApp>[1]) {
    let answer!: { pick: (a: ArtAsset) => void; fail: (e: Error) => void };
    const importAsset = vi.fn(() => new Promise<ArtAsset | null>((resolve, reject) => { answer = { pick: resolve, fail: reject }; }));
    const project = newProject('Rivers', 'T');
    project.components.push(newUnit('Tiger'));
    const c = await mountApp(project, { ...over, importAsset });
    await click(buttonByText(c.querySelector('.fc-side')!, /Tiger/)!);
    for (const t of c.querySelectorAll('.editor [role=tab]')) {
      await click(t);
      if (buttonByText(c, /^Import PNG/)) break;
    }
    await click(buttonByText(c, /^Import PNG/)!);
    expect(importAsset).toHaveBeenCalledTimes(1);
    return { c, answer: () => answer };
  }
  const PICTURE: ArtAsset = { id: 'pic', originalName: 'tiger.png', fileName: 'pic.png', width: 256, height: 256 };

  it('Import PNG: Close project waits for the picture, and saves it on the unit', async () => {
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const closeProject = vi.fn(() => Promise.resolve());
    const { c, answer } = await importIcon({ saveProject, closeProject });
    await click(buttonByText(c, 'Close project')!);
    await tick();
    expect(closeProject).not.toHaveBeenCalled();
    await act(async () => answer().pick(PICTURE));
    await tick(60);
    expect(closeProject).toHaveBeenCalled();
    expect(Object.values(lastSaved(saveProject).components[0]!.assets)).toEqual(['pic']);
  });

  it('Import PNG that fails while the project closes: said, and the project stays open until answered', async () => {
    for (const stay of [true, false]) {
      const closeProject = vi.fn(() => Promise.resolve());
      const { c, answer } = await importIcon({ closeProject });
      await click(buttonByText(c, 'Close project')!);
      await tick();
      await act(async () => answer().fail(new Error('That image file is damaged.')));
      await tick(60);
      expect(closeProject).not.toHaveBeenCalled();
      const dialog = document.querySelector('dialog')!;
      expect(dialog.textContent).toMatch(/Close the project without this file\?The image could not be imported\. That image file is damaged\. Everything else is saved/);
      await click(buttonByText(dialog, stay ? 'Keep the project open' : 'Close the project')!);
      await tick(60);
      expect(document.querySelector('dialog')).toBeNull();
      expect(closeProject).toHaveBeenCalledTimes(stay ? 0 : 1);
      // Kept open, the picker still says what happened.
      if (stay) expect(c.querySelector('.fc-icon-picker')!.textContent).toMatch(/That image file is damaged/);
      await unmountAll();
    }
  });

  it('a file that failed before the close was asked for does not hold it: it was said in its place', async () => {
    const closeProject = vi.fn(() => Promise.resolve());
    const { c, answer } = await importIcon({ closeProject });
    await act(async () => answer().fail(new Error('That image file is damaged.')));
    await tick();
    await click(buttonByText(c, 'Close project')!);
    await tick(60);
    expect(closeProject).toHaveBeenCalledTimes(1);
  });
});
