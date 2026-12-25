/**
 * The live analysis runs on every edit. Validation's output-collision check
 * needs the generated mod; it must reuse the analysis's own generation rather
 * than generate the whole mod a second time per keystroke.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/core/generate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/core/generate')>();
  return { ...actual, generateMod: vi.fn(actual.generateMod) };
});

import { generateMod } from '../src/core/generate';
import { analyzeProject } from '../src/core/analyze';
import { validateProject } from '../src/core/validate';
import { sampleProject } from './support/sampleProject';

describe('generation per analysis', () => {
  it('generates the mod once per analysis', () => {
    const { project } = sampleProject();
    vi.mocked(generateMod).mockClear();
    analyzeProject(project);
    expect(vi.mocked(generateMod)).toHaveBeenCalledTimes(1);
  });

  it('still generates for itself when validation is called alone', () => {
    const { project } = sampleProject();
    vi.mocked(generateMod).mockClear();
    validateProject(project);
    expect(vi.mocked(generateMod)).toHaveBeenCalledTimes(1);
  });
});
