/**
 * The Buildings table's friendly fields: every column not in `featured`, placed in a group.
 *
 * The building editor lays out its six tabs by hand and places each group
 * where its goal is (its layout, src/core/schema/editorLayout.ts: `group` and `fold` slots), so every group
 * here names its tab and every column is shown once. A hint that states a
 * game value cites it in {@link CITED} (tests/cited-values.test.ts).
 */

import type { CitedValue, ColumnFlagSpec, TableFields } from './types';
import { n, f, pick, yes } from './build';
import { TECHS, ERAS, POLICY_BRANCHES, GIVEN_PROMOTIONS, PROMOTIONS, TERRAINS, GREAT_WORKS, BUILDING_CLASSES, BUILDING_ART, SPECIALISTS, WONDER_SPLASH_ANCHORS, VICTORIES } from './choices';
import { TAB_NAMES, WORDS, RARELY_USED } from '../../vocabulary';
import { BUILDING_PLACEMENTS, GREAT_WORK_SLOT_TYPES } from '../civ5data';
import { MELTDOWN_WHY } from '../gameLimits';

/** The building editor's tabs, in order (at most 6, so that all fit in one row). */
const BUILDING_TABS = {
  basics: 'basics',
  gives: 'gives',
  military: 'military',
  where: 'where',
  empire: 'empire',
  text: 'text',
} as const;

/**
 * The Buildings columns that say where the city must stand, shown as Yes/No
 * beside the building's placement rules (the building editor's Requirements
 * tab and a building tweak's placement group use the same words).
 */
export const PLACEMENT_COLUMN_FLAGS: ColumnFlagSpec[] = [
  { column: 'Mountain', label: 'Next to a mountain (Observatory)', hint: 'The Observatory has this rule.' },
  { column: 'Hill', label: 'City on a hill', hint: 'No building of the game has this rule.' },
  { column: 'Flat', label: 'City on flat ground', hint: 'The Windmill has this rule.' },
];

/** The words of where the city must stand: the placement rules (civ5data BUILDING_PLACEMENTS), then the flags above. */
const PLACEMENT_WORDS: ColumnFlagSpec[] = [...BUILDING_PLACEMENTS.map((p) => f(p.column, p.label, p.hint)), ...PLACEMENT_COLUMN_FLAGS];

