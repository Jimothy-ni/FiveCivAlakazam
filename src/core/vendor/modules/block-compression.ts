/**
 * BC1/BC3 block compression: a general-purpose module, with none of 5CAM's own rules in it. Compress an RGBA
 * picture to BC1 or BC3 blocks, read such blocks back, and write them as a DDS file, in a browser or Node with no
 * image library.
 */

import type { RgbaImage, RgbaPixels } from "./image.js";
import { shownValue } from "./ts-utils.js";

export type BlockFormat = "BC1" | "BC3";

export type Bc1Alpha = "ignore" | "cutout";
export type BlockDdsOptions =
  | { readonly format: "BC1"; readonly alpha: Bc1Alpha; readonly linearSize: boolean }
  | { readonly format: "BC3"; readonly linearSize: boolean };

export type BlockCompressionErrorCode = "bad-image" | "bad-option" | "bad-blocks";

export class BlockCompressionError extends Error {
  readonly code: BlockCompressionErrorCode;
  readonly field: string;
  constructor(code: BlockCompressionErrorCode, field: string, message: string) {
    super(message);
    this.name = "BlockCompressionError";
    this.code = code;
    this.field = field;
  }
}

const BYTES_PER_BLOCK: Readonly<Record<BlockFormat, number>> = { BC1: 8, BC3: 16 };

// ------------------------------------------------------------------ checks

/** Width, height and linear size are 32-bit fields of a DDS header. */
const MAX_U32 = 0xffffffff;

function checkSides(width: unknown, height: unknown): void {
  if (!Number.isSafeInteger(width) || (width as number) < 1 || (width as number) > MAX_U32) {
    throw new BlockCompressionError("bad-image", "width", `width must be an integer from 1 to ${MAX_U32}, not ${shownValue(width)}`);
  }
  if (!Number.isSafeInteger(height) || (height as number) < 1 || (height as number) > MAX_U32) {
    throw new BlockCompressionError("bad-image", "height", `height must be an integer from 1 to ${MAX_U32}, not ${shownValue(height)}`);
  }
}

/** The image's three fields, each read once here, so a getter cannot pass the check and then change. */
interface CheckedPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}

function checkImage(image: unknown): CheckedPixels {
  if (typeof image !== "object" || image === null) throw new BlockCompressionError("bad-image", "image", "image must be { width, height, data }");
  const { width, height, data } = image as RgbaPixels;
  checkSides(width, height);
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray) || data.length !== width * height * 4) {
    throw new BlockCompressionError("bad-image", "image", `image data must be a Uint8Array or Uint8ClampedArray of ${width} x ${height} x 4 bytes`);
  }
  return { width, height, data };
}

function checkFormat(format: unknown): BlockFormat {
  if (format !== "BC1" && format !== "BC3") throw new BlockCompressionError("bad-option", "format", `format must be "BC1" or "BC3", not ${shownValue(format)}`);
  return format;
}

function checkKeys(options: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new BlockCompressionError("bad-option", "options", `options must be an object { ${allowed.join(", ")} }`);
  }
  for (const key of Object.keys(options)) {
    if (!allowed.includes(key)) throw new BlockCompressionError("bad-option", key, `unknown option ${JSON.stringify(key)}`);
  }
  return { ...options }; // own options only, each read once
}

function checkAlpha(alpha: unknown): Bc1Alpha {
  if (alpha !== "ignore" && alpha !== "cutout") throw new BlockCompressionError("bad-option", "alpha", `alpha must be "ignore" or "cutout", not ${shownValue(alpha)}`);
  return alpha;
}

/** Bytes of the blocks of a width x height top level. */
export function blockBytes(format: BlockFormat, width: number, height: number): number {
  const f = checkFormat(format);
  checkSides(width, height);
  return Math.ceil(width / 4) * Math.ceil(height / 4) * BYTES_PER_BLOCK[f];
}

// ------------------------------------------------------------------ 5:6:5 colour

const to5 = (v: number): number => Math.min(31, Math.max(0, Math.round((v * 31) / 255)));
const to6 = (v: number): number => Math.min(63, Math.max(0, Math.round((v * 63) / 255)));
const pack565 = (r: number, g: number, b: number): number => (to5(r) << 11) | (to6(g) << 5) | to5(b);
const widen5 = (q: number): number => (q << 3) | (q >> 2);
const widen6 = (q: number): number => (q << 2) | (q >> 4);

