/**
 * Civ V icon sets: a general-purpose module, with none of 5CAM's own rules in it. Make Civ V icon sets, white
 * symbols and placeholders from RGBA: an explicit `alpha` (cut-out) or `contrast` (opaque logo on a plain
 * background) mode, a source assessment that says which fits, validated dimensions and square/pad policy.
 */
/**
 * Civ-style white symbols, placeholder icons and atlas size sets.
 */

import { createImage, resample, type RgbaImage } from "../../modules/image.js";
import { shownValue } from "../../modules/ts-utils.js";

/**
 * Atlas size sets, each the IconSize values of the game's own atlases of that family in
 * the all-DLC export (`IconTextureAtlases.csv`). A size set is
 * what the game's atlases hold, not what every screen asks for.
 */
export const CIV5_ICON_SIZES = Object.freeze({
  /**
   * The civ colour icon (`*CIV_COLOR_ATLAS`). Leader atlases hold 256, 128 and 64, unit
   * atlases 256, 128, 80, 64 and 45: subsets of it, so pass the subset for those.
   */
  standard: Object.freeze([256, 128, 80, 64, 45, 32]),
  /** Technology icons (`*TECH_ATLAS*`; the tech tree requests 214). */
  tech: Object.freeze([256, 214, 128, 80, 64, 45]),
  /**
   * Civ "alpha" symbols, white on transparent (`*_ALPHA_ATLAS`). No alpha atlas has 256;
   * Brave New World's has 80 and 45 besides the base game's six.
   */
  alpha: Object.freeze([128, 80, 64, 48, 45, 32, 24, 16]),
  /** Unit map-flag symbols, white on transparent (`*UNIT_FLAG_ATLAS`). */
  unitFlag: Object.freeze([32]),
});

/** Largest icon edge accepted; bounds memory at 4·n² bytes per image. */
export const MAX_ICON_SIZE = 4096;

export type SymbolMode = "alpha" | "contrast";

/**
 * Why a white symbol may not be what the caller hoped, as a code a program can act on and a
 * sentence saying the outcome (it names no function, so it can be shown to a person).
 * `solid-square`: alpha mode on a source with no transparency. `colour-detail-lost`: a cut-out in
 * alpha mode, or the figure found in contrast mode, whose visible pixels differ in colour. `no-background`: contrast mode with no
 * visible border pixel, so the alpha silhouette was used. `nothing-visible`: no pixel of the symbol
 * reaches half opacity (in contrast mode, the figure is too like its background).
 */
export type SymbolWarningCode = "solid-square" | "colour-detail-lost" | "no-background" | "nothing-visible";

export interface SymbolWarning {
  readonly code: SymbolWarningCode;
  readonly message: string;
}

const WARNING_TEXT: Readonly<Record<SymbolWarningCode, string>> = {
  "solid-square": "The picture has no transparent pixels, so the white symbol is a solid white square.",
  "colour-detail-lost":
    "The picture's visible parts differ in colour, and a white symbol keeps only the shape, so detail drawn only in colour is lost.",
  "no-background": "The picture's edge is fully transparent, so there was no background to remove; the symbol was cut out by its transparency instead.",
  "nothing-visible": "Nothing in the picture stands out from its background, so the white symbol is blank or nearly so.",
};

const warning = (code: SymbolWarningCode): SymbolWarning => Object.freeze({ code, message: WARNING_TEXT[code] });

function assertImage(img: RgbaImage, what = "image"): void {
  if (!(img?.data instanceof Uint8Array)) throw new TypeError(`${what}: data must be a Uint8Array`);
  const { width, height } = img;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(`${what}: dimensions must be positive integers, got ${String(width)}×${String(height)}`);
  }
  if (img.data.length !== width * height * 4) {
    throw new RangeError(`${what}: data has ${img.data.length} bytes, expected ${width * height * 4} for ${width}×${height} RGBA`);
  }
}

function assertSize(size: number, what: string): void {
  if (!Number.isInteger(size) || size < 1 || size > MAX_ICON_SIZE) throw new RangeError(`${what} must be an integer 1–${MAX_ICON_SIZE}, got ${String(size)}`);
}

/** Opacity from which a pixel counts as visible for the colour measures. */
const VISIBLE_ALPHA = 128;
/** RGB distance (÷√3, 0–255) from white beyond which a pixel is "coloured" — contrast mode's default `lo`. */
const COLOURED = 16;
/** Colour spread (diagonal of the visible pixels' RGB box, ÷√3) that is "detail" — contrast mode's default `hi`. */
const COLOUR_DETAIL = 64;

