/**
 * The Eras table's friendly fields: every column not in `featured`, placed in a group. Four tabs
 * (Basics, While players are in it, Starting a game here, More settings). Era values cited are
 * checked by tests/cited-values.test.ts.
 */

import { RARELY_USED, TAB_NAMES, WORDS } from '../../vocabulary';
import { ERAS as ERA_LIST } from '../civ5data';
import { DB_ERA_ART_PREFIXES } from '../civ5db.generated';
import type { CitedValue, ColumnChoices, TableFields } from './types';
import { n, f, tx, pick } from './build';

const UNTESTED = 'Its effect in Brave New World: not tried in a game yet.';

/** The look of the era's art, by the era whose art it uses (the game's Eras.ArtPrefix values, ANCIENT … FUTURE), named as players know the era ("Atomic", not POSTMODERN). */
const ERA_LOOKS: ColumnChoices = {
  options: DB_ERA_ART_PREFIXES.map((p) => ({
    value: p.type,
    label: `Looks like the ${ERA_LIST.find((e) => e.type === `ERA_${p.type}`)?.label ?? p.label} era`,
  })),
};
const STAGES = (prefix: string, words: [string, string, string]): ColumnChoices => ({
  options: [
    { value: `${prefix}EARLY`, label: words[0] },
    { value: `${prefix}${prefix.startsWith('CITY') ? 'MID' : 'MIDDLE'}`, label: words[1] },
    { value: `${prefix}LATE`, label: words[2] },
  ],
});

/** The editor's tab ids, in order. */
export const ERA_TABS = { basics: 'basics', playing: 'playing', start: 'start', more: 'rare' } as const;

