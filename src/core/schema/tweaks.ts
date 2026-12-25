/**
 * Metadata for changes to the game (Tweak components, "Change something already
 * in the game"): one entry per area of the game, joining the generated database
 * catalogs (row pickers, real column lists) with the curated labels in
 * ./civ5data.ts. Everything a tweak can do is a plain table edit — picking the
 * row and columns from these catalogs is what makes "no Lua, no SQL by hand"
 * possible. Pure data, browser-safe.
 *
 * Load order: ./tableFields/choices.ts imports this file, so the choice lists
 * are read only inside functions here ({@link tweakExtraGroups}), never while
 * the module loads.
 */

import { possessive } from '../format';
import type { ComponentKind, ModProject, TweakTarget } from '../types';
import { BASE_CIVILIZATIONS, britishSpelling, BUILDING_PLACEMENTS, CITY_LOOK_COLUMNS, CITY_LOOK_OPTIONS, CITY_STATE_LOOK_OPTIONS, COMMON_DEFINES, ERAS, TECHNOLOGIES, TWEAK_QUICK_FIELDS } from './civ5data';
import {
  DB_BELIEFS,
  DB_UNITS,
  DB_MOVE_RATES,
  DB_FIXED_ROWS,
  DB_POST_DEFINES,
  DB_TYPE_PACKAGES,
  DB_BUILDS,
  DB_CITY_STATES,
  DB_CIVILIZATIONS,
  DB_DEFINES,
  DB_GAME_SPEEDS,
  DB_HANDICAPS,
  DB_IMPROVEMENTS,
  DB_LEAGUE_NAMES,
  DB_LEAGUE_PROJECTS,
  DB_LEAGUE_REWARDS,
  DB_LEAGUE_SESSIONS,
  DB_POLICY_BRANCHES,
  DB_PROCESSES,
  DB_PROJECTS,
  DB_PROMOTIONS,
  DB_RESOLUTIONS,
  DB_ROUTES,
  DB_TABLE_COLUMNS,
  DB_TRAITS,
  DB_FEATURES,
  DB_UNIT_COMBATS,
  DB_VICTORIES,
  DB_SPECIAL_UNITS,
} from './civ5db.generated';
import { RESOLUTION_HIDDEN, SESSION_FOUNDING_WORDS, VICTORY_HIDDEN } from './victoryCongressWords';
import { ADVANCED_START_WHY, MELTDOWN_WHY } from './gameLimits';
import { RULE_WORDS } from './defineWords';
import { FORMER_CHANGE_NAMES } from './formerChangeNames.generated';
import { KIND_NOTE, LEFT_BAR_ROWS, LEFT_BAR_WHY, RIGHT_BAR_ROWS, RIGHT_BAR_WHY, SLOT_COUNT_BLANK, SLOT_NOTE, SLOT_ROWS, STATUS_NOTE, STATUS_ROWS } from './leftOutTables';
import {
  BUILDING_BY_TYPE,
  policyOptionGroups,
  resourceOptionGroups,
  UNIT_BY_TYPE,
  buildingOptionGroups,
  civShortLabel,
  featureOptionGroups,
  specialistOptionGroups,
  terrainOptionGroups,
  unitOptionGroups,
  type OptionGroup,
} from './catalog';
import { UNIT_CLASSES } from './tableFields/choices';
import type { ColumnChoices, ColumnFlagSpec, ColumnGroup, ColumnNumberSpec, ColumnTextSpec } from './tableFields/types';
import { columnWords } from './tableFields';
import { PLACEMENT_COLUMN_FLAGS } from './tableFields/buildings';
import { IDEOLOGIES, POLICY_BRANCH_HIDDEN } from './policyBranchRules';
import { CITY_STATE_KINDS, gameCityStateKind } from './cityStateKinds';
import { CONCEPT_SECTIONS, CONCEPTS_TABLE, GAME_PAGES, gamePageLabel } from './conceptPages';
import { RANKS, quoteKey, rankLabel } from './historicRankings';
import { POST_DEFINE_BY_NAME, POST_DEFINE_LEFT_OUT_BY_NAME, postDefineGroups } from './postDefines';
import {
  CITY_SPECIALIZATION_LABELS,
  CITY_SPECIALIZATIONS_HIDDEN,
  FORMATION_LABELS,
  FORMATIONS_HIDDEN,
  GRAND_STRATEGY_LABELS,
  SPECIAL_UNITS_HIDDEN,
  STRATEGY_AREAS,
  strategyNote,
  TACTICAL_MOVE_LABELS,
  TACTICAL_MOVES_HIDDEN,
  type StrategyArea,
} from './aiStrategies';
import { STRATEGY_TABS } from './tableFields/aiStrategies';
import { BUTTON_PICTURES, COMMANDS, CONTROLS, CURSORS, INTERFACE_MODES, KEYS, REPLAY_GRAPHS } from './uiActions';
import { WHOSE_LAND_COLUMNS, WHOSE_LAND_OPTIONS } from './improvementData';
import { BASE_CHILD, BASE_MAIN } from './baseRows.generated';
import { GOODIES } from './childTables/handicaps';
import { fieldLabel, REQUIREMENTS_WORDS, TOOLTIP_LINE_BREAK } from './fieldLabels';
import { TAB_NAMES, WORDS } from '../vocabulary';
import { changeAreaListsAll, SOUND_REASON } from './changeListPlacement';
import { PROMOTION_DISABLED_HELP_REASON } from './hiddenReasons';
import { ERA_CITY_SOUND_REASON, ERA_MUSIC_REASON } from './childTables/eras';

/** A stat box of a change: the column and its words, from the one word source (tableFields `columnWords`). */
export interface TweakQuickField {
  column: string;
  label: string;
  hint?: string | undefined;
  /** The game stores the column × scale (city defence in hundredths); the box takes the plain value. */
  scale?: number | undefined;
  /** The game stores this ÷ the box's value (a route's cost of a tile; the box takes tiles per move): ColumnNumberSpec.inverse. */
  inverse?: number | undefined;
  /** The smallest and largest value the box takes (in its units), as on a new item's box of the column. */
  min?: number | undefined;
  max?: number | undefined;
}

export interface TweakTargetInfo {
  target: TweakTarget;
  /** Editor label, e.g. "Unit". */
  label: string;
  /** Lowercase noun for sentences, e.g. "unit". */
  noun: string;
  /** Gameplay table the tweak updates. */
  table: string;
  /** Key column identifying the row ('Type', or 'Name' for global rules). */
  keyColumn: string;
  /**
   * When one game row is named by several columns (a movement animation: its type and a distance), all of them, the
   * first being `keyColumn`. A stored row name joins their values with `__` (BIPED__2); {@link rowKeyWhere} splits it.
   * The base rows are keyed the same way (tools/base-rows-skip.mjs BASE_MAIN_KEYS).
   */
  keyColumns?: readonly string[];
  /** Display-name column, for the optional rename. Null = not renamable. */
  textColumn: string | null;
  /** Columns a tweak may set (the real table columns minus identity ones). */
  columns: string[];
  /** Row-picker options. */
  groups: OptionGroup[];
  /** Valid row keys, for validation. */
  types: Set<string>;
  /**
   * The game's rows a new item of the area's kind may be based on, when fewer than a change may edit (a new city focus
   * is never based on a World Congress project's): its Based on picker offers these, and validation refuses the rest
   * with `notBasisWhy`. Absent: every row (`groups`).
   */
  newGroups?: OptionGroup[] | undefined;
  newTypes?: Set<string> | undefined;
  /** Why a game row of the area is not one a new item may be based on (validation's words), when `newTypes` leaves it out. */
  notBasisWhy?: ((type: string) => string | undefined) | undefined;
  /** Expansion/DLC the row ships with, where the catalogs know it. */
  requiresPackage: (type: string) => string | null;
  /** Featured stat fields shown as labelled inputs. */
  quickFields: TweakQuickField[];
  /** The words of the area in the tweak editor's "What to change" list ("A civilization's unique ability"). */
  areaLabel: string;
  /** More words the "Add to your mod" search finds the area by (what players call its rows: a museum's slots), beside its labels. */
  searchWords?: string | undefined;
  /** The column the tweak's "New description" writes (a tooltip text key), or null when the area has none. */
  helpColumn: string | null;
  /**
   * What a beginner should know about the whole area before changing a row (where a natural wonder's rules apply, and
   * what cannot be made instead). Shown at the top of its Basics tab by the hook `tweak.areaNote`, which `info()` puts
   * first in `changeHooks`: the one way a change area adds a part of its own. Absent: none.
   */
  note?: string | ((key: string) => string | undefined) | undefined;
  /** The tab the note is about, when it is not Basics (a strategy's test, on “When it is on”). */
  noteTab?: string | undefined;
  /** The heading over the area's stat boxes, when "Stats" says less than it could (a map size's: "At game setup"). */
  statsHeading?: string | undefined;
  /** Child tables a tweak of this area edits for its row, and the tab each is on. */
  childTables: TweakChildTable[];
  /** Columns of the table a tweak never offers, besides the ones the app manages (MANAGED_COLUMNS), with why. */
  hidden: { column: string; reason: string }[];
  /**
   * Text columns besides the name and description that a change may give new
   * words (written as a text key of its own). Its box is keyed `texts.<column>`,
   * as the area's new item's is, so both show the same box and hint
   * (fieldLabels.ts). Absent: none.
   */
  textColumns?:
    | {
        column: string;
        long?: boolean | undefined;
        hint?: string | undefined;
        label?: string | undefined;
        tab?: string | undefined;
        /** Words a beginner types for a value the game fills in, and the game's own markup each is written as ("[leader]" → `{1_PlayerName:textkey}`). */
        blanks?: Readonly<Record<string, string>> | undefined;
        /**
         * The column names an encyclopedia page (a tag whose `_HEADING_n` and `_TEXT_n` keys the page reads), not one text:
         * the words become a page of their own under a fresh tag, with this one heading (a game
         * civilization's history, CivilopediaScreen.lua 3959-3990). A new item of the kind writes its page itself.
         */
        page?: { heading: string } | undefined;
        /**
         * Written before the words: the game appends the text raw to the end of a tooltip (InfoTooltipInclude.lua 92, 380),
         * so a unit's or project's extra line starts on a line of its own, as the Settler's own does ("[NEWLINE]Settlers…").
         */
        before?: string | undefined;
      }[]
    | undefined;
  /**
   * One pick that sets several columns together ("City look": the art style,
   * its prefix and its suffix, as one of the sets the game's civilizations
   * use), as the area's component editor offers it. Absent: none.
   */
  columnSets?: TweakColumnSet[] | undefined;
  /**
   * Lists of the area's kind of item that a change to the game's own does not
   * offer, each with why: the reach check (tests/change-area-reach.test.ts)
   * needs every list a new item of the kind has to be offered here or named
   * here. Plain words, as docs/db-coverage.md shows them.
   */
  hiddenLists: { table: string; reason: string }[];
  /**
   * Other columns of the game's rows that hold the same text key as the name
   * column (a city-state's short name is its name's key): a new name reaches
   * them through that key (`screenText` rewrites it), so they need no box of
   * their own. Absent: none.
   */
  sameKeyAsName?: string[] | undefined;
  /** Groups (by id) drawn before its lists on their tab (a victory's conditions above the counts its lists ask for). */
  groupsFirst?: string[] | undefined;
  /** The hint of its new name's box, when the name is more than a name (a congress name's blanks); the usual one otherwise. */
  nameHint?: string | undefined;
  /**
   * Text keys of the game's own that a game screen shows for a row instead of
   * reading its name or description column (the policy screen titles a branch
   * panel with a fixed key). A change that renames the row or gives it a new
   * description also rewrites these, so the screen shows it; `upper` writes the
   * name in capitals, as the game's own text there is. Absent: the columns are
   * all a screen reads.
   */
  screenText?: ((type: string) => { name?: { tag: string; upper?: boolean }[]; help?: string[] } | undefined) | undefined;
  /**
   * Text columns the game shows as one block of several paragraphs (an encyclopedia page's text): their line breaks
   * are written as the game's own `[NEWLINE]` markup (vendor/domains/civ5/game-text.ts `asGameParagraphs`), as the game's texts hold them.
   * Absent: none.
   */
  paragraphs?: readonly string[] | undefined;
  /**
   * The words of a change's new name and new description boxes, where the area's own are better than the shared ones
   * (fieldLabels.ts CHANGE_TEXT_WORDS: a tooltip's words; a ruin reward's name is the Shoshone's choice line, its
   * description the message the ruin shows), and how the preview says each (`said`). Absent: the shared.
   */
  textWords?: { name?: { label: string; hint: string; said: string } | undefined; help?: { label: string; hint: string; said: string } | undefined } | undefined;
  /**
   * The rows are known by a text key (`keyColumn`, a table with no Type: the end-of-game ranks), so a new name or text
   * cannot be a key of this mod's: written in the column it would change the row's identity, which this mod's other
   * changes and the game's own rows name it by. The words are written instead under the game's own keys
   * (`screenText`: a delete and a new row in GameText.xml), and the columns keep them. Absent: a change's words get keys
   * of its own.
   */
  textsInPlace?: boolean | undefined;
  /**
   * Columns whose box a hook gives more (its choices narrowed by another box, its blank's words), by the hook's id: the
   * box is placed on its group's tab, not in the group's fold (editorLayout.ts changeLayout). Absent: none.
   */
  boxHooks?: Readonly<Record<string, string>> | undefined;
  /** Lists a hook draws its own way in a change (a game speed's calendar), by table: the hook's `list`. Absent: none. */
  listHooks?: Readonly<Record<string, string>> | undefined;
  /**
   * Bespoke parts of a change's editor (a preview of where the row ends up, the area's note), by tab: after its boxes,
   * or before them when `first`. Absent: none.
   */
  changeHooks?: readonly { tab: string; id: string; first?: boolean | undefined; /** The keys its controls carry, for "Go to" (its part of the area's `ext`, areas.ts). */ keys?: readonly string[] | undefined }[] | undefined;
  /** A row in words for "What this mod does" ("Changes … for every player"), where its game name says nothing (a rank's text key). Absent: its name. */
  rowWords?: ((key: string, project: ModProject | undefined) => string) | undefined;
}

/** One pick of a change area that sets several columns at once (see TweakTargetInfo.columnSets). */
export interface TweakColumnSet {
  /** The key of the box in the area's kind's labels (fieldLabels.ts), so it has the same words as on a new item. */
  field: string;
  /** The goal tab it is on. */
  tab: string;
  /** The columns it sets, every one of them on each pick. */
  columns: string[];
  /** The choices, each with the value it gives every column. */
  options: { value: string; label: string; hint?: string | undefined; values: Record<string, string | number> }[];
  /** Why a mix that is none of the choices is refused, said in its one error. Absent: no reason given. */
  mixWhy?: string | undefined;
}

/**
 * The choice of a column set that the values give (each column's value, the change's or else the game's), or undefined when they match none.
 * `own`: the row itself, named first where several share the values (the World's Fair has the picture of two other projects).
 */
export function columnSetChoice(set: TweakColumnSet, value: (column: string) => unknown, own?: string): TweakColumnSet['options'][number] | undefined {
  const fits = (o: TweakColumnSet['options'][number]) => set.columns.every((c) => String(value(c) ?? '') === String(o.values[c] ?? ''));
  return set.options.find((o) => o.value === own && fits(o)) ?? set.options.find(fits);
}

/** One child table a tweak area edits, and the tab of the tweak editor that shows it. */
interface TweakChildTable {
  table: string;
  /** A goal tab id of the area's table ('basics', 'gives', …); the editor adds the tab when the table lists none. */
  tab: string;
  /** The title of a fold on that tab holding it with the others that name the same fold, as the component editor folds them. */
  fold?: string;
}


/** The game's Great People's unit classes: the six a specialist leads to, and the Prophet, General and Admiral. */
const SPECIALIST_GREAT_PERSON_CLASSES = [
  'UNITCLASS_WRITER', 'UNITCLASS_ARTIST', 'UNITCLASS_MUSICIAN', 'UNITCLASS_SCIENTIST', 'UNITCLASS_MERCHANT', 'UNITCLASS_ENGINEER',
  'UNITCLASS_PROPHET', 'UNITCLASS_GREAT_GENERAL', 'UNITCLASS_GREAT_ADMIRAL',
];

/** The unit classes of the game's Great People (the classes a specialist's points can lead to); grouped first in the picker, then every other unit. */
const GREAT_PERSON_CLASSES = {
  get groups() {
    const all = UNIT_CLASSES.options ?? [];
    const great = new Set(SPECIALIST_GREAT_PERSON_CLASSES);
    return [
      { label: 'Great People', options: all.filter((o) => great.has(o.value)) },
      { label: 'Other units (made instead of a Great Person)', options: all.filter((o) => !great.has(o.value)) },
    ];
  },
};

