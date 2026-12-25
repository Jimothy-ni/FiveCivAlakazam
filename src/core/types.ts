/**
 * Core data model for a FiveCivAlakazam mod project.
 *
 * A project is a plain JSON document (saved as `project.5cam.json`) plus a
 * folder of pictures and recordings (PNG and WAV files). Everything the program writes
 * into the final mod is derived from this model, so the project file is the
 * single source of truth and is fully diffable / shareable.
 */

export type ComponentKind =
  | 'civilization'
  | 'unit'
  | 'building'
  | 'improvement'
  | 'resource'
  | 'technology'
  | 'era'
  | 'promotion'
  | 'policy'
  | 'belief'
  | 'gameSpeed'
  | 'handicap'
  | 'project'
  | 'cityState'
  | 'greatWork'
  | 'religion'
  | 'process'
  | 'concept'
  | 'unitCombat'
  | 'goodyHut'
  | 'victory'
  | 'victoryAward'
  | 'resolution'
  | 'leagueSession'
  | 'leagueName'
  | 'leagueProject'
  | 'leagueReward'
  | 'aiLeaning'
  | 'flavor'
  | 'otherModList'
  | 'tweak';

export type YieldKey = 'YIELD_FOOD' | 'YIELD_PRODUCTION' | 'YIELD_GOLD' | 'YIELD_SCIENCE' | 'YIELD_CULTURE' | 'YIELD_FAITH';

export interface RGBColor {
  r: number; // 0-255
  g: number;
  b: number;
}

/** Project media. PNG files become DDS at build time. Studio recordings have zero pixel dimensions. */
export interface ArtAsset {
  /** Seconds, for a recording. */
  duration?: number;
  /** Optional settings for reopening a built-in emblem. The PNG is always the export source. */
  emblem?: {
    motif: string;
    style: 'medallion' | 'flat' | 'symbol' | 'portrait' | 'square';
    background: string;
    foreground: string;
    scale: number;
    x: number;
    y: number;
  };
  id: string;
  /** File name inside the project's assets/ folder. */
  fileName: string;
  /** Original file name as picked by the user, for display. */
  originalName: string;
  width: number;
  height: number;
}

export interface ModProperties {
  name: string;
  teaser: string;
  description: string;
  authors: string;
  /** Positive integer, bumped on release. */
  version: number;
  /** Stable mod GUID, generated once when the project is created. */
  guid: string;
  affectsSavedGames: boolean;
  supportsSinglePlayer: boolean;
  supportsMultiplayer: boolean;
  supportsHotSeat: boolean;
  /**
   * What the mod requires of each of the game's expansions and downloadable packs (schema/packages.ts), by package:
   * `auto` (the default, a package with no entry) requires it when something in the mod needs it, `require` always,
   * `dontRequire` never. Format 11; it replaced the Gods and Kings and Brave New
   * World tick boxes. A new project requires Brave New World: the app's game data is Brave New World's.
   */
  packages: PackageChoices;
  /**
   * Optional project-wide identifier prefix (e.g. "MFM"), namespaced into every
   * generated database Type, text key and atlas after the kind word —
   * UNIT_MFM_LANTERNS, PROMOTION_MFM_RAIN_COAT — to avoid clashes with
   * the base game or other mods. Blank = no prefix. Best set once up front, as
   * it changes the identity of every component at once. (Optional so older
   * project files still load.)
   */
  typePrefix?: string;
  /**
   * The normalised {@link typePrefix} as it was when the project first gained
   * frozen content — its baseline identity. Set once (by the load/save freeze
   * pass, see core/migrate `freezeDatabaseIds`) and then left alone, so changing
   * {@link typePrefix} afterwards is detected by validation as an identity break
   * (it would rewrite every component's database `Type`) instead of happening
   * silently. Undefined on a brand-new, contentless project, where the prefix is
   * still freely editable. Re-baseline deliberately with `rebaselineTypePrefix`
   * (a "this is a new mod identity" action).
   */
  frozenTypePrefix?: string;
  /**
   * How export writes the big pictures (Dawn of Man and other full pictures):
   * `compressed` (DXT1/DXT5, as the game's own are) or `exact` (uncompressed).
   * Absent means `compressed` (core/art/artFormat.ts). Icons are always
   * uncompressed, as the game's are. (Optional so older project files still load.)
   */
  pictureFiles?: 'compressed' | 'exact';
  /**
   * Compatibility relationships with other mods and DLC, emitted into the
   * `.modinfo`'s Dependencies / References / Blocks sections (the game's own
   * expansions and packs are required through {@link packages} instead; a rule
   * naming one as needed counts as Always require). Lets a mod declare it needs another mod/DLC, loads after
   * one when present, or is incompatible with one — the game-supported way to
   * handle cross-mod load order and missing content, instead of faking it with
   * SQL EXISTS checks. (Optional so older project files still load.)
   */
  modRelationships?: ModRelationship[];
}

/** One of the game's expansions or downloadable packs (schema/packages.ts DLC_PACKAGES). */
export type PackageId = 'godsAndKings' | 'braveNewWorld' | 'mongolia' | 'spainInca' | 'polynesia' | 'denmark' | 'korea' | 'babylon' | 'wonders';

/** What the mod requires of a package: when something needs it (the default), always, or never. */
export type PackageChoice = 'auto' | 'require' | 'dontRequire';

/** A choice per package; a package with none is `auto`. */
export type PackageChoices = Partial<Record<PackageId, PackageChoice>>;

