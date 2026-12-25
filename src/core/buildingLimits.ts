import type { BuildingAvailability } from './types';
import { BUILDING_BY_TYPE } from './schema/catalog';

/** Only a new class gets explicit limits. A replacement shares the game's existing class. */
export function buildingLimits(mode: BuildingAvailability['mode']) {
  if (mode === 'unique') return undefined;
  return {
    MaxGlobalInstances: mode === 'wonder' ? 1 : -1,
    MaxTeamInstances: -1,
    MaxPlayerInstances: mode === 'national' ? 1 : -1,
  };
}

export function buildingLimitWords(baseType: string, mode: BuildingAvailability['mode']): string {
  const limits = buildingLimits(mode);
  if (!limits) {
    const base = BUILDING_BY_TYPE.get(baseType);
    if (!base) return 'Choose the building it is based on to see its limits.';
    const kind = BUILDING_BY_TYPE.get(base.replaces ?? baseType)?.kind;
    if (kind === 'worldWonder') return 'It shares the original wonder’s limit of one worldwide.';
    if (kind === 'nationalWonder') return 'It shares the original wonder’s limit of one per civilization.';
    return 'It uses the original building’s limits, with no separate wonder limit.';
  }
  if (limits.MaxGlobalInstances === 1) return 'Every player can try, but only one can be built in the whole world.';
  if (limits.MaxPlayerInstances === 1) return 'Each player can build one. Other requirements still apply.';
  if (mode === 'freeOnly') return 'Nobody can build it. It can only be given free.';
  return 'A separate building for everyone, with no world, team or player limit. Other requirements still apply.';
}
