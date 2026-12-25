/**
 * The one source of the labels and hints of the boxes that are not a column's
 * or a list's, so a validation message or the preview can name a field in the
 * same words as the box the user sees.
 *
 * Columns of a table are labelled by `columnLabel` (./tableFields) and child
 * tables by `childTableSpec(table).label` (./childTables); this file covers the
 * rest, keyed by the key the editor gives the box: what it edits in the item
 * edit (`row`, `texts.Help`, `assets.icon`, `ext.availability`,
 * `ext.leader.name`; types.ts `textKey`), or a hook's own key (`cityLook`).
 *
 * A kind with no section yet has its labels in the editor.
 */

import { descriptionHint } from './changeTextPlaces';
import type { ComponentKind } from '../types';
import { TECHS_ERAS_CLONED_LABELS } from './fieldLabelsTechsCloned';
import { VICTORY_CONGRESS_LABELS } from './fieldLabelsVictoryCongress';
import { columnWords } from './tableFields';
import { sizeWords } from '../art/pictures';
import { BUILD_KEYS_FIELD, KEY_COLUMN_NAMES } from './tableFields/keyWords';
import { SCRIPT_WORDS, SCRIPT_WORDS_BY_KIND } from './ruleWords';
import { SCATTER_LABEL } from './resourcePlacement';
import { SCATTER_FIELD } from '../resourceScatter';
import { PLURAL_NAME_FIELD } from '../pluralName';

const PLURAL_LABEL = 'This name is plural';

/** A civilization's effects during play (ruleWords.ts): the fold, and each script effect's inputs by their key. */
const EFFECT_LABELS: Readonly<Record<string, FieldLabel>> = {
  'ext.gameplayRules': { label: SCRIPT_WORDS.fold, hint: SCRIPT_WORDS.runs },
  ...Object.fromEntries(Object.entries(SCRIPT_WORDS_BY_KIND).flatMap(([kind, w]) => Object.entries(w.inputs).map(([key, words]) => [`ext.gameplayRules.${kind}.${key}`, words]))),
};

export interface FieldLabel {
  /** The words above the box. */
  label: string;
  /** The line under the box, if any. */
  hint?: string | undefined;
}

/**
 * The words of a box of an area's own part that writes a column of another row (a new improvement's build time is
 * Builds.Time): the column's, from the one word source (tableFields `columnWords`), so the box, a
 * change's box of the column, validation and the preview say the same. `more`: a sentence only that box needs (what a
 * blank does on a new item). Read when asked: the table fields load after this file.
 */
function columnFieldLabel(table: string, column: string, more?: string): FieldLabel {
  const spec = columnWords(table, column)?.spec;
  if (!spec) throw new Error(`fieldLabels: no words for ${table}.${column} in the one word source.`);
  return { label: spec.label, hint: more ? [spec.hint, more].filter(Boolean).join(' ') : spec.hint };
}

/** Under "Use a different leader scene" while the leader's own picture is set: which of the two the game shows. */
export const LEADER_PICTURE_WINS = 'Not used now: your Leader picture above is shown instead. The scene chosen here is kept for if you remove the picture.';
/** The same while the scene follows "Looks like" (none chosen here). */
export const LEADER_PICTURE_WINS_FOLLOWS = 'Not used now: your Leader picture above is shown instead of a scene.';

/** Under a change's "Button picture" while its own Icon is set (areas.ts ownIconColumns): which of the two the game shows. */
export const OWN_ICON_WINS = 'Your imported picture takes priority. Remove it to use this choice.';

/**
 * Where the game shows a change's own icon, by area (areas.ts `changeIcons`; the screens are listed in
 * docs/reference/game-code/pictures.md, "A change's own icons"): the icon picker's words on that area.
 */
const CHANGE_ICON_WHERE: Readonly<Record<string, string>> = {
  unit: 'the production list, the unit panel and the Civilopedia',
  building: 'the production list, the city screen and the Civilopedia',
  technology: 'the technology tree and the Civilopedia',
  policy: 'the policy screen and the Civilopedia',
  resource: 'tooltips and the Civilopedia',
  improvement: 'the Civilopedia',
  terrain: 'its Civilopedia page',
  feature: 'its Civilopedia page and, for a natural wonder, when it is found',
  build: 'the worker’s button in the unit panel',
  specialist: 'its Civilopedia page',
  promotion: 'the unit panel’s promotions and the Civilopedia',
  leader: 'the diplomacy list, game setup and the scoreboard',
  gameSpeed: 'the game setup screen',
  handicap: 'the game setup screen',
  project: 'the production list and the Civilopedia',
  command: 'its button in the unit panel',
  automation: 'its automation button',
  unitAction: 'its action button',
  worldSize: 'game setup',
  lakeRiver: 'its Civilopedia page',
  leagueProject: 'its Civilopedia page', // CivilopediaScreen.lua 5035; LeagueOverview.lua 626, 1538 draw one fixed picture
  interfaceMode: 'its button in the unit panel',
  civilization: 'game setup, the diplomacy list and the scoreboard',
  route: 'its Civilopedia page',
  process: 'the city screen, its city banner and the production list',
};

