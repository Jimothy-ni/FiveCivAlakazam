/**
 * Whether a PNG can be read, found out without holding its pixels (Node only: the import in the main process and the
 * export's decoder). A PNG says its size at its start, so what it may unpack to is known before anything is unpacked;
 * the rest is read a piece at a time and stopped as soon as it is more than that, so a small file made to unpack to
 * hundreds of megabytes costs nothing. pngjs checks none of this while it reads in pieces: a file whose rows are short
 * or hold an unknown filter never called back and threw outside any handler.
 */

import { crc32, createInflate, inflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { MAX_IMAGE_SIDE } from './pictureHeader';

export { MAX_IMAGE_SIDE };

/** Said for a file that is no PNG, or one too damaged to read. */
export const UNREADABLE_PNG = 'That file is not a readable PNG image.';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Samples per pixel and allowed bits per sample, by colour type (PNG 1.2, 4.1.1). */
const COLOUR_TYPES: Readonly<Record<number, { samples: number; depths: readonly number[] }>> = {
  0: { samples: 1, depths: [1, 2, 4, 8, 16] },
  2: { samples: 3, depths: [8, 16] },
  3: { samples: 1, depths: [1, 2, 4, 8] },
  4: { samples: 2, depths: [8, 16] },
  6: { samples: 4, depths: [8, 16] },
};
/** Adam7: each pass's first column and row, and the steps between them. */
const PASSES = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] as const;

/** Width and height from a PNG's IHDR chunk, or null when `buffer` does not start like a PNG. */
export function readPngSize(buffer: Uint8Array): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  for (let i = 0; i < SIGNATURE.length; i++) if (buffer[i] !== SIGNATURE[i]) return null;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const type = String.fromCharCode(buffer[12]!, buffer[13]!, buffer[14]!, buffer[15]!);
  if (type !== 'IHDR') return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

interface PngParts {
  /** Rows as packed, each a filter byte and its pixels: the whole picture, or each pass of an interlaced one. */
  runs: { rowBytes: number; rows: number }[];
  /** The packed pixels. */
  packed: Buffer;
  /** Where the PNG ends. Some programs leave bytes of their own after it, which every reader but pngjs passes over. */
  end: number;
  /** A palette with fewer colours than its pixels could name. */
  shortPalette: boolean;
}

/** The parts of a PNG whose structure is sound (every chunk whole, with its checksum, in an order it can be read in), else null. */
function pngParts(buffer: Buffer): PngParts | null {
  const size = readPngSize(buffer);
  if (!size || buffer.readUInt32BE(8) !== 13) return null;
  let head: { depth: number; colour: number; interlaced: boolean } | undefined;
  let palette = 0;
  const packed: Buffer[] = [];
  let last = 0;
  for (let at = 8; ; ) {
    if (at + 12 > buffer.length) return null;
    const length = buffer.readUInt32BE(at);
    const end = at + 12 + length;
    if (end > buffer.length) return null;
    const type = buffer.toString('latin1', at + 4, at + 8);
    const data = buffer.subarray(at + 8, end - 4);
    const known = type === 'IHDR' || type === 'PLTE' || type === 'tRNS' || type === 'gAMA' || type === 'IDAT' || type === 'IEND';
    // A chunk no reader here uses is passed over, checksum and all, as pngjs does; one that must be understood is not.
    if (!known && !(buffer[at + 4]! & 0x20)) return null;
    if (known && crc32(buffer.subarray(at + 4, end - 4)) !== buffer.readUInt32BE(end - 4)) return null;
    if (type === 'IHDR') {
      if (head) return null;
      const [depth, colour, compression, filter, interlace] = data.subarray(8) as unknown as [number, number, number, number, number];
      if (!COLOUR_TYPES[colour]?.depths.includes(depth) || compression !== 0 || filter !== 0 || interlace > 1) return null;
      head = { depth, colour, interlaced: interlace === 1 };
    } else if (type === 'PLTE') palette += Math.floor(length / 3);
    else if (type === 'tRNS') {
      if (head!.colour === 3 ? length > palette : length < (head!.colour === 0 ? 2 : head!.colour === 2 ? 6 : 0)) return null;
    } else if (type === 'gAMA' && length < 4) return null;
    else if (type === 'IDAT') {
      if (head!.colour === 3 && palette === 0) return null;
      packed.push(data);
    } else if (type === 'IEND') {
      if (packed.length === 0) return null;
      last = end;
      break;
    }
    at = end;
  }
  const { depth, colour, interlaced } = head!;
  const run = (width: number, rows: number) => ({ rowBytes: 1 + Math.ceil((width * COLOUR_TYPES[colour]!.samples * depth) / 8), rows });
  const runs = interlaced
    ? PASSES.map(([x, y, dx, dy]) => [Math.ceil((size.width - x) / dx), Math.ceil((size.height - y) / dy)] as const).filter(([w, h]) => w > 0 && h > 0).map(([w, h]) => run(w, h))
    : [run(size.width, size.height)];
  return { runs, packed: Buffer.concat(packed), end: last, shortPalette: colour === 3 && palette < 2 ** depth };
}

