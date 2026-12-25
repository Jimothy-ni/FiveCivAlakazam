/** Building validation. */

import { quotedName } from '../format';
import { conflictingReplacement } from '../uniqueReplacement';
import type { BuildingComponent } from '../types';
import { componentTypeName } from '../ids';
import { componentChecks, viewsOf, type V } from './shared';
import { BUILDING_BY_TYPE } from '../schema/catalog';
import { buildingClassOfType, classAsWritten } from '../itemView';
import { ownText } from '../ownColumns';
import { columnLabel } from '../schema/tableFields';
import { checkWonderPicture } from './wonderPicture';

export function validateBuilding(v: V, c: BuildingComponent): void {
  const checks = componentChecks(v, c);
  const { err, checkAsset, checkColumns } = checks;
  if (!c.row.new) {
    err(`pick the building it is based on.`, 'row');
  } else if (!BUILDING_BY_TYPE.has(c.row.new)) {
    err(`the building it is based on is not in the game (Modders: ${c.row.new}), so the new building would not be made. Choose another under “Based on”.`, 'row');
  }
  if (c.ext.availability.mode === 'unique' && !c.ext.availability.civilizationComponentId) {
    err(`a building for one civilization needs a civilization of this mod. Choose one, or set “Who can build it?” to Everyone.`, 'ext.availability');
  } else if (c.ext.availability.mode === 'unique' && c.ext.availability.civilizationComponentId && v.isProjectCiv && !v.isProjectCiv(c.ext.availability.civilizationComponentId)) {
    err(`the civilization it is for is no longer in this mod, so no one can build it. Choose its civilization again.`, 'ext.availability');
  } else if (c.ext.availability.mode === 'unique' && v.project) {
    const conflict = conflictingReplacement(v.project, c, c.ext.availability.civilizationComponentId);
    if (conflict) err(`${quotedName(conflict.name)} already replaces the same building for this civilization. Choose another civilization, or change what this one is based on.`, 'ext.availability');
  }
  // Its boxes (its cost, upkeep, technology, specialist and Great Work slots, placement rules, free building, …):
  // columns of its row, within the box's limits, a whole number where the column is one, a Type the game or this mod
  // has. Its lists (free units, keyed yields, nearby resources, required buildings, …) are checked as every list is
  // (./childRows.ts, format 8); a required building of its own class, a loop of them, a slot kind with no slots and
  // tech-enhanced yields with no technology are rules of the game row (./itemRules).
  checkColumns(c.columns, 'Buildings', false);
  // One that grants a free building of its own class grants itself (Buildings.FreeBuilding is a class).
  const free = ownText(c, 'FreeBuilding');
  if (free && v.project) {
    const ownClass = c.ext.availability.mode === 'unique' ? buildingClassOfType(c.row.new, viewsOf(v)) : componentTypeName('buildingClass', c, v.prefix);
    if (classAsWritten('Buildings', 'FreeBuilding', free, viewsOf(v)) === ownClass) {
      err(`“${columnLabel('Buildings', 'FreeBuilding')}” is its own kind of building, so it would grant itself. Pick a different free building or clear it.`, 'FreeBuilding');
    }
  }
  checkAsset(c.assets.icon, 'building icon', 'assets.icon');
  checkWonderPicture(c, checks);
}