/** What 5CAM does with a promotion's picture (art/promotionIcon.ts), for a new promotion's and a change's icon box. */
const PROMOTION_ICON_GROUND = 'A gold shape fits in best: 5CAM puts the game’s dark disc or blue plate behind it where promotions have one. A picture with its own background stays as it is.';

/** A change's own icon picker's words on an area: a leader's is its Portrait; each says where the game shows it. */
export function changeIconWords(area: string, place: string): FieldLabel {
  const shared = TWEAK_LABELS[`assets.${place}`] ?? { label: place };
  if (place !== 'icon') return shared;
  const what = area === 'leader' ? 'portrait' : 'icon';
  const where = CHANGE_ICON_WHERE[area];
  return {
    label: area === 'leader' ? 'Portrait' : 'Icon',
    hint: `A square PNG with a transparent background. Empty: the game’s ${what}.\n${where ? `It is shown in ${where}. ` : ''}5CAM makes every size the game needs.${area === 'promotion' ? ` ${PROMOTION_ICON_GROUND}` : ''}`,
  };
}

/** Labels by component kind, then by the field key the editor gives the box. */
export type FieldLabels = Partial<Record<ComponentKind, Readonly<Record<string, FieldLabel>>>>;

/** The civilization editor. */
const CIVILIZATION_LABELS: Readonly<Record<string, FieldLabel>> = {
  name: { label: 'Civilization name', hint: 'The short name players see, for example “America”.' },
  [PLURAL_NAME_FIELD]: { label: PLURAL_LABEL, hint: 'Tick this for a name such as “The Elves”.\nThe game then writes “The Elves are ready for a new construction project”, not “is ready”.' },
  'ext.leader.name': {
    label: 'Leader name',
    hint: 'The name players see, for example “Washington”.\nA title such as “Queen” is fine here, but the game’s hidden name for the leader is made from this the first time you export, and kept after a rename. What the leader says is on Cities, text and speech.',
  },
  'texts.Adjective': { label: 'Adjective', hint: 'Used before nouns, for example “American” in “American units”. Empty: the civilization’s name.' },
  'texts.Description': { label: 'Full name', hint: 'For example “American Empire”, without “The”. Empty: “<name> Empire”.\nIt is the formal name at game setup and in diplomacy. The game’s sentences add “The” themselves.' },
  'ext.primaryColor': { label: 'Primary colour', hint: 'The main colour: the fill of unit flags and city borders.' },
  'ext.secondaryColor': { label: 'Secondary colour', hint: 'The accent colour of the symbol and text on flags.' },
  copyColours: { label: "Copy a civilization’s colours", hint: 'Starts you from a colour pair the game already uses, which is easy to read.' },
  'ext.borrowArtFromCiv': {
    label: 'Looks like',
    hint: 'Your cities, map picture and leader scene look like this one’s, unless you set your own.\nIts city buildings and units take the style too, unless “City look” says otherwise. You can import a map picture and a leader’s scene under “More pictures”. 5CAM makes no 3D models, but you can add one you have for a unit under Maps and media. Pick one from a similar time and place, for example England for an island nation.',
  },
  cityLook: {
    label: 'City look',
    hint: 'How its cities look on the map. Empty: like the civilization under “Looks like”.\nSome of its units, such as the Settler, take the style too. It changes nothing in play.',
  },
  SoundtrackTag: {
    label: 'Music during play',
    hint: 'What plays while you play as this civilization. Empty: the music of the civilization under “Looks like”.\nIt has a piece for peace and one for war. For music of your own, add recordings under Maps and media. The leader’s music in diplomacy is separate, below.',
  },
  'ext.leaderMusic': {
    label: 'Leader music',
    hint: 'Heard when talking to this leader, at peace and at war. Empty: the theme of the leader’s scene.\nIt is a game leader’s theme. Recordings of your own below play instead.',
  },
  'assets.icon': { label: 'Civilization icon', hint: 'Design an icon and its map symbol together, or import a square PNG, at least 256×256. 5CAM makes every size.' },
  'ext.leader.assets.icon': { label: 'Leader portrait', hint: 'Frame a picture or import a square PNG. Shown in diplomacy and the scoreboard.' },
  'assets.alphaIcon': { label: 'Symbol (white on transparent)', hint: 'Shown on unit flags and the map. Empty: a white version of the icon above.' },
  'assets.dawnOfMan': { label: 'Dawn of Man picture', hint: `Behind the opening speech, full screen, ${sizeWords('dawnOfMan')}. Empty: that of the civilization it looks like.` },
  'assets.map': {
    label: 'Map picture',
    // GameSetupScreen.lua 501, LoadMenu.lua 314, SaveMenu.lua 316; the frame: docs/reference/game-code/pictures.md.
    hint: `Your lands, on the setup, load and save screens, ${sizeWords('map')}. Empty: as the civilization under “Looks like”.\n5CAM gives it the rounded frame the game’s own map pictures have.`,
  },
  'ext.leader.assets.scene': {
    label: 'Leader picture',
    hint: `Replaces the animated scene, without a voice. PNG, ideally ${sizeWords('leaderScene')}. Empty: a game leader’s scene.\nIt fills the screen in diplomacy, the way the game’s own steampunk scenario shows its leaders. Another shape gets black bars unless you choose Fill under it. While it is set, a different leader scene below is not used.`,
  },
  'ext.borrowSceneFromLeader': {
    label: 'Use a different leader scene',
    hint: 'The animated scene when you meet this leader in diplomacy. Normally follows Looks like.\nA Leader picture above is shown instead while it is set. The scene brings its voice, not its words: what the leader says is on Cities, text and speech.',
  },
  uniques: { label: 'Unique units, buildings and improvements', hint: 'Open an item to change who can build it.\nUnits can replace a regular unit or be an extra unit. Buildings replace the regular building. Improvements are exclusive to this civilization.' },
  ...EFFECT_LABELS,
  'ext.ability.name': { label: 'Ability name', hint: 'For example “Manifest Destiny”.' },
  'ext.ability.texts.Description': { label: 'Ability description', hint: 'Shown at game setup. Say what the effects below do; the game does not write this for you.' },
  Trait_ImprovementYieldChanges: { label: 'Worked improvements give more' },
  Trait_UnimprovedFeatureYieldChanges: { label: 'Untouched forests, jungles and the like give more' },
  Trait_SpecialistYieldChanges: { label: 'Specialists give more' },
  Trait_Terrains: { label: 'Strategic resources by terrain' },
  Civilization_CityNames: { label: 'City names', hint: 'One per line; the first is the capital. Most of the game’s civilizations have 25 or more.\nWhen yours run out, the game takes names from other civilizations’ lists.' },
  Civilization_SpyNames: { label: 'Spy names', hint: 'One per line. The game’s civilizations have 10; with fewer, names are used again sooner.' },
  'texts.DawnOfManQuote': { label: 'Dawn of Man speech', hint: 'The speech shown when a game starts, addressed to the player as leader. Empty: 5CAM writes a short line.\nAdd a recording under Dawn of Man narration to have it read aloud.' },
  'texts.Civilopedia': { label: 'Civilopedia history', hint: 'Shown for its leader too, unless you write the leader’s own below.' },
  'ext.leader.texts.Civilopedia': { label: 'Civilopedia history of the leader', hint: 'Who they were and what they did. Empty: the civilization’s history. Leave an empty line between paragraphs.' },
  'ext.leader.texts.Lived': { label: 'When the leader lived', hint: 'A short line of dates on the leader’s Civilopedia page, for example “1869 - 1948 AD” or “c. 800 BC”. Empty: no dates.' },
  // AssignStartingPlots.lua 4642-4691: coast, else river, else a region to prefer, else one to avoid.
  startBias: { label: 'Start bias', hint: 'Where the map tries to place you. The game honours only one of these.\nFor example, England starts on the coast and Arabia in desert.' },
  Civilization_Start_Region_Priority: { label: 'Prefers to start in' },
  Civilization_Start_Region_Avoid: { label: 'Avoids starting in' },
  Civilization_Religions: { label: 'Preferred religion' },
  Leader_Flavors: { label: 'What it focuses on' },
  personality: { label: 'Personality' },
  Leader_MajorCivApproachBiases: { label: 'Attitude towards other civilizations' },
  Leader_MinorCivApproachBiases: { label: 'Attitude towards city-states' },
};

