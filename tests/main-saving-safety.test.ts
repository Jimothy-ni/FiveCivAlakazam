/**
 * Main-process saving safety:
 *  - open falling back to `.bak` keeps the damaged main file and says why
 *  - the asset clean-up keeps images the `.bak` still uses
 *  - an import is protected from the clean-up before its file exists
 *  - a window close: slow save vs failed save, and quitting
 *  - offered (startup) projects are opened only when the renderer takes them
 *  - FIVECAM_OPEN_PROJECT is obeyed only in development
 *  - the MODS picker falls back to Documents
 */

import { describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  assertProjectPayload,
  BAK_SUFFIX,
  PROJECT_FILE,
  readProjectAt,
  removeUnreferencedAssets,
  writeImportedAsset,
  writeProjectFileAtomic,
} from '../src/main/projectFiles';
import { Session } from '../src/main/session';
import { closeQuestionText, createCloseGuard, type CloseAnswer, type CloseQuestion } from '../src/main/closeGuard';
import { startupProjectArg } from '../src/main/windowPolicy';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';

async function withDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), '5cam-s-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('opening the backup keeps the damaged file', () => {
  /** Save 1 (old), save 2 (latest work), then the main file gains a duplicate id: valid JSON the loader refuses. */
  async function damagedButLatest(dir: string) {
    const p = newProject('Old', 'me');
    await writeProjectFileAtomic(dir, p);
    const unit = { ...newUnit('Latest Work'), id: 'u1' };
    const p2: ModProject = { ...p, components: [unit] };
    await writeProjectFileAtomic(dir, p2);
    const bad = { ...p2, components: [unit, { ...unit, name: 'Latest Work copy' }] };
    await writeFile(join(dir, PROJECT_FILE), JSON.stringify(bad));
  }

  it('moves the damaged file aside, so the next save cannot overwrite the latest work', () =>
    withDir(async (dir) => {
      await damagedButLatest(dir);
      const opened = await readProjectAt(join(dir, PROJECT_FILE));
      expect(opened.recovered).toBe(true);
      expect(opened.project.components).toHaveLength(0); // the backup: save 1
      await writeProjectFileAtomic(dir, { ...opened.project, properties: { ...opened.project.properties, name: 'edited' } });

      const files = await readdir(dir);
      const kept = files.filter((f) => f.startsWith(PROJECT_FILE + '.damaged-'));
      expect(kept).toHaveLength(1);
      expect(await readFile(join(dir, kept[0]!), 'utf8')).toContain('Latest Work');
      // The backup is still the good save it was.
      expect(JSON.parse(await readFile(join(dir, PROJECT_FILE + BAK_SUFFIX), 'utf8')).properties.name).toBe('Old');
    }));

  it('gives the reason in plain words, the loader error as details, and where the file went', () =>
    withDir(async (dir) => {
      await damagedButLatest(dir);
      const { recovery } = await readProjectAt(join(dir, PROJECT_FILE));
      expect(recovery?.reason).toMatch(/could not be loaded/);
      expect(recovery?.details).toBeTruthy();
      expect(recovery?.damagedCopy).toMatch(/project\.5cam\.json\.damaged-\d{4}-\d\d-\d\dT[\d-]+Z$/);
    }));

  it('a missing file opens the backup and says it was missing', () =>
    withDir(async (dir) => {
      await writeProjectFileAtomic(dir, newProject('A', 'me'));
      await writeProjectFileAtomic(dir, newProject('B', 'me'));
      await rm(join(dir, PROJECT_FILE));
      const { recovered, recovery } = await readProjectAt(join(dir, PROJECT_FILE));
      expect(recovered).toBe(true);
      expect(recovery?.reason).toMatch(/missing/);
      expect(recovery?.damagedCopy).toBeUndefined();
    }));
});

