/**
 * BC1/BC3 (DXT1/DXT5) compression of export art (src/core/art): round trips
 * within an error bound, the endpoint-order rules, the DDS header against the
 * DDS documentation and against the game's own Dawn of Man header, determinism,
 * speed, the per-kind format choice, and what export writes.
 */

import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { decodeBc1, decodeBc3, encodeBc1 as encodeBc1As, encodeBc3 } from '../src/core/vendor/modules/block-compression';
import { decodeDds, encodeDdsCompressed, readDdsHeader } from '../src/core/art/ddsCompressed';
import { chooseArtEncoding, encodeArt } from '../src/core/art/artFormat';
import type { RgbaImage } from '../src/core/vendor/modules/image';
import { buildMod } from '../src/core/build';
import { generateMod } from '../src/core/generate';
import { newBuilding, newCivilization, newGreatWork, newTweak } from '../src/core/factory';
import { PICTURES, pictureSize } from '../src/core/art/pictures';
import { isNew, type ModProject } from '../src/core/types';
import { namesEdit } from './support/lists';
import { loadProject } from '../src/core/migrate';
import { markedProject } from './support/ownFiles';

/** As 5CAM writes a solid picture: every pixel opaque. */
const encodeBc1 = (img: RgbaImage) => encodeBc1As(img, { alpha: 'ignore' });

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A picture-like fixture: smooth gradients, soft shapes, fine noise and a few hard edges. Opaque. */
function pictureFixture(width: number, height: number, seed = 1): RgbaImage {
  const rand = rng(seed);
  const data = new Uint8Array(width * height * 4);
  const blobs = Array.from({ length: 12 }, () => ({ x: rand() * width, y: rand() * height, r: 20 + rand() * width * 0.2, c: [rand() * 255, rand() * 255, rand() * 255] }));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = (x / width) * 180 + 30, g = (y / height) * 150 + 40, b = 120 + 60 * Math.sin(x / 37 + y / 53);
      for (const k of blobs) {
        const d = Math.hypot(x - k.x, y - k.y) / k.r;
        if (d < 1) {
          const w = 1 - d * d;
          r = r * (1 - w) + k.c[0]! * w; g = g * (1 - w) + k.c[1]! * w; b = b * (1 - w) + k.c[2]! * w;
        }
      }
      if ((x >> 6) % 5 === 0 && (y >> 6) % 3 === 0) { r = 250; g = 245; b = 230; } // hard-edged panels
      const n = (rand() - 0.5) * 10;
      const i = (y * width + x) * 4;
      data[i] = Math.max(0, Math.min(255, Math.round(r + n)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(g + n)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(b + n)));
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

/** The picture fixture with an alpha ramp, a cut-out disc and fully transparent corners. */
function alphaFixture(width: number, height: number): RgbaImage {
  const img = pictureFixture(width, height, 7);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const d = Math.hypot(x - width / 2, y - height / 2) / (Math.min(width, height) / 2);
      img.data[i + 3] = d > 1 ? 0 : d > 0.8 ? Math.round(((1 - d) / 0.2) * 255) : x < width / 4 ? Math.round((x / (width / 4)) * 255) : 255;
    }
  }
  return img;
}

function psnr(a: RgbaImage, b: RgbaImage, channels: number[]): number {
  let se = 0, n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (const c of channels) {
      const d = a.data[i + c]! - b.data[i + c]!;
      se += d * d;
      n++;
    }
  }
  const mse = se / n;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

/** PSNR of colour, counting only pixels with alpha above 0 (an invisible pixel's colour is never seen). */
function visiblePsnr(a: RgbaImage, b: RgbaImage): number {
  let se = 0, n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) { const d = a.data[i + c]! - b.data[i + c]!; se += d * d; n++; }
  }
  return 10 * Math.log10((255 * 255) / (se / n));
}

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------------------
// Encoder quality
// ---------------------------------------------------------------------------