/**
 * The child tables each area's tweak edits (the tweak's `lists`, with its
 * `row.existing` as the parent), and the tab and fold of each: the change
 * placement of ./listPlacement.ts, less the change's own add-on boxes.
 * childTables/tweaks.ts gives every table listed here the kind 'tweak' and
 * words the ones no other area does.
 */
export const TWEAK_CHILD_TABLES: Partial<Record<TweakTarget, TweakChildTable[]>> = changeAreaListsAll();

/** Every table some tweak area edits. */
export const TWEAK_TABLE_NAMES: string[] = [...new Set(Object.values(TWEAK_CHILD_TABLES).flatMap((list) => (list ?? []).map((t) => t.table)))];

/**
 * Columns of the areas with no generated column list (Specialists, Terrains,
 * Features: no editor makes new ones): the name, the tooltip text and the
 * columns a tweak offers. Checked against docs/reference/civ5db by
 * tests/wiring-columns.test.ts.
 */
const OWN_COLUMNS: Record<string, string[]> = {};

/** Engine art of a map feature or terrain: read only by the game's engine. */
const ENGINE_ART_REASON =
  'How it is drawn or heard on the map. A sound of your own goes under “Background sound on the map”, and a 3D model, for the few features that can take one, in Maps and media. All else stays as the game has it.';

const MISSION_ENGINE_REASON =
  /* CvDllMissionInfo.h has no getter for it; other-settings.md; setup-lists-and-strategies.md, Left out */ 'Never used, as far as is known: the game loads it, but nothing in it asks for it, so a value here is not known to change anything.';

/**
 * The game's one promotion with no effect of its own, no rows in any list and no unit type it is offered to
 * (UnitPromotions.csv): a new promotion starts from it, so it does only what is set on it.
 */
export const NEUTRAL_PROMOTION = 'PROMOTION_ANTI_HELICOPTER';

/** Columns a tweak never offers, besides the managed ones. */
const TWEAK_HIDDEN: Partial<Record<TweakTarget, { column: string; reason: string }[]>> = {
  // Which table the rule's row is looked up in.
  postDefine: [
    {
      column: 'Table',
      reason:
        /* CvDllDatabaseUtility.cpp 217; CvGlobals.cpp 5497-5547 */ 'What kind of thing this rule points at, such as a difficulty level or a promotion. The game expects that kind, so it cannot be changed.',
    },
  ],
  building: [
    { column: 'WonderSplashAudio', reason: /* docs/reference/game-code/civilization-starts.md Part 3 */ 'Existing wonders keep the recording that matches the words on their completion screen. You can add a recording to a new wonder.' },
    {
      column: 'Quote',
      reason:
        /* CvDllBuildingInfo.cpp 119; civilization-starts.md Part 3; game test G452 */ 'Its quote is also read out: the game’s engine plays the wonder’s own recording when it is finished, so new words would not match what is heard, and whether a change could silence that recording is not known. A new wonder has a quote and a recording of its own.',
    },
    // gameLimits.ts MELTDOWN_WHY.
    { column: 'NukeExplosionRand', reason: MELTDOWN_WHY },
    { column: 'BuildingClass', reason: /* CvCivilizationInfo::getCivilizationBuildings */ 'Which kind of building it is: the game gives each civilization one building of each kind, so changing it would make it another building’s replacement.' },
  ],
  unit: [
    { column: 'Class', reason: /* CvCivilizationInfo::getCivilizationUnits */ 'Which kind of unit it is: the game gives each civilization one unit of each kind, so changing it would make it another unit’s replacement.' },
  ],
  improvement: [{ column: 'Water', reason: /* CvPlot::canHaveImprovement */ 'A water improvement goes only on water and a land one only on land. Switched, no unit could build it anywhere.' }],
  technology: [
    // gameLimits.ts ADVANCED_START_WHY: read for an Advanced Start, which never happens.
    { column: 'AdvancedStartCost', reason: `Its price in an Advanced Start game. ${ADVANCED_START_WHY}` },
    {
      column: 'Era',
      reason:
        /* TechTree.lua 352-385 */ 'Researching it moves a player into this era. The tree draws each era as a band of columns, so a game technology moved to another era would sit in the wrong band. Change “Requires” or its place in the tree instead, or make a new technology.',
    },
    {
      column: 'Quote',
      reason:
        /* CvTechClasses.cpp 142-145; game test G452 */ 'Its quote is also read out: the game’s engine plays the technology’s own recording, so new words would not match what is heard, and whether a change could silence that recording is not known. A new technology has a quote of its own.',
    },
  ],
  // A game civilization (docs/reference/game-code/civilization-starts.md, Part 2, C1-C10).
  civilization: [
    { column: 'Civilopedia', reason: /* docs/reference/game-code/civilization-starts.md C10 */ 'The game loads this text but never shows it: the civilization’s Civilopedia page has texts of its own.' },
    { column: 'Strategy', reason: /* docs/reference/game-code/civilization-starts.md C10 */ 'The game’s code reads it but never uses it.' },
    { column: 'DerivativeCiv', reason: 'The game’s code does not read it, and no civilization sets it.' },
    { column: 'PackageID', reason: /* docs/reference/game-code/civilization-starts.md C9 */ 'Which download a civilization comes with: changing it could hide the civilization from players who have that download.' },
    // docs/reference/game-code/other-settings.md.
    { column: 'ArtDefineTag', reason: /* CvInfos.cpp 2128 has no caller; CvDllCivilizationInfo.h has no getter for it */ 'Stored but never read: the game’s code only keeps it, it is not handed to the engine, and no art file of the game names these tags.' },
    { column: 'MapImage', reason: 'Its map picture: import one under “Map picture” instead. 5CAM names the file.' },
    { column: 'DawnOfManImage', reason: 'Its Dawn of Man picture: import one under “Dawn of Man picture” instead. 5CAM names the file.' },
    { column: 'DawnOfManAudio', reason: /* docs/reference/game-code/civilization-starts.md C7 */ 'Existing civilizations keep the narration for their opening text. You can choose a recording when you create a new civilization.' },
  ],
  // docs/reference/game-code/terrain-and-specialists.md.
  terrain: [
    { column: 'Water', reason: 'Whether it is sea: the map is built from it, so changing it on the game’s land or sea would turn one into the other.' },
    // other-settings.md: engine art (CvDllTerrainInfo.h 33-35), which a change cannot take in; never read.
    ...['ArtDefineTag', 'EffectTypeTag', 'WorldSoundscapeAudioScript'].map((column) => ({ column, reason: /* CvDllTerrainInfo.h 33-35 */ ENGINE_ART_REASON })),
    { column: 'Button', reason: 'Never read for a terrain: no part of the game’s code or screens asks a terrain for it (its picture is its icon).' },
    { column: 'GraphicalOnly', reason: 'Never read for a terrain: no part of the game’s code or screens asks a terrain for it.' },
  ],
  feature: [
    // Left over from an older game: loaded, and asked for by nothing.
    ...['Growth', 'GrowthTerrainType'].map((column) => ({ column, reason: 'Never used: forests and jungles do not spread in Brave New World.' })),
    { column: 'DisappearanceProbability', reason: 'Never used: fallout does not fade by itself.' },
    ...['EffectType', 'EffectProbability', 'VisibleAlways'].map((column) => ({ column, reason: 'Never used: the game loads it, and nothing in it asks for it.' })),
    // other-settings.md: read only by map scripts no shipped map type uses.
    {
      column: 'AppearanceProbability',
      reason:
        /* MapGenerator.lua 583-597 */ 'Read only by the map generator’s fallback way of placing features, which every map type of the game replaces with its own: forests, jungles and marshes are placed by each map type’s own rules, so a new value changes no map of the game.',
    },
    {
      column: 'OccurrenceFrequency',
      reason:
        /* AssignStartingPlots.lua 5678, 5927 */ 'Never read for placing a natural wonder in Brave New World: its map maker reads the natural wonder’s own placement settings instead (“Where a natural wonder is placed”), and the game’s code never asks for it.',
    },
    // other-settings.md: engine art (CvDllFeatureInfo.h 38-40), which a change cannot take in.
    ...['ArtDefineTag', 'EffectTypeTag', 'WorldSoundscapeAudioScript'].map((column) => ({ column, reason: /* CvDllFeatureInfo.h 38-40 */ ENGINE_ART_REASON })),
  ],
  specialist: [
    {
      column: 'Cost',
      reason: /* CvPlayer::canPrepare always says no, CvPlayer.cpp 7417-7439 */ 'Never used: only the order to prepare a specialist reads it, and the game never lets that order start.',
    },
    { column: 'Visible', reason: 'Never used: the game loads it, but nothing in its code or screens asks for it.' },
  ],
  // docs/reference/game-code/projects.md, P7-P25.
  project: [
    { column: 'Religious', reason: 'The game’s code never reads it.' },
    { column: 'NukeInterception', reason: /* CvTeam.cpp, docs/reference/game-code/projects.md P11 */ 'The game adds it up but nothing uses the total: it does not stop nuclear attacks.' },
    {
      column: 'VictoryDelayPercent',
      reason: /* CvTeam.cpp 4722; docs/reference/game-code/projects.md */ 'Never used: it is left over from an older game.',
    },
    { column: 'MovieDefineTag', reason: 'A film the game’s code reads but never plays.' },
    { column: 'CreateSound', reason: 'A sound the game’s code reads but never plays.' },
  ],
  // The same reasons as the table's own (tableFields/policyBranches.ts; policy-branches.md B4-B7, B13).
  policyBranch: POLICY_BRANCH_HIDDEN,
  // docs/reference/game-code/city-states.md C3-C11.
  cityState: [
    { column: 'ArtDefineTag', reason: /* docs/reference/game-code/city-states.md C7 */ 'Every city-state uses the game’s one city-state art.' },
  ],
  // docs/reference/game-code/religions-great-works-routes.md, Part 8 and "Left out".
  route: [
    {
      column: 'Value',
      reason:
        /* religions-great-works-routes.md, Left out */ 'Which route is better: a route cannot be built over one ranked as high, and every city tile carries the best its owner can build, so swapping the ranks would make railroads unbuildable over roads and give cities the wrong one.',
    },
    {
      column: 'Industrial',
      reason:
        /* religions-great-works-routes.md, Left out */ 'Which route gives the railroad’s production bonus to cities joined to the capital by it: the game takes the first route that has it, so turning it on for the road would take the bonus from the railroad.',
    },
  ],
  // docs/reference/game-code/ruins-victories-congress.md: the same reasons as a new one's.
  victory: [...VICTORY_HIDDEN],
  resolution: [...RESOLUTION_HIDDEN],
  leagueProject: [
    {
      column: 'Process',
      reason:
        /* CvPlayer::canMaintain, CvCity::doProcess */ 'The city focus civilizations put production into it through: changing it to another would make that focus build this project too, and leave its own unworkable. Change the focus itself under “City focus”.',
    },
  ],
  // religions-great-works-routes.md, Part 9 and "Left out".
  process: [
    { column: 'Strategy', reason: /* religions-great-works-routes.md, Left out */ 'Its advice text: the game stores it but no screen shows it for a city focus.' },
  ],
  // docs/reference/game-code/setup-lists-and-strategies.md, "What 5CAM offers: fixed lists, map and setup".
  yield: [
    { column: 'AIWeightPercent', reason: /* CvInfos.cpp 5137, 5157; setup-lists-and-strategies.md, Left out */ 'Never read: the game loads it, but nothing in its code or screens asks for it.' },
    {
      column: 'IconString',
      reason:
        /* setup-lists-and-strategies.md, Left out */ 'Its symbol in text. Hundreds of the game’s own texts have the symbol written into them, so a new one here would show on only a few screens and the game would disagree with itself. 5CAM cannot give it a new symbol.',
    },
  ],
  unitAction: [
    { column: 'Time', reason: /* CvUnitCombat.cpp 2458; setup-lists-and-strategies.md, Left out */ 'The game’s code reads it only for the surrender action, which has no button.' },
    ...['Waypoint', 'Target', 'Build', 'EntityEventType'].map((column) => ({ column, reason: MISSION_ENGINE_REASON })),
  ],
  automation: [
    ...['Automate', 'Command'].map((column) => ({
      column,
      reason: /* AutomateTypes, CvGameCoreDLLUtil/include/CvEnums.h 1592-1603; setup-lists-and-strategies.md, Left out */ 'Which automation the button starts. The game has only two, building and exploring, both fixed in its code, so any other value would leave the button doing nothing.',
    })),
  ],
  worldSize: [
    {
      column: 'NumNaturalWonders',
      reason: /* AssignStartingPlots.lua 6058-6067; setup-lists-and-strategies.md, Left out */ 'No effect in a normal game: only a map function no map script of the game calls reads it; Brave New World places natural wonders by its own table, two to seven by map size.',
    },
    {
      column: 'AdvancedStartPointsMod',
      reason: /* CvWorldInfo::getAdvancedStartPointsMod, CvInfos.cpp 5682, has no caller */ `Never read. ${ADVANCED_START_WHY}`,
    },
    ...['UnitNameModifier', 'NumFreeBuildingResources', 'TerrainGrainChange'].map((column) => ({
      column,
      reason: /* setup-lists-and-strategies.md, Left out */ 'Never read: the game loads it, but nothing in its code, its screens or its map scripts asks for it.',
    })),
  ],
  turnTimer: [
    { column: 'Description', reason: /* MPGameOptions.lua 872-885; setup-lists-and-strategies.md, Left out */ 'No screen shows it: multiplayer setup offers the turn timer as a tick box and a time of its own.' },
    { column: 'FirstTurnMultiplier', reason: /* CvInfos.cpp 3576; setup-lists-and-strategies.md, Left out */ 'Never read: the game loads it, but nothing asks for it.' },
  ],
  lakeRiver: [
    ...[
      'ArtDefineTag', 'StartingLocationWeight', 'Movement', 'SeeThrough', 'Defense', 'InfluenceCost', 'AppearanceProbability', 'DisappearanceProbability',
      'Growth', 'GrowthTerrainType', 'TurnDamage', 'YieldNotAdditive', 'NoCoast', 'NoRiver', 'NoAdjacent', 'RequiresFlatlands', 'RequiresRiver',
      'AddsFreshWater', 'Impassable', 'NoCity', 'NoImprovement', 'VisibleAlways', 'NukeImmune', 'NaturalWonder', 'Rough',
      'WorldSoundscapeAudioScript', 'EffectType', 'EffectProbability', 'EffectTypeTag', 'AdvancedStartRemoveCost',
    ].map((column) => ({
      column,
      reason:
        /* CivilopediaScreen.lua 1175, 4373; 4413-4430; setup-lists-and-strategies.md 15.6; other-settings.md */ 'Lakes and rivers in play are not features: only the Civilopedia reads this table, for the two pages, and of these settings it shows only the moves, Impassable and defence lines, so a value here changes nothing in play and a number shown would no longer match the game. River crossings and lakes are set by the global rules.',
    })),
  ],
  // docs/reference/game-code/encyclopedia-and-screens.md, Part 5.
  command: [
    {
      column: 'Automate',
      reason: /* CvInfos.cpp 932-946 */ 'Which automation it starts: no command of the game names one, and the game’s code starts each automation by its own fixed number.',
    },
  ],
  interfaceMode: [
    {
      column: 'Mission',
      reason: /* CvGame.cpp 2992; InGame.lua’s handlers */ 'The action the unit is given once a tile is chosen. The game ties each unit order to its own action in its code and screens, so another one here would not work properly.',
    },
    // other-settings.md: neither changes anything.
    { column: 'GotoPlot', reason: /* CvInfos.cpp 5382-5400 reads the mode’s other settings */ 'Never read: the game does not even load it, so a value here changes nothing.' },
    { column: 'HighlightPlot', reason: /* CvInfos.cpp 5382-5400 */ 'Never used: the game loads it, but nothing in its code or screens asks for it.' },
    { column: 'SelectType', reason: /* CvGame.cpp 2978-2982 */ 'Whether the order also selects every unit of the same kind. The game’s code reads it, but no unit order of the game uses it, so it keeps the game’s.' },
    { column: 'SelectAll', reason: /* CvGame.cpp 2978-2982 */ 'Whether the order also selects every unit on the tile. It belongs to the game’s “Move all to” order, so it keeps the game’s.' },
  ],
  control: [{ column: 'Button', reason: /* UnitPanel.lua 120-123 reads columns this table does not have */ 'No control of the game sets it, and the unit panel draws no picture for a control from it.' }],
  replayGraph: [{ column: 'Name', reason: /* ReplayViewer.lua 1062, 1174 */ 'No graph of the game sets it, and the replay screen names a graph by its other text.' }],
  // docs/reference/game-code/encyclopedia-and-screens.md K5-K8, K10.4.
  concept: [
    { column: 'Topic', reason: /* docs/reference/game-code/encyclopedia-and-screens.md K5 */ 'Nothing in the game reads it; it keeps the game’s.' },
    {
      column: 'AdvisorQuestion',
      reason: /* docs/reference/game-code/encyclopedia-and-screens.md K6 */ 'The question the tutorial’s advisor shows as a link for this page: the tutorial’s own words, which it keeps.',
    },
    {
      column: 'CivilopediaPage',
      reason: /* AdvisorInfoPopup.lua 125-127, 220; encyclopedia-and-screens.md K8 */ 'Read only by the tutorial’s advisor window, as a button that opens one of the Civilopedia’s lists; the Civilopedia itself never reads it, and its top buttons already open those lists. It keeps the game’s.',
    },
    { column: 'CivilopediaPageText', reason: /* AdvisorInfoPopup.lua 125-127, 220; encyclopedia-and-screens.md K8 */ 'The words of that button in the tutorial’s advisor window; it keeps the game’s.' },
    {
      column: 'InsertAfter',
      reason: /* docs/reference/game-code/encyclopedia-and-screens.md K10.4 */ 'The game reads “after this page” but cannot keep to it, so it does not place a page; “Place it before” does.',
      },
    ],
  // docs/reference/game-code/ruins-victories-congress.md Parts B and C.
  goodyHut: [{ column: 'Sound', reason: /* CvGoodyInfo::getSound has no caller */ 'Never played: the game loads this sound but nothing in it plays it, so a value here changes nothing you hear.' }],
  naturalWonder: [
    {
      column: 'EligibilityMethodNumber',
      reason: /* NaturalWondersCustomMethods.lua */ 'Which special placement rule it uses. -1 means none: the normal rules on this page apply, as for most natural wonders. The game has only two special rules, 1 for the Great Barrier Reef and 2 for the Rock of Gibraltar, so these two keep theirs. With any other number the wonder is never placed.',
    },
    {
      column: 'TileChangesMethodNumber',
      reason: /* NaturalWondersCustomMethods.lua */ 'Which special rule of the map scripts reshapes its tiles: only two exist, written for the Great Barrier Reef (which also places its second tile) and the Rock of Gibraltar. Those two keep theirs.',
    },
    {
      column: 'AdjacentTilesRequireDeepWater',
      reason: /* AssignStartingPlots.lua 5519-5523 */ 'The map script never reads it: a slip in the game’s own script tests the ocean count under “Needs grassland next to it” instead, so this switch does nothing.',
    },
  ],
  // docs/reference/game-code/setup-lists-and-strategies.md, "How the computer plays".
  tacticalMove: [...TACTICAL_MOVES_HIDDEN],
  citySpecialization: [...CITY_SPECIALIZATIONS_HIDDEN],
  formation: [...FORMATIONS_HIDDEN],
  specialUnit: [...SPECIAL_UNITS_HIDDEN],
  // A promotion's button shows only when it can be taken, so its disabled help never shows.
  promotion: [{ column: 'DisabledHelp', reason: PROMOTION_DISABLED_HELP_REASON }],
  build: [
    { column: 'ImprovementType', reason: 'What it builds: changing it would turn it into another build.' },
    { column: 'RouteType', reason: 'The road or railroad it builds: changing it would turn it into another build.' },
    { column: 'Water', reason: 'Whether it is done on water: it comes with what it builds.' },
    { column: 'Repair', reason: 'Only the game’s Repair action has it; it is what that action does.' },
    { column: 'RemoveRoute', reason: 'Only the game’s Remove Route action has it; it is what that action does.' },
    {
      column: 'DisabledHelp',
      reason:
        /* UnitPanel.lua 1319-1327, 1500-1531, the Brave New World copy */ 'Never shown for a build. When a worker cannot do one, the unit panel gives its own reasons, such as a missing technology or a forest in the way. New words here would appear nowhere. Change the build’s description instead.',
    },
    {
      column: 'EntityEvent',
      reason:
        /* CvInfos.cpp 3703; other-settings.md; game test G446 */ 'Not known to do anything: the game’s rules never read it.',
    },
  ],
};