function colourMeasures(src: RgbaImage, counted: (i: number) => boolean = () => true): { coloured: boolean; colourDetail: boolean } {
  const d = src.data;
  const lo = [255, 255, 255];
  const hi = [0, 0, 0];
  let coloured = false;
  let any = false;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < VISIBLE_ALPHA || !counted(i)) continue;
    any = true;
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c]!, d[i + c]!);
      hi[c] = Math.max(hi[c]!, d[i + c]!);
    }
    if (!coloured && Math.hypot(255 - d[i]!, 255 - d[i + 1]!, 255 - d[i + 2]!) / Math.sqrt(3) > COLOURED) coloured = true;
  }
  const spread = any ? Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / Math.sqrt(3) : 0;
  return { coloured, colourDetail: spread > COLOUR_DETAIL };
}

const COLOUR_DETAIL_NOTE =
  "its visible pixels differ in colour, and a white symbol keeps only the shape (alpha), so detail drawn only in colour is lost — by design; for a colour icon, use iconSet on the source";

function borderIndices(width: number, height: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y === 0 || x === 0 || y === height - 1 || x === width - 1) out.push((y * width + x) * 4);
    }
  }
  return out;
}

/** Is this pixel (a data offset) visible in `img` with all eight neighbours? An edge blended with the background is not. */
function insideFigure(img: RgbaImage, offset: number): boolean {
  const at = offset / 4;
  const x = at % img.width;
  const y = Math.floor(at / img.width);
  if (x === 0 || y === 0 || x === img.width - 1 || y === img.height - 1) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) if (img.data[((y + dy) * img.width + x + dx) * 4 + 3]! < VISIBLE_ALPHA) return false;
  }
  return true;
}

export interface SourceAssessment {
  readonly recommended: SymbolMode;
  readonly reason: string;
  /** Some visible pixel is not near-white: a white symbol discards that colour (by design). */
  readonly coloured: boolean;
  /** Visible pixels differ in colour, so detail drawn only in colour is lost in either mode. */
  readonly colourDetail: boolean;
  /** Fraction of pixels with alpha 0. */
  readonly transparent: number;
  /** Fraction of border pixels with alpha 0. */
  readonly borderTransparent: number;
}

/**
 * Which derivation fits this source. A mostly transparent border means the art is already cut
 * out: use `"alpha"`. A source with no transparency at all must use `"contrast"`, because
 * `"alpha"` would paint a solid square.
 */
export function assessSymbolSource(src: RgbaImage): SourceAssessment {
  assertImage(src, "source");
  const n = src.width * src.height;
  let clear = 0;
  for (let i = 3; i < src.data.length; i += 4) if (src.data[i] === 0) clear++;
  const border = borderIndices(src.width, src.height);
  const borderClear = border.filter((o) => src.data[o + 3] === 0).length;
  const transparent = clear / n;
  const borderTransparent = borderClear / border.length;
  const { coloured, colourDetail } = colourMeasures(src);
  if (borderTransparent > 0.5) {
    const colourNote = colourDetail ? `; but ${COLOUR_DETAIL_NOTE}` : coloured ? "; its colour is discarded (a white symbol is white by design) — for a colour icon, use iconSet on the source" : "";
    return { recommended: "alpha", reason: `the border is mostly transparent, so the art is already cut out${colourNote}`, transparent, borderTransparent, coloured, colourDetail };
  }
  return {
    recommended: "contrast",
    reason: clear === 0 ? "the source has no transparency; an alpha silhouette would be a solid square" : "the border is mostly opaque, so the symbol sits on a background",
    transparent,
    borderTransparent,
    coloured,
    colourDetail,
  };
}

export interface DeriveOptions {
  readonly mode: SymbolMode;
  /** Contrast ramp, 0–255: below `lo` is background, above `hi` is fully symbol. Default 16/64. */
  readonly lo?: number;
  readonly hi?: number;
}

