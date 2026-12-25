/**
 * Structured, secret-free diagnostics for the export path. Captures only the
 * stage, outcome, duration and a few counts — never project content, file
 * names, or filesystem paths — so a failure can be diagnosed from logs without
 * leaking the user's work. Kept Electron-free so it can be unit-tested directly.
 */

export interface Diagnostic {
  stage: 'export';
  ok: boolean;
  durationMs: number;
  /** Number of components in the project. */
  components: number;
  /** Files written (text + art + .modinfo), when the build got that far. */
  files?: number;
  /** Total bytes across those files. */
  bytes?: number;
  /** Non-error issues reported by the build. */
  warnings?: number;
  /** Sanitized failure category (see {@link classifyError}) — never the raw message. */
  error?: string;
}

/**
 * Reduce a thrown value to a safe diagnostic category. The raw `Error.message`
 * is deliberately not logged: export failures wrap filesystem paths (e.g.
 * `writeModToDisk`'s `The mod could not be written to "…/MODS/My Mod"`) and asset ids
 * into their text. Returns the export-validation marker, a Node errno code when
 * one is present (ENOENT/EACCES/…, which carry no path), or a generic bucket.
 */
export function classifyError(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { name?: unknown; code?: unknown };
    if (e.name === 'ExportValidationError') return 'validation';
    if (typeof e.code === 'string' && e.code) return e.code;
  }
  return 'error';
}

/** A single-line, machine-readable rendering for the log. */
export function formatDiagnostic(d: Diagnostic): string {
  return `[fivecam] ${JSON.stringify(d)}`;
}

/** Emit a diagnostic to the process log. */
export function logDiagnostic(d: Diagnostic): void {
  console.info(formatDiagnostic(d));
}
