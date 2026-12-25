/**
 * Output file names: a general-purpose module, with none of 5CAM's own rules in it. Name the output files (or
 * pages, or folders) for a set of records: readable, distinct after case-folding and Unicode normalisation,
 * distinct from names already taken, the same in any input order, never a Windows device name; or refuse a
 * collision where the name is the identity.
 */

/**
 * output-names.ts — mint every output name in a folder through one allocator.
 *
 * THE RULES:
 *
 *   - A name comes from the label, so it is readable; a collision is resolved by the
 *     IDENTITY. `A B`, `A-B` and `A.B` all slug to `A-B`; every one of them then becomes
 *     `A-B--<id>`, so which one keeps the bare name never depends on input order.
 *   - A counter is a reservation against the whole namespace. Residual clashes (two ids
 *     that slug alike, or a tagged name that is already taken) get `-2`, `-3`… in sorted-id
 *     order, each checked against every kept name, every taken name and every counter
 *     already issued (so `x` is never made `x-2` beside a real `x-2`).
 *   - Comparison is how a filesystem might see it: NFKC less its invisible characters,
 *     case-folded, NFKC again. That is wider than any filesystem on purpose: over-folding costs
 *     a suffix, under-folding a file.
 *   - A label with no letters, marks or digits gets `fallback` ("untitled"), which is
 *     tagged like any other when it collides. `tagFallback: true` tags it always, and keeps it out of the bare names'
 *     groups.
 *   - Where the name IS the identity (a Type), set `onCollision:
 *     "refuse"`: a clash is an error naming both sources, never `UNIT_ARCHER (2)`.
 *   - Every name is one safe segment on every common system: no separators, no
 *     `<>:"|?*`, no control characters, no trailing dot or space, not `.`/`..`, and not a
 *     device name (`CON`, `NUL`, `COM1`, `LPT¹`, `CONIN$`…, with any extension).
 *
 * Use this module when the whole set is known before the first write, which is when
 * order-independence is possible.
 */

import { checkSegment as checkSafeSegment, isWindowsReservedName, segmentProblem, UnsafePathError, windowsDeviceStem } from "./safe-path.js";
import { compareCodePoints, shownValue } from "./ts-utils.js";

export interface NameEntry {
  readonly id: string;
  readonly label: string;
}

export type CollisionPolicy = "suffix" | "refuse";

export interface AllocateNamesOptions {
  /** Extension without the dot, e.g. `md` or `tar.gz`. Empty for none. */
  readonly ext?: string;
  /** Names already in use in the target folder (compared with `foldName`). */
  readonly taken?: Iterable<string>;
  /** Longest readable part, in code points, passed to `slug`. Default 60. */
  readonly maxBaseLength?: number;
  /** Label → readable base. Default `slugify`. Return "" when nothing is usable. */
  readonly slug?: (label: string, maxLength: number) => string;
  /**
   * Id → the collision tag. Default: the id slugged to 40 code points, or `id`; an id
   * over 40 code points adds `-` and 8 hex digits of its SHA-256.
   */
  readonly tag?: (id: string) => string;
  /** Base for a label that slugs to nothing. Default `untitled`. */
  readonly fallback?: string;
  /** Tag a fallback name always, not only on collision. Default false. */
  readonly tagFallback?: boolean;
  /** `suffix` (default) disambiguates; `refuse` throws `NameCollisionError`. */
  readonly onCollision?: CollisionPolicy;
}

export interface CollisionGroup {
  /** The name every member wanted (the first spelling seen in sorted-id order). */
  readonly name: string;
  /** Every entry that wanted it, sorted. One id when the clash is with a taken name. */
  readonly ids: readonly string[];
  /** Whether the name is already taken in the folder. */
  readonly taken: boolean;
}

export class NameCollisionError extends Error {
  readonly groups: readonly CollisionGroup[];
  constructor(groups: readonly CollisionGroup[]) {
    super(
      `${groups.length} output name collision${groups.length === 1 ? "" : "s"}: ` +
        groups
          .map((g) => `${JSON.stringify(g.name)} ← ${g.ids.map((i) => JSON.stringify(i)).join(", ")}${g.taken ? " (already taken)" : ""}`)
          .join("; "),
    );
    this.name = "NameCollisionError";
    this.groups = groups;
  }
}

