/**
 * Looking inside a mod reads files of a folder the user may not control: the picked `.modinfo` and the mod's own XML,
 * SQL and Lua. Both go through boundedRead.ts (no link followed, no FIFO waited on, the opened file the one checked,
 * a size limit), not lstat-then-open or an unbounded readFile.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Paths whose lstat answers with another file's: the file was swapped between the check and the open. */
const swapped = vi.hoisted(() => new Map<string, string>());
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  return { ...real, lstat: (path: string, ...rest: []) => real.lstat(swapped.get(path) ?? path, ...rest) };
});

const { readBoundedFile, readBoundedPrefix } = await import('../src/main/boundedRead');
const { inspectSources, readModinfoText } = await import('../src/main/inspectSources');
const { inspectModinfo } = await import('../src/core/inspect');

const posix = process.platform !== 'win32';
let dir = '';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'inspect-bounded-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the picked .modinfo', () => {
  it('is read when it is an ordinary file', async () => {
    const file = join(dir, 'ok.modinfo');
    writeFileSync(file, '<Mod><Files><File>a.sql</File></Files></Mod>');
    expect(await readModinfoText(file)).toContain('<Mod>');
  });
  it.skipIf(!posix)('is refused, not followed or waited on, when it is a link or a FIFO', async () => {
    const target = join(dir, 'target.modinfo');
    writeFileSync(target, '<Mod/>');
    symlinkSync(target, join(dir, 'link.modinfo'));
    execFileSync('mkfifo', [join(dir, 'pipe.modinfo')]);
    await expect(readModinfoText(join(dir, 'link.modinfo'))).rejects.toThrow('could not be read');
    await expect(readModinfoText(join(dir, 'pipe.modinfo'))).rejects.toThrow('could not be read');
    await expect(readModinfoText(join(dir, 'missing.modinfo'))).rejects.toThrow('could not be read');
  });
});

describe('a file swapped between its check and its open', () => {
  it.skipIf(!posix)('is not read when a FIFO now stands where the regular file was', async () => {
    const fifo = join(dir, 'swap.lua');
    execFileSync('mkfifo', [fifo]);
    const regular = join(dir, 'regular.lua');
    writeFileSync(regular, 'print(1)');
    swapped.set(fifo, regular);
    try {
      expect(await readBoundedFile(fifo, 1024)).toBeUndefined();
      expect(await readBoundedPrefix(fifo, 1024)).toBeUndefined();
    } finally {
      swapped.delete(fifo);
    }
  });
  it('is not read when another regular file now stands there (another inode)', async () => {
    const a = join(dir, 'a.sql');
    const b = join(dir, 'b.sql');
    writeFileSync(a, 'SELECT 1;');
    writeFileSync(b, 'SELECT 2;');
    expect(statSync(a).ino).not.toBe(statSync(b).ino);
    swapped.set(b, a);
    try {
      expect(await readBoundedPrefix(b, 1024)).toBeUndefined();
    } finally {
      swapped.delete(b);
    }
    expect(String(await readBoundedPrefix(b, 1024))).toBe('SELECT 2;');
  });
});

describe('the mod’s own files', () => {
  it('a long file is scanned from its start; a whole read over its limit gives nothing', async () => {
    const file = join(dir, 'long.lua');
    writeFileSync(file, 'x'.repeat(100));
    expect(String(await readBoundedPrefix(file, 10))).toBe('x'.repeat(10));
    expect(await readBoundedFile(file, 10)).toBeUndefined();
    expect((await readBoundedFile(file, 100))?.length).toBe(100);
  });
  it.skipIf(!posix)('a FIFO, a linked file and a file in a linked folder are skipped, and the rest are read', async () => {
    const mod = join(dir, 'mod');
    mkdirSync(join(mod, 'real'), { recursive: true });
    writeFileSync(join(mod, 'rules.sql'), 'UPDATE Civilizations SET AIPlayable = 0');
    writeFileSync(join(mod, 'real', 'data.xml'), '<Context/>');
    execFileSync('mkfifo', [join(mod, 'pipe.sql')]);
    symlinkSync(join(mod, 'rules.sql'), join(mod, 'link.sql'));
    symlinkSync(join(mod, 'real'), join(mod, 'linked'));
    const paths = ['rules.sql', 'pipe.sql', 'link.sql', 'linked/data.xml', 'real/data.xml'];
    const report = inspectModinfo(`<Mod><Files>${paths.map((p) => `<File>${p}</File>`).join('')}</Files>
      <Actions><OnModActivated>${paths.map((p) => `<UpdateDatabase>${p}</UpdateDatabase>`).join('')}</OnModActivated></Actions></Mod>`);
    await inspectSources(join(mod, 'test.modinfo'), report);
    expect(report.warnings.join()).toContain('which civilizations can be played');
    expect(report.warnings.filter((w) => w.includes('<Context>'))).toHaveLength(1);
    expect(report.warnings.join()).toContain('did not look into 3 files');
  });
});
