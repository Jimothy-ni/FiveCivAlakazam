import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildMod } from '../src/core/build';
import { generateMod } from '../src/core/generate';
import { newProject, newTechnology } from '../src/core/factory';
import type { ValidationIssue } from '../src/core/types';
import { pickEdit } from './support/lists';

// Lets a test make validation also report issues the generator reports, so the
// build's merge really meets two identical warnings. Off by default: validation
// then runs unchanged.
const echo = vi.hoisted(() => ({ issues: [] as ValidationIssue[] }));
vi.mock('../src/core/validate', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/core/validate')>();
  return { ...real, validateProject: (...args: Parameters<typeof real.validateProject>) => [...real.validateProject(...args), ...echo.issues] };
});

afterEach(() => {
  echo.issues = [];
});

/**
 * Export must report every non-error issue the live preview shows — both
 * generator warnings and validation warnings — not just `generated.warnings`.
 */
describe('buildMod warning reporting', () => {
  it('includes validation warnings, not only generator warnings', () => {
    // A project with no components has no errors, but validateProject raises a
    // warning ("no parts yet"). The generator emits no such warning, so this
    // can only reach the report if validation warnings are merged in.
    const project = newProject('Empty Mod', 'Me');
    const result = buildMod(project, () => Buffer.alloc(0), { includeArt: false });

    expect(result.warnings.some((w) => /no parts yet/.test(w.message))).toBe(true);
  });

  it('reports a warning raised by both validation and the generator once', () => {
    // A technology that requires nothing draws a generator warning. Make
    // validation raise the identical warning too.
    const project = newProject('Tech Mod', 'Me');
    const tech = newTechnology('Floating Lore');
    tech.lists = { ...tech.lists, Technology_PrereqTechs: pickEdit('PrereqTech', []) };
    project.components.push(tech);
    const generatorWarnings = generateMod(project).warnings;
    expect(generatorWarnings.length).toBeGreaterThan(0);
    echo.issues = generatorWarnings.map((w) => ({ ...w }));

    const result = buildMod(project, () => Buffer.alloc(0), { includeArt: false });

    for (const w of generatorWarnings) {
      expect(result.warnings.filter((r) => r.severity === w.severity && r.componentId === w.componentId && r.message === w.message)).toHaveLength(1);
    }
    const keys = result.warnings.map((w) => `${w.severity} ${w.componentId ?? ''} ${w.message}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
