import { UNIT_BY_TYPE } from './schema/catalog';
import { baseRow } from './schema/baseRows';
import { isNew, type BuildingComponent, type UnitComponent, type ModProject } from './types';

/** Different bases (e.g. Library and Royal Library) can claim the same override. */
export function conflictingReplacement(project: ModProject, item: BuildingComponent | UnitComponent, civId: string | null) {
  if (!civId) return undefined;
  const classOf = (base: string) => item.area === 'building' ? baseRow('Buildings', base)?.BuildingClass : baseRow('Units', base)?.Class;
  const key = classOf(item.row.new);
  if (!key) return undefined;
  return project.components.find((other) => {
    if (other.id === item.id || !(isNew(other, 'unit') || isNew(other, 'building')) || other.area !== item.area) return false;
    const a = other.ext.availability;
    return a.mode === 'unique' && a.civilizationComponentId === civId && classOf(other.row.new) === key;
  });
}

/**
 * The catalogue marks civilization overrides, but a non-exclusive unit can also
 * share a class. UnitClasses.csv gives this class one default even for Foreign
 * Legion, whose own catalogue entry has no replaces value. The real-data test
 * checks every selectable base against its class, including this exception.
 */
export function defaultUnitForBase(type: string): string {
  const unitClass = baseRow('Units', type)?.Class;
  if (unitClass === 'UNITCLASS_GREAT_WAR_INFANTRY') return 'UNIT_GREAT_WAR_INFANTRY';
  return UNIT_BY_TYPE.get(type)?.replaces ?? type;
}
