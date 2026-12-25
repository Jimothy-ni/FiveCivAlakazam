/**
 * Safe paths: a general-purpose module, with none of 5CAM's own rules in it. Turn a name or relative path you do
 * not control into a path under a root, lexically and browser-safe: each segment checked with the refusing rule
 * named, absolute / UNC / drive-relative / `..` refused.
 */

export type UnsafePathRule =
  | "type"
  | "empty"
  | "control"
  | "surrogate"
  | "dot-name"
  | "separator"
  | "reserved"
  | "trailing"
  | "device"
  | "confusable"
  | "too-long"
  | "pattern"
  | "absolute"
  | "drive"
  | "parent"
  | "root"
  | "symlink"
  | "escapes";

/** A name or path was refused. `rule` says which rule; `value` is the input. */
export class UnsafePathError extends Error {
  override readonly name = "UnsafePathError";
  constructor(
    message: string,
    readonly rule: UnsafePathRule,
    readonly value: unknown,
  ) {
    super(message);
  }
}

export interface SegmentOptions {
  /** Every common filesystem's rules (default true), or only this host's. */
  readonly portable?: boolean;
  /** An allow-list the whole name must match. */
  readonly pattern?: RegExp;
}

export const MAX_SEGMENT_BYTES = 255;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
/** A lone surrogate: with the `u` flag a well-formed pair is one code point, never `Cs`. */
const LONE_SURROGATE = /\p{Cs}/u;
const SEPARATOR = /[/\\]/;
const RESERVED = /[:*?"<>|]/;
const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.[^]*)?$/i;
const DRIVE = /^[A-Za-z]:/;

function windowsHost(): boolean {
  return (globalThis as { process?: { platform?: unknown } }).process?.platform === "win32";
}

/** `value` for a message: a string as JSON, anything else by its type alone (`JSON.stringify`
 * throws for a BigInt and a cycle). */
function shown(value: unknown): string {
  return typeof value === "string" ? JSON.stringify(value) : `<${typeof value}>`;
}

/**
 * The device word as spelled in `name` if it is a Windows device name, else null. Checked as
 * given and in NFKC (`COM¹` is `COM1`). NFKC can change lengths (`㏌` is `in`), so a word
 * found only in the NFKC form is the shortest start of `name` whose NFKC form begins with it
 * (`con㏌$.txt` → `con㏌$`).
 */
export function windowsDeviceStem(name: string): string | null {
  const plain = DEVICE.exec(name);
  if (plain) return plain[1]!;
  const folded = DEVICE.exec(name.normalize("NFKC"));
  if (!folded) return null;
  const stem = folded[1]!;
  let end = 1; // NFKC can lengthen text (`㏌`) or shorten it (a combining mark composed)
  while (!name.slice(0, end).normalize("NFKC").startsWith(stem)) end += 1;
  return name.slice(0, end);
}

/** True for a Windows device name, with or without an extension (`con`, `NUL.txt`, `COM¹`). */
export function isWindowsReservedName(name: string): boolean {
  return windowsDeviceStem(name) !== null;
}

function fullMatch(pattern: RegExp, value: string): boolean {
  return new RegExp(`^(?:${pattern.source})$`, pattern.flags.replace(/[gmy]/g, "")).test(value);
}

function utf8Length(s: string): number {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return n;
}

function segmentRule(name: unknown, options: SegmentOptions): [UnsafePathRule, string] | null {
  if (typeof name !== "string") return ["type", "is not a string"];
  if (name === "") return ["empty", "is empty"];
  if (CONTROL.test(name)) return ["control", "contains a control character (NUL, a newline, a tab…)"];
  if (LONE_SURROGATE.test(name)) {
    return ["surrogate", "contains a lone surrogate, which no UTF-8 file name can hold"];
  }
  if (name === "." || name === "..") return ["dot-name", "is a relative-directory name"];
  if (SEPARATOR.test(name)) return ["separator", "contains a path separator (/ or \\)"];
  if ((options.portable ?? true) || windowsHost()) {
    if (RESERVED.test(name)) return ["reserved", 'contains a character Windows reserves (: * ? " < > |)'];
    if (/[. ]$/.test(name)) return ["trailing", "ends with a dot or a space"];
    if (isWindowsReservedName(name)) return ["device", "is a Windows device name"];
    const folded = name.normalize("NFKC");
    // Dots and spaces alone, not only `..`: Windows strips `U+FF0E U+FF0E U+3000` to `..` once it is folded.
    if (/^[. ]*$/.test(folded) || SEPARATOR.test(folded) || RESERVED.test(folded)) {
      return [
        "confusable",
        "becomes a relative-directory name, a separator or a reserved character under Unicode normalisation (NFKC)",
      ];
    }
    if (utf8Length(name) > MAX_SEGMENT_BYTES) return ["too-long", `is longer than ${MAX_SEGMENT_BYTES} UTF-8 bytes`];
  }
  if (options.pattern && !fullMatch(options.pattern, name)) {
    return ["pattern", `does not match the allowed pattern ${String(options.pattern)} in full`];
  }
  return null;
}

/** Why `name` is not one safe path segment, or null. See the header. */
export function segmentProblem(name: string, options: SegmentOptions = {}): string | null {
  return segmentRule(name, options)?.[1] ?? null;
}

/** Return `name` if it is one safe path segment; throw `UnsafePathError` otherwise. */
export function checkSegment(name: string, options: SegmentOptions = {}): string {
  const found = segmentRule(name, options);
  if (found) throw new UnsafePathError(`name ${found[1]}: ${shown(name)}`, found[0], name);
  return name;
}

type Split = { readonly segments: string[] } | { readonly rule: UnsafePathRule; readonly message: string };

function relativeRule(path: unknown, options: { readonly portable?: boolean }): Split {
  const refuse = (rule: UnsafePathRule, message: string): Split => ({ rule, message });
  if (typeof path !== "string") return refuse("type", "is not a string");
  if (path === "") return refuse("empty", "is empty");
  if (CONTROL.test(path)) return refuse("control", "contains a control character (NUL, a newline, a tab…)");
  if (SEPARATOR.test(path[0]!)) return refuse("absolute", "is absolute (it starts with a separator: root, UNC or \\\\?\\)");
  if (DRIVE.test(path)) return refuse("drive", "starts with a drive letter (C:x is drive-relative, not relative)");
  const segments = path.split(/[/\\]/).filter((s) => s !== "" && s !== ".");
  if (segments.includes("..")) return refuse("parent", "contains a '..' segment");
  if (segments.length === 0) return refuse("root", "names the root itself");
  for (const segment of segments) {
    const found = segmentRule(segment, { portable: options.portable ?? true });
    if (found) return refuse(found[0], `has a segment that ${found[1]} (${JSON.stringify(segment)})`);
  }
  return { segments };
}

/** Why `path` is not a safe relative path, or null. */
export function relativePathProblem(path: string, options: { readonly portable?: boolean } = {}): string | null {
  const found = relativeRule(path, options);
  return "rule" in found ? found.message : null;
}

/** The segments of a safe relative path (empty and `.` dropped); throws `UnsafePathError`. */
export function splitRelativePath(path: string, options: { readonly portable?: boolean } = {}): string[] {
  const found = relativeRule(path, options);
  if ("rule" in found) throw new UnsafePathError(`path ${found.message}: ${shown(path)}`, found.rule, path);
  return found.segments;
}