/**
 * Lists a new item of an area's kind has that a change to the game's own does
 * not offer, with why (TweakTargetInfo.hiddenLists; checked by
 * tests/change-area-reach.test.ts).
 */
const TWEAK_HIDDEN_LISTS: Partial<Record<TweakTarget, { table: string; reason: string }[]>> = {
  unit: [{ table: 'UnitGameplay2DScripts', reason: SOUND_REASON }],
  era: [
    { table: 'Era_Soundtracks', reason: ERA_MUSIC_REASON },
    { table: 'Era_CitySoundscapes', reason: ERA_CITY_SOUND_REASON },
  ],
  improvement: [
    { table: 'BuildFeatures', reason: 'How it is built: under Change a game item, choose “Build action of a worker or Great Person, like Build a Farm” and change the build action that makes the improvement instead.' },
    { table: 'Build_TechTimeChanges', reason: 'How it is built: under Change a game item, choose “Build action of a worker or Great Person, like Build a Farm” and change the build action that makes the improvement instead.' },
  ],
  civilization: [
    {
      table: 'Civilization_Leaders',
      reason:
        /* CvInfos.cpp 2459; CvDllCivilizationInfo.cpp 142 */ 'Which leader leads it: the setup screens read it, and they were not made for a game civilization left with no leader, or with two, so it is not offered until it is tried in a game. Change the leader itself instead (“Leader, with personality, words and picture”, under Change a game item).',
    },
  ],
};

/** "Its history" and "Its advice": the encyclopedia texts a new item of the kind has, as text a change may give new words. */
const PEDIA_TEXT = { column: 'Civilopedia', long: true };
const STRATEGY_TEXT = { column: 'Strategy', long: true };

/** The packages that define a game Type the base game does not, from the game's own files (generated). */
const noPackage = (t: string) => DB_TYPE_PACKAGES[t] ?? null;

const civPackage = new Map(DB_CIVILIZATIONS.map((c) => [c.type, c.requiresPackage]));
const leaderPackage = new Map(DB_CIVILIZATIONS.map((c) => [c.leader, c.requiresPackage]));
const traitPackage = new Map(DB_TRAITS.map((t) => [t.type, civPackage.get(t.civ) ?? null]));
const improvementPackage = new Map(DB_IMPROVEMENTS.map((i) => [i.type, i.requiresPackage]));
const beliefPackage = new Map(DB_BELIEFS.map((b) => [b.type, b.requiresPackage]));

/** Identity/bookkeeping columns a tweak must not touch. */
function editableColumns(table: string): string[] {
  return (DB_TABLE_COLUMNS[table] ?? OWN_COLUMNS[table] ?? []).filter((c) => c !== 'ID' && c !== 'Type');
}

function flatGroup(label: string, options: { value: string; label: string }[]): OptionGroup[] {
  return [{ label, options }];
}

function technologyGroups(): OptionGroup[] {
  return ERAS.map((era) => ({
    label: `${era.label} era`,
    options: TECHNOLOGIES.filter((t) => t.era === era.type).map((t) => ({ value: t.type, label: t.label })),
  })).filter((g) => g.options.length > 0);
}


const BELIEF_CATEGORY_LABELS: Record<string, string> = {
  pantheon: 'Pantheon beliefs',
  founder: 'Founder beliefs',
  follower: 'Follower beliefs',
  enhancer: 'Enhancer beliefs',
  reformation: 'Reformation beliefs',
};

function beliefGroups(): OptionGroup[] {
  return Object.entries(BELIEF_CATEGORY_LABELS)
    .map(([category, label]) => ({
      label,
      options: DB_BELIEFS.filter((b) => b.category === category).map((b) => ({ value: b.type, label: b.label })),
    }))
    .filter((g) => g.options.length > 0);
}

export const DEFINE_BY_NAME = new Map(DB_DEFINES.map((d) => [d.name, d]));

/** The rules the game overwrites from PostDefines once every mod has loaded (CvDllDatabaseUtility.cpp 196-234). */
export const POST_DEFINE_NAMES: ReadonlySet<string> = new Set(DB_POST_DEFINES);
/**
 * Why a PostDefines rule is never offered among the global rules and is refused when set there by hand: the game writes
 * it itself; a change to the game defaults (POST_DEFINE_AREA_LABEL) points it at another row instead.
 */
export function postDefineWhy(name: string): string {
  const row = POST_DEFINE_BY_NAME.get(name);
  const left = POST_DEFINE_LEFT_OUT_BY_NAME.get(name);
  return (
    'the game works this rule out itself after every mod has loaded, so a value set here is replaced and changes nothing. ' +
    (row
      ? `To change it, open Game rules, go to “Choose game defaults” and set “${row.label}”`
      : left
        ? `Nothing reads it, so it cannot be changed anywhere: ${left.reason.replace(/\.$/, '')}`
        : 'Change it in Game rules, under “Choose game defaults”')
  );
}
/** The words of the area of the rules the game sets after loading, as the "What to change" list shows it. */
const POST_DEFINE_AREA_LABEL = 'Game defaults (which building every capital gets, the computer players’ difficulty…)';

/**
 * Global-rule picker: the curated common rules first (with plain-English
 * labels), then the entire Defines table.
 */
