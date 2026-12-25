/**
 * Wiring: the preload bridge and the main process agree, channel for channel.
 *
 * Nothing here is retyped by hand. The real main process (src/main/index.ts,
 * which registers every service) and the real preload (src/preload/index.ts)
 * are imported against a stand-in for Electron that records what they
 * register; the FiveCamApi type, the test mocks and the web-preview stub are
 * read with the TypeScript parser.
 *
 *  - every channel the preload invokes has a main handler, and every main
 *    handler is invoked by the preload;
 *  - every main handler refuses a caller that is not the app's own page
 *    (the ipcGuard sender check runs before anything else);
 *  - every `ipcMain.handle`/`.on` written in src/main is registered by the
 *    app's single wiring point;
 *  - every event the main process sends to the window is listened to by the
 *    preload, and every preload listener has a sender;
 *  - FiveCamApi, the preload object, fakeFiveCam (tests/support/renderer.tsx)
 *    and the web-preview stub (tools/web-preview/preview.ts) have exactly the
 *    same methods, and no test installs a window.fiveCam of its own.
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { repoPath } from './support/repoPath';

const ROOT = join(__dirname, '..');

const fake = vi.hoisted(() => {
  type Fn = (...args: unknown[]) => unknown;
  return {
    /** ipcMain.handle / ipcMain.on registrations, by channel. */
    mainHandlers: new Map<string, Fn>(),
    mainOn: new Map<string, Fn>(),
    /** ipcRenderer.on listeners the preload registers, by channel. */
    rendererOn: new Map<string, Fn>(),
    /** Channels the preload invoked. */
    invoked: [] as string[],
    exposed: new Map<string, Record<string, unknown>>(),
    appEvents: new Map<string, Fn>(),
    windows: [] as unknown[],
  };
});

vi.mock('electron', () => {
  class BrowserWindow {
    static getAllWindows = () => fake.windows;
    static fromWebContents = () => null;
    webContents = {
      id: 1,
      on: () => undefined,
      send: () => undefined,
      setWindowOpenHandler: () => undefined,
      capturePage: async () => ({ toPNG: () => Buffer.alloc(0) }),
    };
    constructor() {
      fake.windows.push(this);
    }
    on() {}
    loadURL = async () => undefined;
    loadFile = async () => undefined;
  }
  return {
    app: {
      isPackaged: true,
      getPath: () => '/nonexistent-5cam-wiring',
      requestSingleInstanceLock: () => true,
      on: (name: string, fn: (...args: unknown[]) => unknown) => fake.appEvents.set(name, fn),
      whenReady: () => Promise.resolve(),
      quit: () => undefined,
      exit: () => undefined,
    },
    BrowserWindow,
    dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }), showMessageBox: async () => ({ response: 0 }) },
    ipcMain: {
      handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
        if (fake.mainHandlers.has(channel)) throw new Error(`two handlers for ${channel}`);
        fake.mainHandlers.set(channel, fn);
      },
      on: (channel: string, fn: (...args: unknown[]) => unknown) => fake.mainOn.set(channel, fn),
    },
    Menu: { setApplicationMenu: () => undefined, buildFromTemplate: () => ({}) },
    nativeTheme: { shouldUseDarkColors: false },
    shell: { showItemInFolder: () => undefined },
    contextBridge: { exposeInMainWorld: (key: string, api: Record<string, unknown>) => fake.exposed.set(key, api) },
    ipcRenderer: {
      invoke: (channel: string) => {
        fake.invoked.push(channel);
        return Promise.resolve(null);
      },
      on: (channel: string, fn: (...args: unknown[]) => unknown) => fake.rendererOn.set(channel, fn),
    },
  };
});

// ---------- source helpers ----------

function walkFiles(dir: string, keep: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walkFiles(p, keep));
    else if (keep(p)) out.push(p);
  }
  return out.sort();
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

function visit(node: ts.Node, fn: (n: ts.Node) => void): void {
  fn(node);
  node.forEachChild((c) => visit(c, fn));
}

function propName(name: ts.PropertyName): string {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  throw new Error(`unexpected property name kind ${ts.SyntaxKind[name.kind]}`);
}

/** The keys of an object literal (spreads are reported, so a caller can refuse them). */
function literalKeys(obj: ts.ObjectLiteralExpression): { keys: string[]; spreads: number } {
  const keys: string[] = [];
  let spreads = 0;
  for (const p of obj.properties) {
    if (ts.isSpreadAssignment(p)) spreads++;
    else if (p.name) keys.push(propName(p.name));
  }
  return { keys: keys.sort(), spreads };
}

