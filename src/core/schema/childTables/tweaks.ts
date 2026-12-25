/**
 * The child tables a change to the game (a tweak) may edit, by area, and the
 * specs of the tables no other area words.
 *
 * A tweak edits the rows of the game row it changes (its `row.existing` is the
 * parent): "Swordsmen no longer need Iron" removes a
 * Unit_ResourceQuantityRequirements row, "Farms give +1 Gold" adds an
 * Improvement_Yields row. Which tables each area edits is TWEAK_CHILD_TABLES in
 * ../tweaks.ts; index.ts gives every one of them the kind 'tweak', and uses a
 * spec below only for a table no other area file words (so the owner's words
 * win when it adds one).
 *
 * This file also holds {@link CITED}: every game value the tweak editor's own
 * hints state (its stat boxes and common rules too), checked by
 * tests/cited-values.test.ts.
 */

import { baseLeaderRange, baseLeaderSpan, MAJOR_CIV_APPROACHES, MINOR_CIV_APPROACHES, type LeaderRangeTable } from '../civ5data';
import { DB_CIVILIZATIONS, DB_FLAVORS, DB_TRAITS } from '../civ5db.generated';
import { humanizeType, signedNumber } from '../../format';
import { gameTypeLabel, hasTypeLabel, regionOptionGroups, RELIGION_OPTIONS } from '../catalog';
import { BUILDING_CLASSES, BUILDINGS, FEATURES, FLAVORS, IMPROVEMENTS, SPECIALISTS, TECHS, TERRAINS, UNIT_CLASSES, UNITS, YIELDS } from '../tableFields/choices';
import type { CitedValue } from '../tableFields/types';
import type { ChildColumnSpec, ChildTableSpecPatch, ChildValueLabel, NeededContext } from './types';
import { CITY_RATE_YIELDS, cityRateWhy, someYields } from './someYields';
import { readsOnly } from './technologies';
import type { ColumnChoices } from '../tableFields/types';

/** A game value by the words its picker shows; this mod's own stays its game name, which the check's words turn into its name. */
const pickedLabel = (choices: ColumnChoices, value: string) =>
  hasTypeLabel(value) ? gameTypeLabel(value) : [...(choices.options ?? []), ...(choices.groups ?? []).flatMap((g) => g.options)].find((o) => o.value === value)?.label ?? value;
import { isNew, type ChildRow, type ModComponent } from '../../types';
import { describeLine, gameLinesOf, gameRowWords, gapProblem, isGameResponse, looksLikeKey, NEVER_SAID, SILENT_WHEN_EMPTY, situation, situationGroups, situationNote, SITUATIONS } from '../diplomacy';

export { TWEAK_TABLE_NAMES } from '../tweaks';

const yieldType: ChildColumnSpec = { column: 'YieldType', label: 'Yield', kind: 'ref', ref: YIELDS };

/**
 * A name the game keeps as a text key, in words as far as the key says it: the export has no English text, but the
 * game names a city's or a person's key after the name ("TXT_KEY_CITY_NAME_NEW_YORK" is "New York"). Words a mod
 * wrote are shown as they are.
 */
export function gameNameWords(value: unknown): string {
  const text = String(value ?? '');
  const key = /^TXT_KEY_(?:[A-Z]+_)?(?:CITY_NAME|CITYSTATE|GREAT_PERSON)_(.+)$/.exec(text);
  if (key) return humanizeType(key[1]!, '').replace(/\b\w/g, (c) => c.toUpperCase());
  // A spy's key is numbered, not named (TXT_KEY_SPY_NAME_AMERICA_0).
  const spy = /^TXT_KEY_SPY_NAME_.+_(\d+)$/.exec(text);
  if (spy) return `The game’s spy name ${Number(spy[1]) + 1}`;
  return text;
}

/**
 * A unique unit or building must be of the kind it replaces: the game lets a civilization make, of each kind, only the
 * one its list names (CvPlayer.cpp canTrain and canConstruct 6982-6986), so one of another kind leaves its place empty.
 */
const ofTheKindItReplaces =
  (table: 'Units' | 'Buildings', type: string, classType: string, classColumn: string, items: ColumnChoices, kinds: ColumnChoices) =>
  (row: ChildRow, item: NeededContext): string | undefined => {
    const own = row[type];
    const kind = row[classType];
    if (typeof own !== 'string' || typeof kind !== 'string' || !own || !kind) return undefined;
    const has = item.viewOf(table, own)?.get(classColumn);
    const what = table === 'Units' ? 'unit' : 'building';
    return typeof has === 'string' && has && has !== kind
      ? `${pickedLabel(items, own)} is not of the kind it replaces (${pickedLabel(kinds, kind)}): this civilization would then have nothing in its place, not the game’s usual ${what} of that kind nor this one. Pick a ${what} of that kind.`
      : undefined;
  };

/** One of the game's regions a start may prefer or avoid. */
const regionColumn: ChildColumnSpec = { column: 'RegionType', label: 'Region', kind: 'ref', ref: { groups: regionOptionGroups() }, refTable: 'Regions' };
const amount = (label = 'Amount'): ChildColumnSpec => ({ column: 'Yield', label, kind: 'number' });

/**
 * A new civilization's leader starts with every goal and attitude at 5 (the format-7 generator wrote
 * the full set, a goal or attitude left unset as 5, for a missing goal is 0 to the AI); a set one replaces its row.
 */
const startsAtFive = (column: string, valueColumn: string, types: () => string[]) => (item: { component: ModComponent }) =>
  isNew(item.component, 'civilization') ? types().map((t) => ({ [column]: t, [valueColumn]: 5 })) : [];