export const BUILDINGS_FIELDS: TableFields = {
  featured: [
    'ID', 'Type', 'Description', 'Help', 'Strategy', 'Civilopedia', 'Quote', 'ThemingBonusHelp', 'WonderSplashAudio', 'Cost', 'GoldMaintenance', 'PrereqTech', 'SpecialistType', 'SpecialistCount',
    'GreatWorkSlotType', 'GreatWorkCount', 'EnhancedYieldTech', 'BuildingClass', 'FreeBuilding', 'IconAtlas', 'PortraitIndex',
    'Water', 'River', 'FreshWater', 'NearbyMountainRequired', 'Mountain', 'Hill', 'Flat',
  ],
  // The building editor's own controls, and a change's boxes.
  words: {
    numbers: [
      // -1 and 0 are the game's own (CvPlayer::canConstruct refuses -1; getProductionNeeded makes 0 cost 1).
      {
        ...n(
          'Cost',
          'Production cost',
          'Production, at Standard speed. Monument 40, University 160. -1: it cannot be built.\nEarly wonders cost about 185. With -1 it can still be bought with faith or given, as the Monastery and Cathedral.',
          -1
        ),
        warnAt: [{ value: 0, why: 'a cost of 0 makes it cost 1 Production. The Palace has 0 only because every capital gets one free; use -1 for a building nobody can build' }],
      },
      n('GoldMaintenance', 'Gold maintenance', 'Gold paid every turn while the building stands. Library 1, University 2; wonders pay 0.', 0),
      n(
        'SpecialistCount',
        'Specialist slots',
        // CvCityCitizens.cpp 2028; CvCity.cpp 6136: the points need no slot.
        'How many specialists can work here.\nFor example, the University has 2. 0 is allowed: wonders use a kind with 0 slots only to make Great Person points (the Pyramids: Engineer, 0 slots, 1 point).',
        0
      ),
      {
        ...n(
          'GreatWorkCount',
          'Great Work slots',
          'How many works it can hold, at most 4. The Louvre holds 4.\nThe city screen draws four slots per building, and a fifth would stop its list of buildings with an error.',
          0
        ),
        // religions-great-works-routes.md Part 7: CityView.lua fills BuildingFilledGreatWorkSlot1..N, and
        // CityView.xml defines only four, so a fifth is a nil control (a Lua error on the city screen).
        max: 4,
        limitWhy: 'the city screen draws only four Great Work slots per building, so with a fifth its list of buildings stops with an error, and no game building has more than 4',
      },
    ],
    texts: [
      pick('PrereqTech', 'Unlocked by technology', 'The technology that lets players build it. For example, the Library needs Writing.', TECHS, 'None: from the start'),
      pick(
        'SpecialistType',
        'Specialist kind',
        'Which specialists can work here, and which Great Person it makes points for. For example, the Bank has Merchants.',
        SPECIALISTS,
        'None'
      ),
      pick(
        'GreatWorkSlotType',
        'Great Work kind',
        'Which Great Works it holds: Writing, Art or Artifact, or Music. For example, the Louvre holds Art or Artifacts.',
        { options: GREAT_WORK_SLOT_TYPES.map((g) => ({ value: g.type, label: g.label })) },
        'None'
      ),
      pick('EnhancedYieldTech', 'Technology that adds the extra yields', 'For example, Petra gains 6 Culture once Archaeology is researched.', TECHS, 'None: no extra yields'),
      pick('FreeBuilding', 'Free building in every city', 'Pick an ordinary building. A wonder, national wonder or guild would probably crash the game.\nCity-states have none of those, so the trouble comes when one of them finishes this building. For example, the CN Tower gives a free Broadcast Tower in every city.', BUILDING_CLASSES, 'None'),
    ],
    flags: PLACEMENT_WORDS,
  },
  tabs: [
    { id: BUILDING_TABS.basics, label: TAB_NAMES.basics },
    { id: BUILDING_TABS.gives, label: TAB_NAMES.gives },
    { id: BUILDING_TABS.military, label: 'Military and defence' },
    { id: BUILDING_TABS.where, label: 'Where and when' },
    { id: BUILDING_TABS.empire, label: 'Empire and one-time effects' },
    { id: BUILDING_TABS.text, label: TAB_NAMES.textSound },
  ],
  hidden: [
    // docs/reference/game-code/other-settings.md, "Settings outside the guided editors": engine art that comes
    // with the model, written from the game building whose model "Looks like (3D model)" picks (generate/building.ts,
    // generate/areaWrites.ts; DB_BUILDING_ART_PLACEMENT).
    { column: 'DisplayPosition', reason: /* above 0, it is placed as a wonder’s, CvCity.cpp 1026-1033; CvDllBuildingInfo.h 31 */ 'Comes with the model picked under “Looks like (3D model)”: where the city places the model, copied from the game building whose model it is.' },
    { column: 'MapCentering', reason: /* CvTeam.cpp 700-705, 3045-3055 */ 'Never seen: it sets a mark on the team that nothing on screen reads, and no building in the game sets it.' },
    { column: 'ArtInfoCulturalVariation', reason: /* CvDllBuildingInfo.h 35-37 */ 'Comes with the model picked under “Looks like (3D model)”: how the model varies on the map, taken from the game building whose model it is.' },
    { column: 'ArtInfoEraVariation', reason: /* CvDllBuildingInfo.h 35-37 */ 'Comes with the model picked under “Looks like (3D model)”: how the model is drawn on the map, taken from the game building whose model it is.' },
    { column: 'ArtInfoRandomVariation', reason: /* CvDllBuildingInfo.h 35-37 */ 'Comes with the model picked under “Looks like (3D model)”: how the model is drawn on the map, taken from the game building whose model it is.' },
    // Hidden, as it crashes the game (gameLimits.ts MELTDOWN_WHY).
    { column: 'NukeExplosionRand', reason: MELTDOWN_WHY, label: 'Meltdown chance' },
    { column: 'WonderSplashImage', reason: 'The wonder picture: set by its own picker (Wonder picture), else kept from the building it is based on.' },
  ],
  groups: [
    /* ---------------- What it gives ---------------- */
    {
      id: 'cityYields',
      label: 'Yields in this city',
      tab: BUILDING_TABS.gives,
      fold: 'open',
      numbers: [
        n('Happiness', 'Happiness', 'It counts only up to the number of citizens in the city. Below 0 does nothing. The Colosseum gives 2.\nSuch happiness from all sources counts together for that limit.'),
        n('CultureRateModifier', 'City culture bonus (%)', 'Raises the city’s culture by this percent. The Broadcast Tower gives +33%, the Hermitage +50%.'),
      ],
    },
    {
      id: 'happiness',
      label: 'Happiness and growth',
      tab: BUILDING_TABS.gives,
      fold: 'whenSet',
      numbers: [
        n('UnmoddedHappiness', 'Happiness not limited by citizens', 'Like “Happiness”, but in full however few citizens the city has. Below 0 does nothing. Notre Dame gives 10.'),
        n('FoodKept', 'Food kept after growth (%)', 'Food the city keeps when it grows. For example, the Aqueduct keeps 40%.', 0),
        // CvCity.cpp 5918-5920; CvPlayer.cpp 11156-11159.
        n('UnhappinessModifier', 'Unhappiness from citizens (%)', 'In every city you own that is not occupied. Negative means less.\nThe unhappiness each city adds by itself has its own box below. For example, the Forbidden Palace uses -10.'),
        n('CityCountUnhappinessMod', 'Unhappiness from number of cities change (%)', 'Negative means less: -25 cuts the unhappiness each city adds by a quarter.'),
        // CvPlayer.cpp 8247.
        n('HappinessPerCity', 'Happiness per city', 'Happiness for every city you own. For example, the CN Tower gives 1.'),
        // CvPlayer.cpp 10801-10803: policies divided by the sum of all such buildings.
        n('HappinessPerXPolicies', 'Happiness for every few policies', '1 happiness per this many social policies. For a wonder only: several such buildings add up to less happiness.\nTwo buildings with 2 each give 1 for every 4 policies.'),
      ],
      // CvCity.cpp 2497, 5906; CvPlayer.cpp 11262, 11512.
      flags: [f('NoOccupiedUnhappiness', 'Removes occupied-city unhappiness', 'Yes: it works as the Courthouse does, and can be built only in an occupied city.\nThe city is one you conquered, and it stops causing the extra unhappiness.')],
    },
    {
      id: 'greatPeople',
      label: 'Specialists and Great People',
      tab: BUILDING_TABS.gives,
      fold: 'open',
      numbers: [
        n('GreatPeopleRateChange', 'Great Person points per turn', 'Points towards the Great Person of the specialist kind above, every turn. The Pyramids give 1 Great Engineer point.', 0),
        n('GreatPeopleRateModifier', 'City Great Person rate (%)', 'Great People are born this much faster in this city. For example, the Garden gives +25%.'),
        // CvPlayer.cpp 8261.
        n('GlobalGreatPeopleRateModifier', 'Empire Great Person rate (%)', 'Great People are born this much faster in every city.'),
        n('SpecialistExtraCulture', 'Extra culture per specialist', 'Culture from each specialist working in every city you own, not only this one.'),
      ],
    },
    {
      id: 'tourism',
      label: 'Great Works and tourism',
      tab: BUILDING_TABS.gives,
      fold: 'whenSet',
      numbers: [
        n('GreatWorksTourismModifier', 'Great Works tourism bonus (%)', 'Raises the tourism of the Great Works in this city. For example, the Hotel gives +50%.'),
        n('LandmarksTourismPercent', 'Tourism from wonders and improvements (%)', 'This share of the city’s culture from wonders and improvements becomes tourism. The Hotel has 50.\nWorld wonders, natural wonders and improvements such as Landmarks count; without this they give none. The Tourist Center has 100.'),
        n('TechEnhancedTourism', 'Tourism once its technology is researched', 'Tourism it gives after the technology in “Extra yields after a technology”. For example, the Eiffel Tower gives 12.'),
      ],
      texts: [pick('FreeGreatWork', 'Free Great Work when built', "A Great Work placed in this building when it is finished, like the Parthenon’s Frieze.", GREAT_WORKS, 'None')],
    },

    /* ---------------- Military and defence ---------------- */
    {
      id: 'defence',
      label: 'City defence',
      tab: BUILDING_TABS.military,
      fold: 'open',
      numbers: [
        { ...n('Defense', 'City defence strength', 'Combat strength added to the city. For example, the Walls add 5.'), scale: 100 },
        n('ExtraCityHitPoints', 'Extra city hit points', 'For example, the Castle adds 25.', 0),
        // CvPlayer.cpp 2395: kept when a roll of 0 to 99 is below it.
        { ...n('ConquestProb', 'Survives conquest chance (%)', 'Chance the building is kept when the city is taken. 0 means always destroyed.\nThe game uses 66 for most buildings, 100 for world wonders, 0 for national wonders.', 0), max: 100 },
        n('NukeModifier', 'Nuclear damage change (%)', 'Negative means less damage. For example, the Bomb Shelter uses -75.'),
      ],
      flags: [
        f('CityWall', 'Draws a city wall on the map', 'Only the look of the city on the map. It changes nothing in play: for strength use City defence strength.'),
        f('NeverCapture', 'Never captured when the city falls', 'Yes: always destroyed when the city is taken.'),
        // CvCity.cpp 14109-14135 is the only reader and nothing calls it; canRangeStrike (14016) does not ask.
        { ...f('AllowsRangeStrike', `Lets the city make a ranged strike ${WORDS.noEffectTag}`, 'The game never uses this: every city can make a ranged strike from the start, with or without Walls.'), noEffect: 'every city can make a ranged strike from the start' },
        { ...f('NukeImmune', `Marked safe from nuclear attack ${WORDS.noEffectTag}`, 'The game never reads it. Use “Nuclear damage change” instead.\nThe Palace and many wonders say Yes, but it does not shield the city. Nuclear attacks do not destroy buildings anyway.'), noEffect: 'the game never reads it' },
      ],
    },
    {
      id: 'trained',
      label: 'Units trained here',
      tab: BUILDING_TABS.military,
      fold: 'open',
      numbers: [
        n('MilitaryProductionModifier', 'Military production bonus (%)', 'This city builds military units this much faster.'),
        n('HealRateChange', 'Unit healing in city', 'Extra hit points units recover each turn in this city.', 0),
        n('AirModifier', 'Extra aircraft slots', 'More aircraft can be based in this city. For example, the Airport adds 4.'),
      ],
      texts: [pick('TrainedFreePromotion', 'Free promotion for units trained here', 'For example, the Heroic Epic gives Morale.', GIVEN_PROMOTIONS, 'None')],
    },
    {
      id: 'empireMilitary',
      label: 'Empire military',
      tab: BUILDING_TABS.military,
      fold: 'whenSet',
      numbers: [
        // CvTeam.cpp 709-722: added once, to the cities the team has then.
        n('GlobalDefenseMod', 'Defence from buildings, all cities (%)', 'For buildings such as Walls, in every city you have when it is finished.\nYour team’s cities get it too, but not cities founded or taken later. For example, the Red Fort gives +25%.'),
        n('GreatGeneralRateModifier', 'Great General rate (%)', 'Great Generals come this much faster.'),
        n('UnitUpgradeCostMod', 'Unit upgrade cost change (%)', 'Negative makes upgrades cheaper. For example, the Pentagon uses -33.'),
        // CvPlayer.cpp 8268; CvCity.cpp 3545.
        n('GlobalExperience', 'Experience for new units in all cities', 'Experience every new unit in every city starts with.', 0),
        n('CapturePlunderModifier', 'Gold an enemy takes when this city is captured (%)', 'Only whole hundreds count: 100 doubles the gold, 50 changes nothing, -1 to -199 leaves none.\n-200 or less costs the enemy gold instead. Above 0 it is a drawback for the city’s owner. For example, the Burial Tomb uses 100.'),
      ],
      texts: [
        // CvPlayer.cpp 8237-8239, 18004-18036.
        pick('FreePromotion', 'Free promotion for all your eligible units', 'For example, the Great Lighthouse gives its promotion to your ships.', GIVEN_PROMOTIONS, 'None'),
        pick('FreePromotionRemoved', 'Takes back a free promotion from your units', 'Undoes one grant of it by a building or policy. What it does in play: not tried in a game yet.\nNo building of the game uses it.', PROMOTIONS, 'None'),
      ],
      flags: [
        f('BorderObstacle', 'Blocks enemy movement across your borders', 'Like the Great Wall.'),
        f('Airlift', 'Enables airlifting units', 'Like the Airport.'),
      ],
    },

    /* ---------------- Where and when ---------------- */
    {
      id: 'site',
      label: 'Where it can be built',
      tab: BUILDING_TABS.where,
      fold: 'open',
      numbers: [
        n('MinAreaSize', 'Smallest body of water that counts', 'In tiles, for a coastal building. 0: any water. -1: the game’s usual 10.\nThe Harbor uses 10, so a small lake does not count.'),
      ],
      texts: [
        // CvCity.cpp 13931-13963.
        pick('NearbyTerrainRequired', 'Needs this terrain nearby', 'The city must stand on this terrain or right next to it. For example, Petra needs Desert.', TERRAINS, 'None: anywhere'),
        pick('ProhibitedCityTerrain', 'Not on this terrain', 'The city may not stand on this terrain.', TERRAINS, 'None: on any land'),
      ],
    },
    {
      id: 'needs',
      label: 'Buildings and resources it needs',
      tab: BUILDING_TABS.where,
      fold: 'open',
      // CvPlayer.cpp 7167.
      numbers: [n('CitiesPrereq', 'Number of cities needed', 'Players must own this many cities first.', 0)],
      texts: [
        pick(
          'PolicyBranchType',
          'Needs this policy branch adopted',
          // CvPlayer.cpp 6999-7006.
          'You must have opened this branch of social policies. The Hanging Gardens need Tradition, the Kremlin Order.',
          POLICY_BRANCHES,
          'None: no branch needed'
        ),
      ],
      flags: [
        f('HolyCity', 'Holy City only', 'Yes: only a city that founded a religion can build it.'),
        f('UnlockedByBelief', 'Buying it with faith needs a belief', 'Yes: only a city whose religion has a belief that allows this building can buy it with faith.\nIt can still be built with production, unless its production cost is -1.'),
        // CvBuildingClasses.cpp 1403: the getter is never called; InfoTooltipInclude.lua 128 reads the column for a tooltip line.
        { ...f('UnlockedByLeague', `Only through a World Congress vote ${WORDS.noEffectTag}`, 'The game never checks it. To stop it from being built, set its production cost to -1.\nWith a normal cost anyone can build it at once. This setting only adds a World Congress line to its tooltip.'), noEffect: 'it only adds a line to the tooltip, and anyone can build it. To keep it from being built, set its production cost to -1' },
      ],
    },
    {
      id: 'when',
      label: 'When it is available',
      tab: BUILDING_TABS.where,
      fold: 'whenSet',
      texts: [
        pick('ObsoleteTech', WORDS.outOfDate, 'After this technology the building stops working, like the Great Wall at Dynamite.', TECHS, 'None: never goes out of date'),
        pick('FreeStartEra', 'Free in new cities in late-era starts', 'New cities get it free in games that start in this era or later, unless nobody can build it.\nFor example, the Forge from the Industrial era.', ERAS, 'None: never free'),
        pick('MaxStartEra', 'Not available in late-era starts', 'Games that start after this era do not offer it.', ERAS, 'None: always offered'),
        // (CvPlayer.cpp 7029-7039 canConstruct, the player's check with default arguments; CvCity.cpp 12959-12975
        // production moved over; a loop recurses without end: otherSettingsRules.ts building.replacementLoop).
        pick(
          'ReplacementBuildingClass',
          'Stops once this can be built',
          'Once you can build the chosen kind, you can no longer start this one in any city.\nProduction already put into it moves to the chosen building. The game asks this of you, not of each city: a city that cannot build the chosen kind (it lacks a building that one needs there) can then build neither. It does not make it a civilization’s unique building (that is “Who can build it”). A kind that leads back to this one is refused: the game would crash. No building in the game uses it.',
          BUILDING_CLASSES,
          'None: never stops'
        ),
      ],
    },
    {
      id: 'buying',
      label: 'Buying it',
      tab: BUILDING_TABS.where,
      fold: 'whenSet',
      numbers: [
        n('HurryCostModifier', 'Gold price change (%)', '25 is a quarter dearer, below 0 cheaper. -1 alone: it cannot be bought.\nThe price is rounded down to whole tens. Wonders always use -1. -100 makes it free, and below -100 buying it would give the buyer gold: 5CAM refuses that.'),
        n('FaithCost', 'Faith price', 'Faith needed to buy it, more in later eras. 0: it cannot be bought with faith; below 15 can be rounded down to 0.\nAlso turn on “Buying it with faith needs a belief” and let a belief allow it: without that anyone can buy it in any city that follows a religion, without its technology, as often as they like. For example, the Pagoda costs 200.', 0),
        n('NumCityCostMod', 'Extra production cost for each city you own', 'This much production is added for each city. National wonders use 30, so they cost more in big empires.'),
      ],
    },

    /* ---------------- Empire and one-time effects ---------------- */
    {
      id: 'finished',
      label: 'When it is finished',
      tab: BUILDING_TABS.empire,
      fold: 'open',
      numbers: [
        n('FreeTechs', 'Free technologies', 'For example, the Great Library gives 1.', 0),
        n('FreePolicies', 'Free social policies', 'For example, the Oracle gives 1.', 0),
        n('FreeGreatPeople', 'Free Great Person of your choice', 'For example, the Leaning Tower gives 1.', 0),
        n('Gold', 'Instant gold when built', 'Added to your treasury once, when it is finished. No building of the game uses it.', 0),
        // CvPlayer.cpp 8114-8129.
        n('GlobalPopulationChange', 'Population change in every city', 'For example, the CN Tower adds 1.'),
        n('MinorFriendshipChange', 'City-state influence on completion', 'No building in the game sets it, so what a number here does: not tried in a game yet.'),
      ],
      texts: [
        pick('FreeBuildingThisCity', 'Free building in this city', 'Gives this city another building for free. For example, the Great Library gives a free Library.', BUILDING_CLASSES, 'None'),
      ],
      flags: [
        f('GoldenAge', 'Triggers a golden age', 'Like the Taj Mahal.'),
        yes('InstantSpyRankChange', 'Your spies go up a rank', 'When it is finished, each living spy rises one rank, none past the third. The National Intelligence Agency has it.'),
      ],
    },
    {
      id: 'empireBonuses',
      label: 'Empire-wide bonuses',
      tab: BUILDING_TABS.empire,
      fold: 'whenSet',
      numbers: [
        n('GlobalCultureRateModifier', 'Empire culture bonus (%)', 'For example, the Sistine Chapel gives +25%.'),
        n('WonderProductionModifier', 'Wonder production bonus in this city (%)', 'This city builds world and national wonders this much faster. No building of the game uses it.'),
        n('BuildingProductionModifier', 'Building production bonus in this city (%)', 'For example, the Windmill gives +10%.'),
        n('SpaceProductionModifier', 'Spaceship production bonus in this city (%)', 'This city builds spaceship parts this much faster. The Spaceship Factory gives +50%.'),
        // CvPlayer.cpp 8273; CvCity.cpp 5027.
        n('GlobalSpaceProductionModifier', 'Empire spaceship production (%)', 'Every city builds spaceship parts this much faster. The Hubble Space Telescope gives +25%.'),
        n('WorkerSpeedModifier', 'Worker speed bonus (%)', 'For example, the Pyramids give +25%.'),
        n('GoldenAgeModifier', 'Golden age length bonus (%)', 'For example, Chichen Itza gives +50%.'),
        n('PolicyCostModifier', 'Social policy cost (%)', 'Negative makes policies cheaper. For example, Cristo Redentor uses -10.'),
        n('PlotCultureCostModifier', 'Cost of new tiles by culture, this city (%)', 'Negative: this city needs less culture for each new tile. The Krepost: -25. All cuts together stop at -85.'),
        // CvPlayer.cpp 8227; CvCity.cpp 7464.
        n('GlobalPlotCultureCostModifier', 'Cost of new tiles by culture, all cities (%)', 'For example, Angkor Wat uses -25.'),
        n('PlotBuyCostModifier', 'Cost to buy tiles with gold, this city (%)', 'Negative makes tiles cheaper to buy in this city. The Krepost uses -25.'),
        // CvPlayer.cpp 8228, 23241-23243.
        n('GlobalPlotBuyCostModifier', 'Cost to buy tiles with gold, all cities (%)', 'Negative makes tiles cheaper to buy in every city. Angkor Wat uses -25.'),
        n('GreatPersonExpendGold', 'Gold when a Great Person is used', 'For example, the Mausoleum of Halicarnassus gives 100.', 0),
        n('GreatScientistBeakerModifier', 'Science from Great Scientists (%)', 'Added to what a Great Scientist gives when used to discover. The International Space Station gives +33%.'),
        n('MedianTechPercentChange', 'Science from research agreements (added %)', 'Added to the 50% an agreement pays: 25 makes it 75%, half as much again.\nFor example, the Porcelain Tower uses 25.'),
        n('CityConnectionTradeRouteModifier', 'Gold from city connections (%)', 'For example, Machu Picchu gives +25%.'),
      ],
      flags: [
        f('ExtraLuxuries', 'One more of each luxury the city has', 'Like the Bazaar.'),
        f('AllowsWaterRoutes', 'Connects to the capital over water', 'Like the Harbor.'),
      ],
    },
    {
      id: 'religion',
      label: 'Religion and spies',
      tab: BUILDING_TABS.empire,
      fold: 'whenSet',
      numbers: [
        n('ExtraMissionarySpreads', 'Extra missionary spreads', 'Missionaries and Great Prophets made or bought here spread religion this many more times. Great Mosque of Djenne: 1.', 0),
        n('ReligiousPressureModifier', 'Religious pressure bonus (%)', 'For example, the Grand Temple gives +100%.'),
        n('EspionageModifier', 'Spy defence in this city (%)', 'Negative slows enemy spies. For example, the Constabulary uses -25.'),
        n('GlobalEspionageModifier', 'Spy defence in all cities (%)', 'For example, the National Intelligence Agency uses -15.'),
        n('ExtraSpies', 'Extra spies', 'For example, the National Intelligence Agency gives 1.', 0),
        // CvEspionageClasses.cpp 206, 689, 1450-1467: the start rank is not checked against the three ranks (0, 1, 2); a
        // fourth has no name, and EspionageOverview.lua 378 and 562 find no picture for it. Several buildings add up.
        {
          ...n('SpyRankChange', 'New spies start higher (ranks)', 'At most 2 from all your buildings together. Spies you have keep their rank.\nThere are three ranks, so 2 is the most a spy can gain. For example, the National Intelligence Agency gives 1.', 0),
          max: 2,
          limitWhy: 'spies have only three ranks, and a spy above the third would stop the spy screen',
        },
      ],
      flags: [
        // CvPlayer.cpp 7961-7963 alone; CvPolicyClasses.cpp GetNumericModifier has no case for that bonus.
        { ...f('IsReligious', `Counts as religious ${WORDS.noEffectTag}`, 'It does nothing: the only rule that reads it is a policy bonus no social policy can set.\nTo sell it for faith, see its “Faith price”. No building of the game uses it.'), noEffect: 'the only rule that reads it is a policy bonus no social policy can set' },
        // CvGame.cpp 765-768 (SetReligionTech).
        f('FoundsReligion', 'Old “founds a religion” setting', 'It does not found a religion. No building of the game uses it.\nThe game only notes the technology this building needs as its religion technology.'),
        f('Espionage', 'Spy building: left out of games without spies', 'Yes: not in a game without espionage. The Constabulary, Police Station and Great Firewall say Yes.'),
        f('AffectSpiesNow', 'Spy defence applies at once to spies already in the city', 'Yes: when it is finished, spies already working in the city feel its spy defence at once. The Great Firewall says Yes.'),
      ],
    },
    {
      id: 'trade',
      label: 'Trade and diplomacy',
      tab: BUILDING_TABS.empire,
      fold: 'whenSet',
      numbers: [
        n('TradeRouteRecipientBonus', 'Gold for you from routes to this city', 'What you earn for each route another civilization sends here. The Market gives 1.\nYour own routes and those of city-states give nothing. The East India Company gives 4.'),
        n('TradeRouteTargetBonus', 'Gold for others from routes to this city', 'What the other civilization earns for each route it sends here. The Market gives 1. It tempts them to trade with you.'),
        n('NumTradeRouteBonus', 'Extra trade routes', 'For example, the Colossus gives 1.', 0),
        n('TradeRouteSeaDistanceModifier', 'Sea trade route range (%)', 'For example, the Harbor gives +50%.'),
        n('TradeRouteSeaGoldBonus', 'Sea trade route gold (hundredths)', /* game test G497 */ '100 is 2 Gold for you, for each sea route from this city to another player. Below 0 does nothing.\nEvery sea route’s gold is doubled, so the Harbor’s 100 is 1 Gold, then 2. A route to a city-state counts too, but not one between your own cities.'),
        n('TradeRouteLandDistanceModifier', 'Land trade route range (%)', 'For example, the Caravansary gives +50%.'),
        n('TradeRouteLandGoldBonus', 'Land trade route gold (hundredths)', /* game test G497 */ '200 is 2 Gold for you, for each land route from this city to another player. Below 0 does nothing.\nThe Caravansary has 200, 25% more when the city is on a river. A route to a city-state counts too, but not one between your own cities.'),
        n('CityStateTradeRouteProductionModifier', 'Production from city-state trade routes (%)', 'For example, the Hanse uses 5.'),
        n('ExtraLeagueVotes', 'Extra World Congress votes', 'For example, the Forbidden Palace gives 2.', 0),
      ],
      flags: [
        f('AllowsFoodTradeRoutes', 'Lets caravans and cargo ships carry food to your cities', 'Like the Granary.'),
        f('AllowsProductionTradeRoutes', 'Lets caravans and cargo ships carry production to your cities', 'Like the Workshop.'),
      ],
    },
    {
      id: 'rare',
      label: RARELY_USED,
      tab: BUILDING_TABS.empire,
      fold: 'whenSet',
      intro: 'Few buildings of the game set these. Change them only if you know you need them.',
      numbers: [
        n('XBuiltTriggersIdeologyChoice', 'Buildings that bring the ideology choice', 'The Factory uses 3: three Factories let a player choose an ideology.', 0),
        { ...n('LeagueCost', 'World Congress project cost', 'The game reads it but nothing uses it. No building of the game sets it.', 0), noEffect: 'the game reads it but nothing uses it' },
        n('TechShare', 'Free technologies known by this many players', 'You get each technology this many players you have met know. 0: off. Its effect: not tried in a game yet.\nNo building of the game has a number here.', 0),
        n('LevelPrereq', 'Needs a unit of this level', 'It can be built only once one of your units has reached this level.\nUnits start at level 1 and go up one with each promotion they earn. No building of the game uses it.', 0),
        n('Experience', 'Experience for new units (any kind)', 'Use the list “Experience for new units” instead. No building of the game sets this.', 0),
        n('MutuallyExclusiveGroup', 'Only one of a group', 'Buildings with the same number exclude each other. -1: none.'),
        // CvTeam::processBuilding, CvTeam.cpp 688; docs/reference/game-code/ruins-victories-congress.md, Part F.
        n(
          'VictoryPoints',
          'Victory points',
          'Its team gets these points while it owns the building.\nVictory points count only when a technology that ends the game is researched and a victory is “Won by victory points”. No building of the game sets it.'
        ),
      ],
      texts: [
        // CvPlayer::canConstruct, CvPlayer.cpp 7042-7046.
        pick('VictoryPrereq', 'Only in games where this victory is on', 'It cannot be built in a game where this victory is switched off, and city-states can never build it.\nIt does not count towards that victory. No building of the game sets it.', VICTORIES, 'None: in every game'),
      ],
      flags: [
        { ...f('DiplomaticVoting', `Diplomatic voting ${WORDS.noEffectTag}`, 'It gives no World Congress vote in Brave New World.\nIt is left over from an older rule: the World Congress never checks it. No building of the game uses it.'), noEffect: 'the World Congress never checks it' },
        f('NullifyInfluenceModifier', 'Blocks others’ tourism bonus from technology', 'While you own it, others lose bonuses such as the Internet’s +100% tourism against you. The Great Firewall says Yes.'),
        f('InstantMilitaryIncrease', 'Instantly gives military units', 'When finished, you get one more of each kind of land fighting unit you own.\nThey are placed near this city; the copying stops at the first copy that has no room. The Terracotta Army says Yes.'),
        // CvCity.cpp 6157-6164; CvPlayer.cpp 8125.
        f('TeamShare', 'Empire effects shared with your team', 'Yes: effects such as free promotions also go to the other players of your team.\nAnother such effect is population in every city. No building of the game uses it.'),
        f('PlayerBorderObstacle', 'Great Wall effect for your own land only', 'Others’ land units pay 1 extra move for each tile of your land, without open borders.\nThe Great Wall uses “Blocks enemy movement across your borders” instead, which covers your whole team. No building of the game uses this one.'),
        f('Capital', 'Acts as the palace', 'Makes this the capital. Only for buildings based on the Palace.'),
      ],
    },

    /* ---------------- Text and art ---------------- */
    {
      // Beside the wonder picture (the building editor's Text tab, a change's Basics): which corner of it stays put
      // (WonderPopup.lua 39-48: the anchor, then OnUpdate shrinks the picture from 1.5 times its size over 5 seconds).
      id: 'wonderPicture',
      label: 'Wonder picture',
      tab: BUILDING_TABS.text,
      texts: [
        { ...pick(
          'WonderSplashAnchor',
          'Corner that stays in view',
          'The picture opens enlarged and shrinks to fit; what is in this corner stays in view.\nIt opens at one and a half times its size and shrinks over five seconds when the wonder is finished, so put what matters near this corner. Most of the game’s wonders keep the top right.',
          WONDER_SPLASH_ANCHORS
        ), requiredWhy: 'with none the game keeps the top right corner in view: choose that' },
      ],
    },
    {
      id: 'art',
      label: '3D model',
      tab: BUILDING_TABS.text,
      fold: 'whenSet',
      texts: [
        { ...pick(
          'ArtDefineTag',
          'Looks like (3D model)',
          'The game building it looks like in the city. Empty: the look it starts with.\nWhere the city places the model comes with it, as that game building has it. A wonder’s model is placed only for a building built or bought, not for one given free; whether a building only given free shows an ordinary model: not tried in a game yet. It always has a model, as every game building does.',
          BUILDING_ART
        ), requiredWhy: 'every building of the game names a model' },
      ],
    },
  ],
};