/** A white-on-transparent symbol. See the file header for both modes' exact definitions. */
export function deriveWhiteSymbol(src: RgbaImage, opts: DeriveOptions): { image: RgbaImage; warnings: SymbolWarning[] } {
  assertImage(src, "source");
  const { mode, lo = 16, hi = 64 } = (opts as Partial<DeriveOptions> | null | undefined) ?? {};
  if (!(Number.isFinite(lo) && Number.isFinite(hi) && lo >= 0 && hi <= 255 && lo < hi)) {
    throw new RangeError(`thresholds must satisfy 0 ≤ lo < hi ≤ 255, got lo=${lo} hi=${hi}`);
  }
  if (mode !== "alpha" && mode !== "contrast") throw new TypeError(`unknown mode ${shownValue(mode)}`);
  const out = createImage(src.width, src.height);
  const warnings: SymbolWarning[] = [];
  const d = src.data;

  let bg: [number, number, number] | null = null;
  if (mode === "contrast") {
    let r = 0, g = 0, b = 0, count = 0;
    for (const o of borderIndices(src.width, src.height)) {
      if (d[o + 3]! > 0) {
        r += d[o]!;
        g += d[o + 1]!;
        b += d[o + 2]!;
        count++;
      }
    }
    if (count === 0) warnings.push(warning("no-background"));
    else bg = [r / count, g / count, b / count];
  }

  let anyTranslucent = false;
  let anyVisible = false;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]!;
    if (a < 255) anyTranslucent = true;
    out.data[i] = 255;
    out.data[i + 1] = 255;
    out.data[i + 2] = 255;
    if (bg) {
      const dist = Math.hypot(d[i]! - bg[0], d[i + 1]! - bg[1], d[i + 2]! - bg[2]) / Math.sqrt(3);
      const c = Math.min(1, Math.max(0, (dist - lo) / (hi - lo)));
      out.data[i + 3] = Math.round(a * c);
    } else {
      out.data[i + 3] = a;
    }
    if (out.data[i + 3]! >= VISIBLE_ALPHA) anyVisible = true;
  }
  const lost = bg ? colourMeasures(src, (i) => insideFigure(out, i)).colourDetail : anyTranslucent && colourMeasures(src).colourDetail;
  if (lost) warnings.push(warning("colour-detail-lost"));
  if (!bg && !anyTranslucent) warnings.push(warning("solid-square"));
  if (!anyVisible) warnings.push(warning("nothing-visible"));
  return { image: out, warnings };
}

/**
 * One image per size. A non-square source is refused unless `fit: "pad"`, which centres it on
 * a transparent square first (no cropping, no stretching).
 */
export function iconSet(src: RgbaImage, sizes: readonly number[], opts?: { fit?: "refuse" | "pad" }): Map<number, RgbaImage> {
  assertImage(src, "source");
  if (!Array.isArray(sizes)) throw new TypeError("sizes must be a list of icon sizes");
  if (sizes.length === 0) throw new RangeError("no sizes requested");
  const seen = new Set<number>();
  for (const s of sizes) {
    assertSize(s, "icon size");
    if (seen.has(s)) throw new RangeError(`icon size ${s} requested twice`);
    seen.add(s);
  }
  let square = src;
  if (src.width !== src.height) {
    if (opts?.fit !== "pad") {
      throw new RangeError(`source is ${src.width}×${src.height}; Civ V icons are square — crop it, or pass fit: "pad"`);
    }
    const side = Math.max(src.width, src.height);
    if (side > MAX_ICON_SIZE) throw new RangeError(`source is ${src.width}×${src.height}; padded to a square it would pass ${MAX_ICON_SIZE} a side — shrink it first`);
    square = createImage(side, side);
    const ox = Math.floor((side - src.width) / 2);
    const oy = Math.floor((side - src.height) / 2);
    for (let y = 0; y < src.height; y++) {
      square.data.set(src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4), ((y + oy) * side + ox) * 4);
    }
  }
  const out = new Map<number, RgbaImage>();
  for (const s of sizes) out.set(s, resample(square, s, s));
  return out;
}

/** Deterministic placeholder: a two-tone diamond (5CAM's colours), transparent outside. */
export function placeholderIcon(size: number): RgbaImage {
  assertSize(size, "placeholder size");
  const img = createImage(size, size);
  const c = (size - 1) / 2;
  // Size 2 has no pixel within c = 0.5 of the centre; reach 1 draws its four.
  const reach = Math.max(c, 1);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.abs(x - c) + Math.abs(y - c);
      if (dist <= reach) {
        const o = (y * size + x) * 4;
        const inner = dist <= c * 0.55;
        img.data[o] = inner ? 240 : 60;
        img.data[o + 1] = inner ? 200 : 90;
        img.data[o + 2] = inner ? 80 : 160;
        img.data[o + 3] = 255;
      }
    }
  }
  return img;
}
