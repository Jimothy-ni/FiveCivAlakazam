/**
 * A promotion's icon, on the grounds the game's own have. The game shows one gold shape three ways (measured on
 * PROMOTION_ATLAS, EXPANSION_PROMOTION_ATLAS and EXPANSION2_PROMOTION_ATLAS):
 *
 * | Size | Where | Ground |
 * |---|---|---|
 * | 256 | the Civilopedia page | a glossy near-black disc, 172 px across |
 * | 64, 45 | the promotion tree, the buttons that choose one | none: the bare shape |
 * | 32 | the unit panel's row | a blue square plate, 23 px, at (4, 5) of its cell |
 *
 * So the maker gives one picture with a transparent background and each size gets its ground here. A picture that
 * already has a background (a photograph, a disc of its own) is left as it is. The grounds are drawn, not copied from
 * the game's files. Browser-safe.
 */

import { createImage, resample, type RgbaImage } from '../vendor/modules/image';

/** What stands behind the shape at a size. The game has none of the sizes between 64 and 256: they take the disc. */
export const promotionGround = (size: number): 'disc' | 'plate' | 'none' => (size > 64 ? 'disc' : size < 45 ? 'plate' : 'none');

/** The longest side of the shape, as a share of the cell: what the game's own reach at most, so none leaves its ground. */
const LONGEST = { disc: 0.53, none: 0.54, plate: 0.66 } as const;

/** The disc's radius, as a share of the cell (172 of 256 px across). */
const DISC = 0.336;

/** Alpha from which a pixel counts as part of the shape and not of a soft shadow round it. */
const SOLID = 128;

/** Whether the picture brings its own background: where the game's disc would lie, it is nearly all solid already. */
export function hasOwnGround(src: RgbaImage): boolean {
  const n = Math.min(src.width, src.height) * DISC;
  let inside = 0;
  let solid = 0;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      if (Math.hypot(x + 0.5 - src.width / 2, y + 0.5 - src.height / 2) > n) continue;
      inside++;
      if (src.data[(y * src.width + x) * 4 + 3]! >= SOLID) solid++;
    }
  }
  return inside === 0 || solid / inside >= 0.9;
}

/** The picture on a square canvas of `side` with (cx, cy) of the picture at its middle. */
function centred(src: RgbaImage, side: number, cx: number, cy: number): RgbaImage {
  const out = createImage(side, side);
  const ox = Math.round(side / 2 - cx);
  const oy = Math.round(side / 2 - cy);
  for (let y = Math.max(0, -oy); y < src.height && y + oy < side; y++) {
    const from = Math.max(0, -ox);
    const to = Math.min(src.width, side - ox);
    if (to > from) out.data.set(src.data.subarray((y * src.width + from) * 4, (y * src.width + to) * 4), ((y + oy) * side + from + ox) * 4);
  }
  return out;
}

/** The shape at a size: as the maker placed it, made smaller and centred only when it would leave its ground. */
function shapeAt(src: RgbaImage, size: number): RgbaImage {
  let left = src.width;
  let right = -1;
  let top = src.height;
  let bottom = -1;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      if (src.data[(y * src.width + x) * 4 + 3]! < SOLID) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const square = Math.max(src.width, src.height);
  const needed = right < 0 ? 0 : Math.ceil(Math.max(right - left + 1, bottom - top + 1) / LONGEST[promotionGround(size)]);
  const [cx, cy] = needed > square ? [(left + right + 1) / 2, (top + bottom + 1) / 2] : [src.width / 2, src.height / 2];
  const side = Math.max(needed, square);
  // The plate's middle is half a pixel left of and below its cell's.
  const off = promotionGround(size) === 'plate' ? side / 64 : 0;
  const canvas = centred(src, side, cx + off, cy - off);
  return resample(canvas, size, size);
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);

/** The disc: near black, blue where the light leaves it at the lower right, a shine across its upper half. */
function disc(size: number): RgbaImage {
  const out = createImage(size, size);
  const r = DISC * size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5 - size / 2) / r;
      const v = (y + 0.5 - size / 2) / r;
      const d = Math.hypot(u, v);
      const alpha = clamp((1 - d) * r + 0.5);
      if (alpha === 0) continue;
      const rim = clamp((0.965 - d) * r + 0.5);
      const blue = clamp((u * 0.45 + v * 0.9 + 0.15) / 1.15) ** 1.4;
      let colour = mix([2, 3, 8], [0, 28, 124], blue);
      const shine = clamp((1 - Math.hypot(u / 0.98, (v + 0.72) / 0.64)) * r * 0.5) * clamp(0.62 - 0.62 * (v + 0.95));
      colour = mix(colour, [205, 210, 216], shine);
      colour = mix([0, 0, 0], colour, rim);
      out.data.set([...colour.map(Math.round), Math.round(alpha * 255)], (y * size + x) * 4);
    }
  }
  return out;
}

/** The plate: dark blue at the left to blue-green at the right, a thin lighter edge, darker along the bottom. */
function plate(size: number): RgbaImage {
  const out = createImage(size, size);
  const side = Math.round((size * 23) / 32);
  const x0 = Math.round(size / 8);
  const y0 = Math.round((size * 5) / 32);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const across = x / (side - 1);
      const down = y / (side - 1);
      let colour = mix([25, 46, 80], [49, 98, 103], across ** 1.3);
      colour = mix(colour, [14, 34, 62], 0.35 * down);
      if (y === side - 1) colour = mix([11, 32, 68], [18, 66, 84], across);
      else if (y === 0 || x === 0 || x === side - 1) colour = mix(colour, [104, 150, 160], 0.55);
      else if (y === 1 || x === 1 || x === side - 2) colour = mix(colour, [8, 24, 48], 0.18);
      out.data.set([...colour.map(Math.round), 255], ((y + y0) * size + x + x0) * 4);
    }
  }
  return out;
}

/** `top` drawn over `under` (the same size). */
function over(under: RgbaImage, top: RgbaImage): RgbaImage {
  const out = createImage(under.width, under.height);
  for (let i = 0; i < out.data.length; i += 4) {
    const a = top.data[i + 3]! / 255;
    const b = (under.data[i + 3]! / 255) * (1 - a);
    const sum = a + b;
    if (sum === 0) continue;
    for (let c = 0; c < 3; c++) out.data[i + c] = Math.round((top.data[i + c]! * a + under.data[i + c]! * b) / sum);
    out.data[i + 3] = Math.round(sum * 255);
  }
  return out;
}

/** A promotion's icon at a size, from a picture without a background of its own ({@link hasOwnGround} says which). */
export function promotionIcon(src: RgbaImage, size: number): RgbaImage {
  const shape = shapeAt(src, size);
  const ground = promotionGround(size);
  return ground === 'none' ? shape : over(ground === 'disc' ? disc(size) : plate(size), shape);
}