/** The four RGB entries (12 numbers) of a colour block's palette. */
function colourPalette(c0: number, c1: number, four: boolean, pal: Int32Array): void {
  const r0 = widen5(c0 >> 11), g0 = widen6((c0 >> 5) & 63), b0 = widen5(c0 & 31);
  const r1 = widen5(c1 >> 11), g1 = widen6((c1 >> 5) & 63), b1 = widen5(c1 & 31);
  pal[0] = r0;
  pal[1] = g0;
  pal[2] = b0;
  pal[3] = r1;
  pal[4] = g1;
  pal[5] = b1;
  if (four) {
    pal[6] = Math.floor((2 * r0 + r1 + 1) / 3);
    pal[7] = Math.floor((2 * g0 + g1 + 1) / 3);
    pal[8] = Math.floor((2 * b0 + b1 + 1) / 3);
    pal[9] = Math.floor((r0 + 2 * r1 + 1) / 3);
    pal[10] = Math.floor((g0 + 2 * g1 + 1) / 3);
    pal[11] = Math.floor((b0 + 2 * b1 + 1) / 3);
  } else {
    pal[6] = (r0 + r1 + 1) >> 1;
    pal[7] = (g0 + g1 + 1) >> 1;
    pal[8] = (b0 + b1 + 1) >> 1;
    pal[9] = 0;
    pal[10] = 0;
    pal[11] = 0;
  }
}

/** The weight of colour0 for each index, four-colour and three-colour. */
const WEIGHT4 = [1, 0, 2 / 3, 1 / 3];
const WEIGHT3 = [1, 0, 1 / 2, 0];

/** For each 8-bit value, the [high, low] endpoint pair whose 2/3 mix is nearest it. Built once. */
let mixTables: { five: Uint8Array; six: Uint8Array } | undefined;

function mixTable(bits: 5 | 6): Uint8Array {
  const levels = 1 << bits;
  const widen = bits === 5 ? widen5 : widen6;
  const table = new Uint8Array(512);
  for (let v = 0; v < 256; v++) {
    let best = Infinity;
    for (let hi = 0; hi < levels; hi++) {
      for (let lo = 0; lo < levels; lo++) {
        const e = Math.abs(Math.floor((2 * widen(hi) + widen(lo) + 1) / 3) - v);
        if (e < best) {
          best = e;
          table[v * 2] = hi;
          table[v * 2 + 1] = lo;
        }
      }
    }
  }
  return table;
}

/** Per-call scratch, so no state survives a call and calls never share buffers. */
class Scratch {
  readonly px = new Uint8Array(64);
  readonly filled = new Uint8Array(64);
  readonly pal = new Int32Array(12);
  readonly idx = new Uint8Array(16);
  readonly best = new Uint8Array(16);
  readonly fit = new Uint8Array(16);
  readonly clear = new Uint8Array(16);
  readonly ends = new Float64Array(6);
  readonly apal = new Int32Array(8);
  readonly aidx = new Uint8Array(16);
  readonly abest = new Uint8Array(16);
  readonly mids = new Uint8Array(16);
}

