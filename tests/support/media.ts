/** Small, whole media files made in memory, for the import checks. */
import { PNG } from 'pngjs';
import { encodeClip } from '../../src/core/art/soundEdit';

const join = (...parts: (Uint8Array | number[])[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

/** A 44.1 kHz stereo 16-bit WAV of `frames` samples (0: a header and nothing after it). */
export function wav(frames: number): Uint8Array {
  if (frames > 0) return encodeClip([new Float32Array(frames)], { start: 0, end: frames, fadeIn: 0, fadeOut: 0, normalize: false });
  const out = encodeClip([new Float32Array(1)], { start: 0, end: 1, fadeIn: 0, fadeOut: 0, normalize: false }).slice(0, 44);
  const v = new DataView(out.buffer);
  v.setUint32(4, 36, true);
  v.setUint32(40, 0, true);
  return out;
}

/** An Ogg page of whole packets (the checksum is left at 0: 5CAM does not check it). */
function page(flags: number, sequence: number, packets: number[][]): Uint8Array {
  const lacing = packets.flatMap((p) => [...Array<number>(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  return join(text('OggS'), [0, flags], u32(0), u32(0), u32(7), u32(sequence), u32(0), [lacing.length], lacing, packets.flat());
}
/** An Ogg Vorbis recording: its three headers and, unless `audio` is false, two packets of sound. */
export function ogg({ audio = true } = {}): Uint8Array {
  const id = [1, ...text('vorbis'), ...u32(0), 2, ...u32(44100), ...u32(0), ...u32(128000), ...u32(0), 0xb8, 1];
  return join(page(2, 0, [id]), page(0, 1, [[3, ...text('vorbis'), ...Array<number>(300).fill(0)], [5, ...text('vorbis'), 0]]),
    ...(audio ? [page(4, 2, [[0, 1, 2, 3], Array<number>(40).fill(9)])] : []));
}

/** An MP3 of `frames` 128 kbit/s 44.1 kHz Layer III frames (417 bytes each), after an ID3v2 tag of `id3` bytes. */
export function mp3(frames: number, { id3 = 0 } = {}): Uint8Array {
  const tag = id3 ? [...text('ID3'), 3, 0, 0, 0, 0, id3 >> 7, id3 & 127, ...Array<number>(id3).fill(0)] : [];
  return join(tag, ...Array.from({ length: frames }, () => [0xff, 0xfb, 0x90, 0x00, ...Array<number>(413).fill(0)]));
}

/** A DDS texture: DXT1, or 32-bit colour with no `fourCC`. */
export function dds(width: number, height: number, { fourCC = 'DXT1', mips = 0 } = {}): Uint8Array {
  const head = new Uint8Array(128);
  head.set(text('DDS '));
  const v = new DataView(head.buffer);
  v.setUint32(4, 124, true);
  v.setUint32(12, height, true);
  v.setUint32(16, width, true);
  v.setUint32(28, mips, true);
  v.setUint32(76, 32, true);
  v.setUint32(80, fourCC ? 4 : 0x41, true);
  head.set(text(fourCC), 84);
  if (!fourCC) v.setUint32(88, 32, true);
  let size = 0;
  for (let i = 0; i < Math.max(1, mips); i++) {
    const w = Math.max(1, width >> i), h = Math.max(1, height >> i);
    size += fourCC ? Math.ceil(w / 4) * Math.ceil(h / 4) * 8 : w * h * 4;
  }
  return join(head, new Uint8Array(size));
}

/** A PNG picture, all one colour (transparent black). */
export const png = (width: number, height: number): Uint8Array => PNG.sync.write(new PNG({ width, height }));