/** Base values the hints above and the building editor's own hints cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Buildings', type: 'BUILDING_MONASTERY', column: 'Cost', value: -1 },
  { table: 'Buildings', type: 'BUILDING_CATHEDRAL', column: 'Cost', value: -1 },
  { table: 'Buildings', type: 'BUILDING_PALACE', column: 'Cost', value: 0 },
  { table: 'Buildings', type: 'BUILDING_COLOSSEUM', column: 'Happiness', value: 2 },
  { table: 'Buildings', type: 'BUILDING_BROADCAST_TOWER', column: 'CultureRateModifier', value: 33 },
  { table: 'Buildings', type: 'BUILDING_HERMITAGE', column: 'CultureRateModifier', value: 50 },
  { table: 'Buildings', type: 'BUILDING_NOTRE_DAME', column: 'UnmoddedHappiness', value: 10 },
  { table: 'Buildings', type: 'BUILDING_AQUEDUCT', column: 'FoodKept', value: 40 },
  { table: 'Buildings', type: 'BUILDING_FORBIDDEN_PALACE', column: 'UnhappinessModifier', value: -10 },
  { table: 'Buildings', type: 'BUILDING_CN_TOWER', column: 'HappinessPerCity', value: 1 },
  { table: 'Buildings', type: 'BUILDING_PYRAMID', column: 'GreatPeopleRateChange', value: 1 },
  { table: 'Buildings', type: 'BUILDING_PYRAMID', column: 'SpecialistType', value: 'SPECIALIST_ENGINEER' },
  { table: 'Buildings', type: 'BUILDING_PYRAMID', column: 'SpecialistCount', value: 0 },
  { table: 'Buildings', type: 'BUILDING_GARDEN', column: 'GreatPeopleRateModifier', value: 25 },
  { table: 'Buildings', type: 'BUILDING_HOTEL', column: 'GreatWorksTourismModifier', value: 50 },
  { table: 'Buildings', type: 'BUILDING_HOTEL', column: 'LandmarksTourismPercent', value: 50 },
  { table: 'Buildings', type: 'BUILDING_TOURIST_CENTER', column: 'LandmarksTourismPercent', value: 100 },
  { table: 'Buildings', type: 'BUILDING_EIFFEL_TOWER', column: 'TechEnhancedTourism', value: 12 },
  { table: 'Buildings', type: 'BUILDING_PARTHENON', column: 'FreeGreatWork', value: 'GREAT_WORK_PARTHENON_FRIEZE' },
  { table: 'Buildings', type: 'BUILDING_WALLS', column: 'Defense', value: 500 },
  { table: 'Buildings', type: 'BUILDING_CASTLE', column: 'ExtraCityHitPoints', value: 25 },
  { table: 'Buildings', type: 'BUILDING_MARKET', column: 'ConquestProb', value: 66 },
  { table: 'Buildings', type: 'BUILDING_STONEHENGE', column: 'ConquestProb', value: 100 },
  { table: 'Buildings', type: 'BUILDING_HEROIC_EPIC', column: 'ConquestProb', value: 0 },
  { table: 'Buildings', type: 'BUILDING_BOMB_SHELTER', column: 'NukeModifier', value: -75 },
  { table: 'Buildings', type: 'BUILDING_AIRPORT', column: 'AirModifier', value: 4 },
  { table: 'Buildings', type: 'BUILDING_HEROIC_EPIC', column: 'TrainedFreePromotion', value: 'PROMOTION_MORALE' },
  { table: 'Buildings', type: 'BUILDING_RED_FORT', column: 'GlobalDefenseMod', value: 25 },
  { table: 'Buildings', type: 'BUILDING_PENTAGON', column: 'UnitUpgradeCostMod', value: -33 },
  { table: 'Buildings', type: 'BUILDING_BURIAL_TOMB', column: 'CapturePlunderModifier', value: 100 },
  { table: 'Buildings', type: 'BUILDING_GREAT_LIGHTHOUSE', column: 'FreePromotion', value: 'PROMOTION_GREAT_LIGHTHOUSE' },
  { table: 'Buildings', type: 'BUILDING_GREAT_WALL', column: 'BorderObstacle', value: 1 },
  { table: 'Buildings', type: 'BUILDING_AIRPORT', column: 'Airlift', value: 1 },
  { table: 'Buildings', type: 'BUILDING_HARBOR', column: 'MinAreaSize', value: 10 },
  { table: 'Buildings', type: 'BUILDING_PETRA', column: 'NearbyTerrainRequired', value: 'TERRAIN_DESERT' },
  { table: 'Buildings', type: 'BUILDING_HANGING_GARDEN', column: 'PolicyBranchType', value: 'POLICY_BRANCH_TRADITION' },
  { table: 'Buildings', type: 'BUILDING_KREMLIN', column: 'PolicyBranchType', value: 'POLICY_BRANCH_ORDER' },
  { table: 'Buildings', type: 'BUILDING_GREAT_WALL', column: 'ObsoleteTech', value: 'TECH_DYNAMITE' },
  { table: 'Buildings', type: 'BUILDING_FORGE', column: 'FreeStartEra', value: 'ERA_INDUSTRIAL' },
  { table: 'Buildings', type: 'BUILDING_STONEHENGE', column: 'HurryCostModifier', value: -1 },
  { table: 'Buildings', type: 'BUILDING_PAGODA', column: 'FaithCost', value: 200 },
  { table: 'Buildings', type: 'BUILDING_HEROIC_EPIC', column: 'NumCityCostMod', value: 30 },
  { table: 'Buildings', type: 'BUILDING_GREAT_LIBRARY', column: 'FreeTechs', value: 1 },
  { table: 'Buildings', type: 'BUILDING_ORACLE', column: 'FreePolicies', value: 1 },
  { table: 'Buildings', type: 'BUILDING_LEANING_TOWER', column: 'FreeGreatPeople', value: 1 },
  { table: 'Buildings', type: 'BUILDING_CN_TOWER', column: 'GlobalPopulationChange', value: 1 },
  { table: 'Buildings', type: 'BUILDING_INTELLIGENCE_AGENCY', column: 'InstantSpyRankChange', value: 1 },
  { table: 'Buildings', type: 'BUILDING_INTELLIGENCE_AGENCY', column: 'GlobalEspionageModifier', value: -15 },
  { table: 'Buildings', type: 'BUILDING_INTELLIGENCE_AGENCY', column: 'ExtraSpies', value: 1 },
  { table: 'Buildings', type: 'BUILDING_INTELLIGENCE_AGENCY', column: 'SpyRankChange', value: 1 },
  { table: 'Buildings', type: 'BUILDING_GREAT_LIBRARY', column: 'FreeBuildingThisCity', value: 'BUILDINGCLASS_LIBRARY' },
  { table: 'Buildings', type: 'BUILDING_TAJ_MAHAL', column: 'GoldenAge', value: 1 },
  { table: 'Buildings', type: 'BUILDING_SISTINE_CHAPEL', column: 'GlobalCultureRateModifier', value: 25 },
  { table: 'Buildings', type: 'BUILDING_WINDMILL', column: 'BuildingProductionModifier', value: 10 },
  { table: 'Buildings', type: 'BUILDING_PYRAMID', column: 'WorkerSpeedModifier', value: 25 },
  { table: 'Buildings', type: 'BUILDING_CHICHEN_ITZA', column: 'GoldenAgeModifier', value: 50 },
  { table: 'Buildings', type: 'BUILDING_CRISTO_REDENTOR', column: 'PolicyCostModifier', value: -10 },
  { table: 'Buildings', type: 'BUILDING_ANGKOR_WAT', column: 'GlobalPlotCultureCostModifier', value: -25 },
  { table: 'Buildings', type: 'BUILDING_MAUSOLEUM_HALICARNASSUS', column: 'GreatPersonExpendGold', value: 100 },
  { table: 'Buildings', type: 'BUILDING_PORCELAIN_TOWER', column: 'MedianTechPercentChange', value: 25 },
  { table: 'Buildings', type: 'BUILDING_MACHU_PICHU', column: 'CityConnectionTradeRouteModifier', value: 25 },
  { table: 'Buildings', type: 'BUILDING_BAZAAR', column: 'ExtraLuxuries', value: 1 },
  { table: 'Buildings', type: 'BUILDING_HARBOR', column: 'AllowsWaterRoutes', value: 1 },
  { table: 'Buildings', type: 'BUILDING_GRAND_TEMPLE', column: 'ReligiousPressureModifier', value: 100 },
  { table: 'Buildings', type: 'BUILDING_CONSTABLE', column: 'EspionageModifier', value: -25 },
  { table: 'Buildings', type: 'BUILDING_MARKET', column: 'TradeRouteRecipientBonus', value: 1 },
  { table: 'Buildings', type: 'BUILDING_MARKET', column: 'TradeRouteTargetBonus', value: 1 },
  { table: 'Buildings', type: 'BUILDING_NATIONAL_TREASURY', column: 'TradeRouteRecipientBonus', value: 4 },
  { table: 'Buildings', type: 'BUILDING_COLOSSUS', column: 'NumTradeRouteBonus', value: 1 },
  { table: 'Buildings', type: 'BUILDING_HARBOR', column: 'TradeRouteSeaDistanceModifier', value: 50 },
  { table: 'Buildings', type: 'BUILDING_HARBOR', column: 'TradeRouteSeaGoldBonus', value: 100 },
  { table: 'Buildings', type: 'BUILDING_CARAVANSARY', column: 'TradeRouteLandDistanceModifier', value: 50 },
  { table: 'Buildings', type: 'BUILDING_CARAVANSARY', column: 'TradeRouteLandGoldBonus', value: 200 },
  { table: 'Buildings', type: 'BUILDING_HANSE', column: 'CityStateTradeRouteProductionModifier', value: 5 },
  { table: 'Buildings', type: 'BUILDING_FORBIDDEN_PALACE', column: 'ExtraLeagueVotes', value: 2 },
  { table: 'Buildings', type: 'BUILDING_GRANARY', column: 'AllowsFoodTradeRoutes', value: 1 },
  { table: 'Buildings', type: 'BUILDING_WORKSHOP', column: 'AllowsProductionTradeRoutes', value: 1 },
  { table: 'Buildings', type: 'BUILDING_FACTORY', column: 'XBuiltTriggersIdeologyChoice', value: 3 },
  // The building editor's own boxes (its layout, src/core/schema/editorLayout.ts).
  { table: 'Buildings', type: 'BUILDING_MONUMENT', column: 'Cost', value: 40 },
  { table: 'Buildings', type: 'BUILDING_LIBRARY', column: 'Cost', value: 75 },
  { table: 'Buildings', type: 'BUILDING_UNIVERSITY', column: 'Cost', value: 160 },
  { table: 'Buildings', type: 'BUILDING_STONEHENGE', column: 'Cost', value: 185 },
  { table: 'Buildings', type: 'BUILDING_LIBRARY', column: 'GoldMaintenance', value: 1 },
  { table: 'Buildings', type: 'BUILDING_UNIVERSITY', column: 'GoldMaintenance', value: 2 },
  { table: 'Buildings', type: 'BUILDING_LIBRARY', column: 'PrereqTech', value: 'TECH_WRITING' },
  { table: 'Buildings', type: 'BUILDING_BANK', column: 'SpecialistType', value: 'SPECIALIST_MERCHANT' },
  { table: 'Buildings', type: 'BUILDING_UNIVERSITY', column: 'SpecialistCount', value: 2 },
  { table: 'Buildings', type: 'BUILDING_LOUVRE', column: 'GreatWorkCount', value: 4 },
  { table: 'Buildings', type: 'BUILDING_PETRA', column: 'EnhancedYieldTech', value: 'TECH_ARCHAEOLOGY' },
  { table: 'Buildings', type: 'BUILDING_CN_TOWER', column: 'FreeBuilding', value: 'BUILDINGCLASS_BROADCAST_TOWER' },
  { table: 'Buildings', type: 'BUILDING_OBSERVATORY', column: 'Mountain', value: 1 },
  { table: 'Building_YieldChanges', type: 'BUILDING_MONUMENT', column: 'Yield', value: 2, where: { YieldType: 'YIELD_CULTURE' } },
  { table: 'Building_FreeUnits', type: 'BUILDING_PYRAMID', column: 'NumUnits', value: 2, where: { UnitType: 'UNIT_WORKER' } },
  { table: 'Building_ClassesNeededInCity', type: 'BUILDING_ARMORY', column: 'BuildingClassType', value: 'BUILDINGCLASS_BARRACKS' },
  { table: 'Building_LocalResourceOrs', type: 'BUILDING_STABLE', column: 'ResourceType', value: 'RESOURCE_HORSE' },
  { table: 'Building_SpecialistYieldChanges', type: 'BUILDING_STATUE_OF_LIBERTY', column: 'Yield', value: 1, where: { SpecialistType: 'SPECIALIST_SCIENTIST', YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Buildings', type: 'BUILDING_PALACE', column: 'NukeImmune', value: 1 },
  { table: 'Buildings', type: 'BUILDING_SPACESHIP_FACTORY', column: 'SpaceProductionModifier', value: 50 },
  { table: 'Buildings', type: 'BUILDING_HUBBLE', column: 'GlobalSpaceProductionModifier', value: 25 },
  { table: 'Buildings', type: 'BUILDING_KREPOST', column: 'PlotCultureCostModifier', value: -25 },
  { table: 'Buildings', type: 'BUILDING_KREPOST', column: 'PlotBuyCostModifier', value: -25 },
  { table: 'Defines', type: 'CULTURE_PLOT_COST_MOD_MINIMUM', column: 'Value', value: -85 },
  { table: 'Buildings', type: 'BUILDING_ANGKOR_WAT', column: 'GlobalPlotBuyCostModifier', value: -25 },
  { table: 'Buildings', type: 'BUILDING_INTERNATIONAL_SPACE_STATION', column: 'GreatScientistBeakerModifier', value: 33 },
  { table: 'Buildings', type: 'BUILDING_MOSQUE_OF_DJENNE', column: 'ExtraMissionarySpreads', value: 1 },
  { table: 'Buildings', type: 'BUILDING_CONSTABLE', column: 'Espionage', value: 1 },
  { table: 'Buildings', type: 'BUILDING_POLICE_STATION', column: 'Espionage', value: 1 },
  { table: 'Buildings', type: 'BUILDING_GREAT_FIREWALL', column: 'Espionage', value: 1 },
  { table: 'Buildings', type: 'BUILDING_GREAT_FIREWALL', column: 'AffectSpiesNow', value: 1 },
  { table: 'Buildings', type: 'BUILDING_GREAT_FIREWALL', column: 'NullifyInfluenceModifier', value: 1 },
  { table: 'Technologies', type: 'TECH_INTERNET', column: 'InfluenceSpreadModifier', value: 100 },
  { table: 'Buildings', type: 'BUILDING_TERRACOTTA_ARMY', column: 'InstantMilitaryIncrease', value: 1 },
  { table: 'Defines', type: 'OWN_UNITED_NATIONS_VOTE_BONUS', column: 'Value', value: 1 },
];
