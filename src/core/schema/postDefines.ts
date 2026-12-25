/**
 * The game defaults (tweaks.ts POST_DEFINE_AREA_LABEL): the game's PostDefines, each a rule (a Defines name)
 * the game writes itself once every mod has loaded, as the number of a row another table names by Type
 * (CvDllDatabaseUtility::PerformDatabasePostProcessing, CvDllDatabaseUtility.cpp 192-234: `select ROWID from <Table>
 * where Type = '<Key>'`, then `INSERT OR REPLACE INTO Defines`; called from CvGlobals.cpp 1977, before the game
 * caches the rules at 5497-5547). A change points one at another row of the same table: UPDATE PostDefines SET "Key".
 *
 * Here: each row in words, the table its Key is a row of, what it does (from the code each cites), and the rows left
 * out because nothing reads them. docs/reference/game-code/keyboard-shortcuts-and-post-defines.md has the trace.
 * Pure data, browser-safe.
 */

import { possessive } from '../format';
import { DB_BUILDING_CLASSES, DB_CIVILIZATIONS, DB_FEATURES, DB_GAME_SPEEDS, DB_HANDICAPS, DB_IMPROVEMENTS, DB_POLICY_BRANCHES, DB_PROJECTS, DB_PROMOTIONS, DB_RESOURCES, DB_ROUTES } from './civ5db.generated';
import { BASE_MAIN } from './baseRows.generated';
import { BASE_CIVILIZATIONS, ERAS, SPECIALIST_TYPES, TERRAIN_TYPES } from './civ5data';
import { mintedTypes } from '../ids';
import type { ModProject } from '../types';

interface PostDefineRow {
  /** The rule's name (PostDefines.Name, a Defines name). */
  name: string;
  /** The table its Key names a row of (PostDefines.Table). */
  table: string;
  /** The row it points at in the game (PostDefines.Key). */
  key: string;
  /** The rule in words, as the picker and the preview say it. */
  label: string;
  /** What pointing it elsewhere does, in words. */
  hint: string;
  /** The picker's group. */
  group: string;
}

/** A row left out, with why: nothing the game runs reads the number it writes. */
interface PostDefineLeftOut {
  name: string;
  table: string;
  key: string;
  reason: string;
}

const G_DIFFICULTY = 'Difficulty';
const G_SETUP = 'New game setup';
const G_MAP = 'The map';
const G_SPECIAL = 'Buildings, projects and citizens the code singles out';
const G_PLAYERS = 'Barbarians and city-states';
const G_PROMOTIONS = 'Promotions the game gives by itself';
const G_IDEOLOGIES = 'Ideologies';
const G_ART = 'How it looks';

const row = (name: string, table: string, key: string, group: string, label: string, hint: string): PostDefineRow => ({ name, table, key, group, label, hint });

