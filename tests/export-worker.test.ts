/**
 * An export read every file, converted every picture and made the zip in Electron's main process,
 * so a large project froze the window, and a picture put in assets/ by hand was read whatever its size.
 *  - The build runs in a worker thread of its own (src/main/exportWorker.ts, built here the way electron-vite builds
 *    it): the same files as a build in place, while the main thread keeps ticking.
 *  - A picture is checked for size before it is read, and for pixel size before it is decoded.
 *  - A conflict found by the writer comes back to the caller as a question, and the open project is protected.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cp, mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { PNG } from 'pngjs';
import { buildForExport, buildInWorker, EXPORT_WORKER_FILE, readExportAsset, type ExportBuildInput } from '../src/main/exportBuild';
import { runExport, type ExportDeps } from '../src/main/exportRun';
import { loadProject, freezeDatabaseIds } from '../src/core/migrate';
import { BUILD_AUDIT_FILE, GAME_TESTS_FILE } from '../src/core/build';
import { zipEntries } from '../src/core/zipEntries';
import { MAX_IMAGE_BYTES } from '../src/main/pngInfo';
import type { ModProject } from '../src/core/types';

const exampleDir = join(__dirname, 'fixtures/examples/atlantis');
let workerDir = '';
beforeAll(async () => {
  workerDir = mkdtempSync(join(tmpdir(), '5cam-export-worker-'));
  await build({ entryPoints: [join(__dirname, '../src/main/exportWorker.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: join(workerDir, EXPORT_WORKER_FILE), logLevel: 'silent', external: ['electron'] });
}, 120_000);
afterAll(() => {
  if (workerDir) rmSync(workerDir, { recursive: true, force: true });
});

async function example(): Promise<ModProject> {
  return freezeDatabaseIds(loadProject(JSON.parse(await readFile(join(exampleDir, 'project.5cam.json'), 'utf8'))));
}

async function largestGap<T>(run: () => Promise<T>): Promise<{ value: T; gap: number }> {
  let last = performance.now();
  let gap = 0;
  const iv = setInterval(() => {
    const now = performance.now();
    gap = Math.max(gap, now - last);
    last = now;
  }, 10);
  try {
    // Started once the timer runs, so a build that blocks this thread shows as a stall.
    await new Promise((r) => setTimeout(r, 25));
    const value = await run();
    // One more tick, so a stall that just ended is counted.
    await new Promise((r) => setTimeout(r, 25));
    return { value, gap };
  } finally {
    clearInterval(iv);
  }
}

describe('the export build runs off the main thread', () => {
  it('builds the same files in the worker as in place, while the main thread keeps ticking', async () => {
    const base = await mkdtemp(join(tmpdir(), '5cam-a07-'));
    try {
      const input: ExportBuildInput = { projectDir: exampleDir, project: await example(), profileId: 'zip-release', baseDir: base, readExistingArt: false };
      const inPlace = await largestGap(() => buildForExport(input));
      const inWorker = await largestGap(() => buildInWorker(workerDir)(input));
      expect(inWorker.value.result.files.map((f) => f.path)).toEqual(inPlace.value.result.files.map((f) => f.path));
      expect(Buffer.from(inWorker.value.zip!)).toEqual(Buffer.from(inPlace.value.zip!));
      // The zip is for other people: neither the list of things to try nor the export's own record is in it.
      const made = inPlace.value.result.files.map((f) => f.path);
      const zipped = zipEntries(Buffer.from(inPlace.value.zip!))!.map((e) => e.name.slice(inPlace.value.result.folderName.length + 1));
      expect(made).toEqual(expect.arrayContaining([GAME_TESTS_FILE, BUILD_AUDIT_FILE]));
      expect(zipped.sort()).toEqual(made.filter((path) => path !== GAME_TESTS_FILE && path !== BUILD_AUDIT_FILE).sort());
      // Measured, not a benchmark: the worker leaves the main thread free (well under the in-place build's stall).
      process.stderr.write(`main-thread stall: in place ${Math.round(inPlace.gap)} ms, in the worker ${Math.round(inWorker.gap)} ms\n`);
      expect(inWorker.gap).toBeLessThan(250);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  }, 120_000);

  it('a project the worker refuses reports why, in the same words', async () => {
    const project = await example();
    project.properties.name = '';
    const input: ExportBuildInput = { projectDir: exampleDir, project, profileId: 'build', baseDir: tmpdir(), readExistingArt: false };
    const inPlace = await buildForExport(input).then(() => '', (e: Error) => e.message);
    const inWorker = await buildInWorker(workerDir)(input).then(() => '', (e: Error) => e.message);
    expect(inPlace).toMatch(/cannot be exported/);
    expect(inWorker).toBe(inPlace);
  }, 300_000);
});

describe('pictures are checked before they are read', () => {
  it('refuses a picture file over the import limit without reading it, and one too many pixels across before decoding', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-a07-'));
    try {
      await cp(exampleDir, dir, { recursive: true });
      const project = await example();
      const asset = project.assets[0]!;
      const path = join(dir, 'assets', asset.fileName);
      // A sparse file: the size is checked, so no byte of it is read.
      await truncate(path, MAX_IMAGE_BYTES + 1);
      expect(() => readExportAsset(dir, project, asset.id)).toThrow(/too large/);
      const wide = new PNG({ width: 9000, height: 1 });
      await writeFile(path, PNG.sync.write(wide));
      expect(() => readExportAsset(dir, project, asset.id)).toThrow(/9000×1 pixels/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('through the app: a conflict comes back as a question, and the project is protected', () => {
  const deps = (over: Partial<ExportDeps>): ExportDeps => ({ session: { wrote: () => undefined }, remembered: () => undefined, pick: async () => null, remember: () => undefined, ...over });

  it('an unrelated folder of the same name: runExport returns the conflict and writes nothing', async () => {
    const mods = await mkdtemp(join(tmpdir(), '5cam-a07-'));
    try {
      const project = await example();
      const folder = join(mods, 'Rise of Atlantis (v 1)');
      await cp(join(exampleDir, 'assets'), folder, { recursive: true });
      const report = await runExport(deps({ remembered: () => mods }), exampleDir, project, 'local-test');
      expect(report && 'conflict' in report && report.conflict.items[0]!.kind).toBe('foreign');
      // Agreed: the folder goes to the bin (here, renamed aside), and the export is written.
      const binned: string[] = [];
      const fingerprint = (report as { conflict: { fingerprint: string } }).conflict.fingerprint;
      const again = await runExport(
        deps({ remembered: () => mods, discard: async (p) => {
            binned.push(p);
            await cp(p, `${p}-bin`, { recursive: true });
            await rm(p, { recursive: true });
          },
        }),
        exampleDir,
        project,
        'local-test',
        { replace: fingerprint }
      );
      expect(again && 'modDir' in again && again.modDir).toBe(folder);
      expect(binned).toEqual([folder]);
    } finally {
      await rm(mods, { recursive: true, force: true });
    }
  }, 300_000);
});