/** Whether a related mod/DLC is required, loaded-before-if-present, or incompatible. */
export type ModRelation = 'dependency' | 'reference' | 'block';

/** Whether a relationship points at another mod or a DLC. */
export type ModRelationTarget = 'mod' | 'dlc';

/**
 * One compatibility relationship in the `.modinfo`. A *dependency* must be
 * present for this mod to load; a *reference* only fixes load order (this mod
 * loads after the target when it is present); a *block* marks the two as
 * incompatible. The target is another mod (by GUID + title) or a DLC (by GUID).
 */
export interface ModRelationship {
  relation: ModRelation;
  target: ModRelationTarget;
  /** GUID of the target mod/DLC, in the uppercase, braceless form this app uses for its own. */
  id: string;
  /** Display title — the game shows this for a mod relationship; unused for DLC. */
  title?: string;
  /** Minimum acceptable target version (modinfo `minversion`); defaults to 0. */
  minVersion?: number;
  /** Maximum acceptable target version (modinfo `maxversion`); defaults to 999. */
  maxVersion?: number;
  /**
   * What 5CAM read of the other mod's database files: the columns it adds to the game's tables and the tables it makes
   * (otherMods.ts), so this mod's items can set them, and the version read. Kept here so the project opens without
   * that mod's files. Optional (format 15).
   */
  learned?: import('./otherMods').OtherModSchema;
}

export type ChildRow = Record<string, string | number>;
/** The key columns of a child row (the table spec's `key`), naming the row to remove. */
export type ChildRowKey = Record<string, string | number>;
/** What a component does to one child table: rows it adds (or changes) and keys it removes. */
export interface ChildRowsEdit {
  added?: ChildRow[];
  removed?: ChildRowKey[];
  /**
   * For a list whose order the game reads (a spec with `ordered`, such as city
   * names, the first of which is the capital's): the keys of the rows the list
   * ends with, kept and added together, in the order they are written. Absent:
   * the rows it keeps, then the rows it adds. A row not named here (added
   * later) comes after the named ones; a key no row has any more is ignored.
   * Optional, so older files load.
   */
  order?: ChildRowKey[];
  /**
   * Rows of the item's own that "Remove" took out with the kept row of their
   * key (its change to that row), so "Undo" puts back exactly what was there,
   * after a restart too. Only for keys in `removed`; never written to the mod.
   * Optional (format 7).
   */
  replaced?: ChildRow[];
  /**
   * For a list of words whose rows each take a numbered text key (a new civilization's city and spy names,
   * `TXT_KEY_CITY_NAME_<civ>_<n>`): the number of each name's key, by the name. A game saves the key of a city's
   * name, so a name keeps its number while it is in the list, whatever happens to the names around it; a name taken
   * out keeps its entry, so it gets its number back if it returns and no other name is given it. A name with
   * no number here takes the next one after the highest used (`keyNext`); with none stored at all, the names are
   * numbered 0, 1, … in order, as format 7 numbered them. Optional (format 8).
   */
  keyNumbers?: Record<string, number>;
  /** The number the next new name's key takes: above every number the list has used, so a removed name's is never reused. */
  keyNext?: number;
  /**
   * For another mod's list hanging on the item (otherMods.ts): every row that mod gives this item is removed
   * before the added rows ("Remove every row … gives this item"), matched by the column naming the item alone.
   */
  removedAll?: true;
  /**
   * Rows a format-7 typed list wrote: they name this mod's items without asking for the file order those items'
   * rows get (their IDs), as format 7's typed fields never did, so a migrated project keeps the IDs format 7 gave
   * it. Kept while a row of the key is in the list. Optional (format 8).
   */
  noOrder?: ChildRowKey[];
  /**
   * Rows a format-7 typed list wrote that asked for the files of this mod's items they name before any other list's
   * (a unit's and an ability's free promotions did): kept first, for the same IDs. Optional (format 8).
   */
  orderFirst?: ChildRowKey[];
}

/** A value of one column: a value sets it, `null` sets it to nothing (NULL). */
export type ColumnValue = string | number | boolean | null;

/**
 * An item's edits of the columns of one row, by real column name (Units.Combat is `Combat`): a value sets the
 * column, `null` sets it to nothing, a column left out keeps the value it starts with (the row it is based on, the
 * game's row for a change, or a new row's starting value).
 */
export type Columns = Record<string, ColumnValue>;

/**
 * An item's edits of its lists, by table ('Building_YieldModifiers'): rows it adds (or changes) and keys it removes,
 * on top of the rows it starts with (its base's, or the game's for a change; see src/core/schema/childTables).
 */
type Lists = Partial<Record<string, ChildRowsEdit>>;

/**
 * An item's words, by the column of its row the game reads them from as a text key ('Help', 'Civilopedia',
 * 'Strategy', 'Quote', 'Adjective', …): each is written as text under a key of its own, and that key is the
 * column's value. A column left out (or blank) keeps what it starts with. A new item's name is its `name`, which
 * is also its database identity; a change's new name is its text of the name column.
 */
export type Texts = Record<string, string>;

/**
 * An item's imported images, by place: `icon` (its icon atlas, every kind that has one), and for a civilization
 * `alphaIcon` (the white symbol, derived from the icon when absent) and `dawnOfMan` (the Dawn of Man picture); a
 * civilization's leader's `icon` is its portrait. The value is an {@link ArtAsset} id; a place left out keeps the
 * base's art (or the placeholder for an item written fresh).
 */
