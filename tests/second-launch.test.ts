/**
 * A second launch hands its project to the first window (src/main/index.ts and projectStore.ts), run against a stand-in
 * for Electron: a relative path is meant from the folder the second launch was started in, and a project that arrives
 * while another is being opened is opened or refused in words, never dropped in silence. With the same stand-in: what
 * index.ts itself does when the window closes, when its page stops, and for a check's picture.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';

const fake = vi.hoisted(() => {
  const state = {
    ipc: new Map<string, (e: unknown, ...args: unknown[]) => Promise<unknown>>(),
    app: new Map<string, (...args: unknown[]) => void>(),
    userData: '',
    messages: [] as { message: string; detail: string }[],
    sent: [] as string[],
    /** What the window's page is asked to do and what it tells, and the window's own. */
    page: new Map<string, (...args: unknown[]) => void>(),
    window: new Map<string, (...args: unknown[]) => void>(),
    reloads: 0,
    closes: 0,
    answers: [] as number[],
    /** Set: the next boxes stand until they are taken off the screen, and answer once this is done with. */
    hold: undefined as Promise<void> | undefined,
    exits: [] as number[],
    /** What the window answers a page that wants to open another. */
    opens: undefined as ((details: { url: string }) => { action: string }) | undefined,
    windows: [] as unknown[],
  };
  const webContents = { id: 1, on: (name: string, fn: (...args: unknown[]) => void) => void state.page.set(name, fn), reload: () => void state.reloads++, setWindowOpenHandler: (answer: (details: { url: string }) => { action: string }) => void (state.opens = answer), send: (channel: string) => void state.sent.push(channel), executeJavaScript: async () => true, capturePage: async () => ({ toPNG: () => Buffer.from('png'), toBitmap: () => Buffer.from([1, 1, 1, 1, 2, 1, 1, 1]) }) };
  class BrowserWindow {
    static getAllWindows = () => state.windows;
    static fromWebContents = () => state.windows[0] ?? null;
    webContents = webContents;
    constructor() {
      state.windows.push(this);
    }
    on(name: string, fn: (...args: unknown[]) => void) {
      state.window.set(name, fn);
    }
    isDestroyed() {
      return false;
    }
    close() {
      state.closes++;
    }
    isMinimized() {
      return false;
    }
    focus() {}
    loadFile() {
      return Promise.resolve();
    }
  }
  return { state, webContents, BrowserWindow };
});

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: () => fake.state.userData,
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    quit: () => undefined,
    exit: (code: number) => void fake.state.exits.push(code),
    on: (name: string, fn: (...args: unknown[]) => void) => void fake.state.app.set(name, fn),
  },
  ipcMain: { handle: (channel: string, fn: (e: unknown, ...args: unknown[]) => Promise<unknown>) => void fake.state.ipc.set(channel, fn) },
  dialog: {
    showMessageBox: (...args: unknown[]) => {
      const box = args.at(-1) as { message: string; detail: string; signal?: AbortSignal };
      fake.state.messages.push(box);
      const { hold } = fake.state;
      if (hold && box.signal) return new Promise((answer) => box.signal!.addEventListener('abort', () => void hold.then(() => answer({ response: 0 }))));
      return Promise.resolve({ response: fake.state.answers.shift() ?? 0 });
    },
  },
  Menu: { setApplicationMenu: () => undefined, buildFromTemplate: () => null },
  nativeTheme: { shouldUseDarkColors: false },
  shell: {},
  BrowserWindow: fake.BrowserWindow,
}));

import { setAppUrl } from '../src/main/ipcGuard';
import { createProjectFiles, PROJECT_FILE } from '../src/main/projectFiles';
import { registerProjectHandlers } from '../src/main/projectStore';
import { startupProjectArg } from '../src/main/windowPolicy';
import { Session } from '../src/main/session';
import { newProject } from '../src/core/factory';

const APP = 'file:///app/index.html';
const event = { sender: fake.webContents, senderFrame: { url: APP } };
const call = (channel: string, ...args: unknown[]) => fake.state.ipc.get(channel)!(event, ...args) as Promise<{ projectDir: string } | null>;
const launch = (file: string, cwd: string) => fake.state.app.get('second-instance')!({}, ['/app/5cam', file], cwd);

let root: string;
/** How many listen for a failure of what the app prints, before and after it has started. */
const listening = () => [process.stdout, process.stderr].map((s) => s.listenerCount('error'));
let before: number[];
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), '5cam-launch-'));
  fake.state.userData = join(root, 'userData');
  for (const name of ['One', 'Two', 'Three']) {
    await createProjectFiles(join(root, name), newProject(name, 'T'));
    await writeFile(join(root, name, '.keep'), '');
  }
  await mkdir(join(root, 'Broken'));
  await writeFile(join(root, 'Broken', PROJECT_FILE), '{ broken');
  before = listening();
  await import('../src/main/index');
  await vi.waitFor(() => expect(fake.state.windows).toHaveLength(1));
});
beforeEach(() => {
  delete process.env.FIVECAM_OPEN_PROJECT;
  fake.state.messages.length = 0;
  fake.state.sent.length = 0;
  setAppUrl(APP);
});
afterAll(() => {
  delete process.env.FIVECAM_OPEN_PROJECT;
  rmSync(root, { recursive: true, force: true });
});