/** An attitude outside 0 to 20, which the editor never takes (base leaders use 2 to 8). */
const biasOutOfRange = (row: Record<string, string | number>) => {
  const n = Number(row.Bias);
  return row.Bias !== undefined && row.Bias !== '' && Number.isFinite(n) && (n < 0 || n > 20) ? `an attitude is a whole number from 0 to 20 (the game’s leaders use ${span('Leader_MajorCivApproachBiases')}; 5 is typical).` : undefined;
};
/**
 * A goal or attitude the editor takes (a whole number from 0 to 20) but outside what every one of the game's own leaders
 * uses for it (DB_LEADER_RANGES): a warning, since a modder may mean it.
 */
const outsideBaseLeaders = (table: LeaderRangeTable, key: string, value: string) => (row: Record<string, string | number>) => {
  const k = row[key];
  const n = Number(row[value]);
  if (typeof k !== 'string' || row[value] === undefined || row[value] === '' || !Number.isInteger(n) || n < 0 || n > 20) return undefined;
  const r = baseLeaderRange(table, k);
  if (!r || (n >= r.min && n <= r.max)) return undefined;
  const used = r.min === r.max ? `every one has ${r.min}` : `they use ${r.min} to ${r.max}`;
  return `${n} is ${n < r.min ? 'lower' : 'higher'} than any of the game’s own leaders has it (${used}). The game takes it; keep it if you mean this leader to stand out.`;
};
/** The span of each list among the game's own leaders, for its hint. */
const span = (table: LeaderRangeTable) => `${baseLeaderSpan(table).min} to ${baseLeaderSpan(table).max}`;
/** "+1 Food", "-1 Production". */
const signed = (row: Record<string, string | number>, value: ChildValueLabel, column = 'Yield') => `${signedNumber(row[column])} ${value('YieldType')}`;

/**
 * Specs for the tables a tweak edits that no clone copies and no other area
 * file words. Used only while no other spec exists for the table.
 */