describe('the asset clean-up keeps what the backup uses', () => {
  it('does not delete an image the .bak still references', () =>
    withDir(async (dir) => {
      await mkdir(join(dir, 'assets'));
      await writeFile(join(dir, 'assets', 'x1.png'), 'png');
      const unit = { ...newUnit('Pic'), id: 'u2', assets: { ...newUnit('Pic').assets, icon: 'x1' } };
      const q1: ModProject = {
        ...newProject('Art', 'me'),
        components: [unit],
        assets: [{ id: 'x1', fileName: 'x1.png', originalName: 'x.png', width: 256, height: 256 }],
      };
      await writeProjectFileAtomic(dir, q1);
      const q2: ModProject = { ...q1, components: [{ ...unit, assets: {} }] };
      await writeProjectFileAtomic(dir, q2); // .bak is now q1, which uses x1
      expect(await removeUnreferencedAssets(dir, q2)).toEqual([]);
      expect(await readdir(join(dir, 'assets'))).toEqual(['x1.png']);

      // Once the backup no longer uses it either, it goes.
      await writeProjectFileAtomic(dir, q2);
      expect(await removeUnreferencedAssets(dir, q2)).toEqual(['x1.png']);
    }));

  it("never deletes a PNG no asset record names: it is the user's, whatever its name", () =>
    withDir(async (dir) => {
      await mkdir(join(dir, 'assets'));
      // Plain names, as a user would give them, and one shaped exactly like a 5CAM id.
      for (const n of ['logo.png', 'my_icon-2.png', 'k3j9x0ab.png']) await writeFile(join(dir, 'assets', n), 'user');
      await writeFile(join(dir, 'assets', 'x1.png'), 'png');
      const q: ModProject = {
        ...newProject('Art', 'me'),
        components: [{ ...newUnit('Pic'), id: 'u3' }],
        // x1 is 5CAM's own record, no longer used: only its file may go.
        assets: [{ id: 'x1', fileName: 'x1.png', originalName: 'x.png', width: 256, height: 256 }],
      };
      await writeProjectFileAtomic(dir, q);
      await writeProjectFileAtomic(dir, q); // the .bak no longer uses x1 either
      expect(await removeUnreferencedAssets(dir, q)).toEqual(['x1.png']);
      expect((await readdir(join(dir, 'assets'))).sort()).toEqual(['k3j9x0ab.png', 'logo.png', 'my_icon-2.png']);
    }));
});

describe('the asset clean-up keeps what a .formatN copy uses', () => {
  it('does not delete an image a project.5cam.json.format9 copy still names by its old field', () =>
    withDir(async (dir) => {
      await mkdir(join(dir, 'assets'));
      await writeFile(join(dir, 'assets', 'old.png'), 'png');
      const asset = { id: 'old', fileName: 'old.png', originalName: 'old.png', width: 256, height: 256 };
      // The one-time copy of the file as format 9 saved it: its unit's icon is an `iconAssetId`.
      await writeFile(
        join(dir, 'project.5cam.json.format9'),
        JSON.stringify({ formatVersion: 9, properties: newProject('Art', 'me').properties, components: [{ id: 'u', kind: 'unit', name: 'Pic', iconAssetId: 'old' }], assets: [asset] })
      );
      const now: ModProject = { ...newProject('Art', 'me'), components: [{ ...newUnit('Pic'), id: 'u' }], assets: [asset] };
      await writeProjectFileAtomic(dir, now);
      await writeProjectFileAtomic(dir, now);
      expect(await removeUnreferencedAssets(dir, now)).toEqual([]);
      expect(await readdir(join(dir, 'assets'))).toEqual(['old.png']);
    }));
});

describe('an imported image is protected before it is written', () => {
  it('adds the name to the pending set before the write, and removes it if the write fails', () =>
    withDir(async (dir) => {
      const pending = new Set<string>();
      let protectedDuringWrite = false;
      await writeImportedAsset(dir, 'a1.png', new Uint8Array([1]), pending, async () => {
        protectedDuringWrite = pending.has('a1.png');
      });
      expect(protectedDuringWrite).toBe(true);
      expect(pending.has('a1.png')).toBe(true);

      await expect(
        writeImportedAsset(dir, 'a2.png', new Uint8Array([1]), pending, async () => {
          throw new Error('disk full');
        })
      ).rejects.toThrow('disk full');
      expect(pending.has('a2.png')).toBe(false);
    }));
});

