/** A project whose mod id is fixed, so the mark in front of its files' names (ids.ts `ownFileName`) is always the same: FC_AB12CD34_. */
import { newProject } from '../../src/core/factory';
import type { ModProject } from '../../src/core/types';

export function markedProject(...of: Parameters<typeof newProject>): ModProject {
  const p = newProject(...of);
  p.properties.guid = 'AB12CD34-0000-4000-8000-000000000000';
  return p;
}