/** The building editor. A list with no words here is labelled by its spec (childTables/buildings.ts); listWords.ts picks. */
const BUILDING_LABELS: Readonly<Record<string, FieldLabel>> = {
  name: { label: 'Building name' },
  [PLURAL_NAME_FIELD]: { label: PLURAL_LABEL, hint: 'Tick this for a name such as “Hanging Stockings”.\nIf it is a wonder, the game then writes “Hanging Stockings have been built in a far away land!”, not “has been built”.' },
  row: {
    label: 'Based on',
    hint: 'Choose a similar building, such as the Library for science. Players need any DLC it requires.\nBasic values such as cost carry over unless changed. You can leave out extra effects such as yields and free units: check “What it keeps” below.',
  },
  Building_YieldChanges: { label: 'Yields added to the city' },
  Building_SeaPlotYieldChanges: { label: 'Yields on worked sea tiles' },
  Building_ResourceYieldChanges: { label: 'Yields from worked resources' },
  Building_TerrainYieldChanges: { label: 'Yields from worked terrain' },
  Building_SpecialistYieldChanges: { label: 'Yields per worked specialist' },
  Building_TechEnhancedYieldChanges: { label: 'Extra yields once that technology is researched' },
  placementRules: { label: 'Placement requirements' },
  Building_LocalResourceOrs: { label: 'Requires a nearby resource (any one)' },
  Building_ClassesNeededInCity: { label: 'Requires buildings in the city first' },
  Building_FreeUnits: { label: 'Free units when finished' },
  Building_Flavors: { label: 'How much computer players want it' },
  'texts.Help': { label: 'Help text', hint: 'One or two lines shown in the tooltip: say what it does, for example “+3 Gold. Requires a Market.”' },
  'texts.Strategy': { label: 'Strategy text', hint: 'Advice shown on its Civilopedia page.' },
  'texts.Civilopedia': { label: 'Civilopedia text', hint: 'History shown in the Civilopedia.' },
  'texts.Quote': { label: 'Wonder quote', hint: 'Shown when the wonder is finished. Empty: as the building it is based on.' },
  // CvCultureClasses.cpp 4800-4806; CultureOverview.lua 724, 782, 940.
  'texts.ThemingBonusHelp': {
    label: 'Theming tip while not themed',
    hint: 'Which works to put together for its theming bonus. Empty: as the building it is based on.\nIt stands in the Culture Overview’s tooltip of the bonus. Only a building with theming bonuses shows it, as the Museum.',
  },
  'assets.icon': { label: 'Icon', hint: 'Square PNG. Leave it empty to keep the icon of the building it is based on.' },
  'assets.wonderSplash': {
    label: 'Wonder picture',
    // CvBuildingClasses.cpp 2640-2666: the popup is for a world wonder; WonderPopup.lua 39-54.
    hint: `Only a world wonder has one. PNG, ideally ${sizeWords('wonderSplash')}. Empty: as the building it is based on.\nIt is shown full size in the popup when you finish the wonder. Another shape gets black bars unless you choose Fill under it. A building that is not a wonder has none to keep.`,
  },
};

