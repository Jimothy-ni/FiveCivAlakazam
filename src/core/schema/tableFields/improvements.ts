/**
 * The Improvements table's friendly fields: every column not in `featured`, placed in a group.
 *
 * The improvement editor has five tabs (Basics; What it gives; How it is built; More rules; Text
 * and art) and places each group itself (its layout, src/core/schema/editorLayout.ts), so every
 * group names its tab. The four ownership columns are one "Whose land" choice (featured); the
 * build style sets CreatedByGreatPerson (hidden). A hint that states a game value cites it in
 * {@link CITED} (tests/cited-values.test.ts); a hint that says no base improvement uses a column
 * is checked by tests/improvements-resources-core.test.ts.
 */

import { RANDOM_RUIN_MAPS_WORDS } from '../resourcePlacement';
import type { CitedValue, TableFields } from './types';
import { n, f, pick } from './build';
import { CIVILIZATIONS, IMPROVEMENT_ART, IMPROVEMENTS } from './choices';
import { RARELY_USED, TAB_NAMES, WORDS } from '../../vocabulary';

/** The improvement editor's tabs, in order. */
const IMPROVEMENT_TABS = { basics: 'basics', gives: 'gives', build: 'build', rules: 'rules', text: 'text' } as const;

/** The hint of a column no base improvement sets, whose effect is untested. */
const UNUSED_UNTESTED = `No improvement of the game uses it; it may do nothing in ${WORDS.gameShort}.`;

