/**
 * Whether a recording, texture or picture is all there, read from its structure (the start of each part and the sizes
 * it gives), so a file cut short by a failed copy or download is refused at import rather than silent or invisible in
 * the game. It does not decode the sound or the pixels, and says nothing about whether the game plays the file.
 *
 * Each check was run over the game's own files of the kind; see the notes at each for what is let through on purpose.
 * Browser-safe: the page checks a file before it is saved, the main process checks it again. A WAV has its own reader
 * (wav.ts).
 */

type Check = (bytes: Uint8Array, view: DataView) => string | undefined;

export const AGAIN = 'Copy or download it again, or save it again in the program that made it.';
const cutShort = (what: string) => `This ${what} is incomplete: part of the file is missing. ${AGAIN}`;
const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));

/**
 * Ogg Vorbis (RFC 3533 pages; Vorbis I 4.2): whole pages, the recording's three headers, then at least one packet of
 * sound. Bytes after the last page that are not a page are let through; checksums are not worked out.
 */
const ogg: Check = (bytes, view) => {
  const wrong = 'This is not an Ogg Vorbis recording. Save it as Ogg Vorbis, MP3 or WAV.';
  let stream: number | undefined;
  let packets = 0;
  for (let at = 0; ascii(bytes, at, 4) === 'OggS';) {
    if (at + 27 > bytes.length) return cutShort('recording');
    const serial = view.getUint32(at + 14, true);
    const segments = bytes[at + 26]!;
    const body = at + 27 + segments;
    if (body > bytes.length) return cutShort('recording');
    const lacing = bytes.subarray(at + 27, body);
    const end = lacing.reduce((sum, n) => sum + n, body);
    if (end > bytes.length) return cutShort('recording');
    // The stream whose first packet is Vorbis's own first header.
    if (stream === undefined && ascii(bytes, body, 7) === '\x01vorbis') {
      if (end - body < 30 || !bytes[body + 11] || !view.getUint32(body + 12, true)) return wrong;
      stream = serial;
    }
    if (serial === stream) for (const n of lacing) if (n < 255) packets++;
    at = end;
  }
  if (stream === undefined) return wrong;
  return packets > 3 ? undefined : 'This recording has no sound in it, or its end is missing. Save it again, then import that file.';
};

