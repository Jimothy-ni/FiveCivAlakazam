/**
 * The words methods are described with (their categories), and three of them.
 *
 * A *method* is a description of one way a component changes the game database, for the catalogue
 * (core/methodCatalog), the preview and the docs. Nothing is generated or checked from it.
 *
 * The three here are "keyed child-row yields": effects that add a yield to a parent row keyed by a second type (a
 * worked resource, terrain, or specialist). Since format 8 a building's rows of them are
 * lists of its `lists`, written, checked and worded
 * as every list is (generate/childRows.ts, validate/childRows.ts).
 *
 * Kept React/Electron-free like the rest of core.
 */

import type { ComponentKind, ModComponent } from './types';

/**
 * The Civ V behaviour family a method belongs to. This is the vocabulary the app
 * uses to group, search and explain methods.
 */
export type MethodCategory =
  | 'cloneRow'
  | 'childRows'
  | 'overrideBaseClass'
  | 'newRow'
  | 'scalarOverride'
  | 'textRow'
  | 'artAtlasRow'
  | 'freeGrant'
  | 'yieldModifier'
  | 'prerequisiteChain'
  | 'placement'
  | 'mapPlacement'
  | 'aiFlavour'
  | 'startBias'
  | 'compatibility'
  | 'modinfo'
  | 'luaRequired'
  | 'dllRequired';

/** Human label for each behaviour category. */
export const METHOD_CATEGORY_LABELS: Record<MethodCategory, string> = {
  cloneRow: 'New items based on the game’s',
  childRows: 'Lists of an item',
  overrideBaseClass: 'Who can build it, and how many',
  newRow: 'New items of your own',
  scalarOverride: 'Settings and numbers',
  textRow: 'Names and texts',
  artAtlasRow: 'Icons and pictures',
  freeGrant: 'Things given for free',
  yieldModifier: 'Food, production, gold, science, culture and faith',
  prerequisiteChain: 'What it needs first',
  placement: 'Where a city must be',
  mapPlacement: 'Where it lies on the map',
  aiFlavour: 'How computer players use it',
  startBias: 'Where and how a civilization starts',
  compatibility: 'What the mod needs from other mods and packs',
  modinfo: 'The mod’s description file',
  luaRequired: 'Needs a script',
  dllRequired: 'Needs a changed game',
};

/** A reference dimension a method's key column ranges over (the docs' sample key). */
type RefName = 'resources' | 'terrains' | 'specialists';

/**
 * A "keyed child-row yield" method: a child table whose rows are
 * (parent, key, YieldType, Yield), where the key ranges over a reference
 * dimension. Authored rows replace any cloned value for the same (key, yield).
 */
export interface KeyedYieldMethod {
  /** Stable id, e.g. 'building.resource_yield_changes'. */
  id: string;
  /** Short human label for menus/docs. */
  label: string;
  /** Component kinds that can carry this method. */
  componentKinds: ComponentKind[];
  /** Civ V behaviour family (for grouping/search/docs). */
  category: MethodCategory;
  /** Child table the rows live in, e.g. 'Building_ResourceYieldChanges'. */
  table: string;
  /** Parent foreign-key column, e.g. 'BuildingType'. */
  parentColumn: string;
  /** Key column, e.g. 'ResourceType'. */
  keyColumn: string;
  /** Reference dimension the key ranges over (validation + UI options). */
  keyRef: RefName;
  /** Lead phrase for the explain line, e.g. 'Yields from worked resources'. */
  explainLead: string;
  /** What the effect does and does not do, in Civ V terms. */
  limitations: string[];
}

/** The building keyed-yield effects, defined purely as data. */
export const BUILDING_KEYED_YIELD_METHODS: KeyedYieldMethod[] = [
  {
    id: 'building.resource_yield_changes',
    label: 'Yield from each worked resource',
    componentKinds: ['building'],
    category: 'yieldModifier',
    table: 'Building_ResourceYieldChanges',
    parentColumn: 'BuildingType',
    keyColumn: 'ResourceType',
    keyRef: 'resources',
    explainLead: 'Yields from worked resources',
    limitations: [
      'Only resources the city works give it; a city working none gets nothing.',
      'Adds to what the building keeps from the one it is based on; a value set here replaces the kept value for the same resource and yield.',
    ],
  },
  {
    id: 'building.terrain_yield_changes',
    label: 'Yield from each worked terrain tile',
    componentKinds: ['building'],
    category: 'yieldModifier',
    table: 'Building_TerrainYieldChanges',
    parentColumn: 'BuildingType',
    keyColumn: 'TerrainType',
    keyRef: 'terrains',
    explainLead: 'Yields from worked terrain',
    limitations: [
      'Only worked tiles of that terrain give it; a city working none gets nothing.',
    ],
  },
  {
    id: 'building.specialist_yield_changes',
    label: 'Yield from each worked specialist',
    componentKinds: ['building'],
    category: 'yieldModifier',
    table: 'Building_SpecialistYieldChanges',
    parentColumn: 'BuildingType',
    keyColumn: 'SpecialistType',
    keyRef: 'specialists',
    explainLead: 'Yields per specialist',
    limitations: [
      'Applies to each working specialist of the kind in every city of the player, not only the city with the building.',
    ],
  },
];

/** How many rows a method actually contributes for a component (0 = not used). */
export function methodRowCount(method: KeyedYieldMethod, component: ModComponent): number {
  const edit = component.lists?.[method.table];
  return (edit?.added?.length ?? 0) + (edit?.removed?.length ?? 0);
}

// The full method reference docs (docs/methods.md) are generated from the
// descriptive catalogue in core/methodCatalog (renderCatalogDocs), which covers
// every effect, not just these three.