export type Assets = Record<string, string>;

/**
 * The row an item edits: a new row (`new`, the game name of the row it is based on; null for a row written fresh, a
 * technology or a civilization), or one of the game's own rows (`existing`, its game name; '' for the global rules,
 * which have none). A new row's `noCopiedEffects` starts it with none of its base's effects (lists), where the kind
 * offers that.
 */
type ItemRow = NewRow | ExistingRow;
type NewRow = BasedRow | CopiedRow | FreshRow;
/** A new row copied from one of the game's own (or this mod's), `new` its game name. */
export interface BasedRow {
  new: string;
  noCopiedEffects?: boolean | undefined;
}
/** A new row copied whole from one of the game's own (an improvement, an era: no "Start with no copied effects"). */
interface CopiedRow {
  new: string;
}
/** A new row written fresh (a technology, a civilization). */
interface FreshRow {
  new: null;
}
interface ExistingRow {
  existing: string;
}

/**
 * One item edit (project format 10): the one shape of everything a project holds, whichever way it
 * makes the item. A new item and a change to one of the game's own are the same act, editing one game row and its
 * lists; the only difference is where an unchanged value comes from (its base row, or the game's row), which `row`
 * says. Each area (src/core/schema/areas.ts) says what its columns, lists, texts and images are and which of its
 * parts are its own (`ext`). An item's kind for the side list is {@link kindOf}: a change is a 'tweak'.
 */
interface ItemEditBase {
  id: string;
  /** What it edits: a new item's kind ('unit'), a change's area ('unit', 'trait', 'defines', …). */
  area: Area;
  row: ItemRow;
  /** Display name, e.g. "Atlantis" or "Sky Fortress"; a change's own label ("Warrior changes"). */
  name: string;
  /**
   * Its name is a plural ("Candy Canes"), so the game writes "have", not "has" (core/pluralName.ts; a new civilization,
   * unit, building or resource). Absent: singular.
   */
  namePlural?: true | undefined;
  /**
   * Stable SCREAMING_SNAKE database fragment (no kind prefix), e.g. "GRAND_AQUARIUM".
   * It is the authority for this component's Civ V database `Type` and every
   * identifier derived from it (TXT_KEY_…, atlas names, class types). It is
   * generated from {@link name} when the component is first saved and then
   * frozen, so renaming the display label never changes the database identity an
   * existing mod (and any save game or dependent mod) relies on. Absent on
   * freshly-created, not-yet-saved components and on pre-v2 project files, where
   * the identity falls back to deriving from {@link name}.
   */
  dbName?: string;
  /** Its edits of the columns of its own row (format 9 `changes`; a new item's typed boxes until format 8). */
  columns: Columns;
  /** Its edits of its lists (format 9 `childRows`; a new item's typed lists until format 7). */
  lists?: Lists | undefined;
  /** Its words by text column (format 9's typed `helpText`, `strategyText`, …, a change's `rename`, `description` and `texts`). */
  texts: Texts;
  /** Its imported images by place (format 9's typed `iconAssetId`, …). */
  assets: Assets;
  /**
   * Its words in the game's other languages (optional): one entry per text it writes that has
   * any, by the text's role. Absent or empty: every player sees its English.
   */
  translations?: Translation[] | undefined;
}

/**
 * The translations of one text an item writes (src/core/languages.ts), found by its role (`key`: its text key with the
 * item's own names as {ITEM}, {LEADER}, {ABILITY}, generate/index.ts `roleKey`), so a rename keeps it. `of`
 * is the English it translated, as its box held it: when the English changes, validation says so and the editor offers
 * to review it (validate/translations.ts).
 */
export interface Translation {
  /** The text's role (generate/index.ts `roleKey`). */
  key: string;
  /** The English it translates, as its box held it when the words were typed. */
  of: string;
  /** Its words per language, by the game's code for it (`fr_FR`), typed as the box's words are (its friendly blanks). */
  words: Record<string, string>;
  /** Per language, the gender the game's sentences give a name (the Gender column); none is the game's neuter. */
  gender?: Record<string, string> | undefined;
  /** Per language, true when the words are a plural (the Plurality column, 2: "Barracks"). */
  plural?: Record<string, boolean> | undefined;
  /** Per language, how the name takes an article beyond its gender (languages.ts `ArticleChoice` id: vowel, none). */
  article?: Record<string, string> | undefined;
}

/** What a new civilization's leader and unique ability are: an item edit of their own rows (Leaders, Traits), written with it. */
export interface LinkedEdit {
  /** Display name: the leader's name; the ability's name (blank: "<civilization>'s Ability"). */
  name: string;
  /** Stable database fragment of its own Type (LEADER_…, TRAIT_…), frozen on first save like {@link ItemEditBase.dbName}. */
  dbName?: string;
  /** Its edits of its row's columns (the leader's personality, the ability's settings). */
  columns: Columns;
  /** Its words by text column (the ability's Description: what it does; the leader's Civilopedia article, and Lived, the dates line of its page). */
  texts: Texts;
  /** Its images by place (the leader's `icon`: its portrait). */
  assets: Assets;
}

/** Which of the kinds below a new item is ('tweak' is a change to the game's own). */
export type NewKind = Exclude<ComponentKind, 'tweak'>;
/** Every area an item can edit: a new item's kind, or a change's area. */
export type Area = NewKind | TweakTarget;

