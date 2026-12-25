/**
 * Whether a building edit is a world wonder, the one kind of building whose picture the game ever shows: the
 * finished-wonder popup is raised only for a world wonder's class (CvBuildingClasses.cpp 2642, `isWorldWonderClass`,
 * then BUTTONPOPUP_WONDER_COMPLETED_ACTIVE_PLAYER at 2666, or its notification in multiplayer). The editors offer the
 * wonder picture while this holds (or once one is set), validation warns when a picture is set on anything else, and
 * the generators write it either way. Browser-safe.
 */

import { BUILDING_BY_TYPE } from './schema/catalog';
import { isNew, isTweak, type ModComponent } from './types';

/** A new building that is a world wonder (its own class, or a unique replacement of a game wonder), or a change to a game world wonder. */
export function isWorldWonderEdit(c: ModComponent): boolean {
  if (isTweak(c)) return c.area === 'building' && BUILDING_BY_TYPE.get(c.row.existing)?.kind === 'worldWonder';
  if (!isNew(c, 'building')) return false;
  const mode = c.ext.availability.mode;
  return mode === 'wonder' || (mode === 'unique' && BUILDING_BY_TYPE.get(c.row.new)?.kind === 'worldWonder');
}

/** Whether the wonder picture's boxes are shown: on a world wonder, or while a picture or its corner is set. */
export function showsWonderPicture(c: ModComponent): boolean {
  return isWorldWonderEdit(c) || !!c.assets.wonderSplash || c.columns.WonderSplashAnchor !== undefined;
}