/** Object literals initialising a variable annotated `FiveCamApi`, in `file`. */
function typedApiLiterals(file: string): ts.ObjectLiteralExpression[] {
  const found: ts.ObjectLiteralExpression[] = [];
  visit(parse(file), (n) => {
    if (
      ts.isVariableDeclaration(n) &&
      n.type &&
      ts.isTypeReferenceNode(n.type) &&
      n.type.typeName.getText() === 'FiveCamApi' &&
      n.initializer &&
      ts.isObjectLiteralExpression(n.initializer)
    ) {
      found.push(n.initializer);
    }
  });
  return found;
}

/** The members of `interface FiveCamApi` in src/preload/api.ts. */
function apiTypeMembers(): string[] {
  const names: string[] = [];
  visit(parse(join(ROOT, 'src/preload/api.ts')), (n) => {
    if (ts.isInterfaceDeclaration(n) && n.name.text === 'FiveCamApi') {
      for (const m of n.members) if (m.name) names.push(propName(m.name));
    }
  });
  return names.sort();
}

/** First string-literal argument of every call `<x>.<method>('channel', ...)` in the files. */
function channelsCalled(files: string[], method: string, receiver: RegExp): { channel: string; file: string }[] {
  const out: { channel: string; file: string }[] = [];
  for (const f of files) {
    visit(parse(f), (n) => {
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === method &&
        receiver.test(n.expression.expression.getText())
      ) {
        const arg = n.arguments[0];
        // The preload's `call(channel, ...args)` forwarder: its callers' channels are read separately.
        if (arg && ts.isIdentifier(arg) && arg.text === 'channel') return;
        if (!arg || !ts.isStringLiteralLike(arg)) throw new Error(`${repoPath(f)}: ${n.getText()} has a channel that is not a string literal`);
        out.push({ channel: arg.text, file: repoPath(f) });
      }
    });
  }
  return out;
}

const mainFiles = walkFiles(join(ROOT, 'src/main'), (f) => f.endsWith('.ts'));
const preloadFiles = walkFiles(join(ROOT, 'src/preload'), (f) => f.endsWith('.ts'));
const testFiles = walkFiles(join(ROOT, 'tests'), (f) => /\.tsx?$/.test(f));

// ---------- load the real main process and preload ----------

let preloadApi: Record<string, unknown>;

beforeAll(async () => {
  delete process.env.ELECTRON_RENDERER_URL;
  await import('../src/main/index');
  // app.whenReady().then(registerIpcHandlers; createWindow) runs on the next ticks.
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await import('../src/preload/index');
  preloadApi = fake.exposed.get('fiveCam')!;

  // Call every bridge method once, recording the channels it invokes.
  for (const [name, fn] of Object.entries(preloadApi)) {
    if (typeof fn !== 'function') continue;
    const arity = (fn as (...a: unknown[]) => unknown).length;
    const args = Array.from({ length: arity }, () => (name.startsWith('on') ? () => Promise.resolve(true) : 'x'));
    const result = (fn as (...a: unknown[]) => unknown)(...args);
    if (result instanceof Promise) await result.catch(() => undefined);
  }
  // Events: run each preload listener as if the main process had sent it.
  for (const fn of fake.rendererOn.values()) await fn({});
  for (let i = 0; i < 5; i++) await Promise.resolve();
});