interface CivilizationExt {
  gameplayRules?: import('./gameplay').GameplayRule[];
  /** Its leader (Leaders; its goals and attitudes are its lists of Leader_Flavors and Leader_*CivApproachBiases, held on the civilization). */
  leader: LinkedEdit;
  /** Its unique ability (Traits; its lists are the civilization's lists of the Trait_* tables). */
  ability: LinkedEdit;
  primaryColor: RGBColor;
  secondaryColor: RGBColor;
  /**
   * Existing civilization whose visual identity (art define, art style,
   * soundtrack hooks) is borrowed via SQL at activation time. This is how the
   * mod stays stable without shipping custom 3D art. The editor's "Looks
   * like". Empty on a new civilization until chosen: validation warns, and the
   * generator uses Greece meanwhile so the mod still loads.
   */
  borrowArtFromCiv: string;
  /**
   * Existing leader whose leader-scene art is borrowed the same way. "Looks
   * like" sets it to that civilization's leader; empty follows Looks like.
   */
  borrowSceneFromLeader: string;
  /**
   * The game leader whose theme its leader has in diplomacy ("Leader music"), or NONE (core/civilizationMusic.ts).
   * Absent: the leader whose scene it has. Recordings of its own (assets peaceMusic and warMusic) play instead.
   */
  leaderMusic?: string;
  /**
   * @deprecated Removed in format v5. A civ's uniques are derived from each
   * child component's `availability.civilizationComponentId` (the single source
   * of truth) — see `uniquesForCivilization`. Kept optional only so format-v4
   * files still type-check while being migrated; never written by current code.
   */
  uniqueComponentIds?: string[];
}

/**
 * A new civilization: three linked item edits written together, its own row (Civilizations: its texts
 * Description (the long name), Adjective, Civilopedia and DawnOfManQuote; its city look is its ArtStyle columns), its
 * leader's and its unique ability's (`ext`). Its names, start bias, religion, starting kit and its leader's and
 * ability's lists are its `lists`, each keyed by its table (whose parent column says whose row it is).
 */
export interface CivilizationComponent extends ItemEditBase {
  area: 'civilization';
  row: FreshRow;
  ext: CivilizationExt;
}

export type UnitTrainingLimit = 'one' | 'unlimited';

type UnitAvailability =
  /** Its own class with no public default and a default limit of one per player. */
  | { mode: 'exclusive'; civilizationComponentId: string | null; trainingLimit?: UnitTrainingLimit }
  | { mode: 'unique'; civilizationComponentId: string | null }
  | { mode: 'everyone' };

/** Who can build a unit, building or improvement (its class and the civilization's override): one choice over several columns. */
interface AvailabilityExt<A> {
  availability: A;
  /**
   * Settings another mod adds to its own kind's row (UnitClasses, BuildingClasses), when it has a kind of its own (not
   * unique): by column (otherMods.ts). Optional.
   */
  classColumns?: Columns;
}

/** A new unit: based on a game unit (`row.new`, UNIT_*); texts Help, Strategy, Civilopedia; image `icon`. */
export interface UnitComponent extends ItemEditBase {
  area: 'unit';
  row: BasedRow;
  ext: AvailabilityExt<UnitAvailability>;
}

export type BuildingAvailability =
  | { mode: 'unique'; civilizationComponentId: string | null }
  | { mode: 'everyone' }
  /** A world wonder: one in the world. */
  | { mode: 'wonder' }
  /** A national wonder: one per civilization. */
  | { mode: 'national' }
  /**
   * Built by nobody: given free by something else (a policy's free building,
   * another building's "Free building in every city"), like the Gymnasium
   * or the Courthouse given by Monarchy. No production cost, no technology to
   * wait for, never in a city's build list.
   */
  | { mode: 'freeOnly' };

/** A new building or wonder: based on a game building (`row.new`); texts Help, Strategy, Civilopedia, Quote; image `icon`. */
export interface BuildingComponent extends ItemEditBase {
  area: 'building';
  row: BasedRow;
  ext: AvailabilityExt<BuildingAvailability>;
}

/** A new technology: written fresh (`row.new` null); texts Help, Quote, Civilopedia; image `icon`. */
export interface TechnologyComponent extends ItemEditBase {
  area: 'technology';
  row: FreshRow;
  ext: {
    /**
     * Base technologies that should require this one ("Leads to"). The generator
     * writes a Technology_PrereqTechs row on each of them pointing back here, the
     * reverse of its own Requires list. (Optional.)
     */
    leadsTo?: string[] | undefined;
  };
}

/** A new era, appended after the game's last (`row.new`, ERA_*, whose row it copies). */
export interface EraComponent extends ItemEditBase {
  area: 'era';
  row: CopiedRow;
  ext: Record<string, never>;
}

type ImprovementAvailability =
  | { mode: 'unique'; civilizationComponentId: string | null }
  | { mode: 'everyone' };

