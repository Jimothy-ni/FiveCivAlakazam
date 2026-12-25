/** Resource validation. */

import type { ResourceComponent } from '../types';
import { componentChecks, type V } from './shared';
import { RESOURCE_TYPES } from '../schema/catalog';
import { SCATTER_LABEL } from '../schema/resourcePlacement';
import { SCATTER_FIELD, SCATTER_LIMITS, scatterOf } from '../resourceScatter';

export function validateResource(v: V, c: ResourceComponent): void {
  const { err, checkAsset, checkColumns } = componentChecks(v, c);
  if (!RESOURCE_TYPES.has(c.row.new)) {
    err(`the resource it is based on is not in the game (Modders: ${c.row.new}). Choose another under “Based on”.`, 'row');
  }
  // Its kind (one the game has) and happiness (a whole number) are its boxes, columns of its row as every other.
  checkColumns(c.columns, 'Resources', false);
  // Happiness is a luxury's (all 26 base luxuries give 4; no other resource gives any): a rule of the game row, in ./itemRules.
  if (c.ext.scatterPerCivilization !== undefined && scatterOf(c) === undefined) {
    err(`“${SCATTER_LABEL}” needs a whole number of tiles for each civilization, from ${SCATTER_LIMITS.min} to ${SCATTER_LIMITS.max}.`, SCATTER_FIELD);
  }
  checkAsset(c.assets.icon, 'resource icon', 'assets.icon');
}
