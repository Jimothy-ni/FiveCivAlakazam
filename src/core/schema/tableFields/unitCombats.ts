/**
 * The UnitCombatInfos table's friendly fields: a unit type, like Melee or Mounted. The game
 * reads only its name besides its identity (CvBaseInfo: Type and Description, docs/reference/game-code/
 * ruins-victories-congress.md Part A); what a type is lies in its lists: the promotions its units can take, and the bonuses
 * buildings, policies, unique abilities and promotions aim at it. So it has no boxes, only its name.
 */

import type { TableFields } from './types';

export const UNIT_COMBATS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description'],
  groups: [],
};