export const ERAS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'ShortDescription', 'ResearchPercent'],
  // The era editor's own box, and a change's.
  words: {
    numbers: [n('ResearchPercent', 'Research cost (%)', 'Only when a game is set to start in this era. 100 is full price. Ancient 100, Medieval 50, Information 5.', 1)],
  },
  hidden: [
    // No screen reads either (CultureOverview.lua 1550 and 1618 read the abbreviation only in lines switched off).
    { column: 'Abbreviation', reason: /* CultureOverview.lua 1550, 1618 */ 'No screen shows it: the Culture Overview reads it only in lines the game switched off, and uses the short name instead. 5CAM writes it from the era’s name.' },
    { column: 'Strategy', reason: 'No screen shows an era’s advice text (no script of the game reads it). 5CAM writes it from the era’s name.' },
  ],
  tabs: [
    { id: ERA_TABS.basics, label: TAB_NAMES.basics },
    { id: ERA_TABS.playing, label: 'While players are in it' },
    { id: ERA_TABS.start, label: 'Starting a game here' },
    { id: ERA_TABS.more, label: TAB_NAMES.more },
  ],
  groups: [
    {
      id: 'current',
      label: 'While a player is in this era',
      tab: ERA_TABS.playing,
      fold: 'open',
      intro: 'The game reads these from the era a player has reached, whatever era the game started in.',
      numbers: [
        n('EmbarkedUnitDefense', 'Defence of units on water', 'For a land unit crossing water. Ancient 3, Information 20.\nIt is the era of the unit’s owner that counts.', 0),
        n('ResearchAgreementCost', 'Research agreement cost (gold)', 'For each side, by the more advanced one’s era. Ancient 100, Information 450. The price is before game speed.', 0),
        n('TradeRouteFoodBonusTimes100', 'Extra food on food trade routes (hundredths)', '100 is 1 food. Ancient 0, Information 350. It rises by 50 an era.'),
        n('LaterEraBuildingConstructMod', 'Cost of this era’s buildings later on (%)', 'Added for buildings of this era or earlier once the player is past it.\nEach era passed adds its own. 0 in every era of the game.'),
        n('FaithCostMultiplier', 'Faith cost of units and buildings (%)', 'What units and buildings bought with faith cost while the player is in this era.\nGreat People follow a price of their own. Ancient 100, Information 500.', 0),
        n('WarmongerPercent', 'Warmonger penalty (%)', /* the installed DLL, 0x10091d10, 0x10095ff0; CvGame.cpp 4143-4167; docs/reference/game-code/installed-dll.md; game test G570 */ 'How much others mind wars and conquests. Ancient 50, Modern and later 100.\nIt is the percentage of the usual warmonger points that counts, and of what is forgotten each turn.\nThe era is the average of everyone still in the game, city-states too.', 0),
        n('TradeRouteProductionBonusTimes100', 'Extra production on production trade routes (hundredths)', '100 is 1 production. Ancient 0, Information 350.'),
      ],
      flags: [
        f('SpiesGrantedForPlayer', 'Gives a spy to the player who enters it', 'Yes from the Industrial era on.'),
        f('SpiesGrantedForEveryone', 'Gives every player a spy when someone enters it', 'Yes only in the Renaissance era.'),
      ],
      flagsHeading: 'Spies',
    },
    {
      id: 'gifts',
      label: 'What each player starts with',
      tab: ERA_TABS.start,
      fold: 'open',
      intro: 'Only when a game is set to start in this era.',
      numbers: [
        n('StartingGold', 'Starting gold', 'Ancient 0, Renaissance 50, Information 400.', 0),
        n('StartingCulture', 'Starting culture', 'Ancient 0, Renaissance 300, Information 600.', 0),
        n('FreePopulation', 'Extra population in new cities', 'Every city founded in the game starts with this many more citizens, city-states’ too. Renaissance 1, Information 4.', 0),
        // CvPlayer.cpp 1327-1350: only the civilization's own list (Civilization_FreeUnits); 1367-1395 add the counts below as they are.
        { ...n('StartingUnitMultiplier', 'Times each civilization’s own starting units', 'Multiplies the units each civilization starts with, not the counts below. Ancient 1, Medieval 2, Industrial 3.\nFor the game’s civilizations these are Settlers. Eras after the Industrial have 3 too.', 1), limitWhy: 'with 0 no player starts with a Settler, so no one can found a city' },
        n('StartingDefenseUnits', 'Starting military units', 'Ancient 1, Industrial 3.', 0),
        n('StartingWorkerUnits', 'Starting Workers', 'Ancient 0, Industrial 2.', 0),
        n('StartingExploreUnits', 'Starting explorers', 'The best unit the civilization can train that may explore: Scouts early, foot soldiers later. Ancient 0, Industrial 2.', 0),
      ],
      flags: [
        f('NoGoodies', 'No ancient ruins on the map', 'Only when the game starts in this era.\nYes from the Medieval era on, so an era based on the Information era starts with it.'),
        { ...f('NoBarbUnits', `No barbarians ${WORDS.noEffectTag}`, 'The game loads it but never uses it: barbarians appear all the same. Yes from the Industrial era on.\nTo play without them, tick No Barbarians when you set up a game.'), noEffect: 'the game loads it but never uses it, so barbarians appear all the same; the game’s own No Barbarians option turns them off' }, // CvInfos.cpp 6476 has no caller; CvBarbarians.cpp 261, 627
        f('NoReligion', 'Religion turned off', 'Only when the game starts in this era. Yes from the Industrial era on.'),
      ],
      flagsHeading: 'The map',
    },
    {
      id: 'costs',
      label: 'Costs in a late-start game',
      tab: ERA_TABS.start,
      intro: '100 is full price, lower is cheaper. Only in a game that starts in this era, so late starts do not crawl.',
      numbers: [
        n('GrowthPercent', 'City growth cost (%)', 'Ancient 100, Information 50.', 0),
        n('TrainPercent', 'Unit cost (%)', 'Ancient 100, Information 18.', 0),
        n('ConstructPercent', 'Building cost (%)', 'Ancient 100, Information 21.', 0),
        n('CreatePercent', 'Project cost (%)', 'Ancient 100, Information 21.', 0),
        n('BuildPercent', 'Tile improvement build time (%)', 'Ancient 100, Information 60.', 0),
        n('ImprovementPercent', 'Improvement upgrade time (%)', 'Ancient 100, Information 60.', 0),
        n('GreatPeoplePercent', 'Great Person cost (%)', 'Ancient 100, Information 60.', 0),
        { ...n('CulturePercent', `Culture cost (%) ${WORDS.noEffectTag}`, 'The game never reads it for an era: a late start makes no policies or borders cheaper. Ancient 100, Information 60.', 0), noEffect: 'the game never reads it for an era; the culture cost comes from the game speed' }, // CvInfos.cpp 6505-6554 never loads it; CvPolicyClasses.cpp 2813, CvCity.cpp 7473
        { ...n('LeaguePercent', `World Congress pacing (%) ${WORDS.noEffectTag}`, 'The game loads it but never uses it: the Congress keeps the pace of the game speed.\nChange “World Congress pacing (%)” on the game speed instead. Ancient 300, Atomic and Information 100.', 0), noEffect: 'the game loads it but never uses it; the Congress keeps the pace of the game speed' }, // CvInfos.cpp 6440 has no caller; CvVotingClasses.cpp 2000
        n('BuildingMaintenancePercent', 'Building upkeep (%)', 'Ancient 100, Information 40.', 0),
      ],
    },
    {
      id: 'ai',
      label: 'How computer players play',
      tab: ERA_TABS.more,
      numbers: [
        n('DiploEmphasisReligion', 'How much computer players care about religion', 'Medieval 5, Modern and later 0.'),
        n('DiploEmphasisLatePolicies', 'How much computer players care about ideology', 'Modern 9, Ancient 0.'),
      ],
    },
    {
      id: 'look',
      label: 'Music and look',
      tab: ERA_TABS.more,
      numbers: [{ ...n('SoundtrackSpace', `Gap between music tracks ${WORDS.noEffectTag}`, 'As far as is known, the game never reads it. Classical 400, Information 40.', 0), noEffect: 'as far as is known, nothing in the game reads it' }], // in none of the game's programs or scripts
      texts: [
        { ...pick('ArtPrefix', 'Look of buildings and units', 'Which era’s art the game draws for things in this era.', ERA_LOOKS), requiredWhy: 'the game draws the cities and units of every era in one of these looks' },
        { ...pick('CityBombardEffectTag', 'City attack effect', 'Early in the Ancient and Classical eras, Late from the Modern era on.', STAGES('CITY_BOMBARD_', ['Early', 'Middle', 'Late'])), requiredWhy: 'the game shows one of these when a city attacks' },
        { ...pick('AudioUnitVictoryScript', `Sound when a unit wins ${WORDS.noEffectTag}`, 'The game loads it but never plays it when a unit wins.\nAncient and Classical use Early, Medieval to Industrial Middle, Modern and later Late.', STAGES('AS2D_VICTORY_', ['Early', 'Middle', 'Late'])), requiredWhy: 'every era of the game names one', noEffect: 'the game loads it but never plays it when a unit wins' }, // CvUnitCombat.cpp 342-1751: every use is commented out
        { ...pick('AudioUnitDefeatScript', `Sound when a unit loses ${WORDS.noEffectTag}`, 'The game loads it but never plays it when a unit loses.\nAncient and Classical use Early, Medieval to Industrial Middle, Modern and later Late.', STAGES('AS2D_LOSS_', ['Early', 'Middle', 'Late'])), requiredWhy: 'every era of the game names one', noEffect: 'the game loads it but never plays it when a unit loses' }, // CvUnitCombat.cpp 342-1751: every use is commented out; CvUnit.cpp 1276-1283 only for a unit led by a general
      ],
      flags: [{ ...f('FirstSoundtrackFirst', `Play the first track first ${WORDS.noEffectTag}`, 'As far as is known, the game never reads it. No era of the game sets this.'), noEffect: 'as far as is known, nothing in the game reads it' }],
    },
    {
      id: 'rare',
      label: RARELY_USED,
      tab: ERA_TABS.more,
      numbers: [
        // CvGame.cpp 284-306: that share of all the turns of the game speed.
        { ...n('StartPercent', 'Turn a game started here begins on (% of the game)', 'How far into the game’s turns such a game starts. Ancient 0, Information 80. It starts in a later year too.', 0), max: 99, limitWhy: 'at 100 the game would begin on its last turn' },
        { ...n('EventChancePerTurn', `Event chance per turn (%) ${WORDS.noEffectTag}`, 'The game loads it but never uses it: it has no random events. Ancient 1, Information 10.', 0), noEffect: 'the game loads it but never uses it' }, // CvInfos.cpp: getEventChancePerTurn has no caller
      ],
      texts: [tx('CityArtType', 'City art type', `No era of the game sets this. ${UNTESTED}`)],
    },
  ],
};

