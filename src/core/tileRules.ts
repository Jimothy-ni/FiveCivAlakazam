import { aOrAn, orList } from './format';

// Format 13 stored the first improvement only.
export type WorkedRule = {
  kind: 'worked'; target: string; improvement: string; cap: number;
  extraImprovements?: string[]; assigned?: boolean; includePillaged?: boolean; tilesPerCopy?: number;
};
export type PlacementRule = {
  kind: 'placement'; deposit: string; triggerTile: 'founding' | 'completion'; chancePercent: number; quantity: number;
};

// BNW Resource_TerrainBooleans, Resource_Feature* and Resources. CanHaveResource
// checks the live terrain, latitude and area size including other mods' changes.
export const deposits = [
  { value: 'RESOURCE_WHEAT', label: 'Wheat', terrain: 'flat Plains or desert Flood Plains', improvement: 'Farm' },
  { value: 'RESOURCE_COW', label: 'Cattle', terrain: 'flat Grassland away from rivers', improvement: 'Pasture' },
  { value: 'RESOURCE_GOLD', label: 'Gold', terrain: 'Grassland, Plains or Desert hills', improvement: 'Mine' },
  { value: 'RESOURCE_SILVER', label: 'Silver', terrain: 'Tundra or Desert hills', improvement: 'Mine' },
  { value: 'RESOURCE_URANIUM', label: 'Uranium', terrain: 'flat land or hills away from rivers, including Forest, Jungle or Marsh', improvement: 'Mine' },
];

export function workedTypes(r: WorkedRule) {
  return [r.improvement, ...(r.extraImprovements ?? [])];
}

export function validWorkedOptions(r: Record<string, unknown>) {
  return (r.extraImprovements === undefined || (Array.isArray(r.extraImprovements) && r.extraImprovements.every(x => typeof x === 'string'))) &&
    (r.assigned === undefined || typeof r.assigned === 'boolean') &&
    (r.includePillaged === undefined || typeof r.includePillaged === 'boolean') &&
    (r.tilesPerCopy === undefined || Number.isFinite(r.tilesPerCopy));
}

export function describeWorked(r: WorkedRule, one: string, choices: {value: string; label: string}[]) {
  const types = workedTypes(r).map(t => choices.find(x => x.value === t)?.label ?? 'missing improvement').map(t => `${aOrAn(t)} ${t}`);
  const n = r.tilesPerCopy ?? 1;
  const tiles = n === 1 ? 'every tile' : `every ${n} tiles`;
  const which = r.assigned ? `of yours that ${n === 1 ? 'belongs' : 'belong'} to the city, whether or not a citizen works ${n === 1 ? 'it' : 'them'}, and ${n === 1 ? 'has' : 'have'}` : `it works that ${n === 1 ? 'has' : 'have'}`;
  return `The city gets ${one} for ${tiles} ${which} ${orList(types)}, up to ${r.cap} in each city. Pillaged ones ${r.includePillaged ? 'count too' : 'do not count'}.`;
}

export function describePlacement(r: PlacementRule) {
  const d = deposits.find(x => x.value === r.deposit);
  if (!d) return 'Choose a supported resource.';
  const where = r.triggerTile === 'founding'
    ? 'When you found a city, each of your tiles next to it with no improvement gets a chance. The tiles stay without an improvement.'
    : `When a worker finishes a ${d.improvement} on your land, that tile gets a chance. If the resource appears, the ${d.improvement} is already connected to it. Other improvements do not count.`;
  // CvPlot.cpp 1848-1945 (canHaveResource); GetResourceType asked without a player names a hidden resource too (CvPlot.cpp 5606).
  return `${where} The chance is ${r.chancePercent}% to place ${r.quantity} ${d.label} on ${d.terrain}, where the game allows it. A city tile, or a tile that already has a resource (even one you cannot see yet), is left out. Each tile gets only one try, and loading a save does not give another.`;
}
