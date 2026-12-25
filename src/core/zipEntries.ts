/**
 * The files of a zip, read from its central directory (Node-only): enough to tell an export's own zip (written by
 * vendor/modules/zip.ts) from another, unpacked by nobody and written nowhere. Undefined for what is no plain zip: a
 * damaged one, one with a password, another way of packing, or one of the ZIP64 kind (65,535 files or 4 GB and more).
 */

import { inflateRaw } from 'node:zlib';
import { promisify } from 'node:util';

interface ZipFileEntry {
  /** Its name in the zip, with `/`. */
  name: string;
  /** The date it carries (the format has no time zone, so only two dates of one zip can be compared). */
  mtimeMs: number;
  read: () => Promise<Buffer>;
}

const inflate = promisify(inflateRaw);
const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** The largest file unpacked to be looked at: well past any picture or recording 5CAM takes, and no zip bomb. */
const MAX_FILE = 512 * 1024 * 1024;

export function zipEntries(zip: Buffer): ZipFileEntry[] | undefined {
  // The end record is last, before a comment of at most 65,535 bytes.
  let end = zip.length - 22;
  while (end >= 0 && end >= zip.length - 22 - 0xffff && zip.readUInt32LE(end) !== END) end--;
  if (end < 0 || end < zip.length - 22 - 0xffff) return undefined;
  const count = zip.readUInt16LE(end + 10);
  const start = zip.readUInt32LE(end + 16);
  if (count === 0xffff || start === 0xffffffff) return undefined;
  const out: ZipFileEntry[] = [];
  let at = start;
  for (let i = 0; i < count; i++) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== CENTRAL) return undefined;
    const flags = zip.readUInt16LE(at + 8);
    const method = zip.readUInt16LE(at + 10);
    const time = zip.readUInt16LE(at + 12);
    const date = zip.readUInt16LE(at + 14);
    const packed = zip.readUInt32LE(at + 20);
    const size = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    if (flags & 1 || (method !== 0 && method !== 8) || size > MAX_FILE) return undefined;
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    // A folder's own entry holds nothing.
    if (name.endsWith('/')) continue;
    out.push({
      name,
      mtimeMs: Date.UTC(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2),
      read: async () => {
        if (local + 30 > zip.length || zip.readUInt32LE(local) !== LOCAL) throw new Error(`the zip’s entry "${name}" is damaged`);
        const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
        const bytes = zip.subarray(from, from + packed);
        return method === 0 ? bytes : inflate(bytes, { maxOutputLength: Math.max(1, size) });
      },
    });
  }
  return out;
}