/** An improvement's own parts: who can build it, its build action (a Builds row of its own), its builders and its resources (rows of other items' lists). */
interface ImprovementExt {
  /** Whether everyone can build it, or only one civilization (Improvements.SpecificCivRequired/CivilizationType). */
  availability: ImprovementAvailability;
  /** Units that can build it (Unit_Builds), e.g. UNIT_WORKER. */
  builderUnits: string[];
  /** Technology that unlocks the build action (Builds.PrereqTech); null = from the start. */
  prereqTech: string | null;
  /** Worker turns to build it (Builds.Time); null uses a default. */
  buildTime: number | null;
  /** Gold paid to start its build (Builds.Cost); blank or 0 is free, as every game build is. */
  buildGoldCost?: number | null | undefined;
  /** More gold for each improvement the player has (Builds.CostIncreasePerImprovement). */
  buildGoldPerImprovement?: number | null | undefined;
  /** A land unit that has embarked may build it on a water tile (Builds.CanBeEmbarked). */
  buildWhileEmbarked?: boolean | undefined;
  /**
   * Its build action's keyboard key, second key, what is held with each, their priorities and its place among the
   * buttons (Builds.HotKey … HotKeyPriorityAlt), by column. A new
   * build has no key unless one is set here. (Optional, no format bump.)
   */
  buildKeys?: Record<string, string | number | boolean | null> | undefined;
  /**
   * Resources it is built on to work them (Improvement_ResourceTypes, written
   * with ResourceMakesValid and ResourceTrade on), the way a Plantation works
   * Bananas. A project resource's own Type is allowed. (Optional.) Rows of the
   * resources' lists (that table's spec is a resource's, keyed by ResourceType),
   * so a field of its own, as its builders' Unit_Builds rows are.
   */
  resourceTypes?: string[];
  /**
   * How it is built: 'worker' writes a build action that takes turns
   * (`buildTime`, the Farm's 7 by default); 'instant' writes it the way every
   * base Great Person and Work Boat build is written (Builds.csv: `Time` empty
   * and `Kill` 1; the Archaeologist's Landmark too). Absent or null: 'instant'
   * when every builder is a Great Person or the Work Boat, else 'worker' (see
   * `improvementBuildStyle`). A sea improvement is always 'instant', as Fishing
   * Boats. (Optional, no format bump.)
   */
  buildStyle?: ImprovementBuildStyle | null;
  /**
   * Extra yields when it is built on a resource (Improvement_ResourceType_Yields),
   * as the Mine's +1 Production on Coal. (Optional.)
   */
  resourceYields?: ImprovementResourceYield[];
}

/** A new improvement: based on a game improvement (`row.new`); texts Help, Civilopedia; image `icon`. */
export interface ImprovementComponent extends ItemEditBase {
  area: 'improvement';
  row: CopiedRow;
  ext: ImprovementExt;
}

/** How an improvement's build action is written; see `ImprovementExt.buildStyle`. */
export type ImprovementBuildStyle = 'worker' | 'instant';

/** One extra yield an improvement gives on a resource (Improvement_ResourceType_Yields). */
interface ImprovementResourceYield {
  resourceType: string;
  yieldType: YieldKey;
  amount: number;
}

/** A new resource's own part. */
interface ResourceExt {
  /**
   * Scatter it over the map as a new game starts: about how many tiles for each civilization in the game
   * (resourceScatter.ts). Absent: not scattered. (Optional, no format bump.)
   */
  scatterPerCivilization?: number | undefined;
}

/** A new resource: based on a game resource (`row.new`); texts Help, Civilopedia; image `icon`. */
export interface ResourceComponent extends ItemEditBase {
  area: 'resource';
  row: BasedRow;
  ext: ResourceExt;
}

export type TweakTarget =
  | 'unit'
  | 'building'
  | 'technology'
  | 'policy'
  | 'belief'
  | 'resource'
  | 'improvement'
  | 'promotion'
  | 'trait'
  | 'leader'
  | 'era'
  | 'gameSpeed'
  | 'handicap'
  | 'project'
  | 'policyBranch'
  | 'cityState'
  | 'concept'
  | 'civilization'
  | 'specialist'
  | 'terrain'
  | 'feature'
  | 'build'
  | 'route'
  | 'process'
  // The game's fixed lists and its map and setup tables, changeable but never new.
  | 'yield'
  | 'unitAction'
  | 'automation'
  | 'worldSize'
  | 'gameOption'
  | 'turnTimer'
  | 'month'
  | 'lakeRiver'
  | 'historicRanking'
  // How the computer players behave (docs/reference/game-code/setup-lists-and-strategies.md).
  | 'economicStrategy'
  | 'militaryStrategy'
  | 'cityStrategy'
  | 'grandStrategy'
  | 'citySpecialization'
  | 'movementRate'
  | 'tacticalMove'
  | 'formation'
  | 'specialUnit'
  | 'command'
  | 'interfaceMode'
  | 'control'
  | 'replayGraph'
  | 'unitCombat'
  | 'goodyHut'
  | 'naturalWonder'
  | 'victory'
  | 'resolution'
  | 'leagueSession'
  | 'leagueName'
  | 'leagueProject'
  | 'leagueReward'
  // Left-out tables (docs/reference/game-code/other-settings.md): the three kinds of Great Work slot, the five
  // kinds of city-state and the six influence levels, changeable but never new.
  | 'greatWorkSlot'
  | 'cityStateKind'
  | 'cityStateStatus'
  // The rules the game sets after loading (PostDefines), keyed by the rule's name.
  | 'postDefine'
  | 'defines';

/** A promotion's own part, new or changed: "Needs one of these first" emptied (every PromotionPrereqOr slot NULL). */
interface PromotionExt {
  noPrereqOr?: boolean | undefined;
}

/**
 * The clone-and-author kinds: a new row copied from one of the game's own (`row.new`), its columns, lists, texts
 * (its help or effect text by its column, Civilopedia, a city-state's Adjective) and `icon`.
 */