export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Improvement_Yields',
    add: 'Add a yield',
    parent: 'ImprovementType',
    // A new improvement's too, as a yield grid.
    kinds: ['improvement', 'tweak'],
    present: 'yieldGrid',
    key: ['YieldType'],
    columns: [yieldType, amount()],
    label: 'Tile yields',
    hint: 'Added to the tile when the improvement is built. The Farm gives +1 Food and the Mine +1 Production.',
    role: 'effect',
    describe: (row, value) => signed(row, value),
  },
  {
    table: 'Improvement_TechYieldChanges',
    add: 'Add a yield',
    parent: 'ImprovementType',
    kinds: ['improvement', 'tweak'],
    key: ['TechType', 'YieldType'],
    columns: [{ column: 'TechType', label: 'After', kind: 'ref', ref: TECHS, refTable: 'Technologies' }, yieldType, amount()],
    label: 'Extra yields after a technology',
    hint: 'More yield once a technology is researched. The Mine gives +1 Production more after Chemistry.',
    role: 'effect',
    describe: (row, value) => `${signed(row, value)} after ${value('TechType')}`,
  },
  {
    table: 'Technology_PrereqTechs',
    add: 'Add a technology',
    parent: 'TechType',
    // A new technology's too, drawn as ticks.
    kinds: ['technology', 'tweak'],
    present: 'checklist',
    key: ['PrereqTech'],
    columns: [{ column: 'PrereqTech', label: 'Technology', kind: 'ref', ref: TECHS, refTable: 'Technologies' }],
    label: 'Requires',
    hint: 'Every one of these must be researched before it. Only six are read.\nFor example, Bronze Working needs Mining. Change these to move it in the tree.',
    rowsWarning: readsOnly('NUM_AND_TECH_PREREQS'), // CvTechClasses.cpp 1150
    role: 'effect',
    describe: (_row, value) => `Needs ${value('PrereqTech')}`,
  },
  {
    table: 'SpecialistYields',
    add: 'Add a yield',
    parent: 'SpecialistType',
    kinds: ['tweak'],
    key: ['YieldType'],
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy('Culture per turn')), amount()],
    label: 'What each one makes',
    hint: 'Yield every specialist of this kind makes each turn. Only food, production, gold and science work here.\nFor example, the Merchant makes +2 Gold and the Scientist +3 Science. For culture, use “Culture per turn”.',
    role: 'effect',
    describe: (row, value) => signed(row, value),
  },
  {
    table: 'Terrain_Yields',
    add: 'Add a yield',
    parent: 'TerrainType',
    kinds: ['tweak'],
    key: ['YieldType'],
    columns: [yieldType, amount()],
    label: 'Tile yields',
    hint: 'What a tile of this terrain gives before anything is built on it. For example, Grassland gives 2 Food.',
    role: 'effect',
    describe: (row, value) => `${Number(row.Yield ?? 0)} ${value('YieldType')}`,
  },
  {
    table: 'Feature_YieldChanges',
    add: 'Add a yield',
    parent: 'FeatureType',
    kinds: ['tweak'],
    key: ['YieldType'],
    columns: [yieldType, amount()],
    label: 'Yield changes on the tile',
    hint: 'What the feature changes on its tile.\nFor example, the game’s list for the Forest is +1 Food and +1 Production, and for the Oasis +3 Food and +1 Gold.',
    role: 'effect',
    describe: (row, value) => signed(row, value),
  },
  {
    table: 'Leader_Flavors',
    add: 'Add a goal',
    parent: 'LeaderType',
    // A new civilization's leader's too, every goal at 5 first.
    kinds: ['civilization', 'tweak'],
    // (No presentation: a new civilization's goals are boxes of the AI behaviour tab's own, a change's the rows editor.)
    startsWith: startsAtFive('FlavorType', 'Flavor', () => DB_FLAVORS.map((f) => f.type)),
    rowWarning: outsideBaseLeaders('Leader_Flavors', 'FlavorType', 'Flavor'),
    key: ['FlavorType'],
    columns: [
      { column: 'FlavorType', label: 'Goal', kind: 'ref', ref: FLAVORS, refTable: 'Flavors' },
      { column: 'Flavor', label: 'How much', kind: 'number' },
    ],
    label: 'Goals',
    hint: `0 ignores the goal, 10 is an obsession. The game’s leaders use ${span('Leader_Flavors')}; Montezuma has Offence 9.`,
    role: 'effect',
    describe: (row, value) => `${value('FlavorType')} ${row.Flavor ?? 0}`,
  },
  {
    table: 'Leader_MajorCivApproachBiases',
    add: 'Add a stance',
    parent: 'LeaderType',
    kinds: ['civilization', 'tweak'],
    startsWith: startsAtFive('MajorCivApproachType', 'Bias', () => MAJOR_CIV_APPROACHES.map((a) => a.type)),
    rowError: (row) => biasOutOfRange(row),
    rowWarning: outsideBaseLeaders('Leader_MajorCivApproachBiases', 'MajorCivApproachType', 'Bias'),
    key: ['MajorCivApproachType'],
    columns: [
      { column: 'MajorCivApproachType', label: 'Stance', kind: 'ref', ref: { options: MAJOR_CIV_APPROACHES.map((a) => ({ value: a.type, label: a.label })) } },
      { column: 'Bias', label: 'How much', kind: 'number' },
    ],
    label: 'Attitude towards other civilizations',
    hint: `How strongly it leans to each stance towards you and others. The game’s leaders use ${span('Leader_MajorCivApproachBiases')}; Montezuma has War 8.`,
    role: 'effect',
    describe: (row, value) => `${value('MajorCivApproachType')} ${row.Bias ?? 0}`,
  },
  {
    table: 'Leader_MinorCivApproachBiases',
    add: 'Add a stance',
    parent: 'LeaderType',
    kinds: ['civilization', 'tweak'],
    startsWith: startsAtFive('MinorCivApproachType', 'Bias', () => MINOR_CIV_APPROACHES.map((a) => a.type)),
    rowError: (row) => biasOutOfRange(row),
    rowWarning: outsideBaseLeaders('Leader_MinorCivApproachBiases', 'MinorCivApproachType', 'Bias'),
    key: ['MinorCivApproachType'],
    columns: [
      { column: 'MinorCivApproachType', label: 'Stance', kind: 'ref', ref: { options: MINOR_CIV_APPROACHES.map((a) => ({ value: a.type, label: a.label })) } },
      { column: 'Bias', label: 'How much', kind: 'number' },
    ],
    label: 'Attitude towards city-states',
    hint: `How strongly the leader leans to each stance towards city-states. The game’s leaders use ${span('Leader_MinorCivApproachBiases')}.`,
    role: 'effect',
    describe: (row, value) => `${value('MinorCivApproachType')} ${row.Bias ?? 0}`,
  },
  // A game civilization's own lists, as a new civilization's editor has them
  // (a new civilization's editor; the game's code for the city names: docs/reference/game-code/city-states.md, Part 2,
  // CvPlayer::getCivilizationCityName, which every player but the barbarians walks from the first name).
  {
    table: 'Civilization_CityNames',
    add: 'Add a name',
    parent: 'CivilizationType',
    // A new civilization's too, as lines of names.
    kinds: ['civilization', 'tweak'],
    present: 'names',
    presentNewOnly: true,
    key: ['CityName'],
    columns: [{ column: 'CityName', label: 'Name', kind: 'words' }],
    label: 'City names',
    hint: 'Taken in this order; the first is the capital’s. Names other cities have are skipped.\nA destroyed city’s name counts as used too. When none is left, it takes names from other civilizations’ lists. Use “Make it first” to name the capital otherwise: it writes the whole list again, so names another mod loaded before this one added are lost. Names with letters such as é or ö are written as the game writes its own English text (its Swedish cities Linköping and Malmö), so they show as typed. America’s first is Washington.',
    role: 'effect',
    describe: (row) => gameNameWords(row.CityName),
    ordered: { why: 'the first is the capital’s name' },
  },
  {
    table: 'Civilization_SpyNames',
    add: 'Add a name',
    parent: 'CivilizationType',
    kinds: ['civilization', 'tweak'],
    present: 'names',
    presentNewOnly: true,
    key: ['SpyName'],
    columns: [{ column: 'SpyName', label: 'Name', kind: 'words' }],
    label: 'Spy names',
    hint: 'The names its spies take.\nEach game civilization has 10, in the game’s own words, which 5CAM shows by number.',
    role: 'effect',
    describe: (row) => gameNameWords(row.SpyName),
  },
  {
    table: 'Civilization_UnitClassOverrides',
    add: 'Add a unique unit',
    parent: 'CivilizationType',
    kinds: ['tweak'],
    key: ['UnitClassType'],
    columns: [
      { column: 'UnitClassType', label: 'Instead of', kind: 'ref', ref: UNIT_CLASSES, refTable: 'UnitClasses' },
      { column: 'UnitType', label: 'Its unit', kind: 'ref', ref: UNITS, refTable: 'Units', required: true },
    ],
    rowWarning: ofTheKindItReplaces('Units', 'UnitType', 'UnitClassType', 'Class', UNITS, UNIT_CLASSES),
    label: 'Unique units',
    hint: 'Each replaces the usual unit of its kind, for this civilization only.\nIt trains its own instead, and starts with it where it starts with that kind. America has the Minuteman instead of the Musketman.',
    role: 'effect',
    describe: (_row, value) => `${value('UnitType')} instead of ${value('UnitClassType')}`,
  },
  {
    table: 'Civilization_BuildingClassOverrides',
    add: 'Add a unique building',
    parent: 'CivilizationType',
    kinds: ['tweak'],
    key: ['BuildingClassType'],
    columns: [
      { column: 'BuildingClassType', label: 'Instead of', kind: 'ref', ref: BUILDING_CLASSES, refTable: 'BuildingClasses' },
      // This mod's buildings that are unique to a civilization: another of this mod's has a kind of its own, which
      // replaces none of the game's.
      { column: 'BuildingType', label: 'Its building', kind: 'ref', ref: { ...BUILDINGS, own: ['uniqueBuilding'] }, refTable: 'Buildings', required: true },
    ],
    rowWarning: ofTheKindItReplaces('Buildings', 'BuildingType', 'BuildingClassType', 'BuildingClass', BUILDINGS, BUILDING_CLASSES),
    label: 'Unique buildings',
    hint: 'Each replaces the usual building of its kind, for this civilization only.\nIt builds its own instead, and gets it where it would get that kind free. Arabia has the Bazaar instead of the Market.',
    role: 'effect',
    describe: (_row, value) => `${value('BuildingType')} instead of ${value('BuildingClassType')}`,
  },
  {
    table: 'Civilization_Start_Along_Ocean',
    // A new civilization's too since format 8, written by its Start bias choice.
    add: 'Add a coastal start',
    parent: 'CivilizationType',
    kinds: ['civilization', 'tweak'],
    // A new civilization's is one choice of its Start bias pick (the starting spot tab).
    editField: 'startBias',
    key: ['StartAlongOcean'],
    columns: [{ column: 'StartAlongOcean', label: 'On the coast', kind: 'flag' }],
    label: 'Starts on the coast',
    hint: 'The map tries to place it by the sea. The game honours only one start bias. England has it.',
    role: 'effect',
    describe: (row) => (Number(row.StartAlongOcean) ? 'Starts on the coast' : 'No coastal start'),
  },
  {
    table: 'Civilization_Start_Along_River',
    // A new civilization's too since format 8, written by its Start bias choice.
    add: 'Add a river start',
    parent: 'CivilizationType',
    kinds: ['civilization', 'tweak'],
    // A new civilization's is one choice of its Start bias pick (the starting spot tab).
    editField: 'startBias',
    key: ['StartAlongRiver'],
    columns: [{ column: 'StartAlongRiver', label: 'By a river', kind: 'flag' }],
    label: 'Starts by a river',
    hint: 'The map tries to place it by a river. The game honours only one start bias. No game civilization has it.',
    role: 'effect',
    describe: (row) => (Number(row.StartAlongRiver) ? 'Starts by a river' : 'No river start'),
  },
  {
    table: 'Civilization_Start_Region_Priority',
    add: 'Add a region',
    parent: 'CivilizationType',
    kinds: ['civilization', 'tweak'],
    key: ['RegionType'],
    columns: [regionColumn],
    label: 'Prefers to start in',
    hint: 'Regions are the broad zones the map is split into before civilizations are placed. Arabia prefers desert.',
    role: 'effect',
    describe: (_row, value) => value('RegionType'),
  },
  {
    table: 'Civilization_Start_Region_Avoid',
    add: 'Add a region',
    parent: 'CivilizationType',
    kinds: ['civilization', 'tweak'],
    key: ['RegionType'],
    columns: [regionColumn],
    label: 'Avoids starting in',
    hint: 'Regions are the broad zones the map is split into before civilizations are placed. Egypt avoids jungle and forest.',
    role: 'effect',
    describe: (_row, value) => value('RegionType'),
  },
  {
    table: 'Civilization_Religions',
    add: 'Add a religion',
    parent: 'CivilizationType',
    kinds: ['civilization', 'tweak'],
    // One choice for a new civilization and a change alike: the game reads one row (CvInfos.cpp 2148-2160), so a pick
    // replaces the game's row rather than adding beside it.
    present: 'oneChoice',
    key: ['ReligionType'],
    columns: [{ column: 'ReligionType', label: 'Religion', kind: 'ref', ref: { options: RELIGION_OPTIONS, own: ['religion'] }, refTable: 'Religions' }],
    label: 'Preferred religion',
    hint: 'The religion a computer player founds if it can.\nPlayers choose their own. America prefers Protestantism. This mod’s own religions are offered too.',
    role: 'effect',
    describe: (_row, value) => value('ReligionType'),
  },
  // A game leader's unique abilities: the game adds up every ability a leader has
  // (CvPlayerTraits::InitPlayerTraits, docs/reference/game-code/ability-and-improvement-lists.md, the shared trait note).
  {
    table: 'Leader_Traits',
    add: 'Add a unique ability',
    parent: 'LeaderType',
    kinds: ['tweak'],
    key: ['TraitType'],
    columns: [
      {
        column: 'TraitType',
        label: 'Ability',
        kind: 'ref',
        ref: { options: DB_TRAITS.map((t) => ({ value: t.type, label: `${t.label} (${DB_CIVILIZATIONS.find((c) => c.type === t.civ)?.label ?? 'no civilization'})` })) },
        refTable: 'Traits',
      },
    ],
    label: 'Its unique abilities',
    // CvTraitClasses.cpp 1312-1554, InitPlayerTraits: the last is what is assigned (=) there, not added; 1904-1945: the first.
    hint: 'Most of their bonuses add up. For some, only one ability’s counts: the first or the last in the game’s own order.\nOnly the ability the game lists first counts for a free building in every city (or captured city), even if it gives none, so Carthage’s free Harbor added to Washington gives nothing. Only the one listed last counts, even if it gives none, for these: yields in every city, percent yields, yields for trade partners, incoming trade routes, natural wonders and strategic resources, more of a resource, strategic resources by terrain, the improvement that gives a combat bonus, and units it cannot train. Of two that give the same resource in the first cities, only the last counts. An ability of another civilization stays that one’s too, so both have it. Which one the game’s setup screen names: not tried in a game yet. Washington has River Expansion.',
    role: 'effect',
    describe: (_row, value) => value('TraitType'),
    neededWhen: {
      when: () => true,
      why: 'it has no unique ability left, so its civilization plays with none. Keep one, or add one.',
    },
  },
  // A leader's own diplomacy lines (docs/reference/game-code/diplomacy-lines.md): what it says, by situation. One row per
  // line, its words written as game text under a key of its own (the row's Response), Bias its "How often" (1 when blank).
  {
    table: 'Diplomacy_Responses',
    add: 'Add a situation',
    parent: 'LeaderType',
    kinds: ['civilization', 'tweak'],
    present: 'lines',
    key: ['ResponseType', 'Response'],
    columns: [
      {
        column: 'ResponseType',
        label: 'Situation',
        kind: 'ref',
        ref: { groups: situationGroups() },
        limit: {
          of: { groups: situationGroups([...SITUATIONS, ...NEVER_SAID]) },
          why: 'nothing known in the game ever asks for this situation, so the leader probably never says these words. Remove the line, or move its words to a situation the game uses.',
        },
      },
      { column: 'Response', label: 'Words', kind: 'words', gameValue: isGameResponse, like: true },
      // CvGame.cpp 5331-5362 GetDiploResponse: each matching line goes into the pool Bias times.
      {
        column: 'Bias',
        label: 'How often',
        hint: '2 makes the line twice as likely to be picked as a line with 1.\nEvery line of the game has 1. With a large number, such as 500, the leader’s own lines nearly always win over the game’s shared lines.',
        kind: 'number',
        min: 1,
        gameDefault: 1,
      },
    ],
    label: 'What the leader says',
    hint: `The words the leader says in each situation, a line at a time.\nWith several lines, the game picks one at random each time, and mixes in its own shared lines for the situation, which every leader says; each line goes into the pick as many times as its “How often” says. The game’s lines go in once, but in many situations it holds its shared lines twice, so each of those goes in twice (the note under each situation says so). A situation you give no line keeps what the game does there: a game leader’s own lines, else the shared ones, or for ${SILENT_WHEN_EMPTY.map((t) => `“${situation(t)!.label.toLowerCase()}”`).join(' and ')}, which have none, nothing at all (an empty speech box). The voice is the leader scene’s own and does not change.`,
    role: 'effect',
    describe: (row, value) => describeLine(value('ResponseType'), String(row.Response ?? '')),
    // A text key or pattern typed as words would be written as the row's pattern and pull in other lines (TXT_KEY_L%
    // matches thousands): refused, but for a Response the leader's own game rows hold (the row as the game has it).
    rowError: (row, item) => {
      const words = typeof row.Response === 'string' ? row.Response : '';
      if (!looksLikeKey(words) || item.sourceRows('Diplomacy_Responses').some((r) => r.Response === words)) return undefined;
      return 'its words look like the name of a game text, which the game would read as a pattern and fill with other lines. Type the words the leader says.';
    },
    rowWarning: (row) => (typeof row.ResponseType === 'string' && typeof row.Response === 'string' ? gapProblem(row.ResponseType, row.Response) : undefined),
    choiceNote: situationNote,
    keptWords: (row, gameWords) => gameRowWords(String(row.Response ?? ''), gameWords),
    ownRow: (row, words) => ({ ResponseType: row.ResponseType!, Response: words }),
    keptQuiet: (row) => isGameResponse(String(row.Response ?? '')) && gameLinesOf(String(row.Response ?? '')) === 0,
  },
  // A unique ability's lists a new civilization has as boxes of its own (its Unique ability tab, src/renderer/src/editors/civilization/Ability.tsx).
  // Not Trait_FreePromotions: the game never reads it
  // (tableCautions.ts), and a project's rows of it become "Units of a type start with a promotion" on load
  // (migrateFormat13.ts, step 5).
  {
    table: 'Trait_Terrains',
    add: 'Add a terrain',
    parent: 'TraitType',
    kinds: ['civilization', 'tweak'],
    key: ['TerrainType'],
    columns: [
      { column: 'TerrainType', label: 'Terrain', kind: 'ref', ref: TERRAINS, refTable: 'Terrains' },
      { column: 'StrategicResourceQuantityModifier', label: 'More', kind: 'percent', required: true },
    ],
    label: 'Strategic resources by terrain',
    hint: 'Percent more strategic resources on that terrain: 100 doubles, below 50 can be rounded down to nothing.\nA tile usually holds 2 to 8: 50 adds at least 1 to each, below 13 adds nothing.\nNo game civilization uses it; Russia doubles by resource instead.',
    role: 'effect',
    describe: (row, value) => `${Number(row.StrategicResourceQuantityModifier ?? 0) >= 0 ? '+' : ''}${Number(row.StrategicResourceQuantityModifier ?? 0)}% strategic resources on ${value('TerrainType')}`,
  },
  // Where a game improvement may be built, as a new improvement's editor offers it.
  {
    table: 'Improvement_ValidTerrains',
    add: 'Add a terrain',
    parent: 'ImprovementType',
    kinds: ['improvement', 'tweak'],
    present: 'pickList',
    key: ['TerrainType'],
    columns: [{ column: 'TerrainType', label: 'Terrain', kind: 'ref', ref: TERRAINS, refTable: 'Terrains' }],
    label: 'Can be built on',
    hint: 'At least one. Do not mix land and sea: Coast or Ocean makes it a sea improvement.\nA sea improvement is built from a boat. One of the game’s own land improvements cannot be moved to sea, nor a sea one to land: a terrain of the other kind does nothing. The Farm is built on grassland, plains and desert.',
    role: 'effect',
    describe: (_row, value) => value('TerrainType'),
  },
  {
    table: 'Improvement_ValidFeatures',
    add: 'Add a feature',
    parent: 'ImprovementType',
    kinds: ['improvement', 'tweak'],
    present: 'pickList',
    key: ['FeatureType'],
    // Map features only: an improvement is never built on a natural wonder (the editor offered none; any feature is still accepted).
    columns: [{ column: 'FeatureType', label: 'Feature', kind: 'ref', ref: { groups: (FEATURES.groups ?? []).filter((g) => g.label !== 'Natural wonders') }, refTable: 'Features' }],
    label: 'Built on these features without removing them',
    hint: 'It is built on these features and they stay, the way a Lumber Mill sits in a forest.\nAnother feature is cleared first where the work clears it. On one of the game’s own improvements, its worker action still clears what it cleared before.',
    role: 'effect',
    describe: (_row, value) => value('FeatureType'),
  },
  {
    table: 'Trait_ImprovementYieldChanges',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization', 'tweak'],
    key: ['ImprovementType', 'YieldType'],
    columns: [{ column: 'ImprovementType', label: 'Improvement', kind: 'ref', ref: IMPROVEMENTS, refTable: 'Improvements' }, yieldType, amount()],
    label: 'Worked improvements give extra yield',
    hint: 'Extra yield from each worked tile with this improvement. Only an amount above 0 counts.\nFor example, the Huns’ unique ability gives +1 Production on Pastures.',
    bulk: { kind: 'amounts', target: 'ImprovementType', amount: 'Yield', summary: 'Set a yield for several improvements' },
    role: 'effect',
    describe: (row, value) => `${signed(row, value)} on ${value('ImprovementType')}`,
  },
  {
    table: 'Trait_SpecialistYieldChanges',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization', 'tweak'],
    key: ['SpecialistType', 'YieldType'],
    columns: [{ column: 'SpecialistType', label: 'Specialist', kind: 'ref', ref: SPECIALISTS, refTable: 'Specialists' }, someYields(CITY_RATE_YIELDS, cityRateWhy()), amount()],
    label: 'Specialists give extra yield',
    hint: 'For each such specialist, in every city. Only food, production, gold and science work.\nFor example, Korea’s unique ability gives +2 Science per Scientist.',
    role: 'effect',
    describe: (row, value) => `${signed(row, value)} per ${value('SpecialistType')}`,
  },
  {
    table: 'Trait_UnimprovedFeatureYieldChanges',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization', 'tweak'],
    key: ['FeatureType', 'YieldType'],
    columns: [{ column: 'FeatureType', label: 'Feature', kind: 'ref', ref: FEATURES }, yieldType, amount()],
    label: 'Features with nothing built give extra yield',
    hint: 'Extra yield from each worked tile of a feature with no improvement on it.\nFor example, Japan’s unique ability gives +2 Culture on Atolls.',
    role: 'effect',
    describe: (row, value) => `${signed(row, value)} on unimproved ${value('FeatureType')}`,
  },
];

