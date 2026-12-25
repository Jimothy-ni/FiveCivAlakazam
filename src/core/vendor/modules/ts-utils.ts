/**
 * TypeScript utilities: a general-purpose module, with none of 5CAM's own rules in it. Small TypeScript helpers,
 * shared once: `assertNever`, branded types, ids (`newId`, `randomId`); a seeded random generator and shuffle
 * (`seededRandom`, `shuffled`); Unicode case folding (`caseFold`), code-point order and graphemes; type checks
 * (`isRecord`, `isPlainObject`, `isThenable`); a deep freeze, a frozen copy of a JSON-shaped value, a Map or Set
 * that really is read-only; HTML escaping, the XML 1.0 character and lone-surrogate checks; any value, error or
 * type shown for a message, never throwing; Python's white space and `str.strip()`; SQLite's ASCII-only lowering; a
 * `$` path step; the types of a parse result (`Result`, `FieldError`).
 */

/**
 * Exhaustiveness guard for a discriminated union. Put it in the `default` branch
 * of a `switch` on the discriminant: if a new variant is added and left
 * unhandled, `x` is no longer `never` and this call FAILS TO COMPILE — the
 * missing case is caught at build time, not runtime.
 *
 *   switch (shape.kind) {
 *     case "circle": return ...;
 *     case "square": return ...;
 *     default: return assertNever(shape); // compile error if a kind is unhandled
 *   }
 */
export function assertNever(x: never): never {
  throw new Error(`unhandled variant: ${shownValue(x)}`);
}

/**
 * Nominal typing on top of a structural primitive. `Brand<string, "UserId">` is
 * assignable-from a plain string only via an explicit cast, so a raw string (or a
 * different branded id) cannot be passed where a `UserId` is expected — the brand
 * exists only in the type system and costs nothing at runtime.
 *
 *   type UserId = Brand<string, "UserId">;
 *   type OrderId = Brand<string, "OrderId">;
 *   const u = "u_123" as UserId;   // deliberate: mint at the boundary
 *   takesOrderId(u);               // compile error — UserId is not OrderId
 */
export type Brand<T, K extends string> = T & { readonly __brand: K };

/** One problem in a value that was read: where it is and what is wrong there. */
export interface FieldError {
  /** Dotted path to the bad field, such as `time.end` or `regions[1]`; `""` is the value itself. */
  readonly path: string;
  readonly message: string;
}

/** What a reader of untrusted data returns: the value, or every problem found. */
export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly errors: readonly FieldError[] };

/**
 * A prefixed, collision-resistant id: `<prefix>_<uuid>`. The prefix makes ids
 * self-describing in logs and lets you tell one id-space from another at a glance.
 * Uses the Web Crypto global (`crypto.randomUUID`), available in browsers and in
 * Node ≥ 19, so it needs no `node:crypto` import and works in either environment.
 * Pair with `Brand` to make the result nominally typed:
 *
 *   const id = newId("usr") as UserId;
 */
export function newId(prefix: string): string {
  return `${prefix}_${globalThis.crypto.randomUUID()}`;
}

/**
 * A deterministic pseudo-random generator: mulberry32 over a 32-bit state. The same seed
 * yields the same sequence on every run and every engine, so generated fixtures, example
 * files and test data are byte-stable. NOT for security.
 *
 *   const random = seededRandom("unique-warrior"); // a string seed: a slug, a name
 *   const again = seededRandom(42);                // or an integer in [0, 2^32 - 1]
 *   random();                                      // 0 <= x < 1, always the same x first
 *
 * A string seed is hashed as `seededRng` (exampleTools.ts) hashes it.
 */
