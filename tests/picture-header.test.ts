/** A picture's size is read from the start of its file, so one too large is refused before it is decoded (src/core/art/pictureHeader.ts). */
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { MAX_IMAGE_SIDE, sizeInHeader, tooManyPixels, tooManyPixelsIn } from '../src/core/art/pictureHeader';

const u16 = (n: number) => [n >> 8, n & 255];
const le24 = (n: number) => [n & 255, (n >> 8) & 255, n >> 16];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const webp = (kind: string, body: number[]) => Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(kind), 0, 0, 0, 0, ...body]);
/** With a preview of its own in front (APP1), a table (C4), padding (FF FF), then the frame: baseline, progressive. */
const jpeg = (width: number, height: number, frame = 0xc0, before = 40) =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, ...u16(before + 2), ...Array<number>(before).fill(0xc0), 0xff, 0xc4, ...u16(4), 1, 2, 0xff, 0xff, frame, ...u16(17), 8, ...u16(height), ...u16(width), 3, 0, 0, 0]);

describe('the size in a header', () => {
  const lossless = (w: number, h: number) => { const bits = ((w - 1) | ((h - 1) << 14)) >>> 0; return [0x2f, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, bits >>> 24]; };
  it.each([
    ['PNG', new Uint8Array(PNG.sync.write(new PNG({ width: 31, height: 7 }))), [31, 7]],
    ['JPEG', jpeg(20000, 300), [20000, 300]],
    ['progressive JPEG after a large preview', jpeg(640, 9000, 0xc2, 60000), [640, 9000]],
    ['WebP', webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0x34, 0x12, 0x10, 0x00]), [0x1234, 16]],
    ['lossless WebP', webp('VP8L', lossless(16384, 9001)), [16384, 9001]],
    ['WebP with extras', webp('VP8X', [0, 0, 0, 0, ...le24(99999), ...le24(11)]), [100000, 12]],
  ] as const)('%s', (_kind, file, [width, height]) => expect(sizeInHeader(file)).toEqual({ width, height }));

  it('is unknown for a file that is cut off, damaged or no picture', () => {
    for (const whole of [jpeg(20, 30), webp('VP8X', [0, 0, 0, 0, 1, 0, 0, 1, 0, 0])]) for (let n = 0; n < 26; n++) expect(sizeInHeader(whole.subarray(0, n))).toBeNull();
    expect(sizeInHeader(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 4, 0, 0]))).toBeNull();
    expect(sizeInHeader(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" />'))).toBeNull();
  });
});

it('one too large is refused with its size, and only that', async () => {
  expect(tooManyPixels({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE })).toBeNull();
  expect(await tooManyPixelsIn(new Blob([jpeg(300, 8193)]))).toBe('This picture is 300×8193 pixels. Choose one up to 8192 pixels on each side.');
  expect(await tooManyPixelsIn(new Blob(['x']))).toBeNull();
});
