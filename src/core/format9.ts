/**
 * The shapes project format 9 saved, frozen for the migrations that read older files
 * (core/migrate.ts). The app's own shape is the one item edit of format 10 (./types.ts); every
 * migration up to format 9 still works on these, and `migrateV9toV10` turns them into item edits. Never changed:
 * a file of format 9 or older is read through them exactly as the format-9 app read it.
 */

import type { ChildRowsEdit, ComponentKind, ModProperties, ArtAsset, RGBColor, YieldKey } from './types';

interface BaseComponent {
  id: string;
  kind: ComponentKind;
  /** Display name, e.g. "Atlantis" or "Sky Fortress". */
  name: string;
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
  /**
   * Its edits of the columns of its own row, by real column name (Units.Combat is `Combat`): a value sets the
   * column, `null` sets it to nothing, a column left out keeps the value it starts with (the row it is based on,
   * the game's row for a change, or a new row's starting value). Every kind holds its columns here: a change, a
   * cloned kind, and since format 9 a new unit, building, resource, technology, improvement, era and
   * civilization (its own row; its leader's are `leaderChanges`, its ability's `trait.modifiers`), whose boxes
   * were typed fields until format 8 and whose other columns were `extraColumns`.
   */
  changes: Record<string, string | number | boolean | null>;
  /**
   * Child-table rows this component adds or removes, by table name
   * ('Building_YieldModifiers'), on top of the rows it starts with from the item
   * it is based on (see src/core/schema/childTables). An added row replaces a
   * row it starts with that has the same key; a removed key deletes that row.
   * Optional, so older project files load unchanged.
   */
  childRows?: Partial<Record<string, ChildRowsEdit>> | undefined;
}

interface TraitDef {
  /** Display name of the trait, e.g. "Children of the Sea". */
  name: string;
  /**
   * Stable SCREAMING_SNAKE fragment for the trait's database `Type` (TRAIT_…),
   * frozen on first save like {@link BaseComponent.dbName}, so renaming the trait
   * never moves its identity. Absent on not-yet-saved/pre-v3 projects, where it
   * derives from {@link name} (falling back to "<Civ> Trait").
   */
  dbName?: string;
  /** Short description of what the trait does, shown in game setup. */
  description: string;
  /**
   * Columns on the Traits table to set, e.g. { WonderProductionModifier: 20 }.
   * Keys must be real Traits columns; the UI offers a curated list of common
   * ones plus an advanced any-column picker (which is why a value may also be a
   * string for the rare text-valued column).
   */
  modifiers: Record<string, number | boolean | string>;
  // Its free building (Traits.FreeBuilding, the building's own Type: the game reads it as a building,
  // CvTraitClasses.cpp 952-955, so it is not a class), its free unit (Traits.FreeUnit, a unit class, written with
  // the technology that gives it in the companion SQL, after this mod's units exist) and that technology
  // (Traits.FreeUnitPrereqTech, written only with a free unit) are `modifiers` (format 9; typed `freeBuilding`,
  // `freeUnit` as a unit's Type, and `freeUnitPrereqTech` until format 8).
  // Its lists (yields from worked improvements, unimproved features and specialists, free promotions for every
  // unit, strategic resources by terrain) are the civilization's `childRows` of the Trait_* tables (format 8;
  // typed fields until format 7).
}

