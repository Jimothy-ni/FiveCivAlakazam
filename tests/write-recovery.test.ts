/**
 * writeModToDisk's recovery paths (src/core/write.ts), beyond the happy path and
 * staging failures in stable-ids.test.ts: a stale backup or temp folder left by
 * an earlier run, an orphaned backup followed by a good build, and a failure
 * in the swap itself, which must put the previous export back.
 *
 * The swap failure is injected by
 * wrapping node:fs/promises `rename`, the one call the swap makes.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import * as fsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeModToDisk } from '../src/core/write';
import { FAKE_MOD_ID, fakeBuildResult } from './support/fakeBuild';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  return { ...real, rename: vi.fn(real.rename) };
});

const FOLDER = 'My Mod (v 1)';

const fakeResult = (body: string) => fakeBuildResult(FOLDER, body);

let base = '';
async function freshBase(): Promise<string> {
  base = await mkdtemp(join(tmpdir(), '5cam-write-'));
  return base;
}
const sqlIn = (dir: string) => readFile(join(dir, 'SQL/A.sql'), 'utf8');

afterEach(async () => {
  vi.mocked(fsp.rename).mockReset();
  const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  vi.mocked(fsp.rename).mockImplementation(real.rename);
  if (base) await rm(base, { recursive: true, force: true });
  base = '';
});

describe('writeModToDisk recovery', () => {
  it('discards a stale backup of this mod that sits next to an intact export', async () => {
    const dir = await freshBase();
    await writeModToDisk(fakeResult('live'), dir);
    await cp(join(dir, FOLDER), join(dir, `${FOLDER}.5cam-bak`), { recursive: true });

    const modDir = await writeModToDisk(fakeResult('new'), dir);
    expect(await sqlIn(modDir)).toBe('new');
    expect(await readdir(dir)).toEqual([FOLDER]);
  });

  it('leaves alone a folder named like a backup or temp folder that is not this mod\'s', async () => {
    const dir = await freshBase();
    for (const name of [`${FOLDER}.5cam-bak`, `${FOLDER}.5cam-tmp`]) {
      await mkdir(join(dir, name, 'SQL'), { recursive: true });
      await writeFile(join(dir, name, 'SQL/A.sql'), 'not ours');
    }
    const modDir = await writeModToDisk(fakeResult('new'), dir);
    expect(await sqlIn(modDir)).toBe('new');
    expect((await readdir(dir)).sort()).toEqual([FOLDER, `${FOLDER}.5cam-bak`, `${FOLDER}.5cam-tmp`]);
    expect(await sqlIn(join(dir, `${FOLDER}.5cam-bak`))).toBe('not ours');
  });

  it('removes a staging folder of this mod an earlier run left', async () => {
    const dir = await freshBase();
    const left = join(dir, `${FOLDER}.5cam-tmp-0a1b2c3d`);
    await mkdir(join(left, 'junk'), { recursive: true });
    await writeFile(join(left, '.5cam-staging'), FAKE_MOD_ID);
    await writeFile(join(left, 'junk', 'x.txt'), 'scratch');

    const modDir = await writeModToDisk(fakeResult('new'), dir);
    expect(await sqlIn(modDir)).toBe('new');
    expect(await readdir(dir)).toEqual([FOLDER]);
    expect(await readdir(modDir)).not.toContain('junk');
  });

  it('restores an orphaned backup of this mod first, then replaces it with a good build', async () => {
    const dir = await freshBase();
    // Only the backup survived a crash mid-swap.
    await writeModToDisk(fakeResult('last good'), dir);
    await fsp.rename(join(dir, FOLDER), join(dir, `${FOLDER}.5cam-bak-0a1b2c3d`));

    const modDir = await writeModToDisk(fakeResult('new'), dir);
    expect(await sqlIn(modDir)).toBe('new');
    expect(await readdir(dir)).toEqual([FOLDER]);
  });

  it('puts the previous export back when the swap into place fails', async () => {
    const dir = await freshBase();
    await writeModToDisk(fakeResult('previous'), dir);
    const modDir = join(dir, FOLDER);

    // Fail the staged-folder → live-folder rename, after the live export has
    // already been moved aside to the backup.
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (/\.5cam-tmp-[0-9a-f]{8}$/.test(String(from)) && String(to) === modDir) throw new Error('EBUSY: simulated');
      return real.rename(from, to);
    });

    await expect(writeModToDisk(fakeResult('new'), dir)).rejects.toThrow(/could not be written to .*\n.*EBUSY: simulated|locked or in use.*\n.*EBUSY: simulated/);
    expect(await sqlIn(modDir)).toBe('previous');
    expect(await readdir(dir)).toEqual([FOLDER]); // backup moved back, temp removed
  });

  it('removes the staged folder when the first export cannot be swapped in', async () => {
    const dir = await freshBase();
    const modDir = join(dir, FOLDER);
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (/\.5cam-tmp-[0-9a-f]{8}$/.test(String(from)) && String(to) === modDir) throw new Error('EPERM: simulated');
      return real.rename(from, to);
    });

    await expect(writeModToDisk(fakeResult('new'), dir)).rejects.toThrow(/EPERM: simulated/);
    expect(await readdir(dir)).toEqual([]);
  });
});
