/** Unit validation. */

import { validTrainingLimit } from '../unitLimits';
import { withArticle, quotedName } from '../format';
import { conflictingReplacement } from '../uniqueReplacement';
import type { UnitComponent } from '../types';
import { componentChecks, type V } from './shared';
import { UNIT_BY_TYPE } from '../schema/catalog';
import { baseRow } from '../schema/baseRows';
import { choiceLabel } from '../schema/childTables';
import { DOMAINS } from '../schema/tableFields/choices';
import { spaceshipUnitCheck } from '../schema/projects';

export function validateUnit(v: V, c: UnitComponent): void {
  const { err, checkAsset, checkColumns } = componentChecks(v, c);
  if (!c.row.new) {
    err(`pick the unit it is based on: it keeps that unit’s stats and art.`, 'row');
  } else if (!UNIT_BY_TYPE.has(c.row.new)) {
    err(`the unit it is based on is not in the game (Modders: ${c.row.new}), so the new unit would not be made. Choose another under “Based on”.`, 'row');
  }
  const availability = c.ext.availability;
  if ('trainingLimit' in availability && !validTrainingLimit(availability.mode, availability.trainingLimit)) {
    err(
      availability.mode === 'exclusive'
        ? 'its training limit must be One per player or Unlimited. Choose one.'
        : 'it holds a training limit, which only an extra unit can have. Change “Who can build it?” to another answer and press “Apply change”, then change it back.',
      'ext.availability'
    );
  }
  const restricted = availability.mode === 'unique' || availability.mode === 'exclusive';
  if (restricted && !availability.civilizationComponentId) {
    err(`a unit for one civilization needs a civilization of this mod. Choose one, or set “Who can build it?” to Everyone.`, 'ext.availability');
  } else if (restricted && availability.civilizationComponentId && v.isProjectCiv && !v.isProjectCiv(availability.civilizationComponentId)) {
    err(`the civilization it is for is no longer in this mod, so no one can build it. Choose its civilization again.`, 'ext.availability');
  } else if (c.ext.availability.mode === 'unique' && v.project) {
    const conflict = conflictingReplacement(v.project, c, c.ext.availability.civilizationComponentId);
    if (conflict) err(`${quotedName(conflict.name)} already replaces the same unit for this civilization. Choose another civilization, or change what this one is based on.`, 'ext.availability');
  }
  // Its boxes (its strength, moves, cost, technologies, …): each a column of its row, within the box's limits and a
  // whole number where the column is one, a Type the game or this mod has, as a change's boxes of them.
  checkColumns(c.columns, 'Units', false);
  // A unit that adds a project: its kind needs a limit per player (CvPlayer::canTrain).
  const base = baseRow('Units', c.row.new);
  const baseClass = base?.Class;
  if (availability.mode === 'exclusive' && availability.trainingLimit === 'unlimited'
    && (c.columns.SpaceshipProject === undefined ? base?.SpaceshipProject : c.columns.SpaceshipProject)) {
    err('a spaceship part needs a training limit. Choose One per player, or clear “Spaceship part it adds”.', 'ext.availability');
  }
  const spaceship = availability.mode !== 'exclusive' && spaceshipUnitCheck(c.columns.SpaceshipProject, typeof baseClass === 'string' ? baseClass : undefined);
  if (spaceship) err(spaceship, 'SpaceshipProject');
  checkAsset(c.assets.icon, 'unit icon', 'assets.icon');
  checkAsset(c.assets.flag, 'map flag symbol', 'assets.flag');
  checkUnitShape(v, c);
}

/** What a unit of each domain is called in a sentence ("a land unit"); the box's own words for two of them do not fit before "unit". */
const DOMAIN_UNIT: Record<string, string> = { DOMAIN_HOVER: 'hovering', DOMAIN_IMMOBILE: 'stationary' };

/**
 * Settings that make a broken unit with no error from the game: a ranged
 * strength with no range, a copy moved to another domain, a free promotion that
 * is also removed.
 */
function checkUnitShape(v: V, c: UnitComponent): void {
  const { warn } = componentChecks(v, c);
  // The base row (a game unit); this mod's own unit as a base is not checked.
  const base = baseRow('Units', c.row.new);
  const own = (column: string) => c.columns[column];
  // A ranged strength with no range, and a free promotion also dropped, are rules of the game row (./itemRules).
  // This one is a new unit's: a copy keeps its base's 3D model.
  const domain = own('Domain');
  if (base && typeof domain === 'string' && domain && typeof base.Domain === 'string' && domain !== base.Domain) {
    const words = (d: string) => DOMAIN_UNIT[d] ?? (choiceLabel(DOMAINS, d) ?? d).toLowerCase();
    warn(
      `it is now ${withArticle(words(domain))} unit, but it is based on ${withArticle(words(base.Domain))} unit, so it may keep that unit’s 3D model and animations. Base it on ${withArticle(words(domain))} unit instead.`,
      'Domain'
    );
  }
}