describe('BC1 and BC3 round trips', () => {
  it('BC1 keeps a picture within the error bound (RGB PSNR above 36 dB)', () => {
    const img = pictureFixture(256, 192);
    const out = decodeBc1(encodeBc1(img), 256, 192);
    const p = psnr(img, out, [0, 1, 2]);
    expect(p).toBeGreaterThan(36);
    expect(out.data.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
  });

  it('BC3 keeps colour and alpha within the error bounds', () => {
    const img = alphaFixture(256, 192);
    const out = decodeBc3(encodeBc3(img), 256, 192);
    expect(visiblePsnr(img, out)).toBeGreaterThan(35);
    expect(psnr(img, out, [3])).toBeGreaterThan(44);
    // Fully transparent pixels keep alpha 0 exactly (the 6-value ramp has 0 and 255),
    // and fully opaque ones stay within one level.
    for (let i = 3; i < img.data.length; i += 4) {
      if (img.data[i] === 0) expect(out.data[i]).toBe(0);
      if (img.data[i] === 255) expect(out.data[i]).toBeGreaterThanOrEqual(254);
    }
  });

  it('a flat block comes back within one level (the 2/3 mix of two endpoints), and gradients stay smooth', () => {
    for (const colour of [[123, 45, 200], [37, 150, 201], [0, 0, 0], [255, 255, 255], [129, 1, 254]]) {
      const flat: RgbaImage = { width: 4, height: 4, data: new Uint8Array(64).map((_, i) => [...colour, 255][i % 4]!) };
      const back = decodeBc1(encodeBc1(flat), 4, 4);
      for (let i = 0; i < 64; i += 4) {
        for (let c = 0; c < 3; c++) expect(Math.abs(back.data[i + c]! - colour[c]!)).toBeLessThanOrEqual(1);
      }
    }
    const ramp: RgbaImage = { width: 64, height: 4, data: new Uint8Array(64 * 4 * 4) };
    for (let i = 0; i < 64 * 4; i++) { const v = Math.round(((i % 64) / 63) * 255); ramp.data.set([v, v, v, 255], i * 4); }
    expect(psnr(ramp, decodeBc1(encodeBc1(ramp), 64, 4), [0, 1, 2])).toBeGreaterThan(40);
  });

  it('two shades close together stay apart, and a dim gradient is smooth (dark skies, glows)', () => {
    const shades: RgbaImage = { width: 4, height: 4, data: new Uint8Array(64).map((_, i) => [i % 8 < 4 ? 120 : 126, 0, 0, 255][i % 4]!) };
    const back = decodeBc1(encodeBc1(shades), 4, 4);
    expect(back.data.reduce((sum, v, i) => sum + (v - shades.data[i]!) ** 2, 0)).toBeLessThan(20);
    const dim: RgbaImage = { width: 256, height: 256, data: new Uint8Array(256 * 256 * 4) };
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) dim.data.set([100 + (x >> 3), 90 + (y >> 4), 120 + ((x + y) >> 4), 255], (y * 256 + x) * 4);
    expect(psnr(dim, decodeBc1(encodeBc1(dim), 256, 256), [0, 1, 2])).toBeGreaterThan(50);
  });

  it('two saturated colours in one block stay two colours (red/green, red/blue, swapped channels)', () => {
    for (const [p, q] of [[[255, 0, 0], [0, 255, 0]], [[255, 0, 0], [0, 0, 255]], [[0, 255, 0], [0, 0, 255]], [[200, 30, 30], [30, 200, 30]]]) {
      const img: RgbaImage = { width: 4, height: 4, data: new Uint8Array(64) };
      for (let i = 0; i < 16; i++) img.data.set([...((i + (i >> 2)) % 2 ? p! : q!), 255], i * 4);
      for (const back of [decodeBc1(encodeBc1(img), 4, 4), decodeBc3(encodeBc3(img), 4, 4)]) {
        for (let i = 0; i < 64; i++) expect(Math.abs(back.data[i]! - img.data[i]!)).toBeLessThanOrEqual(4);
      }
    }
  });

  it('writes the bit layout the format defines (hand-computed block)', () => {
    // Left two columns pure white, right two pure black, opaque: endpoints 0xFFFF and 0x0000
    // (4-colour, c0 > c1), white = index 0, black = index 1; pixel 0 in the lowest two bits.
    const img: RgbaImage = { width: 4, height: 4, data: new Uint8Array(64) };
    for (let i = 0; i < 16; i++) img.data.set((i & 3) < 2 ? [255, 255, 255, 255] : [0, 0, 0, 255], i * 4);
    const row = 0b01010000; // pixels 3,2,1,0 = 1,1,0,0
    expect([...encodeBc1(img)]).toEqual([0xff, 0xff, 0x00, 0x00, row, row, row, row]);
    // BC3 alpha: pixel 0 alpha 0, the rest 255 -> 6-value ramp is not needed: a0 = 255, a1 = 0
    // (8-value), pixel 0 index 1, the others index 0; 3 bits a pixel, little-endian.
    for (let i = 0; i < 16; i++) img.data[i * 4 + 3] = i === 0 ? 0 : 255;
    const bc3 = encodeBc3(img);
    expect([...bc3.subarray(0, 8)]).toEqual([255, 0, 1, 0, 0, 0, 0, 0]);
    // Decoding hand-made bytes: a0 = 0, a1 = 255 is the 6-value ramp, index 7 = 255, index 6 = 0.
    const hand = new Uint8Array([0, 255, 0b11111110, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0, 0, 0]);
    const d = decodeBc3(hand, 4, 4);
    expect(d.data[3]).toBe(0); // pixel 0: index 6 -> 0
    expect(d.data[7]).toBe(255); // pixel 1: index 7 -> 255
  });

  it('handles sizes that are not multiples of 4 (edge pixels repeated, none read from outside)', () => {
    const img = pictureFixture(45, 23);
    expect(encodeBc1(img).length).toBe(12 * 6 * 8);
    expect(encodeBc3(img).length).toBe(12 * 6 * 16);
    expect(psnr(img, decodeBc1(encodeBc1(img), 45, 23), [0, 1, 2])).toBeGreaterThan(33);
  });

  it('refuses a malformed image or short block data', () => {
    expect(() => encodeBc1({ width: 4, height: 4, data: new Uint8Array(10) })).toThrow(/image data must be .* 4 x 4 x 4 bytes/);
    expect(() => encodeBc3({ width: 0, height: 4, data: new Uint8Array(0) })).toThrow(/width must be an integer from 1/);
    expect(() => decodeBc1(new Uint8Array(7), 4, 4)).toThrow(/are 8 bytes; got 7/);
    expect(() => decodeBc3(new Uint8Array(16), 8, 4)).toThrow(/are 32 bytes; got 16/);
  });
});

