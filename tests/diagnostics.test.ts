import { describe, it, expect } from 'vitest';
import { classifyError, formatDiagnostic, type Diagnostic } from '../src/main/diagnostics';

describe('export diagnostics', () => {
  it('renders a single-line, machine-readable, secret-free record', () => {
    const d: Diagnostic = { stage: 'export', ok: true, durationMs: 42, components: 3, files: 12, bytes: 3456, warnings: 1 };
    const line = formatDiagnostic(d);
    expect(line).toBe('[fivecam] {"stage":"export","ok":true,"durationMs":42,"components":3,"files":12,"bytes":3456,"warnings":1}');
    expect(line).not.toContain('\n');
  });

  it('carries only a sanitized error category on failure', () => {
    const d: Diagnostic = { stage: 'export', ok: false, durationMs: 7, components: 2, error: 'ENOENT' };
    expect(JSON.parse(formatDiagnostic(d).replace('[fivecam] ', ''))).toEqual(d);
  });
});

describe('classifyError', () => {
  it('maps the export validation error to a marker', () => {
    const e = Object.assign(new Error('3 errors and cannot be exported: …'), { name: 'ExportValidationError' });
    expect(classifyError(e)).toBe('validation');
  });

  it('uses a Node errno code when present (no path)', () => {
    const e = Object.assign(new Error("ENOENT: no such file, open '/home/me/secret/proj/assets/x.png'"), { code: 'ENOENT' });
    expect(classifyError(e)).toBe('ENOENT');
  });

  it('never returns the raw message for a path-bearing wrapped error', () => {
    // writeModToDisk wraps the path into a plain Error with no code.
    const e = new Error('Could not write the mod to “/home/me/MODS/My Mod”: EACCES');
    const category = classifyError(e);
    expect(category).toBe('error');
    expect(category).not.toContain('/home/me');
  });

  it('handles non-Error throws', () => {
    expect(classifyError('boom')).toBe('error');
    expect(classifyError(null)).toBe('error');
  });
});
