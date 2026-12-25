import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodePng } from '../src/core/art/pngFile';
import { checkImportablePng } from '../src/main/pngInfo';

const chunk = (type: string, data: Uint8Array) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), out.length - 4);
  return out;
};
interface Shape { side?: number; depth?: number; colour?: number; interlace?: number; extra?: Buffer[]; tail?: Buffer }
/** A PNG of the given packed pixels, every checksum right, so only what is inside can be wrong. */
function png(packed: Uint8Array, { side = 64, depth = 8, colour = 6, interlace = 0, extra = [], tail = Buffer.alloc(0) }: Shape = {}): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0);
  head.writeUInt32BE(side, 4);
  head.set([depth, colour, 0, 0, interlace], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...extra, chunk('IDAT', packed), chunk('IEND', Buffer.alloc(0)), tail]);
}
const ROW = 1 + 64 * 4;
const rows = (n = 64) => {
  const raw = Buffer.alloc(ROW * n, 7);
  for (let r = 0; r < n; r++) raw[r * ROW] = r % 5;
  return raw;
};
const packed = deflateSync(rows());
const strange = rows();
strange[ROW * 3] = 9;
/** The rows of a 64-pixel interlaced picture: 7 passes. */
const adam7 = [[8, 8], [8, 8], [16, 8], [16, 16], [32, 16], [32, 32], [64, 32]].reduce((sum, [w, h]) => sum + (1 + w! * 4) * h!, 0);

const uncaught: unknown[] = [];
const note = (e: unknown) => void uncaught.push(e);
beforeAll(() => void process.on('uncaughtException', note));
afterAll(() => void process.off('uncaughtException', note));
const settle = (b: Buffer) => Promise.race([checkImportablePng(b).then(() => 'accepted', (e: Error) => e.message), new Promise((r) => setTimeout(() => r('no answer'), 4000))]);
const REFUSED = 'That file is not a readable PNG image.';

describe('a picture picked for import', () => {
  const cases: [string, Buffer, string][] = [
    ['a whole one', png(packed), 'accepted'],
    ['a whole interlaced one', png(deflateSync(Buffer.alloc(adam7)), { interlace: 1 }), 'accepted'],
    ['one with another program’s bytes after its end', png(packed, { tail: Buffer.from('made by a camera') }), 'accepted'],
    ['packed pixels cut in half', png(packed.subarray(0, packed.length >> 1)), REFUSED],
    ['a wrong checksum of the pixels', png(Buffer.concat([packed.subarray(0, -4), Buffer.from([1, 2, 3, 4])])), REFUSED],
    ['pixels that are not packed', png(Buffer.alloc(200, 9)), REFUSED],
    ['no pixels', png(Buffer.alloc(0)), REFUSED],
    ['a row with an unknown filter', png(deflateSync(strange)), REFUSED],
    ['rows missing', png(deflateSync(rows(10))), REFUSED],
    ['one row too few', png(deflateSync(rows(63))), REFUSED],
    ['a palette picture with no palette', png(deflateSync(Buffer.alloc(65 * 64)), { colour: 3 }), REFUSED],
    ['a pixel of a colour its palette lacks', png(deflateSync(Buffer.alloc(65 * 64, 4)), { colour: 3, extra: [chunk('PLTE', Buffer.alloc(6))] }), REFUSED],
    ['a depth its colours cannot have', png(packed, { depth: 4 }), REFUSED],
    ['a part that must be understood and is not', png(packed, { extra: [chunk('ABCD', Buffer.alloc(3))] }), REFUSED],
  ];
  for (const [name, file, answer] of cases) {
    it(`gets an answer: ${name}`, async () => {
      expect(await settle(file)).toBe(answer);
      await new Promise((r) => setTimeout(r, 20));
      expect(uncaught).toEqual([]);
    });
  }

  it('is not unpacked beyond what its size says', async () => {
    // 300 MB of nothing in 285 KB, in a picture of 64 pixels.
    const bomb = deflateSync(Buffer.alloc(300 * 1024 * 1024));
    const file = png(bomb, { interlace: 1 });
    const before = process.memoryUsage().rss;
    let peak = before;
    const watch = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 1);
    try {
      expect(await settle(file)).toBe(REFUSED);
      peak = Math.max(peak, process.memoryUsage().rss);
    } finally {
      clearInterval(watch);
    }
    expect((peak - before) / 1024 / 1024).toBeLessThan(50);
    expect(() => decodePng(file)).toThrow(REFUSED);
  });

  it('is refused at the export too when it was put in the project by hand', () => {
    expect(() => decodePng(png(packed, { side: 9000 }))).toThrow(/at most 8192/);
    expect(() => decodePng(png(deflateSync(strange)))).toThrow(/filter/);
  });

  it('is accepted only when the export can read it', async () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    const kinds: Shape[] = [{}, { interlace: 1 }, { colour: 2 }, { colour: 0, depth: 1 }, { colour: 0, depth: 16 }, { colour: 4 }, { colour: 3, depth: 4, extra: [chunk('PLTE', Buffer.alloc(9)), chunk('tRNS', Buffer.alloc(2))] }, { colour: 3, depth: 8, interlace: 1, extra: [chunk('PLTE', Buffer.alloc(768))] }];
    let accepted = 0;
    for (let i = 0; i < 600; i++) {
      const kind = { ...kinds[random(kinds.length)]!, side: 1 + random(20) };
      const samples = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind.colour ?? 6]!;
      const row = (w: number) => 1 + Math.ceil((w * samples * (kind.depth ?? 8)) / 8);
      const s = kind.side;
      const passes = kind.interlace ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]].map(([x, y, dx, dy]) => [Math.ceil((s - x!) / dx!), Math.ceil((s - y!) / dy!)]) : [[s, s]];
      const size = passes.reduce((sum, [w, h]) => sum + (w! > 0 && h! > 0 ? row(w!) * h! : 0), 0);
      const raw = Buffer.alloc(Math.max(0, size + [0, 0, 0, 0, -1, 1, -row(s)][random(7)]!));
      for (let k = random(3); k > 0; k--) if (raw.length) raw[random(raw.length)] = random(12);
      const file = png(deflateSync(raw), { ...kind, ...(random(8) ? {} : { tail: Buffer.from([1]) }) });
      if (!random(4)) file[random(file.length)] = random(256);
      if ((await settle(file)) !== 'accepted') continue;
      accepted++;
      expect(() => decodePng(file), file.toString('hex')).not.toThrow();
    }
    expect(accepted).toBeGreaterThan(200);
    expect(uncaught).toEqual([]);
  });

  it('reads as pngjs reads it', () => {
    const image = decodePng(png(packed));
    expect(Buffer.from(image.data).equals(PNG.sync.read(png(packed)).data)).toBe(true);
    expect(inflateSync(packed)).toHaveLength(ROW * 64);
  });
});
