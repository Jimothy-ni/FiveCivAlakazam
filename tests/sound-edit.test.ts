import { describe, it, expect } from 'vitest';
import { SAMPLE_RATE, encodeClip, peaks, MAX_FRAMES, type SoundEdit } from '../src/core/art/soundEdit';
import { checkWav, readWav, MAX_WAV_BYTES } from '../src/core/art/wav';

const samples = (...values: number[]) => Float32Array.from(values);
const edit: SoundEdit = { start: 0, end: 4, fadeIn: 0, fadeOut: 0, normalize: false };
const read = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: (bytes.length - 44) / 4 }, (_, i) => [view.getInt16(44 + 4 * i, true), view.getInt16(46 + 4 * i, true)]);
};

describe('recording editor', () => {
  it('makes an exportable stereo WAV and preserves exactly the selected frames', () => {
    const wav = encodeClip([samples(0, 0.25, -0.5, 1, 0), samples(1, -0.25, 0, -1, 1)], { ...edit, start: 1 });
    expect(checkWav(wav)).toBe(3 / SAMPLE_RATE);
    expect(read(wav)).toEqual([[8192, -8192], [-16384, 0], [32767, -32768]]);
    expect(MAX_FRAMES * 4 + 44).toBe(MAX_WAV_BYTES);
  });
  it('centres mono, fades from and to silence, and preserves source samples for Reset', () => {
    const mono = samples(0.5, 0.5, 0.5, 0.5);
    expect(read(encodeClip([mono], { ...edit, fadeIn: 2, fadeOut: 1 }))).toEqual([[0, 0], [8192, 8192], [16384, 16384], [0, 0]]);
    expect(read(encodeClip([mono], edit))).toEqual(Array(4).fill([16384, 16384]));
  });
  it('normalizes the selection with a shared stereo gain, even with a louder peak outside it', () => {
    const out = encodeClip([samples(1, 0.25, 0, 0), samples(0, -0.125, 0, 0)], { ...edit, start: 1, normalize: true });
    expect(read(out)).toEqual([[31130, -15565], [0, 0], [0, 0]]);
    expect(read(encodeClip([samples(0, 0, 0, 0)], { ...edit, normalize: true }))).toEqual(Array(4).fill([0, 0]));
  });
  it('rejects invalid edits before writing', () => {
    for (const bad of [{ end: 0 }, { end: 5 }, { start: -1 }, { start: NaN }, { fadeIn: 1.1 }]) {
      expect(() => encodeClip([new Float32Array(4)], { ...edit, ...bad })).toThrow();
    }
  });
  it('shows both channels in the waveform even for very short clips', () => {
    expect(peaks([samples(0.25, 0), samples(-0.25, -1)], 4)).toEqual([0.25, 0.25, 1, 1]);
  });
});

/** A WAV made of the chunks given, as a tool writes it: each chunk padded to an even size, the RIFF size over them. */
function riff(...chunks: [string, Uint8Array][]): Uint8Array {
  const parts = chunks.map(([id, body]) => {
    const out = new Uint8Array(8 + body.length + (body.length & 1));
    out.set([...id].map((c) => c.charCodeAt(0)));
    new DataView(out.buffer).setUint32(4, body.length, true);
    out.set(body, 8);
    return out;
  });
  const total = 12 + parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  out.set([...'RIFF'].map((c) => c.charCodeAt(0)));
  new DataView(out.buffer).setUint32(4, total - 8, true);
  out.set([...'WAVE'].map((c) => c.charCodeAt(0)), 8);
  let at = 12;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
function fmt(channels: number, rate: number, bits: number, tag = 1, extra = 0): Uint8Array {
  const b = new Uint8Array(16 + extra);
  const v = new DataView(b.buffer);
  const align = channels * bits / 8;
  v.setUint16(0, tag, true); v.setUint16(2, channels, true); v.setUint32(4, rate, true);
  v.setUint32(8, rate * align, true); v.setUint16(12, align, true); v.setUint16(14, bits, true);
  return b;
}
const text = (s: string) => new TextEncoder().encode(s);

describe('WAV reader', () => {
  it('reads an ordinary WAV with a LIST chunk before and after its samples', () => {
    const list = text('INFOISFT\x0d\x00\x00\x00Lavf58.76.100\x00');
    const wav = riff(['fmt ', fmt(2, 44100, 16)], ['LIST', list], ['data', new Uint8Array(4 * 441)], ['LIST', list]);
    expect(readWav(wav)).toMatchObject({ channels: 2, sampleRate: 44100, bitsPerSample: 16, dataOffset: 12 + 24 + 8 + list.length + (list.length & 1) + 8, dataBytes: 1764 });
    expect(checkWav(wav)).toBeCloseTo(0.01, 10);
  });
  it('skips an odd-sized chunk with its pad byte, and reads a longer fmt, mono and 8-bit, and trailing bytes', () => {
    const wav = riff(['fmt ', fmt(1, 22050, 8, 1, 2)], ['junk', new Uint8Array(3)], ['data', new Uint8Array(2205)]);
    expect(checkWav(wav)).toBeCloseTo(0.1, 10);
    const padded = new Uint8Array(wav.length + 7);
    padded.set(wav);
    expect(checkWav(padded)).toBeCloseTo(0.1, 10);
  });
  it('refuses what is not a whole PCM WAV, naming a non-PCM format', () => {
    const data = ['data', new Uint8Array(8)] as [string, Uint8Array];
    expect(() => checkWav(riff(['fmt ', fmt(2, 44100, 32, 3)], data))).toThrow('16-bit PCM WAV');
    for (const bad of [
      riff(data, ['fmt ', fmt(2, 44100, 16)]), // samples before their format
      riff(['fmt ', fmt(2, 44100, 16)]), // no samples
      riff(['fmt ', fmt(2, 44100, 16)], ['data', new Uint8Array(6)]), // half a frame
      riff(['fmt ', fmt(2, 44100, 12)], data), // a width the game's PCM has not
      riff(['fmt ', fmt(2, 44100, 16)], data).subarray(0, 40), // cut short: the RIFF size runs past the end
      new Uint8Array(8),
    ]) expect(() => checkWav(bad)).toThrow('damaged');
    const lying = riff(['fmt ', fmt(2, 44100, 16)], data);
    new DataView(lying.buffer).setUint32(28, 1, true); // a byte rate that does not agree
    expect(() => checkWav(lying)).toThrow('damaged');
  });
});