/** The rows a change offers, in the order of the picker's groups. */
export const POST_DEFINE_ROWS: readonly PostDefineRow[] = [
  // Difficulty: CvGame::InitPlayers sets each computer slot's level (CvGame.cpp 639, 653, 671).
  row('AI_HANDICAP', 'HandicapInfos', 'HANDICAP_AI_DEFAULT', G_DIFFICULTY, 'Difficulty every computer player plays at',
    'For every computer player. Its cheaper units and faster growth still come from the human player’s level.\nIt holds whatever level the human player picks. Point it at a difficulty level of this mod to change only the computer players. Only part of that level reaches them, such as its happiness settings under “You”. Their bonuses under “Computer players” stay those of the human player’s level.'),
  row('MINOR_CIV_HANDICAP', 'HandicapInfos', 'HANDICAP_PRINCE', G_DIFFICULTY, 'City-states’ difficulty',
    'Every city-state plays at this difficulty level.'),
  row('BARBARIAN_HANDICAP', 'HandicapInfos', 'HANDICAP_CHIEFTAIN', G_DIFFICULTY, 'Barbarians’ difficulty',
    'The barbarians play at this difficulty level.'),
  row('STANDARD_HANDICAP', 'HandicapInfos', 'HANDICAP_CHIEFTAIN', G_DIFFICULTY, 'Difficulty a single-player game starts set to',
    'What a new game has before the setup screen picks one.\nFor someone who has played before, the setup screen starts with the choices of the last game. A map made in the World Builder uses this level when it names none, and so does a team with no player left alive.'),
  row('MULTIPLAYER_HANDICAP', 'HandicapInfos', 'HANDICAP_PRINCE', G_DIFFICULTY, 'Difficulty a multiplayer game starts set to',
    'What each player starts with on the setup screen. It is for a new multiplayer game.'),
  // Setup defaults (CvPreGame.cpp 1929-1930).
  row('STANDARD_GAMESPEED', 'GameSpeeds', 'GAMESPEED_STANDARD', G_SETUP, 'Game pace a new game starts set to',
    'What a new game has before the setup screen picks one.\nFor someone who has played before, the setup screen starts with the choices of the last game. A map made in the World Builder uses this pace when it names none. The computer players also measure deals over time against it.'),
  row('STANDARD_ERA', 'Eras', 'ERA_ANCIENT', G_SETUP, 'Era a new game starts set to',
    'What a new game has before the setup screen picks one.\nFor someone who has played before, the setup screen starts with the choices of the last game.'),
  // The map (CvPlot::setPlotType, CvPlot.cpp 5262-5303; CvMap.cpp 1862, 1892; CvUnit.cpp 2260-2291).
  row('LAND_TERRAIN', 'Terrains', 'TERRAIN_GRASS', G_MAP, 'Land a tile becomes when water turns into land',
    'For example when a map is finished, or a lake is filled.\nThe tile that was water becomes this terrain.'),
  row('SHALLOW_WATER_TERRAIN', 'Terrains', 'TERRAIN_COAST', G_MAP, 'Water next to land (the coast)',
    /* the map scripts make each water tile next to land this, MapGenerator.lua 184-195 */ 'What the coast of every new map is made of.\nA tile next to land also becomes this when land turns into water. Sea trade routes keep to it until your ships may cross the ocean, and computer players plan their landings by it.'),
  row('DEEP_WATER_TERRAIN', 'Terrains', 'TERRAIN_OCEAN', G_MAP, 'Water far from land (the ocean)',
    /* the map scripts make each water tile away from land this, MapGenerator.lua 184-195 */ 'What the ocean of every new map is made of.\nA tile away from land also becomes this when land turns into water. Early embarked units cannot enter it until they may cross the ocean.'),
  row('NUKE_FEATURE', 'Features', 'FEATURE_FALLOUT', G_MAP, 'What a nuclear strike leaves on tiles',
    'The feature a nuclear strike puts on the tiles it hits (fallout), which workers then clear.'),
  row('RUINS_IMPROVEMENT', 'Improvements', 'IMPROVEMENT_CITY_RUINS', G_MAP, 'What a destroyed city leaves on its tile',
    'The improvement put on the tile of a city that is razed or destroyed; units cannot pillage it.'),
  row('BARBARIAN_CAMP_IMPROVEMENT', 'Improvements', 'IMPROVEMENT_BARBARIAN_CAMP', G_MAP, 'Barbarian encampment',
    'Where barbarians appear, and what is rewarded when it is cleared.\nIt is the game’s barbarian camp. Beliefs and abilities about camps count it too.'),
  row('ARTIFACT_RESOURCE', 'Resources', 'RESOURCE_ARTIFACTS', G_MAP, 'Antiquity site',
    'The resource archaeologists dig up for an artifact or a landmark.'),
  row('HIDDEN_ARTIFACT_RESOURCE', 'Resources', 'RESOURCE_HIDDEN_ARTIFACTS', G_MAP, 'Hidden antiquity site',
    'Only a player who has finished the Exploration policies sees it.'),
  row('INITIAL_CITY_ROUTE_TYPE', 'Routes', 'ROUTE_ROAD', G_MAP, 'Road under a city before its owner knows one',
    'A city’s tile has this road or railroad when its owner has learnt none yet.'),
  // What the code singles out (CvPlayer.cpp 2484, 5227; CvCityCitizens.cpp 1067, 2251; CvCity.cpp 1125-1131, 12069-12070).
  row('CAPITAL_BUILDINGCLASS', 'BuildingClasses', 'BUILDINGCLASS_PALACE', G_SPECIAL, 'Building every capital gets',
    'It moves when the capital moves. In the game it is the Palace.'),
  row('WALLS_BUILDINGCLASS', 'BuildingClasses', 'BUILDINGCLASS_WALLS', G_SPECIAL, 'Building that gives a city walls on the map',
    'The kind of building whose city the map draws with walls.'),
  row('DEFAULT_SPECIALIST', 'Specialists', 'SPECIALIST_CITIZEN', G_SPECIAL, 'What a citizen with no job is',
    'For a city with no tile or building slot left for the citizen. This is the unemployed citizen.'),
  row('SPACE_RACE_TRIGGER_PROJECT', 'Projects', 'PROJECT_APOLLO_PROGRAM', G_SPECIAL, 'Project that starts the spaceship on the map',
    'Once done, the half-built spaceship appears at your capital. Computer players then keep theirs clear for its parts.\nIn the game it is the Apollo Program. Computer players that have done it keep Great Generals and Great Admirals out of their capital. It does not change which project the spaceship units need: that is set on each unit.'),
  row('SPACESHIP_CAPSULE', 'Projects', 'PROJECT_SS_COCKPIT', G_SPECIAL, 'Spaceship part: the cockpit',
    'Changes only the picture at the capital, not what wins the science victory.\nThis project adds the cockpit to the spaceship drawn there.'),
  row('SPACESHIP_BOOSTER', 'Projects', 'PROJECT_SS_BOOSTER', G_SPECIAL, 'Spaceship part: the booster',
    'Changes only the picture at the capital, not what wins the science victory.\nThis project adds a booster to the spaceship drawn there.'),
  row('SPACESHIP_STASIS', 'Projects', 'PROJECT_SS_STASIS_CHAMBER', G_SPECIAL, 'Spaceship part: the stasis chamber',
    'Changes only the picture at the capital, not what wins the science victory.\nThis project adds the stasis chamber to the spaceship drawn there.'),
  row('SPACESHIP_ENGINE', 'Projects', 'PROJECT_SS_ENGINE', G_SPECIAL, 'Spaceship part: the engine',
    'Changes only the picture at the capital, not what wins the science victory.\nThis project adds the engine to the spaceship drawn there.'),
  // Barbarians and city-states (CvGame.cpp 578, 639-673).
  row('BARBARIAN_CIVILIZATION', 'Civilizations', 'CIVILIZATION_BARBARIAN', G_PLAYERS, 'Civilization the barbarians play as',
    'The civilization the game gives the barbarian player.'),
  row('BARBARIAN_LEADER', 'Leaders', 'LEADER_BARBARIAN', G_PLAYERS, 'Leader of the barbarians and of every city-state',
    'One leader for all of them.'),
  row('MINOR_CIVILIZATION', 'Civilizations', 'CIVILIZATION_MINOR', G_PLAYERS, 'Civilization every city-state plays as',
    'One civilization for all of them.'),
  // Promotions the game gives or takes by itself (CvPlayer.cpp 23855-23870; CvTeam.cpp 3210-3219; CvUnit.cpp 545-555, 2544; CvAStar.cpp 1073; CvPlayer.cpp 6454-6474).
  row('PROMOTION_EMBARKATION', 'UnitPromotions', 'PROMOTION_EMBARKATION', G_PROMOTIONS, 'Promotion that lets land units embark',
    'Given to land units once their player may embark.'),
  row('PROMOTION_DEFENSIVE_EMBARKATION', 'UnitPromotions', 'PROMOTION_DEFENSIVE_EMBARKATION', G_PROMOTIONS, 'Promotion for embarking with better defence',
    'Given instead once the player’s team may embark defensively.'),
  row('PROMOTION_ALLWATER_EMBARKATION', 'UnitPromotions', 'PROMOTION_ALLWATER_EMBARKATION', G_PROMOTIONS, 'Promotion for embarking onto the ocean',
    'Given instead by an ability that lets units cross the ocean from the start.'),
  row('PROMOTION_OCEAN_IMPASSABLE', 'UnitPromotions', 'PROMOTION_OCEAN_IMPASSABLE', G_PROMOTIONS, '“Cannot enter the ocean” promotion',
    'Taken away from units that may cross the ocean.\nIt counts for embarked units, when the civilization’s ability lets them cross.'),
  row('PROMOTION_OCEAN_IMPASSABLE_UNTIL_ASTRONOMY', 'UnitPromotions', 'PROMOTION_OCEAN_IMPASSABLE_UNTIL_ASTRONOMY', G_PROMOTIONS, '“Cannot enter the ocean before Astronomy” promotion',
    'Taken away from units that may cross the ocean.\nIt counts for embarked units, when the civilization’s ability lets them cross.'),
  row('PROMOTION_ONLY_DEFENSIVE', 'UnitPromotions', 'PROMOTION_ONLY_DEFENSIVE', G_PROMOTIONS, '“Defends only” promotion',
    'Such a unit cannot move into an enemy city it attacks.'),
  row('PROMOTION_UNWELCOME_EVANGELIST', 'UnitPromotions', 'PROMOTION_UNWELCOME_EVANGELIST', G_PROMOTIONS, '“Unwelcome evangelist” promotion',
    'Such units keep out of lands where they lose strength, when they move by themselves.\nThey are the computer players’ units and automated ones.'),
  row('PROMOTION_GOODY_HUT_PICKER', 'UnitPromotions', 'PROMOTION_GOODY_HUT_PICKER', G_PROMOTIONS, 'Promotion that lets a unit choose its ruin reward',
    'Its player chooses what an ancient ruin gives, as with the Shoshone’s Pathfinder.'),
  // Ideologies (policy-branches.md).
  row('POLICY_BRANCH_FREEDOM', 'PolicyBranchTypes', 'POLICY_BRANCH_FREEDOM', G_IDEOLOGIES, 'The ideology the game treats as Freedom',
    'For the game’s rules about tourism, trade routes and computer players’ choices. These rules read the Freedom branch.'),
  row('POLICY_BRANCH_AUTOCRACY', 'PolicyBranchTypes', 'POLICY_BRANCH_AUTOCRACY', G_IDEOLOGIES, 'The ideology the game treats as Autocracy',
    'The policy branch the game’s rules about Autocracy read.'),
  row('POLICY_BRANCH_ORDER', 'PolicyBranchTypes', 'POLICY_BRANCH_ORDER', G_IDEOLOGIES, 'The ideology the game treats as Order',
    'The policy branch the game’s rules about Order read.'),
  // Art (handed to the game's engine, CvDllContext.cpp 592-619; bridges also CvTeam.cpp 2976, 6638).
  row('LAST_UNIT_ART_ERA', 'Eras', 'ERA_INDUSTRIAL', G_ART, 'The last era in which units change their look',
    'After it, units probably keep their look. Not tried in a game yet.'),
  row('LAST_EMBARK_ART_ERA', 'Eras', 'ERA_INDUSTRIAL', G_ART, 'The last era in which embarked units change their look',
    'After it, embarked units probably keep their boat. Not tried in a game yet.'),
  row('LAST_BRIDGE_ART_ERA', 'Eras', 'ERA_MODERN', G_ART, 'Era from which bridges look newer',
    'For roads over rivers, once the player can build bridges.\nFrom this era on, they show the newer bridges.'),
];