export interface CivilizationComponent extends BaseComponent {
  kind: 'civilization';
  /** Adjective, e.g. "Atlantean". */
  adjective: string;
  /** Short description shown in lists, defaults to "<name> Empire". */
  shortDescription: string;
  leaderName: string;
  /**
   * Stable SCREAMING_SNAKE fragment for the leader's database `Type` (LEADER_…),
   * frozen on first save like {@link BaseComponent.dbName}, so renaming the leader
   * never moves its identity. Absent on not-yet-saved/pre-v3 projects, where it
   * derives from {@link leaderName}.
   */
  leaderDbName?: string;
  /**
   * Its leader's edits of the Leaders row, by column (format 9; a typed `personality` until format 8). The leader
   * row is written fresh: a personality column left out is written at the new leader's starting value
   * (`LEADER_START`, 6 or 5), as format 8's factory filled it.
   */
  leaderChanges?: Record<string, string | number | boolean | null> | undefined;
  // Its leader's AI goals and attitudes are its `childRows` of Leader_Flavors and Leader_*CivApproachBiases: every
  // goal and attitude starts at 5 (the lists' starting rows), a set one replaces it (format 8; typed until format 7).
  trait: TraitDef;
  primaryColor: RGBColor;
  secondaryColor: RGBColor;
  // Its city and spy names are its `childRows` of Civilization_CityNames (in order: the first is the capital's)
  // and Civilization_SpyNames (format 8; typed `cityNames` and `spyNames` until format 7).
  /** Dawn of Man (game start) voiceover text. */
  dawnOfManQuote: string;
  /** Civilopedia history paragraph. */
  civilopediaText: string;
  /**
   * Existing civilization whose visual identity (art define, art style,
   * soundtrack hooks) is borrowed via SQL at activation time. This is how the
   * mod stays stable without shipping custom 3D art. The editor's "Looks
   * like". Empty on a new civilization until chosen: validation warns, and the
   * generator uses Greece meanwhile so the mod still loads.
   */
  borrowArtFromCiv: string;
  /**
   * The look of its cities (Civilizations.ArtStyleType, ArtStylePrefix and
   * ArtStyleSuffix, as one of the sets the game's civilizations use: CITY_LOOKS);
   * blank follows "Looks like". Art only.
   */
  cityLook?: string | null | undefined;
  /**
   * Existing leader whose leader-scene art is borrowed the same way. "Looks
   * like" sets it to that civilization's leader; empty follows Looks like.
   */
  borrowSceneFromLeader: string;
  /** Color civ icon (square PNG, ideally 256x256). */
  iconAssetId: string | null;
  /** White-on-transparent symbol; derived from the color icon when absent. */
  alphaIconAssetId: string | null;
  /** Leader portrait (square PNG). */
  leaderIconAssetId: string | null;
  /** Dawn of Man fullscreen image (1024x768 PNG), optional. */
  dawnOfManImageAssetId: string | null;
  // Its start bias (Civilization_Start_Along_Ocean, _Along_River, _Region_Priority, _Region_Avoid) and its
  // preferred religion (Civilization_Religions) are its `childRows` (format 8; typed fields until format 7).
  /**
   * @deprecated Removed in format v5. A civ's uniques are derived from each
   * child component's `availability.civilizationComponentId` (the single source
   * of truth) — see `uniquesForCivilization`. Kept optional only so format-v4
   * files still type-check while being migrated; never written by current code.
   */
  uniqueComponentIds?: string[];
}

type UnitAvailability =
  | { mode: 'unique'; civilizationComponentId: string | null }
  | { mode: 'everyone' };

interface UnitComponent extends BaseComponent {
  kind: 'unit';
  /**
   * Base-game unit this one is cloned from (stats, AI behaviour, art, sounds).
   * Cloning via SQL at activation time keeps the mod compatible with whatever
   * game version/DLC the player has.
   */
  cloneFromUnit: string;
  /** Start with none of the base's effect rows: AI wishes and sounds are still copied. */
  noCopiedEffects?: boolean | undefined;
  availability: UnitAvailability;
  // Its strength, moves, cost and technologies are `changes` of its Units row (format 9; typed until format 8).
  helpText: string;
  strategyText: string;
  civilopediaText: string;
  // Its free promotions, yields from kills and AI wishes are its `childRows` of Unit_FreePromotions,
  // Unit_YieldFromKills and Unit_Flavors (format 8; typed fields until format 7).
  iconAssetId: string | null;
}