/**
 * A unit's or project's extra tooltip line (Units.Requirements, Projects.Requirements). The game adds it only
 * where a screen asks for it: the tooltip of what a city produces now (ProductionPopup.lua 819, 843), the tech tree's
 * unlock buttons (TechButtonInclude.lua 556, 601) and, for a unit, the unique unit's tooltip on the setup screen
 * (UniqueBonuses.lua 22). The production list's own tooltips leave it out (ProductionPopup.lua 1230-1231).
 */
export const REQUIREMENTS_WORDS: FieldLabel = {
  label: 'Extra line in its tooltip',
  hint: 'Words only: it does not stop anything from being built.\nSo say a rule the game already keeps. It is the last line of the tooltip where a city shows what it is producing now, on the tech tree’s button for it and, for a unit, on the setup screen’s unique unit. Not in the list of things to produce. Only the Settler of the game has one.',
};

/** Written before a unit's or project's extra tooltip line, which the game appends raw (InfoTooltipInclude.lua 92, 380). */
export const TOOLTIP_LINE_BREAK = '[NEWLINE]';

/** The unit editor. Columns are labelled by tableFields/units.ts, child tables by childTables/units.ts. */
const UNIT_LABELS: Readonly<Record<string, FieldLabel>> = {
  name: { label: 'Unit name' },
  [PLURAL_NAME_FIELD]: { label: PLURAL_LABEL, hint: 'Tick this for a name such as “Snow Troops”.\nThe game then writes “Snow Troops have been created in a far away land!”, not “has been created”.' },
  row: {
    label: 'Based on',
    hint: 'Yours starts as this one. Players need its expansion or DLC, if it has one.\nIt takes its 3D model, sounds, combat type, how computer players use it, and every value you leave empty. Choose the nearest unit first, for example the Archer for a new archer.',
  },
  Unit_ResourceQuantityRequirements: { label: 'Needs a resource' },
  Unit_ClassUpgrades: { label: 'Upgrades to' },
  Unit_FreePromotions: { label: 'Free promotions' },
  Unit_YieldFromKills: { label: 'Yield from kills' },
  Unit_Flavors: { label: 'How much computer players want it' },
  Unit_BuildingClassRequireds: { label: 'Needs a building in the city' },
  Unit_AITypes: { label: 'Other roles for computer players' },
  Unit_Builds: { label: 'Improvements it can build' },
  'texts.Help': { label: 'Help text', hint: 'Shown in the tooltip of the production list: say what makes it special.' },
  'texts.Strategy': { label: 'Strategy text', hint: 'Advice shown in the Civilopedia.' },
  'texts.Civilopedia': { label: 'Civilopedia text', hint: 'History shown in the Civilopedia.' },
  'texts.Requirements': REQUIREMENTS_WORDS,
  'assets.icon': { label: 'Icon', hint: 'Square PNG. Leave it empty to keep the icon of the unit it is based on.\nThe map flag is made from it, in white, unless you give the flag its own symbol below.' },
  'assets.flag': { label: 'Map flag symbol', hint: 'A plain shape on a transparent background. Empty: made from the icon, if that is a plain shape.\nIt is made white from your PNG’s shape. A round or square painted icon gives only a white disc or box, so such an icon needs a symbol here.' },
};