/**
 * Every game value a hint of the tweak editor states: the child tables above,
 * the stat boxes (civ5data TWEAK_QUICK_FIELDS) and the common rules
 * (COMMON_DEFINES).
 */
export const CITED: CitedValue[] = [
  // Left-out tables (tableFields/changeOnly.ts): the neutral level's marker.
  { table: 'MinorCivTraits_Status', type: 'MINOR_FRIENDSHIP_STATUS_NEUTRAL', column: 'StatusMeterIconAtlasIndex', value: 4 },
  // The screen controls (tableFields/changeOnly.ts actionWords).
  { table: 'Commands', type: 'COMMAND_UPGRADE', column: 'OrderPriority', value: 150 },
  { table: 'Commands', type: 'COMMAND_DELETE', column: 'ConfirmCommand', value: 1 },
  { table: 'Commands', type: 'COMMAND_CANCEL', column: 'All', value: 1 },
  { table: 'InterfaceModes', type: 'INTERFACEMODE_ATTACK', column: 'CursorType', value: 'CURSOR_AIRBOMB' },
  // Child tables above.
  { table: 'Improvement_Yields', type: 'IMPROVEMENT_FARM', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Improvement_Yields', type: 'IMPROVEMENT_MINE', column: 'Yield', value: 1, where: { YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Improvement_TechYieldChanges', type: 'IMPROVEMENT_MINE', column: 'Yield', value: 1, where: { TechType: 'TECH_CHEMISTRY', YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Technology_PrereqTechs', type: 'TECH_BRONZE_WORKING', column: 'PrereqTech', value: 'TECH_MINING' },
  { table: 'SpecialistYields', type: 'SPECIALIST_MERCHANT', column: 'Yield', value: 2, where: { YieldType: 'YIELD_GOLD' } },
  { table: 'SpecialistYields', type: 'SPECIALIST_SCIENTIST', column: 'Yield', value: 3, where: { YieldType: 'YIELD_SCIENCE' } },
  { table: 'Terrain_Yields', type: 'TERRAIN_GRASS', column: 'Yield', value: 2, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Feature_YieldChanges', type: 'FEATURE_FOREST', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Feature_YieldChanges', type: 'FEATURE_FOREST', column: 'Yield', value: 1, where: { YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Feature_YieldChanges', type: 'FEATURE_OASIS', column: 'Yield', value: 3, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Feature_YieldChanges', type: 'FEATURE_OASIS', column: 'Yield', value: 1, where: { YieldType: 'YIELD_GOLD' } },
  { table: 'Leader_Flavors', type: 'LEADER_MONTEZUMA', column: 'Flavor', value: 9, where: { FlavorType: 'FLAVOR_OFFENSE' } },
  { table: 'Leader_MajorCivApproachBiases', type: 'LEADER_MONTEZUMA', column: 'Bias', value: 8, where: { MajorCivApproachType: 'MAJOR_CIV_APPROACH_WAR' } },
  { table: 'Trait_ImprovementYieldChanges', type: 'TRAIT_RAZE_AND_HORSES', column: 'Yield', value: 1, where: { ImprovementType: 'IMPROVEMENT_PASTURE', YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Trait_SpecialistYieldChanges', type: 'TRAIT_SCHOLARS_JADE_HALL', column: 'Yield', value: 2, where: { SpecialistType: 'SPECIALIST_SCIENTIST', YieldType: 'YIELD_SCIENCE' } },
  { table: 'Trait_UnimprovedFeatureYieldChanges', type: 'TRAIT_FIGHT_WELL_DAMAGED', column: 'Yield', value: 2, where: { FeatureType: 'FEATURE_ATOLL', YieldType: 'YIELD_CULTURE' } },
  // A game civilization's lists.
  { table: 'Leader_Traits', type: 'LEADER_WASHINGTON', column: 'TraitType', value: 'TRAIT_RIVER_EXPANSION' },
  { table: 'Civilization_CityNames', type: 'CIVILIZATION_AMERICA', column: 'CityName', value: 'TXT_KEY_CITY_NAME_WASHINGTON' },
  { table: 'Civilization_UnitClassOverrides', type: 'CIVILIZATION_AMERICA', column: 'UnitType', value: 'UNIT_AMERICAN_MINUTEMAN', where: { UnitClassType: 'UNITCLASS_MUSKETMAN' } },
  { table: 'Civilization_BuildingClassOverrides', type: 'CIVILIZATION_ARABIA', column: 'BuildingType', value: 'BUILDING_BAZAAR', where: { BuildingClassType: 'BUILDINGCLASS_MARKET' } },
  { table: 'Civilization_Start_Along_Ocean', type: 'CIVILIZATION_ENGLAND', column: 'StartAlongOcean', value: 1 },
  { table: 'Civilization_Start_Region_Priority', type: 'CIVILIZATION_ARABIA', column: 'RegionType', value: 'REGION_DESERT' },
  { table: 'Civilization_Start_Region_Avoid', type: 'CIVILIZATION_EGYPT', column: 'RegionType', value: 'REGION_JUNGLE' },
  { table: 'Civilization_Start_Region_Avoid', type: 'CIVILIZATION_EGYPT', column: 'RegionType', value: 'REGION_FOREST' },
  { table: 'Civilization_Religions', type: 'CIVILIZATION_AMERICA', column: 'ReligionType', value: 'RELIGION_PROTESTANTISM' },
  { table: 'Improvement_ValidTerrains', type: 'IMPROVEMENT_FARM', column: 'TerrainType', value: 'TERRAIN_GRASS' },
  { table: 'Improvement_ValidTerrains', type: 'IMPROVEMENT_FARM', column: 'TerrainType', value: 'TERRAIN_DESERT' },
  // Whose unique ability those three are (the Huns, Korea, Japan).
  { table: 'Civilization_Leaders', type: 'CIVILIZATION_HUNS', column: 'LeaderheadType', value: 'LEADER_ATTILA' },
  { table: 'Civilization_Leaders', type: 'CIVILIZATION_KOREA', column: 'LeaderheadType', value: 'LEADER_SEJONG' },
  { table: 'Civilization_Leaders', type: 'CIVILIZATION_JAPAN', column: 'LeaderheadType', value: 'LEADER_ODA_NOBUNAGA' },
  { table: 'Leader_Traits', type: 'LEADER_ATTILA', column: 'TraitType', value: 'TRAIT_RAZE_AND_HORSES' },
  { table: 'Leader_Traits', type: 'LEADER_SEJONG', column: 'TraitType', value: 'TRAIT_SCHOLARS_JADE_HALL' },
  { table: 'Leader_Traits', type: 'LEADER_ODA_NOBUNAGA', column: 'TraitType', value: 'TRAIT_FIGHT_WELL_DAMAGED' },
  // The stat boxes (civ5data TWEAK_QUICK_FIELDS).
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'Combat', value: 8 },
  { table: 'Units', type: 'UNIT_ARCHER', column: 'RangedCombat', value: 7 },
  { table: 'Units', type: 'UNIT_ARCHER', column: 'Range', value: 2 },
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'Moves', value: 2 },
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'Cost', value: 40 },
  { table: 'Buildings', type: 'BUILDING_LIBRARY', column: 'Cost', value: 75 },
  { table: 'Buildings', type: 'BUILDING_LIBRARY', column: 'GoldMaintenance', value: 1 },
  { table: 'Buildings', type: 'BUILDING_COLOSSEUM', column: 'Happiness', value: 2 },
  { table: 'Buildings', type: 'BUILDING_WALLS', column: 'Defense', value: 500 },
  { table: 'Technologies', type: 'TECH_POTTERY', column: 'Cost', value: 35 },
  { table: 'Policies', type: 'POLICY_OPEN_SOCIETY', column: 'GreatPeopleRateModifier', value: 25 },
  { table: 'Policies', type: 'POLICY_ARISTOCRACY', column: 'WonderProductionModifier', value: 15 },
  { table: 'Beliefs', type: 'BELIEF_GODDESS_LOVE', column: 'HappinessPerCity', value: 1 },
  { table: 'Beliefs', type: 'BELIEF_MONUMENT_GODS', column: 'WonderProductionModifier', value: 15 },
  { table: 'Beliefs', type: 'BELIEF_FERTILITY_RITES', column: 'CityGrowthModifier', value: 10 },
  { table: 'Resources', type: 'RESOURCE_SILK', column: 'Happiness', value: 4 },
  { table: 'Improvements', type: 'IMPROVEMENT_FORT', column: 'DefenseModifier', value: 50 },
  { table: 'Improvements', type: 'IMPROVEMENT_FARM', column: 'PillageGold', value: 18 },
  { table: 'UnitPromotions', type: 'PROMOTION_MORALE', column: 'CombatPercent', value: 15 },
  { table: 'UnitPromotions', type: 'PROMOTION_SIEGE', column: 'CityAttack', value: 50 },
  { table: 'UnitPromotions', type: 'PROMOTION_MOBILITY', column: 'MovesChange', value: 1 },
  { table: 'UnitPromotions', type: 'PROMOTION_SENTRY', column: 'VisibilityChange', value: 1 },
  { table: 'Eras', type: 'ERA_ANCIENT', column: 'ResearchPercent', value: 100 },
  { table: 'Eras', type: 'ERA_MEDIEVAL', column: 'ResearchPercent', value: 50 },
  { table: 'Eras', type: 'ERA_ANCIENT', column: 'GrowthPercent', value: 100 },
  { table: 'Eras', type: 'ERA_INDUSTRIAL', column: 'GrowthPercent', value: 75 },
  { table: 'Eras', type: 'ERA_ANCIENT', column: 'TrainPercent', value: 100 },
  { table: 'Eras', type: 'ERA_RENAISSANCE', column: 'TrainPercent', value: 50 },
  { table: 'Eras', type: 'ERA_ANCIENT', column: 'ConstructPercent', value: 100 },
  { table: 'Eras', type: 'ERA_RENAISSANCE', column: 'ConstructPercent', value: 55 },
  { table: 'Eras', type: 'ERA_MEDIEVAL', column: 'StartingGold', value: 25 },
  ...['GrowthPercent', 'TrainPercent', 'ConstructPercent', 'ResearchPercent', 'CulturePercent', 'GoldenAgePercent'].map((column) => ({ table: 'GameSpeeds', type: 'GAMESPEED_STANDARD', column, value: 100 })),
  ...['GrowthPercent', 'TrainPercent', 'ConstructPercent', 'ResearchPercent', 'CulturePercent'].map((column) => ({ table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column, value: 300 })),
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'GoldenAgePercent', value: 200 },
  { table: 'HandicapInfos', type: 'HANDICAP_PRINCE', column: 'HappinessDefault', value: 9 },
  { table: 'HandicapInfos', type: 'HANDICAP_SETTLER', column: 'ResearchPercent', value: 90 },
  { table: 'HandicapInfos', type: 'HANDICAP_PRINCE', column: 'BarbarianBonus', value: 40 },
  { table: 'HandicapInfos', type: 'HANDICAP_PRINCE', column: 'AIBarbarianBonus', value: 60 },
  { table: 'Specialists', type: 'SPECIALIST_MERCHANT', column: 'GreatPeopleRateChange', value: 3 },
  { table: 'Specialists', type: 'SPECIALIST_WRITER', column: 'CulturePerTurn', value: 3 },
  { table: 'Features', type: 'FEATURE_FOREST', column: 'Movement', value: 2 },
  { table: 'Features', type: 'FEATURE_FOREST', column: 'Defense', value: 25 },
  { table: 'Features', type: 'FEATURE_FOUNTAIN_YOUTH', column: 'InBorderHappiness', value: 10 },
  // Rules' hand words (defineWords.ts RULE_WORDS) that state the game's figure.
  ...(
    [
      ['RIVER_EXTRA_MOVEMENT', 10], ['TRADE_ROUTE_BASE_GOLD', -100], ['OPINION_WEIGHT_TRADE_MAX', -30], ['OPINION_WEIGHT_COMMON_FOE_MAX', -50], ['OPINION_WEIGHT_ASSIST_MAX', 30],
    ] as const
  ).map(([type, value]) => ({ table: 'Defines', type, column: 'Value', value })),
  // The featured rules (civ5data COMMON_DEFINES; their words in defineWords.ts RULE_WORDS) and the experience from one
  // fight: each hint's "The game uses N".
  ...(
    [
      ['MIN_CITY_RANGE', 3], ['INITIAL_CITY_POPULATION', 1], ['CITY_STRENGTH_DEFAULT', 800], ['MAX_CITY_HIT_POINTS', 200], ['CITY_HIT_POINTS_HEALED_PER_TURN', 20],
      ['CITY_ATTACK_RANGE', 2], ['BASE_CITY_GROWTH_THRESHOLD', 15], ['CITY_GROWTH_MULTIPLIER', 8], ['CITY_GROWTH_EXPONENT', 1.5], ['FOOD_CONSUMPTION_PER_POPULATION', 2],
      ['UNHAPPINESS_PER_CITY', 3], ['UNHAPPINESS_PER_POPULATION', 1], ['GOLDEN_AGE_LENGTH', 10], ['GOLDEN_AGE_BASE_THRESHOLD_HAPPINESS', 500], ['HAPPINESS_PER_NATURAL_WONDER', 1],
      ['MAX_HIT_POINTS', 100], ['MAX_EXPERIENCE_PER_COMBAT', 10], ['BARBARIAN_MAX_XP_VALUE', 30], ['GREAT_GENERALS_THRESHOLD', 200], ['EMBARKED_UNIT_MOVEMENT', 2],
      ['BASE_POLICY_COST', 25], ['POLICY_COST_EXPONENT', 2.01], ['CULTURE_COST_FIRST_PLOT', 15], ['RELIGION_MIN_FAITH_FIRST_PANTHEON', 10], ['RELIGION_MIN_FAITH_FIRST_PROPHET', 200],
      ['GOLD_PURCHASE_GOLD_PER_PRODUCTION', 30], ['PLOT_BASE_COST', 50], ['START_YEAR', -4000],
    ] as const
  ).map(([type, value]) => ({ table: 'Defines', type, column: 'Value', value })),
];