type BuildingAvailability =
  | { mode: 'unique'; civilizationComponentId: string | null }
  | { mode: 'everyone' }
  | { mode: 'wonder' }
  /** One per civilization (BuildingClasses.MaxPlayerInstances = 1), like the Heroic Epic. */
  | { mode: 'national' }
  /**
   * Nobody can build it (Cost -1, no technology): it is only given free, by a
   * unique ability's or policy's free building or another building's
   * FreeBuilding, the carrier-building pattern. Its class has no limits.
   */
  | { mode: 'freeOnly' };

interface BuildingComponent extends BaseComponent {
  kind: 'building';
  cloneFromBuilding: string;
  /** Start with none of the base's effect rows: AI wishes and sounds are still copied. */
  noCopiedEffects?: boolean | undefined;
  availability: BuildingAvailability;
  // Its cost, upkeep, technology, specialist and Great Work slots, enhancing technology, free building (by class)
  // and placement rules are `changes` of its Buildings row (format 9; typed until format 8, the placement as a
  // `placement` list and `placementRules`).
  // Its lists (yields, keyed yields, sea-tile yields, nearby resources, required buildings, free units,
  // tech-enhanced yields, AI wishes) are its `childRows` (format 8; typed fields until format 7).
  helpText: string;
  strategyText: string;
  civilopediaText: string;
  /**
   * The wonder's quote, as words (written to a TXT_KEY_…_QUOTE key in
   * Buildings.Quote). Empty keeps the quote of the building it is based on.
   * (Optional so older project files still load.)
   */
  quote?: string | undefined;
  iconAssetId: string | null;
}

interface TechnologyComponent extends BaseComponent {
  kind: 'technology';
  // Its cost, era and place in the tree (Cost, Era, GridX, GridY) are `changes` of its Technologies row, which is
  // written fresh: a new one starts with all four set (format 9; typed until format 8).
  // What it requires is its `childRows` of Technology_PrereqTechs (format 8; a typed `prereqTechs` until format 7).
  /**
   * Base technologies that will now also need this one ("Leads to"): each gets a
   * Technology_PrereqTechs row naming this technology, so it sits inside the tree.
   */
  leadsTo?: string[] | undefined;
  helpText: string;
  quote: string;
  civilopediaText: string;
  iconAssetId: string | null;
}

interface EraComponent extends BaseComponent {
  kind: 'era';
  /**
   * Existing era whose pacing/cost columns are cloned. New eras are appended
   * after the Future Era; reordering existing eras is not supported because
   * the game indexes eras by row order (see docs/civ5-notes.md).
   */
  cloneFromEra: string;
  // Its research cost (%) when a game starts in it is Eras.ResearchPercent of its `changes` (format 9).
}

type ImprovementAvailability =
  | { mode: 'unique'; civilizationComponentId: string | null }
  | { mode: 'everyone' };

/**
 * A worker-built tile improvement authored from scratch. The Improvements row is
 * cloned from an existing improvement so it inherits that improvement's 3D
 * landmark + strategic-view art (its ArtDefineTag), placement behaviour, and
 * sensible column defaults at activation time — the same borrow-for-stability
 * trick units/buildings use, with no custom 3D assets. The new yields, valid
 * terrains, and a worker build action are then authored fresh.
 */
