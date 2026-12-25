import { MAX_WAV_BYTES } from './wav';

/** Audio decoded by Web Audio at this rate. Keep sample offsets integral, even for repeated edits. */
export const SAMPLE_RATE = 44100;
export const MAX_FRAMES = (MAX_WAV_BYTES - 44) / 4;
export type Channels = [Float32Array] | [Float32Array, Float32Array];
export interface SoundEdit {
  start: number;
  end: number; // exclusive
  fadeIn: number;
  fadeOut: number;
  normalize: boolean;
}

/** One peak per bar, showing both channels even when the left and right cancel. */
export function peaks(channels: Channels, bars = 320): number[] {
  const n = channels[0].length;
  return Array.from({ length: bars }, (_, i) => {
    let peak = 0;
    const stop = Math.ceil(((i + 1) * n) / bars);
    for (const samples of channels) {
      for (let j = Math.floor((i * n) / bars); j < stop; j++) peak = Math.max(peak, Math.abs(samples[j]!));
    }
    return Math.min(1, peak);
  });
}

/** The player and the exporter use exactly the same PCM bytes. Mono is centred. */
export function encodeClip(channels: Channels, edit: SoundEdit): Uint8Array<ArrayBuffer> {
  const { start, end, fadeIn, fadeOut, normalize } = edit;
  const frames = end - start;
  if (![start, end, fadeIn, fadeOut].every((v) => Number.isSafeInteger(v) && v >= 0) ||
      frames < 1 || channels.some((c) => c.length < end)) throw new Error('Choose a start before the end of the recording.');
  if (frames > MAX_FRAMES) throw new Error('Trim the recording to under 9 minutes 54 seconds to fit the project.');
  const bytes = new Uint8Array(44 + frames * 4);
  const view = new DataView(bytes.buffer);
  const word = (at: number, n: number) => view.setUint16(at, n, true);
  const long = (at: number, n: number) => view.setUint32(at, n, true);
  const text = (at: number, s: string) => bytes.set(new TextEncoder().encode(s), at);
  text(0, 'RIFF');
  long(4, bytes.length - 8);
  text(8, 'WAVEfmt ');
  long(16, 16);
  word(20, 1);
  word(22, 2);
  long(24, SAMPLE_RATE);
  long(28, SAMPLE_RATE * 4);
  word(32, 4);
  word(34, 16);
  text(36, 'data');
  long(40, frames * 4);

  const left = channels[0];
  const right = channels[1] ?? left;
  let gain = 1;
  if (normalize) {
    let peak = 0;
    for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
    if (peak > 0) gain = 0.95 / peak;
  }
  const pcm = (value: number) => Math.max(-32768, Math.min(32767, Math.round(value * 32768)));
  const attack = Math.min(frames - 1, fadeIn);
  const release = Math.min(frames - 1, fadeOut);
  for (let i = 0; i < frames; i++) {
    const level = gain * Math.min(1, attack ? i / attack : 1, release ? (frames - 1 - i) / release : 1);
    view.setInt16(44 + 4 * i, pcm(left[start + i]! * level), true);
    view.setInt16(46 + 4 * i, pcm(right[start + i]! * level), true);
  }
  return bytes;
}
