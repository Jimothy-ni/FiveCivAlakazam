/** What the main process does when nobody reads what it prints any more, and the picture a check takes of the window. */

import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { outliveClosedOutput } from '../src/main/closedOutput';
import { drawnScript, takeSmokeShot, type SmokeShotDeps } from '../src/main/smokeShot';

describe('an output that is closed', () => {
  it('ends nothing, while any other failure of it is still one', () => {
    const [out, err] = [new EventEmitter(), new EventEmitter()];
    outliveClosedOutput([out, err]);
    const fails = (code: string) => Object.assign(new Error(code), { code });
    for (const output of [out, err]) {
      for (const code of ['EPIPE', 'EIO', 'EPIPE']) expect(() => output.emit('error', fails(code))).not.toThrow();
      expect(() => output.emit('error', fails('ENOSPC'))).toThrow('ENOSPC');
    }
  });
});

describe('the picture a check takes of the window', () => {
  function shot(over: Partial<SmokeShotDeps> = {}) {
    const said: string[] = [];
    const saved: Uint8Array[] = [];
    const deps: SmokeShotDeps = {
      loaded: Promise.resolve(),
      drawn: async () => true,
      picture: async () => ({ png: new Uint8Array([1]), pixels: new Uint8Array([9, 9, 9, 255, 9, 9, 8, 255]) }),
      save: async (p) => void saved.push(p),
      say: (line) => said.push(line),
      ...over,
    };
    return { deps, said, saved };
  }

  it('is taken once the page has drawn, however long that takes', async () => {
    let looks = 0;
    const { deps, saved, said } = shot({ drawn: async () => ++looks === 3 });
    expect(await takeSmokeShot(deps)).toBe(0);
    expect(looks).toBe(3);
    expect(saved).toEqual([new Uint8Array([1])]);
    expect(said).toEqual([]);
  });

  it.each([
    ['a page that never draws', () => ({ drawn: async () => false }), /had not drawn after 0\.05 seconds/],
    ['a page that never answers', () => ({ drawn: () => new Promise<boolean>(() => undefined) }), /had not drawn/],
    ['a page that cannot be loaded', () => ({ loaded: Promise.reject(new Error('no page')) }), /no page/],
    ['a window that stays empty', () => ({ picture: async () => ({ png: new Uint8Array([1]), pixels: new Uint8Array([9, 8, 7, 255, 9, 8, 7, 255]) }) }), /had not drawn/],
    ['a window without a picture', () => ({ picture: async () => ({ png: new Uint8Array(), pixels: new Uint8Array() }) }), /had not drawn/],
    ['a folder that is not there', () => ({ save: async () => Promise.reject(new Error('ENOENT')) }), /ENOENT/],
  ] as [string, () => Partial<SmokeShotDeps>, RegExp][])('%s ends the run with 1, and says so', async (_, over, words) => {
    const { deps, said, saved } = shot(over());
    expect(await takeSmokeShot(deps, 50)).toBe(1);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(words);
    expect(saved).toEqual([]);
  });

  it('waits for the project the run was given, not for the start page before it', async () => {
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => f());
    try {
      const ask = (project: boolean, shown: string, complete = true) => new Function('document', `return ${drawnScript(project)}`)({ getElementById: (id: string) => (id === shown ? {} : null), fonts: { ready: Promise.resolve() }, images: [{ complete }] }) as unknown;
      expect(ask(true, 'welcome-title')).toBe(false);
      // Awaited here: what they wait for is gone after the test.
      for (const drawn of [ask(true, 'editor-heading'), ask(false, 'welcome-title')]) {
        expect(drawn).toBeInstanceOf(Promise);
        await drawn;
      }
      expect(ask(false, 'welcome-title', false)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
