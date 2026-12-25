import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { generateMod } from '../src/core/generate';
import type { ModProject } from '../src/core/types';
import { fullProject, tweakProject } from './support/goldenProjects';

const GOLDEN_DIR = join(__dirname, 'golden');

/** Serialise every generated file to one deterministic blob for snapshotting. */
function snapshot(project: ModProject): string {
  return generateMod(project)
    .files.map((f) => `===== ${f.path} =====\n${f.content}`)
    .join('\n');
}

function assertGolden(name: string, project: ModProject) {
  const expected = snapshot(project);
  const file = join(GOLDEN_DIR, `${name}.txt`);
  if (process.env.UPDATE_GOLDEN) {
    mkdirSync(GOLDEN_DIR, { recursive: true });
    writeFileSync(file, expected);
    return;
  }
  expect(readFileSync(file, 'utf8')).toBe(expected);
}

describe('golden generated output', () => {
  it('matches the full civilization project (UPDATE_GOLDEN=1 to refresh)', () => {
    assertGolden('full-civ', fullProject());
  });

  it('matches the tweak-only project (UPDATE_GOLDEN=1 to refresh)', () => {
    assertGolden('tweak-only', tweakProject());
  });
});
