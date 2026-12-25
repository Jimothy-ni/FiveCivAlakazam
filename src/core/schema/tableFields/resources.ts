/**
 * The Resources table's friendly fields: every column not in `featured`, placed in a group.
 *
 * The resource editor has four tabs (Basics; What it gives; Where it appears;
 * Text and art) and places each group itself (its layout, src/core/schema/editorLayout.ts), so every
 * group names its tab. "Kind of resource", "Happiness it gives" and the
 * latitude band are the editor's own controls (featured). A hint that states a
 * game value cites it in {@link CITED} (tests/cited-values.test.ts).
 */

import type { CitedValue, TableFields } from './types';
import { n, f, pick } from './build';
import { TECHS, ERAS, POLICIES, CIVILIZATIONS, RESOURCE_ART } from './choices';
import { RESOURCE_CLASS_OPTIONS } from '../catalog';
import { RARELY_USED, TAB_NAMES, WORDS } from '../../vocabulary';
import { PLACEMENT_SHORT as PLACEMENT, RANDOM_PLACEMENT_ONLY, RANDOM_RESOURCE_MAPS_WORDS, SCATTER_LABEL } from '../resourcePlacement';

/**
 * Where the placement boxes and the fine-tuning are read
 * (docs/reference/game-code/resource-placement.md): World Builder's random placement (WorldBuilderRandomItems.lua 16-22,
 * 33, 56, 256-280, through CvPlot::canHaveResource, CvPlot.cpp 1848-1945), which a ready-made map with random resources
 * runs when a game starts on it (CvGame.cpp 428-458, CvWorldBuilderMapLoader.cpp 2107-2153) and the Scramble for Africa
 * scenario calls (PostProcessAfrica.lua 893). The random map scripts (AssignStartingPlots.lua) read none of them. 5CAM's
 * own scatter script (generate/resourceScatter.ts) asks CvPlot::canHaveResource, so it follows the first kind only.
 */

/** The resource editor's tabs, in order. */
const RESOURCE_TABS = { basics: 'basics', gives: 'gives', where: 'where', text: 'text' } as const;