describe('closing a window waits for the save, and quitting quits', () => {
  function harness(answers: CloseAnswer[], quitting = false) {
    const asked: CloseQuestion[] = [];
    const log: string[] = [];
    let quit = quitting;
    const guard = createCloseGuard({
      timeoutMs: 10_000,
      requestFlush: () => log.push('flush'),
      askFailed: () => log.push('askFailed'),
      ask: async (q) => {
        asked.push(q);
        return answers.shift() ?? 'stay';
      },
      close: () => log.push('close'),
      quitting: () => quit,
      quit: () => log.push('quit'),
      cancelQuit: () => {
        quit = false;
        log.push('cancelQuit');
      },
    });
    return { guard, asked, log };
  }

  it('closes once the renderer saved, and quits when the close was part of quitting', () => {
    const { guard, log } = harness([], true);
    expect(guard.onClose()).toBe(false);
    guard.flushed(true, 1);
    expect(log).toEqual(['flush', 'close', 'quit']);
    expect(guard.onClose()).toBe(true);
  });

  it('a slow save is not called a failure, and Wait keeps waiting for it', async () => {
    vi.useFakeTimers();
    const { guard, asked, log } = harness(['wait']);
    guard.onClose();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked).toEqual(['slow']);
    expect(closeQuestionText('slow').message).toMatch(/taking longer/);
    expect(closeQuestionText('slow').detail).not.toMatch(/could not be written/);
    expect(closeQuestionText('slow').buttons).toContain('Wait');
    guard.flushed(true, 1);
    expect(log).toEqual(['flush', 'close']);
  });

  it('a failed save asks, and keeping the window open calls the quit off', async () => {
    const { guard, asked, log } = harness(['stay'], true);
    guard.onClose();
    guard.flushed(false, 1);
    await Promise.resolve();
    expect(asked).toEqual(['failed']);
    expect(log).toEqual(['flush', 'cancelQuit']);
    // A later close asks the renderer again.
    expect(guard.onClose()).toBe(false);
    expect(log.at(-1)).toBe('flush');
  });

  it('a file that could not be added is told in its own words, not called an unsaved project', async () => {
    const { guard, asked, log } = harness(['close']);
    guard.onClose();
    guard.flushed({ words: 'tiger.png: That image file is damaged.', exported: false }, 1);
    await Promise.resolve();
    await Promise.resolve();
    expect(asked).toEqual(['file']);
    expect(log).toEqual(['flush', 'close']);
    const text = closeQuestionText('file', false, { words: 'tiger.png: That image file is damaged.', exported: false });
    expect(text.detail).toBe('tiger.png: That image file is damaged. Everything else is saved. Keep the window open to add the file again.');
    expect(text.message + text.detail).not.toMatch(/not saved|lose/);
    expect(closeQuestionText('file', false, { words: 'x'.repeat(5000), exported: false }).detail.length).toBeLessThan(800);
  });

  it('a question that cannot be shown keeps the window open, and the next close saves and asks again', async () => {
    const log: string[] = [];
    let broken = true;
    const guard = createCloseGuard({
      timeoutMs: 10_000,
      requestFlush: (n) => log.push(`flush ${n}`),
      // Both ways it can fail: before it is shown, and after.
      ask: (q) => {
        log.push(q);
        if (log.length === 2) throw new Error('no words');
        return broken ? Promise.reject(new Error('no dialog')) : Promise.resolve('close');
      },
      askFailed: (err) => log.push((err as Error).message),
      close: () => log.push('close'),
      quitting: () => false,
      quit: () => undefined,
      cancelQuit: () => log.push('stay'),
    });
    for (const n of [1, 2, 3]) {
      broken = n < 3;
      expect(guard.onClose()).toBe(false);
      guard.flushed(false, n);
      await new Promise((r) => setTimeout(r));
    }
    expect(log).toEqual(['flush 1', 'failed', 'no words', 'stay', 'flush 2', 'failed', 'no dialog', 'stay', 'flush 3', 'failed', 'close']);
  });

  describe('a save that ends while the user is asked whether to wait for it', () => {
    /** A box that stands until it is answered, or taken off the screen: it then answers as Electron's does, with the first button. */
    function waiting() {
      vi.useFakeTimers();
      const boxes: { question: CloseQuestion; words?: string; gone: boolean; answer: (a: CloseAnswer) => void }[] = [];
      /** How long a withdrawn box takes to go. */
      const slowly = { ms: 0 };
      const log: string[] = [];
      const guard = createCloseGuard({
        timeoutMs: 10_000,
        requestFlush: () => undefined,
        ask: (question, failed, withdrawn) =>
          new Promise((answer) => {
            const box = { question, ...(failed ? { words: failed.words } : {}), gone: false, answer };
            boxes.push(box);
            withdrawn.addEventListener('abort', () => {
              box.gone = true;
              setTimeout(() => answer(question === 'slow' ? 'wait' : 'stay'), slowly.ms);
            });
          }),
        askFailed: () => log.push('askFailed'),
        close: () => log.push('close'),
        quitting: () => false,
        quit: () => undefined,
        cancelQuit: () => log.push('stay'),
      });
      return { guard, boxes, log, slowly };
    }
    const slow = async () => {
      const w = waiting();
      w.guard.onClose();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(w.boxes.map((b) => b.question)).toEqual(['slow']);
      return w;
    };

    it('all saved: the question goes and the window closes', async () => {
      const { guard, boxes, log } = await slow();
      guard.flushed(true, 1);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(boxes).toMatchObject([{ gone: true }]);
      expect(log).toEqual(['close']);
    });

    it.each([
      ['failed', false],
      ['file', { words: 'x.png could not be added.', exported: false }],
    ] as const)('it %s: that is asked in its place, also when “Close without waiting” was pressed in the same moment', async (question, came) => {
      for (const pressed of [false, true]) {
        const { guard, boxes, log } = await slow();
        if (pressed) boxes[0]!.answer('close');
        guard.flushed(came, 1);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(boxes.map((b) => [b.question, b.gone])).toEqual([['slow', true], [question, false]]);
        if (typeof came === 'object') expect(boxes[1]!.words).toBe(came.words);
        expect(log).toEqual([]);
        boxes[1]!.answer('stay');
        await vi.advanceTimersByTimeAsync(0);
        expect(log).toEqual(['stay']);
      }
    });

    it('the next question waits until the one before is off the screen, but not for ever', async () => {
      const { guard, boxes, slowly } = await slow();
      slowly.ms = 300;
      guard.flushed(false, 1);
      await vi.advanceTimersByTimeAsync(299);
      expect(boxes.map((b) => b.question)).toEqual(['slow']);
      await vi.advanceTimersByTimeAsync(1);
      expect(boxes.map((b) => b.question)).toEqual(['slow', 'failed']);

      const stuck = await slow();
      stuck.slowly.ms = 1e9;
      stuck.guard.flushed(false, 1);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(stuck.boxes.map((b) => b.question)).toEqual(['slow', 'failed']);
      // Kept open: a later close asks afresh.
      stuck.boxes[1]!.answer('stay');
      await vi.advanceTimersByTimeAsync(0);
      expect(stuck.log).toEqual(['stay']);
    });

    it('the page stops while the next question waits: that one is never asked, and the way is clear once the first is gone', async () => {
      const { guard, boxes, log, slowly } = await slow();
      slowly.ms = 300;
      guard.flushed(false, 1);
      const clear = vi.fn();
      void guard.forget().then(clear);
      await vi.advanceTimersByTimeAsync(299);
      expect(clear).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(clear).toHaveBeenCalled();
      expect(boxes).toHaveLength(1);
      expect(log).toEqual(['stay']);
      // Nothing on the screen: clear at once.
      await guard.forget();
    });

    it('the page stopped: the question goes, and the window waits for no answer', async () => {
      const { guard, boxes, log } = await slow();
      void guard.forget();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(boxes).toMatchObject([{ gone: true }]);
      expect(log).toEqual(['stay']);
    });
  });

  // A reply belongs to the close request it answers.
  it('a late reply to an earlier close does not satisfy a later one, in either order', async () => {
    vi.useFakeTimers();
    try {
      // Slow save: the user chooses to stay (no Wait), edits again and closes again before the old reply arrives.
      const { guard, log } = harness(['stay']);
      guard.onClose();
      await vi.advanceTimersByTimeAsync(10_000);
      await Promise.resolve();
      expect(guard.onClose()).toBe(false); // request 2
      guard.flushed(true, 1); // the old answer arrives late
      expect(log).not.toContain('close');
      guard.flushed(false, 2); // the new save failed: asked, not closed
      await Promise.resolve();
      expect(log).not.toContain('close');

      // The other order: the new answer first closes; the old one after it changes nothing.
      const second = harness(['stay']);
      second.guard.onClose();
      await vi.advanceTimersByTimeAsync(10_000);
      await Promise.resolve();
      second.guard.onClose();
      second.guard.flushed(true, 2);
      expect(second.log.filter((l) => l === 'close')).toHaveLength(1);
      second.guard.flushed(true, 1);
      expect(second.log.filter((l) => l === 'close')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('an offered project is opened only when the renderer takes it', () => {
  it('offer leaves the open project alone; takeOffer opens exactly the offered folder', () => {
    const s = new Session();
    s.open(1, '/projects/mine');
    s.offer(1, '/projects/startup', 'Startup');
    // The renderer ignored the startup project: saves of the one it has still work.
    expect(s.requireProject(1, '/projects/mine')).toBeTruthy();
    expect(s.takeOffer(1, '/projects/other')).toBeNull();
    expect(s.takeOffer(1, '/projects/startup')?.name).toBe('Startup');
    expect(() => s.requireProject(1, '/projects/mine')).toThrow();
    expect(s.takeOffer(1, '/projects/startup')).toBeNull(); // served once
  });
});

describe('FIVECAM_OPEN_PROJECT only in development', () => {
  it('a packaged app opens only a project named on its command line', () => {
    const env = { FIVECAM_OPEN_PROJECT: '/elsewhere' };
    expect(startupProjectArg(false, env, [])).toBe('/elsewhere');
    expect(startupProjectArg(true, env, [])).toBeUndefined();
    expect(startupProjectArg(true, env, ['--x', '/p/project.5cam.json'])).toBe(resolve('/p/project.5cam.json'));
  });

  it('an export payload is checked like a save', () => {
    expect(() => assertProjectPayload({ hello: 1 }, 'exported')).toThrow(/not exported/);
    expect(() => assertProjectPayload(newProject('M', 'me'), 'exported')).not.toThrow();
  });
});
