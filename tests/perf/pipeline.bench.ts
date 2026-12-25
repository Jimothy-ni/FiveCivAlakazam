/**
 * Performance baseline for the core pipeline. Run with `npm run benchmark`
 * (vitest's bench runner; excluded from `npm test`). These are relative local
 * baselines for catching regressions before/after a refactor — not CI gates.
 */

import { bench, describe } from 'vitest';
import { generateMod } from '../../src/core/generate';
import { validateProject } from '../../src/core/validate';
import { analyzeProject } from '../../src/core/analyze';
import { buildMod } from '../../src/core/build';
import { loadProject } from '../../src/core/migrate';
import { zipArchive } from '../../src/core/vendor/modules/zip';
import { makeBenchProject } from './fixtures';

const noArt = { includeArt: false } as const;
const noAssets = () => Buffer.alloc(0);

for (const n of [10, 100, 500]) {
  describe(`${n} components`, () => {
    const project = makeBenchProject(n);
    const serialized = JSON.stringify(project);
    const built = buildMod(project, noAssets, noArt);

    bench('loadProject (parse + migrate + normalise)', () => {
      loadProject(JSON.parse(serialized));
    });
    bench('validateProject', () => {
      validateProject(project);
    });
    bench('generateMod', () => {
      generateMod(project);
    });
    bench('analyzeProject', () => {
      analyzeProject(project);
    });
    bench('buildMod (no art)', () => {
      buildMod(project, noAssets, noArt);
    });
    bench('zipArchive', () => {
      zipArchive(built.files, built.folderName);
    });
    bench('JSON serialise (save)', () => {
      JSON.stringify(project);
    });
  });
}
