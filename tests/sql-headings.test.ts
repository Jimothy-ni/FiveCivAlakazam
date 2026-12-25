/** No heading over nothing in the SQL a mod is written with: each comment line that opens a part has a statement under it. */

import { expect, it } from 'vitest';
import { newProject, newPromotion } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import type { ModComponent, ModProject } from '../src/core/types';
import { ALL_PROJECTS } from './support/fixtureProjects';

/** The headings (a comment after a blank line) with no statement before the next blank line and comment, or the end. */
function emptyHeadings(sql: string): string[] {
  const parts = sql.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  // The file's opening comment stands alone.
  return parts.slice(1).filter((part) => part.split('\n').every((l) => l.trim().startsWith('--')));
}
const inProject = (p: ModProject) => generateMod(p).files.filter((f) => f.path.endsWith('.sql')).flatMap((f) => emptyHeadings(String(f.content)).map((h) => `${f.path}: ${h}`));

it('a new promotion no unit kind can take has no “Which units can take it” heading', () => {
  const p = newProject('Headings', 'Test');
  const promotion = newPromotion('Drill');
  promotion.columns = { ...promotion.columns, CannotBeChosen: 1 };
  p.components.push(promotion);
  const sql = generateMod(p).files.filter((f) => f.path.endsWith('.sql')).map((f) => String(f.content)).join('\n');
  expect(sql).toContain('UnitPromotions');
  expect(sql).not.toContain('Which units can take it');
});

it('no fresh item of any kind, and no example or fixture, writes one', () => {
  const out: string[] = [];
  for (const kind of COMPONENT_KINDS.filter((k) => k !== 'tweak')) {
    const p = newProject('Headings', 'Test');
    p.components.push((COMPONENT_DEFS[kind] as { create: (n?: string) => ModComponent }).create(`Item ${kind}`));
    out.push(...inProject(p));
  }
  for (const e of ALL_PROJECTS) out.push(...inProject(e.build()));
  expect(out).toEqual([]);
});