/**
 * The rows left out: the number each writes is read by nothing the game runs, so pointing it elsewhere does nothing.
 * Every other row is offered.
 */
export const POST_DEFINES_LEFT_OUT: readonly PostDefineLeftOut[] = [
  { name: 'STANDARD_CLIMATE', table: 'Climates', key: 'CLIMATE_TEMPERATE', reason: /* CvPreGame.cpp 1927 */ 'Every new game starts with the temperate climate, whatever this rule says.' },
  { name: 'STANDARD_SEALEVEL', table: 'Sealevels', key: 'SEALEVEL_MEDIUM', reason: /* CvPreGame.cpp 1928 */ 'Every new game starts with the medium sea level, whatever this rule says.' },
  { name: 'STANDARD_TURNTIMER', table: 'TurnTimers', key: 'TURNTIMER_MEDIUM', reason: /* CvPreGame.cpp 1931 */ 'Every new game starts on the same turn timer, whatever this rule says.' },
  { name: 'STANDARD_CALENDAR', table: 'Calendars', key: 'CALENDAR_DEFAULT', reason: /* CvPreGame.cpp 1932 */ 'Every new game starts with the usual calendar, whatever this rule says.' },
  { name: 'STANDARD_WORLD_SIZE', table: 'Worlds', key: 'WORLDSIZE_STANDARD', reason: /* CvGlobals.cpp 5524; CvGlobals.h 6930 */ 'The game loads it but never uses it.' },
  { name: 'STANDARD_HANDICAP_QUICK', table: 'HandicapInfos', key: 'HANDICAP_CHIEFTAIN', reason: /* CvGlobals.cpp 5520; CvGlobals.h 6914 */ 'The game loads it but never uses it.' },
  { name: 'MANHATTAN_PROJECT', table: 'Projects', key: 'PROJECT_MANHATTAN_PROJECT', reason: /* CvGlobals.cpp 5516; CvGlobals.h 6898; CvDllContext.cpp */ 'The game loads it but never uses it. Nuclear weapons follow the project’s own settings.' },
];