/** The promotion editor. Columns are labelled by tableFields/promotions.ts, child tables by childTables/promotions.ts. */
const PROMOTION_LABELS: Readonly<Record<string, FieldLabel>> = {
  name: { label: 'Promotion name' },
  row: {
    label: 'Based on',
    hint: 'Yours starts as this one. Players need its expansion or DLC, if it has one.\nIt takes its bonuses, which units can take it, and where it sits on the level-up tree. For example, base it on Shock I for a bonus on open ground.',
  },
  'assets.icon': { label: 'Icon', hint: `Square PNG, a gold shape on a transparent background. Empty: as the promotion it is based on.\n${PROMOTION_ICON_GROUND}` },
  CannotBeChosen: { label: 'How units get it' },
  LostWithUpgrade: { label: 'Lost when the unit upgrades' },
  UnitPromotions_UnitCombats: { label: 'Which units can take it' },
  PromotionPrereqOr1: { label: 'Needs one of these first' },
  usedBy: { label: 'Where this mod uses it' },
};

/** The improvement editor. Columns are labelled by tableFields/improvements.ts, child tables by childTables/improvements.ts. */
const IMPROVEMENT_LABELS: Readonly<Record<string, FieldLabel>> = {
  name: { label: 'Improvement name' },
  row: {
    label: 'Based on',
    hint: 'Yours looks like it. Set terrains, resources and yields below.\nIt starts with the hidden rules of the one you pick (for example, a Farm can go on hills only where there is fresh water). A button below takes its terrains, features, resources and yields too.',
  },
  prefill: { label: 'Start from its lists' },
  // Its build action's technology (Builds.PrereqTech), as a change to a game build action words it.
  get 'ext.prereqTech'() {
    return columnFieldLabel('Builds', 'PrereqTech');
  },
  Improvement_ValidTerrains: { label: 'Can be built on' },
  Improvement_ValidFeatures: { label: 'Built on these features without removing them' },
  'ext.resourceTypes': {
    label: 'Resources it connects',
    hint: 'Built on these resources, it connects them to your empire, the way a Plantation connects Bananas.\nResources made in this mod are listed last.',
  },
  Improvement_Yields: { label: 'Tile yields' },
  Improvement_TechYieldChanges: { label: 'Extra yields after a technology' },
  'ext.resourceYields': {
    label: 'Extra yields on a resource',
    hint: 'Added when it is built on that resource, usually one it connects. The Mine on Coal: +1 Production.\nThe Camp on Ivory gives +1 Gold. (Modders: Improvement_ResourceType_Yields)',
  },
  freshWater: { label: 'Fresh-water yields from a technology' },
  byPlace: { label: 'Extra yields by where it is' },
  'ext.buildStyle': { label: 'How it is built' },
  'ext.builderUnits': { label: 'Built by', hint: 'Usually the Worker. Use the Work Boat for a sea improvement, or a Great Person for one like the Academy.' },
  // Its build action's columns (Builds), with the words a change to a game build action gives them. A new
  // improvement's work box says only what holds for it: a blank takes the Farm's 7, and a Great Person builds it
  // the Academy's way (How it is built), not through this box.
  get 'ext.buildTime'() {
    return { label: columnFieldLabel('Builds', 'Time').label, hint: "A Worker does 1 a turn and its first turn counts twice, so the Farm’s 7 is done in 6. Empty: 7." };
  },
  get 'ext.buildGoldCost'() {
    return columnFieldLabel('Builds', 'Cost');
  },
  get 'ext.buildGoldPerImprovement'() {
    return columnFieldLabel('Builds', 'CostIncreasePerImprovement');
  },
  get 'ext.buildWhileEmbarked'() {
    return columnFieldLabel('Builds', 'CanBeEmbarked');
  },
  // Its build action's keyboard keys and place among the buttons, with a change to a game build's words (keyboard
  // shortcuts).
  ...Object.fromEntries(
    [...KEY_COLUMN_NAMES, 'OrderPriority'].map((column) => [
      `${BUILD_KEYS_FIELD}.${column}`,
      {
        get label() {
          return columnFieldLabel('Builds', column).label;
        },
        get hint() {
          return columnFieldLabel('Builds', column).hint;
        },
      },
    ])
  ),
  whoseLand: { label: 'Whose land', hint: 'Whose territory it may be built in.' },
  'texts.Help': { label: 'Help text', hint: 'One or two lines shown when hovering over it.' },
  'texts.Civilopedia': { label: 'Civilopedia text', hint: 'The longer entry in the Civilopedia.' },
  'assets.icon': { label: 'Icon', hint: 'Square PNG. Leave it empty to keep the icon of the improvement it is based on.' },
};