const TAG_SEPARATOR = "--";
/** Shown as nothing, and dropped from a name by a Linux folder that ignores case. */
const IGNORED = /\p{Default_Ignorable_Code_Point}/gu;
const EXT = /^[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*$/;

/**
 * The form names are compared in: NFKC less its invisible characters, case-folded, NFKC. Wider
 * than any one filesystem: Linux's own folding drops the same characters.
 * The fold is lower, upper, lower: the first lowering sends `ẞ` (U+1E9E, which has no
 * uppercase of its own) to `ß`, so it then folds to `ss` with `ß` and `SS`; the upper step
 * joins dotless `ı` with `I`, its uppercase.
 */
export function foldName(name: string): string {
  return name.normalize("NFKC").replace(IGNORED, "").toLowerCase().toUpperCase().toLowerCase().normalize("NFKC");
}

/** Why `name` is not one safe path segment on every common filesystem, or null. */
export function nameSegmentProblem(name: string): string | null {
  return segmentProblem(name, { portable: true });
}

/** Letters, marks and digits in any script survive; every other run becomes one `-`. */
export function slugify(text: string, maxLength = 60): string {
  const s = text
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  const cut = [...s].slice(0, maxLength).join("").replace(/-+$/, "");
  if (!cut) return "";
  return isWindowsReservedName(cut) ? `${cut}-` : cut;
}

const TAG_LENGTH = 40;
const TAG_HASH_DIGITS = 8;

function defaultTag(id: string): string {
  const cut = slugify(id, TAG_LENGTH);
  if ([...id].length <= TAG_LENGTH) return cut || "id";
  // The cut lost part of the id, so the hash of the whole id keeps long ids that share their
  // first 40 code points apart without a counter.
  return `${cut.replace(/-+$/, "") || "id"}-${sha256Hex(utf8Bytes(id)).slice(0, TAG_HASH_DIGITS)}`;
}

/**
 * UTF-8 bytes of `text`, code point by code point. A lone surrogate gets its three-byte form
 * of its own, not U+FFFD, so two ids differing only in a lone
 * surrogate hash apart. `TextEncoder` would replace it.
 */
function utf8Bytes(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return out;
}

// SHA-256 (FIPS 180-4), synchronous and with no `node:crypto`, so this module stays browser-safe.
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** Lowercase hex SHA-256 of `bytes`. */
function sha256Hex(bytes: readonly number[]): string {
  // Padding: 0x80, zeros, then the bit length as a 64-bit big-endian integer. An id is far
  // below 2^32 bits, so the high word stays 0.
  const data = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(data.length - 4, bytes.length * 8);
  const h = Uint32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);
  const w = new Uint32Array(64); // a Uint32Array stores every sum modulo 2^32
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
  for (let block = 0; block < data.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!;
      const y = w[i - 2]!;
      w[i] = w[i - 16]! + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10));
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + SHA256_K[i]! + w[i]!) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => {
      h[i] = h[i]! + v;
    });
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}