export function seededRandom(seed: number | string): () => number {
  let state: number;
  if (typeof seed === "string") {
    let h = 1779033703 ^ seed.length;
    for (let i = 0; i < seed.length; i++) {
      h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    state = h >>> 0;
  } else if (typeof seed === "number" && Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) {
    state = seed;
  } else {
    throw new RangeError("seededRandom: the seed must be a string or an integer from 0 to 2^32 - 1");
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A shuffled copy of `items` (Fisher-Yates), drawing from `random` — pass `seededRandom(seed)`
 * for a reproducible order, or `Math.random` for a throwaway one. `items` is not changed.
 * The index is `floor(random() * (i + 1))`, not an integer modulo, so a generator with a small
 * output range cannot bias it the way `lcg() % (i + 1)` can.
 */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const r = random();
    // `false`, `null` and `"0.5"` compare as numbers in [0, 1); only a number is a draw
    if (typeof r !== "number" || !(r >= 0 && r < 1)) throw new RangeError("shuffled: random() must return a number in [0, 1)");
    const j = Math.floor(r * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * Compare two strings by Unicode code point: -1, 0 or 1. The order Python's `sorted()` gives
 * `str`. `a < b`
 * compares UTF-16 code units instead, which differs once a string mixes U+E000-U+FFFF with
 * characters beyond U+FFFF. A lone surrogate compares as its own value.
 */
export function compareCodePoints(a: string, b: string): number {
  const ia = a[Symbol.iterator]();
  const ib = b[Symbol.iterator]();
  for (;;) {
    const ca = ia.next();
    const cb = ib.next();
    if (ca.done === true) return cb.done === true ? 0 : -1;
    if (cb.done === true) return 1;
    const pa = ca.value.codePointAt(0)!;
    const pb = cb.value.codePointAt(0)!;
    if (pa !== pb) return pa < pb ? -1 : 1;
  }
}

/** Grapheme clusters, by `Intl.Segmenter` when present (an approximate fallback otherwise). */
export function graphemes(text: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Seg !== undefined) {
    return Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
  }
  // Fallback: a code point plus any following marks, ZWJ-joined code points and variation
  // selectors. Approximate (no Hangul syllable or regional-indicator pairing rules).
  const out: string[] = [];
  let joinNext = false;
  for (const ch of text) {
    const attach = joinNext || ch === "\u200d" || /^\p{M}$/u.test(ch); // variation selectors are \p{Mn}
    if (attach && out.length > 0) out[out.length - 1] += ch;
    else out.push(ch);
    joinNext = ch === "\u200d";
  }
  return out;
}

/** Any object that is not null and not an array: a `Date`, a `Map` or a class instance too. */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** An object whose prototype is `Object.prototype` or null: what a literal or `JSON.parse` makes. */
export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v) as unknown;
  return proto === Object.prototype || proto === null;
}

let idCounter = 0;
/**
 * `crypto.randomUUID()`, or where it is missing (a page served over plain HTTP is not a
 * secure context, so it has no `randomUUID`) `<prefix>-<time>-<counter>-<random>`: unique in
 * this process, NOT unguessable. Use `newId` where a missing `randomUUID` should throw.
 */
export function randomId(prefix = "id"): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.floor(Math.random() * 36 ** 6).toString(36)}`;
}

/**
 * Freeze a value and everything inside it that is a plain object or an array, and return it.
 * Cycle-safe and iterative (any depth). Goes on into a child of an object that is already
 * frozen. Reads property values through their descriptors, so a getter is never called; values
 * under symbol and non-enumerable keys are frozen too. Leaves alone, and does not go into,
 * anything else: typed arrays (freezing a non-empty one throws), `Map`, `Set`, `Date`, class
 * instances, functions, and a Proxy that is revoked or whose traps throw.
 */
export function deepFreeze<T>(value: T): T {
  const seen = new WeakSet<object>();
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const v = stack.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    try {
      if (!Array.isArray(v) && !isPlainObject(v)) continue;
      Object.freeze(v);
      for (const key of Reflect.ownKeys(v)) {
        const d = Object.getOwnPropertyDescriptor(v, key);
        if (d !== undefined && "value" in d) stack.push(d.value);
      }
    } catch {
      // only a Proxy throws here
    }
  }
  return value;
}

function refuseWrites(fn: string, kind: "Map" | "Set", target: object, label: string, methods: readonly string[]): void {
  if (!(kind === "Map" ? target instanceof Map : target instanceof Set)) throw new TypeError(`${fn}: ${label} is not a ${kind}`);
  if (!Object.isExtensible(target)) throw new TypeError(`${fn}: ${label} is already frozen, sealed or not extensible`);
  for (const method of methods) {
    // An own, non-writable, non-configurable, non-enumerable property shadows the prototype's.
    Object.defineProperty(target, method, {
      value: () => {
        throw new TypeError(`${label}: ${method} is not allowed`);
      },
    });
  }
  Object.freeze(target);
}

/**
 * Escape text for HTML: `&` first (so an entity in the input is shown, not decoded), then
 * `< > " '`. Safe in element text and in a quoted attribute value; not in a URL, a script or
 * a style, which need their own rules.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// XML 1.0's Char production, negated: C0 controls but tab, LF and CR; U+FFFE and U+FFFF; and a