export interface PromotionComponent extends ItemEditBase {
  area: 'promotion';
  row: BasedRow;
  ext: PromotionExt;
}
export interface PolicyComponent extends ItemEditBase {
  area: 'policy';
  row: BasedRow;
  ext: Record<string, never>;
}
export interface BeliefComponent extends ItemEditBase {
  area: 'belief';
  row: BasedRow;
  ext: Record<string, never>;
}
export interface GameSpeedComponent extends ItemEditBase {
  area: 'gameSpeed';
  row: BasedRow;
  ext: Record<string, never>;
}
export interface HandicapComponent extends ItemEditBase {
  area: 'handicap';
  row: BasedRow;
  ext: Record<string, never>;
}
/** A new project like the Manhattan Project (Projects; not the mod itself, which is a {@link ModProject}). */
export interface ProjectComponent extends ItemEditBase {
  area: 'project';
  row: BasedRow;
  ext: Record<string, never>;
}
export interface CityStateComponent extends ItemEditBase {
  area: 'cityState';
  row: BasedRow;
  ext: Record<string, never>;
}
/**
 * A new Great Work (GreatWorks): written fresh (`row.new` null), its kind a column of its row
 * (`GreatWorkClassType`: a writing, a piece of music, an artifact or a painting), its words its name and its `Quote`
 * text, a painting's picture its image place `image` (docs/reference/game-code/religions-great-works-routes.md).
 * No change area: the game's own works are never renamed or removed (the same note, W2).
 */
export interface GreatWorkComponent extends ItemEditBase {
  area: 'greatWork';
  row: FreshRow;
  ext: Record<string, never>;
}
/**
 * A new religion (Religions): written fresh (`row.new` null), appended after
 * the game's fourteen (ID 0 is the pantheon, which the game's code fixes); its words its name and Civilopedia text, its
 * big icon `icon`, its small icon in text the game's general religion symbol unless a file under Maps and media gives it one.
 * No change area.
 */
export interface ReligionComponent extends ItemEditBase {
  area: 'religion';
  row: FreshRow;
  ext: Record<string, never>;
}
/** A new city focus like Wealth or Research (Processes): what a city turns its production into while it works on it. */
export interface ProcessComponent extends ItemEditBase {
  area: 'process';
  row: BasedRow;
  ext: Record<string, never>;
}
/**
 * A new encyclopedia page (Concepts): a page of the encyclopedia's Game Concepts, in one of
 * its 25 sections, with a title (its name) and text (`texts.Summary`). Its row is written fresh: a game page has
 * nothing a new one would keep (docs/reference/game-code/encyclopedia-and-screens.md, Part 4).
 */
export interface ConceptComponent extends ItemEditBase {
  area: 'concept';
  row: FreshRow;
  ext: Record<string, never>;
}
/** A new unit type, like Melee or Mounted (UnitCombatInfos): based on the one whose promotions its units can take. */
export interface UnitCombatComponent extends ItemEditBase {
  area: 'unitCombat';
  row: BasedRow;
  ext: Record<string, never>;
}
/** A new ancient ruin reward (GoodyHuts): based on a game reward; texts Description (what the ruin says). */
export interface GoodyHutComponent extends ItemEditBase {
  area: 'goodyHut';
  row: BasedRow;
  ext: Record<string, never>;
}

/**
 * docs/reference/game-code/ruins-victories-congress.md: a victory, a World Congress resolution,
 * special session, name, project and project reward, each based on one of the game's rows (cloned, as a city focus).
 */
export interface VictoryComponent extends ItemEditBase {
  area: 'victory';
  row: BasedRow;
  ext: Record<string, never>;
}
/** A World Congress resolution (Resolutions): always voted on yes or no; what its proposer picks follows from its effects. */
export interface ResolutionComponent extends ItemEditBase {
  area: 'resolution';
  row: BasedRow;
  ext: Record<string, never>;
}
/** A World Congress special session (LeagueSpecialSessions), held when the world reaches its era. */
export interface LeagueSessionComponent extends ItemEditBase {
  area: 'leagueSession';
  row: BasedRow;
  ext: Record<string, never>;
}
/** A name the World Congress may take when its host changes (LeagueNames): words with the session number and the host's capital. */
export interface LeagueNameComponent extends ItemEditBase {
  area: 'leagueName';
  row: BasedRow;
  ext: Record<string, never>;
}
/** A World Congress project like the World's Fair (LeagueProjects), with its own city focus and the resolution that starts it. */
export interface LeagueProjectComponent extends ItemEditBase {
  area: 'leagueProject';
  row: BasedRow;
  ext: Record<string, never>;
}
/** A reward of a World Congress project (LeagueProjectRewards). */
export interface LeagueRewardComponent extends ItemEditBase {
  area: 'leagueReward';
  row: BasedRow;
  ext: Record<string, never>;
}
/**
 * A victory-points award (SmallAwards): points a team gets once for so many cities or a city of a size. The game has
 * none, so it is written fresh (`row.new` null). No change area.
 */
export interface VictoryAwardComponent extends ItemEditBase {
  area: 'victoryAward';
  row: FreshRow;
  ext: Record<string, never>;
}

/**
 * Who a leaning of this mod's own is for: every computer civilization, those and every city-state,
 * or every city-state only. The game's economic strategies can leave city-states out but not take them alone; only its
 * military strategies can (OnlyMinorCivs, CvMilitaryAI.cpp 2422), so a leaning for city-states only is written as one.
 */
