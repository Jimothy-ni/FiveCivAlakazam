import { newProject } from '../../src/core/factory';
import { settleTypes } from '../../src/core/references';
import type { ModComponent } from '../../src/core/types';

/** Old Type to new Type for what renaming one of `components` (its new version `after`) moves. */
export function movedBy(after: ModComponent, components: readonly ModComponent[]): ReadonlyMap<string, string> {
  const project = { ...newProject('M', 'me'), components: [...components] };
  project.properties.typePrefix = '';
  return settleTypes(project, { ...project, components: components.map((c) => (c.id === after.id ? after : c)) })?.moved ?? new Map<string, string>();
}
