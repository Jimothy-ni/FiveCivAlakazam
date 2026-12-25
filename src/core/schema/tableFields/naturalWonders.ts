/**
 * The Natural_Wonder_Placement table's friendly fields: where a new random map may place each
 * of the game's 17 natural wonders. Written from the table's columns, one box each. Only the
 * map scripts read the table, never the game's code (AssignStartingPlots.lua, PlaceNaturalWonders and
 * CanBeThisNaturalWonderType; docs/reference/game-code/ruins-victories-congress.md Part C), so a change applies to maps the
 * game makes after it, not to a saved game, a WorldBuilder map or a scenario. Every example a hint gives is in CITED.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { f, n } from './build';

/** The editor's tab ids, in order. */
export const NATURAL_WONDER_TABS = { basics: 'basics', centre: 'centre', around: 'around', reshape: 'reshape' } as const;

/**
 * The two wonders placed by special rules of their own (EligibilityMethodNumber and TileChangesMethodNumber 1 and 2:
 * NaturalWondersCustomMethods.lua): the map script reads none of their own-tile, neighbour, coast or reshaping rules
 * (AssignStartingPlots.lua 5262-5269, 5988). Checked against the table by tests/combat-types-ruins-wonders.test.ts.
 */
export const NATURAL_WONDERS_OWN_METHOD: readonly string[] = ['FEATURE_REEF', 'FEATURE_GIBRALTAR'];

/** The groups of "its own tile": its "can be any" switch and the values it may be (CanBeThisNaturalWonderType). */
export const NATURAL_WONDER_CORE_GROUPS = [
  { any: 'CoreTileCanBeAnyPlotType', words: 'land or water shape', columns: ['CoreTileCanBeFlatland', 'CoreTileCanBeHills', 'CoreTileCanBeMountain', 'CoreTileCanBeOcean'] },
  { any: 'CoreTileCanBeAnyTerrainType', words: 'terrain', columns: ['CoreTileCanBeGrass', 'CoreTileCanBePlains', 'CoreTileCanBeDesert', 'CoreTileCanBeTundra', 'CoreTileCanBeSnow', 'CoreTileCanBeShallowWater', 'CoreTileCanBeDeepWater'] },
  { any: 'CoreTileCanBeAnyFeatureType', words: 'feature', columns: ['CoreTileCanBeNoFeature', 'CoreTileCanBeForest', 'CoreTileCanBeJungle', 'CoreTileCanBeOasis', 'CoreTileCanBeFloodPlains', 'CoreTileCanBeMarsh', 'CoreTileCanBeIce', 'CoreTileCanBeAtoll'] },
] as const;

/** The groups of "the tiles around it": the switch that makes them count, and each tile kind's four columns. */
export const NATURAL_WONDER_AROUND_GROUPS = [
  { id: 'aroundPlot', care: 'AdjacentTilesCareAboutPlotTypes', kinds: ['Flatland', 'Hills', 'Mountain', 'HillsPlusMountains', 'Ocean'] },
  { id: 'aroundTerrain', care: 'AdjacentTilesCareAboutTerrainTypes', kinds: ['Grass', 'Plains', 'Desert', 'Tundra', 'Snow', 'ShallowWater', 'DeepWater'] },
  { id: 'aroundFeature', care: 'AdjacentTilesCareAboutFeatureTypes', kinds: ['NoFeature', 'Forest', 'Jungle', 'Oasis', 'FloodPlains', 'Marsh', 'Ice', 'Atoll'] },
] as const;

/**
 * The switch the map script reads before a "needs at least" count of a tile kind: its own "Needs …", but for the ocean
 * the grassland one (a slip in AssignStartingPlots.lua 5519-5523; AdjacentTilesRequireDeepWater is never read).
 */
export function aroundNeedsColumn(kind: string): string {
  return kind === 'DeepWater' ? 'AdjacentTilesRequireGrass' : `AdjacentTilesRequire${kind}`;
}