export function allocateNames(entries: readonly NameEntry[], options: AllocateNamesOptions = {}): Map<string, string> {
  const extOption: unknown = options.ext ?? "";
  if (typeof extOption !== "string") throw new RangeError(`the extension must be a string, got ${typeof extOption}`);
  const rawExt = extOption.replace(/^\./, "");
  if (rawExt !== "" && !EXT.test(rawExt)) throw new RangeError(`extension ${JSON.stringify(options.ext)} must be ASCII letters and digits, in parts joined by dots`);
  const ext = rawExt ? `.${rawExt}` : "";
  const max = options.maxBaseLength ?? 60;
  if (!Number.isInteger(max) || max < 1) throw new RangeError(`maxBaseLength must be a positive integer, got ${max}`);
  const slug = options.slug ?? slugify;
  const tag = options.tag ?? defaultTag;
  const fallback = options.fallback ?? "untitled";
  const policy: unknown = options.onCollision ?? "suffix";
  if (policy !== "suffix" && policy !== "refuse") {
    throw new RangeError(`onCollision must be "suffix" or "refuse", got ${shownValue(policy)}`);
  }
  const refuse = policy === "refuse";
  checkSegment(fallback, "fallback");

  const takenOption: unknown = options.taken;
  if (typeof takenOption === "string") {
    throw new RangeError(`taken must be several names, not one string: ${shownValue(takenOption)}`);
  }
  const taken = new Set([...(options.taken ?? [])].map(foldName));
  const ids = new Set<string>();
  for (const e of entries) {
    if (ids.has(e.id)) throw new RangeError(`two entries share the id ${JSON.stringify(e.id)}`);
    ids.add(e.id);
  }
  // Code point order: plain `.sort()` compares UTF-16 code
  // units, which puts an astral id before U+FF61 and so hands out different counters.
  const sortedIds = [...ids].sort(compareCodePoints);
  const labelOf = new Map(entries.map((e) => [e.id, e.label]));

  // First, every member of a colliding group takes its id tag, the first spelling included,
  // so which entry keeps the bare name can never depend on input order.
  const names = new Map<string, string>();
  const bases = new Map<string, string>();
  const groups = new Map<string, string[]>();
  const tagged = (base: string, id: string) => {
    const t = tag(id);
    checkSegment(t, `tag for ${JSON.stringify(id)}`);
    return `${base}${TAG_SEPARATOR}${t}${ext}`;
  };
  for (const id of sortedIds) {
    const slugged: unknown = slug(labelOf.get(id)!, max);
    if (typeof slugged !== "string") {
      throw new TypeError(`slug of ${JSON.stringify(labelOf.get(id))} is not a string: <${slugged === null ? "null" : typeof slugged}>`);
    }
    let base = slugged;
    if (base === "") {
      if (options.tagFallback) {
        names.set(id, tagged(fallback, id));
        continue;
      }
      base = fallback;
    } else {
      base = avoidDevice(base);
      checkSegment(base, `slug of ${JSON.stringify(labelOf.get(id))}`);
    }
    bases.set(id, base);
    names.set(id, base + ext);
    const k = foldName(base + ext);
    const group = groups.get(k);
    if (group) group.push(id);
    else groups.set(k, [id]);
  }

  if (refuse) {
    const clashes: CollisionGroup[] = [];
    const byName = new Map<string, string[]>();
    for (const id of sortedIds) {
      const k = foldName(names.get(id)!);
      const same = byName.get(k);
      if (same) same.push(id);
      else byName.set(k, [id]);
    }
    for (const [k, members] of byName) {
      if (members.length > 1 || taken.has(k)) clashes.push({ name: names.get(members[0]!)!, ids: members, taken: taken.has(k) });
    }
    if (clashes.length > 0) throw new NameCollisionError(clashes);
  } else {
    for (const [k, members] of groups) {
      if (members.length > 1 || taken.has(k)) {
        for (const id of members) names.set(id, tagged(bases.get(id)!, id));
      }
    }

    // Then the counters. One must never take a name another entry keeps, a taken name, or a
    // counter already issued, so every unique name is reserved before any counter is.
    const count = new Map<string, number>();
    for (const id of sortedIds) {
      const k = foldName(names.get(id)!);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    const inUse = new Set(taken);
    for (const id of sortedIds) {
      const k = foldName(names.get(id)!);
      if (count.get(k) === 1 && !taken.has(k)) inUse.add(k);
    }
    // Every counter below a stem's last one was in use when it was passed over, and `inUse`
    // only grows, so a stem's search resumes there: a group sharing one tag costs linear
    // work, not a restart at 2 for each member.
    const nextCounter = new Map<string, number>();
    for (const id of sortedIds) {
      const name = names.get(id)!;
      const k = foldName(name);
      if (count.get(k) === 1 && !taken.has(k)) continue;
      const stem = name.slice(0, name.length - ext.length);
      let n = nextCounter.get(stem) ?? 2;
      while (inUse.has(foldName(`${stem}-${n}${ext}`))) n++;
      const fresh = `${stem}-${n}${ext}`;
      inUse.add(foldName(fresh));
      nextCounter.set(stem, n + 1);
      names.set(id, fresh);
    }
  }

  const seen = new Set<string>();
  const out = new Map<string, string>();
  for (const e of entries) {
    const name = names.get(e.id)!;
    const problem = nameSegmentProblem(name);
    if (problem !== null) throw new RangeError(`the name for ${JSON.stringify(e.id)} ${problem}: ${JSON.stringify(name)}`);
    const k = foldName(name);
    if (seen.has(k) || taken.has(k)) throw new Error(`allocator invariant broken at ${name}`); // unreachable
    seen.add(k);
    out.set(e.id, name);
  }
  return out;
}

function avoidDevice(base: string): string {
  const word = windowsDeviceStem(base);
  if (word === null) return base;
  // `con` → `con-`; `con.v2` → `con-.v2`: the device word must not stand alone before a dot.
  return `${base.slice(0, word.length)}-${base.slice(word.length)}`;
}

function checkSegment(value: unknown, what: string): void {
  try {
    checkSafeSegment(value as string, { portable: true });
  } catch (err) {
    if (!(err instanceof UnsafePathError)) throw err;
    // Length is checked once, on the finished name, where it is a RangeError.
    if (err.rule === "too-long") return;
    const shown = typeof value === "string" ? JSON.stringify(value) : `<${value === null ? "null" : typeof value}>`;
    throw new TypeError(`${what} ${nameSegmentProblem(value as string)}: ${shown}`, { cause: err });
  }
}