/** Indices for the block against (c0, c1), and the squared error over the fitted pixels. */
function assign(s: Scratch, px: Uint8Array, c0: number, c1: number, four: boolean, idx: Uint8Array): number {
  colourPalette(c0, c1, four, s.pal);
  const usable = four ? 4 : 3;
  let err = 0;
  for (let i = 0; i < 16; i++) {
    if (s.clear[i]) {
      idx[i] = 3;
      continue;
    }
    let best = 0, bestD = Infinity;
    for (let k = 0; k < usable; k++) {
      const dr = px[i * 4]! - s.pal[k * 3]!, dg = px[i * 4 + 1]! - s.pal[k * 3 + 1]!, db = px[i * 4 + 2]! - s.pal[k * 3 + 2]!;
      const d = dr * dr + dg * dg + db * db;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    idx[i] = best;
    if (s.fit[i]) err += bestD;
  }
  return err;
}

/** Bit offsets of red, green and blue in a 5:6:5 word. */
const SHIFT = [11, 5, 0];

/**
 * Whether two 5:6:5 endpoints are within 2 levels on red and blue and 4 on green: a low-contrast
 * block, where the endpoints round together and the least-squares solve is singular or stuck.
 */
function nearlyEqual(c0: number, c1: number): boolean {
  return Math.abs((c0 >> 11) - (c1 >> 11)) <= 2 && Math.abs(((c0 >> 5) & 63) - ((c1 >> 5) & 63)) <= 4 && Math.abs((c0 & 31) - (c1 & 31)) <= 2;
}

/** The squared error of (c0, c1) over the fitted pixels, stopping once it reaches `limit`. */
function errorBelow(s: Scratch, px: Uint8Array, c0: number, c1: number, four: boolean, limit: number): number {
  colourPalette(c0, c1, four, s.pal);
  const usable = four ? 4 : 3;
  const pal = s.pal;
  let err = 0;
  for (let i = 0; i < 16; i++) {
    if (!s.fit[i]) continue;
    const r = px[i * 4]!, g = px[i * 4 + 1]!, b = px[i * 4 + 2]!;
    let bestD = Infinity;
    for (let k = 0; k < usable; k++) {
      const dr = r - pal[k * 3]!, dg = g - pal[k * 3 + 1]!, db = b - pal[k * 3 + 2]!;
      const d = dr * dr + dg * dg + db * db;
      if (d < bestD) bestD = d;
    }
    err += bestD;
    if (err >= limit) return err;
  }
  return err;
}

/** Least-squares endpoints for fixed indices into `s.ends`; false when singular. */
function solveEndpoints(s: Scratch, px: Uint8Array, idx: Uint8Array, four: boolean): boolean {
  const weight = four ? WEIGHT4 : WEIGHT3;
  let aa = 0, bb = 0, ab = 0;
  let ar = 0, ag = 0, ab_ = 0, br = 0, bg = 0, bb_ = 0;
  for (let i = 0; i < 16; i++) {
    if (!s.fit[i]) continue;
    const a = weight[idx[i]!]!, b = 1 - a;
    const r = px[i * 4]!, g = px[i * 4 + 1]!, bl = px[i * 4 + 2]!;
    aa += a * a;
    bb += b * b;
    ab += a * b;
    ar += a * r;
    ag += a * g;
    ab_ += a * bl;
    br += b * r;
    bg += b * g;
    bb_ += b * bl;
  }
  const det = aa * bb - ab * ab;
  if (Math.abs(det) < 1e-9) return false;
  s.ends[0] = (ar * bb - br * ab) / det;
  s.ends[1] = (ag * bb - bg * ab) / det;
  s.ends[2] = (ab_ * bb - bb_ * ab) / det;
  s.ends[3] = (br * aa - ar * ab) / det;
  s.ends[4] = (bg * aa - ag * ab) / det;
  s.ends[5] = (bb_ * aa - ab_ * ab) / det;
  return true;
}

function isFlat(s: Scratch, px: Uint8Array): boolean {
  let first = -1;
  for (let i = 0; i < 16; i++) {
    if (!s.fit[i]) continue;
    if (first < 0) first = i;
    else if (px[i * 4] !== px[first * 4] || px[i * 4 + 1] !== px[first * 4 + 1] || px[i * 4 + 2] !== px[first * 4 + 2]) return false;
  }
  return true;
}

/** One 8-byte colour block of `px` at out[o]. `cutout`: alpha < 128 is BC1's transparent black. */
function encodeColour(s: Scratch, px: Uint8Array, out: Uint8Array, o: number, cutout: boolean): void {
  let anyClear = false;
  let count = 0;
  for (let i = 0; i < 16; i++) {
    const clear = cutout && px[i * 4 + 3]! < 128;
    s.clear[i] = clear ? 1 : 0;
    s.fit[i] = clear ? 0 : 1;
    anyClear ||= clear;
    if (!clear) count++;
  }
  if (count === 0) {
    // Every pixel clear: a three-colour block (equal endpoints), every index 3.
    out.fill(0, o, o + 4);
    out.fill(0xff, o + 4, o + 8);
    return;
  }
  const four = !anyClear;

  // Mean and covariance of the fitted pixels.
  let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < 16; i++) {
    if (!s.fit[i]) continue;
    sr += px[i * 4]!;
    sg += px[i * 4 + 1]!;
    sb += px[i * 4 + 2]!;
  }
  const mr = sr / count, mg = sg / count, mb = sb / count;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bbv = 0;
  for (let i = 0; i < 16; i++) {
    if (!s.fit[i]) continue;
    const r = px[i * 4]! - mr, g = px[i * 4 + 1]! - mg, b = px[i * 4 + 2]! - mb;
    rr += r * r;
    rg += r * g;
    rb += r * b;
    gg += g * g;
    gb += g * b;
    bbv += b * b;
  }
  // Power iteration on the matrix itself: squared four times, its largest column lies along the
  // axis of largest variance. (A vector started from one row stays on a smaller axis when that row
  // lies on it; one started from the diagonal is zero when dr^3 + dg^3 + db^3 = 0.)
  for (let it = 0; it < 4; it++) {
    const top = Math.max(rr, gg, bbv); // no entry off the diagonal is larger
    if (top === 0) break;
    rr /= top;
    rg /= top;
    rb /= top;
    gg /= top;
    gb /= top;
    bbv /= top;
    const nrr = rr * rr + rg * rg + rb * rb, nrg = rr * rg + rg * gg + rb * gb, nrb = rr * rb + rg * gb + rb * bbv;
    const ngg = rg * rg + gg * gg + gb * gb, ngb = rg * rb + gg * gb + gb * bbv, nbb = rb * rb + gb * gb + bbv * bbv;
    rr = nrr;
    rg = nrg;
    rb = nrb;
    gg = ngg;
    gb = ngb;
    bbv = nbb;
  }
  let vr = rr, vg = rg, vb = rb; // of a positive matrix, the largest diagonal entry marks the largest column
  if (gg > vr) {
    vr = rg;
    vg = gg;
    vb = gb;
  }
  if (bbv > Math.max(rr, gg)) {
    vr = rb;
    vg = gb;
    vb = bbv;
  }
  if (vr === 0 && vg === 0 && vb === 0) vr = vg = vb = 1;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 16; i++) {
    if (!s.fit[i]) continue;
    const t = (px[i * 4]! - mr) * vr + (px[i * 4 + 1]! - mg) * vg + (px[i * 4 + 2]! - mb) * vb;
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  const vv = vr * vr + vg * vg + vb * vb || 1;
  lo /= vv;
  hi /= vv;
  let c0 = pack565(mr + vr * hi, mg + vg * hi, mb + vb * hi);
  let c1 = pack565(mr + vr * lo, mg + vg * lo, mb + vb * lo);

  let bestErr = assign(s, px, c0, c1, four && c0 !== c1, s.idx);
  let best0 = c0, best1 = c1;
  s.best.set(s.idx);

  // A flat block: the 2/3 mix of two endpoints often lands nearer than one 5:6:5 colour.
  if (four && bestErr > 0 && isFlat(s, px)) {
    mixTables ??= { five: mixTable(5), six: mixTable(6) };
    const { five, six } = mixTables;
    let f = 0;
    while (!s.fit[f]) f++;
    const r = px[f * 4]!, g = px[f * 4 + 1]!, b = px[f * 4 + 2]!;
    const m0 = (five[r * 2]! << 11) | (six[g * 2]! << 5) | five[b * 2]!;
    const m1 = (five[r * 2 + 1]! << 11) | (six[g * 2 + 1]! << 5) | five[b * 2 + 1]!;
    if (m0 !== m1) {
      const err = assign(s, px, m0, m1, true, s.idx);
      if (err < bestErr) {
        bestErr = err;
        best0 = m0;
        best1 = m1;
        s.best.set(s.idx);
      }
    }
  }
  for (let round = 0; round < 2 && bestErr > 0; round++) {
    if (!solveEndpoints(s, px, s.best, four && best0 !== best1)) break;
    c0 = pack565(s.ends[0]!, s.ends[1]!, s.ends[2]!);
    c1 = pack565(s.ends[3]!, s.ends[4]!, s.ends[5]!);
    if (c0 === best0 && c1 === best1) break;
    const err = assign(s, px, c0, c1, four && c0 !== c1, s.idx);
    if (!(err < bestErr)) break;
    bestErr = err;
    best0 = c0;
    best1 = c1;
    s.best.set(s.idx);
  }

  // Low-contrast blocks: endpoints that round to (nearly) the same 5:6:5 colour leave the
  // least-squares solve singular or stuck; nudge each endpoint channel while the error falls.
  if (bestErr > 0 && nearlyEqual(best0, best1)) {
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      let any = false;
      for (let ch = 0; ch < 6; ch++) {
        const shift = SHIFT[ch % 3]!, max = ch % 3 === 1 ? 63 : 31;
        for (let d = -1; d <= 1; d += 2) {
          const word = ch < 3 ? best0 : best1;
          const level = ((word >> shift) & max) + d;
          if (level < 0 || level > max) continue;
          const next = (word & ~(max << shift)) | (level << shift);
          const n0 = ch < 3 ? next : best0, n1 = ch < 3 ? best1 : next;
          const err = errorBelow(s, px, n0, n1, four && n0 !== n1, bestErr);
          if (err < bestErr) {
            bestErr = err;
            best0 = n0;
            best1 = n1;
            any = moved = true;
          }
        }
      }
      if (!any || bestErr === 0) break;
    }
    if (moved) assign(s, px, best0, best1, four && best0 !== best1, s.best);
  }

  // Order the endpoints for the mode a decoder will read, remapping the indices.
  c0 = best0;
  c1 = best1;
  const idx = s.best;
  if (four) {
    if (c0 === c1) idx.fill(0); // read as three-colour: index 0 is c0, and no index may be 3
    else if (c0 < c1) {
      [c0, c1] = [c1, c0];
      for (let i = 0; i < 16; i++) idx[i] = idx[i]! ^ 1; // 0<->1 and 2<->3
    }
  } else if (c0 > c1) {
    [c0, c1] = [c1, c0];
    for (let i = 0; i < 16; i++) if (idx[i]! < 2) idx[i] = idx[i]! ^ 1; // 0<->1; the midpoint and clear stay
  }
  out[o] = c0 & 0xff;
  out[o + 1] = c0 >> 8;
  out[o + 2] = c1 & 0xff;
  out[o + 3] = c1 >> 8;
  let bits = 0;
  for (let i = 15; i >= 0; i--) bits = ((bits << 2) | idx[i]!) >>> 0;
  out[o + 4] = bits & 0xff;
  out[o + 5] = (bits >>> 8) & 0xff;
  out[o + 6] = (bits >>> 16) & 0xff;
  out[o + 7] = bits >>> 24;
}

