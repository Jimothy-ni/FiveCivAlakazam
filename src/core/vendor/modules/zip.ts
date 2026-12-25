/**
 * Deterministic ZIP writer: a general-purpose module, with none of 5CAM's own rules in it. Zip files in memory to
 * the same bytes every time, unsafe and clashing paths refused.
 */
import { deflateRawSync } from 'node:zlib';
import { foldName } from './output-names.js';
import { relativePathProblem, splitRelativePath } from './safe-path.js';

export interface ZipOptions {
  /** Refuse two written names equal under `foldName` (one file on a case-insensitive filesystem). Default false. */
  readonly refuseCaseVariants?: boolean;
}

/**
 * Two written names (or folder prefixes of them) that cannot both be unpacked: `clash` "case"
 * when they differ only in letter case under `foldName` (only with `refuseCaseVariants`),
 * "file-folder" when one name is a file in one entry and a folder in another (always; the two
 * spellings may differ in case only with `refuseCaseVariants`).
 */
export class ZipCaseVariantError extends Error {
  /** The later name or folder prefix, the earlier one, and the form both fold to (segments by `/`). */
  readonly path: string;
  readonly earlier: string;
  readonly folded: string;
  readonly clash: 'case' | 'file-folder';
  constructor(path: string, earlier: string, folded: string, clash: 'case' | 'file-folder') {
    super(
      clash === 'case'
        ? `zip entry names ${JSON.stringify(earlier)} and ${JSON.stringify(path)} differ only in letter case (both fold to ${JSON.stringify(folded)})`
        : `zip entry name ${JSON.stringify(path)} is both a file and a folder` +
          (folded === path ? '' : ` (folded ${JSON.stringify(folded)})`),
    );
    this.name = 'ZipCaseVariantError';
    this.path = path;
    this.earlier = earlier;
    this.folded = folded;
    this.clash = clash;
  }
}

