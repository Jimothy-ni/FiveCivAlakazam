/**
 * A large map script in a project is read in a worker thread when the project opens, so the window answers meanwhile;
 * one that takes too long or too much memory keeps what was recorded of it, and the project opens all the same.
 */

import { afterAll, beforeAll, expect, it } from 'vitest';
import { build } from 'esbuild';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject } from '../src/core/factory';
import { createProjectFiles, fillMapInfo, PROJECT_FILE, readProjectAt } from '../src/main/projectFiles';
import { SOURCE_INFO_WORKER_FILE, sourceInfoReader } from '../src/main/sourceInfo';

let root = '';
let worker = '';
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), '5cam-large-'));
  worker = join(root, 'out');
  await mkdir(worker);
  await build({ entryPoints: [join(__dirname, '../src/main/sourceInfoWorker.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: join(worker, SOURCE_INFO_WORKER_FILE), logLevel: 'silent' });
}, 300_000);
afterAll(() => rm(root, { recursive: true, force: true }));

const ID = 'studio-11111111-2222-4333-8444-555555555555';
/** A project with a map script of `rows` rows after its declaration. */
async function withScript(name: string, rows: number) {
  const dir = join(root, name);
  await mkdir(dir);
  const p = newProject('Maps', 'me');
  p.assets.push({ id: ID, fileName: `${ID}.pack`, originalName: 'x.lua', width: 0, height: 0 });
  p.pack = { files: [{ sourceAssetId: ID, name: 'x.lua', purpose: 'support', target: '' }] };
  await createProjectFiles(dir, p);
  await writeFile(join(dir, 'assets', `${ID}.pack`), `function GetMapScriptInfo() return {Name="Earth"} end\nlocal t = {${'{12,3,"GRASS",-1},'.repeat(rows)}}`);
  return { dir, p };
}

it('a script of 5 MB is read while the window answers', async () => {
  const { dir } = await withScript('large', 280_000);
  let last = performance.now();
  let gap = 0;
  const beat = setInterval(() => {
    gap = Math.max(gap, performance.now() - last);
    last = performance.now();
  }, 5);
  const start = performance.now();
  const { project } = await readProjectAt(join(dir, PROJECT_FILE), sourceInfoReader(worker));
  clearInterval(beat);
  expect(project.pack!.files[0]!.mapInfo).toMatchObject({ readable: true, name: 'Earth' });
  // Most of the time goes by in the worker, not here.
  expect(gap).toBeLessThan((performance.now() - start) / 2);
}, 300_000);

it('one that takes too much time or memory keeps what was recorded', async () => {
  const { dir, p } = await withScript('limits', 280_000);
  const known = { readable: true, name: 'Before', options: [], computedOptions: 0, requiredDlc: [], unknownKeys: [] };
  for (const limits of [{ timeoutMs: 1, memoryMb: 1024 }, { timeoutMs: 60_000, memoryMb: 16 }]) {
    p.pack!.files[0]!.mapInfo = known;
    await fillMapInfo(dir, p, sourceInfoReader(worker, { ...limits, tooSlow: 'slow', tooLarge: 'large' }));
    expect(p.pack!.files[0]!.mapInfo).toBe(known);
  }
}, 300_000);