export const RESOURCES_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Civilopedia', 'Help', 'ResourceClassType', 'Happiness', 'IconAtlas', 'PortraitIndex', 'MinLatitude', 'MaxLatitude'],
  // The resource editor's own controls, and a change's boxes.
  words: {
    numbers: [
      n('Happiness', 'Happiness it gives', 'Happiness from having the resource. Every luxury of the game gives 4.'),
      { ...n('MinLatitude', 'Lowest latitude', `0 is the equator, 90 the poles. Most have 0 to 90. ${PLACEMENT}`, 0), max: 90 },
      { ...n('MaxLatitude', 'Highest latitude', `0 is the equator, 90 the poles. Most have 0 to 90. ${PLACEMENT}`, 0), max: 90 },
    ],
    texts: [{ ...pick('ResourceClassType', 'Kind of resource', 'What it does for the player who has it.\nA luxury gives happiness (set how much below), a strategic one is used up by units and buildings, and both can be traded; a bonus resource only improves its tile.', { options: RESOURCE_CLASS_OPTIONS }), requiredWhy: 'every resource is a bonus, luxury or strategic one' }],
  },
  tabs: [
    { id: RESOURCE_TABS.basics, label: TAB_NAMES.basics },
    { id: RESOURCE_TABS.gives, label: TAB_NAMES.gives },
    { id: RESOURCE_TABS.where, label: 'Where it appears' },
    { id: RESOURCE_TABS.text, label: TAB_NAMES.text },
  ],
  hidden: [
    { column: 'ResourceUsage', reason: '“Kind of resource” sets it: bonus 0, strategic 1, luxury 2.' },
    // docs/reference/game-code/other-settings.md, "Settings outside the guided editors".
    { column: 'PresentOnAllValidPlots', reason: /* CvInfos.cpp 4626 */ 'Never read: the game loads it, but nothing in its code, its screens or its map scripts asks for it.' },
    ...['AltArtDefineTag', 'ArtDefineTagHeavy', 'AltArtDefineTagHeavy'].map((column) => ({
      column,
      reason: /* CvDllResourceInfo.h 35-38 */ 'Comes with the model picked under “Looks like (map model)”: the game’s engine draws it on some tiles or when there is more of the resource, and it is copied from the game resource whose model it is.',
    })),
    {
      column: 'IconString',
      reason:
        'The small icon in text of the resource it is based on, until you give it one of its own: import a transparent PNG in Maps and media and choose “Small icon in text” for this resource (5CAM writes the font icon and sets this).',
    },
  ],
  groups: [
    {
      id: 'seeUse',
      label: 'When players can see and use it',
      tab: RESOURCE_TABS.basics,
      fold: 'open',
      texts: [
        pick('TechReveal', 'Revealed by', 'Hidden on the map until this is researched, as Iron with Bronze Working. A resource with none is always visible.', TECHS, 'None: always visible'),
        pick(
          'TechCityTrade',
          'Connected once you know',
          'Its improvement only connects it (counting for happiness, units and trade) after this technology.\nWith none, it connects as soon as it is improved. For example, Spices need Calendar.',
          TECHS,
          'None: as soon as it is improved'
        ),
      ],
    },
    {
      id: 'basicsRare',
      label: RARELY_USED,
      tab: RESOURCE_TABS.basics,
      fold: 'closed',
      texts: [
        // CvPlot.cpp 5638-5654 (getNonObsoleteResourceType), asked only by CvDealAI.cpp 1327, CvHomelandAI.cpp 554, CvUnit.cpp 19127.
        { ...pick('TechObsolete', `${WORDS.outOfDate} ${WORDS.noEffectTag}`, 'Its owner never loses what it gives; only computer players and automated Workers stop caring.\nIt stays on the map. No resource of the game uses it.', TECHS, 'None'), noEffect: 'the resource keeps working for its owner; only computer players and automated Workers stop caring about its tiles' },
        pick('PolicyReveal', 'Revealed by a social policy', 'Hidden Artifacts: the Exploration finisher.', POLICIES, 'None: no policy needed'),
        pick(
          'CivilizationType',
          "Belongs to a civilization’s ability",
          'Only for an ability that hands out unique luxuries, as Indonesia’s. Otherwise leave it empty.\nIndonesia’s are Nutmeg, Cloves and Pepper: its first cities on new landmasses get them, one each, in order. A new resource with this is never placed at random; the random maps still place the game’s own (Wheat given to Indonesia is still everywhere).',
          CIVILIZATIONS,
          'None: any civilization may have it'
        ),
      ],
    },
    {
      id: 'empire',
      label: 'What it gives your empire',
      tab: RESOURCE_TABS.gives,
      numbers: [
        n('WonderProductionMod', 'Wonder production bonus (%)', 'Percent more production towards wonders in a city that has it connected nearby.\nMarble: +15%, for wonders of the Ancient and Classical eras.'),
      ],
      texts: [pick('WonderProductionModObsoleteEra', 'Not for wonders from this era on', 'Wonders whose technology is of this era or later get no bonus, whenever they are built. Marble: the Medieval era.', ERAS, 'None: for every wonder')],
    },
    {
      // The ways a player gets it besides the map, on its own (docs/reference/game-code/resource-placement.md).
      id: 'giving',
      label: 'Who gives it',
      intro: `To put a new resource on every map, use “${SCATTER_LABEL}” under Where it appears.\nThe random map scripts place none that a mod adds, only ${RANDOM_RESOURCE_MAPS_WORDS} do. Other ways in: these two, a building of this mod that provides it (“Resources it provides”, on the building’s Basics tab), or a civilization’s unique ability that puts it in the first cities (“A resource in your first cities”, its Unique ability tab, Resources).`,
      tab: RESOURCE_TABS.gives,
      fold: 'open',
      numbers: [
        // CvPlayer.cpp 1295-1305, when a player starts; who else gets it: resource-placement.md, E2.
        n(
          'StartingResourceQuantity',
          'Every player starts with this many',
          'As if a tile of it were connected, for the whole game. 0: none.\nCity-states and the barbarians get it too, and a city-state’s go to its ally while they are allies. It can be traded away even before the technology that reveals it. No resource of the game has any. It puts none on the map: a building that needs it nearby still needs a tile of it.',
          0
        ),
      ],
      flags: [
        // CvMinorCivAI.cpp 2374-2431 (the mercantile city-state's first city); CvPlot::setResourceType refuses it on any
        // other tile (CvPlot.cpp 5659-5675): map scripts, ready-made maps and an ability's first cities cannot place it. Only a
        // luxury or strategic resource passes to the city-state's ally (CvMinorCivAI.cpp 5562).
        f(
          'OnlyMinorCivs',
          'Given by mercantile city-states',
          'As Jewelry and Porcelain.\nEach mercantile city-state gets one of the resources with this on, picked at random, on its first city’s tile, and its ally shares it (a luxury or strategic one). The game puts it on no other tile: no map and no ability’s first cities can hold it, so on a resource of the game it takes it off the map.'
        ),
      ],
      flagsHeading: 'City-states',
    },
    {
      id: 'appears',
      label: 'On the map',
      // CvPlot::canHaveResource (CvPlot.cpp 1848-1945) is the only reader; see RANDOM_PLACEMENT_ONLY.
      intro: 'Where it may be placed when resources are placed at random, beside the terrains and features above.',
      tab: RESOURCE_TABS.where,
      fold: 'open',
      numbers: [
        n('MinAreaSize', 'Minimum area size', `In tiles: the smallest landmass it is placed on at random. Most have 3, Fish 10, Jewelry 1500.\nFor a sea resource it is the smallest body of water.`),
      ],
      flags: [
        f('Hills', 'Can appear on hills', `As Iron and Stone. ${PLACEMENT}`),
        f('Flatlands', 'Can appear on flat land', `As Wheat and Iron. ${PLACEMENT}`),
        f('NoRiverSide', 'Never next to a river', `As Iron and Horses. ${PLACEMENT}`),
      ],
      flagsHeading: 'Where on the map',
    },
    {
      id: 'tuning',
      label: 'Map generator fine-tuning',
      // See RANDOM_PLACEMENT_ONLY.
      intro: `How many are placed, and how they spread, where the game itself places resources at random. “${SCATTER_LABEL}” has its own settings and never reads these.\n${RANDOM_PLACEMENT_ONLY}`,
      tab: RESOURCE_TABS.where,
      fold: 'closed',
      numbers: [
        n('ConstAppearance', 'Amount placed (%)', '100 is the full number for the map, 50 half; always at least one. Wheat 50, Iron 100.\nThe full number is one for each share of tiles and players in the boxes below. Other bonus resources have 50 and strategic ones 100.', 0),
        n('TilesPer', 'One per this many valid tiles', `Wheat 5, Fish 12.`, 0),
        n('Unique', 'Minimum tiles between copies', `Uranium 6.`, 0),
        n('GroupRange', 'Cluster size', `Most luxuries 3, as Silk.`, 0),
        n('GroupRand', 'Chance of another copy nearby (%)', `For each fitting tile within the cluster size of a copy. Most luxuries 15, as Silk.`, 0),
        n('Player', 'Copies for each player (%)', `100 adds one copy for each player in the game, city-states too, anywhere on the map. Iron 100, Horses 75.`, 0),
        n('PlacementOrder', 'Placement order', `The order resources are placed in: Iron 0, Wheat 4.`),
        n('MinLandPercent', 'Minimum land share (%)', `Only Oil sets it: 50.`, 0),
        n('RandApp1', 'Random extra amount 1 (below, %)', `Adds a random amount below this number to the amount placed. Wheat 25, Iron 10.`, 0),
        n('RandApp2', 'Random extra amount 2 (below, %)', `Adds a random amount below this number to the amount placed. Wheat 25, Iron 10.`, 0),
        n('RandApp3', 'Random extra amount 3 (below, %)', `Adds a random amount below this number to the amount placed. Every resource of the game has 0.`, 0),
        n('RandApp4', 'Random extra amount 4 (below, %)', `Adds a random amount below this number to the amount placed. Every resource of the game has 0.`, 0),
      ],
      flags: [
        f('Area', 'Placed on one landmass only', `Yes: all of it goes on a single landmass. Every resource of the game has No.`),
        // Never read (CvInfos.cpp 4631 loads it; no code or script asks).
        {
          ...f('Normalize', `Can be added near a poor start ${WORDS.noEffectTag}`, 'The game never reads it. Wheat, Fish, Deer and the other food bonuses say Yes.\nThe food added near a poor start is chosen by the map scripts’ own lists.'),
          noEffect: 'the game loads it but nothing asks for it',
        },
      ],
      flagsHeading: 'Placing',
    },
    {
      id: 'ai',
      label: 'Computer players',
      intro: 'Only changes how computer players value it.',
      tab: RESOURCE_TABS.where,
      fold: 'closed',
      numbers: [
        // Never read (CvInfos.cpp 4606-4607 load them; no code asks).
        { ...n('AITradeModifier', `How much more computer players value it in trade ${WORDS.noEffectTag}`, 'Never read: the game loads it but nothing asks for it. Uranium 30.'), noEffect: 'the game loads it but nothing asks for it' },
        { ...n('AIObjective', `How hard computer players try to get it ${WORDS.noEffectTag}`, 'Never read: the game loads it but nothing asks for it. Gold and Silver 3.'), noEffect: 'the game loads it but nothing asks for it' },
      ],
      texts: [pick('AIStopTradingEra', 'Era computer players stop trading it away', 'Strategic ones only. From this era on, computer players neither sell it nor buy it. Iron: the Atomic era.', ERAS, 'None: never stops')],
    },
    {
      // Its map model (engine art, CvDllResourceInfo.h 35-38); the other three come with it (DB_RESOURCE_ART_SETS).
      id: 'look',
      label: 'Map model',
      tab: RESOURCE_TABS.text,
      fold: 'whenSet',
      texts: [
        { ...pick(
          'ArtDefineTag',
          'Looks like (map model)',
          'The game resource it looks like on the map. Empty: the look it starts with.\nIts other models (on marsh or water, and where there is more of it) come with it.',
          RESOURCE_ART
        ), requiredWhy: 'with no model the game draws nothing on the map' },
      ],
    },
  ],
};