// ------------------------------------------------------------------ BC3 alpha

function alphaPalette(a0: number, a1: number, pal: Int32Array): void {
  pal[0] = a0;
  pal[1] = a1;
  if (a0 > a1) {
    for (let i = 1; i <= 6; i++) pal[i + 1] = Math.floor(((7 - i) * a0 + i * a1 + 3) / 7);
  } else {
    for (let i = 1; i <= 4; i++) pal[i + 1] = Math.floor(((5 - i) * a0 + i * a1 + 2) / 5);
    pal[6] = 0;
    pal[7] = 255;
  }
}

function assignAlpha(s: Scratch, px: Uint8Array, a0: number, a1: number, idx: Uint8Array): number {
  alphaPalette(a0, a1, s.apal);
  let err = 0;
  for (let i = 0; i < 16; i++) {
    const a = px[i * 4 + 3]!;
    let best = 0, bestD = Infinity;
    for (let k = 0; k < 8; k++) {
      const d = Math.abs(a - s.apal[k]!);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    idx[i] = best;
    err += bestD * bestD;
  }
  return err;
}

/** Whether every pixel of alpha 0 or 255 reads back exactly under the palette just assigned. */
function keepsExtremes(s: Scratch, px: Uint8Array, idx: Uint8Array): boolean {
  for (let i = 0; i < 16; i++) {
    const a = px[i * 4 + 3]!;
    if ((a === 0 || a === 255) && s.apal[idx[i]!] !== a) return false;
  }
  return true;
}

/** Least-squares alpha endpoints for fixed indices (the six-value ramp's 0 and 255 left out). */
function solveAlpha(px: Uint8Array, idx: Uint8Array, eight: boolean): [number, number] | undefined {
  let aa = 0, bb = 0, ab = 0, av = 0, bv = 0;
  for (let i = 0; i < 16; i++) {
    const k = idx[i]!;
    let w: number;
    if (k === 0) w = 1;
    else if (k === 1) w = 0;
    else if (eight) w = (8 - k) / 7;
    else if (k <= 5) w = (6 - k) / 5;
    else continue;
    const a = px[i * 4 + 3]!, u = 1 - w;
    aa += w * w;
    bb += u * u;
    ab += w * u;
    av += w * a;
    bv += u * a;
  }
  const det = aa * bb - ab * ab;
  if (Math.abs(det) < 1e-9) return undefined;
  return [(av * bb - bv * ab) / det, (bv * aa - av * ab) / det];
}

/** The steps the alpha endpoint nudge tries. */
const ALPHA_STEPS = [-4, -2, -1, 1, 2, 4];
/**
 * The squared alpha error of (a0, a1), stopping once it reaches `limit`; Infinity when a pixel of
 * alpha 0 or 255 would not read back exactly.
 */
function alphaErrorBelow(s: Scratch, px: Uint8Array, a0: number, a1: number, limit: number): number {
  alphaPalette(a0, a1, s.apal);
  const pal = s.apal;
  let err = 0;
  for (let i = 0; i < 16; i++) {
    const a = px[i * 4 + 3]!;
    let bestD = 256;
    for (let k = 0; k < 8; k++) {
      const d = Math.abs(a - pal[k]!);
      if (d < bestD) bestD = d;
    }
    if (bestD > 0 && (a === 0 || a === 255)) return Infinity;
    err += bestD * bestD;
    if (err >= limit) return err;
  }
  return err;
}

function encodeAlpha(s: Scratch, px: Uint8Array, out: Uint8Array, o: number): void {
  let min = 255, max = 0, minMid = 255, maxMid = 0;
  for (let i = 0; i < 16; i++) {
    const a = px[i * 4 + 3]!;
    min = Math.min(min, a);
    max = Math.max(max, a);
    if (a !== 0 && a !== 255) {
      minMid = Math.min(minMid, a);
      maxMid = Math.max(maxMid, a);
    }
  }
  let a0 = max, a1 = max;
  s.abest.fill(0);
  if (min !== max) {
    a1 = min; // eight values: a0 > a1
    let bestErr = assignAlpha(s, px, a0, a1, s.abest);
    if (bestErr > 0 && (min === 0 || max === 255)) {
      // Six values with 0 and 255 fixed, the ramp over the values strictly between.
      let b0 = minMid <= maxMid ? minMid : 0;
      let b1 = minMid <= maxMid ? maxMid : 0;
      if (minMid < maxMid) {
        // Every pair of the block's own values between 0 and 255: a value near 0 or 255 may be
        // better left to those fixed entries than stretched over by the ramp.
        let pairErr = alphaErrorBelow(s, px, b0, b1, Infinity);
        const mids = s.mids;
        let n = 0;
        for (let i = 0; i < 16; i++) {
          const a = px[i * 4 + 3]!;
          if (a === 0 || a === 255) continue;
          let k = 0;
          while (k < n && mids[k]! !== a) k++;
          if (k === n) mids[n++] = a;
        }
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            const lo = mids[i]!, hi = mids[j]!;
            if (hi < lo || (lo === b0 && hi === b1)) continue;
            const e = alphaErrorBelow(s, px, lo, hi, pairErr);
            if (e < pairErr) {
              pairErr = e;
              b0 = lo;
              b1 = hi;
            }
          }
        }
      }
      const err = assignAlpha(s, px, b0, b1, s.aidx);
      if (err < bestErr) {
        bestErr = err;
        a0 = b0;
        a1 = b1;
        s.abest.set(s.aidx);
      }
    }
    for (let round = 0; round < 2 && bestErr > 0; round++) {
      const eight = a0 > a1;
      const solved = solveAlpha(px, s.abest, eight);
      if (!solved) break;
      const n0 = Math.min(255, Math.max(0, Math.round(solved[0])));
      const n1 = Math.min(255, Math.max(0, Math.round(solved[1])));
      if ((eight ? n0 <= n1 : n0 > n1) || (n0 === a0 && n1 === a1)) break; // the ramp must not change
      const err = assignAlpha(s, px, n0, n1, s.aidx);
      if (!(err < bestErr) || !keepsExtremes(s, px, s.aidx)) break;
      bestErr = err;
      a0 = n0;
      a1 = n1;
      s.abest.set(s.aidx);
    }
    if (bestErr > 0) {
      // Nudge each endpoint while the error falls, keeping the ramp and every 0 and 255.
      const eight = a0 > a1;
      let moved = false;
      for (let pass = 0; pass < 4; pass++) {
        let any = false;
        for (let which = 0; which < 2; which++) {
          for (const d of ALPHA_STEPS) {
            const n0 = which === 0 ? a0 + d : a0, n1 = which === 1 ? a1 + d : a1;
            if (n0 < 0 || n0 > 255 || n1 < 0 || n1 > 255 || (eight ? n0 <= n1 : n0 > n1)) continue;
            const e = alphaErrorBelow(s, px, n0, n1, bestErr);
            if (e < bestErr) {
              bestErr = e;
              a0 = n0;
              a1 = n1;
              any = moved = true;
            }
          }
        }
        if (!any || bestErr === 0) break;
      }
      if (moved) assignAlpha(s, px, a0, a1, s.abest);
    }
  }
  out[o] = a0;
  out[o + 1] = a1;
  // Sixteen 3-bit indices, little-endian over six bytes, pixel 0 lowest.
  for (let half = 0; half < 2; half++) {
    let bits = 0;
    for (let i = 0; i < 8; i++) bits |= s.abest[half * 8 + i]! << (3 * i);
    out[o + 2 + half * 3] = bits & 0xff;
    out[o + 3 + half * 3] = (bits >> 8) & 0xff;
    out[o + 4 + half * 3] = (bits >> 16) & 0xff;
  }
}

