/**
 * The read of the game leaders' words runs in a worker thread with a memory cap and a time limit that terminates it
 * (src/main/civ5Game.ts `runLeaderLinesWorker`, src/main/leaderLinesWorker.ts): no crafted file
 * can freeze the main process, run its memory out or outlive the limit. The worker is built here the way electron-vite
 * builds it (one bundled file), into a temp folder; every game line is invented.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, type WorkerOptions } from 'node:worker_threads';
import { build } from 'esbuild';
import { leaderLinesOnce, runLeaderLinesWorker, type LeaderLinesAsk } from '../src/main/civ5Game';

const made: string[] = [];
let workerFile = '';
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), '5cam-worker-'));
  made.push(dir);
  workerFile = join(dir, 'leaderLinesWorker.cjs');
  await build({ entryPoints: [join(__dirname, '../src/main/leaderLinesWorker.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: workerFile, logLevel: 'silent' });
}, 300_000);
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

/** A fake Steam layout with the game in a second library, its dialogue file `text`. */
function fakeGame(text: string): LeaderLinesAsk {
  const home = mkdtempSync(join(tmpdir(), '5cam-home-'));
  const library = mkdtempSync(join(tmpdir(), '5cam-lib-'));
  made.push(home, library);
  const root = join(home, '.local', 'share', 'Steam');
  mkdirSync(join(root, 'steamapps'), { recursive: true });
  writeFileSync(join(root, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n "1" { "path" "${library}" }\n}\n`);
  const dialogue = join(library, 'steamapps', 'common', "Sid Meier's Civilization V", 'Assets', 'Gameplay', 'XML', 'NewText', 'EN_US', 'LeaderDialog');
  mkdirSync(dialogue, { recursive: true });
  writeFileSync(join(dialogue, 'Civ5_Dialog_A.xml'), text);
  return { platform: 'linux', home, env: {} };
}
const ok = '<GameData><Language_en_US><Row Tag="TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1"><Text>Invented hello.</Text></Row></Language_en_US></GameData>';

/** The longest the main process's own 10 ms timer waited between two ticks while `p` ran. */
async function largestGap<T>(p: Promise<T>): Promise<{ value: T; gap: number }> {
  let last = performance.now();
  let gap = 0;
  const iv = setInterval(() => {
    const now = performance.now();
    gap = Math.max(gap, now - last);
    last = now;
  }, 10);
  try {
    const value = await p;
    return { value, gap };
  } finally {
    clearInterval(iv);
  }
}

describe('the worker that reads the game’s words', () => {
  it('reads a game in a Steam library, in its own thread', async () => {
    const spawn = (o: WorkerOptions) => new Worker(workerFile, o);
    const r = await runLeaderLinesWorker(spawn, fakeGame(ok), { timeoutMs: 20_000, memoryMb: 128 });
    expect(r).toEqual({ found: true, files: 1, lines: { 'TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING%': ['Invented hello.'] } });
  });

  it('a read that never ends is terminated at its time limit, and the main process keeps its timers on time', async () => {
    let exited = false;
    const spawn = (o: WorkerOptions) => {
      const w = new Worker('for (;;) {}', { ...o, eval: true });
      w.once('exit', () => (exited = true));
      return w;
    };
    const s = performance.now();
    const { value, gap } = await largestGap(runLeaderLinesWorker(spawn, {}, { timeoutMs: 300, memoryMb: 64 }));
    expect(value).toEqual({ found: false, why: 'tooSlow' });
    expect(performance.now() - s).toBeLessThan(2_000);
    // A 10 ms timer never waited long: the endless loop ran in the worker, not here.
    expect(gap).toBeLessThan(200);
    await new Promise((r) => setTimeout(r, 100));
    expect(exited).toBe(true);
  });

  it('a read that runs its memory out ends the worker, not the main process', async () => {
    const spawn = (o: WorkerOptions) => new Worker('const a = []; for (;;) a.push(new Array(1e5).fill(1));', { ...o, eval: true });
    const { value, gap } = await largestGap(runLeaderLinesWorker(spawn, {}, { timeoutMs: 20_000, memoryMb: 32 }));
    expect(value).toEqual({ found: false, why: 'failed' });
    expect(gap).toBeLessThan(500);
  });

  it('a hostile file is parsed in the worker while the main process stays responsive', async () => {
    // An unclosed comment and block over 1.5 MB, the shapes that once took minutes in the main process.
    const hostile = `${ok}<Language_en_US>${'<!--'.repeat(200_000)}${'<Row Tag="A"><Text>x'.repeat(30_000)}`;
    const spawn = (o: WorkerOptions) => new Worker(workerFile, o);
    const { value, gap } = await largestGap(runLeaderLinesWorker(spawn, fakeGame(hostile), { timeoutMs: 20_000, memoryMb: 128 }));
    expect(value.found).toBe(true);
    expect(gap).toBeLessThan(200);
  });

  it('an ask while a read is on its way joins it; after a time-out, the next ask starts a fresh read', async () => {
    let spawned = 0;
    const slow = (o: WorkerOptions) => {
      spawned++;
      return new Worker('setTimeout(() => {}, 60_000)', { ...o, eval: true });
    };
    const read = () => runLeaderLinesWorker(slow, {}, { timeoutMs: 200, memoryMb: 32 });
    const [a, b] = await Promise.all([leaderLinesOnce(read), leaderLinesOnce(read)]);
    expect(spawned).toBe(1);
    expect(a).toEqual({ found: false, why: 'tooSlow' });
    expect(b).toBe(a);
    await new Promise((r) => setTimeout(r, 0));
    await leaderLinesOnce(read);
    expect(spawned).toBe(2);
  });
});
