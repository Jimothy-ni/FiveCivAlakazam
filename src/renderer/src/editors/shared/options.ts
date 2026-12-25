import { COMMON_PROMOTIONS, ERAS, GREAT_WORK_SLOT_TYPES, TECHNOLOGIES, SPECIALIST_TYPES, YIELD_TYPES } from '../../../../core/schema/civ5data';
import { DB_PROMOTIONS } from '../../../../core/schema/civ5db.generated';
import { buildingOptionGroups, buildingPrereqOptionGroups, featureOptionGroups, improvementCloneOptionGroups, regionOptionGroups, resourceOptionGroups, terrainOptionGroups, unitOptionGroups } from '../../../../core/schema/catalog';

export const TECH_OPTIONS = TECHNOLOGIES.map((t) => ({ value: t.type, label: t.label }));

export const ERA_OPTIONS = ERAS.map((e) => ({ value: e.type, label: e.label }));

// Clone-source pickers, grouped by era with unique-replacement and DLC
// annotations cross-referenced from the game database catalog.
export const UNIT_OPTION_GROUPS = unitOptionGroups();

export const BUILDING_OPTION_GROUPS = buildingOptionGroups();

export const BUILDING_PREREQ_OPTION_GROUPS = buildingPrereqOptionGroups();

export const RESOURCE_OPTION_GROUPS = resourceOptionGroups();

export const TERRAIN_OPTION_GROUPS = terrainOptionGroups();

export const IMPROVEMENT_CLONE_OPTION_GROUPS = improvementCloneOptionGroups();

export const FEATURE_OPTION_GROUPS = featureOptionGroups();

export const REGION_OPTION_GROUPS = regionOptionGroups();

export const SPECIALIST_OPTIONS = SPECIALIST_TYPES.map((s) => ({ value: s.type, label: s.label }));

export const GREAT_WORK_SLOT_OPTIONS = GREAT_WORK_SLOT_TYPES.map((g) => ({ value: g.type, label: g.label }));

export const YIELD_OPTIONS = YIELD_TYPES.map((y) => ({ value: y.type, label: y.label }));

export const COMMON_PROMOTION_TYPES = new Set(COMMON_PROMOTIONS.map((p) => p.type));

export const OTHER_PROMOTIONS = DB_PROMOTIONS.filter((p) => !COMMON_PROMOTION_TYPES.has(p.type));

/**
 * Narrow grouped options down to those not already chosen, dropping any group
 * left empty — the adder dropdowns only ever offer what isn't on the list yet.
 */
export function remainingGroups<T extends { value: string }>(
  groups: { label: string; options: T[] }[],
  used: Set<string>
): { label: string; options: T[] }[] {
  return groups.map((g) => ({ label: g.label, options: g.options.filter((o) => !used.has(o.value)) })).filter((g) => g.options.length > 0);
}