const unpackedBytes = (parts: PngParts) => parts.runs.reduce((sum, r) => sum + r.rowBytes * r.rows, 0);

/** Whether the packed pixels are all there and each row starts with a filter a PNG has, read without keeping them. */
async function pixelsAreWhole(parts: PngParts): Promise<boolean> {
  const total = unpackedBytes(parts);
  let seen = 0;
  // The row that starts next: its place, its run and the rows left in that run.
  let next = 0;
  let run = 0;
  let left = parts.runs[0]!.rows;
  const inflate = createInflate();
  try {
    inflate.end(parts.packed);
    for await (const piece of inflate as AsyncIterable<Buffer>) {
      while (next < total && next < seen + piece.length) {
        if (piece[next - seen]! > 4) return false;
        next += parts.runs[run]!.rowBytes;
        if (--left === 0 && ++run < parts.runs.length) left = parts.runs[run]!.rows;
      }
      seen += piece.length;
      // More than its size needs: damaged, or made to fill the memory. The export's decoder refuses it too.
      if (seen > total) return false;
    }
    return seen === total;
  } catch {
    return false;
  } finally {
    inflate.destroy();
  }
}

/** Whether the export will be able to read this PNG. Always answers, and holds no more than the file and a piece of its pixels. */
export async function isReadablePng(buffer: Buffer): Promise<boolean> {
  const parts = pngParts(buffer);
  if (!parts || !(await pixelsAreWhole(parts))) return false;
  if (!parts.shortPalette) return true;
  // A pixel may name a colour its palette does not have, which only reading the pixels tells.
  try {
    PNG.sync.read(buffer.subarray(0, parts.end));
    return true;
  } catch {
    return false;
  }
}

/** Decode a PNG, refusing first one too large to hold or that unpacks to more than its size says. */
export function decodePng(buffer: Buffer): { width: number; height: number; data: Uint8Array } {
  const size = readPngSize(buffer);
  if (!size) throw new Error(UNREADABLE_PNG);
  if (size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE) {
    throw new Error(`It is ${size.width}×${size.height} pixels. Pictures can be at most ${MAX_IMAGE_SIDE} pixels on a side.`);
  }
  const parts = pngParts(buffer);
  if (!parts) throw new Error(UNREADABLE_PNG);
  // pngjs unpacks a plain picture up to its size, but an interlaced one whole, whatever that comes to.
  if (buffer[28] === 1) {
    try {
      inflateSync(parts.packed, { maxOutputLength: unpackedBytes(parts) });
    } catch (cause) {
      throw new Error(UNREADABLE_PNG, { cause });
    }
  }
  const png = PNG.sync.read(buffer.subarray(0, parts.end));
  // A view on the decoded pixels, not a copy: a large image is hundreds of MB.
  return { width: png.width, height: png.height, data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length) };
}
