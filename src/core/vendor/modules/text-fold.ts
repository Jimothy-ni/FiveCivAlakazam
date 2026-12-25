/**
 * Text folding: a general-purpose module, with none of 5CAM's own rules in it. Fold text for matching: accents and
 * compatibility forms removed, letter case folded exactly, and, as a policy the caller names, the letters NFKD
 * leaves whole (ø, ß, æ, ł, þ, …) transliterated to Latin.
 */

import { caseFold } from "./ts-utils.js";

/**
 * Latin letters that NFKD does not decompose, so stripping accents alone would keep them as
 * they are ("Ørsted" stays "Ørsted", never "Orsted"), and an ASCII filter after it would drop
 * them. The upper-case entries matter only when case is not folded.
 */
export const TRANSLITERATIONS: Readonly<Record<string, string>> = Object.freeze({
  ß: "ss",
  ẞ: "SS",
  æ: "ae",
  Æ: "AE",
  ø: "o",
  Ø: "O",
  œ: "oe",
  Œ: "OE",
  ð: "d",
  Ð: "D",
  þ: "th",
  Þ: "TH",
  ł: "l",
  Ł: "L",
  ı: "i",
  đ: "d",
  Đ: "D",
  ħ: "h",
  Ħ: "H",
  ŧ: "t",
  Ŧ: "T",
  ŋ: "ng",
  Ŋ: "NG",
  ĸ: "k",
  ə: "e",
  Ə: "E",
});

const LETTERS = new Map(Object.entries(TRANSLITERATIONS));
const MARKS = /\p{M}+/gu;

/** The options `foldText` takes; `transliterate` has no default. */
export interface TextFoldOptions {
  /** Replace the letters in `TRANSLITERATIONS` ("ø" → "o", "ß" → "ss"). Required. */
  readonly transliterate: boolean;
  /** Fold letter case with ts-utils.caseFold (exact, as Python's `casefold`). Default true. */
  readonly foldCase?: boolean | undefined;
}

/** Fold `text` for matching. See the header. */
export function foldText(text: string, options: TextFoldOptions): string {
  if (typeof text !== "string") throw new TypeError(`foldText: text must be a string, got ${text === null ? "null" : typeof text}`);
  const o = options as Partial<TextFoldOptions> | null | undefined;
  if (typeof o?.transliterate !== "boolean") {
    throw new TypeError("foldText: options.transliterate must be true or false (there is no default: it is a matching policy)");
  }
  const foldCase = o.foldCase ?? true;
  if (typeof foldCase !== "boolean") throw new TypeError("foldText: options.foldCase must be a boolean when given");
  let t = text.normalize("NFKD").replace(MARKS, "");
  // Marks go first, so a mark the fold would turn into a letter (U+0345 ypogegrammeni → ι)
  // goes as a mark; NFKD and the strip again after it keep a fold's own marks (İ → i\u0307) out.
  if (foldCase) t = caseFold(t).normalize("NFKD").replace(MARKS, "");
  if (!o.transliterate) return t;
  let out = "";
  for (const ch of t) out += LETTERS.get(ch) ?? ch;
  return out;
}