export type AiLeaningWho = 'civilizations' | 'everyone' | 'cityStates';

/**
 * A leaning of every computer player: a strategy of this mod's own, whose name the game's code
 * does not know, so it is always on (CvEconomicAI.cpp 715-718, CvMilitaryAI.cpp 2542-2545), from a technology and until
 * one if set. Its lists are what the players and their cities lean toward; written fresh (generate/aiLeaning.ts).
 */
export interface AiLeaningComponent extends ItemEditBase {
  area: 'aiLeaning';
  row: FreshRow;
  ext: { who: AiLeaningWho };
}

/**
 * A new flavor (docs/reference/game-code/other-settings.md, "Flavors"): a goal of this mod's own that its
 * leaders, city-states and items can be given a value of. Only a name,
 * written fresh (`row.new` null) with INSERT OR IGNORE, so several mods may declare the same goal
 * (generate/flavor.ts). Only the leaders and items that name it weigh it.
 */
export interface FlavorComponent extends ItemEditBase {
  area: 'flavor';
  row: FreshRow;
  ext: Record<string, never>;
}

/**
 * Rows of another mod's list (core/otherMods.ts): rows added to, and rows of that mod's removed from, a table
 * another mod makes that hangs on no item of the game (a list of options, say), edited
 * through the columns 5CAM read of it. Written fresh: no row of its own; its rows are its `lists[ext.table]`
 * (generate/otherModList.ts). `ext.mod` is the id of the mod, as the rule naming it holds it.
 */
export interface OtherModListComponent extends ItemEditBase {
  area: 'otherModList';
  row: FreshRow;
  ext: { mod: string; table: string };
}

/** A change's own parts: a promotion's emptied "Needs one of these first"; the global rules' "Find a rule" words (not written to the mod). */
interface TweakExt {
  /** Available only for a change to an existing civilization. */
  gameplayRules?: import('./gameplay').GameplayRule[];
  noPrereqOr?: boolean | undefined;
  ruleFilter?: string | undefined;
}

/**
 * A change to one of the game's own rows (`row.existing`, '' for the global rules, whose `columns` are rule names
 * and values): its columns are UPDATEs of that row, its lists add to and remove from the row's lists, its texts
 * (a new name, a new description, other words) are written under keys of its own.
 */
export interface TweakComponent extends ItemEditBase {
  area: TweakTarget;
  row: ExistingRow;
  ext: TweakExt;
}

/** Every new item (everything but a change to the game's own). */
export type NewComponent =
  | CivilizationComponent
  | UnitComponent
  | BuildingComponent
  | ImprovementComponent
  | ResourceComponent
  | TechnologyComponent
  | EraComponent
  | PromotionComponent
  | PolicyComponent
  | BeliefComponent
  | GameSpeedComponent
  | HandicapComponent
  | ProjectComponent
  | CityStateComponent
  | GreatWorkComponent
  | ReligionComponent
  | ProcessComponent
  | ConceptComponent
  | UnitCombatComponent
  | GoodyHutComponent
  | VictoryComponent
  | VictoryAwardComponent
  | ResolutionComponent
  | LeagueSessionComponent
  | LeagueNameComponent
  | LeagueProjectComponent
  | LeagueRewardComponent
  | AiLeaningComponent
  | FlavorComponent
  | OtherModListComponent;

export type ModComponent = NewComponent | TweakComponent;

/** The component of a kind ('tweak': a change). */
export type ComponentOfKind<K extends ComponentKind> = K extends 'tweak' ? TweakComponent : Extract<NewComponent, { area: K }>;

/** Whether an item is a change to one of the game's own rows (a type guard over the whole component). */
export function isTweak(c: ModComponent): c is TweakComponent {
  return 'existing' in c.row;
}

/** Whether an item is a new item of kind `k`. */
export function isNew<K extends NewKind>(c: ModComponent, k: K): c is Extract<NewComponent, { area: K }> {
  return c.area === k && 'new' in c.row;
}

/** Its kind for the side list, the registry and the editors: a new item's own, 'tweak' for a change. */
export function kindOf(c: Pick<ItemEditBase, 'area' | 'row'>): ComponentKind {
  return 'existing' in c.row ? 'tweak' : (c.area as NewKind);
}

/** A new item's base row (undefined for a change). */
export function basedOn(c: Pick<ItemEditBase, 'row'>): string | undefined {
  return 'new' in c.row ? (c.row.new ?? undefined) : undefined;
}

/** Whether a new item starts with none of its base's effects. */
export function noCopiedEffects(c: Pick<ItemEditBase, 'row'>): boolean | undefined {
  return 'noCopiedEffects' in c.row ? c.row.noCopiedEffects : undefined;
}

/** A new item based on a row of its table: a `BasedRow` (it may start with none of that row's effects) or a `CopiedRow` (copied whole). */
export type BasedRowComponent = Extract<NewComponent, { row: BasedRow }> | Extract<NewComponent, { row: CopiedRow }>;

/**
 * The format a project file is saved in; {@link ModProject} values in memory are always migrated up to it. Raised when an
 * older app would lose work by opening the file, so that it refuses it. What each format changed is in
 * docs/codebase/data-model.md ("The formats"); core/migrate.ts reads the older ones.
 */
export const CURRENT_FORMAT_VERSION = 16;