describe('A: preload <-> main channels', () => {
  it('loaded the real wiring: a window was created and handlers registered', () => {
    expect(fake.windows.length).toBe(1);
    expect(fake.mainHandlers.size).toBeGreaterThan(10);
    expect([...fake.exposed.keys()]).toEqual(['fiveCam']);
  });

  it('every ipcMain.handle/on written in src/main is registered by the app', () => {
    const written = [
      ...channelsCalled(mainFiles, 'handle', /^ipcMain$/),
      ...channelsCalled(mainFiles, 'on', /^ipcMain$/),
    ].map((c) => c.channel);
    expect(new Set(written).size).toBe(written.length);
    expect(written.sort()).toEqual([...fake.mainHandlers.keys(), ...fake.mainOn.keys()].sort());
  });

  it('every channel the preload invokes has a main handler, and every handler is invoked', () => {
    const invoked = [...new Set(fake.invoked)].sort();
    const written = [...new Set(channelsCalled(preloadFiles, 'invoke', /^ipcRenderer$/).map((c) => c.channel))];
    // The `call` helper takes its channel as a parameter: list the string channels it is given.
    const viaCall: string[] = [];
    for (const f of preloadFiles) {
      visit(parse(f), (n) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'call' && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
          viaCall.push(n.arguments[0].text);
        }
      });
    }
    // Running every method reached every channel written in the source.
    expect(invoked).toEqual([...new Set([...written, ...viaCall])].sort());
    expect(invoked).toEqual([...fake.mainHandlers.keys()].sort());
    // The preload uses invoke only: nothing listens with ipcMain.on.
    expect([...fake.mainOn.keys()]).toEqual([]);
  });

  it('every main handler refuses a page that is not the app (sender guard runs first)', async () => {
    const stranger = { sender: { id: 99 }, senderFrame: { url: 'https://evil.example/index.html' } };
    for (const [channel, fn] of fake.mainHandlers) {
      await expect(Promise.resolve().then(() => fn(stranger, '/p', {}, 'x')), channel).rejects.toThrow(/Refused a request/);
    }
    for (const [channel, fn] of fake.mainOn) {
      expect(() => fn(stranger), channel).toThrow(/Refused a request/);
    }
  });

  it('every handler body calls trustedSender (read from the source)', () => {
    for (const f of mainFiles) {
      visit(parse(f), (n) => {
        if (
          ts.isCallExpression(n) &&
          ts.isPropertyAccessExpression(n.expression) &&
          n.expression.expression.getText() === 'ipcMain' &&
          ['handle', 'on'].includes(n.expression.name.text)
        ) {
          expect(n.arguments[1]?.getText(), `${repoPath(f)} ${n.arguments[0]?.getText()}`).toMatch(/trustedSender\(e\)/);
        }
      });
    }
  });

  it('every event the main process sends is listened to by the preload, and back', () => {
    const sent = channelsCalled(mainFiles, 'send', /webContents$/).map((c) => c.channel);
    expect(sent.length).toBeGreaterThan(0);
    const listened = [...fake.rendererOn.keys()].sort();
    expect(listened).toEqual(channelsCalled(preloadFiles, 'on', /^ipcRenderer$/).map((c) => c.channel).sort());
    expect([...new Set(sent)].sort()).toEqual(listened);
  });

  it('the close request is answered on a channel main handles', () => {
    expect(fake.invoked).toContain('app:flushed');
    expect(fake.mainHandlers.has('app:flushed')).toBe(true);
  });
});

describe('A: one method set for the API type, the preload, the mocks and the web preview', () => {
  const typeMembers = apiTypeMembers();

  it('FiveCamApi has members', () => {
    expect(typeMembers.length).toBeGreaterThan(15);
  });

  it('the preload object exposes exactly the FiveCamApi methods', () => {
    expect(Object.keys(preloadApi).sort()).toEqual(typeMembers);
    for (const [k, v] of Object.entries(preloadApi)) expect(typeof v, k).toBe('function');
  });

  const stubs = [
    ['src/preload/index.ts', 1],
    ['tests/support/renderer.tsx', 1],
    ['tools/web-preview/preview.ts', 1],
  ] as const;
  for (const [file, count] of stubs) {
    it(`${file}: the FiveCamApi object has exactly the type's methods`, () => {
      const literals = typedApiLiterals(join(ROOT, file));
      expect(literals.length).toBe(count);
      for (const lit of literals) {
        const { keys } = literalKeys(lit);
        // fakeFiveCam ends with `...overrides`; that adds nothing the type lacks.
        expect(keys).toEqual(typeMembers);
      }
    });
  }

  it('no test installs a window.fiveCam of its own (fakeFiveCam is the one mock)', () => {
    const own: string[] = [];
    for (const f of testFiles) {
      if (f.endsWith(join('support', 'renderer.tsx'))) continue;
      visit(parse(f), (n) => {
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && /\bfiveCam$/.test(n.left.getText())) {
          own.push(`${repoPath(f)}: ${n.left.getText()}`);
        }
      });
    }
    expect(own).toEqual([]);
  });

  it('every override object handed to the mock names only FiveCamApi methods', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const f of testFiles) {
      visit(parse(f), (n) => {
        // `const fiveCam = { ... }` objects (later passed to fakeFiveCam) and literal overrides.
        let lit: ts.ObjectLiteralExpression | undefined;
        if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'fiveCam' && n.initializer && ts.isObjectLiteralExpression(n.initializer)) lit = n.initializer;
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['fakeFiveCam', 'mountApp'].includes(n.expression.text)) {
          const a = n.arguments[1];
          if (a && ts.isObjectLiteralExpression(a)) lit = a;
        }
        if (!lit) return;
        seen++;
        for (const k of literalKeys(lit).keys) if (!typeMembers.includes(k)) bad.push(`${repoPath(f)}: ${k}`);
      });
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
});
