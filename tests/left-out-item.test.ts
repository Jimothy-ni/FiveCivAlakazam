import { afterEach, expect, it, vi } from 'vitest';
import { analyzeProject } from '../src/core/analyze';
import { buildMod, ExportValidationError } from '../src/core/build';
import { newProject, newUnit } from '../src/core/factory';

const broken = vi.hoisted(() => ({ on: false }));
vi.mock('../src/core/generate/unit', async (real) => {
  const m = await real<Record<string, unknown>>();
  return Object.fromEntries(Object.entries(m).map(([name, v]) => [name, typeof v === 'function' && /^generate/.test(name)
    ? (...a: unknown[]) => { if (broken.on) throw new Error('stopped'); return (v as (...x: unknown[]) => unknown)(...a); } : v]));
});
afterEach(() => { broken.on = false; });

it('an item whose writing stops is an error: Health does not call the mod ready, and no mod is made without it', () => {
  const project = { ...newProject('Isles', 'T'), components: [newUnit('Raider')] };
  const build = () => buildMod(project, () => Buffer.alloc(0), { includeArt: false });
  const before = analyzeProject(project).health;
  expect(before).toMatchObject({ errors: 0, exportReady: true });
  expect(build().files.length).toBeGreaterThan(0);
  broken.on = true;
  expect(analyzeProject(project).health).toMatchObject({ errors: 1, warnings: before.warnings, exportReady: false });
  expect(build).toThrow(ExportValidationError);
  expect(build).toThrow(/“Raider”: something in it could not be written/);
});