describe('endpoint order', () => {
  const words = (blocks: Uint8Array, stride: number, at: number) => {
    const out: { c0: number; c1: number; bits: number }[] = [];
    for (let o = at; o < blocks.length; o += stride) {
      out.push({ c0: blocks[o]! | (blocks[o + 1]! << 8), c1: blocks[o + 2]! | (blocks[o + 3]! << 8), bits: (blocks[o + 4]! | (blocks[o + 5]! << 8) | (blocks[o + 6]! << 16) | (blocks[o + 7]! << 24)) >>> 0 });
    }
    return out;
  };

  it('an opaque BC1 block is 4-colour (colour0 > colour1), or equal ends with every index 0', () => {
    const img = pictureFixture(64, 64, 3);
    // Add flat blocks, which quantize to equal ends.
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) img.data.set([10, 200, 30, 255], (y * 64 + x) * 4);
    for (const b of words(encodeBc1(img), 8, 0)) {
      if (b.c0 === b.c1) expect(b.bits).toBe(0);
      else expect(b.c0).toBeGreaterThan(b.c1);
    }
  });

  it("BC3's colour half is always written in 4-colour order", () => {
    for (const b of words(encodeBc3(alphaFixture(64, 64)), 16, 8)) {
      if (b.c0 === b.c1) expect(b.bits).toBe(0);
      else expect(b.c0).toBeGreaterThan(b.c1);
    }
  });
});

// ---------------------------------------------------------------------------
// DDS header
// ---------------------------------------------------------------------------

/**
 * The first 128 bytes of the game's own `dom_clinton_alderdice.dds` (1024x768
 * DXT1, 393,344 bytes, in Resource/DX9/SteamPunkTextures.fpk).
 * Only the header: no picture data. Flags 0x1007 and pitch 0, as 4,297 of the
 * game's 4,338 DXT files have. Its unused words hold its converter's name
 * ("FTXTInterface Compressed" in dwReserved1, "COLOR" across dwCaps3 to
 * dwReserved2); 5CAM leaves them zero.
 */
const GAME_DOM_HEADER =
  '444453207c000000071000000003000000040000000000000000000000000000' +
  '46545854496e7465726661636520436f6d707265737365640000000000000000' +
  '0000000000000000000000002000000004000000445854310000000000000000' +
  '0000000000000000000000000010000000000000434f4c4f5200000000000000';