/** The resource editor. Columns are labelled by tableFields/resources.ts, child tables by childTables/resources.ts. */
const RESOURCE_LABELS: Readonly<Record<string, FieldLabel>> = {
  name: { label: 'Resource name' },
  [PLURAL_NAME_FIELD]: { label: PLURAL_LABEL, hint: 'Tick this for a name such as “Candy Canes”.\nWhen a city-state asks for it, the game then writes “Candy Canes and their great value”, not “its great value”.' },
  row: {
    label: 'Based on',
    // AssignStartingPlots.lua 519-597; docs/reference/game-code/resource-placement.md.
    hint: 'Yours looks like it and is connected by the same improvement.\nIt starts with that one’s settings too (for example, Bananas: Plantation). The random map scripts never place a resource a mod adds, so give it a way into a game: “Scatter it over the map”, under Where it appears, puts it on every new map.',
  },
  Resource_YieldChanges: { label: 'Tile yields' },
  connectedBy: { label: 'Improvement that connects it', hint: 'The improvement a worker builds on it to connect it, as the Plantation for Bananas.' },
  [SCATTER_FIELD]: {
    label: SCATTER_LABEL,
    hint: 'Yes: when a game starts, 5CAM puts tiles of it on the map, on the land or water ticked here.\nThe tiles are spread apart. A tile already used by another resource, a start, a city or ancient ruins is left alone, and a map that already holds it gets no more. Improve a tile of it to connect it, like any resource of the game.',
  },
  // CvPlot.cpp 1929-1940; Resources.csv: 39 of 42 use 0 to 90.
  latitude: { label: 'Latitude band', hint: `0 is the equator, 90 the poles. Only for placing at random.\nMost resources of the game use 0 to 90.` },
  'texts.Help': { label: 'Help text', hint: 'One or two lines shown when hovering over it.' },
  'texts.Civilopedia': { label: 'Civilopedia text', hint: 'The longer entry in the Civilopedia.' },
  'assets.icon': { label: 'Icon', hint: 'Square PNG. Leave it empty to keep the icon of the resource it is based on.' },
};

/**
 * The editor of a change to the game. Its lists have the words of the same
 * lists on a new item (a list field's own words, format 7), so only its own
 * boxes are here.
 */