const twoFile = () => join(root, 'Two', PROJECT_FILE);

describe('a second launch, through the app itself', () => {
  it('opens a relative path from the folder it was started in, and says when a project is open already', async () => {
    expect(await call('project:initial')).toBeNull();
    launch(PROJECT_FILE, join(root, 'Two'));
    expect(fake.state.sent).toEqual(['project:offered']);
    expect((await call('project:initial'))?.projectDir).toBe(join(root, 'Two'));
    await call('project:confirmOpen', join(root, 'Two'));
    launch(join('..', 'One', PROJECT_FILE), join(root, 'Three'));
    expect(fake.state.messages.map((m) => m.message)).toEqual(['A project is already open.']);
    expect(fake.state.messages[0]!.detail).toContain(join(root, 'One', PROJECT_FILE));
    await call('project:close');
  });

  it('opens a project’s folder as it opens its file, and passes over anything else', async () => {
    for (const other of [root, 'nothing-here', '--a-switch', '', join(root, 'One', '.keep')]) launch(other, root);
    expect(fake.state.sent).toEqual([]);
    expect(fake.state.messages).toEqual([]);
    launch('Two', root);
    expect(fake.state.sent).toEqual(['project:offered']);
    expect((await call('project:initial'))?.projectDir).toBe(join(root, 'Two'));
    await call('project:close');
  });
});

describe('the main process itself', () => {
  it('outlives an output nobody reads any more', () => expect(listening()).toEqual(before.map((n) => n + 1)));

  it('takes its question at closing off the screen when the page stops, and tells of that once it is gone', async () => {
    let gone = () => {};
    fake.state.hold = new Promise<void>((r) => { gone = r; });
    try {
      fake.state.window.get('close')!({ preventDefault: () => undefined });
      // Whichever request it is: only the latest is listened to.
      for (let request = 1; request < 20 && !fake.state.messages.length; request++) await call('app:flushed', false, request);
      expect(fake.state.messages.map((m) => m.message)).toEqual(['Your latest changes are not saved.']);
      fake.state.page.get('render-process-gone')!({}, { reason: 'oom' });
      await new Promise((r) => setTimeout(r, 20));
      expect(fake.state.messages).toHaveLength(1);
      gone();
      await vi.waitFor(() => expect(fake.state.messages.map((m) => m.message).at(1)).toBe('5CAM’s window stopped working.'));
    } finally {
      fake.state.hold = undefined;
    }
  });

  it('ends a check with 0 once its picture is there, and with 1 when it cannot be', async () => {
    const windows = fake.state.windows.splice(0);
    try {
      for (const [file, code] of [[join(root, 'shot.png'), 0], [join(root, 'none', 'shot.png'), 1]] as const) {
        process.env.FIVECAM_SMOKE_SHOT = file;
        const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        fake.state.windows.length = 0;
        fake.state.app.get('activate')!();
        await vi.waitFor(() => expect(fake.state.exits.splice(0)).toEqual([code]));
        expect(said.mock.calls.length).toBe(code);
        said.mockRestore();
      }
      expect(await readFile(join(root, 'shot.png'), 'utf8')).toBe('png');
    } finally {
      delete process.env.FIVECAM_SMOKE_SHOT;
      fake.state.windows.splice(0, Infinity, ...windows);
    }
  });
});

describe('a page that stops (out of memory)', () => {
  const stop = (reason = 'oom') => fake.state.page.get('render-process-gone')!({}, { reason });
  /** Whether the window's close is let through at once. */
  const closes = () => { let held = false; fake.state.window.get('close')!({ preventDefault: () => { held = true; } }); return !held; };
  beforeEach(() => { fake.state.reloads = 0; fake.state.closes = 0; });

  it('is told, and the project is opened again as it was saved', async () => {
    launch('One', root);
    await call('project:initial');
    await call('project:confirmOpen', join(root, 'One'));
    stop();
    // Nothing can be asked to save: the window closes when told to.
    expect(closes()).toBe(true);
    await vi.waitFor(() => expect(fake.state.reloads).toBe(1));
    expect(fake.state.messages).toMatchObject([{ message: '5CAM’s window stopped working.', buttons: ['Open the project again', 'Go to the start page', 'Close 5CAM'] }]);
    expect(fake.state.messages[0]!.detail).toMatch(/^It ran out of memory\..* Your project is on your disk as it was last saved/);
    expect((await call('project:initial'))?.projectDir).toBe(join(root, 'One'));
    await call('project:confirmOpen', join(root, 'One'));
    expect(closes()).toBe(false);
    // It stops while that close waits for it: the next close asks the new page.
    fake.state.answers.push(1);
    stop('crashed');
    await vi.waitFor(() => expect(fake.state.reloads).toBe(2));
    expect(await call('project:initial')).toBeNull();
    fake.state.sent.length = 0;
    expect(closes()).toBe(false);
    expect(fake.state.sent).toEqual(['app:flushBeforeClose']);
  });

  it('with no project open it starts again or closes; one closed on purpose says nothing', async () => {
    stop('clean-exit');
    expect(fake.state.messages).toEqual([]);
    fake.state.answers.push(1);
    stop('crashed');
    await vi.waitFor(() => expect(fake.state.closes).toBe(1));
    expect(fake.state.messages).toMatchObject([{ buttons: ['Start again', 'Close 5CAM'] }]);
    expect([fake.state.reloads, closes()]).toEqual([0, true]);
  });
});