/**
 * A header with the words the format leaves unused zeroed: dwReserved1, and
 * dwCaps3, dwCaps4 and dwReserved2 (the game's file has "COLOR" across them).
 */
function withoutReserved(hex: string): string {
  const b = Buffer.from(hex, 'hex');
  b.fill(0, 32, 76);
  b.fill(0, 116, 128);
  return b.toString('hex');
}

describe('compressed DDS header', () => {
  it("is the game's own Dawn of Man header, byte for byte outside the reserved words", () => {
    const file = encodeDdsCompressed(pictureFixture(1024, 768), 'BC1');
    expect(file.length).toBe(393344);
    const ours = Buffer.from(file.subarray(0, 128)).toString('hex');
    expect(ours).toBe(withoutReserved(GAME_DOM_HEADER));
  });

  it('follows the DDS documentation for a DXT5 picture with no mipmaps (linear size left out, as the game does)', () => {
    const h = readDdsHeader(encodeDdsCompressed(pictureFixture(360, 412), 'BC3'));
    expect(h).toEqual({
      width: 360,
      height: 412,
      flags: 0x1 | 0x2 | 0x4 | 0x1000, // CAPS | HEIGHT | WIDTH | PIXELFORMAT
      pitchOrLinearSize: 0,
      mipMapCount: 0,
      pixelFormatFlags: 0x4, // FOURCC
      fourCC: 'DXT5',
      rgbBitCount: 0,
      caps: 0x1000, // TEXTURE
      caps2: 0,
    });
  });

  it('decodeDds reads back DXT1, DXT5 and the uncompressed files 5CAM writes', () => {
    const img = alphaFixture(32, 32);
    const exact = decodeDds(encodeArt(img, 'icon', 'compressed'));
    expect(exact.data).toEqual(img.data);
    const dxt5 = encodeArt(img, 'map', undefined);
    expect(readDdsHeader(dxt5).fourCC).toBe('DXT5');
    expect(decodeDds(dxt5).data).toEqual(decodeBc3(dxt5.subarray(128), 32, 32).data);
    const opaque = pictureFixture(32, 32);
    const dxt1 = encodeArt(opaque, 'map', undefined);
    expect(readDdsHeader(dxt1).fourCC).toBe('DXT1');
    expect(decodeDds(dxt1).data).toEqual(decodeBc1(dxt1.subarray(128), 32, 32).data);
    expect(() => decodeDds(dxt1.subarray(0, 200))).toThrow(/are 512 bytes; got 72/);
    // A game file may hold smaller copies after the picture (CityIcon128.dds does): only the picture is read.
    for (const file of [dxt1, dxt5]) expect(decodeDds(Buffer.concat([file, new Uint8Array(100).fill(7)])).data).toEqual(decodeDds(file).data);
    expect(() => readDdsHeader(new Uint8Array(128))).toThrow(/not a DDS file/);
  });
});

// ---------------------------------------------------------------------------
// The game's own files (CIV5_GAME_DIR names the Civ V folder; skipped when unset or not there)
// ---------------------------------------------------------------------------

const GAME = process.env.CIV5_GAME_DIR ?? '';
const CITY_ICON = `${GAME}/Assets/UI/Art/Icons/CityIcon128.dds`;
const LOADING = `${GAME}/Assets/DLC/Expansion2/UI/Art/LoadingImages/Loading_zh_Hant_HK.dds`;

describe.skipIf(!GAME || !existsSync(CITY_ICON))("against the game's own files", () => {
  it('decodes the game\'s own DXT5 CityIcon128.dds; re-encoding its pixels loses little', () => {
    const bytes = new Uint8Array(readFileSync(CITY_ICON));
    const game = decodeDds(bytes);
    expect(game.width).toBe(128);
    const again = decodeBc3(encodeBc3(game), 128, 128);
    expect(psnr(game, again, [3])).toBeGreaterThan(40);
    expect(visiblePsnr(game, again)).toBeGreaterThan(38);
  });

  it.skipIf(!existsSync(LOADING))('a real full-screen picture (an uncompressed 1920x1200 loading screen) keeps above 33 dB as DXT1', () => {
    const real = decodeDds(new Uint8Array(readFileSync(LOADING)));
    const crop: RgbaImage = { width: 1600, height: 900, data: new Uint8Array(1600 * 900 * 4) };
    for (let y = 0; y < 900; y++) crop.data.set(real.data.subarray((y + 150) * 1920 * 4 + 160 * 4, (y + 150) * 1920 * 4 + 1760 * 4), y * 1600 * 4);
    for (let i = 3; i < crop.data.length; i += 4) crop.data[i] = 255;
    const t = performance.now();
    const blocks = encodeBc1(crop);
    const ms = performance.now() - t;
    const p = psnr(crop, decodeBc1(blocks, 1600, 900), [0, 1, 2]);
    console.log(`real 1600x900 picture: DXT1 ${ms.toFixed(0)} ms, RGB PSNR ${p.toFixed(2)} dB`);
    expect(p).toBeGreaterThan(33);
  });
});

