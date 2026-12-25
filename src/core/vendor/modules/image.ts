/**
 * RGBA resampling: a general-purpose module, with none of 5CAM's own rules in it. Resample RGBA images without an
 * image library.
 */
/**
 * Minimal dependency-free image operations on raw RGBA buffers.
 *
 * THE FILTER, per axis. The two axes are independent: a pixel's weight is the product
 * of its x weight and its y weight.
 *   - Shrinking (or unchanged length): exact area coverage. Target pixel d covers the
 *     source interval [d·r, (d+1)·r), r = source/target, and each source pixel is
 *     weighted by the length of its overlap with it. 3 px black/white/black → 2 px gives
 *     85/85, and a shrink conserves the mean of an opaque image.
 *   - Enlarging: bilinear at the pixel centre, clamped at the edges.
 * Colour is averaged with weights × alpha, so a transparent pixel carries no colour; alpha
 * is the weighted mean of alpha.
 *
 * No dependencies. The two helpers that know about Civilization V (deriveWhiteSymbol,
 * placeholderIcon) are in domains/civ5/alpha-icon.ts.
 */

export interface RgbaImage {
  width: number;
  height: number;
  /** RGBA, row-major, 4 bytes per pixel. */
  data: Uint8Array;
}

/**
 * What a module that only READS pixels takes: an `RgbaImage`, or a canvas `ImageData` (whose
 * data is clamped bytes). `resample` itself takes an `RgbaImage`.
 */
export interface RgbaPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}

function checkSize(what: string, width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0) {
    throw new RangeError(`${what} must be whole numbers of at least 0, got ${String(width)}x${String(height)}`);
  }
}

/** A transparent black image. */
export function createImage(width: number, height: number): RgbaImage {
  checkSize("an image size", width, height);
  return { width, height, data: new Uint8Array(width * height * 4) };
}

/**
 * The most taps held for a whole axis (some 5 MB). Past it each target index's taps are
 * worked out when it is drawn: slower, but a thin target millions long would hold gigabytes.
 */
const HELD_TAPS = 32_768;

/** One source index and the weight it carries into one destination index, on one axis. */
interface Tap {
  readonly index: number;
  readonly weight: number;
}

/**
 * The taps of destination index d along one axis. Shrinking (or an unchanged
 * length): exact area coverage — destination pixel d covers source [d·r, (d+1)·r), and
 * each source pixel is weighted by the length of its overlap with that interval.
 * Enlarging: bilinear at the pixel centre, clamped to the edge.
 */
function axisTaps(srcLen: number, dstLen: number, d: number): Tap[] {
  const ratio = srcLen / dstLen;
  const row: Tap[] = [];
  if (ratio >= 1) {
    const lo = d * ratio;
    const hi = Math.min(srcLen, (d + 1) * ratio);
    for (let s = Math.floor(lo); s < Math.min(srcLen, Math.ceil(hi)); s++) {
      const weight = Math.min(hi, s + 1) - Math.max(lo, s);
      if (weight > 0) row.push({ index: s, weight });
    }
  } else {
    const f = Math.min(srcLen - 1, Math.max(0, (d + 0.5) * ratio - 0.5));
    const s0 = Math.floor(f);
    const s1 = Math.min(srcLen - 1, s0 + 1);
    const t = f - s0;
    row.push({ index: s0, weight: 1 - t });
    if (t > 0) row.push({ index: s1, weight: t });
  }
  return row;
}

/** Every index's `axisTaps`, or null where they could pass `HELD_TAPS`. */
function heldTaps(srcLen: number, dstLen: number): Tap[][] | null {
  if (srcLen + 2 * dstLen > HELD_TAPS) return null;
  const held: Tap[][] = [];
  for (let d = 0; d < dstLen; d++) held.push(axisTaps(srcLen, dstLen, d));
  return held;
}

/**
 * Resample to the target size. Each axis takes its own filter: exact area coverage
 * where it shrinks, bilinear where it enlarges (see the file header). Alpha-weighted
 * so transparent pixels don't bleed dark fringes into icon edges.
 */
export function resample(src: RgbaImage, width: number, height: number): RgbaImage {
  checkSize("a target size", width, height);
  checkSize("a source size", src.width, src.height);
  if (src.data.length !== src.width * src.height * 4) {
    throw new RangeError(`pixel buffer does not match the size: ${src.data.length} bytes for ${src.width}x${src.height}`);
  }
  if (src.width === width && src.height === height) {
    return { width, height, data: new Uint8Array(src.data) };
  }
  const out = createImage(width, height);
  if (width === 0 || height === 0) return out;
  if (src.width === 0 || src.height === 0) {
    throw new RangeError("an empty image cannot be resized to a non-empty one");
  }
  const xHeld = heldTaps(src.width, width);

  for (let y = 0; y < height; y++) {
    const yTaps = axisTaps(src.height, height, y);
    for (let x = 0; x < width; x++) {
      const xTaps = xHeld === null ? axisTaps(src.width, width, x) : xHeld[x]!;
      let r = 0, g = 0, b = 0, a = 0, weight = 0;
      for (const ty of yTaps) {
        for (const tx of xTaps) {
          const w = tx.weight * ty.weight;
          const i = (ty.index * src.width + tx.index) * 4;
          const alpha = src.data[i + 3]! * w;
          r += src.data[i]! * alpha;
          g += src.data[i + 1]! * alpha;
          b += src.data[i + 2]! * alpha;
          a += alpha;
          weight += w;
        }
      }
      const o = (y * width + x) * 4;
      if (a > 0) {
        out.data[o] = Math.round(r / a);
        out.data[o + 1] = Math.round(g / a);
        out.data[o + 2] = Math.round(b / a);
      }
      out.data[o + 3] = weight > 0 ? Math.round(a / weight) : 0;
    }
  }
  return out;
}