export interface ModProject {
  /**
   * Project file format version, for forwards-compatible migrations. Always
   * {@link CURRENT_FORMAT_VERSION} once loaded — older files are migrated up at
   * load time (see core/migrate).
   */
  formatVersion: number;
  properties: ModProperties;
  components: ModComponent[];
  assets: ArtAsset[];
  /** Maps, supporting art and precise edits performed after the guided components. */
  pack?: import('./packFiles').ProjectPack;
}

/** A single file in the built mod, path relative to the mod folder. */
export interface BuiltFile {
  path: string;
  /** Text files are stored as strings; binary (DDS) as Uint8Array. */
  content: string | Uint8Array;
  /** Whether the file must be imported into the game's virtual file system. */
  importIntoVFS: boolean;
  /** Whether OnModActivated should run this file as a database update. */
  updateDatabase: boolean;
}

/** The {@link ValidationIssue} `code` of an added row whose key is not chosen or typed yet: it waits while the row is filled in. */
export const ROW_KEY_MISSING = 'row-key-missing';

export interface ValidationIssue {
  /** Destination for project tools which do not belong to one component. */
  page?: 'page:media' | 'page:tables';
  severity: 'error' | 'warning';
  componentId: string | null;
  message: string;
  /** A stable name for an issue the UI treats specially (shown in place, not in the summary; {@link ROW_KEY_MISSING}). */
  code?: string;
  /**
   * The key of the box the message is about ({@link textKey}: a column, a list's table, `texts.<column>`,
   * `assets.<place>`, `row`, `ext.<part>`, or a hook's own key), so the UI can link to it ("Go to"). Absent when the
   * issue is about the component as a whole.
   */
  field?: string;
  /**
   * A warning about something not filled in yet (a name, an icon, a description), not about something wrong. The editor
   * and the side list say it as "still to do" beside the real warnings; it is a warning everywhere else, at export too.
   */
  todo?: true;
  /**
   * For a problem about one row a list adds (a list drawn a row each): its place among the added rows, so "Go to" lands
   * on that row (`<field>#<row>`, the key the list field gives the row), falling back to the list.
   */
  row?: number;
}

/*
 * The keys boxes go by ("Go to", problem markers, a tab's fields, the reach checks). A box is keyed by
 * what it edits in the item edit ({@link ItemEditBase}): a column by its name, a list by its table, a text by
 * `texts.<column>`, an image by `assets.<place>`, what a new item starts from or a change edits by `row` ("Start with
 * no copied effects" by `row.noCopiedEffects`), an area's own part by `ext.<part>` and a linked edit's by its path
 * (`ext.leader.name`, `ext.leader.assets.icon`, `ext.ability.texts.Description`, `ext.ability.columns`), the change
 * area by `area`. A hook's control over several of those is keyed by its own name (`whoseLand`, `cityLook`,
 * `startBias`, `uniques`).
 */

/** The key of the box of a text, by the column the game reads it from. */
export function textKey(column: string): string {
  return `texts.${column}`;
}

/** The key of the box of an image, by its place. */
export function assetKey(place: string): string {
  return `assets.${place}`;
}

/** An item's words in a text column, '' when it has none. */
export function textOf(c: { texts: Texts }, column: string): string {
  // Words only: anything else (a value no load lets in, held in memory) reads as none.
  const w = c.texts[column];
  return typeof w === 'string' ? w : '';
}

/**
 * The column a new item's help or effect text is: Help, or for a belief (whose name is its ShortDescription) its
 * Description, as the game's beliefs hold their effect text.
 */
export function helpTextColumn(area: Area): string {
  // A belief's effect text is its Description; an encyclopedia page's text is its Summary; an ancient ruin reward's
  // name is its ChooseDescription and its Description what the ruin says when found.
  return area === 'belief' || area === 'goodyHut' ? 'Description' : area === 'concept' ? 'Summary' : 'Help';
}

/** A new item's help or effect text ({@link helpTextColumn}), '' when it has none. */
export function helpTextOf(c: { area: Area; texts: Texts }): string {
  return textOf(c, helpTextColumn(c.area));
}

/** Texts with one column's words set; '' takes the column out (it then keeps what it starts with). */
export function withText(texts: Texts, column: string, words: string): Texts {
  const next = { ...texts };
  if (words === '') delete next[column];
  else next[column] = words;
  return next;
}

/** Every imported image an item uses (its `assets`, and a civilization's leader's portrait). */
export function assetIdsOf(c: { assets: Assets; ext?: unknown }): string[] {
  const ext = c.ext as { leader?: { assets?: Assets } } | undefined;
  // A picture's fit (`<place>.fit`, art/pictures.ts) sits beside it in the same record and is not an image.
  return [...Object.entries(c.assets), ...Object.entries(ext?.leader?.assets ?? {})]
    .filter(([key]) => !key.endsWith('.fit'))
    .map(([, id]) => id)
    .filter((id) => typeof id === 'string' && id !== '');
}

/** Images with one place's set; null takes it out. */
export function withAsset(assets: Assets, place: string, assetId: string | null): Assets {
  const next = { ...assets };
  // Removing a picture takes its fit with it (`<place>.fit`, art/pictures.ts). A new picture keeps it here; the picker
  // (renderer PicturePicker) then drops it unless the new picture has the last one's shape, wider or taller.
  if (assetId === null) {
    delete next[place];
    delete next[`${place}.fit`];
  } else next[place] = assetId;
  return next;
}