export const POST_DEFINE_BY_NAME: ReadonlyMap<string, PostDefineRow> = new Map(POST_DEFINE_ROWS.map((r) => [r.name, r]));
export const POST_DEFINE_LEFT_OUT_BY_NAME: ReadonlyMap<string, PostDefineLeftOut> = new Map(POST_DEFINES_LEFT_OUT.map((r) => [r.name, r]));

/** The picker of rows, by group, in order. */
export function postDefineGroups(): { label: string; options: { value: string; label: string }[] }[] {
  const groups: { label: string; options: { value: string; label: string }[] }[] = [];
  for (const r of POST_DEFINE_ROWS) {
    let g = groups.find((x) => x.label === r.group);
    if (!g) groups.push((g = { label: r.group, options: [] }));
    g.options.push({ value: r.name, label: r.label });
  }
  return groups;
}

/** The game's rows of a table a PostDefines row may point at, by Type (in the table's order). */
function postDefineGameKeys(table: string): string[] {
  if (table === 'BuildingClasses') return DB_BUILDING_CLASSES.map((b) => b.type);
  return Object.keys(BASE_MAIN[table]?.rows ?? {});
}

/** The game's rows the catalogues name, and the few special ones they do not (the barbarians', the city-states'). */
let LABELS: Map<string, string> | undefined;
function labelOf(type: string): string {
  LABELS ??= new Map<string, string>([
    ...[DB_BUILDING_CLASSES, DB_FEATURES, DB_GAME_SPEEDS, DB_HANDICAPS, DB_IMPROVEMENTS, DB_POLICY_BRANCHES, DB_PROJECTS, DB_PROMOTIONS, DB_RESOURCES, DB_ROUTES, ERAS, SPECIALIST_TYPES, TERRAIN_TYPES].flatMap(
      (rows) => (rows as readonly { type: string; label: string }[]).map((r) => [r.type, r.label] as [string, string])
    ),
    ...DB_CIVILIZATIONS.map((c) => [c.type, c.label] as [string, string]),
    ...BASE_CIVILIZATIONS.map((b) => [b.leader, /\(([^)]+)\)/.exec(b.label)?.[1] ?? b.label] as [string, string]),
    ['HANDICAP_AI_DEFAULT', 'Computer players’ own level'],
    ['CIVILIZATION_BARBARIAN', 'Barbarians'],
    ['CIVILIZATION_MINOR', 'City-states (all of them)'],
    ['LEADER_BARBARIAN', 'Barbarian leader'],
  ]);
  const words = type.replace(/^[A-Z]+_/, '').toLowerCase().replace(/_/g, ' ');
  return LABELS.get(type) ?? words.charAt(0).toUpperCase() + words.slice(1);
}