// ------------------------------------------------------------------ images

/** Copy block (bx, by) into s.px, repeating the edge pixels past the image. */
function readBlock(s: Scratch, image: CheckedPixels, bx: number, by: number): void {
  const { width, height, data } = image;
  for (let y = 0; y < 4; y++) {
    const sy = Math.min(by * 4 + y, height - 1);
    for (let x = 0; x < 4; x++) {
      const from = (sy * width + Math.min(bx * 4 + x, width - 1)) * 4, to = (y * 4 + x) * 4;
      s.px[to] = data[from]!;
      s.px[to + 1] = data[from + 1]!;
      s.px[to + 2] = data[from + 2]!;
      s.px[to + 3] = data[from + 3]!;
    }
  }
}

function encodeBlocks(image: CheckedPixels, format: BlockFormat, cutout: boolean): Uint8Array {
  const s = new Scratch();
  const size = BYTES_PER_BLOCK[format];
  const bw = Math.ceil(image.width / 4), bh = Math.ceil(image.height / 4);
  const out = new Uint8Array(bw * bh * size);
  for (let by = 0, o = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++, o += size) {
      readBlock(s, image, bx, by);
      if (format === "BC1") {
        encodeColour(s, s.px, out, o, cutout);
        continue;
      }
      encodeAlpha(s, s.px, out, o);
      // The colour half leaves out clear pixels: they take the visible mean, then a four-colour fit.
      let visible = 0;
      const sum = [0, 0, 0];
      for (let i = 0; i < 16; i++) {
        if (s.px[i * 4 + 3]! > 0) {
          visible++;
          for (let c = 0; c < 3; c++) sum[c]! += s.px[i * 4 + c]!;
        }
      }
      if (visible === 0 || visible === 16) {
        encodeColour(s, s.px, out, o + 8, false);
        continue;
      }
      s.filled.set(s.px);
      for (let i = 0; i < 16; i++) {
        if (s.px[i * 4 + 3] === 0) for (let c = 0; c < 3; c++) s.filled[i * 4 + c] = Math.round((sum[c] ?? 0) / visible);
      }
      encodeColour(s, s.filled, out, o + 8, false);
    }
  }
  return out;
}