const TWEAK_LABELS: Readonly<Record<string, FieldLabel>> = {
  ...EFFECT_LABELS,
  gamePicture: {
    label: 'Use another game item’s picture',
    hint: 'An item of the same kind, by its name. An image of your own below replaces it.\n5CAM cannot show the game’s pictures here, so check it in the game or its Civilopedia. A civilization’s symbol and a policy’s adopted picture follow the choice.',
  },
  // CvEspionageClasses.cpp 117-120; other-settings.md: Playable and AIPlayable together.
  playable: {
    label: 'Can be played',
    hint: 'No: neither people nor computer players can play it. 5CAM sets both together: one alone is not safe.\nIts units, buildings and other items stay in the game’s lists. A civilization only computer players may play has no spies, which the game was not made for.',
  },
  gameFlag: {
    label: 'Use another unit’s map flag',
    hint: 'Pick a unit to use the symbol above it on the map, by its name (5CAM cannot show the game’s flags here).\nA map flag of your own below is used instead.',
  },
  // A unit command's or order's button (UnitPanel.lua 90-123 draws IconIndex of IconAtlas).
  buttonPicture: {
    label: 'Button picture',
    hint: 'One of the game’s button pictures, by name. An icon of your own below replaces it.\nThe button stands in the unit panel. 5CAM cannot show the game’s pictures here.',
  },
  area: {
    label: 'What to change',
    hint: 'The kind of thing in the game you want to change.\nFor example, Unit to make Warriors stronger, Game rules to make golden ages longer.',
  },
  name: { label: 'Name of this change', hint: 'Only for you, in the side list. For example, Stronger Warriors.' },
  // A game victory's, session's or project's own picture, used instead of the one picked among the game's.
  'assets.victoryPicture': {
    label: 'End screen picture, your own',
    hint: `Shown when a team wins, ${sizeWords('victoryBackground')}. It replaces the picture picked above.\nAnother shape gets black bars unless you choose Fill under it. Empty keeps the picture above.`,
  },
  'assets.sessionSplash': {
    label: 'Announcement picture, your own',
    hint: `Shown when the session opens, ${sizeWords('sessionSplash')}. It replaces the picture picked above.\nAnother shape gets black bars unless you choose Fill under it. Empty keeps the picture above.`,
  },
  'assets.projectSplash': {
    label: 'Picture when finished, your own',
    hint: `Shown in the popup, ${sizeWords('projectSplash')}. It replaces the picture picked above.\nThe popup opens when the project is finished. Another shape gets black bars unless you choose Fill under it. Empty keeps the picture above.`,
  },
  // A Great Work slot's, a kind of city-state's and an influence level's own pictures, each used
  // instead of the game's picture picked above (art/pictures.ts gives each its size; leftOutTables.ts).
  'assets.slotFilled': {
    label: 'Picture of a filled slot, your own',
    // CityView.lua 364, CultureOverview.lua 902, 1042.
    hint: `A square PNG, shown at ${sizeWords('slotFilled')}. It replaces the picture picked above.\nIt stands for every slot of this kind that holds a Great Work, on the city screen and in the Culture Overview. 5CAM makes the lit and dimmed looks the game’s buttons have.`,
  },
  'assets.slotEmpty': {
    label: 'Picture of an empty slot, your own',
    // CityView.lua 365, CultureOverview.lua 905, 1045, CivilopediaScreen.lua 3385.
    hint: `A square PNG, shown at ${sizeWords('slotEmpty')}. It replaces the picture picked above.\nIt stands for every empty slot of this kind, on the city screen, in the Culture Overview and in the Civilopedia. 5CAM makes the lit and dimmed looks the game’s buttons have.`,
  },
  'assets.kindIcon': {
    label: 'Symbol, your own',
    // CityBannerManager.lua 511, DiploList.lua 594, CityStateDiploPopup.lua 202, CityStateGreetingPopup.lua 69.
    hint: `A square PNG, white on transparent, shown at ${sizeWords('kindIcon')}. It replaces the symbol picked above.\nIt shows on the city banner, in the diplomacy list and on the screens of every city-state of this kind. The banner colours it with the city-state’s colour, as it does the game’s.`,
  },
  'assets.kindTitle': {
    label: 'Heading picture, your own',
    hint: `Shown at ${sizeWords('kindTitle')} at the top of the city-state screens, over their frame: use a transparent background.\nAnother shape gets clear margins unless you choose Fill under it. It replaces the picture picked above.`,
  },
  'assets.kindBackground': {
    label: 'Background, your own',
    hint: `Shown faded behind their screens, ${sizeWords('kindBackground')}. It replaces the background picked above.\nThey are the screens of the city-states of this kind. Another shape gets black bars unless you choose Fill under it.`,
  },
  'assets.statusIcon': {
    label: 'Backdrop, your own',
    hint: `A square PNG, shown at ${sizeWords('statusIcon')} behind the symbol. It replaces the backdrop picked above.\nIt is the backdrop at this level. The city-state’s symbol is drawn over its middle.`,
  },
  'assets.statusBar': {
    label: 'Bar, your own',
    hint: /* G465 */ `The full bar, 81×7. It replaces the bar picked above. The game may not show it. Not tried in a game yet.\nIt lies on the side this level fills. The game shows as much of it as your influence reaches.`,
  },
  // A change's own icons (areas.ts `changeIcons`; docs/reference/game-code/pictures.md, "A change's own icons").
  'assets.icon': {
    label: 'Icon',
    hint: 'A square PNG with a transparent background. Empty: the game’s icon.\nIt shows wherever the game shows its icon. 5CAM makes every size the game needs.',
  },
  'assets.alphaIcon': {
    label: 'Symbol (white on transparent)',
    hint: 'PNG, white on transparent, for unit flags, city banners and the map.\nIt is used as it is. Leave it empty to keep the game’s, or, with an icon of its own above, to make a white version of that icon (the game reads the two at one place, so the game’s symbol would not match).',
  },
  'assets.adoptedIcon': {
    label: 'Icon once adopted',
    hint: 'The game’s are lit up. Empty: the game’s, or your icon above.\nIt shows on the policy screen once the policy is adopted. The game reads the two icons at one place, so with one of your own above the game’s would not match.',
  },
  'assets.flag': {
    label: 'Map flag symbol',
    hint: 'A shape on a transparent background; it is made white. Empty: the game’s flag.\nIt shows on its flag on the map. Empty keeps the game’s flag even with an icon of its own above.',
  },
  'assets.map': {
    label: 'Map picture',
    hint: `Its lands, on the setup, load and save screens, ${sizeWords('map')}. Empty: the game’s picture.\n5CAM gives it the game’s rounded frame.`,
  },
  'assets.dawnOfMan': {
    label: 'Dawn of Man picture',
    hint: `Behind the opening speech, ${sizeWords('dawnOfMan')}. Empty: the game’s picture. It fills the screen.`,
  },
  'assets.scene': {
    label: 'Leader picture',
    hint: `Replaces the animated scene, without the leader’s voice. ${sizeWords('leaderScene')}. Empty: the game’s scene.\nIt is a still picture that fills the screen in diplomacy. Another shape gets black bars unless you choose Fill under it.`,
  },
  'assets.wonderSplash': {
    label: 'Wonder picture',
    hint: `Shown when the wonder is finished. PNG, ideally ${sizeWords('wonderSplash')}. Empty: the game’s picture.\nIt is shown full size in the popup. Another shape gets black bars unless you choose Fill under it.`,
  },
  'ext.ruleFilter': {
    label: 'Find a rule',
    hint: 'Shows only the rules whose names hold these words. Separate choices with a comma, as “friends, allies”.\nIt searches every rule of the game, and is not part of the mod.',
  },
};

