/**
 * Rows of another mod's list (types.ts OtherModListComponent): a mod read and a list of it chosen, the mod
 * one this mod needs (or, with a warning, only loads after; never one it cannot be used with), and every line checked
 * against the columns 5CAM read (validate/otherMods.ts `checkOtherModRows`).
 */

import type { OtherModListComponent } from '../types';
import { learnedMods, otherModName, otherModTableLabel } from '../otherMods';
import { otherModListTable } from '../otherModItems';
import { checkOtherModRows } from './otherMods';
import { componentChecks, type V } from './shared';

export function validateOtherModList(v: V, c: OtherModListComponent): void {
  const { err, warn } = componentChecks(v, c);
  const project = v.project;
  // Nothing chosen yet writes nothing: said, not refused, as a new item fresh from Add may be exported beside the rest.
  // A list chosen that the mods read no longer make would drop its lines: refused.
  if (!c.ext.table) {
    warn(project && learnedMods(project).length ? 'choose the list whose entries it adds; until then it writes nothing.' : 'no mod has been read, so it writes nothing: choose the mod under Mod properties, Advanced, “If this mod needs another mod” (“Choose an installed mod…”), then its list here.', 'ext.table');
    return;
  }
  const found = project ? otherModListTable(project, c) : undefined;
  if (!found) {
    err(`the list “${otherModTableLabel(c.ext.table)}” (Modders: ${c.ext.table}) was not in the mods when 5CAM last read them, so its entries would not be written. Choose the mod again under Mod properties, Advanced, “If this mod needs another mod”, or choose another list here.`, 'ext.table');
    return;
  }
  const name = otherModName(found.mod);
  if (found.mod.relation === 'block') err(`this mod cannot be used with ${name}, so entries of its list cannot be written. Choose “Needs it” for ${name} under Mod properties.`, 'ext.table');
  else if (found.mod.relation === 'reference') {
    warn(`this mod only loads after ${name} when both are on: for players without it, the list is made empty first, so these entries do nothing. Choose “Needs it” for ${name} under Mod properties if this mod should not run without it.`, 'ext.table');
  }
  const edit = c.lists?.[c.ext.table];
  if (!edit || (!(edit.added?.length) && !(edit.removed?.length) && !edit.removedAll)) {
    warn('it has no entries yet, so it writes nothing.', c.ext.table);
    return;
  }
  checkOtherModRows(v, (severity, message, field) => (severity === 'error' ? err : warn)(message, field), found.mod, found.table, edit, c.ext.table);
}