// lone surrogate (UTF-16 that no encoder can write; a paired one is an astral character).
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/**
 * The first character XML 1.0 cannot carry, escaped or not (`&#1;` is not well-formed either):
 * `{ index, codePoint }` (a UTF-16 index; a lone surrogate's own code unit), or null when every
 * character may be written. `escapeHtml` does not check this; an XML or SVG writer calls both.
 */
export function xmlInvalidChar(text: string): { readonly index: number; readonly codePoint: number } | null {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  const m = XML_INVALID.exec(text);
  return m === null ? null : { index: m.index, codePoint: m[0].charCodeAt(0) };
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/**
 * The first lone surrogate in `text` (a high surrogate with no low one after it, or a low one
 * with no high one before it): `{ index, codePoint }`, a UTF-16 index and the unit itself, or
 * null. No UTF-8 encoder can write one. The lookarounds matter: a
 * plain `[\uD800-\uDFFF]` without the `u` flag also matches both halves of every astral character.
 */
export function firstLoneSurrogate(text: string): { readonly index: number; readonly codePoint: number } | null {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  const m = LONE_SURROGATE.exec(text);
  return m === null ? null : { index: m.index, codePoint: m[0].charCodeAt(0) };
}

/**
 * The 29 characters Python's `str.isspace()` is true for and `str.strip()` removes, as the body
 * of a regular-expression character class (`new RegExp(`[${PY_SPACE_CLASS}]+`)`), written in
 * escapes. `String.prototype.trim` and `\s` keep U+001C–U+001F and U+0085 and take U+FEFF,
 * which Python keeps.
 */
export const PY_SPACE_CLASS = "\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_SPACE = new RegExp(`^[${PY_SPACE_CLASS}]$`);

/** True when `ch` is one character of `PY_SPACE_CLASS` (Python's `ch.isspace()`). */
export function isPySpace(ch: string): boolean {
  return PY_SPACE.test(ch);
}

/**
 * `text` with the characters Python's `str.strip()` removes taken off both ends. Not `trim()`: see `PY_SPACE_CLASS`. Linear: an index walk
 * from each end (a `\s+$`-style pattern backtracks over every inner run).
 */
export function pyStrip(text: string): string {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  let start = 0;
  let end = text.length;
  while (start < end && PY_SPACE.test(text[start]!)) start += 1;
  while (end > start && PY_SPACE.test(text[end - 1]!)) end -= 1;
  return text.slice(start, end);
}

// What Python's str.isprintable() refuses: the "Other" and "Separator" categories, but the space.
const UNPRINTABLE = /(?! )[\p{C}\p{Z}]/gu;

/** `text` with each unprintable character as Python's escape. Which
 * characters count follows the runtime's Unicode version. */
export function oneLine(text: string): string {
  return text.replace(UNPRINTABLE, (c) => {
    if (c === "\n") return "\\n";
    if (c === "\r") return "\\r";
    if (c === "\t") return "\\t";
    const code = c.codePointAt(0)!;
    const hex = code.toString(16);
    if (code <= 0xff) return `\\x${hex.padStart(2, "0")}`;
    if (code <= 0xffff) return `\\u${hex.padStart(4, "0")}`;
    return `\\U${hex.padStart(8, "0")}`;
  });
}

const UNSHOWN = "<could not be shown as text>";

function partText(read: () => unknown): string {
  try {
    return String(read());
  } catch {
    return UNSHOWN;
  }
}

/**
 * What was thrown, for a message, never throwing: `name: message` for an `Error` (the name
 * alone when the message is empty, as `String(err)` gives it), else its `String`. A part whose
 * getter or `toString` throws (a null-prototype object, a revoked Proxy) is
 * `<could not be shown as text>`; the thrown value's own code runs only inside a `try`.
 */
export function errorText(err: unknown): string {
  let isError = false;
  try {
    isError = err instanceof Error;
  } catch {
    // a revoked Proxy throws from `instanceof`: not an Error
  }
  if (!isError) return partText(() => err);
  const name = partText(() => (err as Error).name);
  const message = partText(() => (err as Error).message);
  return message === "" ? name : `${name}: ${message}`;
}

/**
 * An `Error`'s message alone, for a sentence that already says what failed; anything else, and an
 * `Error` whose message cannot be read, as `errorText` gives it. Never throws.
 */
export function messageText(err: unknown): string {
  try {
    if (err instanceof Error) return String(err.message);
  } catch {
    // a revoked Proxy, or a message that cannot be read
  }
  return errorText(err);
}

/**
 * A value's type for a message, never throwing: its class's name (`Map`, `Date`, `Array`), read
 * from its prototype's `constructor`, else its `typeof` (`null` as "null"); an object whose
 * prototype has no named constructor, or whose reading throws, is "non-plain object".
 */
export function typeName(value: unknown): string {
  if (value === null) return "null";
  if (typeof value !== "object") return typeof value;
  try {
    const name = (Object.getPrototypeOf(value) as { constructor?: { name?: unknown } } | null)?.constructor?.name;
    if (typeof name === "string" && name !== "") return name;
  } catch {
    // a revoked Proxy, or a constructor getter that throws
  }
  return "non-plain object";
}

/** A key as Python's `repr` writes a str in a path: single quotes, `\` and `'` escaped. */
function keyRepr(key: string): string {
  return `'${key.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/**
 * A deep-frozen copy of a JSON-shaped value that shares no container with it: null, a boolean, a number (NaN kept), a string, an array or a plain
 * object (null prototype kept; a `__proto__` key stays a key) with string keys, at any depth
 * (iterative). A container reached twice is copied at each place. Anything else throws
 * `TypeError` naming its path, `name` first (`ctx['when'] holds a Date, ...`): a `Map`, `Set`,
 * `Date`, typed array, class instance, function, bigint, `undefined`, an array hole or named
 * property, a getter (never called), a symbol key, a cycle.
 */
export function frozenJsonCopy(value: unknown, name = "value"): unknown {
  const holder: Record<string, unknown> = {};
  const active = new Set<object>(); // the containers being copied, for the cycle check
  type Entry = ["enter", unknown, string, Record<string, unknown> | unknown[], string | number] | ["exit", object];
  const stack: Entry[] = [["enter", value, name, holder, "value"]];
  while (stack.length > 0) {
    const entry = stack.pop()!;
    if (entry[0] === "exit") {
      active.delete(entry[1]);
      continue;
    }
    const [, source, path, target, key] = entry;
    let copy: unknown;
    const kind = typeof source;
    if (source === null || kind === "boolean" || kind === "number" || kind === "string") {
      copy = source;
    } else if (Array.isArray(source) || isPlainObject(source)) {
      if (active.has(source)) throw new TypeError(`${path} holds a cycle back to an enclosing container`);
      active.add(source);
      stack.push(["exit", source]);
      const keys = Reflect.ownKeys(source);
      if (keys.some((k) => typeof k === "symbol")) throw new TypeError(`${path} holds a key of type symbol; keys must be strings`);
      const read = (k: string, at: string): unknown => {
        const d = Object.getOwnPropertyDescriptor(source, k);
        if (d !== undefined && !("value" in d)) throw new TypeError(`${at} is a getter, not a JSON-shaped value`);
        return d?.value;
      };
      const children: Entry[] = [];
      if (Array.isArray(source)) {
        const last = keys.at(-1) as string; // "length", unless a named property was added after it
        if (last !== "length") throw new TypeError(`${path}[${keyRepr(last)}] is a named property of an array, not a JSON-shaped value`);
        const out: unknown[] = new Array<unknown>(source.length);
        for (let i = 0; i < source.length; i++) {
          const at = `${path}[${i}]`;
          children.push(["enter", read(String(i), at), at, out, i]);
        }
        copy = out;
      } else {
        const out: Record<string, unknown> = Object.getPrototypeOf(source) === null ? Object.create(null) : {};
        for (const k of keys as string[]) {
          const at = `${path}[${keyRepr(k)}]`;
          children.push(["enter", read(k, at), at, out, k]);
        }
        copy = out;
      }
      stack.push(...children.reverse());
    } else {
      throw new TypeError(`${path} holds ${source === undefined ? "undefined" : `a ${typeName(source)}`}, not a JSON-shaped value`);
    }
    if (Array.isArray(target)) target[key as number] = copy;
    else Object.defineProperty(target, key, { value: copy, enumerable: true }); // not `=`: a "__proto__" key stays a key
  }
  return deepFreeze(holder.value);
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** A key's step in a `$` path: `.name` for an ASCII identifier,
 * otherwise `["key"]` as JSON.stringify writes it (a lone surrogate as `\udxxx`). */
export function pathStep(key: string): string {
  return IDENTIFIER.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;
}

/** `text` with A–Z lowered and nothing else: how SQLite compares names (`É`, the Kelvin sign
 * and `İ` are kept, where `toLowerCase` folds them onto other names). */
export function asciiLower(text: string): string {
  return text.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/**
 * The code point that ends just before UTF-16 index `i` (a surrogate pair whole, a lone
 * surrogate itself), or undefined at the start.
 */
export function codePointBefore(text: string, i: number): string | undefined {
  const low = text.charCodeAt(i - 1);
  if (low >= 0xdc00 && low <= 0xdfff) {
    const high = text.charCodeAt(i - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.slice(i - 2, i);
  }
  return text[i - 1];
}

/**
 * True for what `await` would wait on: an object or function whose `then` is a function. A
 * Promise from another realm, or any other thenable, is one; `instanceof Promise` misses both.
 * A `then` getter that throws throws here too, as it does in `await`.
 */
export function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/**
 * A value for a message, never a throw: JSON where JSON can write it, a BigInt as `1n`, NaN and
 * the infinities as themselves (JSON writes each as `null`), else its text (`undefined`,
 * `Symbol(s)`); a value JSON.stringify throws for (a cycle, a BigInt inside) is "an object JSON
 * cannot write", or "a function ..." for a function. `JSON.stringify` alone throws a `TypeError`
 * for a BigInt.
 */
export function shownValue(value: unknown): string {
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return typeof value === "function" ? "a function JSON cannot write" : "an object JSON cannot write";
  }
}

/**
 * Make a Map read-only in place and return it: `Object.freeze` alone leaves `set`, `delete` and
 * `clear` working, so each is shadowed by an own method that throws
 * `TypeError("<label>: <method> is not allowed")`, then the Map is frozen. `Map.prototype.set.call`
 * still writes (the guard is an own property); copy the Map first when that matters.
 */
export function readOnlyMap<K, V>(map: Map<K, V>, label: string): ReadonlyMap<K, V> {
  refuseWrites("readOnlyMap", "Map", map, label, ["set", "delete", "clear"]);
  return map;
}

/** `readOnlyMap` for a Set: `add`, `delete` and `clear` throw, the same way and with the same limit. */
export function readOnlySet<T>(set: Set<T>, label: string): ReadonlySet<T> {
  refuseWrites("readOnlySet", "Set", set, label, ["add", "delete", "clear"]);
  return set;
}

let foldTable: Map<number, string> | null = null;

function buildFoldTable(): Map<number, string> {
  const table = new Map<number, string>();
  for (const run of FOLD_RUNS.split(",")) {
    const [start, count, delta, step] = run.split(".").map((n) => parseInt(n, 36)) as [number, number, number, number];
    for (let i = 0, cp = start; i < count; i++, cp += step) table.set(cp, String.fromCodePoint(cp + delta));
  }
  for (const row of FOLD_FULL.split(",")) {
    const [cp, to] = row.split(":") as [string, string];
    table.set(parseInt(cp, 36), String.fromCodePoint(...to.split(" ").map((n) => parseInt(n, 36))));
  }
  return table;
}

/**
 * Unicode full case folding, exactly as Python's `str.casefold` does it: the C and F rows of
 * CaseFolding.txt for `CASE_FOLD_UNICODE_VERSION` ("ß" and "ẞ" → "ss", "ﬁ" → "fi", "İ" → "i\u0307",
 * final "ς" → "σ", "ı" kept, Cherokee small letters → capitals). Context-free (no final-sigma
 * rule) and not Turkic ("I" → "i"). A lone surrogate is kept as it is. For matching text that
 * should ignore letter case; it is not lower-casing for display, and it does not normalise
 * (compose with `normalize("NFKC")` for that).
 */
export function caseFold(text: string): string {
  if (typeof text !== "string") throw new TypeError(`caseFold takes a string, got ${text === null ? "null" : typeof text}`);
  foldTable ??= buildFoldTable();
  let out = "";
  for (const ch of text) out += foldTable.get(ch.codePointAt(0)!) ?? ch;
  return out;
}

// BEGIN GENERATED CASE FOLDING (do not edit by hand)
/** The Unicode version of the case-folding table below: 17.0.0. */
export const CASE_FOLD_UNICODE_VERSION = "17.0.0";
// 1481 one-code-point folds (status C) in 199 runs; 104 full folds (status F).
const FOLD_RUNS =
  "1t.q.w.1,51.1.lj.1,5c.n.w.1,60.7.w.1,74.o.1.2,8i.3.1.2,8p.8.1.2,96.n.1.2,ag.1.-3d.1,ah.3.1.2,an." +
  "1.-7g.1,ap.1.5u.1,aq.2.1.2,au.1.5q.1,av.1.1.1,ax.2.5p.1,az.1.1.1,b2.1.27.1,b3.1.5m.1,b4.1.5n.1,b" +
  "5.1.1.1,b7.1.5p.1,b8.1.5r.1,ba.1.5v.1,bb.1.5t.1,bc.1.1.1,bg.1.5v.1,bh.1.5x.1,bj.1.5y.1,bk.3.1.2," +
  "bq.1.62.1,br.1.1.1,bt.1.62.1,bw.1.1.1,by.1.62.1,bz.1.1.1,c1.2.61.1,c3.2.1.2,c7.1.63.1,c8.1.1.1,c" +
  "c.1.1.1,ck.1.2.1,cl.1.1.1,cn.1.2.1,co.1.1.1,cq.1.2.1,cr.9.1.2,da.9.1.2,dt.1.2.1,du.2.1.2,dy.1.-2" +
  "p.1,dz.1.-1k.1,e0.k.1.2,f4.1.-3m.1,f6.9.1.2,fu.1.8bv.1,fv.1.1.1,fx.1.-4j.1,fy.1.8bs.1,g1.1.1.1,g" +
  "3.1.-5f.1,g4.1.1x.1,g5.1.1z.1,g6.5.1.2,n9.1.38.1,og.2.1.2,om.1.1.1,ov.1.38.1,p2.1.12.1,p4.3.11.1" +
  ",p8.1.1s.1,pa.2.1r.1,pd.h.w.1,pv.9.w.1,qq.1.1.1,r3.1.8.1,r4.1.-u.1,r5.1.-p.1,r9.1.-f.1,ra.1.-m.1" +
  ",rc.c.1.2,s0.1.-1i.1,s1.1.-1c.1,s4.1.-1o.1,s5.1.-1s.1,s7.1.1.1,s9.1.-7.1,sa.1.1.1,sd.3.-3m.1,sg." +
  "g.28.1,sw.w.w.1,v4.h.1.2,wa.r.1.2,xs.1.f.1,xt.7.1.2,y8.1c.1.2,10x.12.1c.1,3a8.12.5ls.1,3bb.1.5ls" +
  ".1,3bh.1.5ls.1,3y0.6.-8.1,5mo.1.-4su.1,5mp.1.-4st.1,5mq.1.-4sk.1,5mr.2.-4si.1,5mt.1.-4sj.1,5mu.1" +
  ".-4sc.1,5mv.1.-4ro.1,5mw.1.r7n.1,5mx.1.1.1,5n4.17.-2bk.1,5od.3.-2bk.1,5xc.23.1.2,61n.1.-1m.1,61s" +
  ".1c.1.2,64o.8.-8.1,654.6.-8.1,65k.8.-8.1,660.8.-8.1,66g.6.-8.1,66x.4.-8.2,67c.8.-8.1,69k.2.-8.1," +
  "69m.2.-22.1,69q.1.-5j9.1,6a0.4.-2e.1,6ag.2.-8.1,6ai.2.-2s.1,6aw.2.-8.1,6ay.2.-34.1,6b0.1.-7.1,6b" +
  "c.2.-3k.1,6be.2.-3i.1,6jq.1.-5st.1,6ju.1.-6gv.1,6jv.1.-6di.1,6k2.1.s.1,6lc.g.g.1,6mb.1.1.1,792.q" +
  ".q.1,8ow.1c.1c.1,8rk.1.1.1,8rm.1.-8af.1,8rn.1.-2xy.1,8ro.1.-89z.1,8rr.3.1.2,8rx.1.-8bg.1,8ry.1.-" +
  "8al.1,8rz.1.-8bj.1,8s0.1.-8bi.1,8s2.1.1.1,8s5.1.1.1,8se.2.-8cf.1,8sg.1e.1.2,8vf.2.1.2,8vm.1.1.1," +
  "wu8.n.1.2,ww0.e.1.2,x0i.7.1.2,x0y.v.1.2,x2x.2.1.2,x31.1.-r9g.1,x32.5.1.2,x3f.1.1.1,x3h.1.-wmg.1," +
  "x3k.2.1.2,x3q.a.1.2,x4a.1.-wn8.1,x4b.1.-wnj.1,x4c.1.-wnf.1,x4d.1.-wn5.1,x4e.1.-wn8.1,x4g.1.-wlu." +
  "1,x4h.1.-wmi.1,x4i.1.-wlx.1,x4j.1.ps.1,x4k.8.1.2,x50.1.-1c.1,x51.1.-wn7.1,x52.1.-raw.1,x53.2.1.2" +
  ",x57.1.-wo7.1,x58.8.1.2,x5o.1.-wu9.1,x6d.1.1.1,xv4.28.-tzk.1,1ee9.q.w.1,1fcw.14.14.1,1fhs.10.14." +
  "1,1fn4.b.13.1,1fng.f.13.1,1fnw.7.13.1,1fo4.2.13.1,1h1c.1f.1s.1,1h74.m.w.1,1jfk.w.w.1,20cg.w.w.1," +
  "20f4.p.r.1,2olc.y.y.1";
const FOLD_FULL =
  "67:37 37,8g:2x lj,95:jg 32,ds:2y lo,pc:qh lk ld,q8:qt lk ld,13b:12d 136,61i:2w mp,61j:38 lk,61k:" +
  "3b lm,61l:3d lm,61m:2p ji,61q:37 37,66o:qt lv,66q:qt lv lc,66s:qt lv ld,66u:qt lv n6,680:64g qh," +
  "681:64h qh,682:64i qh,683:64j qh,684:64k qh,685:64l qh,686:64m qh,687:64n qh,688:64g qh,689:64h " +
  "qh,68a:64i qh,68b:64j qh,68c:64k qh,68d:64l qh,68e:64m qh,68f:64n qh,68g:65c qh,68h:65d qh,68i:6" +
  "5e qh,68j:65f qh,68k:65g qh,68l:65h qh,68m:65i qh,68n:65j qh,68o:65c qh,68p:65d qh,68q:65e qh,68" +
  "r:65f qh,68s:65g qh,68t:65h qh,68u:65i qh,68v:65j qh,68w:674 qh,68x:675 qh,68y:676 qh,68z:677 qh" +
  ",690:678 qh,691:679 qh,692:67a qh,693:67b qh,694:674 qh,695:675 qh,696:676 qh,697:677 qh,698:678" +
  " qh,699:679 qh,69a:67a qh,69b:67b qh,69e:67k qh,69f:q9 qh,69g:q4 qh,69i:q9 n6,69j:q9 n6 qh,69o:q" +
  "9 qh,69u:67o qh,69v:qf qh,69w:q6 qh,69y:qf n6,69z:qf n6 qh,6a4:qf qh,6aa:qh lk lc,6ab:qh lk ld,6" +
  "ae:qh n6,6af:qh lk n6,6aq:qt lk lc,6ar:qt lk ld,6as:qp lv,6au:qt n6,6av:qt lk n6,6b6:67w qh,6b7:" +
  "qx qh,6b8:r2 qh,6ba:qx n6,6bb:qx n6 qh,6bg:qx qh,1dkw:2u 2u,1dkx:2u 2x,1dky:2u 30,1dkz:2u 2u 2x," +
  "1dl0:2u 2u 30,1dl1:37 38,1dl2:37 38,1dlf:12s 12u,1dlg:12s 12d,1dlh:12s 12j,1dli:132 12u,1dlj:12s" +
  " 12l";
// END GENERATED CASE FOLDING