describe('the project named on the command line at the start', () => {
  it('is its file or its folder, whole or relative; anything else is no project', async () => {
    const one = join(root, 'One', PROJECT_FILE);
    for (const arg of [one, join(root, 'One'), join(root, 'One') + sep, 'One', join('One', PROJECT_FILE)]) {
      expect(startupProjectArg(true, {}, ['--no-sandbox', 'nothing-here', arg], root), arg).toBe(one);
    }
    // A folder can be named as a project's file is.
    await createProjectFiles(join(root, PROJECT_FILE), newProject('Odd', 'T'));
    expect(startupProjectArg(true, {}, [PROJECT_FILE], root)).toBe(join(root, PROJECT_FILE, PROJECT_FILE));
    await rm(join(root, PROJECT_FILE), { recursive: true });
    // Only the backup is left of it: the folder still opens it.
    await mkdir(join(root, 'Cut'));
    await writeFile(join(root, 'Cut', `${PROJECT_FILE}.bak`), '{}');
    expect(startupProjectArg(true, {}, ['Cut'], root)).toBe(join(root, 'Cut', PROJECT_FILE));
    expect(startupProjectArg(true, {}, [root, 'nothing-here', '-x', '', join(root, 'One', '.keep')], root)).toBeUndefined();
  });
});

describe('a second launch while the startup project is being opened', () => {
  const start = (dir: string) => {
    process.env.FIVECAM_OPEN_PROJECT = join(root, dir);
    return registerProjectHandlers(new Session());
  };
  const win = () => fake.state.windows[0] as never;

  it('is refused in words once the startup project is served', async () => {
    const handlers = start('One');
    handlers.offerOpen(win(), twoFile());
    expect((await call('project:initial'))?.projectDir).toBe(join(root, 'One'));
    expect(fake.state.messages.map((m) => m.detail)).toEqual([expect.stringContaining(twoFile())]);
    // Said once, and not opened later over what the user has open by then.
    expect(await call('project:initial')).toBeNull();
    expect(fake.state.messages).toHaveLength(1);
  });

  it('is refused in words when the window asks for it before the startup project is read', async () => {
    const handlers = start('One');
    const first = call('project:initial');
    handlers.offerOpen(win(), twoFile());
    const second = call('project:initial');
    expect((await first)?.projectDir).toBe(join(root, 'One'));
    expect(await second).toBeNull();
    expect(fake.state.messages.map((m) => m.detail)).toEqual([expect.stringContaining(twoFile())]);
  });

  it('is opened when the startup project cannot be read', async () => {
    const handlers = start('Broken');
    handlers.offerOpen(win(), twoFile());
    await expect(call('project:initial')).rejects.toThrow();
    // Told once when it was offered, and again now that it can be opened.
    expect(fake.state.sent).toEqual(['project:offered', 'project:offered']);
    expect((await call('project:initial'))?.projectDir).toBe(join(root, 'Two'));
    expect(fake.state.messages).toEqual([]);
  });

  it('is refused while the project served waits for the window to take it, and when another launch waits already', async () => {
    let handlers = start('One');
    await call('project:initial');
    handlers.offerOpen(win(), twoFile());
    expect(fake.state.messages).toHaveLength(1);
    delete process.env.FIVECAM_OPEN_PROJECT;
    handlers = registerProjectHandlers(new Session());
    handlers.offerOpen(win(), twoFile());
    handlers.offerOpen(win(), join(root, 'Three', PROJECT_FILE));
    expect(fake.state.messages.map((m) => m.detail)[1]).toContain('Three');
    expect((await call('project:initial'))?.projectDir).toBe(join(root, 'Two'));
  });
});

describe('the window shows the app and nothing else', () => {
  /** Whether the window stops what `name` tells of. */
  const stopped = (name: string, ...args: unknown[]) => {
    const preventDefault = vi.fn();
    fake.state.page.get(name)!({ preventDefault }, ...args);
    return preventDefault.mock.calls.length > 0;
  };
  it('stops a way to any other page, a page within a page, and new windows', () => {
    expect(stopped('will-navigate', 'https://example.org/')).toBe(true);
    expect(stopped('will-navigate', 'file:///etc/passwd')).toBe(true);
    expect(stopped('will-attach-webview')).toBe(true);
    expect(fake.state.opens!({ url: 'https://example.org/' })).toEqual({ action: 'deny' });
  });
});