// ---------------------------------------------------------------------------
// Determinism and speed
// ---------------------------------------------------------------------------

describe('determinism and speed', () => {
  it('gives the same bytes every time (pinned)', () => {
    const img = alphaFixture(96, 64);
    const a = encodeDdsCompressed(img, 'BC3');
    const b = encodeDdsCompressed(alphaFixture(96, 64), 'BC3');
    expect(sha(a)).toBe(sha(b));
    const c = encodeDdsCompressed(pictureFixture(96, 64), 'BC1');
    expect(sha(c)).toBe(sha(encodeDdsCompressed(pictureFixture(96, 64), 'BC1')));
    // Pinned: a change to the encoder's output shows here, to be explained in the CHANGELOG.
    expect({ bc3: sha(a).slice(0, 16), bc1: sha(c).slice(0, 16) }).toMatchInlineSnapshot(`
      {
        "bc1": "39f16530dbe91b2f",
        "bc3": "eaef7e10008cfcc1",
      }
    `);
  });

  it('encodes a 1600x900 picture in a moment', () => {
    const img = alphaFixture(1600, 900);
    // The work it takes this process, the least of three: other programs may keep the computer busy.
    const work = (encode: () => unknown) => Math.min(...[1, 2, 3].map(() => {
      const from = process.cpuUsage();
      encode();
      return process.cpuUsage(from).user / 1000;
    }));
    const [bc1, bc3] = [work(() => encodeBc1(img)), work(() => encodeBc3(img))];
    console.log(`1600x900: BC1 ${bc1.toFixed(0)} ms, BC3 ${bc3.toFixed(0)} ms`);
    expect(bc1).toBeLessThan(4000);
    expect(bc3).toBeLessThan(4000);
  });
});

// ---------------------------------------------------------------------------
// Per-kind format, export, project setting
// ---------------------------------------------------------------------------

describe('which format each kind of art gets', () => {
  const opaque = pictureFixture(1024, 768);
  const cutOut = alphaFixture(360, 412);
  it('icons are always uncompressed, as all the game’s icon atlases are', () => {
    expect(chooseArtEncoding(pictureFixture(256, 256), 'icon', 'compressed')).toBe('A8R8G8B8');
    expect(chooseArtEncoding(pictureFixture(45, 45), 'icon', undefined)).toBe('A8R8G8B8');
  });
  it('pictures: DXT1 when opaque, DXT5 with transparency, uncompressed when exact colours are asked for', () => {
    expect(chooseArtEncoding(opaque, 'map', undefined)).toBe('DXT1');
    expect(chooseArtEncoding(cutOut, 'map', 'compressed')).toBe('DXT5');
    expect(chooseArtEncoding(opaque, 'map', 'exact')).toBe('A8R8G8B8');
  });
  it('a picture whose sides are not multiples of 4 stays uncompressed (no game DXT file has one)', () => {
    expect(chooseArtEncoding(pictureFixture(971, 565), 'map', 'compressed')).toBe('A8R8G8B8');
  });
  it('every picture size the generators ask for is a multiple of 4, so it can be compressed', () => {
    // One project per generator that makes a picture (an image job). Add a project here for each new one
    // (a Great Work painting, a leader still, a wonder or map picture): its sizes are then checked too.
    const paintings = ([[1200, 1600], [1000, 800], [3000, 1000], [301, 401], [333, 1999]] as const).map(([w, h]) => ({ w, h }));
    const pictureProjects: { what: string; make: () => ModProject; kinds: string[]; imported?: { w: number; h: number } }[] = [
      { what: 'Dawn of Man', make: () => civWithPictures(), kinds: ['dawnOfMan'] },
      { what: 'leader still and map picture', make: () => civWithAllPictures(), kinds: ['dawnOfMan', 'map', 'leaderScene'] },
      { what: 'a new wonder and a change to a game wonder', make: () => wonders(), kinds: ['wonderSplash', 'wonderSplash'] },
      ...paintings.map(({ w, h }) => ({ what: `painting ${w}x${h}`, make: () => paintingProject(w, h), kinds: ['painting'], imported: { w, h } })),
    ];
    for (const { what, make, kinds, imported } of pictureProjects) {
      const jobs = generateMod(make()).imageJobs;
      expect(jobs.map((j) => j.kind), what).toEqual(kinds);
      for (const job of jobs) {
        expect([job.width % 4, job.height % 4], `${what}: ${job.width}x${job.height}`).toEqual([0, 0]);
        // The game's own size for its kind (art/pictures.ts): leader 1600x900, wonder 972x568, map 360x412; a painting's
        // its own shape, 576 high or 976 wide (pictureSize).
        const size = imported ? pictureSize(job.kind, imported.w, imported.h) : PICTURES[job.kind];
        expect([job.width, job.height], what).toEqual([size.width, size.height]);
      }
    }
    expect([PICTURES.leaderScene, PICTURES.wonderSplash, PICTURES.map].map((p) => `${p.width}x${p.height}`)).toEqual(['1600x900', '972x568', '360x412']);
    // A Great Work painting's size (576 high): the game's own.
    for (const [w, h] of [[976, 576]] as const) expect([w % 4, h % 4]).toEqual([0, 0]);
  });
});

