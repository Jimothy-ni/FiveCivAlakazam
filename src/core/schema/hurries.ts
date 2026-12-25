/**
 * HurryInfos (docs/reference/game-code/ruins-victories-congress.md#hurryinfos): the one row
 * that matters is the Gold one, by its name, as the key of the purchase-cost lists of policies and buildings.
 */

import type { ColumnChoices } from './tableFields/types';

/**
 * The ways of paying a purchase-cost list may name (docs/reference/game-code/ruins-victories-congress.md
 * Part D): only Gold works. The game prices a purchase from its rules and looks up the Gold row by name for these lists
 * (CvCity::GetPurchaseCostFromProduction); the Population row is never used by a player.
 */
export const HURRY_GOLD_ONLY: ColumnChoices = { options: [{ value: 'HURRY_GOLD', label: 'Gold' }] };
export const HURRIES: ColumnChoices = { options: [{ value: 'HURRY_GOLD', label: 'Gold' }, { value: 'HURRY_POPULATION', label: 'Population' }] };
export const HURRY_LIMIT_WHY =
  'only gold works here: a player can buy only with gold, never with population';