export const IMPROVEMENTS_FIELDS: TableFields = {
  featured: [
    'ID', 'Type', 'Description', 'Civilopedia', 'Help', 'Water', 'PillageGold', 'SpecificCivRequired', 'CivilizationType', 'IconAtlas', 'PortraitIndex', 'HillsMakesValid',
    'OutsideBorders', 'InAdjacentFriendly', 'OnlyCityStateTerritory', 'IgnoreOwnership',
  ],
  // The improvement editor's own controls, and a change's boxes.
  words: {
    numbers: [n('PillageGold', 'Gold for pillaging it', /* two rolls of 0 to this less 1: CvUnit.cpp 6355-6357 */ 'An average: the real amount is random, up to nearly twice this. Mine 20, Camp 10. The least is 0.', 0)],
    texts: [pick('CivilizationType', 'Which civilization', 'Used only when “Only one civilization can build it” is Yes.', CIVILIZATIONS, 'None')],
    flags: [
      f('HillsMakesValid', 'Also on hills', 'Yes lets it go on hills, as the Mine does; the Mine needs no other terrain.'),
      f('SpecificCivRequired', 'Only one civilization can build it', 'Yes: only the one chosen under “Which civilization”.\nThe game’s unique improvements work this way.'),
    ],
  },
  tabs: [
    { id: IMPROVEMENT_TABS.basics, label: TAB_NAMES.basics },
    { id: IMPROVEMENT_TABS.gives, label: TAB_NAMES.gives },
    { id: IMPROVEMENT_TABS.build, label: 'How it is built' },
    { id: IMPROVEMENT_TABS.rules, label: 'More rules' },
    { id: IMPROVEMENT_TABS.text, label: TAB_NAMES.textSound },
  ],
  hidden: [
    // docs/reference/game-code/other-settings.md, "Settings outside the guided editors".
    {
      column: 'BarbarianCamp',
      reason:
        /* CvGlobals.cpp 5542; CvPlot.cpp 3178; CvImprovementEntry::IsBarbarianCamp has no caller */ 'Never read. Which improvement is the barbarian camp is set in Game rules, under “Choose game defaults”: “Barbarian encampment”.',
    },
    {
      column: 'PromptWhenComplete',
      reason:
        /* CvPlot.cpp 8673-8690 */ 'Only the Archaeological Dig’s: when it is finished, its owner chooses what to do with the artifact the tile holds, which only an antiquity site has; on another improvement the choice would have no artifact.',
    },
    { column: 'CreatedByGreatPerson', reason: '“How it is built” sets it: Yes when a Great Person builds it, as the Academy.' },
    {
      column: 'WorldSoundscapeAudioScript',
      reason: 'Its sound on the map: your recordings under “Background sound on the map” and “Now-and-then sound on the map” set it, else it is kept from the improvement it is based on.',
    },
  ],
  groups: [
    {
      id: 'placement',
      label: 'Placement rules',
      intro: 'Where it may be built, on top of the terrains chosen on Basics.',
      tab: IMPROVEMENT_TABS.rules,
      fold: 'open',
      flags: [
        f('FreshWaterMakesValid', 'Also allowed next to fresh water', 'Next to a river, lake or oasis, any terrain counts, as for the Farm.'),
        f('RequiresFlatlands', 'Only on flat land', 'Yes: never on hills. The opposite of “Also on hills”.'),
        f('RequiresFlatlandsOrFreshWater', 'On hills only next to fresh water', 'The Farm has Yes.'),
        f('RequiresFeature', 'Requires a terrain feature (for example, Forest)', 'Yes: the tile must have some feature.\nWhich one: those listed under “Built on these features without removing them”, and any feature on a terrain it can be built on. To keep it to the listed features, as the Lumber Mill does, choose no terrains.'),
        f('BuildableOnResources', 'Can be built on a resource tile', 'Yes: on any resource, as the Fort. No: not on a resource it does not connect.\nGreat Person improvements can cover any resource too.'),
        f('NoTwoAdjacent', 'Cannot be built next to another of its kind', 'As the Chateau.'),
        f('AdjacentLuxury', 'Needs an adjacent luxury resource', 'As the Chateau.'),
        f('Coastal', 'Only on land next to the sea', 'As the Moai and the Feitoria.\nThis is not for sea improvements: choose Coast as a terrain for those.'),
        f('RequiresImprovement', 'Built over an existing improvement', 'Yes: only on a tile that already has an improvement, as the Landmark over an Archaeological Dig.\nName that improvement under “Built over another improvement”.'),
      ],
    },
    {
      id: 'combat',
      label: 'Combat and borders',
      intro: 'What it does for the units on it and the tiles around it.',
      tab: IMPROVEMENT_TABS.rules,
      numbers: [
        n('DefenseModifier', 'Defence bonus for a unit standing on it (%)', 'On your side’s land or land nobody owns. Fort 50, Citadel 100.\nAn enemy unit on your Fort gets nothing. Nor does anyone once it is pillaged.'),
        n('NearbyEnemyDamage', 'Damage to enemies next to it', 'Hit points taken each turn by enemy units next to it. For example, Citadel 30.', 0),
        n('CultureBombRadius', 'Claims nearby tiles when built (radius)', '1 claims the ring of tiles around it, as the Citadel does. 0: none.', 0),
        n('LuxuryCopiesSiphonedFromMinor', 'Copies of each luxury of the city-state it is in', 'For the player who builds it there. 0: none. Feitoria: 1. The city-state keeps its own.', 0),
      ],
      flags: [f('DestroyedWhenPillaged', 'Destroyed when pillaged (not just disabled)', 'As the Fort and Fishing Boats.')],
      flagsHeading: 'When pillaged',
    },
    {
      id: 'special',
      label: 'Special behaviour',
      intro: 'Rules a few of the game’s improvements have.',
      tab: IMPROVEMENT_TABS.rules,
      flags: [
        f('RemovesResource', 'Removes the tile resource when built', 'As the Archaeological Dig.'),
        f('CultureAdjacentSameType', 'Bonus culture when next to its own kind', '+1 for each, as the Moai. Only if the improvement itself gives at least 1 Culture.\nThe culture must come from its own tile yields.'),
      ],
    },
    {
      // Ancient ruins (CvPlot.cpp 3355 isGoody; MapGenerator.lua AddGoodies 671-705, CanPlaceGoodyAt 635-645).
      id: 'ruins',
      label: 'Ancient ruin',
      // Ready-made maps with random ruins run the same AddGoodies (../resourcePlacement.ts).
      intro: `A ruin gives a reward to the first unit that enters it and is then gone.\nRuins are placed by these numbers on every new random map and on ${RANDOM_RUIN_MAPS_WORDS}; other ready-made maps hold the ruins they were made with.`,
      tab: IMPROVEMENT_TABS.rules,
      fold: 'whenSet',
      numbers: [
        n('TilesPerGoody', 'Land tiles for each ruin', 'One ruin for about this many land tiles; 0: none. Ancient Ruins 40.\nEach landmass gets its own number of ruins, by its tiles.', 0),
        n('GoodyRange', 'Space between ruins (tiles)', 'No two ruins of this kind are placed closer than this. Ancient Ruins 3.', 0),
      ],
      flags: [
        f(
          'Goody',
          'It is an ancient ruin',
          'Yes: a unit that enters it takes a reward, and it is gone.\nMaps that place ruins scatter it on land by the numbers above. Only the Ancient Ruins have it; a built one would be a ruin your own workers make.'
        ),
      ],
      flagsHeading: 'Ruin',
    },
    {
      // Its look (engine art, CvDllImprovementInfo.h 32) and whether the encyclopedia lists it (CivilopediaScreen.lua 1253).
      id: 'look',
      label: '3D model and Civilopedia',
      tab: IMPROVEMENT_TABS.text,
      fold: 'whenSet',
      texts: [
        { ...pick(
          'ArtDefineTag',
          'Looks like (3D model)',
          /* game test G500 */ 'The game improvement it looks like on the tile. Empty: the look it starts with.\nThe Pasture, Camp, Plantation, Quarry, Fishing Boats, Well and Offshore Platform have models only for the resources they work, so on a tile without one probably no model is drawn.',
          IMPROVEMENT_ART
        ), requiredWhy: 'with no model the game draws nothing on the map' },
      ],
      flags: [f('GraphicalOnly', 'Hidden from the Civilopedia', 'Yes: the Civilopedia’s list of improvements leaves it out. No improvement of the game has it.')],
      flagsHeading: 'Civilopedia',
    },
    {
      id: 'rare',
      label: RARELY_USED,
      intro: 'Settings no improvement of the game, or only one, uses.',
      tab: IMPROVEMENT_TABS.rules,
      fold: 'closed',
      numbers: [
        n('GoldMaintenance', 'Gold upkeep per turn', 'No improvement of the game has upkeep.', 0),
        { ...n('ResourceExtractionMod', `Extra strategic resources (%) ${WORDS.noEffectTag}`, 'The game never uses it: a tile gives the same amount whatever is set here. No improvement of the game uses it.'), noEffect: 'the game never uses it; a tile gives the same amount of its resource whatever is set here' }, // CvImprovementClasses.cpp 567: no caller
        n('RequiresXAdjacentLand', 'Needs this many land tiles next to it', '-1, as every improvement of the game: no requirement.'),
        n('FeatureGrowth', 'Feature growth chance', UNUSED_UNTESTED, 0),
        n('UpgradeTime', 'Turns to upgrade', UNUSED_UNTESTED, 0),
        n('RiverSideUpgradeMod', 'River-side upgrade speed (%)', UNUSED_UNTESTED),
        n('CoastalLandUpgradeMod', 'Coastal upgrade speed (%)', UNUSED_UNTESTED),
        n('HillsUpgradeMod', 'Hills upgrade speed (%)', UNUSED_UNTESTED),
        n('FreshWaterUpgradeMod', 'Fresh-water upgrade speed (%)', UNUSED_UNTESTED),
      ],
      texts: [
        // CvUnit.cpp 19130 is its only use (an automated Worker leaves it alone); pillaging (6383-6391) never asks for it.
        { ...pick('ImprovementPillage', `Becomes when pillaged ${WORDS.noEffectTag}`, 'The game never turns a pillaged improvement into another.\nAll this does is stop automated Workers from building over it. No improvement of the game uses it.', IMPROVEMENTS, 'None'), noEffect: 'the game never turns a pillaged improvement into another; all it does is stop automated Workers from building over it' },
        pick('ImprovementUpgrade', 'Upgrades into', 'No improvement of the game uses it.', IMPROVEMENTS, 'None: it stays as it is'),
      ],
      flags: [
        f('RiverSideMakesValid', 'Only next to a river', 'Yes: on any terrain, but not straight across the river from another.\nThe other would be one of its own kind. No improvement of the game uses it.') /* CvPlot.cpp 2065, then 2088-2114 */,
        f('NoFreshWater', 'Only away from fresh water', 'Yes: never on or next to fresh water. No improvement of the game uses it.'),
        f('DisplacePillager', 'Pushes the pillaging unit off the tile', 'No improvement of the game uses it.'),
        f('Permanent', 'Permanent (cannot be removed)', 'No improvement of the game uses it.'),
        f('AllowsWalkWater', 'Lets land units walk across water', 'No improvement of the game uses it, not even the Polder.'),
      ],
      flagsHeading: 'Rarely used rules',
    },
  ],
};

