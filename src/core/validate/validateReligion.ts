/**
 * Religion validation: its columns are the app's (none a box), so what is
 * checked is its icon and its words; its name clashing with a game religion's (Buddhism, the Pantheon) is the general
 * check of names the game already has (validate/index.ts).
 */

import type { ReligionComponent } from '../types';
import { componentChecks, type V } from './shared';
import { fieldLabel } from '../schema/fieldLabels';
import { GAME_RELIGION_NAMES } from '../schema/religions';
import { DB_TYPE_PACKAGES } from '../schema/civ5db.generated';

export function validateReligion(v: V, c: ReligionComponent): void {
  const { warn, checkAsset, checkColumns, todo } = componentChecks(v, c);
  checkColumns(c.columns, 'Religions', true);
  // The Religions table ships with Gods & Kings and with Brave New World (each defines it): either is enough. Its label is
  // the game's own religions' (the Pantheon's, which every game with religions has), read from the game's files
  // (DB_TYPE_PACKAGES: "Gods & Kings or Brave New World expansion"), so it is a reason in packageNeeds as any base is.
  // On its name box: a new religion's one control that is about the religion itself.
  v.checkPackage(c.id, c.name, 'a religion', DB_TYPE_PACKAGES.RELIGION_PANTHEON ?? null, 'name');
  checkAsset(c.assets.icon, 'religion icon', 'assets.icon');
  // A name the game's religions have: it shows twice in the founding screen and the Civilopedia (which lists religions
  // by their name in lower case, CivilopediaScreen.lua 1320), whatever the identifier prefix makes of its game name.
  const same = GAME_RELIGION_NAMES.get(c.name.trim().toLowerCase());
  if (same) warn(`it is named like the game’s own ${same}, so players would see two religions of that name in the founding screen and the Civilopedia. Give it a name of its own.`, 'name');
  if (!c.assets.icon) {
    todo(`it has no icon, so a plain stand-in shows on its city banners and in the founding screen. Import one under “${fieldLabel('religion', 'assets.icon')?.label ?? 'Icon'}”.`, 'assets.icon');
  }
}