function defineGroups(): OptionGroup[] {
  const curated = new Set(COMMON_DEFINES.map((d) => d.name));
  return [
    { label: 'Common rules', options: COMMON_DEFINES.map((d) => ({ value: d.name, label: `${RULE_WORDS[d.name]?.title ?? d.name} (${d.name})` })) },
    {
      label: 'All game rules (A–Z)',
      // Not the rules the game writes itself after mods load (PostDefines): a value here would be overwritten.
      options: DB_DEFINES.filter((d) => !curated.has(d.name) && !POST_DEFINE_NAMES.has(d.name))
        .map((d) => ({ value: d.name, label: d.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    },
  ];
}

/** The game's projects: those built in a city first, then the spaceship parts, which their units make (Cost -1). */
function projectGroups(): OptionGroup[] {
  const part = (type: string) => type.startsWith('PROJECT_SS_');
  const opt = (p: (typeof DB_PROJECTS)[number]) => ({ value: p.type, label: britishSpelling(p.label) });
  return [
    { label: 'Projects built in a city', options: DB_PROJECTS.filter((p) => !part(p.type)).map(opt) },
    { label: 'Spaceship parts (made by their units)', options: DB_PROJECTS.filter((p) => part(p.type)).map(opt) },
  ].filter((g) => g.options.length > 0);
}

/** The game's city-states, grouped by their kind (Cultured, Maritime, …), each group A to Z. */
function cityStateGroups(): OptionGroup[] {
  return CITY_STATE_KINDS.map((k) => ({
    label: `${k.label} city-states`,
    options: DB_CITY_STATES.filter((c) => gameCityStateKind(c.type) === k.type)
      .map((c) => ({ value: c.type, label: c.label }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  })).filter((g) => g.options.length > 0);
}

/**
 * The game's city focuses: Wealth and Research, and the three World Congress projects' (the World's Fair, the
 * International Games, the International Space Station: LeagueProjects.Process), which a change
 * may edit. A new city focus starts from Wealth or Research only (`processNewGroups`): a copy of a project's
 * can be worked on only while a project naming it runs (CvPlayer::canMaintain, CvPlayer.cpp 7445-7466), and no project
 * names the copy.
 */
function processGroups(): OptionGroup[] {
  return [
    { label: 'City focuses', options: DB_PROCESSES.filter((p) => !p.league).map((p) => ({ value: p.type, label: p.label })) },
    { label: 'World Congress projects’ city focuses', options: DB_PROCESSES.filter((p) => p.league).map((p) => ({ value: p.type, label: leagueProcessLabel(p.type, p.label) })) },
  ];
}
function processNewGroups(): OptionGroup[] {
  return flatGroup('City focuses', DB_PROCESSES.filter((p) => !p.league).map((p) => ({ value: p.type, label: p.label })));
}
/** A World Congress project's city focus, named after its project ("International Games"), as its rows show it. */
function leagueProcessLabel(type: string, fallback: string): string {
  return DB_LEAGUE_PROJECTS.find((p) => p.process === type)?.label ?? fallback;
}
/** Why a World Congress project's city focus is not a base for a new one (validation's words), else undefined. */
function leagueProcessWhy(type: string | undefined): string | undefined {
  const p = DB_PROCESSES.find((x) => x.type === type && x.league);
  return p
    ? `the ${possessive(leagueProcessLabel(p.type, p.label))} city focus belongs to its World Congress project: a copy could be worked on only while a project naming it runs, and none would. Choose Wealth or Research, or make a World Congress project, which brings its own.`
    : undefined;
}

/** The resolutions a new one may be based on, the ones voted on Yea or Nay (not World Leader or Choose Host). */
function resolutionNewGroups(): OptionGroup[] {
  return flatGroup('Resolutions', DB_RESOLUTIONS.filter((r) => r.voter === 'RESOLUTION_DECISION_YES_OR_NO').map((r) => ({ value: r.type, label: r.label })));
}
/** Why World Leader or Choose Host is not a base for a new resolution. */
function resolutionWhy(type: string): string | undefined {
  const r = DB_RESOLUTIONS.find((x) => x.type === type);
  return r && r.voter !== 'RESOLUTION_DECISION_YES_OR_NO'
    ? `${r.label} is a vote for a civilization, and in the game only World Leader and Choose Host can work that way. A new resolution is voted on Yea or Nay, so base it on another resolution.`
    : undefined;
}

/** A unit action's keyboard key, its second key and what must be held with each (CvHotKeyInfo::CacheResults, CvInfos.cpp 491-520). */
const KEY_COLUMNS = ['HotKey', 'ShiftDown', 'CtrlDown', 'AltDown', 'HotKeyPriority', 'HotKeyAlt', 'ShiftDownAlt', 'CtrlDownAlt', 'AltDownAlt', 'HotKeyPriorityAlt'];

/** The words of a screen control's new name and help boxes. */
const ACTION_TEXT_WORDS = {
  name: { label: 'New name', hint: 'Its name, as its button’s tooltip shows it.', said: 'renamed to' },
  help: { label: 'New help', hint: 'The words under its name in its tooltip.', said: 'new help' },
};

/** Unit actions whose tooltip the unit panel writes itself, so their own help is never shown (UnitPanel.lua 1134-1280). */
export const UNIT_ACTION_WORDS_REPLACED: ReadonlySet<string> = new Set([
  'MISSION_GOLDEN_AGE', 'MISSION_SPREAD_RELIGION', 'MISSION_CREATE_GREAT_WORK', 'MISSION_SELL_EXOTIC_GOODS', 'MISSION_DISCOVER', 'MISSION_HURRY', 'MISSION_TRADE', 'MISSION_GIVE_POLICIES', 'MISSION_ONE_SHOT_TOURISM',
]);
export const UNIT_ACTION_WORDS_WHY = 'For starting a golden age, spreading religion, creating a Great Work, selling exotic goods and the other one-time actions of Great People, the game writes the tooltip itself.';
const UNIT_ACTION_TEXT_WORDS = {
  ...ACTION_TEXT_WORDS,
  help: { ...ACTION_TEXT_WORDS.help, hint: `${ACTION_TEXT_WORDS.help.hint}\n${UNIT_ACTION_WORDS_WHY}` },
};

/**
 * A keyboard control has no button (CvInfos.cpp 1169-1174: never visible; UnitPanel.lua 206, 231 draws only visible
 * actions; MiniMapPanel.lua reads only its keys), so its words are shown nowhere. Kept for a project that has some.
 */
export const CONTROL_WORDS_UNSEEN = 'Shown nowhere: a keyboard control has no button and so no tooltip. Change its keys instead.\nThe game stores these words all the same.';
const CONTROL_TEXT_WORDS = {
  name: { label: `New name ${WORDS.noEffectTag}`, hint: CONTROL_WORDS_UNSEEN, said: 'renamed to' },
  help: { label: `New help ${WORDS.noEffectTag}`, hint: CONTROL_WORDS_UNSEEN, said: 'new help' },
};

/** The game's encyclopedia pages, grouped by their section in the encyclopedia's order; the one page with none last. */
function conceptGroups(): OptionGroup[] {
  const sectionOf = (t: string) => BASE_MAIN[CONCEPTS_TABLE]?.rows[t]?.CivilopediaHeaderType ?? BASE_MAIN[CONCEPTS_TABLE]?.usual.CivilopediaHeaderType;
  const opt = (t: string) => ({ value: t, label: gamePageLabel(t) });
  return [
    ...CONCEPT_SECTIONS.map((s) => ({ label: s.label, options: GAME_PAGES.filter((t) => sectionOf(t) === s.header).map(opt) })),
    { label: 'Not listed in the Civilopedia', options: GAME_PAGES.filter((t) => !CONCEPT_SECTIONS.some((s) => s.header === sectionOf(t))).map(opt) },
  ].filter((g) => g.options.length > 0);
}

/**
 * The game's ancient ruin rewards, by where ruins give them: on every difficulty level, on some (Settler's Worker and
 * Settler), or on none (the game has the row, but no ruin gives it until a difficulty level lists it).
 */
function goodyHutGroups(): OptionGroup[] {
  const levels = (type: string) => BASE_CHILD.Goody_Handicaps?.rows[type]?.length ?? 0;
  const most = Math.max(...GOODIES.map((g) => levels(g.value)));
  return [
    { label: 'Found in ruins at every difficulty level', options: GOODIES.filter((g) => levels(g.value) === most) },
    { label: 'Found in ruins at some difficulty levels', options: GOODIES.filter((g) => levels(g.value) > 0 && levels(g.value) < most) },
    { label: 'Found at no difficulty level (until one lists it)', options: GOODIES.filter((g) => levels(g.value) === 0) },
  ].filter((g) => g.options.length > 0);
}

/** A strategy table's rows, A to Z by their words; the military ones for city-states apart. */
function strategyGroups(area: StrategyArea): OptionGroup[] {
  const { table, words } = STRATEGY_AREAS[area];
  const rows = BASE_MAIN[table]?.rows ?? {};
  const usual = BASE_MAIN[table]?.usual ?? {};
  const opt = Object.entries(words as Readonly<Record<string, { label: string }>>)
    .filter(([type]) => rows[type] !== undefined)
    .map(([value, w]) => ({ value, label: w.label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (area !== 'militaryStrategy') return flatGroup(area === 'cityStrategy' ? 'City strategies (A–Z)' : 'Economic strategies (A–Z)', opt);
  const onlyMinor = (t: string) => Number(rows[t]?.OnlyMinorCivs ?? usual.OnlyMinorCivs ?? 0) === 1;
  return [
    { label: 'Military strategies (A–Z)', options: opt.filter((o) => !onlyMinor(o.value)) },
    { label: 'City-states only', options: opt.filter((o) => onlyMinor(o.value)) },
  ].filter((g) => g.options.length > 0);
}

/** A labelled table's game rows, in table order, with their words. */
function labelled(table: string, labels: Readonly<Record<string, string>>): { value: string; label: string }[] {
  return Object.keys(BASE_MAIN[table]?.rows ?? {}).map((value) => ({ value, label: labels[value] ?? value }));
}

/** The battle moves: those made each turn from first to last, then those never made by their own place. */
function tacticalMoveGroups(): OptionGroup[] {
  const rows = BASE_MAIN.TacticalMoves?.rows ?? {};
  const usual = BASE_MAIN.TacticalMoves?.usual ?? {};
  const priority = (t: string) => Number(rows[t]?.Priority ?? usual.Priority ?? 0);
  const all = labelled('TacticalMoves', TACTICAL_MOVE_LABELS);
  return [
    { label: 'Made each turn, first to last', options: all.filter((o) => priority(o.value) >= 0).sort((a, b) => priority(b.value) - priority(a.value)) },
    { label: 'Not in the turn order (made as part of another move, or never)', options: all.filter((o) => priority(o.value) < 0) },
  ].filter((g) => g.options.length > 0);
}

/** The game's natural wonders whose placement rules a new map reads, A to Z (every one of the 17 has a row). */
function naturalWonderGroups(): OptionGroup[] {
  const placed = new Set(Object.keys(BASE_MAIN.Natural_Wonder_Placement?.rows ?? {}));
  return flatGroup(
    'Natural wonders',
    DB_FEATURES.filter((f) => f.naturalWonder && placed.has(f.type))
      .map((f) => ({ value: f.type, label: f.label }))
      .sort((a, b) => a.label.localeCompare(b.label))
  );
}

/**
 * Where a natural wonder's placement rules apply, and the closest to a natural wonder of one's own
 * (docs/reference/game-code/ruins-victories-congress.md Part C): the map scripts read the rules, the game's code never does.
 */
const NATURAL_WONDER_NOTE =
  'These rules are read only when the game makes a new random map. 5CAM cannot make a natural wonder of your own.\nToo strict, and the wonder is never placed; the game goes on without it. A map places 2 to 7 of them, by its size: 2 on a Duel map, 7 on a Huge one, chosen among those with a tile they may go on. Every map type of the game reads them but Europe and Great Plains Plus, which place their wonders by rules of their own (Great Plains itself does use these). A map made in World Builder, a scenario and a saved game keep their wonders. A wonder of your own needs a map feature with 3D art of its own, which 5CAM does not make. The closest: change one of the game’s here, and give it a new name, text and yields under “Feature or natural wonder”.';

/** The game's playable civilizations, A to Z (DB_CIVILIZATIONS holds only those). */
function civilizationGroups(): OptionGroup[] {
  return flatGroup(
    'Civilizations',
    DB_CIVILIZATIONS.map((c) => ({ value: c.type, label: c.label })).sort((a, b) => a.label.localeCompare(b.label))
  );
}

/**
 * The colour pairs of the game's civilizations (Civilizations.DefaultPlayerColor),
 * each named after the civilization that uses it; read when the picker renders.
 */
export const CIVILIZATION_COLOURS = {
  get options() {
    const rows = BASE_MAIN.Civilizations?.rows ?? {};
    const usual = BASE_MAIN.Civilizations?.usual.DefaultPlayerColor;
    return DB_CIVILIZATIONS.map((c) => ({ value: String(rows[c.type]?.DefaultPlayerColor ?? usual ?? ''), label: `${possessive(c.label)} colours` }))
      .filter((o) => o.value)
      .sort((a, b) => a.label.localeCompare(b.label));
  },
};

/** The game's policy branches, then the three ideologies (whose tenets are chosen in tiers). */
function policyBranchGroups(): OptionGroup[] {
  const ideology = new Set(IDEOLOGIES);
  const opt = (b: (typeof DB_POLICY_BRANCHES)[number]) => ({ value: b.type, label: britishSpelling(b.label) });
  return [
    { label: 'Policy branches', options: DB_POLICY_BRANCHES.filter((b) => !ideology.has(b.type)).map(opt) },
    { label: 'Ideologies', options: DB_POLICY_BRANCHES.filter((b) => ideology.has(b.type)).map(opt) },
  ].filter((g) => g.options.length > 0);
}

/** The rows of a fixed list or setup table a change offers, as picker options. */
function fixedRows(table: string): { value: string; label: string }[] {
  return (DB_FIXED_ROWS[table] ?? []).map((r) => ({ value: r.type, label: r.label }));
}

/** The game options: those the setup screens show first, then those the game hides (it still runs them). */
function gameOptionGroups(): OptionGroup[] {
  const opt = (r: (typeof DB_FIXED_ROWS)[string][number]) => ({ value: r.type, label: r.label });
  const rows = DB_FIXED_ROWS.GameOptions ?? [];
  return [
    { label: 'Shown at game setup', options: rows.filter((r) => r.shown).map(opt) },
    { label: 'Hidden at game setup', options: rows.filter((r) => !r.shown).map(opt) },
  ].filter((g) => g.options.length > 0);
}

/** The game's build actions: improvements first, then roads, then the other actions (clearing, repairing). */
function buildGroups(): OptionGroup[] {
  const opt = (b: (typeof DB_BUILDS)[number]) => ({ value: b.type, label: b.label });
  return [
    { label: 'Improvements', options: DB_BUILDS.filter((b) => b.improvement).map(opt) },
    { label: 'Roads and railroads', options: DB_BUILDS.filter((b) => b.route).map(opt) },
    { label: 'Other actions', options: DB_BUILDS.filter((b) => !b.improvement && !b.route).map(opt) },
  ].filter((g) => g.options.length > 0);
}

/** A change area's stat boxes, each with its column's words; a column with no number words throws. */
function quick(target: TweakTarget, table: string): TweakQuickField[] {
  return (TWEAK_QUICK_FIELDS[target] ?? []).map((column) => {
    const found = columnWords(table, column);
    if (!found || found.box !== 'number') throw new Error(`tweaks.ts: the stat box ${table}.${column} (TWEAK_QUICK_FIELDS.${target}) has no number words in the one word source.`);
    const spec = found.spec as ColumnNumberSpec;
    return { column, label: spec.label, hint: spec.hint, scale: spec.scale, inverse: spec.inverse, min: spec.min, max: spec.max };
  });
}

/** Use the game's own atlas and index together. A civilization's symbol and an adopted
 * policy share their portrait index, so their companion atlas follows the choice. */
function pictureSets(table: string, groups: OptionGroup[]): TweakColumnSet[] {
  const data = BASE_MAIN[table];
  if (!data || !('IconAtlas' in data.usual)) return [];
  if ('IconIndex' in data.usual) return [{ field: 'buttonPicture', tab: 'basics', columns: ['IconAtlas', 'IconIndex'], options: [...BUTTON_PICTURES] }];
  const sets: TweakColumnSet[] = [];
  const { usual, rows } = data;
  function add(field: string, columns: string[]) {
    const options: TweakColumnSet['options'] = [];
    for (const { value, label } of groups.flatMap((g) => g.options)) {
      const row = { ...usual, ...rows[value] };
      if (!rows[value] || columns.some((c) => row[c] == null || row[c] === '' || (typeof row[c] === 'number' && row[c] < 0))) continue;
      options.push({ value, label, values: Object.fromEntries(columns.map((c) => [c, row[c]!])) });
    }
    if (options.length) sets.push({ field, tab: 'basics', columns, options });
  }
  add('gamePicture', ['IconAtlas', 'PortraitIndex', ...['AlphaIconAtlas', 'IconAtlasAchieved'].filter((c) => c in data.usual)]);
  if ('UnitFlagAtlas' in data.usual) add('gameFlag', ['UnitFlagAtlas', 'UnitFlagIconOffset']);
  return sets;
}

function info(
  target: TweakTarget,
  label: string,
  noun: string,
  table: string,
  groups: OptionGroup[],
  overrides: Partial<TweakTargetInfo> = {}
): TweakTargetInfo {
  const types = new Set(groups.flatMap((g) => g.options.map((o) => o.value)));
  const newTypes = overrides.newGroups ? new Set(overrides.newGroups.flatMap((g) => g.options.map((o) => o.value))) : undefined;
  const columns = overrides.columns ?? editableColumns(table);
  // The stat boxes' words come from the table fields, which import this file through choices.ts: read on first use.
  let quickFields: TweakQuickField[] | undefined;
  const area: TweakTargetInfo = {
    target,
    label,
    noun,
    table,
    keyColumn: 'Type',
    textColumn: 'Description',
    groups,
    types,
    requiresPackage: noPackage,
    get quickFields() {
      return (quickFields ??= quick(target, table));
    },
    areaLabel: label,
    helpColumn: columns.includes('Help') ? 'Help' : null,
    childTables: TWEAK_CHILD_TABLES[target] ?? [],
    hidden: TWEAK_HIDDEN[target] ?? [],
    hiddenLists: TWEAK_HIDDEN_LISTS[target] ?? [],
    ...overrides,
    newTypes,
    columns,
    // The area's note is a part of its editor like any other (changeHooks), first on its tab.
    ...(overrides.note ? { changeHooks: [{ tab: overrides.noteTab ?? 'basics', id: 'tweak.areaNote', first: true }, ...(overrides.changeHooks ?? [])] } : {}),
  };
  const pictures = pictureSets(table, groups);
  if (pictures.length) {
    const added = new Set(pictures.flatMap((s) => s.columns));
    area.columnSets = [...(area.columnSets ?? []), ...pictures];
    area.columns = [...new Set([...columns, ...added])];
  }
  return area;
}

/** The words of the three strategy areas. */
const STRATEGY_AREA_WORDS: Readonly<Record<StrategyArea, { label: string; noun: string; areaLabel: string }>> = {
  economicStrategy: {
    label: 'Economic strategy of computer players',
    noun: 'economic strategy',
    areaLabel: 'Economic strategy of computer players, like Losing money',
  },
  militaryStrategy: {
    label: 'Military strategy of computer players',
    noun: 'military strategy',
    areaLabel: 'Military strategy of computer players, like At war',
  },
  cityStrategy: {
    label: 'City strategy of computer players',
    noun: 'city strategy',
    areaLabel: 'City strategy of computer players, like Small city',
  },
};

/** What an advisor says while a strategy is on for you (AdvisorCounsel, on the Advisor tab). */
const ADVICE_TEXT = {
  column: 'AdvisorCounsel',
  label: 'Advice',
  hint: 'What the advisor named on this tab says while this is on for you.\nLeft empty, the game’s advice stays (most have none).',
  long: true,
  tab: 'advisor',
};

/** What a victory plan is, for the note of a change to one (CvGrandStrategyAI.cpp 249-372, 744-773). */
const GRAND_STRATEGY_NOTE =
  'Every computer player follows one of four victory plans, chosen each turn from its leader’s personality and the game, and kept for at least 10 turns.\nA plan is tested by its name throughout the computer players’ code, so a mod cannot add a fifth: a computer player following it would go for no victory. What a mod can change is how strongly each leader is pulled towards a plan, what a leader leans towards while following it, and which city roles it wants more of.';

/** What a city role is (CvCitySpecializationAI.cpp; CvCityStrategyAI.cpp 479-510, 1571-1578). */
const CITY_SPECIALIZATION_NOTE =
  'A computer player gives each of its cities a role from time to time, by its goals, its victory plan and its situation.\nThe roles themselves are fixed in the game’s code, so a mod cannot add one. What a mod can change is what a city with the role leans towards building, the yields its workers aim for, and two rules.';

/** What a battle move is (CvTacticalAI.cpp 1167-1192, 1595-1700). */
const TACTICAL_MOVE_NOTE =
  'Each turn a computer player goes through its battle moves in order, and each move takes the units that suit it first.\nEach move is a routine of the game’s code, so a mod cannot add one; it can change the order, stop a move by putting it below 0, and say whether an army may take units busy with it. Barbarians use an order of their own, fixed in the game’s code.';

/** What an army is (CvMilitaryAI.cpp 4820-4960; CvArmyAI.cpp). */
const FORMATION_NOTE =
  'A computer player gathers one of these armies for each attack, escort or tour it plans.\nWhich army each plan uses is fixed in the game’s code, so a mod cannot add one. A mod can change its places: which unit roles may fill each, and which are needed before it sets out.';

export const TWEAK_TARGETS: TweakTargetInfo[] = [
  info('unit', 'Unit', 'unit', 'Units', unitOptionGroups(), {
    requiresPackage: (t) => UNIT_BY_TYPE.get(t)?.requiresPackage ?? null,
    // Its encyclopedia text and advice, the boxes a new unit has; its tooltip's extra line
    // (InfoTooltipInclude.lua 89-93; ProductionPopup.lua 819; TechButtonInclude.lua 556; UniqueBonuses.lua 22), as a new
    // unit's.
    textColumns: [STRATEGY_TEXT, PEDIA_TEXT, { column: 'Requirements', long: true, before: TOOLTIP_LINE_BREAK }],
  }),
  info('building', 'Building or wonder', 'building', 'Buildings', buildingOptionGroups(), {
    requiresPackage: (t) => BUILDING_BY_TYPE.get(t)?.requiresPackage ?? null,
    // Its theming tip while not themed (CvCultureClasses.cpp 4800-4806), as a new building's.
    textColumns: [STRATEGY_TEXT, PEDIA_TEXT, { column: 'ThemingBonusHelp', long: true }],
  }),
  info('technology', 'Technology', 'technology', 'Technologies', technologyGroups(), { textColumns: [PEDIA_TEXT] }),
  info('policy', 'Social policy', 'policy', 'Policies', policyOptionGroups(), { textColumns: [PEDIA_TEXT] }),
  info('belief', 'Religious belief', 'belief', 'Beliefs', beliefGroups(), {
    // Religion ships with Gods & Kings; Reformation beliefs with Brave New World.
    requiresPackage: (t) => beliefPackage.get(t) ?? 'Gods & Kings or Brave New World expansion',
    textColumn: 'ShortDescription',
    // A belief's name is its ShortDescription; its Description is the effect text players read.
    helpColumn: 'Description',
  }),
  info('resource', 'Resource', 'resource', 'Resources', resourceOptionGroups(), { textColumns: [PEDIA_TEXT] }),
  info(
    'improvement',
    'Tile improvement',
    'improvement',
    'Improvements',
    flatGroup('Improvements', DB_IMPROVEMENTS.map((i) => ({ value: i.type, label: i.label }))),
    {
      requiresPackage: (t) => improvementPackage.get(t) ?? null,
      areaLabel: 'Tile improvement, like a Farm',
      textColumns: [PEDIA_TEXT],
      // "Whose land": the four ownership columns as the one choice a new improvement's editor offers (improvementData.ts).
      columnSets: [
        {
          field: 'whoseLand',
          tab: 'build',
          columns: [...WHOSE_LAND_COLUMNS],
          options: WHOSE_LAND_OPTIONS.map((o) => ({ value: o.value, label: o.label, hint: o.hint, values: Object.fromEntries(WHOSE_LAND_COLUMNS.map((c) => [c, c === o.value ? 1 : 0])) })),
        },
      ],
    }
  ),
  // Every column the game's code uses (docs/reference/game-code/terrain-and-specialists.md), the rest in TWEAK_HIDDEN.
  info('terrain', 'Terrain', 'terrain', 'Terrains', terrainOptionGroups(), {
    // Its encyclopedia page's words (CivilopediaScreen.lua 4357).
    textColumns: [{ ...PEDIA_TEXT, label: 'Civilopedia page text' }],
    columns: ['Description', 'Civilopedia', 'Movement', 'Defense', 'Impassable', 'Found', 'FoundCoast', 'FoundFreshWater', 'BuildModifier', 'SeeFrom', 'SeeThrough', 'InfluenceCost'],
  }),
  info('feature', 'Feature', 'feature', 'Features', featureOptionGroups(), {
    areaLabel: 'Feature or natural wonder',
    // Its encyclopedia page's history (CivilopediaScreen.lua 4478-4480).
    textColumns: [{ ...PEDIA_TEXT, label: 'Civilopedia history' }],
    columns: [
      'Description', 'Help', 'Civilopedia', 'Movement', 'Defense', 'InBorderHappiness', 'Impassable', 'SeeThrough', 'InfluenceCost', 'YieldNotAdditive', 'Rough',
      'NoImprovement', 'NoCity', 'AddsFreshWater', 'TurnDamage', 'NaturalWonder', 'FirstFinderGold', 'AdjacentUnitFreePromotion', 'NukeImmune',
      'StartingLocationWeight', 'AdvancedStartRemoveCost', 'NoCoast', 'NoRiver', 'NoAdjacent', 'RequiresFlatlands', 'RequiresRiver',
    ],
  }),
  info('build', 'Build action', 'build action', 'Builds', buildGroups(), {
    areaLabel: 'Build action of a worker or Great Person, like Build a Farm',
    // A build ships with what it makes (the Polder with Brave New World).
    requiresPackage: (t) => DB_TYPE_PACKAGES[t] ?? improvementPackage.get(DB_BUILDS.find((b) => b.type === t)?.improvement ?? '') ?? null,
    // Keyboard shortcuts: its keys and its place among the buttons, as every key table's.
    columns: ['Description', 'Help', 'Time', 'Cost', 'CostIncreasePerImprovement', 'Kill', 'CanBeEmbarked', 'PrereqTech', ...KEY_COLUMNS, 'OrderPriority', 'ShowInTechTree', 'ShowInPedia', 'Recommendation'],
    // The advisor's note on a tile it recommends this build for (GenericWorldAnchor.lua 259-264).
    textColumns: [
      {
        column: 'Recommendation',
        label: 'Advisor’s note on a recommended tile',
        hint: 'When the game marks a tile where it recommends this build, its tooltip adds these words.\nWhere a build has none, the tooltip lists the yields it would add (or, for a resource, why it is worth connecting). On a tile with a luxury or strategic resource the game always says why to connect it instead.',
        long: true,
      },
    ],
  }),
  info('specialist', 'Specialist', 'specialist', 'Specialists', specialistOptionGroups(), {
    // Its encyclopedia page (CivilopediaScreen.lua 3741-3747) and its Great Person's title (InfoTooltipInclude.lua 265).
    textColumns: [
      {
        column: 'GreatPeopleTitle',
        label: 'Name of its Great Person points',
        hint: 'For example “Great Merchant”: a building’s tooltip then says “Great Merchant 1”.\nThe Civilopedia page of the building says it too.',
      },
      { ...STRATEGY_TEXT, label: 'Civilopedia advice' },
      { ...PEDIA_TEXT, label: 'Civilopedia history' },
    ],
    columns: ['Description', 'Help', 'GreatPeopleTitle', 'Strategy', 'Civilopedia', 'GreatPeopleRateChange', 'CulturePerTurn', 'GreatPeopleUnitClass', 'Experience'],
  }),
  info(
    'promotion',
    'Unit promotion',
    'promotion',
    'UnitPromotions',
    flatGroup('Promotions (A–Z)', DB_PROMOTIONS.map((p) => ({ value: p.type, label: britishSpelling(p.label) }))),
    {
      areaLabel: 'Unit promotion, like Drill',
      // The empty one first, said as what it is: its own name (Bonus vs Helicopters) reads like a choice left by accident.
      newGroups: [
        { label: 'Start empty', options: [{ value: NEUTRAL_PROMOTION, label: 'Nothing (an empty promotion)' }] },
        ...flatGroup('Promotions (A–Z)', DB_PROMOTIONS.filter((p) => p.type !== NEUTRAL_PROMOTION).map((p) => ({ value: p.type, label: britishSpelling(p.label) }))),
      ],
      // Its help when it cannot be taken: hidden (TWEAK_HIDDEN, PROMOTION_DISABLED_HELP_REASON).
    }
  ),
  info(
    'trait',
    'Civilization unique ability',
    'unique ability',
    'Traits',
    flatGroup(
      'Unique abilities',
      DB_TRAITS.map((t) => ({ value: t.type, label: `${t.label} — ${civShortLabel(t.civ)}`, name: t.label }))
    ),
    // A unique ability ships with its civilization; its name is ShortDescription, its effect text Description.
    { textColumn: 'ShortDescription', helpColumn: 'Description', requiresPackage: (t) => traitPackage.get(t) ?? null, areaLabel: 'Unique ability of a civilization' }
  ),
  info(
    'leader',
    'Leader (personality, words and picture)',
    'leader',
    'Leaders',
    // By civilization and leader ("America (Washington)"), so a change to a leader is not named as one to the civilization.
    flatGroup('Leaders', BASE_CIVILIZATIONS.map((c) => ({ value: c.leader, label: c.label }))),
    // Its name (Description), as a new civilization names its leader.
    { helpColumn: null, requiresPackage: (t) => leaderPackage.get(t) ?? null, areaLabel: 'Leader, with personality, words and picture' }
  ),
  info('era', 'Era pacing', 'era', 'Eras', flatGroup('Eras', ERAS.map((e) => ({ value: e.type, label: e.label }))), {
    areaLabel: 'Era',
    // Its short name, as the Culture Overview's Great Works name the era (CvCultureClasses.cpp 262-270).
    textColumns: [{ column: 'ShortDescription', hint: 'The era as the Culture Overview’s lists of Great Works name it, for the works made in it.' }],
  }),
  info(
    'gameSpeed',
    'Game speed',
    'game speed',
    'GameSpeeds',
    flatGroup('Game speeds', DB_GAME_SPEEDS.map((g) => ({ value: g.type, label: g.label }))),
    // Its calendar, step by step with each step's years, as a new speed draws it.
    { listHooks: { GameSpeed_Turns: 'gameSpeed.calendar' } }
  ),
  info(
    'handicap',
    'Difficulty level',
    'difficulty level',
    'HandicapInfos',
    flatGroup('Difficulty levels', DB_HANDICAPS.map((h) => ({ value: h.type, label: h.label })))
  ),
  // A project like the Manhattan Project (not the mod). Every column the game's code uses
  // (docs/reference/game-code/projects.md), the rest in TWEAK_HIDDEN.
  info('project', 'Project', 'project', 'Projects', projectGroups(), {
    areaLabel: 'Project, like the Manhattan Project',
    // Its encyclopedia text, as a new project's; its advice (CivilopediaScreen.lua 3566) and its
    // tooltip's extra line (InfoTooltipInclude.lua 377-381; ProductionPopup.lua 843; TechButtonInclude.lua 601).
    textColumns: [
      PEDIA_TEXT,
      { ...STRATEGY_TEXT, label: 'Civilopedia advice' },
      { column: 'Requirements', label: REQUIREMENTS_WORDS.label, hint: REQUIREMENTS_WORDS.hint, long: true, before: TOOLTIP_LINE_BREAK },
    ],
    columns: [
      'Description', 'Help', 'Strategy', 'Requirements', 'Cost', 'TechPrereq', 'MaxGlobalInstances', 'MaxTeamInstances', 'CultureBranchesRequired', 'AnyonePrereqProject', 'VictoryPrereq',
      'TechShare', 'AllowsNukes', 'Spaceship', 'EveryoneSpecialUnit',
    ],
  }),
  // The game's twelve branches and ideologies, changeable but never new
  // (docs/reference/game-code/policy-branches.md, Part 2: the policy screen shows only the nine base branches).
  info('policyBranch', 'Policy branch or ideology', 'policy branch', 'PolicyBranchTypes', policyBranchGroups(), {
    // The title the policy screen gives a leader whose policies are mostly of this branch, with the leader's and
    // civilization's names filled in by the game (SocialPolicyPopup.lua 263-269; the game's: "{1_PlayerName} of {2_CivName}").
    textColumns: [
      {
        column: 'Title',
        label: 'Title of a leader who follows it',
        hint: 'Write [leader] and [civilization] where their names go: “[leader] the Builder of [civilization]”.\nA leader follows it when their last three policies, or else most of their policies, are of this branch. The policy screen shows the title under the leader’s name.',
        blanks: { '[leader]': '{1_PlayerName:textkey}', '[civilization]': '{2_CivName:textkey}' },
      },
    ],
    // The policy screen titles an ordinary branch's panel with TXT_KEY_POLICY_BRANCH_<X>_CAP and gives its picture
    // the tooltip TXT_KEY_POLICY_BRANCH_<X>_HELP, fixed in its layout (SocialPolicyPopup.xml); the ideology screens read the columns.
    screenText: (type) => {
      if (IDEOLOGIES.includes(type) || !type.startsWith('POLICY_BRANCH_')) return undefined;
      const key = `TXT_KEY_${type}`;
      return { name: [{ tag: `${key}_CAP`, upper: true }], help: [`${key}_HELP`] };
    },
    columns: [
      'Description', 'Help', 'Title', 'EraPrereq', 'FreePolicy', 'FreeFinishingPolicy', 'FirstAdopterFreePolicies', 'SecondAdopterFreePolicies', 'LockedWithoutReligion',
      'AIMutuallyExclusive', 'AIDelayNoReligion', 'AIDelayNoCulture', 'AIDelayNoCityStates', 'AIDelayNoScience',
    ],
  }),
  // The game's 58 city-states, changeable (docs/reference/game-code/city-states.md, Part 9).
  // A new name also rewrites the key the game shares between its name, its screens' title and its capital's name.
  info('cityState', 'City-state', 'city-state', 'MinorCivilizations', cityStateGroups(), {
    areaLabel: 'City-state',
    screenText: (type) => {
      const key = DB_CITY_STATES.find((c) => c.type === type)?.nameKey;
      return key ? { name: [{ tag: key }] } : undefined;
    },
    // Its short name holds that same key in every game row, so a new name reaches it too.
    sameKeyAsName: ['ShortDescription'],
    // Its adjective and history, the same boxes a new city-state has.
    textColumns: [
      { column: 'Adjective' },
      { column: 'Civilopedia', long: true },
    ],
    // Its city look, one pick over the three art columns (engine art, CvDllMinorCivInfo.h 33-36).
    columnSets: [{ field: 'cityLook', tab: 'basics', columns: [...CITY_LOOK_COLUMNS], options: CITY_STATE_LOOK_OPTIONS }],
    columns: ['Description', 'MinorCivTrait', 'DefaultPlayerColor', ...CITY_LOOK_COLUMNS],
  }),
  // The game's 504 encyclopedia pages (docs/reference/game-code/encyclopedia-and-screens.md, Part 4): new
  // words under keys of this mod's own, a new section and place, the advisor and the related pages.
  info('concept', 'Civilopedia page', 'Civilopedia page', 'Concepts', conceptGroups(), {
    areaLabel: 'Civilopedia page, like a Game Concepts page',
    helpColumn: 'Summary',
    paragraphs: ['Summary'],
    textWords: {
      name: { label: 'New title', hint: 'Its title in the list of its section and at the top of the page.', said: 'new title' },
      help: {
        label: 'New text',
        hint: 'Replaces the game’s words. An empty line starts a paragraph.',
        said: 'new text',
      },
    },
    columns: ['Description', 'Summary', 'CivilopediaHeaderType', 'InsertBefore', 'Advisor'],
    // The same pickers as a new page's (the place offers only pages of its section as it ends), and where it is listed.
    boxHooks: { CivilopediaHeaderType: 'concept.box', InsertBefore: 'concept.box', Advisor: 'concept.box' },
    rowWords: (key) => `the Civilopedia page “${gamePageLabel(key)}”`,
    changeHooks: [{ tab: 'basics', id: 'concept.where' }],
  }),
  // The 21 end-of-game ranks (docs/reference/game-code/encyclopedia-and-screens.md, Part 5). Keyed by
  // their name's text key (no Type); their name and quote are rewritten in place, under the game's own keys.
  info('historicRanking', 'End-of-game ranking', 'rank', 'HistoricRankings', [{ label: 'Ranks, highest first', options: RANKS.map((k) => ({ value: k, label: rankLabel(k) })) }], {
    areaLabel: 'End-of-game ranking, like Augustus Caesar',
    keyColumn: 'HistoricLeader',
    textColumn: 'HistoricLeader',
    helpColumn: 'LeaderQuote',
    textsInPlace: true,
    rowWords: (key, project) => rankLabel(key, project),
    screenText: (key) => ({ name: [{ tag: key }], help: [quoteKey(key)] }),
    textWords: {
      name: { label: 'New name', hint: 'The historic leader of this rank, as the ranking lists them and says “You rank as …”.\nIt replaces the game’s own words for this rank: a game played in another language shows your translation (the Other languages section at the end of the Basics tab), or else these words.', said: 'renamed to' },
      help: { label: 'New quote', hint: 'The words shown under this rank when it is yours; leave an empty line between paragraphs.\nIt replaces the game’s own quote: a game played in another language shows your translation (the Other languages section at the end of the Basics tab), or else these words.', said: 'new quote' },
    },
    columns: ['HistoricLeader', 'LeaderQuote', 'LeaderScore'],
  }),
  // The game's screen controls (docs/reference/game-code/encyclopedia-and-screens.md, Part 5). Their rows
  // are fixed lists in the game's code: a change gives one new words, another button picture, another key.
  info('command', 'Unit command', 'unit command', 'Commands', flatGroup('Unit commands', [...COMMANDS]), {
    areaLabel: 'Unit command button, like Upgrade or Wake',
    helpColumn: 'Help',
    textColumns: [{ column: 'DisabledHelp', label: 'New help when it cannot be used', hint: 'Shown in its tooltip when the button cannot be used.' }],
    textWords: ACTION_TEXT_WORDS,
    columns: ['Description', 'Help', 'DisabledHelp', ...KEY_COLUMNS, 'OrderPriority', 'Visible', 'ConfirmCommand', 'All', 'IconAtlas', 'IconIndex'],
  }),
  info('interfaceMode', 'Unit order (choosing a tile)', 'unit order', 'InterfaceModes', flatGroup('Unit orders', [...INTERFACE_MODES]), {
    areaLabel: 'Unit order that asks for a tile, like Airlift',
    helpColumn: 'Help',
    textColumns: [{ column: 'DisabledHelp', label: 'New help when it cannot be used', hint: 'Shown in its tooltip when the button cannot be used.' }],
    textWords: ACTION_TEXT_WORDS,
    columns: ['Description', 'Help', 'DisabledHelp', ...KEY_COLUMNS, 'OrderPriority', 'Visible', 'CursorType', 'IconAtlas', 'IconIndex'],
  }),
  info('control', 'Keyboard control', 'keyboard control', 'Controls', flatGroup('Keyboard controls', [...CONTROLS]), {
    areaLabel: 'Keyboard control, like End turn',
    helpColumn: 'Help',
    textColumns: [{ column: 'DisabledHelp', label: `New help when it cannot be used ${WORDS.noEffectTag}`, hint: CONTROL_WORDS_UNSEEN }],
    textWords: CONTROL_TEXT_WORDS,
    columns: ['Description', 'Help', 'DisabledHelp', ...KEY_COLUMNS],
  }),
  info('replayGraph', 'Replay graph', 'replay graph', 'ReplayDataSets', flatGroup('Replay graphs', [...REPLAY_GRAPHS]), {
    areaLabel: 'Replay graph of the end-of-game replay',
    helpColumn: null,
    textWords: { name: { label: 'New name', hint: 'The graph’s name in the replay’s list of graphs. What it counts is fixed in the game’s code.', said: 'renamed to' } },
    columns: ['Description'],
  }),
  // The game's 43 civilizations (docs/reference/game-code/civilization-starts.md, Parts 1 and 2).
  // Barbarians and CIVILIZATION_MINOR (the one civilization every city-state plays as) are not offered: neither is a
  // civilization a player picks, the minor one's lists apply to every city-state at once, and a city-state's own are
  // changed under "City-state".
  info('civilization', 'Civilization', 'civilization', 'Civilizations', civilizationGroups(), {
    areaLabel: 'Civilization',
    requiresPackage: (t) => civPackage.get(t) ?? null,
    // The short name ("America") is the name; the full name ("American Empire"), adjective and Dawn of Man words are text of their own.
    textColumn: 'ShortDescription',
    helpColumn: null,
    textColumns: [
      { column: 'Description', hint: 'For example “American Empire”, without “The”: the game’s sentences add it.\nIt is the formal name shown at game setup and in diplomacy.' },
      { column: 'Adjective', hint: 'Used before nouns, for example “American” in “American units”.' },
      { column: 'DawnOfManQuote', long: true, hint: 'The speech shown when a game starts. The game’s own voice recording still plays with the old words.' },
      // A page of its own (CivilopediaScreen.lua 3959-3990 reads <tag>_HEADING_n and _TEXT_n).
      {
        column: 'CivilopediaTag',
        label: 'New Civilopedia history',
        hint: 'Shown under one heading, History; the game’s own sections go. An empty line starts a paragraph.',
        long: true,
        page: { heading: 'History' },
      },
    ],
    columnSets: [
      {
        field: 'cityLook',
        tab: 'basics',
        columns: ['ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix'],
        options: CITY_LOOK_OPTIONS,
      },
      // Whether players and computer players may play it, both columns together (Playable alone off breaks its
      // spies: CvEspionageClasses.cpp 117-120, while a computer player playing it would use them, 950; other-settings.md).
      // Both off removes a game civilization from play. Its one error on a mix is validateTweak's, with this reason.
      {
        field: 'playable',
        mixWhy: 'the two settings go together, as the game sets up spies only for a civilization people may pick, so one that only computer players may play has none, which the game was not made for',
        tab: 'basics',
        columns: ['Playable', 'AIPlayable'],
        options: [
          { value: 'yes', label: 'Yes: players and computer players can play it', values: { Playable: 1, AIPlayable: 1 } },
          { value: 'no', label: 'No: left out of every game', values: { Playable: 0, AIPlayable: 0 } },
        ],
      },
    ],
    columns: ['DefaultPlayerColor', 'ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix', 'Playable', 'AIPlayable', 'SoundtrackTag'],
    // Its effects during play (core/gameplay.ts): the part of its own a change to a game civilization adds.
    changeHooks: [{ tab: 'basics', id: 'tweak.gameplay', keys: ['ext.gameplayRules'] }],
  }),
  // The game's road and railroad, changeable but never new: the game draws no third route on the
  // map (docs/reference/game-code/religions-great-works-routes.md, Part 8). Their rank (Value) and the railroad bonus (Industrial) are hidden.
  info('route', 'Road or railroad', 'road or railroad', 'Routes', flatGroup('Roads and railroads', DB_ROUTES.map((r) => ({ value: r.type, label: r.label }))), {
    areaLabel: 'Road or railroad',
    helpColumn: null,
    // Its encyclopedia page's words (CivilopediaScreen.lua 4910).
    textColumns: [{ ...PEDIA_TEXT, label: 'Civilopedia page text' }],
    columns: ['Description', 'Civilopedia', 'Movement', 'FlatMovement', 'GoldMaintenance', 'AdvancedStartCost'],
  }),
  // Wealth and Research, the city focuses a new one is based on (Part 9). The World Congress
  // projects' three are changed too, but no new focus is based on one (processNewGroups).
  info('process', 'City focus', 'city focus', 'Processes', processGroups(), {
    areaLabel: 'City focus, like Wealth or Research',
    newGroups: processNewGroups(),
    notBasisWhy: leagueProcessWhy,
    columns: ['Description', 'Help', 'TechPrereq'],
  }),
  // docs/reference/game-code/ruins-victories-congress.md Part A: a game unit type's name, the only
  // setting the table has besides its identity. What its units can take is the list "Promotions it can take".
  info('unitCombat', 'Combat type', 'combat type', 'UnitCombatInfos', flatGroup('Combat types', DB_UNIT_COMBATS.map((u) => ({ value: u.type, label: u.label }))), {
    areaLabel: 'Combat type, like Melee or Mounted',
    helpColumn: null,
    columns: ['Description'],
  }),
  // Part B: the 20 rewards. Its name is the Shoshone's choice line (ChooseDescription); its
  // Description is what the ruin says when found, the change's "new description".
  info('goodyHut', 'Ancient ruin reward', 'ancient ruin reward', 'GoodyHuts', goodyHutGroups(), {
    areaLabel: 'Ancient ruin reward',
    textColumn: 'ChooseDescription',
    helpColumn: 'Description',
    textWords: {
      name: { label: 'New reward name', hint: 'Shown when the Shoshone choose their reward from a ruin.', said: 'renamed to' },
      help: {
        label: 'What the ruin says',
        hint: 'The message when a unit finds it.\nThe game puts the amount in it only for its own gold, culture and the two faith rewards; any other reward’s words should say the amount.',
        said: 'new message',
      },
    },
  }),
  // Part C: where a new random map places each of the 17 natural wonders. Read only by the map
  // scripts, never by the game's code; no new rows (a new natural wonder needs a feature with art of its own).
  info('naturalWonder', 'Where a natural wonder is placed', 'natural wonder', 'Natural_Wonder_Placement', naturalWonderGroups(), {
    areaLabel: 'Natural wonder placement on a new map',
    keyColumn: 'NaturalWonderType',
    note: NATURAL_WONDER_NOTE,
    textColumn: null,
    helpColumn: null,
    columns: editableColumns('Natural_Wonder_Placement').filter((c) => c !== 'NaturalWonderType'),
  }),
  // docs/reference/game-code/setup-lists-and-strategies.md, "How the computer plays": how the computer players behave.
  // Every row is code (its name is its test or routine), so these change the game's rows and never add one; a leaning of
  // every computer player of this mod's own is a new item (aiLeanings.ts).
  ...(['economicStrategy', 'militaryStrategy', 'cityStrategy'] as const).map((area) =>
    info(area, STRATEGY_AREA_WORDS[area].label, STRATEGY_AREA_WORDS[area].noun, STRATEGY_AREAS[area].table, strategyGroups(area), {
      areaLabel: STRATEGY_AREA_WORDS[area].areaLabel,
      textColumn: null,
      helpColumn: null,
      note: (key: string) => strategyNote(area, key),
      noteTab: STRATEGY_TABS.when,
      textColumns: [ADVICE_TEXT],
      // Some ship with an expansion (the trade-route and Great Work strategies with Brave New World).
      requiresPackage: (t: string) => DB_TYPE_PACKAGES[t] ?? null,
      rowWords: (key: string) => `the ${STRATEGY_AREA_WORDS[area].noun} “${STRATEGY_AREAS[area].words[key as keyof (typeof STRATEGY_AREAS)[typeof area]['words']]?.label ?? key}”`,
    })
  ),
  info('grandStrategy', 'Victory plan of computer players', 'victory plan', 'AIGrandStrategies', flatGroup('Victory plans', Object.entries(GRAND_STRATEGY_LABELS).map(([value, label]) => ({ value, label }))), {
    areaLabel: 'Victory plan of computer players, like culture',
    requiresPackage: (t) => DB_TYPE_PACKAGES[t] ?? null,
    textColumn: null,
    helpColumn: null,
    note: GRAND_STRATEGY_NOTE,
    columns: [],
    rowWords: (key) => `the computer players’ victory plan “${GRAND_STRATEGY_LABELS[key] ?? key}”`,
  }),
  info('citySpecialization', 'City role of computer players', 'city role', 'CitySpecializations', flatGroup('City roles', labelled('CitySpecializations', CITY_SPECIALIZATION_LABELS)), {
    areaLabel: 'City role of computer players, like science',
    requiresPackage: (t) => DB_TYPE_PACKAGES[t] ?? null,
    textColumn: null,
    helpColumn: null,
    note: CITY_SPECIALIZATION_NOTE,
    rowWords: (key) => `the computer players’ city role “${CITY_SPECIALIZATION_LABELS[key] ?? key}”`,
  }),
  info('movementRate', 'Unit movement animation', 'movement animation', 'MovementRates',
    DB_MOVE_RATES.map(({ type, label }) => ({
      label,
      options: Array.from({ length: 12 }, (_, i) => ({ value: `${type}__${i + 1}`, label: `${label}, ${i + 1} ${i ? 'tiles' : 'tile'}` })),
    })), {
      textColumn: null,
      helpColumn: null,
      keyColumns: ['Type', 'NumHexes'],
      areaLabel: 'Unit movement animation',
      columns: editableColumns('MovementRates').filter((c) => c !== 'NumHexes'),
      note: `This changes how units look as they move. It applies to every unit using this animation over the chosen distance. Movement points stay the same.\nA unit’s “Movement animation” picks its style. ${moveRateUsers()}`,
    }),
  info('tacticalMove', 'Battle move of computer players', 'battle move', 'TacticalMoves', tacticalMoveGroups(), {
    areaLabel: 'Battle move of computer players',
    requiresPackage: (t) => DB_TYPE_PACKAGES[t] ?? null,
    textColumn: null,
    helpColumn: null,
    note: TACTICAL_MOVE_NOTE,
    rowWords: (key) => `the computer players’ battle move “${TACTICAL_MOVE_LABELS[key] ?? key}”`,
  }),
  info('formation', 'Army of computer players', 'army', 'MultiUnitFormations', flatGroup('Armies', labelled('MultiUnitFormations', FORMATION_LABELS)), {
    areaLabel: 'Army of computer players, for an attack or escort',
    requiresPackage: (t) => DB_TYPE_PACKAGES[t] ?? null,
    textColumn: null,
    helpColumn: null,
    note: FORMATION_NOTE,
    rowWords: (key) => `the computer players’ army “${FORMATION_LABELS[key] ?? key}”`,
  }),
  info('specialUnit', 'Kind of carried unit', 'kind of carried unit', 'SpecialUnits', flatGroup('Kinds of carried unit', DB_SPECIAL_UNITS.map((u) => ({ value: u.type, label: u.label }))), {
    areaLabel: 'Kind of carried unit, like aircraft or missiles',
    requiresPackage: (t) => DB_TYPE_PACKAGES[t] ?? null,
    textColumn: null,
    helpColumn: null,
    rowWords: (key) => `the kind of carried unit “${DB_SPECIAL_UNITS.find((u) => u.type === key)?.label ?? key}”`,
  }),
  // The six yields are fixed in the game
  // code, about 315 arrays sized to six (docs/reference/game-code/setup-lists-and-strategies.md 14.1).
  info('yield', 'Yield', 'yield', 'Yields', flatGroup('Yields', fixedRows('Yields')), {
    areaLabel: 'Yield, like food on lakes or hills',
    helpColumn: null,
    columns: [
      'Description', 'HillsChange', 'MountainChange', 'LakeChange', 'CityChange', 'PopulationChangeOffset', 'PopulationChangeDivisor', 'MinCity', 'GoldenAgeYield',
      'GoldenAgeYieldThreshold', 'GoldenAgeYieldMod',
    ],
  }),
  // The unit panel's buttons and their words (Missions, Automates); what each does is code, so
  // never new ones (setup-lists-and-strategies.md 14.11).
  info('unitAction', 'Unit action button', 'unit action', 'Missions', flatGroup('Buttons on the unit panel', fixedRows('Missions')), {
    areaLabel: 'Unit action button, like Fortify',
    helpColumn: 'Help',
    textColumns: [{ column: 'DisabledHelp', label: 'New help when it cannot be used', hint: 'Shown in its tooltip, in warning colour, when the unit cannot do it now.' }],
    textWords: UNIT_ACTION_TEXT_WORDS,
    // Its key and button picture as the unit commands have them (the same KEYS and BUTTON_PICTURES).
    columns: ['Description', 'Help', 'DisabledHelp', ...KEY_COLUMNS, 'Visible', 'OrderPriority', 'Sound', 'IconAtlas', 'IconIndex'],
  }),
  info('automation', 'Automation button', 'automation button', 'Automates', flatGroup('Automation buttons', fixedRows('Automates')), {
    areaLabel: 'Unit automation button, like Explore',
    helpColumn: 'Help',
    textColumns: [{ column: 'DisabledHelp', label: 'New help when it cannot be used', hint: 'Shown in its tooltip, in warning colour, when the unit cannot do it now.' }],
    textWords: ACTION_TEXT_WORDS,
    // Whether the game asks before it starts (CvInfos.cpp 1157-1163; CvGame.cpp 3119-3123).
    columns: ['Description', 'Help', 'DisabledHelp', ...KEY_COLUMNS, 'Visible', 'OrderPriority', 'ConfirmCommand', 'IconAtlas', 'IconIndex'],
  }),
  // The game's six map sizes, changeable but never new: a seventh breaks map generation
  // (AssignStartingPlots.lua 6066-6067; setup-lists-and-strategies.md 15.1).
  info('worldSize', 'Map size', 'map size', 'Worlds', flatGroup('Map sizes', fixedRows('Worlds')), {
    areaLabel: 'Map size, like Standard or Huge',
    statsHeading: 'At game setup',
    textWords: { help: { label: 'New description', hint: 'Shown as the map size’s tooltip at game setup. The game’s own words stay unless you write new ones here.', said: 'new description' } },
    columns: [
      'Description', 'Help', 'DefaultPlayers', 'DefaultMinorCivs', 'MaxActiveReligions', 'ResearchPercent', 'NumCitiesUnhappinessPercent', 'NumCitiesPolicyCostMod',
      'NumCitiesTechCostMod', 'FogTilesPerBarbarianCamp', 'GridWidth', 'GridHeight', 'FeatureGrainChange', 'TargetNumCities', 'EstimatedNumCities',
      'BuildingClassPrereqModifier', 'MaxConscriptModifier',
    ],
  }),
  // The game options at setup, changeable but never new: an option is a name its code tests
  // (CvEnums.h 1061-1102; setup-lists-and-strategies.md 15.4).
  info('gameOption', 'Game option', 'game option', 'GameOptions', gameOptionGroups(), {
    areaLabel: 'Game option, like No Barbarians',
    textWords: { help: { label: 'New description', hint: 'Shown as the option’s tooltip at game setup. The game’s own words stay unless you write new ones here.', said: 'new description' } },
    columns: ['Description', 'Help', 'Visible', 'Default', 'SupportsSinglePlayer', 'SupportsMultiplayer'],
  }),
  // Timed turns in multiplayer. CvPreGame.cpp 1931 names timer 4, but the numbers come from
  // setTurnTimer, which the engine calls (not in the sources read): unconfirmed until game test G311 passes, which also
  // finds the row used.
  info('turnTimer', 'Turn timer', 'turn timer', 'TurnTimers', flatGroup('Turn timer', fixedRows('TurnTimers')), {
    areaLabel: 'Multiplayer turn timer',
    textColumn: null,
    helpColumn: null,
    columns: ['BaseTime', 'CityResource', 'UnitResource'],
  }),
  // The months' names in dates; their number is the length of the game's year, so never new
  // ones (CvGameCoreUtils.cpp 889-911; setup-lists-and-strategies.md 15.3).
  info('month', 'Month', 'month', 'Months', flatGroup('Months', fixedRows('Months')), {
    areaLabel: 'Month name in dates',
    helpColumn: null,
    columns: ['Description'],
  }),
  // The encyclopedia's lake and river pages (FakeFeatures; setup-lists-and-strategies.md 15.6).
  info('lakeRiver', 'Lake or river page', 'Civilopedia page', 'FakeFeatures', flatGroup('Civilopedia pages', fixedRows('FakeFeatures')), {
    areaLabel: 'Civilopedia page of lakes or rivers',
    helpColumn: null,
    textColumns: [{ ...PEDIA_TEXT, label: 'Civilopedia page text' }],
    columns: ['Description', 'Civilopedia'],
  }),
  // docs/reference/game-code/ruins-victories-congress.md, Parts E-I: victories and the World Congress,
  // each changeable and new (a cloned kind). A victory's three lists are on it (changeListPlacement.ts).
  info('victory', 'Victory', 'victory', 'Victories', flatGroup('Victories', DB_VICTORIES.map((v) => ({ value: v.type, label: v.label }))), {
    areaLabel: 'Victory',
    helpColumn: null,
    groupsFirst: ['conditions'],
    textColumns: [{ column: 'VictoryStatement', hint: 'For a game won this way, for example “Science Victory!”.\nThe Hall of Fame and the leaderboard show it.' }],
    columns: [
      'Description', 'VictoryStatement', 'WinsGame', 'Conquest', 'DiploVote', 'Influential', 'EndScore', 'TargetScore', 'FindAllNaturalWonders',
      'PopulationPercentLead', 'LandPercent', 'MinLandPercent', 'VictoryBackground', 'Audio',
    ],
  }),
  info('resolution', 'World Congress resolution', 'resolution', 'Resolutions', flatGroup('Resolutions', DB_RESOLUTIONS.map((r) => ({ value: r.type, label: r.label }))), {
    areaLabel: 'World Congress resolution',
    newGroups: resolutionNewGroups(),
    notBasisWhy: resolutionWhy,
  }),
  info('leagueSession', 'World Congress special session', 'special session', 'LeagueSpecialSessions', flatGroup('Special sessions', DB_LEAGUE_SESSIONS.map((r) => ({ value: r.type, label: r.label }))), {
    areaLabel: 'World Congress special session',
    textWords: { help: { label: 'New announcement', hint: `Shown when the session opens, under its name.\n${SESSION_FOUNDING_WORDS}`, said: 'new announcement' } },
  }),
  info('leagueName', 'World Congress name', 'World Congress name', 'LeagueNames', flatGroup('Names', DB_LEAGUE_NAMES.map((r) => ({ value: r.type, label: r.label }))), {
    areaLabel: 'World Congress name',
    textColumn: 'NameKey',
    nameHint:
      'Write [number] for the count of sessions and [city] for the host’s capital.\nThe count is of the sessions the host has held in a row (“1st”, “2nd”…). Each time the host changes, the game draws one of its names at random (three in the game, and this mod’s). Empty: the game’s.',
    helpColumn: null,
    columns: ['NameKey'],
  }),
  info('leagueProject', 'World Congress project', 'World Congress project', 'LeagueProjects', flatGroup('World Congress projects', DB_LEAGUE_PROJECTS.map((r) => ({ value: r.type, label: r.label }))), {
    areaLabel: 'World Congress project, like the World’s Fair',
  }),
  info('leagueReward', 'World Congress project reward', 'project reward', 'LeagueProjectRewards', flatGroup('Rewards', DB_LEAGUE_REWARDS.map((r) => ({ value: r.type, label: r.label }))), {
    areaLabel: 'World Congress project reward',
  }),
  // Left-out tables (./leftOutTables.ts; docs/reference/game-code/other-settings.md "Left-out tables"): rows the
  // screens find by name, so changed (their pictures and words) but never new, renamed or removed.
  info('greatWorkSlot', 'Great Work slot', 'Great Work slot', 'GreatWorkSlots', flatGroup('Great Work slots', [...SLOT_ROWS]), {
    areaLabel: 'Great Work slot, its pictures and tooltips',
    searchWords: 'museum amphitheater amphitheatre opera house art music writing',
    textColumn: null,
    helpColumn: null,
    note: SLOT_NOTE,
    textColumns: [
      {
        column: 'SlotsToolTipText',
        label: 'Line in a building’s tooltip',
        hint: 'The line a building with slots of this kind adds to its tooltip.\nWrite [number] where the number of slots goes, for example “Great Work of Art slots: [number]”.',
        blanks: SLOT_COUNT_BLANK,
      },
      { column: 'EmptyToolTipText', label: 'Tooltip of an empty slot', hint: 'Shown when the pointer is over an empty slot, on the city screen and in the Civilopedia.\nA filled slot shows the Great Work’s own tooltip.' },
    ],
    columns: ['SlotsToolTipText', 'EmptyToolTipText', 'FilledIcon', 'EmptyIcon'],
    rowWords: (key) => `the game’s ${(SLOT_ROWS.find((r) => r.value === key)?.label ?? key).toLowerCase()}`,
  }),
  info('cityStateKind', 'Kind of city-state', 'kind of city-state', 'MinorCivTraits', flatGroup('Kinds of city-state', CITY_STATE_KINDS.map((k) => ({ value: k.type, label: k.label }))), {
    areaLabel: 'Kind of city-state, like Maritime: its pictures and heading',
    searchWords: 'symbol banner icon maritime mercantile militaristic cultured religious',
    helpColumn: null,
    note: KIND_NOTE,
    textWords: {
      name: {
        label: 'New heading',
        hint: 'In the Civilopedia’s list of city-states, for example “Maritime City-States”.',
        said: 'new heading',
      },
    },
    columns: ['Description', 'TraitIcon', 'TraitTitleIcon', 'BackgroundImage'],
    rowWords: (key) => `the ${CITY_STATE_KINDS.find((k) => k.type === key)?.label ?? key} kind of city-state`,
  }),
  info('cityStateStatus', 'Influence level with a city-state', 'influence level', 'MinorCivTraits_Status', flatGroup('Influence levels', [...STATUS_ROWS]), {
    areaLabel: 'Influence level with city-states, like Friends: its colours and marker',
    textColumn: null,
    helpColumn: null,
    note: STATUS_NOTE,
    columns: ['StatusIcon', 'PositiveStatusMeter', 'NegativeStatusMeter', 'StatusMeterIconAtlasIndex'],
    rowWords: (key) => `the influence level “${STATUS_ROWS.find((r) => r.value === key)?.label ?? key}”`,
  }),
  // The rules the game writes itself after every mod has loaded, each the number of a row of
  // another table (PostDefines; CvDllDatabaseUtility.cpp 192-234). A change points one at another row of that table, the
  // game's or this mod's: keyed by the rule's name, its one box the row (`Key`), whose choices the row's table gives.
  info('postDefine', 'Rule the game sets after loading', 'rule the game sets after loading', 'PostDefines', postDefineGroups(), {
    areaLabel: POST_DEFINE_AREA_LABEL,
    keyColumn: 'Name',
    textColumn: null,
    helpColumn: null,
    columns: ['Key'],
    boxHooks: { Key: 'postDefine.key' },
    rowWords: (key) => `the rule “${POST_DEFINE_BY_NAME.get(key)?.label ?? key}”`,
  }),
  // Global rules are special: the "row" is a Name/Value pair per change, so
  // there is no single targetType, no rename, and the picker feeds `columns`.
  info('defines', 'Game rules', 'game rule', 'Defines', defineGroups(), {
    keyColumn: 'Name',
    textColumn: null,
    helpColumn: null,
    columns: [],
  }),
];

/**
 * The component kind whose editor words this area's boxes and lists (fieldLabels.ts), so a change to the game's
 * own shows the same words as a new one of that kind: one map for the change editor and its generator.
 */
export const AREA_KIND: Partial<Record<TweakTarget, ComponentKind>> = {
  unit: 'unit',
  building: 'building',
  improvement: 'improvement',
  resource: 'resource',
  technology: 'technology',
  policy: 'policy',
  belief: 'belief',
  promotion: 'promotion',
  project: 'project',
  cityState: 'cityState',
  process: 'process',
  concept: 'concept',
  victory: 'victory',
  resolution: 'resolution',
  leagueSession: 'leagueSession',
  leagueName: 'leagueName',
  leagueProject: 'leagueProject',
  leagueReward: 'leagueReward',
  trait: 'civilization',
  leader: 'civilization',
  civilization: 'civilization',
  era: 'era',
  gameSpeed: 'gameSpeed',
  handicap: 'handicap',
  unitCombat: 'unitCombat',
  goodyHut: 'goodyHut',
};

const TWEAK_TARGET_BY_KEY = new Map(TWEAK_TARGETS.map((t) => [t.target, t]));

/**
 * Whether a game row is one a new item of `kind` may not be based on (a World Congress project's city focus for a new
 * city focus; World Leader or Choose Host for a new resolution): a row a change may edit, outside the area's `newTypes`.
 */
export function notABasis(kind: ComponentKind, type: string | undefined): boolean {
  if (!type) return false;
  const info = TWEAK_TARGET_BY_KEY.get(kind as TweakTarget);
  return !!info?.newTypes && info.types.has(type) && !info.newTypes.has(type);
}

/** The key of a change's stray lists (rows of tables its area does not write): validation names it, the change editor draws it with Remove. */
export const STRAY_LISTS_FIELD = 'strayLists';

/** The tables a change holds rows of that its area does not write (a hand edit, or rows of the area it pointed at before). */
export function strayListTables(c: { area: TweakTarget; lists?: Readonly<Record<string, unknown>> | undefined }, otherMods?: ReadonlySet<string>): string[] {
  // The global rules write no list: every row there is stray. Another mod's table that hangs on the row is not
  // (`otherMods`, core/otherModItems.ts: its "From <mod>" tab draws it).
  const allowed = new Set(c.area === 'defines' ? [] : tweakTargetInfo(c.area).childTables.map((t) => t.table));
  return Object.entries(c.lists ?? {}).filter(([table, edit]) => !!edit && !allowed.has(table) && !otherMods?.has(table)).map(([table]) => table);
}

export function tweakTargetInfo(target: TweakTarget): TweakTargetInfo {
  const found = TWEAK_TARGET_BY_KEY.get(target);
  if (!found) throw new Error(`unknown tweak target ${target}`);
  return found;
}

/** Label of a tweaked row, for explain text and the sidebar. */
export function tweakRowLabel(target: TweakTarget, type: string): string {
  return rowOption(target, type)?.label ?? type;
}

/** A game row's own name in sentences ("the game’s Rome"): its picker label without what tells it apart there (OptionGroup `name`). */
export function tweakRowName(target: TweakTarget, type: string): string {
  const found = rowOption(target, type);
  return found?.name ?? found?.label ?? type;
}

function rowOption(target: TweakTarget, type: string) {
  return tweakTargetInfo(target)
    .groups.flatMap((g) => g.options)
    .find((o) => o.value === type);
}

/**
 * The name of the one change the Game rules page writes new rules into; "Rule changes" is its name in
 * older projects, so a project from then keeps writing there. Another global rules change (one named for what it is
 * for, such as "Seafaring World") keeps the rules it holds but is never handed a new one silently.
 */
export const GAME_RULES_CHANGE = 'Game rules';
export const GAME_RULES_CHANGE_NAMES: readonly string[] = [GAME_RULES_CHANGE, 'Rule changes'];

/** The name a tweak gets for its row, until the user names it: "Warrior changes", "Game rules". */
export function autoTweakName(target: TweakTarget, targetType: string): string {
  if (target === 'defines') return GAME_RULES_CHANGE;
  return `${tweakRowName(target, targetType)} changes`;
}

/** Whether a change's name is one 5CAM gave it for its row, in this version or an earlier one, and so not its author's. */
export function isAutoTweakName(target: TweakTarget, targetType: string, name: string): boolean {
  if (target === 'defines') return GAME_RULES_CHANGE_NAMES.includes(name);
  const former = FORMER_CHANGE_NAMES[target];
  return name === autoTweakName(target, targetType) || (!!former && Object.hasOwn(former, targetType) && former[targetType]!.includes(name));
}

/** A common rule's spec (label, heading, scale), or undefined for any other rule. */
export function commonDefine(name: string): (typeof COMMON_DEFINES)[number] | undefined {
  return COMMON_DEFINES.find((d) => d.name === name);
}

const extraCache = new Map<TweakTarget, ColumnGroup[]>();

/**
 * A box of a change area's own groups, with its column's words from the one word source (tableFields
 * `columnWords`): the same label, hint and limits as the column's box on a new item. Throws when the
 * column has no words of that kind, so a box placed without words fails at load.
 */
function wordsBox(table: string, column: string, box: 'number'): ColumnNumberSpec;
function wordsBox(table: string, column: string, box: 'flag'): ColumnFlagSpec;
function wordsBox(table: string, column: string, box: 'text'): ColumnTextSpec;
function wordsBox(table: string, column: string, box: 'number' | 'flag' | 'text'): ColumnNumberSpec | ColumnFlagSpec | ColumnTextSpec {
  const found = columnWords(table, column);
  const ok = found && (found.box === box || (box === 'text' && found.box === 'select'));
  if (!found || !ok) throw new Error(`tweaks.ts: ${table}.${column} has no ${box} words in the one word source (tableFields columnWords).`);
  return found.spec as ColumnNumberSpec | ColumnFlagSpec | ColumnTextSpec;
}
const nums = (table: string, columns: string[]): ColumnNumberSpec[] => columns.map((c) => wordsBox(table, c, 'number'));
const flagsOf = (table: string, columns: string[]): ColumnFlagSpec[] => columns.map((c) => wordsBox(table, c, 'flag'));
/** A picker or text box; `choices` when the picker's options are the area's (its words hold none). */
const textOf = (table: string, column: string, choices?: ColumnChoices): ColumnTextSpec => ({ ...wordsBox(table, column, 'text'), ...(choices ? { choices } : {}) });

/**
 * The boxes of the columns a new item's editor edits with controls of its
 * own (its table's `featured` columns), which a tweak has no other way to show:
 * techs as pickers, placement rules as Yes/No, slots as numbers; and the boxes
 * of the tables only a change edits. Here is where each sits (its group, tab
 * and fold); its words are the column's own, from the one word source. Each
 * group names the goal tab it belongs on (the same tab the component editor
 * shows it on). Managed, hidden, stat and name columns are not here.
 */
/** An area's name for a heading: without the example or remark that helps to choose it ("Yield, like food on lakes or hills"). */
export const areaKindName = (target: TweakTarget): string => tweakTargetInfo(target).areaLabel.split(/, |: /)[0]!;

export function tweakExtraGroups(target: TweakTarget): ColumnGroup[] {
  const cached = extraCache.get(target);
  if (cached) return cached;
  let groups: ColumnGroup[] = [];
  if (target === 'unit') {
    groups = [{ id: 'tweak-tech', label: 'Technology', tab: 'basics', fold: 'open', texts: [textOf('Units', 'PrereqTech'), textOf('Units', 'ObsoleteTech')] }];
  } else if (target === 'technology') {
    // Its square in the tree, checked as a new technology's is (validate/otherSettingsRules.ts technology.place).
    groups = [{ id: 'tweak-tech-place', label: 'Place in the tree', tab: 'basics', fold: 'whenSet', numbers: nums('Technologies', ['GridX', 'GridY']) }];
  } else if (target === 'building') {
    const B = 'Buildings';
    const freeBuilding = textOf(B, 'FreeBuilding');
    groups = [
      { id: 'tweak-tech', label: 'Technology', tab: 'basics', fold: 'open', texts: [textOf(B, 'PrereqTech')] },
      {
        id: 'tweak-slots',
        label: 'Specialists and Great Works',
        tab: 'gives',
        numbers: nums(B, ['SpecialistCount', 'GreatWorkCount']),
        texts: [textOf(B, 'SpecialistType'), textOf(B, 'GreatWorkSlotType'), textOf(B, 'EnhancedYieldTech')],
      },
      { id: 'tweak-free-building', label: freeBuilding.label, tab: 'empire', texts: [freeBuilding] },
      {
        id: 'tweak-placement',
        label: fieldLabel('building', 'placementRules')?.label ?? 'Placement requirements',
        tab: 'where',
        flags: flagsOf(B, [...BUILDING_PLACEMENTS.map((p) => p.column), ...PLACEMENT_COLUMN_FLAGS.map((p) => p.column)]),
        flagsHeading: 'Where the city must be',
      },
    ];
  } else if (target === 'improvement') {
    const I = 'Improvements';
    groups = [
      { id: 'tweak-hills', label: 'Where it can be built', tab: 'build', flags: flagsOf(I, ['HillsMakesValid']), flagsHeading: 'Terrain' },
      { id: 'tweak-civ', label: 'Only one civilization can build it', tab: 'rules', first: ['flags'], flags: flagsOf(I, ['SpecificCivRequired']), texts: [textOf(I, 'CivilizationType')] },
    ];
  } else if (target === 'resource') {
    groups = [
      { id: 'tweak-class', label: 'Kind of resource', tab: 'basics', fold: 'open', texts: [textOf('Resources', 'ResourceClassType')] },
      { id: 'tweak-latitude', label: 'Latitude band', tab: 'where', numbers: nums('Resources', ['MinLatitude', 'MaxLatitude']) },
    ];
  } else if (target === 'terrain') {
    // docs/reference/game-code/terrain-and-specialists.md T1-T7.
    const T = 'Terrains';
    groups = [
      { id: 'tweak-terrain-moving', label: 'Moving and fighting on it', tab: 'basics', fold: 'open', numbers: nums(T, ['Movement', 'Defense']), flags: flagsOf(T, ['Impassable']), flagsHeading: 'Passing' },
      {
        id: 'tweak-terrain-cities',
        label: 'Cities and building',
        tab: 'basics',
        numbers: nums(T, ['BuildModifier', 'InfluenceCost']),
        flags: flagsOf(T, ['Found', 'FoundCoast', 'FoundFreshWater']),
        flagsHeading: 'Founding cities',
      },
      { id: 'tweak-terrain-sight', label: 'Sight', tab: 'basics', numbers: nums(T, ['SeeFrom', 'SeeThrough']) },
    ];
  } else if (target === 'feature') {
    // terrain-and-specialists.md F3-F19. Moves, defence and happiness are stat boxes (civ5data.ts).
    const F = 'Features';
    groups = [
      {
        id: 'tweak-feature-tile',
        label: 'The tile it is on',
        tab: 'basics',
        fold: 'open',
        numbers: nums(F, ['SeeThrough', 'InfluenceCost', 'TurnDamage']),
        flags: flagsOf(F, ['Impassable', 'YieldNotAdditive', 'Rough', 'NoImprovement', 'NoCity', 'AddsFreshWater', 'NukeImmune']),
        flagsHeading: 'Rules for the tile',
      },
      {
        id: 'tweak-feature-wonder',
        label: 'Natural wonder',
        tab: 'basics',
        numbers: nums(F, ['FirstFinderGold']),
        texts: [textOf(F, 'AdjacentUnitFreePromotion')],
        flags: flagsOf(F, ['NaturalWonder']),
        flagsHeading: 'Natural wonder',
      },
      {
        id: 'tweak-feature-map',
        label: 'Where a new map places it',
        tab: 'where',
        flags: flagsOf(F, ['NoCoast', 'NoRiver', 'NoAdjacent', 'RequiresFlatlands', 'RequiresRiver']),
        flagsHeading: 'Placing it on a new map',
        numbers: nums(F, ['StartingLocationWeight', 'AdvancedStartRemoveCost']),
      },
    ];
  } else if (target === 'specialist') {
    // terrain-and-specialists.md S1-S4. Points and culture are stat boxes (civ5data.ts).
    groups = [
      {
        id: 'tweak-specialist',
        label: 'Great Person and training',
        tab: 'basics',
        fold: 'open',
        texts: [textOf('Specialists', 'GreatPeopleUnitClass', GREAT_PERSON_CLASSES)],
        numbers: nums('Specialists', ['Experience']),
      },
    ];
  } else if (target === 'command' || target === 'interfaceMode' || target === 'control' || target === 'unitAction' || target === 'automation') {
    // encyclopedia-and-screens.md Part 5: its key, then (a button) its place and when it shows. The unit
    // panel's action and automation buttons take the same keys and button.
    const T = { command: 'Commands', interfaceMode: 'InterfaceModes', control: 'Controls', unitAction: 'Missions', automation: 'Automates' }[target];
    groups = [
      ...keyGroups(T),
      ...(target === 'control'
        ? []
        : [
            {
              id: 'tweak-button',
              label: 'Its button',
              tab: 'basics',
              fold: 'open' as const,
              numbers: nums(T, ['OrderPriority']),
              flags: flagsOf(T, target === 'command' ? ['Visible', 'ConfirmCommand', 'All'] : target === 'unitAction' ? ['Visible', 'Sound'] : target === 'automation' ? ['Visible', 'ConfirmCommand'] : ['Visible']),
              ...(target === 'interfaceMode' ? { texts: [textOf(T, 'CursorType', { options: [...CURSORS] })] } : {}),
            },
          ]),
    ];
  } else if (target === 'civilization') {
    // Its colours, as one of the game's civilizations' pairs (a new civilization makes its own).
    groups = [
      { id: 'tweak-civ-colour', label: 'Colours', tab: 'basics', fold: 'open', texts: [textOf('Civilizations', 'DefaultPlayerColor', CIVILIZATION_COLOURS)] },
      { id: 'tweak-civ-music', label: 'Sound', tab: 'basics', fold: 'open', texts: [textOf('Civilizations', 'SoundtrackTag')] },
    ];
  } else if (target === 'greatWorkSlot') {
    // The slot's pictures, read by the slot's name on every screen that draws one (CityView.lua 363-365).
    // The game's pick first, then a picture of one's own (editorLayout.ts CHANGE_PICTURE_FOLDS puts it in this fold).
    groups = [{ id: 'tweak-slot-pictures', label: 'Pictures', tab: 'basics', fold: 'open', texts: [textOf('GreatWorkSlots', 'FilledIcon'), textOf('GreatWorkSlots', 'EmptyIcon')] }];
  } else if (target === 'cityStateKind') {
    // The kind's three pictures, read through the city-state's kind (CityBannerManager.lua 511; CityStateDiploPopup.lua 188-202).
    groups = [{ id: 'tweak-kind-pictures', label: 'Pictures', tab: 'basics', fold: 'open', texts: [textOf('MinorCivTraits', 'TraitIcon'), textOf('MinorCivTraits', 'TraitTitleIcon'), textOf('MinorCivTraits', 'BackgroundImage')] }];
  } else if (target === 'cityStateStatus') {
    // The backdrop and marker of every level, and the bar of the side the level fills (CityStateStatusHelper.lua 101-147).
    // The game's picks first, then a picture of one's own (editorLayout.ts CHANGE_PICTURE_FOLDS); the side a level leaves
    // empty is drawn only while a hand edit set it, with Remove (tableFields.ts groupFolds).
    groups = [
      { id: 'tweak-status-look', label: 'Backdrop and marker', tab: 'basics', fold: 'open', texts: [textOf('MinorCivTraits_Status', 'StatusIcon')], numbers: nums('MinorCivTraits_Status', ['StatusMeterIconAtlasIndex']) },
      { id: 'tweak-status-right', label: 'Influence bar', tab: 'basics', fold: 'open', texts: [textOf('MinorCivTraits_Status', 'PositiveStatusMeter')], notForRows: { rows: LEFT_BAR_ROWS, why: RIGHT_BAR_WHY, hiddenWhenEmpty: true } },
      { id: 'tweak-status-left', label: 'Influence bar', tab: 'basics', fold: 'open', texts: [textOf('MinorCivTraits_Status', 'NegativeStatusMeter')], notForRows: { rows: RIGHT_BAR_ROWS, why: LEFT_BAR_WHY, hiddenWhenEmpty: true } },
    ];
  } else if (target === 'victory') {
    // The end screen's picture and sound, read by the victory's name (EndGameMenu.lua 66-73, 193-200).
    groups = [{ id: 'tweak-victory-look', label: 'End screen', tab: 'basics', fold: 'open', texts: [textOf('Victories', 'VictoryBackground'), textOf('Victories', 'Audio')] }];
  } else if (target === 'resolution') {
    // The World Leader's extra delegates when its vote fails (CvLeague 5437-5462): read only for a vote for a civilization.
    // Only World Leader's vote can fail that way (Choose Host always passes; the rest are voted Yea or Nay).
    groups = [
      {
        id: 'tweak-resolution-leaders',
        label: 'When the vote for a civilization fails',
        tab: 'basics',
        fold: 'whenSet',
        numbers: nums('Resolutions', ['LeadersVoteBonusOnFail']),
        notForRows: {
          rows: DB_RESOLUTIONS.filter((r) => r.type !== 'RESOLUTION_DIPLOMATIC_VICTORY').map((r) => r.type),
          why: 'Only World Leader’s vote can fail to choose a civilization: Choose Host always passes and the others are voted on Yea or Nay, so this is not offered here.',
        },
      },
    ];
  } else if (target === 'leagueSession') {
    groups = [{ id: 'tweak-session-look', label: 'Announcement picture', tab: 'basics', fold: 'open', texts: [textOf('LeagueSpecialSessions', 'SessionSplashImage')] }];
  } else if (target === 'leagueProject') {
    groups = [{ id: 'tweak-project-look', label: 'Picture when finished', tab: 'basics', fold: 'open', texts: [textOf('LeagueProjects', 'ProjectSplashImage')] }];
  } else if (target === 'route') {
    // religions-great-works-routes.md, Part 8: the speed limit for every unit and the Advanced Start price.
    groups = [{ id: 'tweak-route-more', label: 'Speed limit and Advanced Start', tab: 'basics', fold: 'whenSet', numbers: nums('Routes', ['FlatMovement', 'AdvancedStartCost']) }];
  } else if (target === 'yield') {
    // setup-lists-and-strategies.md 14.1: a city's own tile by its citizens, the golden-age bonuses, and
    // natural wonders on mountains.
    const Y = 'Yields';
    groups = [
      { id: 'tweak-yield-citizens', label: 'A city’s own tile, by its citizens', tab: 'basics', numbers: nums(Y, ['PopulationChangeDivisor', 'PopulationChangeOffset']) },
      { id: 'tweak-yield-golden', label: 'In a golden age', tab: 'basics', fold: 'open', numbers: nums(Y, ['GoldenAgeYield', 'GoldenAgeYieldThreshold', 'GoldenAgeYieldMod']) },
      { id: 'tweak-yield-wonder', label: 'Natural wonders on mountains', tab: 'basics', fold: 'whenSet', numbers: nums(Y, ['MountainChange']) },
    ];
  } else if (target === 'worldSize') {
    // setup-lists-and-strategies.md 15.1: costs as an empire grows, barbarians, the map itself, and the
    // settings a mod seldom needs.
    const W = 'Worlds';
    groups = [
      { id: 'tweak-world-play', label: 'Religions and research', tab: 'basics', fold: 'open', numbers: nums(W, ['MaxActiveReligions', 'ResearchPercent']) },
      { id: 'tweak-world-costs', label: 'Costs as an empire grows', tab: 'basics', fold: 'open', numbers: nums(W, ['NumCitiesUnhappinessPercent', 'NumCitiesPolicyCostMod', 'NumCitiesTechCostMod']) },
      { id: 'tweak-world-barbarians', label: 'Barbarians', tab: 'basics', fold: 'open', numbers: nums(W, ['FogTilesPerBarbarianCamp']) },
      { id: 'tweak-world-map', label: 'The map itself', tab: 'basics', fold: 'whenSet', numbers: nums(W, ['GridWidth', 'GridHeight', 'FeatureGrainChange', 'TargetNumCities']) },
      { id: 'tweak-world-rare', label: 'Rarely used', tab: 'basics', fold: 'whenSet', numbers: nums(W, ['EstimatedNumCities', 'BuildingClassPrereqModifier', 'MaxConscriptModifier']) },
    ];
  } else if (target === 'gameOption') {
    // setup-lists-and-strategies.md 15.4; AdvancedSetup.lua 166-186, CvPreGame.cpp 975-994.
    groups = [
      {
        id: 'tweak-game-option',
        label: 'At game setup',
        tab: 'basics',
        fold: 'open',
        flags: flagsOf('GameOptions', ['Visible', 'Default', 'SupportsSinglePlayer', 'SupportsMultiplayer']),
        flagsHeading: 'Where and how it is offered',
      },
    ];
  } else if (target === 'postDefine') {
    // The row the rule points at, its choices the rule's table's (the box hook postDefine.key).
    groups = [{ id: 'tweak-post-define', label: 'What it points at', tab: 'basics', fold: 'open', texts: [textOf('PostDefines', 'Key')] }];
  } else if (target === 'economicStrategy') {
    // Its timing and who runs it (tableFields/aiStrategies.ts ECONOMIC_CHANGE_ONLY), with the boxes
    // a leaning of this mod's own shares on the same tab.
    const T = 'AIEconomicStrategies';
    groups = [
      {
        id: 'tweak-strategy-checks',
        label: 'How often it is tested, and who',
        tab: 'when',
        fold: 'open',
        numbers: nums(T, ['WeightThreshold', 'CheckTriggerTurnCount', 'MinimumNumTurnsExecuted']),
        flags: flagsOf(T, ['NoMinorCivs']),
        flagsHeading: 'Who',
      },
    ];
  } else if (target === 'build') {
    // CvBuildInfo; CvUnit::build, CvUnit::canBuild; docs/reference/game-code/.
    groups = [
      {
        id: 'tweak-build',
        label: 'Who can do it, and when',
        tab: 'basics',
        fold: 'open',
        texts: [textOf('Builds', 'PrereqTech')],
        flags: flagsOf('Builds', ['Kill', 'CanBeEmbarked']),
        flagsHeading: 'The unit',
      },
      // Keyboard shortcuts: its keys as a screen control's, and its place among the buttons.
      ...keyGroups('Builds'),
      { id: 'tweak-button', label: 'Its button', tab: 'keys', fold: 'whenSet', numbers: nums('Builds', ['OrderPriority']) },
      // Where its technology lists it (TechButtonInclude.lua 136; CivilopediaScreen.lua 2350).
      { id: 'tweak-build-listed', label: 'Where its technology lists it', tab: 'basics', fold: 'whenSet', flags: flagsOf('Builds', ['ShowInTechTree', 'ShowInPedia']), flagsHeading: 'Listed with its technology' },
    ];
  }
  extraCache.set(target, groups);
  return groups;
}

/**
 * A civilization's tab of its names and words, its leader's lines among them (a new civilization's and a change to a
 * game civilization's): "speech" in its name, so a beginner looking for what the leader says finds it.
 */
export const CITIES_TAB = 'Cities, text and speech';
/** A change to a game leader's tab of its lines (its only list of words). */
const SPEECH_TAB = 'Speech';

/**
 * An action's two keys as boxes, on the Keyboard tab: one KEYS picker, its held keys and its priority, then the same
 * for the second key (keyboard shortcuts as one feature; the words are ./tableFields/keyWords.ts).
 */
function keyGroups(T: string): ColumnGroup[] {
  return [
    {
      id: 'tweak-key',
      label: 'Keyboard key',
      tab: 'keys',
      fold: 'open',
      first: ['texts', 'flags'],
      texts: [textOf(T, 'HotKey', { options: [...KEYS], onlyThese: true })],
      flags: flagsOf(T, ['ShiftDown', 'CtrlDown', 'AltDown']),
      numbers: nums(T, ['HotKeyPriority']),
    },
    {
      id: 'tweak-key-alt',
      label: 'Second key',
      tab: 'keys',
      first: ['texts', 'flags'],
      texts: [textOf(T, 'HotKeyAlt', { options: [...KEYS], onlyThese: true })],
      flags: flagsOf(T, ['ShiftDownAlt', 'CtrlDownAlt', 'AltDownAlt']),
      numbers: nums(T, ['HotKeyPriorityAlt']),
    },
  ];
}

/** The label of a tab id a tweak adds when its table lists none ("What it gives", "AI priorities and attitudes"). */
export function tweakOwnTabLabel(tab: string): string {
  if (tab === 'basics') return TAB_NAMES.basics;
  if (tab === 'gives') return TAB_NAMES.gives;
  if (tab === 'ai') return 'Goals and attitudes';
  if (tab === 'where') return 'Where and when';
  // A game civilization's tabs, named as a new civilization's (src/core/schema/editorLayout.ts).
  if (tab === 'cities') return CITIES_TAB;
  if (tab === 'start') return 'Starting place';
  if (tab === 'uniques') return 'Uniques';
  // A game leader's lines, named as a new civilization's tab (src/core/schema/editorLayout.ts).
  if (tab === 'speech') return SPEECH_TAB;
  // A game encyclopedia page's related pages, named as a new page's tab (src/core/schema/tableFields/concepts.ts).
  if (tab === 'related') return 'Related pages';
  if (tab === 'keys') return 'Keyboard';
  // A game strategy's timing and its advisor's words (tableFields/aiStrategies.ts).
  if (tab === 'when') return 'When it is on';
  if (tab === 'advisor') return 'Advisor';
  return tab;
}

/**
 * The columns and values that pick a change's game row: `{ keyColumn: name }`, or for a row named by several columns
 * (TweakTargetInfo.keyColumns) each of them from its part of the stored name, a part made only of digits as a number.
 */
export function rowKeyWhere(info: Pick<TweakTargetInfo, 'keyColumn' | 'keyColumns'>, existing: string): Record<string, string | number> {
  const columns = info.keyColumns ?? [info.keyColumn];
  if (columns.length === 1) return { [columns[0]!]: existing };
  const parts = existing.split('__');
  if (parts.length !== columns.length) throw new Error(`“${existing}” does not name a row by ${columns.join(' and ')}`);
  return Object.fromEntries(columns.map((c, i) => [c, /^-?\d+$/.test(parts[i]!) ? Number(parts[i]) : parts[i]!]));
}

/** Which game units use each movement style (Units.MoveRate), a few by name: "On foot: Settler, Worker, Warrior and 52 more." */
function moveRateUsers(): string {
  const byRate = new Map<string, string[]>();
  for (const u of DB_UNITS) {
    const rate = String(BASE_MAIN.Units?.rows[u.type]?.MoveRate ?? BASE_MAIN.Units?.usual.MoveRate ?? '');
    (byRate.get(rate) ?? byRate.set(rate, []).get(rate)!).push(u.label);
  }
  const parts = DB_MOVE_RATES.map(({ type, label }) => {
    const users = byRate.get(type) ?? [];
    const named = users.slice(0, 3);
    return users.length === 0 ? `${label}: no game unit` : `${label}: ${named.join(', ')}${users.length > named.length ? ` and ${users.length - named.length} more` : ''}`;
  });
  return `Which game units use each: ${parts.join('; ')}.`;
}