/** Every base value a hint of this table, the resource editor or childTables/resources.ts cites. */
export const CITED: CitedValue[] = [
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'TechReveal', value: 'TECH_BRONZE_WORKING' },
  { table: 'Resources', type: 'RESOURCE_SPICES', column: 'TechCityTrade', value: 'TECH_CALENDAR' },
  { table: 'Resources', type: 'RESOURCE_HIDDEN_ARTIFACTS', column: 'PolicyReveal', value: 'POLICY_EXPLORATION_FINISHER' },
  { table: 'Resources', type: 'RESOURCE_NUTMEG', column: 'CivilizationType', value: 'CIVILIZATION_INDONESIA' },
  { table: 'Resources', type: 'RESOURCE_CLOVES', column: 'CivilizationType', value: 'CIVILIZATION_INDONESIA' },
  { table: 'Resources', type: 'RESOURCE_PEPPER', column: 'CivilizationType', value: 'CIVILIZATION_INDONESIA' },
  { table: 'Resources', type: 'RESOURCE_MARBLE', column: 'WonderProductionMod', value: 15 },
  { table: 'Resources', type: 'RESOURCE_MARBLE', column: 'WonderProductionModObsoleteEra', value: 'ERA_MEDIEVAL' },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'MinAreaSize', value: 3 },
  { table: 'Resources', type: 'RESOURCE_FISH', column: 'MinAreaSize', value: 10 },
  { table: 'Resources', type: 'RESOURCE_JEWELRY', column: 'MinAreaSize', value: 1500 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'Hills', value: 1 },
  { table: 'Resources', type: 'RESOURCE_STONE', column: 'Hills', value: 1 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'Flatlands', value: 1 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'Flatlands', value: 1 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'NoRiverSide', value: 1 },
  { table: 'Resources', type: 'RESOURCE_HORSE', column: 'NoRiverSide', value: 1 },
  { table: 'Resources', type: 'RESOURCE_JEWELRY', column: 'OnlyMinorCivs', value: 1 },
  { table: 'Resources', type: 'RESOURCE_PORCELAIN', column: 'OnlyMinorCivs', value: 1 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'ConstAppearance', value: 50 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'ConstAppearance', value: 100 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'TilesPer', value: 5 },
  { table: 'Resources', type: 'RESOURCE_FISH', column: 'TilesPer', value: 12 },
  { table: 'Resources', type: 'RESOURCE_URANIUM', column: 'Unique', value: 6 },
  { table: 'Resources', type: 'RESOURCE_SILK', column: 'GroupRange', value: 3 },
  { table: 'Resources', type: 'RESOURCE_SILK', column: 'GroupRand', value: 15 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'Player', value: 100 },
  { table: 'Resources', type: 'RESOURCE_HORSE', column: 'Player', value: 75 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'PlacementOrder', value: 0 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'PlacementOrder', value: 4 },
  { table: 'Resources', type: 'RESOURCE_OIL', column: 'MinLandPercent', value: 50 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'RandApp1', value: 25 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'RandApp1', value: 10 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'RandApp2', value: 25 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'RandApp2', value: 10 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'Normalize', value: 1 },
  { table: 'Resources', type: 'RESOURCE_FISH', column: 'Normalize', value: 1 },
  { table: 'Resources', type: 'RESOURCE_DEER', column: 'Normalize', value: 1 },
  { table: 'Resources', type: 'RESOURCE_URANIUM', column: 'AITradeModifier', value: 30 },
  { table: 'Resources', type: 'RESOURCE_GOLD', column: 'AIObjective', value: 3 },
  { table: 'Resources', type: 'RESOURCE_SILVER', column: 'AIObjective', value: 3 },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'AIStopTradingEra', value: 'ERA_POSTMODERN' },
  // The editor's own controls (fieldLabels.ts resource section).
  { table: 'Resources', type: 'RESOURCE_SILK', column: 'Happiness', value: 4 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'ResourceClassType', value: 'RESOURCECLASS_BONUS' },
  { table: 'Resources', type: 'RESOURCE_SILK', column: 'ResourceClassType', value: 'RESOURCECLASS_LUXURY' },
  { table: 'Resources', type: 'RESOURCE_IRON', column: 'ResourceClassType', value: 'RESOURCECLASS_RUSH' },
  { table: 'Resources', type: 'RESOURCE_HORSE', column: 'ResourceClassType', value: 'RESOURCECLASS_RUSH' },
  { table: 'Resources', type: 'RESOURCE_COAL', column: 'ResourceClassType', value: 'RESOURCECLASS_MODERN' },
  { table: 'Resources', type: 'RESOURCE_OIL', column: 'ResourceClassType', value: 'RESOURCECLASS_MODERN' },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'MinLatitude', value: 0 },
  { table: 'Resources', type: 'RESOURCE_WHEAT', column: 'MaxLatitude', value: 90 },
  { table: 'Resource_YieldChanges', type: 'RESOURCE_WHEAT', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Improvement_ResourceTypes', type: 'RESOURCE_BANANA', column: 'ImprovementType', value: 'IMPROVEMENT_PLANTATION' },
  { table: 'Resource_FeatureBooleans', type: 'RESOURCE_BANANA', column: 'FeatureType', value: 'FEATURE_JUNGLE' },
];
