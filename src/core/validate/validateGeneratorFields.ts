/**
 * Checks for tri-state building placement, improvement features, resources and hills,
 * and for the improvement fields made for beginners (how an improvement is built, its extra yields on a
 * resource, whose land), kept apart from the per-kind validators.
 */

import type { ModComponent, ModProject } from '../types';
import { andList } from '../format';
import { componentTypeName } from '../ids';
import { RESOURCE_TYPES, UNIT_BY_TYPE } from '../schema/catalog';
import { componentChecks, type V } from './shared';
import { baseRow } from '../schema/baseRows';
import { improvementBuildStyle, isInstantBuilder, isWaterImprovement, whoseLandOf, WHOSE_LAND_COLUMNS, WHOSE_LAND_OPTIONS } from '../schema/improvementData';
import { isNew } from '../types';
import { isYes } from '../yes';

/** A builder in words: this mod's unit's name or the game's, else its Type. */
const unitWords = (type: string, v: V) => v.projectItemByType.get(type)?.name.trim() || UNIT_BY_TYPE.get(type)?.label || type;

const BUILDING_AVAILABILITY_MODES: ReadonlySet<string | undefined> = new Set(['everyone', 'unique', 'wonder', 'national', 'freeOnly']);

export function validateGeneratorFields(v: V, c: ModComponent, project: ModProject): void {
  const { err, warn, checkYieldKeys } = componentChecks(v, c);
  if (isNew(c, 'building')) {
    // Its placement rules are Yes/No columns of its row (format 9), checked as every column is.
    // Who can build it (a hand-edited or newer file could hold another word).
    if (!BUILDING_AVAILABILITY_MODES.has(c.ext.availability?.mode)) {
      err(`“Who can build it?” must be Everyone, One civilization, World wonder, National wonder or Nobody (only given free). Choose one.`, 'ext.availability');
    }
    if (typeof c.texts.Quote !== 'undefined' && typeof c.texts.Quote !== 'string') err(`the wonder quote must be words.`, 'texts.Quote');
  }
  // A unit's and an improvement's "Who can build it": everyone or one civilization (a hand-edited file could hold another).
  if ((isNew(c, 'unit') || isNew(c, 'improvement')) && c.ext.availability?.mode !== 'everyone' && c.ext.availability?.mode !== 'unique' && !(isNew(c, 'unit') && c.ext.availability?.mode === 'exclusive')) {
    err(
      isNew(c, 'unit')
        ? `“Who can build it?” must be Everyone, One civilization (replaces a unit) or Extra unit for one civilization. Choose one.`
        : `“Who can build it?” must be Everyone or One civilization. Choose one.`,
      'ext.availability'
    );
  }
  if (isNew(c, 'improvement')) {
    // Its features are a list (format 8), checked as every list is.
    const projectResources = new Set(
      project.components.filter((x) => isNew(x, 'resource')).map((x) => componentTypeName('resource', x, v.prefix))
    );
    const resources = c.ext.resourceTypes ?? [];
    for (const r of resources) {
      if (!RESOURCE_TYPES.has(r) && !projectResources.has(r)) err(`it connects a resource that neither the game nor this mod has (Modders: ${r}). Remove it, or choose another.`, 'ext.resourceTypes');
    }
    if (new Set(resources).size !== resources.length) warn(`a worked resource is listed twice; it is written once.`, 'ext.resourceTypes');

    // How it is built. A sea improvement is always built as Fishing Boats are; its choice is
    // neither shown nor read.
    if (c.ext.buildStyle != null && c.ext.buildStyle !== 'worker' && c.ext.buildStyle !== 'instant' && !isWaterImprovement(c)) {
      err(`“How it is built” must be “A worker spends turns on it” or “Built the way the Academy is built”.`, 'ext.buildStyle');
    }
    const style = improvementBuildStyle(c, project, v.prefix);
    if (isWaterImprovement(c) && c.ext.buildStyle === 'worker') {
      // The choice is not shown for a sea improvement, so the warning names what to change instead: its terrains.
      warn(
        `it goes on Coast or Ocean, so it is built the way Fishing Boats are, from a boat, and “A worker spends turns on it” is not used. To have a worker spend turns on it, take Coast and Ocean out of where it can be built.`,
        'Improvement_ValidTerrains'
      );
    } else if (style === 'instant' && c.ext.buildTime != null) {
      warn(`its build time is not used: it is built at once. Clear the build time, or choose “A worker spends turns on it” under How it is built.`, 'ext.buildTime');
    }
    // The instant way is written as the game writes every Great Person and Work Boat build
    // (Builds.csv: no Time, Kill 1). A builder that is neither may be used up by it.
    if (style === 'instant' && c.ext.buildStyle === 'instant' && !isWaterImprovement(c)) {
      const others = (c.ext.builderUnits ?? []).filter((u) => u && !isInstantBuilder(u, project, v.prefix));
      if (others.length > 0) {
        warn(
          `it is built the way the Academy is built: at once, and using up the unit that builds it (Modders: Builds.Kill = 1). In the game only Great People, the Work Boat and, for a Landmark, the Archaeologist build that way. ${andList(others.map((u) => unitWords(u, v)))} may be used up building it. Choose “A worker spends turns on it”, or let only Great People or the Work Boat build it.`,
          'ext.buildStyle'
        );
      }
    }

    // Extra yields on a resource (Improvement_ResourceType_Yields).
    const seen = new Set<string>();
    for (const r of c.ext.resourceYields ?? []) {
      if (!RESOURCE_TYPES.has(r.resourceType) && !projectResources.has(r.resourceType)) {
        err(`“Extra yields on a resource” has a resource that neither the game nor this mod has (Modders: ${r.resourceType}). Remove that entry, or choose another resource.`, 'ext.resourceYields');
      }
      checkYieldKeys({ [r.yieldType]: r.amount }, 'resource yield', 'ext.resourceYields');
      const key = `${r.resourceType}\u0000${r.yieldType}`;
      if (seen.has(key)) warn(`“Extra yields on a resource” lists the same resource and yield twice; the game keeps only one of the two amounts, not their sum. Remove one.`, 'ext.resourceYields');
      seen.add(key);
    }

    // Whose land: one ownership rule at most (no base improvement sets two).
    const base = baseRow('Improvements', c.row.new);
    const value = (col: string) => (c.columns[col] !== undefined ? c.columns[col] : base?.[col]);
    if (WHOSE_LAND_COLUMNS.some((col) => c.columns[col] !== undefined) && whoseLandOf(value) === undefined) {
      const on = WHOSE_LAND_COLUMNS.filter((col) => isYes(value(col))).map((col) => WHOSE_LAND_OPTIONS.find((o) => o.value === col)!.label);
      warn(`“Whose land” holds two rules at once (${on.join('; ')}); no improvement in the game has more than one. Choose one under More rules.`, 'whoseLand');
    }
  }
}
