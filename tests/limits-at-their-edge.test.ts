/** Limits that keep something out: what is just at each one is taken, one more is not. */

import { appendFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { newProject } from '../src/core/factory';
import { WINDOWS_LONGEST_PATH } from '../src/core/validate/fileNameLengths';
import { zipArchive } from '../src/core/vendor/modules/zip';
import { zipEntries } from '../src/core/zipEntries';

/** Files that get this many more bytes once they are open and measured, as one another program is still writing. */
const growing = vi.hoisted(() => new Map<string, number>());
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const open: typeof real.open = async (path, ...rest) => {
    const handle = await real.open(path, ...rest);
    const stat = handle.stat.bind(handle) as () => ReturnType<typeof handle.stat>;
    handle.stat = (async () => {
      const seen = await stat();
      appendFileSync(String(path), 'x'.repeat(growing.get(String(path)) ?? 0));
      return seen;
    }) as typeof handle.stat;
    return handle;
  };
  return { ...real, open };
});

const { readBoundedFile } = await import('../src/main/boundedRead');
const { checkImportablePng, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } = await import('../src/main/pngInfo');
const { longPathWarnings } = await import('../src/main/exportRun');
const { clearSaveScratch, compactAssetRecords, realAssetPath } = await import('../src/main/projectFiles');

let dir = '';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'limits-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('a picture picked for import', () => {
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  /** A whole grey PNG, with a comment that brings the file to `bytes`. */
  const png = (width: number, height: number, bytes = 0) => {
    const head = Buffer.alloc(13);
    head.writeUInt32BE(width, 0);
    head.writeUInt32BE(height, 4);
    head[8] = 8;
    const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.alloc((width + 1) * height))), chunk('IEND', Buffer.alloc(0))];
    const size = parts.reduce((n, p) => n + p.length, 0);
    if (bytes) parts.splice(2, 0, chunk('tEXt', Buffer.alloc(bytes - size - 12, 32)));
    return Buffer.concat(parts);
  };

  it('may be as wide and as high as the limit, and not a pixel more', async () => {
    const over = MAX_IMAGE_SIDE + 1;
    await expect(checkImportablePng(png(MAX_IMAGE_SIDE, 1))).resolves.toEqual({ width: MAX_IMAGE_SIDE, height: 1 });
    await expect(checkImportablePng(png(1, MAX_IMAGE_SIDE))).resolves.toEqual({ width: 1, height: MAX_IMAGE_SIDE });
    await expect(checkImportablePng(png(over, 1))).rejects.toThrow(`That image is ${over}×1 pixels`);
    await expect(checkImportablePng(png(1, over))).rejects.toThrow(`That image is 1×${over} pixels`);
  });

  it('may be as large a file as the limit, and not a byte more', async () => {
    const file = png(1, 1, MAX_IMAGE_BYTES);
    expect(file.length).toBe(MAX_IMAGE_BYTES);
    await expect(checkImportablePng(file)).resolves.toEqual({ width: 1, height: 1 });
    await expect(checkImportablePng(Buffer.concat([file, Buffer.alloc(1)]))).rejects.toThrow('That image file is too large');
  });
});

describe('a zip an export looks into', () => {
  const words = 'the mod’s own words, '.repeat(500);
  const CENTRAL_SIZE = 24;
  const central = (zip: Buffer) => zip.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  const zip = () => Buffer.from(zipArchive([{ path: 'a.sql', content: words }]));

  it('gives a file as it was packed', async () => {
    expect(deflateRawSync(words).length).toBeLessThan(words.length / 2);
    expect(String(await zipEntries(zip())![0]!.read())).toBe(words);
  });

  it('never unpacks a file past the size it says it has', async () => {
    const lying = zip();
    lying.writeUInt32LE(Buffer.byteLength(words) - 1, central(lying) + CENTRAL_SIZE);
    await expect(zipEntries(lying)![0]!.read()).rejects.toThrow();
  });

  it('is not looked into when a file in it says it is over 512 MB', () => {
    const large = zip();
    large.writeUInt32LE(512 * 1024 * 1024, central(large) + CENTRAL_SIZE);
    expect(zipEntries(large)).toHaveLength(1);
    large.writeUInt32LE(512 * 1024 * 1024 + 1, central(large) + CENTRAL_SIZE);
    expect(zipEntries(large)).toBeUndefined();
  });
});

describe('files of a folder', () => {
  it('one that grows past the limit while it is read gives nothing', async () => {
    const file = join(dir, 'growing.sql');
    writeFileSync(file, 'x'.repeat(90));
    growing.set(file, 10);
    expect((await readBoundedFile(file, 100))?.length).toBe(100);
    growing.set(file, 1);
    expect(await readBoundedFile(file, 100)).toBeUndefined();
  });

  it.skipIf(process.platform === 'win32')('a link that leads nowhere is no place for a picture: what is written would land where it points', () => {
    const project = join(dir, 'project');
    mkdirSync(join(project, 'assets'), { recursive: true });
    symlinkSync(join(dir, 'not-there.png'), join(project, 'assets', 'link.png'));
    expect(() => realAssetPath(project, 'link.png')).toThrow('is not inside the project’s own assets folder');
    expect(realAssetPath(project, 'new.png')).toBe(join(project, 'assets', 'new.png'));
  });

  it('a save’s scratch file is cleared once it is an hour old, not before', async () => {
    const now = Date.UTC(2026, 0, 2);
    const project = join(dir, 'scratch');
    mkdirSync(project);
    const names = ['project.5cam.json.1-0123abcd.tmp', 'project.5cam.json.2-0123abcd.tmp'];
    for (const [i, name] of names.entries()) {
      writeFileSync(join(project, name), '{}');
      utimesSync(join(project, name), new Date(now), new Date(now - 60 * 60 * 1000 + i * 1000));
    }
    expect(await clearSaveScratch(project, undefined, now)).toEqual([names[0]]);
  });

  it('the record of a picture added since the project was opened stays, though its file is gone and nothing uses it yet', async () => {
    const project = newProject('Records', 'me');
    project.assets = ['new', 'old'].map((id) => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 1, height: 1 }));
    const kept = await compactAssetRecords(join(dir, 'records'), project, new Set(['new.png']));
    expect([kept.dropped, kept.project.assets.map((a) => a.id)]).toEqual([['old'], ['new']]);
  });

  it('a path Windows can just hold is not warned of, one letter more is', () => {
    const folder = `C:\\${'m'.repeat(57)}`;
    const file = (path: number) => 'f'.repeat(path - folder.length - 1);
    expect(longPathWarnings(folder, [file(WINDOWS_LONGEST_PATH)], 'win32')).toEqual([]);
    expect(longPathWarnings(folder, [file(WINDOWS_LONGEST_PATH + 1)], 'win32')).toMatchObject([{ message: expect.stringContaining(`is ${WINDOWS_LONGEST_PATH + 1} characters`) as string }]);
  });
});
