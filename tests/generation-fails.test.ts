/** Files that cannot be made cannot be checked: that is an error of its own, never a mod with no problem. */
import { expect, it, vi } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';

vi.mock('../src/core/generate', async (original) => ({
  ...(await original<typeof import('../src/core/generate')>()),
  generateMod: () => {
    throw new Error('broken');
  },
}));

it('is said once, with the reason', () => {
  const p = { ...newProject('M', 'me'), components: [newUnit('Wolf')] };
  expect(validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([expect.stringMatching(/files could not be made.*\(broken\)/)]);
});