/**
 * The words of a change's new name and new description boxes (keyed `texts.<column>` by the column of its area's name
 * or help, which differs by area: a belief's name is its ShortDescription and its help its Description).
 */
export const CHANGE_TEXT_WORDS: Readonly<Record<'name' | 'help', FieldLabel>> = {
  name: { label: 'Rename to', hint: "Leave it empty to keep the game’s name." },
  help: { label: 'New description', hint: descriptionHint('') },
};

/** The words of a change's new description box in an area: the area's own, else the shared ones with where the game shows it. */
export function changeHelpWords(info: { target: string; textWords?: { help?: FieldLabel | undefined } | undefined }): FieldLabel {
  return info.textWords?.help ?? { ...CHANGE_TEXT_WORDS.help, hint: descriptionHint(info.target) };
}

export const FIELD_LABELS: FieldLabels = {
  tweak: TWEAK_LABELS,
  building: BUILDING_LABELS,
  civilization: CIVILIZATION_LABELS,
  unit: UNIT_LABELS,
  promotion: PROMOTION_LABELS,
  improvement: IMPROVEMENT_LABELS,
  resource: RESOURCE_LABELS,
  // Technologies, eras and the four cloned kinds, in their own file.
  ...TECHS_ERAS_CLONED_LABELS,
  ...VICTORY_CONGRESS_LABELS,
};

/** The words of a box by its key, when its kind's section has them. */
export function fieldLabel(kind: ComponentKind, fieldKey: string): FieldLabel | undefined {
  return FIELD_LABELS[kind]?.[fieldKey];
}