/** One row a rule may point at: the game's, or this mod's ("Name (this mod)"). */
interface PostDefineChoice {
  value: string;
  label: string;
  own: boolean;
}

/**
 * The rows the rule `name` may point at: the game's rows of its table, then this mod's new rows of that table (a new
 * difficulty level for the computer players' difficulty). Empty for a rule not offered.
 */
export function postDefineChoices(name: string, project: ModProject | undefined, prefix: string): PostDefineChoice[] {
  const row = POST_DEFINE_BY_NAME.get(name);
  if (!row) return [];
  const game = postDefineGameKeys(row.table).map((t) => ({ value: t, label: labelOf(t), own: false }));
  const own = (project?.components ?? []).flatMap((c) =>
    mintedTypes(c, prefix)
      .filter((m) => m.table === row.table)
      .map((m) => ({ value: m.type, label: `${m.what ? `${possessive(c.name.trim() || 'Unnamed')} ${m.what}` : c.name.trim() || 'Unnamed'} (this mod)`, own: true }))
  );
  return [...game, ...own];
}

/** A row's words for the preview and problems: this mod's item by its name, a game row by its label. */
export function postDefineRowWords(name: string, value: string, project: ModProject | undefined, prefix: string): string {
  return postDefineChoices(name, project, prefix).find((c) => c.value === value)?.label ?? labelOf(value);
}