function png(width: number, height: number, seed: number): Buffer {
  const img = pictureFixture(width, height, seed);
  const p = new PNG({ width, height });
  p.data.set(img.data);
  return PNG.sync.write(p);
}

/** A project with one painting whose imported picture is w x h. */
function paintingProject(width: number, height: number): ModProject {
  const project = markedProject('Paintings', 'A');
  const g = newGreatWork('Fen at Dusk');
  g.columns = { ...g.columns, GreatWorkClassType: 'GREAT_WORK_ART' };
  g.assets = { image: 'img1' };
  project.components.push(g);
  project.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 'fen.png', width, height });
  return project;
}

function civWithPictures(pictureFiles?: 'compressed' | 'exact'): ModProject {
  const project = markedProject('Pictures', 'A');
  if (pictureFiles) project.properties.pictureFiles = pictureFiles;
  const civ = newCivilization('Foo');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Town']) };
  project.components.push(civ);
  for (const [id, place] of [['icon', 'icon'], ['dom', 'dawnOfMan']] as const) {
    project.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: id === 'dom' ? 1024 : 256, height: id === 'dom' ? 768 : 256 });
    if (isNew(civ, 'civilization')) civ.assets = { ...civ.assets, [place]: id };
  }
  return project;
}

/** The civilization above with its own map picture and leader still too. */
function civWithAllPictures(pictureFiles?: 'compressed' | 'exact'): ModProject {
  const project = civWithPictures(pictureFiles);
  const civ = project.components[0]!;
  for (const [id, w, h] of [['map', 360, 412], ['scene', 1600, 900]] as const) project.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: w, height: h });
  if (isNew(civ, 'civilization')) {
    civ.assets = { ...civ.assets, map: 'map' };
    civ.ext.leader.assets = { ...civ.ext.leader.assets, scene: 'scene' };
  }
  return project;
}

/** A new world wonder and a change to a game wonder, each with its own picture. */
function wonders(): ModProject {
  const project = markedProject('Wonders', 'A');
  project.assets.push({ id: 'splash', fileName: 'splash.png', originalName: 'splash.png', width: 972, height: 568 });
  const b = newBuilding('Tower');
  b.row = { new: 'BUILDING_COLOSSUS' };
  b.ext.availability = { mode: 'wonder' };
  b.assets = { wonderSplash: 'splash' };
  const t = newTweak('Pyramids');
  t.area = 'building';
  t.row = { existing: 'BUILDING_PYRAMID' };
  t.assets = { wonderSplash: 'splash' };
  project.components.push(b, t);
  return project;
}

