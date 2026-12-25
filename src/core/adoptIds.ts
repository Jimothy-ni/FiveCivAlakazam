/** Taking the database names an export fixed into a project that has none for those items yet. Browser-safe and pure. */

import { settleTypes } from './references';
import { type CivilizationComponent, isNew, kindOf, type ModProject } from './types';

/**
 * Take the database identities an export froze (`exported`) into the current
 * project, for components that have none yet. Matched by component id, and
 * taken as exported rather than re-derived, because names may have changed
 * while the export ran; the reducer then moves the links with them, as after any edit (settleTypes). Returns
 * the same project when there is nothing to take. `over`: also in place of the names it has.
 */
export function adoptFrozenIds(project: ModProject, exported: ModProject, over = false): ModProject {
  const byId = new Map(exported.components.map((c) => [c.id, c]));
  let changed = false;
  const blank = (s: string | undefined) => !(s && s.trim());
  const takes = (own: string | undefined, theirs: string | undefined): theirs is string => !blank(theirs) && (blank(own) || (over && own !== theirs));
  const components = project.components.map((c) => {
    const from = byId.get(c.id);
    if (!from || kindOf(from) !== kindOf(c)) return c;
    let next = c;
    if (takes(next.dbName, from.dbName)) next = { ...next, dbName: from.dbName };
    if (isNew(next, 'civilization') && isNew(from, 'civilization')) {
      const civ: CivilizationComponent = next;
      let { leader, ability } = civ.ext;
      if (takes(leader.dbName, from.ext.leader.dbName)) leader = { ...leader, dbName: from.ext.leader.dbName };
      if (takes(ability.dbName, from.ext.ability.dbName)) ability = { ...ability, dbName: from.ext.ability.dbName };
      if (leader !== civ.ext.leader || ability !== civ.ext.ability) next = { ...civ, ext: { ...civ.ext, leader, ability } };
    }
    if (next !== c) changed = true;
    return next;
  });
  let properties = project.properties;
  // An empty prefix is fixed too.
  const prefix = exported.properties.frozenTypePrefix;
  if (prefix !== undefined && (properties.frozenTypePrefix === undefined || (over && properties.frozenTypePrefix !== prefix))) {
    properties = { ...properties, frozenTypePrefix: prefix };
    changed = true;
  }
  return changed ? { ...project, properties, components } : project;
}

/** {@link adoptFrozenIds} for a project on its way to the disk: its links move with the names at once. */
export function withFrozenIds(project: ModProject, exported: ModProject, over = false): ModProject {
  const next = adoptFrozenIds(project, exported, over);
  const settled = next === project ? undefined : settleTypes(project, next);
  return settled ? { ...next, components: settled.components } : next;
}
