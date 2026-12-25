/** A building's wonder picture and its corner, new or a change to a game wonder (art/pictures.ts, core/wonderPicture.ts). */

import type { ModComponent } from '../types';
import { kindOf } from '../types';
import { fieldLabel } from '../schema/fieldLabels';
import { columnLabel } from '../schema/tableFields';
import { WONDER_SPLASH_ANCHORS } from '../schema/tableFields/choices';
import { isWorldWonderEdit } from '../wonderPicture';
import type { componentChecks } from './shared';

/**
 * Its picture: missing or small (checkPicture); set on a building that is not a world wonder, whose picture the game
 * never shows (a warning: the editor offers it only on a world wonder, so this is a building that stopped being one);
 * its corner one of the four the editor offers.
 */
export function checkWonderPicture(c: ModComponent, checks: ReturnType<typeof componentChecks>): void {
  const { err, warn, checkPicture } = checks;
  const label = fieldLabel(kindOf(c), 'assets.wonderSplash')?.label ?? 'Wonder picture';
  checkPicture(c.assets, 'wonderSplash', label, 'assets.wonderSplash');
  const anchor = c.columns.WonderSplashAnchor;
  // CvBuildingClasses.cpp 2640-2666: the popup is for a world wonder; WonderPopup.lua 39 alone draws the picture.
  if ((c.assets.wonderSplash || anchor !== undefined) && !isWorldWonderEdit(c)) {
    warn(`it is not a world wonder, and the game shows a “${label}” only when a world wonder is finished. Make it a world wonder, or remove the picture.`, c.assets.wonderSplash ? 'assets.wonderSplash' : 'WonderSplashAnchor');
  }
  if (anchor !== undefined && anchor !== null && !(WONDER_SPLASH_ANCHORS.options ?? []).some((o) => o.value === anchor)) {
    err(`“${columnLabel('Buildings', 'WonderSplashAnchor')}” must be one of the four corners it offers (Modders: ${String(anchor)}). Choose one.`, 'WonderSplashAnchor');
  }
}