describe('export', () => {
  const assets = { icon: png(256, 256, 11), dom: png(1024, 768, 12) } as Record<string, Buffer>;
  const read = (id: string) => assets[id]!;
  const artBytes = (p: ModProject) =>
    buildMod(p, read).files.filter((f) => f.path.startsWith('Art/')).reduce((n, f) => n + (f.content as Uint8Array).length, 0);

  it('writes the Dawn of Man picture as DXT1 by default, and icons uncompressed', () => {
    const result = buildMod(civWithPictures(), read);
    const dom = result.files.find((f) => f.path.startsWith('Art/FC_AB12CD34_DOM_'))!.content as Uint8Array;
    expect(readDdsHeader(dom).fourCC).toBe('DXT1');
    expect(dom.length).toBe(128 + 1024 * 768 / 2);
    const icon = result.files.find((f) => f.path === 'Art/FC_AB12CD34_CivFoo_256.dds')!.content as Uint8Array;
    expect(readDdsHeader(icon).fourCC).toBe('');
    expect(icon.length).toBe(128 + 256 * 256 * 4);
    // The .modinfo checksums the compressed bytes.
    const md5 = createHash('md5').update(dom).digest('hex').toUpperCase();
    expect(result.files.find((f) => f.path === result.modinfoFileName)!.content as string).toContain(`md5="${md5}"`);
  });

  it('"exact colours" writes the picture uncompressed; the art shrinks by the picture alone', () => {
    const exact = buildMod(civWithPictures('exact'), read).files.find((f) => f.path.startsWith('Art/FC_AB12CD34_DOM_'))!.content as Uint8Array;
    expect(readDdsHeader(exact).fourCC).toBe('');
    expect(exact.length).toBe(3145856); // the size of the game's own uncompressed dom_catherine.dds
    const before = artBytes(civWithPictures('exact'));
    const after = artBytes(civWithPictures());
    console.log(`civilization with icon and Dawn of Man: art ${before} bytes uncompressed, ${after} bytes with DXT1`);
    expect(before - after).toBe(3145856 - (128 + 393216));
  });

  it('every picture kind at its size and format: leader still DXT1, map DXT5 (its frame), wonder DXT1; exact colours uncompressed', () => {
    const all = { ...assets, map: png(360, 412, 13), scene: png(1600, 900, 14), splash: png(972, 568, 15) } as Record<string, Buffer>;
    const files = (p: ModProject) => buildMod(p, (id) => all[id]!).files;
    const header = (p: ModProject, prefix: string) => {
      const f = files(p).find((x) => x.path.startsWith(prefix) && x.path.endsWith('.dds'))!;
      const h = readDdsHeader(f.content as Uint8Array);
      return [h.width, h.height, h.fourCC, (f.content as Uint8Array).length];
    };
    expect(header(civWithAllPictures(), 'Art/FC_AB12CD34_LeaderScene_')).toEqual([1600, 900, 'DXT1', 128 + 1600 * 900 / 2]);
    expect(header(civWithAllPictures(), 'Art/FC_AB12CD34_Map_')).toEqual([360, 412, 'DXT5', 128 + 360 * 412]);
    expect(header(wonders(), 'Art/FC_AB12CD34_WonderSplash_Building')).toEqual([972, 568, 'DXT1', 128 + 972 * 568 / 2]);
    expect(header(wonders(), 'Art/FC_AB12CD34_WonderSplashTweak')).toEqual([972, 568, 'DXT1', 128 + 972 * 568 / 2]);
    expect(header(civWithAllPictures('exact'), 'Art/FC_AB12CD34_LeaderScene_')).toEqual([1600, 900, '', 128 + 1600 * 900 * 4]);
    expect(header(civWithAllPictures('exact'), 'Art/FC_AB12CD34_Map_')).toEqual([360, 412, '', 128 + 360 * 412 * 4]);
  }, 300_000);

  it('the decoded Dawn of Man picture stays close to the imported one', () => {
    const dom = buildMod(civWithPictures(), read).files.find((f) => f.path.startsWith('Art/FC_AB12CD34_DOM_'))!.content as Uint8Array;
    const original = pictureFixture(1024, 768, 12);
    expect(psnr(original, decodeDds(dom), [0, 1, 2])).toBeGreaterThan(36);
  });

  it('a project file with an unknown picture setting is refused as corrupt', () => {
    const json = JSON.parse(JSON.stringify(markedProject('X', 'A')));
    json.properties.pictureFiles = 'tiny';
    expect(() => loadProject(json)).toThrow(/pictureFiles/);
  });
});