const MP3_RATES = [44100, 48000, 32000];
const MP3_KBITS: Readonly<Record<string, readonly number[]>> = {
  // MPEG-1 layers I, II and III, then MPEG-2 and 2.5 layer I and layers II and III.
  '1-1': [32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '1-2': [32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-3': [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2-1': [32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  '2-2': [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  '2-3': [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
/** The length of the MPEG audio frame whose header starts here, or 0 when none does. */
function mp3Frame(bytes: Uint8Array, at: number): number {
  const [a, b, c] = [bytes[at], bytes[at + 1], bytes[at + 2]];
  if (a !== 0xff || b === undefined || c === undefined || (b & 0xe0) !== 0xe0) return 0;
  const version = (b >> 3) & 3; // 0: 2.5, 2: 2, 3: 1
  const layer = 4 - ((b >> 1) & 3);
  const kbits = version === 1 || layer === 4 ? undefined : MP3_KBITS[`${version === 3 ? 1 : 2}-${layer}`]![(c >> 4) - 1];
  const base = MP3_RATES[(c >> 2) & 3];
  if (!kbits || !base) return 0;
  const rate = version === 3 ? base : version === 2 ? base / 2 : base / 4;
  const padding = (c >> 1) & 1;
  if (layer === 1) return (Math.floor((12_000 * kbits) / rate) + padding) * 4;
  return Math.floor(((layer === 3 && version !== 3 ? 72_000 : 144_000) * kbits) / rate) + padding;
}
/**
 * MP3: after any tag, one whole frame of sound, itself followed by another frame or by the end of the sound. A file cut
 * after whole frames is a shorter recording, which nothing in it tells apart, so it passes.
 */
const mp3: Check = (bytes) => {
  let at = 0;
  // ID3v2 tags: ten bytes, a size in four 7-bit bytes, and a footer of ten more when its flag says so.
  while (ascii(bytes, at, 3) === 'ID3' && at + 10 <= bytes.length) {
    const size = bytes.subarray(at + 6, at + 10).reduce((sum, n) => sum * 128 + (n & 127), 0);
    at += 10 + size + (bytes[at + 5]! & 16 ? 10 : 0);
  }
  for (; at + 4 <= bytes.length; at++) {
    const length = mp3Frame(bytes, at);
    if (!length || at + length > bytes.length) continue;
    const next = at + length;
    // Two frames in a row, or a frame that ends the file (a closing tag, or less than a header, may follow).
    if (mp3Frame(bytes, next) || next + 4 > bytes.length || ['TAG', 'APE'].includes(ascii(bytes, next, 3))) return undefined;
  }
  return 'This MP3 has no sound in it, or most of the file is missing. Save it again as MP3, then import that file.';
};

/** Bytes for each 4 × 4 block, and for each pixel of the formats Direct3D names by number. */
const DDS_BLOCK: Readonly<Record<string, number>> = { DXT1: 8, DXT2: 16, DXT3: 16, DXT4: 16, DXT5: 16, ATI1: 8, BC4U: 8, BC4S: 8, ATI2: 16, BC5U: 16, BC5S: 16 };
const DDS_PIXEL: Readonly<Record<number, number>> = { 36: 8, 110: 8, 111: 2, 112: 4, 113: 8, 114: 4, 115: 8, 116: 16 };
/** The widest and highest texture Direct3D 11 takes; Direct3D 9 cards stop at half of it. */
const DDS_SIDE = 16_384;
/**
 * DDS (Microsoft's DDS_HEADER): a size, and all of the full-size image. The smaller copies the header counts are not
 * asked for: tools that leave some out write the count all the same. A format not listed only has to hold something.
 */
const dds: Check = (bytes, view) => {
  if (bytes.length < 128 || view.getUint32(4, true) !== 124 || view.getUint32(76, true) !== 32) return `This texture is damaged: its description cannot be read. ${AGAIN}`;
  const height = view.getUint32(12, true);
  const width = view.getUint32(16, true);
  if (!width || !height) return 'This texture is empty (0 pixels wide or high). Save it again in the program that made it.';
  // Of a format not listed below nothing else says that the size is made up.
  if (width > DDS_SIDE || height > DDS_SIDE) return `This texture is damaged: its description says it is ${width}×${height} pixels, more than any game can show. ${AGAIN}`;
  const named = (view.getUint32(80, true) & 4) !== 0;
  const fourCC = ascii(bytes, 84, 4);
  const block = named ? DDS_BLOCK[fourCC] : undefined;
  const pixel = named ? DDS_PIXEL[view.getUint32(84, true)] : view.getUint32(88, true) / 8;
  const need = block ? Math.ceil(width / 4) * Math.ceil(height / 4) * block : pixel ? Math.ceil(width * pixel) * height : 1;
  return bytes.length - 128 - (named && fourCC === 'DX10' ? 20 : 0) < need ? cutShort('texture') : undefined;
};

/** PNG: its header with a size, then whole parts, one of them pixels, to the closing one. */
const png: Check = (bytes, view) => {
  if (bytes.length < 33 || ascii(bytes, 0, 8) !== '\x89PNG\r\n\x1a\n' || ascii(bytes, 12, 4) !== 'IHDR') return `This picture is damaged. ${AGAIN}`;
  if (!view.getUint32(16) || !view.getUint32(20)) return 'This picture is empty (0 pixels wide or high). Save it again in the program that made it.';
  let pixels = 0;
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const part = ascii(bytes, at + 4, 4);
    if (at + 12 + length > bytes.length) break;
    if (part === 'IDAT') pixels += length;
    if (part === 'IEND') return pixels ? undefined : cutShort('picture');
    at += 12 + length;
  }
  return cutShort('picture');
};

const CHECKS: Readonly<Record<string, Check>> = { ogg, mp3, dds, png };

/** What is missing from a file of this kind, in words for its maker, or undefined (also for a kind with no check here). */
export function mediaProblem(extension: string, bytes: Uint8Array): string | undefined {
  return Object.hasOwn(CHECKS, extension) ? CHECKS[extension]!(bytes, new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)) : undefined;
}