/** BC1 (DXT1) blocks of the image, row by row. */
export function encodeBc1(image: RgbaPixels, options: { readonly alpha: Bc1Alpha }): Uint8Array {
  const img = checkImage(image);
  const alpha = checkAlpha(checkKeys(options, ["alpha"]).alpha);
  return encodeBlocks(img, "BC1", alpha === "cutout");
}

/** BC3 (DXT5) blocks of the image, row by row. */
export function encodeBc3(image: RgbaPixels): Uint8Array {
  return encodeBlocks(checkImage(image), "BC3", false);
}

function checkBlocks(format: BlockFormat, blocks: unknown, width: number, height: number): Uint8Array {
  const need = blockBytes(format, width, height);
  if (!(blocks instanceof Uint8Array) || blocks.length !== need) {
    const got = blocks instanceof Uint8Array ? `${blocks.length} bytes` : "not a Uint8Array";
    throw new BlockCompressionError("bad-blocks", "blocks", `${format} blocks of ${width} x ${height} are ${need} bytes; got ${got}`);
  }
  return blocks;
}

function decodeColour(s: Scratch, data: Uint8Array, o: number, alwaysFour: boolean, out: RgbaImage, bx: number, by: number, writeAlpha: boolean): void {
  const c0 = data[o]! | (data[o + 1]! << 8), c1 = data[o + 2]! | (data[o + 3]! << 8);
  const four = alwaysFour || c0 > c1;
  colourPalette(c0, c1, four, s.pal);
  const bits = (data[o + 4]! | (data[o + 5]! << 8) | (data[o + 6]! << 16) | (data[o + 7]! << 24)) >>> 0;
  for (let i = 0; i < 16; i++) {
    const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2);
    if (x >= out.width || y >= out.height) continue;
    const k = (bits >>> (2 * i)) & 3;
    const d = (y * out.width + x) * 4;
    out.data[d] = s.pal[k * 3]!;
    out.data[d + 1] = s.pal[k * 3 + 1]!;
    out.data[d + 2] = s.pal[k * 3 + 2]!;
    if (writeAlpha) out.data[d + 3] = !four && k === 3 ? 0 : 255;
  }
}