/** Base values the hints above and the era editor cite (checked by tests/cited-values.test.ts). */
const era = (type: string, column: string, value: string | number): CitedValue => ({ table: 'Eras', type, column, value });
export const CITED: CitedValue[] = [
  era('ERA_ANCIENT', 'EmbarkedUnitDefense', 3),
  era('ERA_FUTURE', 'EmbarkedUnitDefense', 20),
  era('ERA_ANCIENT', 'ResearchAgreementCost', 100),
  era('ERA_FUTURE', 'ResearchAgreementCost', 450),
  era('ERA_ANCIENT', 'TradeRouteFoodBonusTimes100', 0),
  era('ERA_CLASSICAL', 'TradeRouteFoodBonusTimes100', 50),
  era('ERA_FUTURE', 'TradeRouteFoodBonusTimes100', 350),
  era('ERA_FUTURE', 'TradeRouteProductionBonusTimes100', 350),
  era('ERA_INDUSTRIAL', 'SpiesGrantedForPlayer', 1),
  era('ERA_RENAISSANCE', 'SpiesGrantedForPlayer', 0),
  era('ERA_RENAISSANCE', 'SpiesGrantedForEveryone', 1),
  era('ERA_ANCIENT', 'StartingGold', 0),
  era('ERA_RENAISSANCE', 'StartingGold', 50),
  era('ERA_FUTURE', 'StartingGold', 400),
  era('ERA_ANCIENT', 'StartingCulture', 0),
  era('ERA_RENAISSANCE', 'StartingCulture', 300),
  era('ERA_FUTURE', 'StartingCulture', 600),
  era('ERA_RENAISSANCE', 'FreePopulation', 1),
  era('ERA_FUTURE', 'FreePopulation', 4),
  era('ERA_ANCIENT', 'StartingUnitMultiplier', 1),
  era('ERA_MEDIEVAL', 'StartingUnitMultiplier', 2),
  era('ERA_INDUSTRIAL', 'StartingUnitMultiplier', 3),
  era('ERA_FUTURE', 'StartingUnitMultiplier', 3),
  era('ERA_ANCIENT', 'StartingDefenseUnits', 1),
  era('ERA_INDUSTRIAL', 'StartingDefenseUnits', 3),
  era('ERA_ANCIENT', 'StartingWorkerUnits', 0),
  era('ERA_INDUSTRIAL', 'StartingWorkerUnits', 2),
  era('ERA_ANCIENT', 'StartingExploreUnits', 0),
  era('ERA_INDUSTRIAL', 'StartingExploreUnits', 2),
  era('ERA_CLASSICAL', 'NoGoodies', 0),
  era('ERA_MEDIEVAL', 'NoGoodies', 1),
  era('ERA_FUTURE', 'NoGoodies', 1),
  era('ERA_RENAISSANCE', 'NoBarbUnits', 0),
  era('ERA_INDUSTRIAL', 'NoBarbUnits', 1),
  era('ERA_INDUSTRIAL', 'NoReligion', 1),
  era('ERA_ANCIENT', 'GrowthPercent', 100),
  era('ERA_FUTURE', 'GrowthPercent', 50),
  era('ERA_ANCIENT', 'TrainPercent', 100),
  era('ERA_FUTURE', 'TrainPercent', 18),
  era('ERA_FUTURE', 'ConstructPercent', 21),
  era('ERA_FUTURE', 'CreatePercent', 21),
  era('ERA_FUTURE', 'BuildPercent', 60),
  era('ERA_FUTURE', 'ImprovementPercent', 60),
  era('ERA_FUTURE', 'GreatPeoplePercent', 60),
  era('ERA_FUTURE', 'CulturePercent', 60),
  era('ERA_ANCIENT', 'BuildingMaintenancePercent', 100),
  era('ERA_FUTURE', 'BuildingMaintenancePercent', 40),
  era('ERA_ANCIENT', 'FaithCostMultiplier', 100),
  era('ERA_FUTURE', 'FaithCostMultiplier', 500),
  era('ERA_ANCIENT', 'WarmongerPercent', 50),
  era('ERA_MODERN', 'WarmongerPercent', 100),
  era('ERA_FUTURE', 'WarmongerPercent', 100),
  era('ERA_ANCIENT', 'LeaguePercent', 300),
  era('ERA_POSTMODERN', 'LeaguePercent', 100),
  era('ERA_FUTURE', 'LeaguePercent', 100),
  era('ERA_MEDIEVAL', 'DiploEmphasisReligion', 5),
  era('ERA_MODERN', 'DiploEmphasisReligion', 0),
  era('ERA_FUTURE', 'DiploEmphasisReligion', 0),
  era('ERA_MODERN', 'DiploEmphasisLatePolicies', 9),
  era('ERA_ANCIENT', 'DiploEmphasisLatePolicies', 0),
  era('ERA_CLASSICAL', 'SoundtrackSpace', 400),
  era('ERA_FUTURE', 'SoundtrackSpace', 40),
  era('ERA_ANCIENT', 'CityBombardEffectTag', 'CITY_BOMBARD_EARLY'),
  era('ERA_CLASSICAL', 'CityBombardEffectTag', 'CITY_BOMBARD_EARLY'),
  era('ERA_MODERN', 'CityBombardEffectTag', 'CITY_BOMBARD_LATE'),
  era('ERA_ANCIENT', 'StartPercent', 0),
  era('ERA_FUTURE', 'StartPercent', 80),
  era('ERA_ANCIENT', 'EventChancePerTurn', 1),
  era('ERA_FUTURE', 'EventChancePerTurn', 10),
  // The research cost box on the editor's "Starting a game here" tab.
  era('ERA_ANCIENT', 'ResearchPercent', 100),
  era('ERA_MEDIEVAL', 'ResearchPercent', 50),
  era('ERA_FUTURE', 'ResearchPercent', 5),
  { table: 'Eras', type: 'ERA_ANCIENT', column: 'AudioUnitVictoryScript', value: 'AS2D_VICTORY_EARLY' },
  { table: 'Eras', type: 'ERA_CLASSICAL', column: 'AudioUnitVictoryScript', value: 'AS2D_VICTORY_EARLY' },
  { table: 'Eras', type: 'ERA_MEDIEVAL', column: 'AudioUnitVictoryScript', value: 'AS2D_VICTORY_MIDDLE' },
  { table: 'Eras', type: 'ERA_INDUSTRIAL', column: 'AudioUnitVictoryScript', value: 'AS2D_VICTORY_MIDDLE' },
  { table: 'Eras', type: 'ERA_MODERN', column: 'AudioUnitVictoryScript', value: 'AS2D_VICTORY_LATE' },
  { table: 'Eras', type: 'ERA_FUTURE', column: 'AudioUnitVictoryScript', value: 'AS2D_VICTORY_LATE' },
  { table: 'Eras', type: 'ERA_ANCIENT', column: 'AudioUnitDefeatScript', value: 'AS2D_LOSS_EARLY' },
  { table: 'Eras', type: 'ERA_CLASSICAL', column: 'AudioUnitDefeatScript', value: 'AS2D_LOSS_EARLY' },
  { table: 'Eras', type: 'ERA_MEDIEVAL', column: 'AudioUnitDefeatScript', value: 'AS2D_LOSS_MIDDLE' },
  { table: 'Eras', type: 'ERA_INDUSTRIAL', column: 'AudioUnitDefeatScript', value: 'AS2D_LOSS_MIDDLE' },
  { table: 'Eras', type: 'ERA_MODERN', column: 'AudioUnitDefeatScript', value: 'AS2D_LOSS_LATE' },
  { table: 'Eras', type: 'ERA_FUTURE', column: 'AudioUnitDefeatScript', value: 'AS2D_LOSS_LATE' },
];