export interface ZipEntry {
  /** Path within the archive (forward slashes). */
  path: string;
  content: string | Uint8Array;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// A fixed DOS date/time (1980-01-01 00:00) keeps archives byte-deterministic.
const DOS_TIME = 0;
const DOS_DATE = 0x0021;

// Names are written as UTF-8; bit 11 of the general-purpose flag (0x0800) is the
// "language encoding" flag that tells extractors so, otherwise a non-ASCII name
// is misread as CP437 (café.txt → caf├й.txt in a standard unzip).
const GP_FLAG_UTF8 = 0x0800;

/**
 * Reject an archive entry path that would let a careless extractor escape the target dir:
 * `safe-path.ts`'s relative-path rules with `portable: false`, so absolute, UNC, drive
 * (`C:/x` and drive-relative `C:x`), any `..`, control characters, an empty path and one of `.`
 * segments alone are refused, while `note:b` or a trailing space still go into an archive.
 */
function assertSafeEntryPath(path: string): void {
  const problem = relativePathProblem(path, { portable: false });
  if (problem !== null) {
    throw new Error(`unsafe zip entry path (${problem}): ${JSON.stringify(path)}`);
  }
}

/**
 * The one spelling an archive holds for a safe path: its segments joined by `/`, so `d//e`
 * and `./c` are written `d/e` and `c`. A `\` is refused, not rewritten (APPNOTE §4.4.17.1:
 * forward slashes only; on Linux `a\b.txt` is one file name). Two entries that differ only in spelling are one file to every
 * extractor, so they are refused as duplicates.
 */
function entryName(path: string): string {
  assertSafeEntryPath(path);
  if (path.includes('\\')) {
    throw new Error(`unsafe zip entry path (holds a backslash): ${JSON.stringify(path)}`);
  }
  return splitRelativePath(path, { portable: false }).join('/');
}

// ZIP64 (APPNOTE 6.3, §4.3.14–4.3.15, §4.5.3). Every classic field that can
// overflow has a sentinel meaning "the real value is in a ZIP64 record": 0xFFFF for a
// 16-bit entry count, 0xFFFFFFFF for a 32-bit size or offset. The records are written only
// when a value reaches its sentinel, so an archive the classic format can hold is written
// in the classic format.
const MAX16 = 0xffff;
const MAX32 = 0xffffffff;
const VERSION_CLASSIC = 20;
const VERSION_ZIP64 = 45;
const ZIP64_EXTRA_ID = 0x0001;

/** A name longer than this cannot be stored in ANY zip: the field is 16 bits in ZIP64 too. */
export const MAX_NAME_BYTES = MAX16;

/**
 * The ZIP64 extended-information extra field for one header, or an empty buffer when none
 * of `values` overflows. `values` are in the order APPNOTE §4.5.3 requires (uncompressed
 * size, compressed size, local header offset); only the overflowing ones are written,
 * except that a LOCAL header must carry both sizes if it carries either (`bothSizes`).
 * @internal Exported for tests: a >4 GiB entry cannot be built in a unit test.
 */
export function zip64Extra(
  values: { uncompressed: number; compressed: number; offset?: number },
  bothSizes = false,
): Buffer {
  const sizesOverflow = values.uncompressed >= MAX32 || values.compressed >= MAX32;
  const fields: number[] = [];
  if (values.uncompressed >= MAX32 || (bothSizes && sizesOverflow)) fields.push(values.uncompressed);
  if (values.compressed >= MAX32 || (bothSizes && sizesOverflow)) fields.push(values.compressed);
  if (values.offset !== undefined && values.offset >= MAX32) fields.push(values.offset);
  if (fields.length === 0) return Buffer.alloc(0);
  const extra = Buffer.alloc(4 + 8 * fields.length);
  extra.writeUInt16LE(ZIP64_EXTRA_ID, 0);
  extra.writeUInt16LE(8 * fields.length, 2);
  fields.forEach((value, i) => extra.writeBigUInt64LE(BigInt(value), 4 + 8 * i));
  return extra;
}

/**
 * The records after the central directory: a ZIP64 end record and its locator when the
 * entry count, directory size or directory offset reaches its sentinel, then the classic
 * end record with each overflowing field set to that sentinel.
 * @internal Exported for tests: a >4 GiB directory offset cannot be built in a unit test.
 */
export function endRecords(entryCount: number, centralSize: number, centralOffset: number): Buffer {
  const countOverflows = entryCount >= MAX16;
  const sizeOverflows = centralSize >= MAX32;
  const offsetOverflows = centralOffset >= MAX32;
  const parts: Buffer[] = [];

  if (countOverflows || sizeOverflows || offsetOverflows) {
    const record = Buffer.alloc(56);
    record.writeUInt32LE(0x06064b50, 0); // ZIP64 end of central directory signature
    record.writeBigUInt64LE(44n, 4); // size of the rest of this record
    record.writeUInt16LE(VERSION_ZIP64, 12); // version made by
    record.writeUInt16LE(VERSION_ZIP64, 14); // version needed
    record.writeUInt32LE(0, 16); // this disk
    record.writeUInt32LE(0, 20); // disk with the central directory
    record.writeBigUInt64LE(BigInt(entryCount), 24); // entries on this disk
    record.writeBigUInt64LE(BigInt(entryCount), 32); // total entries
    record.writeBigUInt64LE(BigInt(centralSize), 40);
    record.writeBigUInt64LE(BigInt(centralOffset), 48);

    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0); // ZIP64 end of central directory locator
    locator.writeUInt32LE(0, 4); // disk with the ZIP64 end record
    // The ZIP64 end record sits immediately after the central directory.
    locator.writeBigUInt64LE(BigInt(centralOffset + centralSize), 8);
    locator.writeUInt32LE(1, 16); // total disks
    parts.push(record, locator);
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // end of central directory signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // disk with central directory
  eocd.writeUInt16LE(countOverflows ? MAX16 : entryCount, 8); // entries on this disk
  eocd.writeUInt16LE(countOverflows ? MAX16 : entryCount, 10); // total entries
  eocd.writeUInt32LE(sizeOverflows ? MAX32 : centralSize, 12); // central directory size
  eocd.writeUInt32LE(offsetOverflows ? MAX32 : centralOffset, 16); // central directory offset
  eocd.writeUInt16LE(0, 20); // comment length
  parts.push(eocd);
  return Buffer.concat(parts);
}

/**
 * Build a ZIP archive from the given entries. When `root` is set, every entry is
 * nested under that top-level folder (the usual shape of a shared folder zip).
 */
export function zipArchive(entries: ZipEntry[], root?: string, options: ZipOptions = {}): Uint8Array {
  const refuseCase = options.refuseCaseVariants ?? false;
  if (typeof refuseCase !== 'boolean') {
    throw new TypeError(`refuseCaseVariants must be a boolean, got ${typeof refuseCase}`);
  }
  if (!Array.isArray(entries)) throw new TypeError('entries must be an array');
  if (root !== undefined && typeof root !== 'string') throw new TypeError('zip root must be a string');
  const prefix = root === undefined ? '' : `${entryName(root)}/`; // a root of `mod/` is `mod`
  if (prefix.slice(0, -1).includes('/')) {
    throw new Error(`zip root must be one folder name: ${JSON.stringify(root)}`);
  }

  // Validate EVERY entry before compressing ANY. A path that cannot be written must not
  // cost the work of compressing everything before it.
  const seen = new Map<string, string>();
  // folded path (segments joined by NUL, which no name holds) -> the spelling and kind that claimed it
  const folds = new Map<string, { spelling: string; file: boolean }>();
  const names = Array.from(entries as readonly (ZipEntry | null | undefined)[], (entry, i) => { // `from` visits a hole, which `map` skips
    if (typeof entry !== 'object' || entry === null) throw new TypeError(`zip entry ${i} must be an object with a path and a content`);
    if (typeof entry.path !== 'string') throw new TypeError(`zip entry ${i}: path must be a string`);
    if (typeof entry.content !== 'string' && Object.prototype.toString.call(entry.content) !== '[object Uint8Array]') {
      throw new TypeError(`zip entry ${i}: content must be a string or a Uint8Array`);
    }
    if (entry.path.endsWith('/')) {
      // A directory entry: with content, and its name rewritten, it would unpack as a FILE.
      throw new Error(`unsafe zip entry path (a trailing /: no directory entries): ${JSON.stringify(entry.path)}`);
    }
    const written = prefix + entryName(entry.path);
    const earlier = seen.get(written);
    if (earlier !== undefined) {
      throw new Error(
        `duplicate zip entry path: ${JSON.stringify(entry.path)} and ${JSON.stringify(earlier)} are both ${JSON.stringify(written)}`,
      );
    }
    seen.set(written, entry.path);
    // Every folder prefix as well as the whole name, each segment folded on its own (so a
    // fullwidth solidus that NFKC turns into `/` stays inside its one name). Without
    // refuseCaseVariants a segment stands for itself, so only a file and a folder of exactly
    // one name can clash: no system can extract both.
    const segs = written.split('/');
    const folded = refuseCase ? segs.map(foldName) : segs;
    for (let k = 1; k <= segs.length; k++) {
      const spelling = segs.slice(0, k).join('/');
      const key = folded.slice(0, k).join('\0');
      const file = k === segs.length;
      const claimed = folds.get(key);
      if (claimed === undefined) folds.set(key, { spelling, file });
      else if (claimed.file !== file) {
        throw new ZipCaseVariantError(spelling, claimed.spelling, folded.slice(0, k).join('/'), 'file-folder');
      } else if (claimed.spelling !== spelling) {
        throw new ZipCaseVariantError(spelling, claimed.spelling, folded.slice(0, k).join('/'), 'case');
      }
    }
    const name = Buffer.from(written, 'utf8');
    if (name.length > MAX_NAME_BYTES) {
      throw new Error(
        `zip entry name is ${name.length} bytes; no zip format can store a name over ` +
          `${MAX_NAME_BYTES} bytes: ${JSON.stringify(entry.path.slice(0, 80))}…`,
      );
    }
    return name;
  });

  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  entries.forEach((entry, i) => {
    const name = names[i]!;
    const raw = typeof entry.content === 'string' ? Buffer.from(entry.content, 'utf8') : Buffer.from(entry.content);
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);

    const sizes = { uncompressed: raw.length, compressed: compressed.length };
    const localExtra = zip64Extra(sizes, true);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); // local file header signature
    lh.writeUInt16LE(localExtra.length ? VERSION_ZIP64 : VERSION_CLASSIC, 4); // version needed
    lh.writeUInt16LE(GP_FLAG_UTF8, 6); // general-purpose flags: UTF-8 name
    lh.writeUInt16LE(8, 8); // method: deflate
    lh.writeUInt16LE(DOS_TIME, 10);
    lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(localExtra.length ? MAX32 : compressed.length, 18);
    lh.writeUInt32LE(localExtra.length ? MAX32 : raw.length, 22);
    lh.writeUInt16LE(name.length, 26);
    lh.writeUInt16LE(localExtra.length, 28); // extra length
    local.push(lh, name, localExtra, compressed);

    const centralExtra = zip64Extra({ ...sizes, offset });
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); // central directory header signature
    ch.writeUInt16LE(centralExtra.length ? VERSION_ZIP64 : VERSION_CLASSIC, 4); // version made by
    ch.writeUInt16LE(centralExtra.length ? VERSION_ZIP64 : VERSION_CLASSIC, 6); // version needed
    ch.writeUInt16LE(GP_FLAG_UTF8, 8); // general-purpose flags: UTF-8 name
    ch.writeUInt16LE(8, 10); // method
    ch.writeUInt16LE(DOS_TIME, 12);
    ch.writeUInt16LE(DOS_DATE, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(compressed.length >= MAX32 ? MAX32 : compressed.length, 20);
    ch.writeUInt32LE(raw.length >= MAX32 ? MAX32 : raw.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt16LE(centralExtra.length, 30); // extra
    ch.writeUInt16LE(0, 32); // comment
    ch.writeUInt16LE(0, 34); // disk number start
    ch.writeUInt16LE(0, 36); // internal attrs
    ch.writeUInt32LE(0, 38); // external attrs
    ch.writeUInt32LE(offset >= MAX32 ? MAX32 : offset, 42); // local header offset
    central.push(ch, name, centralExtra);

    offset += lh.length + name.length + localExtra.length + compressed.length;
  });

  const centralBuf = Buffer.concat(central);
  const end = endRecords(entries.length, centralBuf.length, offset);
  return new Uint8Array(Buffer.concat([...local, centralBuf, end]));
}