/**
 * Columns a hint says no base improvement uses (every base row 0, -1 or blank);
 * tests/improvements-resources-core.test.ts checks each against Improvements.csv.
 */
export const UNUSED_COLUMNS = [
  'GoldMaintenance', 'ResourceExtractionMod', 'FeatureGrowth', 'UpgradeTime', 'RiverSideUpgradeMod', 'CoastalLandUpgradeMod', 'HillsUpgradeMod',
  'FreshWaterUpgradeMod', 'ImprovementPillage', 'ImprovementUpgrade', 'RiverSideMakesValid', 'NoFreshWater', 'DisplacePillager', 'Permanent', 'AllowsWalkWater',
  'GraphicalOnly',
] as const;

/** Every base value a hint of this table, the improvement editor or childTables/improvements.ts cites. */
export const CITED: CitedValue[] = [
  // Ancient ruins.
  { table: 'Improvements', type: 'IMPROVEMENT_GOODY_HUT', column: 'TilesPerGoody', value: 40 },
  { table: 'Improvements', type: 'IMPROVEMENT_GOODY_HUT', column: 'GoodyRange', value: 3 },
  { table: 'Improvements', type: 'IMPROVEMENT_GOODY_HUT', column: 'Goody', value: 1 },
  // Combat and borders.
  { table: 'Improvements', type: 'IMPROVEMENT_FORT', column: 'DefenseModifier', value: 50 },
  { table: 'Improvements', type: 'IMPROVEMENT_CITADEL', column: 'DefenseModifier', value: 100 },
  { table: 'Improvements', type: 'IMPROVEMENT_CITADEL', column: 'NearbyEnemyDamage', value: 30 },
  { table: 'Improvements', type: 'IMPROVEMENT_CITADEL', column: 'CultureBombRadius', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FEITORIA', column: 'LuxuryCopiesSiphonedFromMinor', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FORT', column: 'DestroyedWhenPillaged', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FISHING_BOATS', column: 'DestroyedWhenPillaged', value: 1 },
  // Placement rules.
  { table: 'Improvements', type: 'IMPROVEMENT_FARM', column: 'FreshWaterMakesValid', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FARM', column: 'RequiresFlatlandsOrFreshWater', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_LUMBERMILL', column: 'RequiresFeature', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FORT', column: 'BuildableOnResources', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_ACADEMY', column: 'BuildableOnResources', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_CHATEAU', column: 'NoTwoAdjacent', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_CHATEAU', column: 'AdjacentLuxury', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_MOAI', column: 'Coastal', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FEITORIA', column: 'Coastal', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_LANDMARK', column: 'RequiresImprovement', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_ARCHAEOLOGICAL_DIG', column: 'RemovesResource', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_MOAI', column: 'CultureAdjacentSameType', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FARM', column: 'RequiresXAdjacentLand', value: -1 },
  // Whose land (improvementData.ts WHOSE_LAND_OPTIONS).
  { table: 'Improvements', type: 'IMPROVEMENT_CITADEL', column: 'InAdjacentFriendly', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FORT', column: 'OutsideBorders', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_FEITORIA', column: 'OnlyCityStateTerritory', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_LANDMARK', column: 'IgnoreOwnership', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_ARCHAEOLOGICAL_DIG', column: 'IgnoreOwnership', value: 1 },
  // The editor's own boxes (fieldLabels.ts improvement section).
  { table: 'Improvements', type: 'IMPROVEMENT_MINE', column: 'HillsMakesValid', value: 1 },
  { table: 'Improvements', type: 'IMPROVEMENT_MINE', column: 'PillageGold', value: 20 },
  { table: 'Improvements', type: 'IMPROVEMENT_CAMP', column: 'PillageGold', value: 10 },
  { table: 'Improvements', type: 'IMPROVEMENT_ACADEMY', column: 'CreatedByGreatPerson', value: 1 },
  { table: 'Improvement_Yields', type: 'IMPROVEMENT_FARM', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Improvement_Yields', type: 'IMPROVEMENT_ACADEMY', column: 'Yield', value: 8, where: { YieldType: 'YIELD_SCIENCE' } },
  { table: 'Improvement_TechYieldChanges', type: 'IMPROVEMENT_TRADING_POST', column: 'TechType', value: 'TECH_ECONOMICS', where: { YieldType: 'YIELD_GOLD' } },
  { table: 'Builds', type: 'BUILD_FARM', column: 'PrereqTech', value: 'TECH_AGRICULTURE' },
  { table: 'Builds', type: 'BUILD_FARM', column: 'Time', value: 700 },
  { table: 'Builds', type: 'BUILD_ACADEMY', column: 'Time', value: '' },
  { table: 'Builds', type: 'BUILD_ACADEMY', column: 'Kill', value: 1 },
  { table: 'Builds', type: 'BUILD_FISHING_BOATS', column: 'Kill', value: 1 },
  { table: 'Builds', type: 'BUILD_FISHING_BOATS', column: 'Water', value: 1 },
];