/** RGBA from BC1 blocks. */
export function decodeBc1(blocks: Uint8Array, width: number, height: number): RgbaImage {
  const data = checkBlocks("BC1", blocks, width, height);
  const s = new Scratch();
  const out: RgbaImage = { width, height, data: new Uint8Array(width * height * 4) };
  const bw = Math.ceil(width / 4), bh = Math.ceil(height / 4);
  for (let by = 0, o = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 8) decodeColour(s, data, o, false, out, bx, by, true);
  return out;
}

/** RGBA from BC3 blocks. */
export function decodeBc3(blocks: Uint8Array, width: number, height: number): RgbaImage {
  const data = checkBlocks("BC3", blocks, width, height);
  const s = new Scratch();
  const out: RgbaImage = { width, height, data: new Uint8Array(width * height * 4) };
  const bw = Math.ceil(width / 4), bh = Math.ceil(height / 4);
  for (let by = 0, o = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++, o += 16) {
      alphaPalette(data[o]!, data[o + 1]!, s.apal);
      for (let half = 0; half < 2; half++) {
        const bits = data[o + 2 + half * 3]! | (data[o + 3 + half * 3]! << 8) | (data[o + 4 + half * 3]! << 16);
        for (let j = 0; j < 8; j++) {
          const i = half * 8 + j;
          const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2);
          if (x < width && y < height) out.data[(y * width + x) * 4 + 3] = s.apal[(bits >> (3 * j)) & 7]!;
        }
      }
      decodeColour(s, data, o + 8, true, out, bx, by, false);
    }
  }
  return out;
}

