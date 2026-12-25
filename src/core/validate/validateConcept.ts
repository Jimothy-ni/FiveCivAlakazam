/** Encyclopedia page validation (docs/reference/game-code/encyclopedia-and-screens.md K7, K9, K10). */

import type { ConceptComponent } from '../types';
import { componentChecks, type V } from './shared';
import { conceptChecks } from '../schema/concepts';

export function validateConcept(v: V, c: ConceptComponent): void {
  const { err, warn, todo, checkColumns } = componentChecks(v, c);
  // Its section, place and advisor are columns of its fresh row: blank values, unknown pages and the app's own columns
  // are checked as every column is; its related pages as every list is (./childRows.ts).
  checkColumns(c.columns, 'Concepts', true);
  // Where it is listed, and what breaks the encyclopedia (src/core/schema/concepts.ts).
  for (const check of conceptChecks(v.project, v.prefix, { component: c })) {
    if (check.todo) todo(check.message, check.field);
    else (check.severity === 'error' ? err : warn)(check.message, check.field);
  }
}
