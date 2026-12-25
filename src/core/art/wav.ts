/**
 * A WAV recording's layout, read from its RIFF chunks: the studio's own clips (44.1 kHz stereo 16-bit, soundEdit.ts)
 * and a recording imported as it is (Maps and media). Checked again at export in case the project file changed.
 *
 * In: the file's bytes. Reads `fmt ` and `data` wherever they are and skips every other chunk (LIST, fact, cue, …) by
 * its size and pad byte. Refuses: more than MAX_WAV_BYTES; no RIFF/WAVE header; a RIFF size past the file's end; a
 * chunk running past the RIFF extent; no `fmt ` before `data`; a format other than integer PCM (tag 1) at 8, 16, 24 or
 * 32 bits; a block size or byte rate that does not agree with the channels, width and rate; a data size that is not a
 * whole number of frames; no frames at all. Bytes after the RIFF extent are ignored (some tools pad a file).
 *
 * Written here: none of the vendored modules reads WAV.
 */
export const MAX_WAV_BYTES = 100 * 1024 * 1024;

interface WavLayout {
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  /** Where the samples start, and how many bytes they take. */
  dataOffset: number;
  dataBytes: number;
  /** Seconds. */
  duration: number;
}

/** A WAV in good order that holds no samples. */
export class EmptyWavError extends Error {
  constructor() {
    super('This recording has no sound in it. Record or save it again, then add that file.');
  }
}

const DAMAGED = 'This recording is damaged. Copy or download it again, or save it again in the program that made it, then add it here.';

export function readWav(bytes: Uint8Array): WavLayout {
  if (bytes.length > MAX_WAV_BYTES) throw new Error('The recording exceeds 100 MB. Trim it and try again.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4));
  if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error(DAMAGED);
  const end = 8 + v.getUint32(4, true);
  if (end > bytes.length || end < 12) throw new Error(DAMAGED);
  let fmt: Omit<WavLayout, 'dataOffset' | 'dataBytes' | 'duration'> & { blockAlign: number; byteRate: number } | undefined;
  for (let at = 12; at + 8 <= end;) {
    const id = tag(at);
    const size = v.getUint32(at + 4, true);
    const body = at + 8;
    if (body + size > end) throw new Error(DAMAGED);
    if (id === 'fmt ') {
      if (size < 16) throw new Error(DAMAGED);
      if (v.getUint16(body, true) !== 1) throw new Error('This is a kind of WAV the game may not play. In your sound program, save it again as a 16-bit PCM WAV, then add that file.');
      fmt = {
        channels: v.getUint16(body + 2, true),
        sampleRate: v.getUint32(body + 4, true),
        byteRate: v.getUint32(body + 8, true),
        blockAlign: v.getUint16(body + 12, true),
        bitsPerSample: v.getUint16(body + 14, true),
      };
      const { channels, sampleRate, byteRate, blockAlign, bitsPerSample } = fmt;
      if (![8, 16, 24, 32].includes(bitsPerSample) || channels < 1 || sampleRate < 1 ||
          blockAlign !== channels * bitsPerSample / 8 || byteRate !== sampleRate * blockAlign) throw new Error(DAMAGED);
    } else if (id === 'data') {
      if (!fmt || size % fmt.blockAlign) throw new Error(DAMAGED);
      if (size === 0) throw new EmptyWavError();
      return { channels: fmt.channels, sampleRate: fmt.sampleRate, bitsPerSample: fmt.bitsPerSample, dataOffset: body, dataBytes: size, duration: size / fmt.byteRate };
    }
    // A chunk of odd size is followed by one pad byte (RIFF).
    at = body + size + (size & 1);
  }
  throw new Error(DAMAGED);
}

/** The recording's length in seconds; throws in the reader's words when it is not a WAV the game can play. */
export function checkWav(bytes: Uint8Array): number {
  return readWav(bytes).duration;
}