/** The columns of one tile kind of "the tiles around it", in the order its row shows them (a column the map never reads left out). */
export function aroundRowColumns(kind: string): string[] {
  return [...(kind === 'DeepWater' ? [] : [`AdjacentTilesRequire${kind}`]), `RequiredNumberOfAdjacent${kind}`, `AdjacentTilesAvoid${kind}`, `MaximumAllowedAdjacent${kind}`];
}

/** Pairs of the first rules where "Needs" wins: with both on, the map scripts read only the first (an else-if). */
export const NATURAL_WONDER_EITHER_OR = [
  ['RequireBiggestLandmass', 'AvoidBiggestLandmass'],
  ['RequireFreshWater', 'AvoidFreshWater'],
  ['RequireLandAdjacentToOcean', 'AvoidLandAdjacentToOcean'],
  ['RequireLandOnePlotInland', 'AvoidLandOnePlotInland'],
  ['RequireLandTwoOrMorePlotsInland', 'AvoidLandTwoOrMorePlotsInland'],
  ['ChangeCoreTileToMountain', 'ChangeCoreTileToFlatland'],
  ['ChangeCoreTileTerrainToGrass', 'ChangeCoreTileTerrainToPlains'],
] as const;

export const NATURAL_WONDER_PLACEMENT_FIELDS: TableFields = {
  featured: ['ID', 'NaturalWonderType'],
  hidden: [
    {
      column: 'EligibilityMethodNumber',
      reason: 'A special rule for where it may go. Only the Great Barrier Reef and the Rock of Gibraltar have one. Every other wonder has -1, which means the settings here decide.',
    },
    {
      column: 'TileChangesMethodNumber',
      reason: 'Which special rule of the map scripts reshapes its tiles: only two exist, written for the Great Barrier Reef (which also places its second tile) and the Rock of Gibraltar.',
    },
    {
      column: 'AdjacentTilesRequireDeepWater',
      reason: /* AssignStartingPlots.lua 5519-5523 */ 'The map script never reads it: a slip in the game’s own script tests the ocean count under “Needs grassland next to it” instead, so this switch does nothing.',
    },
  ],
  tabs: [
    { id: NATURAL_WONDER_TABS.basics, label: TAB_NAMES.basics },
    { id: NATURAL_WONDER_TABS.centre, label: 'Its own tile' },
    { id: NATURAL_WONDER_TABS.around, label: 'The tiles around it' },
    { id: NATURAL_WONDER_TABS.reshape, label: 'Reshaping the land' },
  ],
  groups: [
    {
      id: 'often',
      label: 'How often',
      tab: NATURAL_WONDER_TABS.basics,
      fold: 'open',
      numbers: [
        n(
          'OccurrenceFrequency',
          'How often it is chosen',
          'Higher: chosen more often. 0: never. Most of the game’s wonders: 10.\nEach point is one more ticket in the draw against the other wonders that could go on the map. The Fountain of Youth has 1, El Dorado 2.',
          0
        ),
      ],
    },
    {
      id: 'land',
      label: 'Land, sea and coast',
      tab: NATURAL_WONDER_TABS.basics,
      fold: 'open',
      intro: 'Where a “Needs” and an “Avoids” of the same thing are both on, only the “Needs” counts.',
      flagsHeading: 'Land, sea and coast',
      flags: [
        f('RequireBiggestLandmass', 'Needs the biggest continent', 'Yes: only on the biggest landmass, on a map with a big enough ocean.\nThe biggest ocean must cover more than a quarter of the map; on other maps this rule is skipped.'),
        f('AvoidBiggestLandmass', 'Avoids the biggest continent', 'Yes: never on the biggest landmass, on a map with a big enough ocean.\nThe biggest ocean must cover more than a quarter of the map; on other maps this rule is skipped.'),
        f('RequireFreshWater', 'Needs fresh water', 'Only on a tile with fresh water (a river, a lake or an oasis next to it).'),
        f('AvoidFreshWater', 'Avoids fresh water', 'Never on a tile by a river or lake, or with fresh water. Every natural wonder of the game has it.'),
        f(
          'LandBased',
          'Goes on land',
          'Yes: never on water. No: on water too, if its tile’s shape allows it.\nThe six coast rules below are read only with Yes. Krakatoa has No.'
        ),
        f('RequireLandAdjacentToOcean', 'Needs the coast', 'Only on land next to the sea.'),
        f('AvoidLandAdjacentToOcean', 'Avoids the coast', 'Never on land next to the sea.'),
        f('RequireLandOnePlotInland', 'Needs to be one tile inland', 'Only on land one tile from the coast.'),
        f('AvoidLandOnePlotInland', 'Avoids being one tile inland', 'Never on land one tile from the coast.'),
        f('RequireLandTwoOrMorePlotsInland', 'Needs to be two or more tiles inland', 'Only on land at least two tiles from the coast.'),
        f('AvoidLandTwoOrMorePlotsInland', 'Avoids being two or more tiles inland', 'Never on land two or more tiles from the coast.'),
      ],
    },
    {
      id: 'centrePlot',
      label: 'Its tile’s shape',
      tab: NATURAL_WONDER_TABS.centre,
      fold: 'open',
      flagsHeading: 'The shape of its tile',
      flags: [
        f('CoreTileCanBeAnyPlotType', 'Any shape', 'Yes: any, and the choices below do not count. No: only those set to Yes below. It is about the wonder’s own tile.'),
        f('CoreTileCanBeFlatland', 'Flat land', 'Yes: its own tile may be this. Counts only when “Any shape” is No.'),
        f('CoreTileCanBeHills', 'Hills', 'Yes: its own tile may be this. Counts only when “Any shape” is No.'),
        f('CoreTileCanBeMountain', 'Mountains', 'Yes: its own tile may be this. Counts only when “Any shape” is No.'),
        f('CoreTileCanBeOcean', 'Water', 'Read when “Any shape” is No, and only when “Goes on land” (Basics) is No.\nIt is about the wonder’s own tile. “Goes on land” throws out every water tile first.'),
      ],
    },
    {
      id: 'centreTerrain',
      label: 'Its tile’s terrain',
      tab: NATURAL_WONDER_TABS.centre,
      fold: 'open',
      intro: 'This is the land the tile has before the wonder changes it (see “Reshaping the land”).\nTake care with “The tiles around it”: if you allow desert here but 0 desert around it, few places fit.',
      flagsHeading: 'The terrain of its tile',
      flags: [
        f('CoreTileCanBeAnyTerrainType', 'Any terrain', 'Yes: any, and the choices below do not count. No: only those set to Yes below. It is about the wonder’s own tile.'),
        f('CoreTileCanBeGrass', 'Grassland', 'Yes: its own tile may be this. Counts only when “Any terrain” is No.'),
        f('CoreTileCanBePlains', 'Plains', 'Yes: its own tile may be this. Counts only when “Any terrain” is No.'),
        f('CoreTileCanBeDesert', 'Desert', 'Yes: its own tile may be this. Counts only when “Any terrain” is No.'),
        f('CoreTileCanBeTundra', 'Tundra', 'Yes: its own tile may be this. Counts only when “Any terrain” is No.'),
        f('CoreTileCanBeSnow', 'Snow', 'Yes: its own tile may be this. Counts only when “Any terrain” is No.'),
        f('CoreTileCanBeShallowWater', 'Coast', 'Read when “Any terrain” is No, and only when “Goes on land” (Basics) is No.\nIt is about the wonder’s own tile. “Goes on land” throws out every water tile first.'),
        f('CoreTileCanBeDeepWater', 'Ocean', 'Read when “Any terrain” is No, and only when “Goes on land” (Basics) is No.\nIt is about the wonder’s own tile. “Goes on land” throws out every water tile first.'),
      ],
    },
    {
      id: 'centreFeature',
      label: 'Its tile’s feature',
      tab: NATURAL_WONDER_TABS.centre,
      fold: 'open',
      flagsHeading: 'What grows or lies on its tile',
      flags: [
        f('CoreTileCanBeAnyFeatureType', 'Any feature', 'Yes: any, and the choices below do not count. No: only those set to Yes below. It is about the wonder’s own tile.'),
        f('CoreTileCanBeNoFeature', 'No feature', 'Yes: its own tile may be without a feature. Counts only when “Any feature” is No.'),
        f('CoreTileCanBeForest', 'Forest', 'Yes: its own tile may be this. Counts only when “Any feature” is No.'),
        f('CoreTileCanBeJungle', 'Jungle', 'Yes: its own tile may be this. Counts only when “Any feature” is No.'),
        f('CoreTileCanBeOasis', 'Oasis', 'Read when “Any feature” is No, and only when “Avoids fresh water” (Basics) is No.\nIt is about the wonder’s own tile. “Avoids fresh water” throws out every oasis first.'),
        f('CoreTileCanBeFloodPlains', 'Flood plains', 'Read when “Any feature” is No, and only when “Avoids fresh water” (Basics) is No.\nIt is about the wonder’s own tile. “Avoids fresh water” throws out every tile by a river first.'),
        f('CoreTileCanBeMarsh', 'Marsh', 'Yes: its own tile may be this. Counts only when “Any feature” is No.'),
        f('CoreTileCanBeIce', 'Ice', 'Read when “Any feature” is No, and only when “Goes on land” (Basics) is No.\nIt is about the wonder’s own tile. “Goes on land” throws out every water tile first.'),
        f('CoreTileCanBeAtoll', 'Atoll', 'Read when “Any feature” is No, and only when “Goes on land” (Basics) is No.\nIt is about the wonder’s own tile. “Goes on land” throws out every water tile first.'),
      ],
    },
    {
      id: 'aroundPlot',
      label: 'Neighbours: land and water',
      tab: NATURAL_WONDER_TABS.around,
      intro: 'The six tiles next to it, by shape: flat land, hills, mountains, and water (sea or lake; “hills or mountains” counts both).',
      numbers: [
        n('RequiredNumberOfAdjacentFlatland', 'At least this many of flat land', 'Of its six neighbours, while “Needs flat land next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentFlatland', 'At most this many of flat land', 'Of its six neighbours, while “Limits flat land next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentHills', 'At least this many of hills', 'Of its six neighbours, while “Needs hills next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentHills', 'At most this many of hills', 'Of its six neighbours, while “Limits hills next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentMountain', 'At least this many of mountains', 'Of its six neighbours, while “Needs mountains next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentMountain', 'At most this many of mountains', 'Of its six neighbours, while “Limits mountains next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentHillsPlusMountains', 'At least this many of hills or mountains', 'Of its six neighbours, while “Needs hills or mountains next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentHillsPlusMountains', 'At most this many of hills or mountains', 'Of its six neighbours, while “Limits hills or mountains next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentOcean', 'At least this many of water', 'Of its six neighbours, while “Needs water next to it” is Yes. Above 6: it is never placed.\nWater is any sea or lake tile, coast and ocean alike.', 0),
        n('MaximumAllowedAdjacentOcean', 'At most this many of water', 'Of its six neighbours, while “Limits water next to it” is Yes. 99: no limit.\nWater is any sea or lake tile, coast and ocean alike.', 0),
      ],
      flags: [
        f('AdjacentTilesCareAboutPlotTypes', 'Looks at the land and water around it', 'No: none of the rules of this group is read. Yes: each rule below set to Yes must hold.'),
        f('AdjacentTilesAvoidAnyland', 'No land next to it', 'Yes: never placed next to land. A land wonder also needs “Avoids the coast” (Basics) on No.\nRead only while “Looks at the land and water around it” is Yes. “Avoids the coast” throws out the tiles beside the sea.'),
        f('AdjacentTilesRequireFlatland', 'Needs flat land next to it', 'Yes: at least as many of its six neighbours as the number beside this are flat land.'),
        f('AdjacentTilesAvoidFlatland', 'Limits flat land next to it', 'Yes: at most as many of its six neighbours as the number beside this are flat land.'),
        f('AdjacentTilesRequireHills', 'Needs hills next to it', 'Yes: at least as many of its six neighbours as the number beside this are hills.'),
        f('AdjacentTilesAvoidHills', 'Limits hills next to it', 'Yes: at most as many of its six neighbours as the number beside this are hills.'),
        f('AdjacentTilesRequireMountain', 'Needs mountains next to it', 'Yes: at least as many of its six neighbours as the number beside this are mountains.'),
        f('AdjacentTilesAvoidMountain', 'Limits mountains next to it', 'Yes: at most as many of its six neighbours as the number beside this are mountains.'),
        f('AdjacentTilesRequireHillsPlusMountains', 'Needs hills or mountains next to it', 'Yes: at least as many of its six neighbours as the number beside this are hills or mountains.'),
        f('AdjacentTilesAvoidHillsPlusMountains', 'Limits hills or mountains next to it', 'Yes: at most as many of its six neighbours as the number beside this are hills or mountains.'),
        f('AdjacentTilesRequireOcean', 'Needs water next to it', 'Yes: at least the number beside this. A land wonder also needs “Avoids the coast” (Basics) on No.\nThe number counts among its six neighbours. “Avoids the coast” throws out the tiles beside the sea.'),
        f('AdjacentTilesAvoidOcean', 'Limits water next to it', 'Yes: at most as many of its six neighbours as the number beside this are water.'),
      ],
    },
    {
      id: 'aroundTerrain',
      label: 'Neighbours: terrain',
      tab: NATURAL_WONDER_TABS.around,
      intro: 'The six tiles next to it, by terrain (coast is shallow water, ocean deep water).',
      numbers: [
        n('RequiredNumberOfAdjacentGrass', 'At least this many of grassland', 'Of its six neighbours, while “Needs grassland next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentGrass', 'At most this many of grassland', 'Of its six neighbours, while “Limits grassland next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentPlains', 'At least this many of plains', 'Of its six neighbours, while “Needs plains next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentPlains', 'At most this many of plains', 'Of its six neighbours, while “Limits plains next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentDesert', 'At least this many of desert', 'Of its six neighbours, while “Needs desert next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentDesert', 'At most this many of desert', 'Of its six neighbours, while “Limits desert next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentTundra', 'At least this many of tundra', 'Of its six neighbours, while “Needs tundra next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentTundra', 'At most this many of tundra', 'Of its six neighbours, while “Limits tundra next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentSnow', 'At least this many of snow', 'Of its six neighbours, while “Needs snow next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentSnow', 'At most this many of snow', 'Of its six neighbours, while “Limits snow next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentShallowWater', 'At least this many of coast', 'Of its six neighbours, while “Needs coast next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentShallowWater', 'At most this many of coast', 'Of its six neighbours, while “Limits coast next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentDeepWater', 'At least this many of ocean', 'Above 6: never placed. Counts only while “Needs grassland next to it” is Yes: a slip in the game.\nIt counts among its six neighbours. The game’s own script tests it under the grassland switch, not the ocean one, so it needs ocean only alongside grassland. Ocean is deep water only; coast is the shallow water by land. On a land wonder, only when “Avoids the coast” (Basics) is No: it throws out the tiles beside the sea.', 0),
        n('MaximumAllowedAdjacentDeepWater', 'At most this many of ocean', 'Of its six neighbours, while “Limits ocean next to it” is Yes. 99: no limit.\nOcean is deep water only; coast is the shallow water by land.', 0),
      ],
      flags: [
        f('AdjacentTilesCareAboutTerrainTypes', 'Looks at the terrain around it', 'No: none of the rules of this group is read. Yes: each rule below set to Yes must hold.'),
        f('AdjacentTilesRequireGrass', 'Needs grassland next to it', 'Yes: at least as many of its six neighbours as the number beside this are grassland.'),
        f('AdjacentTilesAvoidGrass', 'Limits grassland next to it', 'Yes: at most as many of its six neighbours as the number beside this are grassland.'),
        f('AdjacentTilesRequirePlains', 'Needs plains next to it', 'Yes: at least as many of its six neighbours as the number beside this are plains.'),
        f('AdjacentTilesAvoidPlains', 'Limits plains next to it', 'Yes: at most as many of its six neighbours as the number beside this are plains.'),
        f('AdjacentTilesRequireDesert', 'Needs desert next to it', 'Yes: at least as many of its six neighbours as the number beside this are desert.'),
        f('AdjacentTilesAvoidDesert', 'Limits desert next to it', 'Yes: at most as many of its six neighbours as the number beside this are desert.'),
        f('AdjacentTilesRequireTundra', 'Needs tundra next to it', 'Yes: at least as many of its six neighbours as the number beside this are tundra.'),
        f('AdjacentTilesAvoidTundra', 'Limits tundra next to it', 'Yes: at most as many of its six neighbours as the number beside this are tundra.'),
        f('AdjacentTilesRequireSnow', 'Needs snow next to it', 'Yes: at least as many of its six neighbours as the number beside this are snow.'),
        f('AdjacentTilesAvoidSnow', 'Limits snow next to it', 'Yes: at most as many of its six neighbours as the number beside this are snow.'),
        f('AdjacentTilesRequireShallowWater', 'Needs coast next to it', 'Yes: at least the number beside this. A land wonder also needs “Avoids the coast” (Basics) on No.\nThe number counts among its six neighbours. “Avoids the coast” throws out the tiles beside the sea.'),
        f('AdjacentTilesAvoidShallowWater', 'Limits coast next to it', 'Yes: at most as many of its six neighbours as the number beside this are coast.'),
        f('AdjacentTilesAvoidDeepWater', 'Limits ocean next to it', 'Yes: at most as many of its six neighbours as the number beside this are ocean.'),
      ],
    },
    {
      id: 'aroundFeature',
      label: 'Neighbours: features',
      tab: NATURAL_WONDER_TABS.around,
      intro: 'The six tiles next to it, by what grows or lies on them.',
      numbers: [
        n('RequiredNumberOfAdjacentNoFeature', 'At least this many without a feature', 'Of its six neighbours, while “Needs tiles without a feature next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentNoFeature', 'At most this many without a feature', 'Of its six neighbours, while “Limits tiles without a feature next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentForest', 'At least this many of forest', 'Of its six neighbours, while “Needs forest next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentForest', 'At most this many of forest', 'Of its six neighbours, while “Limits forest next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentJungle', 'At least this many of jungle', 'Of its six neighbours, while “Needs jungle next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentJungle', 'At most this many of jungle', 'Of its six neighbours, while “Limits jungle next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentOasis', 'At least this many of oasis', 'Of its six neighbours, while “Needs oasis next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentOasis', 'At most this many of oasis', 'Of its six neighbours, while “Limits oasis next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentFloodPlains', 'At least this many of flood plains', 'Of its six neighbours, while “Needs flood plains next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentFloodPlains', 'At most this many of flood plains', 'Of its six neighbours, while “Limits flood plains next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentMarsh', 'At least this many of marsh', 'Of its six neighbours, while “Needs marsh next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentMarsh', 'At most this many of marsh', 'Of its six neighbours, while “Limits marsh next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentIce', 'At least this many of ice', 'Of its six neighbours, while “Needs ice next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentIce', 'At most this many of ice', 'Of its six neighbours, while “Limits ice next to it” is Yes. 99: no limit.', 0),
        n('RequiredNumberOfAdjacentAtoll', 'At least this many of atolls', 'Of its six neighbours, while “Needs atolls next to it” is Yes. Above 6: it is never placed.', 0),
        n('MaximumAllowedAdjacentAtoll', 'At most this many of atolls', 'Of its six neighbours, while “Limits atolls next to it” is Yes. 99: no limit.', 0),
      ],
      flags: [
        f('AdjacentTilesCareAboutFeatureTypes', 'Looks at the features around it', 'No: none of the rules of this group is read. Yes: each rule below set to Yes must hold.'),
        f('AdjacentTilesRequireNoFeature', 'Needs tiles without a feature next to it', 'Yes: at least as many of its six neighbours as the number beside this have no feature.'),
        f('AdjacentTilesAvoidNoFeature', 'Limits tiles without a feature next to it', 'Yes: at most as many of its six neighbours as the number beside this have no feature.'),
        f('AdjacentTilesRequireForest', 'Needs forest next to it', 'Yes: at least as many of its six neighbours as the number beside this are forest.'),
        f('AdjacentTilesAvoidForest', 'Limits forest next to it', 'Yes: at most as many of its six neighbours as the number beside this are forest.'),
        f('AdjacentTilesRequireJungle', 'Needs jungle next to it', 'Yes: at least as many of its six neighbours as the number beside this are jungle.'),
        f('AdjacentTilesAvoidJungle', 'Limits jungle next to it', 'Yes: at most as many of its six neighbours as the number beside this are jungle.'),
        f('AdjacentTilesRequireOasis', 'Needs oasis next to it', 'Yes: at least the number beside this. Needs “Avoids fresh water” (Basics) on No.\nThe number counts among its six neighbours. “Avoids fresh water” throws out the tiles beside an oasis.'),
        f('AdjacentTilesAvoidOasis', 'Limits oasis next to it', 'Yes: at most as many of its six neighbours as the number beside this are oasis.'),
        f('AdjacentTilesRequireFloodPlains', 'Needs flood plains next to it', 'Yes: at least as many of its six neighbours as the number beside this are flood plains.'),
        f('AdjacentTilesAvoidFloodPlains', 'Limits flood plains next to it', 'Yes: at most as many of its six neighbours as the number beside this are flood plains.'),
        f('AdjacentTilesRequireMarsh', 'Needs marsh next to it', 'Yes: at least as many of its six neighbours as the number beside this are marsh.'),
        f('AdjacentTilesAvoidMarsh', 'Limits marsh next to it', 'Yes: at most as many of its six neighbours as the number beside this are marsh.'),
        f('AdjacentTilesRequireIce', 'Needs ice next to it', 'Yes: at least the number beside this. A land wonder also needs “Avoids the coast” (Basics) on No.\nThe number counts among its six neighbours. “Avoids the coast” throws out the tiles beside the sea.'),
        f('AdjacentTilesAvoidIce', 'Limits ice next to it', 'Yes: at most as many of its six neighbours as the number beside this are ice.'),
        f('AdjacentTilesRequireAtoll', 'Needs atolls next to it', 'Yes: at least the number beside this. A land wonder also needs “Avoids the coast” (Basics) on No.\nThe number counts among its six neighbours. “Avoids the coast” throws out the tiles beside the sea.'),
        f('AdjacentTilesAvoidAtoll', 'Limits atolls next to it', 'Yes: at most as many of its six neighbours as the number beside this are atolls.'),
      ],
    },
    {
      id: 'reshape',
      label: 'Reshaping the land when placed',
      tab: NATURAL_WONDER_TABS.reshape,
      fold: 'open',
      intro: 'Once its tile is chosen, the map changes it to suit the wonder’s look. Where both of a pair are on, only the first counts.',
      flags: [
        f('ChangeCoreTileToMountain', 'Makes its tile a mountain', 'Mt. Fuji and the other mountain wonders have it.'),
        f('ChangeCoreTileToFlatland', 'Makes its tile flat land', 'Read only when “Makes its tile a mountain” is No.'),
        f('ChangeCoreTileTerrainToGrass', 'Makes its tile grassland', 'Mt. Fuji has it.'),
        f('ChangeCoreTileTerrainToPlains', 'Makes its tile plains', 'Read only when “Makes its tile grassland” is No.'),
        f('SetAdjacentTilesToShallowWater', 'Makes the water around it coast', 'Every tile next to it becomes coast (shallow water), land included. Krakatoa has it.'),
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
const w = (type: string, column: string, value: string | number): CitedValue => ({ table: 'Natural_Wonder_Placement', type, keyColumn: 'NaturalWonderType', column, value });
export const CITED: CitedValue[] = [
  w('FEATURE_FUJI', 'OccurrenceFrequency', 10),
  w('FEATURE_FOUNTAIN_YOUTH', 'OccurrenceFrequency', 1),
  w('FEATURE_EL_DORADO', 'OccurrenceFrequency', 2),
  w('FEATURE_FUJI', 'AvoidFreshWater', 1),
  w('FEATURE_VOLCANO', 'LandBased', 0),
  w('FEATURE_VOLCANO', 'SetAdjacentTilesToShallowWater', 1),
  w('FEATURE_FUJI', 'ChangeCoreTileToMountain', 1),
  w('FEATURE_FUJI', 'ChangeCoreTileTerrainToGrass', 1),
  w('FEATURE_CRATER', 'MaximumAllowedAdjacentHills', 99),
];