// ------------------------------------------------------------------ DDS

const DDSD_CAPS = 0x1, DDSD_HEIGHT = 0x2, DDSD_WIDTH = 0x4, DDSD_PIXELFORMAT = 0x1000, DDSD_LINEARSIZE = 0x80000;
const DDPF_FOURCC = 0x4;
const DDSCAPS_TEXTURE = 0x1000;

/** A DDS file of the image's BC1 or BC3 blocks, one level. */
export function encodeBlockDds(image: RgbaPixels, options: BlockDdsOptions): Uint8Array {
  const img = checkImage(image);
  const raw = checkKeys(options, ["format", "alpha", "linearSize"]);
  const format = checkFormat(raw.format);
  let cutout = false;
  if (format === "BC1") cutout = checkAlpha(raw.alpha) === "cutout";
  else if ("alpha" in raw) throw new BlockCompressionError("bad-option", "alpha", "alpha applies to BC1 only; BC3 keeps alpha");
  const linearSize = raw.linearSize;
  if (typeof linearSize !== "boolean") throw new BlockCompressionError("bad-option", "linearSize", "linearSize must be true or false");
  if (linearSize && blockBytes(format, img.width, img.height) > MAX_U32) {
    throw new BlockCompressionError("bad-image", "image", `the blocks are over ${MAX_U32} bytes, which the DDS header's linear size cannot hold`);
  }
  const blocks = encodeBlocks(img, format, cutout);
  const out = new Uint8Array(128 + blocks.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x20534444, true); // "DDS "
  v.setUint32(4, 124, true);
  v.setUint32(8, DDSD_CAPS | DDSD_HEIGHT | DDSD_WIDTH | DDSD_PIXELFORMAT | (linearSize ? DDSD_LINEARSIZE : 0), true);
  v.setUint32(12, img.height, true);
  v.setUint32(16, img.width, true);
  v.setUint32(20, linearSize ? blocks.length : 0, true);
  v.setUint32(76, 32, true);
  v.setUint32(80, DDPF_FOURCC, true);
  const fourCC = format === "BC1" ? "DXT1" : "DXT5";
  for (let i = 0; i < 4; i++) out[84 + i] = fourCC.charCodeAt(i);
  v.setUint32(108, DDSCAPS_TEXTURE, true);
  out.set(blocks, 128);
  return out;
}
