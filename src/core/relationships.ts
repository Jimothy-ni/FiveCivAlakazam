/**
 * Derived component relationships (browser-safe, pure).
 *
 * The authoritative link between a civilization and its unique unit/building/
 * improvement lives on the *child*: `availability.civilizationComponentId`.
 * Rather than also store the reverse list on the civ (which can drift), derive
 * it on demand.
 */

import type { ModComponent, ModProject } from './types';
import { isNew } from './types';

/**
 * The unit/building/improvement components that are unique to a given
 * civilization, in project order. Derived from each child's `availability`,
 * so it can never disagree with the forward link.
 */
export function uniquesForCivilization(project: ModProject, civId: string): ModComponent[] {
  return project.components.filter(
    (c) =>
      (isNew(c, 'unit') || isNew(c, 'building') || isNew(c, 'improvement')) &&
      (c.ext.availability.mode === 'unique' || c.ext.availability.mode === 'exclusive') &&
      c.ext.availability.civilizationComponentId === civId
  );
}