interface ImprovementComponent extends BaseComponent {
  kind: 'improvement';
  /** Existing improvement whose art and column defaults are cloned (IMPROVEMENT_*). */
  cloneFromImprovement: string;
  /** Whether everyone can build it, or only one civilization (Improvements.SpecificCivRequired/CivilizationType). */
  availability: ImprovementAvailability;
  /** Units that can build it (Unit_Builds), e.g. UNIT_WORKER. */
  builderUnits: string[];
  /** Technology that unlocks the build action (Builds.PrereqTech); null = from the start. */
  prereqTech: string | null;
  // Where it can be built (terrains, features without removing them), its tile yields and its yields after a
  // technology are its `childRows` of Improvement_ValidTerrains, _ValidFeatures, _Yields and _TechYieldChanges
  // (format 8; typed fields until format 7).
  // Its gold for pillaging and "Also on hills" (HillsMakesValid, which also writes the hills terrain row, as the
  // Mine has) are `changes` of its Improvements row (format 9; typed until format 8).
  /** Worker turns to build it (Builds.Time); null uses a default. */
  buildTime: number | null;
  /** Gold paid to start its build (Builds.Cost); blank or 0 is free, as every game build is. */
  buildGoldCost?: number | null | undefined;
  /** More gold for each improvement the player has (Builds.CostIncreasePerImprovement). */
  buildGoldPerImprovement?: number | null | undefined;
  /** A land unit that has embarked may build it on a water tile (Builds.CanBeEmbarked). */
  buildWhileEmbarked?: boolean | undefined;
  helpText: string;
  civilopediaText: string;
  iconAssetId: string | null;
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

/** How an improvement's build action is written; see `ImprovementComponent.buildStyle`. */
type ImprovementBuildStyle = 'worker' | 'instant';

/** One Improvement_ResourceType_Yields row of an improvement: +amount of a yield on a resource. */
interface ImprovementResourceYield {
  /** RESOURCE_* (a base resource or one this project adds). */
  resourceType: string;
  yieldType: YieldKey;
  amount: number;
}

/**
 * A map resource authored from scratch. The Resources row (and its yield/flavor/
 * improvement-link child rows) is cloned from an existing resource, so the new
 * resource inherits that resource's art (ArtDefineTag), its placement columns
 * (read only by World Builder's random placement, which ready-made maps with
 * random resources run: the random map scripts never place a resource a mod
 * adds) and the improvement that works it. Identity,
 * class, happiness, and yields are then overridden.
 */
interface ResourceComponent extends BaseComponent {
  kind: 'resource';
  /** Existing resource whose art, placement, and improvement link are cloned (RESOURCE_*). */
  cloneFromResource: string;
  /** Start with none of the base's effect rows: AI wishes and sounds are still copied. */
  noCopiedEffects?: boolean | undefined;
  // Its kind (ResourceClassType, which also writes its ResourceUsage and, when no happiness is set, the kind's
  // happiness) and its happiness are `changes` of its Resources row (format 9; typed until format 8).
  // Its tile yields are its `childRows` of Resource_YieldChanges (format 8; a typed `yields` map until format 7).
  helpText: string;
  civilopediaText: string;
  iconAssetId: string | null;
}

/**
 * The areas of the base game a tweak can edit. Each maps to one gameplay
 * table; 'defines' is the global-rules table (Defines), whose rows are
 * Name/Value pairs rather than typed objects.
 */
type TweakTarget =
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
  | 'civilization'
  | 'specialist'
  | 'terrain'
  | 'feature'
  | 'build'
  | 'defines';

/**
 * A wholly new row created by cloning an existing one of the same table and
 * renaming/retuning it — the way new units/buildings are made, generalised to
 * the tables that have no richer dedicated editor: promotions, social policies,
 * religious beliefs, game speeds and difficulty levels. The clone keeps the
 * source's column defaults; `changes` (featured stat fields plus the advanced
 * any-column list) are applied on top, exactly like a Base-Game Tweak.
 */
interface ClonedRowComponentBase extends BaseComponent {
  /** Source row Type to clone its column defaults from (e.g. PROMOTION_BLITZ). */
  cloneFrom: string;
  /** Start with none of the base's effect rows: AI wishes are still copied. */
  noCopiedEffects?: boolean | undefined;
  helpText: string;
  civilopediaText: string;
  // Its column edits are `changes` (BaseComponent), validated against the table's real columns.
  /** Custom icon for tables that have an IconAtlas (promotions, policies). */
  iconAssetId: string | null;
}
interface PromotionComponent extends ClonedRowComponentBase {
  kind: 'promotion';
  /**
   * Needs no promotion first, although the one it is based on does: every
   * PromotionPrereqOr1…9 slot is cleared. (The editor's "Needs one of these
   * first" list emptied; a list it sets is written to `changes`.)
   */
  noPrereqOr?: boolean | undefined;
}
interface PolicyComponent extends ClonedRowComponentBase {
  kind: 'policy';
}
interface BeliefComponent extends ClonedRowComponentBase {
  kind: 'belief';
}
interface GameSpeedComponent extends ClonedRowComponentBase {
  kind: 'gameSpeed';
}
interface HandicapComponent extends ClonedRowComponentBase {
  kind: 'handicap';
}
/** A new project like the Manhattan Project or the Apollo Program (table Projects), not the mod itself. */
interface ProjectComponent extends ClonedRowComponentBase {
  kind: 'project';
}
/**
 * A new city-state (table MinorCivilizations). Its name
 * is its Description, ShortDescription and first city name; `adjective` its
 * Adjective ("Genevan"); `civilopediaText` the history block of its
 * Civilopedia page. It has no help text and no icon of its own.
 */
interface CityStateComponent extends ClonedRowComponentBase {
  kind: 'cityState';
  /** Its adjective ("Genevan"); empty writes its name. */
  adjective: string;
}

/**
 * A change to something that already exists in the base game (or an
 * expansion). Tweaks are pure table edits — SQL UPDATEs against the row the
 * player's game actually has — so they need no Lua, survive patches, and a
 * tweak against content the player doesn't own degrades to a no-op.
 */
interface TweakComponent extends BaseComponent {
  kind: 'tweak';
  target: TweakTarget;
  /** Type string of the edited row (e.g. UNIT_SWORDSMAN). Unused for 'defines'. */
  targetType: string;
  // Its `changes` (BaseComponent) are column -> new value on the target table's row. For 'defines' the keys are
  // rule names (Defines.Name) and the values their new Defines.Value, validated against the real table columns
  // and rule names.
  /** Optional new display name; empty keeps the original. Not for 'defines'. */
  rename: string;
  /**
   * Optional new tooltip and Civilopedia text (the area's Help column; a
   * belief's or unique ability's Description). The game does not rewrite its
   * own text when numbers change, so this is where a tweak says what it does
   * now. Blank keeps the game's text. Optional, so older files load.
   */
  description?: string | undefined;
  /**
   * New words for other text columns of the row its area lists
   * (TweakTargetInfo.textColumns: a city-state's adjective and history), by
   * column. Blank keeps the game's text. Optional, so older files load.
   */
  texts?: Record<string, string> | undefined;
  /**
   * Global rules only: the words the rules tab is narrowed to ("friends,
   * allies"), a beginner's way to find a rule among about 1,700. Not written to
   * the mod. Optional, so older files load.
   */
  ruleFilter?: string | undefined;
  /**
   * Promotion target only: needs no promotion first, although the game's
   * promotion does. Every PromotionPrereqOr1…9 slot is set to NULL. (The
   * editor's "Needs one of these first" list emptied; a list it sets is
   * written to `changes`, and the slots it leaves out are cleared.) Optional,
   * so older files load.
   */
  noPrereqOr?: boolean | undefined;
  // A change's lists (free promotions, a building's yields, free units, …) are
  // its `childRows`, as any list of the game row it changes (format 7; until
  // format 6 ten of them were typed add-on fields, see core/migrate.ts).
}

export type ModComponent =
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
  | TweakComponent;

/**
 * The mod properties as formats 1-10 held them: the two expansion tick boxes, not a choice per package (format 11,
 * src/core/migrate.ts migrateV10toV11).
 */
export type Format10Properties = Omit<ModProperties, 'packages'> & {
  /** Require the Gods & Kings expansion. */
  requiresGodsAndKings: boolean;
  /** Require the Brave New World expansion. */
  requiresBraveNewWorld: boolean;
};

/** A project as format 9 (and every older format, once back-filled) held it. */
export interface ModProject {
  formatVersion: number;
  properties: Format10Properties;
  components: ModComponent[];
  assets: ArtAsset[];
}

/** The component kinds authored by cloning a row of their table (see ClonedRowComponentBase). */
export const CLONED_ROW_KINDS = ['promotion', 'policy', 'belief', 'gameSpeed', 'handicap', 'project', 'cityState'] as const;

/**
 * The kinds format 9 knew (a Great Work, a religion, a city focus, a unit type, an ancient
 * ruin reward, an encyclopedia page, a victory and the World Congress's came with format 10, so no format-9
 * file holds one).
 */
export type Format9Kind = Exclude<ComponentKind, 'greatWork' | 'religion' | 'process' | 'concept' | 'unitCombat' | 'goodyHut' | 'victory' | 'victoryAward' | 'resolution' | 'leagueSession' | 'leagueName' | 'leagueProject' | 'leagueReward' | 'aiLeaning' | 'flavor' | 'otherModList'>;

/**
 * What the format-9 app's factory made for each kind (its `create()`, ids left out): the back-fill an older file gets
 * before any migration reads it, as the format-9 app's loader gave it. Frozen here so a later factory never changes
 * how an old file is read. Only the kinds format 9 had (`Format9Kind`).
 */
export const FORMAT_9_DEFAULTS: Readonly<Record<Format9Kind, Readonly<Record<string, unknown>>>> = {
  "civilization": {
    "kind": "civilization",
    "name": "New Civilization",
    "adjective": "",
    "shortDescription": "",
    "leaderName": "New Leader",
    "changes": {},
    "trait": {
      "name": "",
      "description": "",
      "modifiers": {}
    },
    "primaryColor": {
      "r": 30,
      "g": 60,
      "b": 130
    },
    "secondaryColor": {
      "r": 235,
      "g": 235,
      "b": 235
    },
    "dawnOfManQuote": "",
    "civilopediaText": "",
    "borrowArtFromCiv": "",
    "borrowSceneFromLeader": "",
    "iconAssetId": null,
    "alphaIconAssetId": null,
    "leaderIconAssetId": null,
    "dawnOfManImageAssetId": null
  },
  "unit": {
    "kind": "unit",
    "name": "New Unit",
    "cloneFromUnit": "UNIT_SWORDSMAN",
    "availability": {
      "mode": "everyone"
    },
    "changes": {},
    "helpText": "",
    "strategyText": "",
    "civilopediaText": "",
    "iconAssetId": null
  },
  "building": {
    "kind": "building",
    "name": "New Building",
    "cloneFromBuilding": "BUILDING_LIBRARY",
    "availability": {
      "mode": "everyone"
    },
    "changes": {},
    "helpText": "",
    "strategyText": "",
    "civilopediaText": "",
    "iconAssetId": null
  },
  "improvement": {
    "kind": "improvement",
    "name": "New Improvement",
    "cloneFromImprovement": "IMPROVEMENT_FARM",
    "availability": {
      "mode": "everyone"
    },
    "builderUnits": [
      "UNIT_WORKER"
    ],
    "prereqTech": null,
    "childRows": {
      "Improvement_ValidTerrains": {
        "added": [
          {
            "TerrainType": "TERRAIN_GRASS"
          },
          {
            "TerrainType": "TERRAIN_PLAINS"
          },
          {
            "TerrainType": "TERRAIN_DESERT"
          }
        ]
      }
    },
    "changes": {},
    "buildTime": null,
    "helpText": "",
    "civilopediaText": "",
    "iconAssetId": null
  },
  "resource": {
    "kind": "resource",
    "name": "New Resource",
    "cloneFromResource": "RESOURCE_WHEAT",
    "changes": {},
    "helpText": "",
    "civilopediaText": "",
    "iconAssetId": null
  },
  "technology": {
    "kind": "technology",
    "name": "New Technology",
    "changes": {
      "Cost": 40,
      "Era": "ERA_ANCIENT",
      "GridX": 2,
      "GridY": 5
    },
    "childRows": {
      "Technology_PrereqTechs": {
        "added": [
          {
            "PrereqTech": "TECH_ANIMAL_HUSBANDRY"
          }
        ]
      }
    },
    "helpText": "",
    "quote": "",
    "civilopediaText": "",
    "iconAssetId": null
  },
  "era": {
    "kind": "era",
    "name": "New Era",
    "cloneFromEra": "ERA_FUTURE",
    "changes": {}
  },
  "promotion": {
    "kind": "promotion",
    "name": "New Promotion",
    "cloneFrom": "PROMOTION_ANTI_HELICOPTER",
    "helpText": "",
    "civilopediaText": "",
    "changes": {},
    "iconAssetId": null
  },
  "policy": {
    "kind": "policy",
    "name": "New Policy",
    "cloneFrom": "POLICY_ARISTOCRACY",
    "helpText": "",
    "civilopediaText": "",
    "changes": {
      "GridX": 2,
      "GridY": 1
    },
    "iconAssetId": null
  },
  "belief": {
    "kind": "belief",
    "name": "New Belief",
    "cloneFrom": "BELIEF_GODDESS_HUNT",
    "helpText": "",
    "civilopediaText": "",
    "changes": {},
    "iconAssetId": null
  },
  "gameSpeed": {
    "kind": "gameSpeed",
    "name": "New Game Speed",
    "cloneFrom": "GAMESPEED_MARATHON",
    "helpText": "",
    "civilopediaText": "",
    "changes": {},
    "iconAssetId": null
  },
  "handicap": {
    "kind": "handicap",
    "name": "New Difficulty",
    "cloneFrom": "HANDICAP_SETTLER",
    "helpText": "",
    "civilopediaText": "",
    "changes": {},
    "iconAssetId": null
  },
  "project": {
    "kind": "project",
    "name": "New Project",
    "cloneFrom": "PROJECT_APOLLO_PROGRAM",
    "helpText": "",
    "civilopediaText": "",
    "changes": {},
    "iconAssetId": null,
    "childRows": {
      "Project_Flavors": {
        "added": [
          {
            "FlavorType": "FLAVOR_SPACESHIP",
            "Flavor": 0
          }
        ]
      }
    }
  },
  "cityState": {
    "kind": "cityState",
    "name": "New City-State",
    "cloneFrom": "MINOR_CIV_RIGA",
    "helpText": "",
    "civilopediaText": "",
    "changes": {},
    "iconAssetId": null,
    "adjective": ""
  },
  "tweak": {
    "kind": "tweak",
    "name": "Warrior changes",
    "target": "unit",
    "targetType": "UNIT_WARRIOR",
    "changes": {},
    "rename": ""
  }
};

/**
 * The format-9 loader's back-fill (its `normalizeComponent`): each missing field from the format-9 factory; never a
 * list edit (`childRows`) or a leader's edits; an item's column edits empty when none is saved, except a change's and
 * a cloned kind's, which took the factory's (a new policy's square); a civilization's trait and colours one level deeper.
 */
export function normalizeFormat9Component(c: ModComponent): ModComponent {
  const defaults = structuredClone(FORMAT_9_DEFAULTS[c.kind as Format9Kind] ?? {}) as Record<string, unknown>;
  delete defaults.childRows;
  if (c.kind !== 'tweak' && !(CLONED_ROW_KINDS as readonly string[]).includes(c.kind)) defaults.changes = {};
  delete defaults.leaderChanges;
  const merged: Record<string, unknown> = { ...defaults, ...c };
  for (const key of ['trait', 'primaryColor', 'secondaryColor'] as const) {
    const def = defaults[key];
    const value = (c as unknown as Record<string, unknown>)[key];
    if (isPlainRecord(def) && isPlainRecord(value)) merged[key] = { ...def, ...value };
  }
  return merged as unknown as ModComponent;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
