/** A change edited by hand to a row that is no row of the game, but a word JavaScript gives every object: said, never thrown. */

import { expect, it } from 'vitest';
import { everyChangeAreaProject } from './support/coverageProjects';
import { analyzeProject } from '../src/core/analyze';
import { loadProject } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';

it.each(['constructor', '__proto__', 'toString'])('“%s” as the game row of a change', (word) => {
  const all = JSON.stringify(everyChangeAreaProject());
  const count = everyChangeAreaProject().components.length;
  let tried = 0;
  for (let i = 0; i < count; i++) {
    const p = JSON.parse(all) as { components: { area: string; columns: Record<string, unknown>; row: { existing?: unknown } }[] };
    const c = p.components[i]!;
    if (typeof c.row.existing !== 'string') continue;
    c.row.existing = word;
    // The units that can do a build are looked up when its time is changed.
    if (c.area === 'build') c.columns.Time = 300;
    p.components = [c];
    const project = loadProject(p);
    expect(() => validateProject(project), c.area).not.toThrow();
    expect(() => analyzeProject(project), c.area).not.toThrow();
    tried++;
  }
  expect(tried).toBeGreaterThan(50);
});
