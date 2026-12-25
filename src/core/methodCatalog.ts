/**
 * Method catalogue — the descriptive registry of every effect the generators
 * emit.
 *
 * Each generated effect has a {@link MethodDef} record (id, label, category, mechanism, tables, limitations)
 * plus a {@link MethodDef.detect} usage function. It only describes; the generators do not read it. What it is for:
 *
 *   - the build audit manifest reports *every* method a mod uses, not just the
 *     three first-class keyed-yield ones (see core/manifest);
 *   - docs/methods.md is generated from the full catalogue (see {@link renderCatalogDocs});
 *   - a test can assert every component kind and every generated effect is covered.
 *
 * The three building keyed-yield methods are defined in core/methods; here they
 * are made into catalogue records like the others.
 *
 * Free of React and Electron, like the rest of core.
 */

import { audioPlaces } from './art/audio';
import { leaderTheme, ownThemeMoods, soundtrackOf } from './civilizationMusic';
import { scatterOf } from './resourceScatter';
import { hasPluralName, PLURAL_NAME_KINDS } from './pluralName';

/** An item's background sound on the map: the tables it writes and what is not yet known. */
const AMBIENCE_TABLES = ['Audio_Sounds', 'Audio_2DSounds', 'Audio_SoundScapes', 'Audio_SoundScapeElements', 'Audio_SoundScapeElementScripts', 'Improvements'];
const AMBIENCE_LIMITS = [/* G431: the game looks the soundscape up when it loads the item; whether a mod's is there by then. */ 'The game may not play a mod’s sound here. Not tried in a game yet.', 'One background and one now-and-then recording per item; on a game item, the game’s own sounds of the other kind are kept.'];
const SELECTION_PLACES = new Set(['selectSound', 'firstSelectSound']);
import { gameTableOf } from './schema/listTables';
import { TWEAK_TABLE_NAMES, TWEAK_TARGETS, tweakTargetInfo } from './schema/tweaks';
import { changeText } from './schema/areas';
import { requiredPackages, type PackageNeed } from './schema/packages';
import { packageNeeds } from './validate';
import { COMPONENT_DEFS } from './registry';
import { otherModUses } from './validate/otherMods';
import { prereqOrClears } from './schema/promotionPrereqOr';
import { CLONED_KINDS, cloneChildTables } from './schema/cloneCoverage';
import { allChildTableSpecs, childTableSpec } from './schema/childTables';
import { EFFECT_COLUMNS } from './schema/resolutions';
import type { ComponentKind, ModComponent, ModProject, NewKind, Texts, TweakComponent, TweakTarget } from './types';
import { areaAssets, areaTexts } from './schema/areas';
import {
  BUILDING_KEYED_YIELD_METHODS,
  METHOD_CATEGORY_LABELS,
  methodRowCount,
  type KeyedYieldMethod,
  type MethodCategory,
} from './methods';
import { newBuilding } from './factory';
import { childRowsSql } from './generate/childRows';
import { type ComponentOfKind, isNew, isTweak, kindOf } from './types';

/** How an effect reaches the game database / mod folder. */
type MethodMechanism = 'xml' | 'sql' | 'mixed' | 'art' | 'text' | 'modinfo' | 'lua';

export const METHOD_MECHANISM_LABELS: Record<MethodMechanism, string> = {
  lua: 'a script (Lua)',
  xml: 'XML',
  sql: 'SQL',
  mixed: 'XML + SQL',
  art: 'pictures (DDS)',
  text: 'text (XML)',
  modinfo: 'the .modinfo file',
};

/**
 * One first-class effect record. `detect` reports how many of this effect a
 * component contributes (0 = not used) and drives the audit manifest; a
 * project-scope method (e.g. the .modinfo) leaves `detect` returning 0 and
 * implements {@link detectProject} instead.
 */
export interface MethodDef {
  /** Stable id, `<area>.<effect>`, e.g. 'building.flat_yield'. */
  id: string;
  label: string;
  /** Component kinds that can carry this effect (empty for project-scope methods). */
  componentKinds: ComponentKind[];
  category: MethodCategory;
  mechanism: MethodMechanism;
  /** Civ V tables (or files) the effect writes. */
  tables: string[];
  /** One-line description of what the effect does in Civ V terms. */
  summary: string;
  limitations: string[];
  /**
   * Always-on plumbing that every (or nearly every) component emits — true for
   * localisation. Listed in the manifest and docs for completeness, but filtered
   * out of per-component views (preview chips, debugging notes) where it would be
   * noise rather than a meaningful per-component choice.
   */
  infrastructure?: boolean;
  /** Rows/units of this effect a component contributes (0 = unused). */
  detect: (c: ModComponent) => number;
  /** Usage for a project-scope method (the .modinfo); component methods omit it. */
  detectProject?: (p: ModProject, needs: () => PackageNeed[]) => number;
}

/* --------------------------- detector helpers --------------------------- */

/** Run `f` only for components of the given kind(s); 0 for any other kind. */
function on<K extends ComponentKind>(kinds: K | readonly K[], f: (c: ComponentOfKind<K>) => number): (c: ModComponent) => number {
  const set: readonly K[] = typeof kinds === 'string' ? [kinds] : kinds;
  return (c) => (set.includes(kindOf(c) as K) ? f(c as ComponentOfKind<K>) : 0);
}

/** 1 when a string field carries a real value (a clone source, borrow target, …). */
const str = (s?: string | null): number => (s && String(s).trim() ? 1 : 0);
/** 1 when a nullable scalar override is set (null = keep the cloned value). */
const set = (v: unknown): number => (v !== null && v !== undefined ? 1 : 0);
const stringOf = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const len = (a?: readonly unknown[]): number => a?.length ?? 0;
const keys = (m?: Record<string, unknown>): number => Object.keys(m ?? {}).length;
/** How many of these columns of its own row a new item sets (its `changes`, format 9; typed boxes until format 8). */
const cols = (c: ModComponent, columns: readonly string[]): number => columns.filter((col) => c.columns[col] !== undefined && c.columns[col] !== '').length;

/**
 * The columns of a new item's own row a method of its own counts, by kind: the rest of its `columns` are counted by
 * `common.extra_columns`, so a column is counted once.
 */
const OWN_METHOD_COLUMNS: Partial<Record<ComponentKind, readonly string[]>> = {
  unit: ['Combat', 'RangedCombat', 'Moves', 'Cost', 'PrereqTech', 'ObsoleteTech'],
  building: ['Cost', 'GoldMaintenance', 'PrereqTech', 'SpecialistType', 'SpecialistCount', 'GreatWorkSlotType', 'GreatWorkCount', 'FreeBuilding', 'Water', 'River', 'FreshWater', 'NearbyMountainRequired'],
  improvement: ['PillageGold'],
  resource: ['ResourceClassType', 'Happiness'],
  era: ['ResearchPercent'],
  // technology.place_and_cost.
  technology: ['Cost', 'Era', 'GridX', 'GridY'],
};
/** Its unique ability's settings counted by a method of their own (the free building, unit and its technology). */
const OWN_TRAIT_COLUMNS: readonly string[] = ['FreeBuilding', 'FreeUnit', 'FreeUnitPrereqTech'];
/** Count the rows a list's edit adds or removes (a typed list until format 7, a list of `childRows` since). */
const listRows = (c: ModComponent, table: string): number => (c.lists?.[table]?.added?.length ?? 0) + (c.lists?.[table]?.removed?.length ?? 0);

/** The table of a new item's own row. */
const ownTable = (kind: ComponentKind): string =>
  kind === 'civilization' ? 'Civilizations' : kind === 'greatWork' ? 'GreatWorks' : kind === 'religion' ? 'Religions' : kind === 'victoryAward' ? 'SmallAwards' : tweakTargetInfo(kind as TweakTarget).table;

/** The tables a copy of a game row of these kinds writes: the rows' own, then the lists copied with them (cloneCoverage.ts). */
const copiedTables = (...kinds: ComponentKind[]): string[] => [...new Set([...kinds.map(ownTable), ...kinds.flatMap((k) => cloneChildTables(k).map((t) => t.table))])];

/** Adapt a keyed-yield method into a catalogue record (single source for its identity). */
function fromKeyedYield(m: KeyedYieldMethod): MethodDef {
  return {
    id: m.id,
    label: m.label,
    componentKinds: m.componentKinds,
    category: m.category,
    mechanism: 'sql',
    tables: [m.table],
    summary: `${m.explainLead}.`,
    limitations: m.limitations,
    detect: (c) => (isNew(c, 'building') ? methodRowCount(m, c) : 0),
  };
}

/* ------------------------------ the catalogue ------------------------------ */

const CIVILIZATION_METHODS: MethodDef[] = [
  {
    id: 'civ.civilization', label: 'A new civilization', componentKinds: ['civilization'], category: 'newRow', mechanism: 'mixed',
    tables: ['Civilizations', 'Civilization_CityNames', 'Civilization_SpyNames', 'PlayerColors', 'Colors', 'Civilization_FreeUnits', 'Civilization_FreeTechs', 'Civilization_FreeBuildingClasses'],
    summary: 'A new civilization to play, with its colours, its cities’ and spies’ names, its Palace, its first technology (Agriculture) and its first Settler.',
    limitations: ['In other languages, each text shows its translation where the item has one (its Other languages section), else its English.', 'An animated leader uses the voice from the scene you choose. Recordings can supply narration and leader music.'],
    detect: on('civilization', () => 1),
  },
  {
    id: 'civ.leader', label: 'Its leader', componentKinds: ['civilization'], category: 'newRow', mechanism: 'xml',
    tables: ['Leaders', 'Leader_Traits', 'Civilization_Leaders'],
    summary: 'The leader of your civilization, with the personality computer players play them with.',
    limitations: ['It shows a game leader’s moving scene (Looks like), unless you give it a still picture (Leader picture) or add a leader scene you have under Maps and media.'],
    detect: on('civilization', () => 1),
  },
  {
    id: 'civ.trait', label: 'Its unique ability', componentKinds: ['civilization'], category: 'newRow', mechanism: 'xml',
    tables: ['Traits'],
    summary: 'The unique ability of your civilization: its name and what it says it does.',
    limitations: ['Only the effects the editor offers; nothing that needs extra programming.'],
    detect: on('civilization', () => 1),
  },
  {
    id: 'civ.gameplay_rules', label: 'Effects during play that run as a script', componentKinds: ['civilization', 'tweak'], category: 'luaRequired', mechanism: 'lua',
    tables: ['.lua', '.modinfo'],
    summary: 'Effects the game has no setting for, such as a reward for each conquered city. 5CAM offers the game’s own settings first and writes one small script for each civilization that needs one.',
    limitations: ['A mod with one is marked for single player only.'],
    detect: c => c.area === 'civilization' ? c.ext.gameplayRules?.length ?? 0 : 0,
  },
  {
    id: 'civ.trait_modifiers', label: 'Unique ability: bonuses set by number', componentKinds: ['civilization'], category: 'scalarOverride', mechanism: 'xml',
    tables: ['Traits'],
    summary: 'Settings of the unique ability with one number or tick each, such as faster building of wonders.',
    limitations: ['Some settings only work together with another one, or do nothing in the game as it comes; check in a game.'],
    detect: on('civilization', (c) => Object.keys(c.ext.ability.columns).filter((col) => !OWN_TRAIT_COLUMNS.includes(col)).length),
  },
  {
    id: 'civ.trait_free_building', label: 'Unique ability: free building in every city', componentKinds: ['civilization'], category: 'freeGrant', mechanism: 'xml',
    tables: ['Traits'],
    summary: 'A building every city of the civilization has for free. It can hold a bonus for every city, with no script.',
    limitations: ['Every city you found gets it at once, without the technology it normally needs. Only a city whose place does not suit the building goes without, such as an inland city for one that needs the coast.'],
    detect: on('civilization', (c) => str(stringOf(c.ext.ability.columns.FreeBuilding))),
  },
  {
    id: 'civ.trait_free_unit', label: 'Unique ability: free unit at a technology', componentKinds: ['civilization'], category: 'freeGrant', mechanism: 'xml',
    tables: ['Traits'],
    summary: 'A free unit, given once a technology you choose is researched.',
    limitations: ['If this civilization has its own version of that unit, it gets that one.'],
    detect: on('civilization', (c) => str(stringOf(c.ext.ability.columns.FreeUnit))),
  },
  {
    id: 'civ.trait_improvement_yield', label: 'Unique ability: more from worked improvements', componentKinds: ['civilization'], category: 'yieldModifier', mechanism: 'xml',
    tables: ['Trait_ImprovementYieldChanges'],
    summary: 'More from every worked tile with a certain improvement, for example science from Academies.',
    limitations: ['Only tiles a city works, with that improvement on them, give it.'],
    detect: on('civilization', (c) => listRows(c, 'Trait_ImprovementYieldChanges')),
  },
  {
    id: 'civ.trait_feature_yield', label: 'Unique ability: more from untouched features', componentKinds: ['civilization'], category: 'yieldModifier', mechanism: 'xml',
    tables: ['Trait_UnimprovedFeatureYieldChanges'],
    summary: 'More from every worked tile of a land cover that has no improvement, for example faith from Forests.',
    limitations: ['Only worked tiles of that feature with no improvement on them give it.'],
    detect: on('civilization', (c) => listRows(c, 'Trait_UnimprovedFeatureYieldChanges')),
  },
  {
    // Trait_FreePromotions ("a promotion for every unit") is not offered: the game never reads it
    // (CvTraitClasses.cpp loads only this table; tableCautions.ts), and a project's rows of it become these on load.
    id: 'civ.trait_free_promotion_unit_combats', label: 'Unique ability: a promotion for units of a type', componentKinds: ['civilization'], category: 'freeGrant', mechanism: 'xml',
    tables: ['Trait_FreePromotionUnitCombats'],
    summary: "Promotions the civilization’s units of the chosen combat types (melee, ships, archers…) start with; every type gives it to every unit that fights.",
    limitations: ['Units without a combat type (Workers, Settlers, Great People) never get it.'],
    detect: on('civilization', (c) => listRows(c, 'Trait_FreePromotionUnitCombats')),
  },
  {
    id: 'civ.trait_specialist_yield', label: 'Unique ability: more from specialists', componentKinds: ['civilization'], category: 'yieldModifier', mechanism: 'xml',
    tables: ['Trait_SpecialistYieldChanges'],
    summary: 'More from every working specialist of a kind, in all cities of the civilization.',
    limitations: ['Only specialists of that kind who are working give it.'],
    detect: on('civilization', (c) => listRows(c, 'Trait_SpecialistYieldChanges')),
  },
  {
    id: 'civ.trait_terrain_strategic', label: 'Unique ability: strategic resources by terrain', componentKinds: ['civilization'], category: 'mapPlacement', mechanism: 'xml',
    tables: ['Trait_Terrains'],
    summary: 'More strategic resources from one kind of terrain, in percent: 100 doubles them.',
    limitations: ['Does nothing where that terrain holds no strategic resource.'],
    detect: on('civilization', (c) => listRows(c, 'Trait_Terrains')),
  },
  {
    id: 'civ.leader_flavours', label: 'Leader: what its computer player focuses on', componentKinds: ['civilization'], category: 'aiFlavour', mechanism: 'xml',
    tables: ['Leader_Flavors'],
    summary: 'How keen the leader is on attack, science, expansion and the like while a computer player has them.',
    limitations: ['Only changes computer players; watch a game computer players play to see the effect.'],
    detect: on('civilization', (c) => listRows(c, 'Leader_Flavors')),
  },
  {
    id: 'civ.approach_biases', label: 'Leader: attitude towards others', componentKinds: ['civilization'], category: 'aiFlavour', mechanism: 'xml',
    tables: ['Leader_MajorCivApproachBiases', 'Leader_MinorCivApproachBiases'],
    summary: 'How the leader leans towards friendship, war and the rest with other civilizations and city-states while a computer player has them.',
    limitations: ['Only changes computer players, never you.'],
    detect: on('civilization', (c) => listRows(c, 'Leader_MajorCivApproachBiases') + listRows(c, 'Leader_MinorCivApproachBiases')),
  },
  {
    id: 'civ.leader_words', label: 'Leader: what they say', componentKinds: ['civilization'], category: 'textRow', mechanism: 'xml',
    tables: ['Diplomacy_Responses', 'Language_en_US'],
    summary: 'The leader’s own lines for each situation, such as a greeting, a declaration of war or a trade.',
    limitations: ['The game mixes in its own shared lines for most situations.', 'Write each line in English first. You can add its words in other languages under Other languages.', 'The voice is the leader scene’s own.'],
    detect: on('civilization', (c) => listRows(c, 'Diplomacy_Responses')),
  },
  {
    id: 'civ.start_bias', label: 'Start bias', componentKinds: ['civilization'], category: 'startBias', mechanism: 'mixed',
    tables: ['Civilization_Start_Along_Ocean', 'Civilization_Start_Along_River', 'Civilization_Start_Region_Priority', 'Civilization_Start_Region_Avoid'],
    summary: 'Where the civilization likes to start: by the sea, by a river, or in or away from some kinds of land.',
    limitations: ['Only map types that follow start biases use it.'],
    detect: on('civilization', (c) => ['Civilization_Start_Along_Ocean', 'Civilization_Start_Along_River', 'Civilization_Start_Region_Priority', 'Civilization_Start_Region_Avoid'].reduce((n, t) => n + listRows(c, t), 0)),
  },
  {
    id: 'civ.religion_preference', label: 'Preferred religion', componentKinds: ['civilization'], category: 'startBias', mechanism: 'sql',
    tables: ['Civilization_Religions'],
    summary: 'The religion a computer player picks first when it founds one with this civilization.',
    limitations: ['Only for computer players; people choose their own religion.'],
    detect: on('civilization', (c) => listRows(c, 'Civilization_Religions')),
  },
  {
    id: 'civ.borrow_art', label: 'Looks like another civilization', componentKinds: ['civilization'], category: 'compatibility', mechanism: 'sql',
    tables: ['Civilizations', 'Leaders'],
    summary: 'The look of a civilization of the game, its cities and its leader’s scene, so that yours needs no 3D art.',
    limitations: ['The civilization it looks like must be in the player’s game (a DLC civilization needs that DLC).'],
    // Always used: with no Looks like chosen yet, the generator still writes Greece and Alexander (its fallback).
    detect: on('civilization', () => 2),
  },
  {
    // A new civilization always has it (its own recordings write the same column: packPlan.ts); choosing one is a setting
    // of its own row, counted with the others by `common.extra_columns`.
    id: 'civ.soundtrack', label: 'Music during play', componentKinds: ['civilization'], category: 'compatibility', mechanism: 'sql',
    tables: ['Civilizations'],
    summary: 'The music at peace and at war: one of the game’s own sets, or your recordings.',
    limitations: [/* G644 */ 'With no choice, it is the music of the civilization it looks like.'],
    detect: on('civilization', (c) => str(soundtrackOf(c).tag)),
  },
  {
    id: 'civ.leader_theme', label: 'Leader music from the game', componentKinds: ['civilization'], category: 'compatibility', mechanism: 'sql',
    tables: ['Audio_2DSounds'],
    summary: 'The theme of a game leader when players talk to yours, at peace and at war.',
    limitations: [/* G645 */ 'The mod holds no recording of the game’s, only the names of its sounds. Recordings of your own play instead.'],
    detect: on('civilization', (c) => (leaderTheme(c) ? Object.values(ownThemeMoods(c)).filter((own) => !own).length : 0)),
  },
  {
    id: 'civ.symbol_art', label: 'Symbol and leader portrait', componentKinds: ['civilization'], category: 'artAtlasRow', mechanism: 'art',
    // The atlases, and the columns of its rows that name them (Civilizations.AlphaIconAtlas, Leaders.IconAtlas).
    tables: ['IconTextureAtlases', 'Civilizations', 'Leaders'],
    summary: 'The civilization’s white symbol, made from its colour icon when you give none, and the portrait of its leader.',
    limitations: ['5CAM cannot check what the picture shows; look at it in the game.'],
    detect: on('civilization', (c) => str(c.assets.alphaIcon) + str(c.ext.leader.assets.icon)),
  },
  {
    id: 'civ.dawn_of_man_image', label: 'Dawn of Man picture', componentKinds: ['civilization'], category: 'artAtlasRow', mechanism: 'art',
    // Its Civilizations row's DawnOfManImage column names the picture.
    tables: ['Civilizations'],
    summary: 'A picture of 1024 by 768 pixels for the Dawn of Man screen.',
    limitations: ['Optional: with none, the picture of the civilization it looks like is used.'],
    detect: on('civilization', (c) => str(c.assets.dawnOfMan)),
  },
  {
    id: 'civ.map_image', label: 'Map picture', componentKinds: ['civilization'], category: 'artAtlasRow', mechanism: 'art',
    // Its Civilizations row's MapImage column names the picture.
    tables: ['Civilizations'],
    summary: 'A map picture of 360 by 412 pixels, with the game’s rounded frame.',
    limitations: ['Optional: with none, the map picture of the civilization it looks like is used.'],
    detect: on('civilization', (c) => str(c.assets.map)),
  },
  {
    id: 'civ.leader_picture', label: 'Leader picture (a still scene)', componentKinds: ['civilization'], category: 'artAtlasRow', mechanism: 'art',
    // Its leader's Leaders.ArtDefineTag names the scene file written for it.
    tables: ['Leaders'],
    summary: 'A picture of 1600 by 900 pixels that shows in diplomacy in place of a moving leader.',
    limitations: ['A still picture: no animation and no voice (a game leader’s scene brings its voice; a picture has none).', 'Optional: with none, it uses the moving scene you added for this leader, or else a game leader’s.'],
    detect: on('civilization', (c) => str(c.ext.leader.assets.scene)),
  },
];

const UNIT_METHODS: MethodDef[] = [
  {
    id: 'unit.clone', label: 'New unit based on one of the game’s', componentKinds: ['unit'], category: 'cloneRow', mechanism: 'sql',
    tables: copiedTables('unit'),
    summary: 'A new unit that starts with everything one of the game’s own has. It is made as the game loads, so it follows the game the player has.',
    limitations: ['It keeps most of what the unit it is based on has; the list What it keeps shows exactly what.'],
    detect: on('unit', (c) => str(c.row.new)),
  },
  {
    id: 'unit.unique_class', label: 'Replaces a unit for one civilization', componentKinds: ['unit'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['Civilization_UnitClassOverrides'],
    summary: 'One civilization gets this unit in place of the one it replaces.',
    limitations: ['Needs a civilization of this mod chosen under Who can build it.'],
    detect: on('unit', (c) => (c.ext.availability.mode === 'unique' ? 1 : 0)),
  },
  {
    id: 'unit.exclusive_class', label: 'Extra unit for one civilization', componentKinds: ['unit'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['UnitClasses', 'Civilization_UnitClassOverrides'],
    summary: 'One civilization gets this unit beside all the others. It can train as many as it likes, or one for each player.',
    limitations: ['Upgrades and free grants may bypass the training limit. Other civilizations can receive gifts.'],
    detect: on('unit', (c) => (c.ext.availability.mode === 'exclusive' ? 1 : 0)),
  },
  {
    id: 'unit.standalone_class', label: 'A unit for everyone', componentKinds: ['unit'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['UnitClasses'],
    summary: 'A new unit that every civilization can build.',
    limitations: ['A few settings belong to the kind of item rather than the item itself; check them in a game.'],
    detect: on('unit', (c) => (c.ext.availability.mode === 'everyone' ? 1 : 0)),
  },
  {
    id: 'unit.stat_overrides', label: 'Unit strength, moves, cost and technologies', componentKinds: ['unit'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Units'],
    summary: 'Its strength, ranged strength, moves and cost, and the technologies that bring it and end it.',
    limitations: ['An empty box keeps the value of the item it is based on.'],
    detect: on('unit', (c) => cols(c, ['Combat', 'RangedCombat', 'Moves', 'Cost', 'PrereqTech', 'ObsoleteTech'])),
  },
  {
    id: 'unit.free_promotions', label: 'Free promotions', componentKinds: ['unit'], category: 'freeGrant', mechanism: 'sql',
    tables: ['Unit_FreePromotions'],
    summary: 'Promotions every such unit starts with.',
    limitations: ['Only promotions the game or this mod has.'],
    detect: on('unit', (c) => listRows(c, 'Unit_FreePromotions')),
  },
  {
    id: 'unit.yield_from_kills', label: 'Yield from kills', componentKinds: ['unit'], category: 'yieldModifier', mechanism: 'sql',
    tables: ['Unit_YieldFromKills'],
    summary: 'Something earned each time the unit destroys an enemy, in percent of that enemy’s strength: 50 gives half of it.',
    limitations: ['Only when the unit destroys an enemy unit.', 'A weak victim gives little: killing a Warrior (strength 8) at 50 earns 4.'],
    detect: on('unit', (c) => listRows(c, 'Unit_YieldFromKills')),
  },
  {
    id: 'unit.ai_flavours', label: 'How much computer players want the unit', componentKinds: ['unit'], category: 'aiFlavour', mechanism: 'sql',
    tables: ['Unit_Flavors'],
    summary: 'How keen computer players are to build this unit.',
    limitations: ['Only changes computer players, never you.'],
    detect: on('unit', (c) => listRows(c, 'Unit_Flavors')),
  },
];

const BUILDING_METHODS: MethodDef[] = [
  {
    id: 'building.clone', label: 'New building based on one of the game’s', componentKinds: ['building'], category: 'cloneRow', mechanism: 'sql',
    tables: copiedTables('building'),
    summary: 'A new building that starts with everything one of the game’s own has. It is made as the game loads, so it follows the game the player has.',
    limitations: ['It keeps most of what the building it is based on has; the list What it keeps shows exactly what.'],
    detect: on('building', (c) => str(c.row.new)),
  },
  {
    id: 'building.unique_class', label: 'Replaces a building for one civilization', componentKinds: ['building'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['Civilization_BuildingClassOverrides'],
    summary: 'One civilization gets this building in place of the one it replaces.',
    limitations: ['Needs a civilization of this mod chosen under Who can build it.'],
    detect: on('building', (c) => (c.ext.availability.mode === 'unique' ? 1 : 0)),
  },
  {
    id: 'building.standalone_class', label: 'A building for everyone', componentKinds: ['building'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['BuildingClasses'],
    summary: 'A new building that every civilization can build.',
    limitations: ['A few settings belong to the kind of item rather than the item itself; check them in a game.'],
    detect: on('building', (c) => (c.ext.availability.mode === 'everyone' ? 1 : 0)),
  },
  {
    id: 'building.world_wonder', label: 'World wonder', componentKinds: ['building'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['BuildingClasses'],
    summary: 'A building only one player in the world can have.',
    limitations: ['The first player to finish it gets it.'],
    detect: on('building', (c) => (c.ext.availability.mode === 'wonder' ? 1 : 0)),
  },
  {
    id: 'building.national_wonder', label: 'National wonder', componentKinds: ['building'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['BuildingClasses'],
    summary: 'A building each player can have once, like the Heroic Epic and the National College.',
    limitations: ['Once one city of a player has it, their other cities cannot build it.'],
    detect: on('building', (c) => (c.ext.availability.mode === 'national' ? 1 : 0)),
  },
  {
    id: 'building.free_only', label: 'A building only given free', componentKinds: ['building'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['BuildingClasses', 'Buildings'],
    summary: 'A building no city can build or buy. An ability, a policy or another building gives it.',
    limitations: ['Nobody has it until something in the mod gives it.'],
    detect: on('building', (c) => (c.ext.availability.mode === 'freeOnly' ? 1 : 0)),
  },
  {
    id: 'building.stat_overrides', label: 'Building cost, upkeep and technology', componentKinds: ['building'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Buildings'],
    summary: 'What it costs to build and to keep, and the technology it needs.',
    limitations: ['An empty box keeps the value of the item it is based on.'],
    detect: on('building', (c) => cols(c, ['Cost', 'GoldMaintenance', 'PrereqTech'])),
  },
  {
    id: 'building.flat_yield', label: 'Yields added to the city', componentKinds: ['building'], category: 'yieldModifier', mechanism: 'sql',
    tables: ['Building_YieldChanges'],
    summary: 'Food, production, gold, science, culture or faith the building adds to its city.',
    limitations: ['A number replaces that yield of the building it is based on; 0 removes it.'],
    detect: on('building', (c) => listRows(c, 'Building_YieldChanges')),
  },
  fromKeyedYield(BUILDING_KEYED_YIELD_METHODS[0]!), // building.resource_yield_changes
  fromKeyedYield(BUILDING_KEYED_YIELD_METHODS[1]!), // building.terrain_yield_changes
  fromKeyedYield(BUILDING_KEYED_YIELD_METHODS[2]!), // building.specialist_yield_changes
  {
    id: 'building.sea_plot_yield', label: 'Yields on worked sea tiles', componentKinds: ['building'], category: 'yieldModifier', mechanism: 'sql',
    tables: ['Building_SeaPlotYieldChanges'],
    summary: 'More from every worked sea tile, coast or ocean, as the Lighthouse gives. Lake tiles do not count.',
    limitations: ['Does nothing in a city with no sea tiles.', 'Lakes are not sea tiles here: “Yields on worked lake tiles” is a list of its own.'],
    detect: on('building', (c) => listRows(c, 'Building_SeaPlotYieldChanges')),
  },
  {
    id: 'building.tech_enhanced_yield', label: 'Extra yields after a technology', componentKinds: ['building'], category: 'yieldModifier', mechanism: 'sql',
    tables: ['Building_TechEnhancedYieldChanges', 'Buildings'],
    summary: 'More from the building once a technology you choose is researched.',
    limitations: ['Needs the technology chosen; nothing happens until it is researched.'],
    detect: on('building', (c) => listRows(c, 'Building_TechEnhancedYieldChanges')),
  },
  {
    id: 'building.specialist_slots', label: 'Specialist slots', componentKinds: ['building'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Buildings'],
    summary: 'Places for specialists, such as scientists, in the building.',
    limitations: ['An empty box keeps the slots of the building it is based on.'],
    detect: on('building', (c) => cols(c, ['SpecialistType', 'SpecialistCount'])),
  },
  {
    id: 'building.great_work_slots', label: 'Great Work slots', componentKinds: ['building'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Buildings'],
    summary: 'Places for Great Works in the building.',
    limitations: ['An empty box keeps the slots of the building it is based on.'],
    detect: on('building', (c) => cols(c, ['GreatWorkSlotType', 'GreatWorkCount'])),
  },
  {
    id: 'building.free_building_chain', label: 'Free building in every city', componentKinds: ['building'], category: 'freeGrant', mechanism: 'sql',
    tables: ['Buildings'],
    summary: 'Once it is built, all your cities get another building for free.',
    limitations: ['The free building is a separate building, with its own effects.'],
    detect: on('building', (c) => cols(c, ['FreeBuilding'])),
  },
  {
    id: 'building.free_units', label: 'Free units when finished', componentKinds: ['building'], category: 'freeGrant', mechanism: 'sql',
    tables: ['Building_FreeUnits'],
    summary: 'Units you get when the building is finished, as the Pyramids give Workers.',
    limitations: ['Given once, when the building is finished.'],
    detect: on('building', (c) => listRows(c, 'Building_FreeUnits')),
  },
  {
    id: 'building.placement_flags', label: 'Placement requirements', componentKinds: ['building'], category: 'placement', mechanism: 'sql',
    tables: ['Buildings'],
    summary: 'What the city needs around it: the coast, a river, fresh water or a mountain.',
    limitations: ['Each one limits the cities that can build it.'],
    detect: on('building', (c) => cols(c, ['Water', 'River', 'FreshWater', 'NearbyMountainRequired'])),
  },
  {
    id: 'building.local_resource_ors', label: 'Requires a nearby resource', componentKinds: ['building'], category: 'prerequisiteChain', mechanism: 'sql',
    tables: ['Building_LocalResourceOrs'],
    summary: 'The city needs one of several resources nearby, as the Stable needs Horses, Sheep or Cattle.',
    limitations: ['Any one of the resources is enough. To need all of them, use “Needs every one of these resources nearby”.'],
    detect: on('building', (c) => listRows(c, 'Building_LocalResourceOrs')),
  },
  {
    id: 'building.required_buildings', label: 'Requires buildings in the city', componentKinds: ['building'], category: 'prerequisiteChain', mechanism: 'sql',
    tables: ['Building_ClassesNeededInCity'],
    summary: 'Buildings the city must have first, as the Armory needs a Barracks.',
    limitations: ['Any building of the same kind counts, a unique version included.'],
    detect: on('building', (c) => listRows(c, 'Building_ClassesNeededInCity')),
  },
  {
    id: 'building.ai_flavours', label: 'How much computer players want the building', componentKinds: ['building'], category: 'aiFlavour', mechanism: 'sql',
    tables: ['Building_Flavors'],
    summary: 'How keen computer players are to build this building.',
    limitations: ['Only changes computer players, never you.'],
    detect: on('building', (c) => listRows(c, 'Building_Flavors')),
  },
];

const IMPROVEMENT_METHODS: MethodDef[] = [
  {
    id: 'improvement.clone', label: 'New improvement based on one of the game’s', componentKinds: ['improvement'], category: 'cloneRow', mechanism: 'sql',
    tables: copiedTables('improvement'),
    summary: 'A new improvement that takes its looks and its main settings from one of the game’s.',
    limitations: ['It keeps only the main settings of the improvement it is based on; set its terrains and yields here.'],
    detect: on('improvement', (c) => str(c.row.new)),
  },
  {
    id: 'improvement.civ_lock', label: 'Who can build the improvement', componentKinds: ['improvement'], category: 'overrideBaseClass', mechanism: 'sql',
    tables: ['Improvements'],
    summary: 'Whether every civilization can build the improvement, or only one.',
    limitations: ['Needs a civilization of this mod chosen under Who can build it.'],
    detect: on('improvement', () => 1),
  },
  {
    id: 'improvement.valid_terrains', label: 'Where it can be built', componentKinds: ['improvement'], category: 'mapPlacement', mechanism: 'sql',
    tables: ['Improvement_ValidTerrains'],
    summary: 'The kinds of land or water the improvement can be built on.',
    limitations: ['It cannot be built on both land and water; 5CAM warns when both are chosen.'],
    detect: on('improvement', (c) => listRows(c, 'Improvement_ValidTerrains')),
  },
  {
    id: 'improvement.yields', label: 'Tile yields', componentKinds: ['improvement'], category: 'yieldModifier', mechanism: 'sql',
    tables: ['Improvement_Yields'],
    summary: 'What a tile gives for having the improvement.',
    limitations: ['Only tiles a city works give it.'],
    detect: on('improvement', (c) => listRows(c, 'Improvement_Yields')),
  },
  {
    id: 'improvement.tech_yield', label: 'Extra tile yields after a technology', componentKinds: ['improvement'], category: 'yieldModifier', mechanism: 'sql',
    tables: ['Improvement_TechYieldChanges'],
    summary: 'More from the improvement once a technology is researched.',
    limitations: ['Nothing happens until the technology is researched.'],
    detect: on('improvement', (c) => listRows(c, 'Improvement_TechYieldChanges')),
  },
  {
    id: 'improvement.build_action', label: 'How it is built', componentKinds: ['improvement'], category: 'newRow', mechanism: 'sql',
    tables: ['Builds', 'Unit_Builds'],
    summary: 'The units that can build it, how long they take, and the technology they need.',
    limitations: ['It clears forest, jungle and marsh as the improvement it is based on does, until you change “What happens to land cover (forest, jungle, marsh, fallout)”.'],
    detect: on('improvement', (c) => len(c.ext.builderUnits)),
  },
  {
    id: 'improvement.stat_overrides', label: 'Improvement settings', componentKinds: ['improvement'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Improvements', 'Builds'],
    summary: 'The gold for pillaging it, and how long it takes to build.',
    limitations: ['An empty box keeps the value of the improvement it is based on.'],
    detect: on('improvement', (c) => cols(c, ['PillageGold']) + set(c.ext.buildTime)),
  },
];

const RESOURCE_METHODS: MethodDef[] = [
  {
    id: 'resource.clone', label: 'New resource based on one of the game’s', componentKinds: ['resource'], category: 'cloneRow', mechanism: 'sql',
    tables: copiedTables('resource'),
    summary: 'A new resource that starts with what one of the game’s own has: what it gives, the improvement that connects it and where it can lie.',
    limitations: ['The game’s random maps never place it: they place only the game’s own resources. Ready-made maps that place resources at random (Earth, the Americas, Asia, the Mediterranean, Mesopotamia and five from the map packs) do, by its placement settings. Elsewhere players get it when it is scattered over the map, or through a building that provides it, an ability that puts it in the first cities, a starting amount, or mercantile city-states (the editor warns when it has none).'],
    detect: on('resource', (c) => str(c.row.new)),
  },
  {
    id: 'resource.scatter', label: 'Scattered over the map as a new game starts', componentKinds: ['resource'], category: 'luaRequired', mechanism: 'lua',
    tables: ['.lua', '.modinfo'],
    summary: 'A small script that puts the resource on the map once, as a new game starts: about as many tiles for each civilization as you ask for, on land that suits it, spread apart.',
    limitations: ['The game’s random maps place only its own resources, so 5CAM adds a small script that places this one. A mod with a script is marked for single player only.', 'A map that already holds the resource gets no more of it, and a game already begun is not changed.'],
    detect: on('resource', (c) => (scatterOf(c) === undefined ? 0 : 1)),
  },
  {
    id: 'resource.map_placement', label: 'Where it appears on the map', componentKinds: ['resource'], category: 'mapPlacement', mechanism: 'sql',
    tables: ['Resource_TerrainBooleans', 'Resource_QuantityTypes'],
    summary: 'The land the resource can lie on, and how much of it a tile holds.',
    limitations: ['These are used only where resources are placed at random: when it is scattered over the map, on ready-made maps that do so (Earth, the Americas, Asia, the Mediterranean, Mesopotamia and five from the map packs), in World Builder and in the Scramble for Africa scenario. The random maps never use them.'],
    detect: on('resource', (c) => str(c.row.new)),
  },
  {
    id: 'resource.yields', label: 'Resource yields', componentKinds: ['resource'], category: 'yieldModifier', mechanism: 'sql',
    tables: ['Resource_YieldChanges'],
    summary: 'What a tile gives for having the resource.',
    limitations: ['A number replaces that yield of the resource it is based on; 0 removes it.'],
    detect: on('resource', (c) => listRows(c, 'Resource_YieldChanges')),
  },
  {
    id: 'resource.overrides', label: 'Kind of resource and happiness', componentKinds: ['resource'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Resources'],
    summary: 'Whether it is a bonus, luxury or strategic resource, and the happiness it gives.',
    limitations: ['An empty box keeps the value of the resource it is based on.'],
    detect: on('resource', (c) => cols(c, ['ResourceClassType', 'Happiness'])),
  },
];

const TECH_ERA_METHODS: MethodDef[] = [
  {
    id: 'technology.new_tech', label: 'A new technology', componentKinds: ['technology'], category: 'newRow', mechanism: 'xml',
    tables: ['Technologies'],
    summary: 'A new technology in the tech tree.',
    limitations: ['Adds technologies; it does not rebuild the whole tree.'],
    detect: on('technology', () => 1),
  },
  {
    id: 'technology.place_and_cost', label: 'Era, science cost and place in the tree', componentKinds: ['technology'], category: 'scalarOverride', mechanism: 'xml',
    tables: ['Technologies'],
    summary: 'The era the technology belongs to, the science it costs, and its column and row in the tech tree.',
    limitations: ['A new technology starts with all four set: its era’s middle cost and a free square.'],
    detect: on('technology', (c) => cols(c, ['Cost', 'Era', 'GridX', 'GridY'])),
  },
  {
    id: 'technology.prerequisites', label: 'What the technology requires', componentKinds: ['technology'], category: 'prerequisiteChain', mechanism: 'xml',
    tables: ['Technology_PrereqTechs'],
    summary: 'The technologies that must be researched first.',
    limitations: ['Only technologies the game or this mod has.'],
    detect: on('technology', (c) => listRows(c, 'Technology_PrereqTechs')),
  },
  {
    id: 'era.clone_append', label: 'A new era after the last one', componentKinds: ['era'], category: 'cloneRow', mechanism: 'sql',
    tables: copiedTables('era'),
    summary: 'A new era after the Information Era, based on one of the game’s.',
    limitations: ['Always after the last era; it cannot go between two of the game’s eras.'],
    detect: on('era', (c) => str(c.row.new)),
  },
  {
    id: 'era.research_cost', label: 'Research cost in the era', componentKinds: ['era'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Eras'],
    summary: 'How much the technologies of the era cost, next to the era it is based on.',
    limitations: ['An empty box keeps the cost of the era it is based on.'],
    detect: on('era', (c) => cols(c, ['ResearchPercent'])),
  },
  // docs/reference/game-code/encyclopedia-and-screens.md.
  {
    id: 'concept.page', label: 'A new Civilopedia page', componentKinds: ['concept'], category: 'newRow', mechanism: 'xml',
    tables: ['Concepts', 'Language_en_US'],
    summary: 'A new page under Game Concepts in the Civilopedia, with your title and text.',
    limitations: ['Only in one of the Civilopedia’s 25 sections; a mod cannot add a section.', 'No picture: the game’s pages have none.', 'In other languages, each text shows its translation where the item has one (its Other languages section), else its English.'],
    detect: on('concept', () => 1),
  },
  {
    id: 'concept.place', label: 'The section, place and advisor of a Civilopedia page', componentKinds: ['concept'], category: 'placement', mechanism: 'xml',
    tables: ['Concepts'],
    summary: 'The section the page is listed in, the page it comes before, and the advisor who answers with it.',
    limitations: ['Only before a page of the same section. 5CAM refuses any other page, because it would break the Civilopedia’s lists.'],
    detect: on('concept', (c) => cols(c, ['CivilopediaHeaderType', 'InsertBefore', 'Advisor'])),
  },
  // docs/reference/game-code/setup-lists-and-strategies.md, "What 5CAM offers: how the computer plays"; schema/aiLeanings.ts.
  {
    id: 'leaning.strategy', label: 'A leaning of every computer player', componentKinds: ['aiLeaning'], category: 'newRow', mechanism: 'xml',
    tables: ['AIEconomicStrategies', 'AIMilitaryStrategies'],
    summary: 'Something every computer player, or every city-state, leans towards as long as it is on, such as more ships.',
    limitations: ['Always on between its start and its stop technology: it reacts to nothing in the game.', 'To make cities lean, use the leaning’s own list for cities.'],
    detect: on('aiLeaning', () => 1),
  },
  {
    id: 'leaning.when', label: 'When a leaning starts and stops, and its advice', componentKinds: ['aiLeaning'], category: 'scalarOverride', mechanism: 'xml',
    tables: ['AIEconomicStrategies', 'AIMilitaryStrategies'],
    summary: 'The technology or turn a leaning starts with, the technology it stops with, and what an advisor tells you while it is on for you.',
    limitations: ['Its advice is shown to the player at this computer only, while the leaning is on for them.'],
    detect: on('aiLeaning', (c) => cols(c, ['TechPrereq', 'TechObsolete', 'FirstTurnExecuted', 'Advisor', 'AdvisorCounselImportance']) + (c.texts.AdvisorCounsel?.trim() ? 1 : 0)),
  },
  // docs/reference/game-code/other-settings.md, "Flavors"; generate/flavor.ts.
  {
    id: 'flavor.declare', label: 'A goal for computer players of this mod’s own', componentKinds: ['flavor'], category: 'newRow', mechanism: 'sql',
    tables: ['Flavors'],
    summary: 'A new goal for computer players, beside the game’s own such as growth or defence. Leaders and items you give a value for it weigh it. Another mod with a goal of the same name shares it.',
    limitations: ['Only leaders and items you give a value for it take any notice of it. The game’s own leaders ignore it until you change one and give it a value.', 'The game’s own 38 goals are never renamed or removed: its code looks them up by name.'],
    detect: on('flavor', () => 1),
  },
  // core/otherMods.ts; generate/otherModList.ts.
  {
    id: 'othermodlist.rows', label: 'Entries of another mod’s list', componentKinds: ['otherModList'], category: 'newRow', mechanism: 'sql',
    tables: ['(a table another mod makes)'],
    summary: 'Entries added to or removed from a list that another mod makes and that belongs to no item of the game, such as that mod’s options.',
    limitations: [
      '5CAM does not know what the list does: that mod’s own documentation says.',
      'If that mod is missing from a player’s game, these entries do nothing.',
    ],
    detect: on('otherModList', (c) => (c.lists?.[c.ext.table]?.added?.length ?? 0) + (c.lists?.[c.ext.table]?.removed?.length ?? 0)),
  },
];

/** A new Great Work, a fresh GreatWorks row (docs/reference/game-code/religions-great-works-routes.md). */
const GREAT_WORK_METHODS: MethodDef[] = [
  {
    id: 'greatwork.new_work', label: 'A new Great Work', componentKinds: ['greatWork'], category: 'newRow', mechanism: 'xml',
    tables: ['GreatWorks'],
    summary: 'A new piece of writing, music, painting or artifact, with its title and words. The name of a Great Person, a building or a dig site brings it into a game.',
    limitations: ['Without a recording, writings and pieces of music are silent and paintings use the game’s painting sound.'],
    detect: on('greatWork', () => 1),
  },
  {
    id: 'greatwork.kind_and_find', label: 'What kind of Great Work, and where it is found', componentKinds: ['greatWork'], category: 'scalarOverride', mechanism: 'xml',
    tables: ['GreatWorks'],
    summary: 'What kind of Great Work it is, where archaeologists dig an artifact up, and whether only archaeologists can find a writing.',
    limitations: ['An artifact comes up only at the kinds of dig site offered. The game fills its sites of written finds only with writings that archaeologists find, so for one of those, make a writing instead.'],
    detect: on('greatWork', (c) => cols(c, ['GreatWorkClassType', 'ArtifactClassType', 'EraType', 'ArchaeologyOnly'])),
  },
  {
    id: 'greatwork.picture', label: 'A Great Work’s own picture', componentKinds: ['greatWork'], category: 'artAtlasRow', mechanism: 'art',
    tables: ['GreatWorks'],
    summary: 'A picture shown when the painting, writing or piece of music is opened. It keeps its shape and is made as big as the game’s own: 576 pixels high and at most 976 wide.',
    limitations: ['An artifact opens no page, so it can have no picture. The game may not show one on a writing or a piece of music. Not tried in a game yet.'],
    detect: on('greatWork', (c) => str(c.assets.image)),
  },
];

/** A new religion, a fresh Religions row (docs/reference/game-code/religions-great-works-routes.md Part 1). */
const RELIGION_METHODS: MethodDef[] = [
  {
    id: 'religion.new_religion', label: 'A new religion', componentKinds: ['religion'], category: 'newRow', mechanism: 'xml',
    tables: ['Religions'],
    summary: 'A new religion to found, with its name, its Civilopedia text and its icon.',
    limitations: ['It does not raise how many religions a game founds: that is the map size’s.', 'Its small icon in text is the general religion symbol, unless you add one of its own under Maps and media (“Small icon in text”).'],
    detect: on('religion', () => 1),
  },
];

/** docs/reference/game-code/ruins-victories-congress.md: rows the victory and World Congress kinds write beside their own. */
const VICTORY_CONGRESS_METHODS: MethodDef[] = [
  {
    id: 'victoryaward.new_award', label: 'A new victory points award', componentKinds: ['victoryAward'], category: 'newRow', mechanism: 'xml',
    tables: ['SmallAwards'],
    summary: 'Victory points for having many cities, or cities of a certain size, with the messages players read.',
    limitations: ['Victory points count only when a technology that ends the game is researched and a victory is “Won by victory points”.', 'Several cities reaching the size in one check add the points once each.'],
    // One row, and each of its settings set (its points, its cities, its city size).
    detect: on('victoryAward', (c) => 1 + keys(c.columns)),
  },
  {
    id: 'resolution.decisions', label: 'What the World Congress votes on and what the proposer picks', componentKinds: ['resolution', 'tweak'], category: 'scalarOverride', mechanism: 'sql',
    tables: ['Resolutions'],
    summary: 'A new resolution is voted on with Yea or Nay, and 5CAM works out from its effects what the proposer picks. When you change what a resolution of the game does, 5CAM changes that pick and its description with it.',
    limitations: ['Effects needing two different picks cannot be in one resolution.'],
    detect: (c) => (isNew(c, 'resolution') ? 1 : isTweak(c) && c.area === 'resolution' && EFFECT_COLUMNS.some((col) => col in c.columns) ? 1 : 0),
  },
  {
    id: 'congress.picture', label: 'A victory’s, World Congress session’s or project’s own picture', componentKinds: ['leagueSession', 'leagueProject', 'tweak'], category: 'artAtlasRow', mechanism: 'art',
    tables: ['LeagueSpecialSessions', 'LeagueProjects', 'Victories'],
    summary: 'Your own picture for the announcement of a special session (924 by 560 pixels), a finished World Congress project (939 by 614) or the end of a game won by one of the game’s victories (953 by 531).',
    limitations: ['A picture of another shape gets black bars, unless you choose Fill under it.', 'A new victory has none: the end screen shows a picture only for the game’s five.'],
    detect: (c) =>
      isNew(c, 'leagueSession') || isNew(c, 'leagueProject')
        ? str(c.assets.sessionSplash) + str(c.assets.projectSplash)
        : isTweak(c) && ['victory', 'leagueSession', 'leagueProject'].includes(c.area)
          ? areaAssets(c.area, 'existing').filter((a) => !!c.assets[a.place]).length
          : 0,
  },
  {
    id: 'leagueproject.companions', label: 'A World Congress project’s own city focus and starting resolution', componentKinds: ['leagueProject'], category: 'cloneRow', mechanism: 'sql',
    tables: ['Processes', 'Process_Flavors', 'Process_ProductionYields', 'Resolutions'],
    summary: 'What cities work on to add production to the project, and the resolution that starts it unless one of your own does.',
    limitations: ['Computer players value a new project less than the game’s three, which they know by name.'],
    detect: on('leagueProject', () => 1),
  },
];

const CLONED_ROW_METHODS: MethodDef[] = [
  {
    id: 'cloned.clone', label: 'New item based on one of the game’s', componentKinds: [...CLONED_KINDS], category: 'cloneRow', mechanism: 'sql',
    tables: copiedTables(...CLONED_KINDS),
    summary: 'A new item that starts with everything one of the game’s own has. It is made as the game loads, so it follows the game the player has.',
    limitations: ['It keeps most of what the item it is based on has; the list What it keeps shows exactly what. A policy’s place in its branch is set on its own.'],
    detect: on(CLONED_KINDS, (c) => str(c.row.new)),
  },
  {
    id: 'cloned.changes', label: 'Changed settings of the new item', componentKinds: [...CLONED_KINDS], category: 'scalarOverride', mechanism: 'sql',
    tables: CLONED_KINDS.map(ownTable),
    summary: 'The settings you change on the new item. The rest stay as in the item it is based on.',
    limitations: ['Some settings only work together with another one; check in a game.'],
    detect: on(CLONED_KINDS, (c) => keys(c.columns)),
  },
];

/**
 * The columns of its game row a change sets (generate/tweak.ts): its changed boxes, a new name, a new description and
 * other text, and the "needs one of these first" slots of a promotion it sets to nothing. A rule change (`defines`)
 * sets one Defines row per rule.
 */
function tweakRowColumns(c: TweakComponent): number {
  const changed = Object.entries(c.columns).filter(([, v]) => v !== '');
  if (c.area === 'defines') return changed.filter(([, v]) => v !== null).length;
  const info = tweakTargetInfo(c.area);
  const sets = new Set(changed.map(([column]) => column));
  if (changeText(c, 'name').trim() && info.textColumn) sets.add(info.textColumn);
  if (changeText(c, 'help').trim() && info.helpColumn) sets.add(info.helpColumn);
  for (const { column } of info.textColumns ?? []) if (c.texts?.[column]?.trim()) sets.add(column);
  if (c.area === 'promotion') for (const column of prereqOrClears(Object.fromEntries(changed), c.ext.noPrereqOr)) sets.add(column);
  return sets.size;
}

const TWEAK_METHODS: MethodDef[] = [
  {
    id: 'tweak.pictures', label: 'Its own pictures (a game civilization or leader)', componentKinds: ['tweak'], category: 'artAtlasRow', mechanism: 'art',
    // A game civilization's MapImage and DawnOfManImage, a game leader's ArtDefineTag (a still scene file written for it).
    tables: ['Civilizations', 'Leaders'],
    summary: 'Your own map or Dawn of Man picture for a civilization of the game, or a still picture for one of its leaders.',
    limitations: ['A leader picture is still: no animation and no voice.'],
    detect: on('tweak', (c) => (c.area === 'civilization' || c.area === 'leader' ? areaAssets(c.area, 'existing').filter((a) => !!c.assets[a.place]).length : 0)),
  },
  // Left-out tables (docs/reference/game-code/other-settings.md; art/pictures.ts): screen pictures of rows the
  // screens find by name.
  {
    id: 'tweak.screen_pictures', label: 'Its own screen pictures (a Great Work slot, a kind of city-state, an influence level)', componentKinds: ['tweak'], category: 'artAtlasRow', mechanism: 'art',
    tables: ['GreatWorkSlots', 'MinorCivTraits', 'MinorCivTraits_Status'],
    summary: 'Your own small pictures: a Great Work slot’s button (32 by 32 pixels), a kind of city-state’s symbol (32 by 32), heading (300 by 200) and background (524 by 300), or an influence level’s background (32 by 32) and bar (81 by 7).',
    limitations: ['A picture of another shape gets clear margins (a background gets black bars), unless you choose Fill under it.', /* G465 */ 'The game may not show a bar of your own. Not tried in a game yet.'],
    detect: on('tweak', (c) => (['greatWorkSlot', 'cityStateKind', 'cityStateStatus'].includes(c.area) ? areaAssets(c.area, 'existing').filter((a) => !!c.assets[a.place]).length : 0)),
  },
  {
    id: 'tweak.icons', label: 'Its own icons (something in the game)', componentKinds: ['tweak'], category: 'artAtlasRow', mechanism: 'art',
    // Its atlases, and the columns of the game row that name them (IconAtlas and its index, a symbol, a map flag),
    // and a unit's art definitions.
    tables: ['IconTextureAtlases', 'ArtDefine_UnitInfos', ...new Set(TWEAK_TARGETS.filter((t) => t.target !== 'defines' && areaAssets(t.target, 'existing').some((a) => a.icon)).map((t) => t.table))],
    summary: 'Your own icon for something in the game, or a civilization’s symbol, a policy’s icon once adopted or a unit’s map flag. 5CAM makes every size the game needs.',
    limitations: [
      'You can add a civilization’s symbol, or a policy’s icon once adopted, without adding a new icon as well.',
      /* G354 */ 'Some units change their look, such as the Caravan and a late-era Worker, and may go on showing the game’s icon. Not tried in a game yet.',
    ],
    detect: on('tweak', (c) => (c.area === 'defines' ? 0 : areaAssets(c.area, 'existing').filter((a) => a.icon && !!c.assets[a.place]).length)),
  },
  {
    id: 'tweak.update_row', label: 'Changed values of something in the game', componentKinds: ['tweak'], category: 'scalarOverride', mechanism: 'sql',
    // The game row's own table, by the area the change edits.
    tables: [...new Set(TWEAK_TARGETS.map((t) => t.table))],
    summary: 'New values for something in the game, for every player.',
    limitations: ['If the player’s game does not have the item (a DLC one), the change does nothing.', 'The game’s own description text is not changed; write a new description if it states a number you changed.'],
    // One per column of the row it sets: a change with nothing set writes no UPDATE.
    detect: on('tweak', tweakRowColumns),
  },
  {
    id: 'tweak.child_rows', label: 'Lists added to or removed from something in the game', componentKinds: ['tweak'], category: 'childRows', mechanism: 'sql',
    tables: [...new Set(TWEAK_TABLE_NAMES.flatMap((t) => [t, gameTableOf(t)]))],
    summary: 'Entries added to or removed from the lists of something in the game, such as a unit’s free promotions or a building’s yields.',
    limitations: ['Only the lists the editor offers for that kind of item.'],
    detect: on('tweak', (c) => Object.values(c.lists ?? {}).reduce((n, e) => n + (e?.added?.length ?? 0) + (e?.removed?.length ?? 0), 0)),
  },
];

const ICON_KINDS: ComponentKind[] = ['civilization', 'unit', 'building', 'improvement', 'resource', 'technology', 'promotion', 'policy', 'belief', 'gameSpeed', 'handicap', 'project', 'religion', 'process', 'leagueProject'];

/** The kinds of new item, each with its name and words (a method per table). */
const WORD_KINDS: ComponentKind[] = ['civilization', 'unit', 'building', 'improvement', 'resource', 'technology', 'era', 'promotion', 'policy', 'belief', 'gameSpeed', 'handicap', 'project', 'cityState', 'greatWork', 'religion', 'process', 'concept', 'goodyHut', 'victory', 'resolution', 'leagueSession', 'leagueProject', 'leagueReward'];

/**
 * A new item's own words, one method per table: each text of its area (areas.ts `areaTexts`: help,
 * strategy, Civilopedia, …; a civilization's full name, adjective, Dawn of Man speech and history, its leader's
 * page and its ability's description) it has words for, a text of only spaces included (it is written as it is). Its name is not counted
 * (every item has one), nor words for a text its area does not have (they are not written), nor a text left blank,
 * which the generator fills with the game's default or words made from its name.
 */
const WORDS_METHODS: MethodDef[] = WORD_KINDS.map((kind) => {
  const noun = kind === 'civilization' ? 'civilization' : kind === 'greatWork' ? 'Great Work' : kind === 'religion' ? 'religion' : tweakTargetInfo(kind as TweakTarget).noun;
  const columns = areaTexts(kind as NewKind, 'new').map((t) => t.column);
  return {
    // words.unit, words.game_speed, …
    id: `words.${kind.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`)}`,
    label: `Uses its own words for the ${noun}`,
    componentKinds: [kind],
    category: 'textRow',
   
    mechanism: 'text',
    tables: [ownTable(kind), ...(kind === 'civilization' ? ['Leaders', 'Traits'] : []), 'Language_en_US'],
    summary: `The texts you write for the ${noun}. One you leave empty gets the game’s own or words made from its name, and is not counted here.`,
    limitations: ['In other languages, each text shows its translation where the item has one (its Other languages section), else its English.'],
    detect: (c: ModComponent) => {
      const own = (texts: Texts | undefined, column: string) => (typeof texts?.[column] === 'string' && texts[column] !== '' ? 1 : 0);
      return columns.reduce((n, column) => n + own(c.texts, column), 0) + (isNew(c, 'civilization') ? own(c.ext.ability.texts, 'Description') + own(c.ext.leader.texts, 'Civilopedia') + own(c.ext.leader.texts, 'Lived') : 0);
    },
  };
});
/** Every kind but a change to the game that writes lists of its own (a change to the game has tweak.child_rows). */
const LIST_SPECS = allChildTableSpecs().filter((spec) => spec.kinds.some((k) => k !== 'tweak'));
const LIST_KINDS = [...new Set(LIST_SPECS.flatMap((spec) => spec.kinds.filter((k) => k !== 'tweak')))];

/**
 * The kinds whose other columns are extra columns (a cloned-row kind keeps its columns in `columns`, counted by
 * cloned.changes, and its generator writes no extra columns).
 */
const EXTRA_COLUMN_KINDS: ComponentKind[] = ['civilization', 'unit', 'building', 'improvement', 'resource', 'technology', 'era'];

const CROSS_CUTTING_METHODS: MethodDef[] = [
  {
    id: 'text.plural_name', label: 'A name marked as a plural', componentKinds: [...PLURAL_NAME_KINDS], category: 'textRow', mechanism: 'text',
    tables: ['Language_en_US'],
    summary: 'Marks the English name as a plural, like “Horses” or “The Aztecs”, so the game writes “have” and “their”, not “has” and “its”.',
    limitations: ['Only for the English name, and where it stands in for a missing translation: a translation has its own mark, under Other languages.'],
    detect: (c) => (hasPluralName(c) ? 1 : 0),
  },
  {
    id: 'common.child_rows', label: 'Changes to its lists', componentKinds: LIST_KINDS, category: 'childRows', mechanism: 'mixed',
    // Each list by its name, and the game table its rows go to (a list hung on another column of a game table,
    // src/core/schema/listTables.ts, has a name of its own and writes that table).
    tables: [...new Set(LIST_SPECS.flatMap((spec) => [spec.table, gameTableOf(spec.table)]))],
    summary: 'Entries added to or removed from the item’s lists, such as its yields, free promotions and requirements.',
    limitations: ['Only the lists the editor offers for that kind of item.'],
    // Only rows of a list this kind may write: the rest are not written (validation says so).
    detect: (c) =>
      isTweak(c)
        ? 0
        : Object.entries(c.lists ?? {})
            .filter(([table]) => childTableSpec(table)?.kinds.includes(kindOf(c)))
            .reduce((n, [, e]) => n + (e?.added?.length ?? 0) + (e?.removed?.length ?? 0), 0),
  },
  {
    id: 'common.icon', label: 'Your own icon', componentKinds: ICON_KINDS, category: 'artAtlasRow', mechanism: 'art',
    // Its atlas, and the columns of its own row that name it (IconAtlas, PortraitIndex; a unit's flag too).
    tables: ['IconTextureAtlases', ...ICON_KINDS.map(ownTable)],
    summary: 'Your own icon, one you drew in 5CAM or a picture you added. 5CAM makes every size the game needs.',
    limitations: ['For a civilization, also make a white symbol in the icon designer. Without one, a picture with no see-through parts shows as a plain filled shape.'],
    detect: (c) => str(c.assets.icon) + (isNew(c, 'unit') ? str(c.assets.flag) : 0),
  },
  {
    id: 'audio.recordings', label: 'Recordings', componentKinds: ['civilization', 'building', 'greatWork'], category: 'newRow', mechanism: 'xml',
    tables: ['Audio_Sounds', 'Audio_2DSounds', 'Civilizations', 'Buildings', 'GreatWorks'],
    summary: 'Your own recordings: the Dawn of Man speech, a leader’s music at peace and at war or background sound, a wonder’s quote, or a Great Work.',
    limitations: ['Only a world wonder opens the wonder screen. An artifact has no playback screen.'],
    detect: (c) => isTweak(c) || c.area === 'improvement' || c.area === 'unit' ? 0 : audioPlaces(c.area).filter(({ place }) => c.assets[place]).length,
  },
  {
    // A unit's own selection sounds, new or a game unit's (art/audio.ts `unit`).
    id: 'audio.selection', label: 'A unit’s own selection sounds', componentKinds: ['unit', 'tweak'], category: 'newRow', mechanism: 'mixed',
    tables: ['Audio_Sounds', 'Audio_2DSounds', 'UnitGameplay2DScripts'],
    summary: 'Your own sounds for when a unit is selected, and for the first time it is.',
    limitations: [/* G435 */ 'The game may not play a mod’s sound here. Not tried in a game yet.'],
    detect: (c) => (c.area === 'unit' ? audioPlaces('unit', isTweak(c) ? 'existing' : 'new').filter(({ place }) => SELECTION_PLACES.has(place) && c.assets[place]).length : 0),
  },
  {
    // A game leader's own background sound in diplomacy (a new civilization's is one of
    // its recordings, above).
    id: 'tweak.leader_ambience', label: 'A game leader’s background sound in diplomacy', componentKinds: ['tweak'], category: 'newRow', mechanism: 'xml',
    tables: ['Audio_Sounds', 'Audio_2DSounds'],
    summary: 'Your own background sound for a leader of the game in diplomacy.',
    limitations: [/* G434 */ 'The game has a sound of the same name for its own leader, and may play that one. Not tried in a game yet.'],
    detect: (c) => (isTweak(c) && c.area === 'leader' && c.assets.leaderAmbience ? 1 : 0),
  },
  {
    // docs/reference/game-code/art-sounds-map-scripts.md "Audio_SoundScapes": a new improvement's.
    id: 'audio.ambience', label: 'Background sound on the map', componentKinds: ['improvement'], category: 'newRow', mechanism: 'xml',
    tables: AMBIENCE_TABLES,
    summary: 'A sound that keeps playing while the camera is over the item on the map, and one that plays now and then.',
    limitations: AMBIENCE_LIMITS,
    detect: (c) => isTweak(c) ? 0 : audioPlaces(c.area).filter(({ place }) => c.assets[place]).length,
  },
  {
    // The same on a change to a game terrain, feature (natural wonders included) or improvement.
    id: 'tweak.ambience', label: 'Background sound on the map of a game terrain, feature or improvement', componentKinds: ['tweak'], category: 'newRow', mechanism: 'xml',
    tables: [...AMBIENCE_TABLES, 'Terrains', 'Features'],
    summary: 'Your own sounds for a terrain, land cover or improvement of the game while the camera is over it.',
    limitations: AMBIENCE_LIMITS,
    detect: (c) => isTweak(c) ? audioPlaces(c.area, 'existing').filter(({ place }) => (place === 'ambience' || place === 'ambienceSound') && c.assets[place]).length : 0,
  },
  {
    id: 'common.wonder_picture', label: 'Wonder picture', componentKinds: ['building', 'tweak'], category: 'artAtlasRow', mechanism: 'art',
    // Its Buildings row's WonderSplashImage column names the picture.
    tables: ['Buildings'],
    summary: 'A picture of 972 by 568 pixels that shows when the world wonder is finished.',
    limitations: ['Only a world wonder’s picture is ever shown.'],
    detect: (c) => ((isNew(c, 'building') || (isTweak(c) && c.area === 'building')) ? str(c.assets.wonderSplash) : 0),
  },
  {
    id: 'common.extra_columns', label: 'Other settings from the game’s own lists', componentKinds: EXTRA_COLUMN_KINDS, category: 'scalarOverride', mechanism: 'mixed',
    // The item's own row's table: the change area of the same kind edits that table.
    tables: EXTRA_COLUMN_KINDS.map((kind) => tweakTargetInfo(kind as TweakTarget).table),
    summary: 'Any other setting the game keeps for this kind of item, under More settings.',
    limitations: ['Only settings the game has; any other name is refused.'],
    detect: (c) => (EXTRA_COLUMN_KINDS.includes(kindOf(c)) ? Object.keys(c.columns).filter((col) => !OWN_METHOD_COLUMNS[kindOf(c)]?.includes(col)).length : 0),
  },
  {
    id: 'common.localisation', label: 'Names and text (every language)', componentKinds: ['civilization', 'unit', 'building', 'improvement', 'resource', 'technology', 'era', 'promotion', 'policy', 'belief', 'gameSpeed', 'handicap', 'project', 'cityState', 'greatWork', 'religion', 'process', 'concept', 'unitCombat', 'goodyHut', 'victory', 'victoryAward', 'resolution', 'leagueSession', 'leagueName', 'leagueProject', 'leagueReward', 'aiLeaning', 'tweak'], category: 'textRow', mechanism: 'text',
    tables: ['Language_en_US', 'Language_FR_FR', 'Language_DE_DE', 'Language_ES_ES', 'Language_IT_IT', 'Language_PL_PL', 'Language_RU_RU', 'Language_JA_JP', 'Language_KO_KR', 'Language_ZH_HANT_HK'],
    summary: 'The names and texts of your mod in English, and in the game’s other nine languages: your translation, or else the English.',
    limitations: ['A language shows only to a player who has it installed.'],
    infrastructure: true,
    detect: () => 1,
  },
];

const MODINFO_METHODS: MethodDef[] = [
  {
    id: 'modinfo.activation', label: 'The mod’s description file', componentKinds: [], category: 'modinfo', mechanism: 'modinfo',
    tables: ['.modinfo'],
    summary: 'The file that tells the game what the mod is called, which files it has and in what order to read them.',
    limitations: ['The game reloads its sound system only when the mod includes recordings.'],
    detect: () => 0,
    detectProject: () => 1,
  },
  {
    id: 'modinfo.expansion_dependencies', label: 'Expansions and packs it needs', componentKinds: [], category: 'compatibility', mechanism: 'modinfo',
    tables: ['.modinfo'],
    summary: 'The expansions and packs a player needs for the mod: those that something in it comes from, and those you always require.',
    limitations: ['A pack chosen as not required is not checked by the game: for players without it, the parts that need it do nothing or fall back.'],
    detect: () => 0,
    // Every package the export requires: chosen as always required, or Automatic and needed (packageNeeds, from the
    // caller's validation pass when it has one, so the live analysis validates once).
    detectProject: (p, needs) => requiredPackages(p.properties, needs()).length,
  },
  {
    // Another mod's columns and tables, read from its own files (core/otherMods.ts).
    id: 'modinfo.other_mod_settings', label: 'Settings of a mod it needs', componentKinds: [], category: 'compatibility', mechanism: 'mixed',
    tables: ['.modinfo', '(tables another mod adds)'],
    summary: 'Settings that another mod adds to the game, which you can set once 5CAM has read that mod. Your mod then needs the other one, in the version 5CAM read or a later one.',
    limitations: [
      '5CAM does not know what another mod’s settings do: each is named from its own name, and that mod’s documentation says what it does.',
      'If your mod only loads after the other one and a player does not have it, these settings do nothing, and the rest of your mod should still work.',
      '5CAM cannot offer every setting another mod adds. Under that mod’s name in Mod properties it says which it leaves out, and why.',
    ],
    detect: () => 0,
    detectProject: (p) => otherModUses(p).reduce((n, m) => n + m.uses.length, 0),
  },
];

/** Every generated effect, as a first-class method record. */
export const METHOD_CATALOG: MethodDef[] = [
  ...CIVILIZATION_METHODS,
  ...UNIT_METHODS,
  ...BUILDING_METHODS,
  ...IMPROVEMENT_METHODS,
  ...RESOURCE_METHODS,
  ...TECH_ERA_METHODS,
  ...CLONED_ROW_METHODS,
  ...VICTORY_CONGRESS_METHODS,
  ...GREAT_WORK_METHODS,
  ...RELIGION_METHODS,
  ...TWEAK_METHODS,
  ...WORDS_METHODS,
  ...CROSS_CUTTING_METHODS,
  ...MODINFO_METHODS,
];

/**
 * Catalogue methods grouped by the component kind they apply to, built once in
 * catalogue order. Lets per-component lookups skip a full-catalogue scan (the
 * preview calls componentMethodsUsed for every component on every edit).
 */
const METHODS_BY_KIND: Map<ComponentKind, MethodDef[]> = (() => {
  const map = new Map<ComponentKind, MethodDef[]>();
  for (const m of METHOD_CATALOG) {
    for (const kind of m.componentKinds) {
      let arr = map.get(kind);
      if (!arr) map.set(kind, (arr = []));
      arr.push(m);
    }
  }
  return map;
})();

interface MethodUsage {
  id: string;
  label: string;
  /** Total rows/units this method contributes across the project. */
  rows: number;
}

interface ComponentMethodUsage {
  id: string;
  label: string;
  mechanism: MethodMechanism;
  /** Rows/units this component contributes through the method. */
  rows: number;
}

/**
 * The catalogue methods a single component actually uses, with a usage count —
 * for the preview's per-component method chips. Always-on infrastructure
 * (localisation) is excluded so the chips show meaningful, authored effects.
 */
export function componentMethodsUsed(c: ModComponent): ComponentMethodUsage[] {
  const out: ComponentMethodUsage[] = [];
  for (const m of METHODS_BY_KIND.get(kindOf(c)) ?? []) {
    if (m.infrastructure) continue;
    const rows = m.detect(c);
    if (rows > 0) out.push({ id: m.id, label: m.label, mechanism: m.mechanism, rows });
  }
  return out;
}

/**
 * Which catalogue methods a whole project actually uses, with a usage count.
 * Component methods are summed over the project's components; project-scope
 * methods (the .modinfo) are evaluated once. Methods contributing nothing are
 * dropped. Order follows {@link METHOD_CATALOG}.
 */
export function catalogMethodsUsed(project: ModProject, packageNeedsOf?: PackageNeed[]): MethodUsage[] {
  const used: MethodUsage[] = [];
  let needs = packageNeedsOf;
  const needsNow = () => (needs ??= packageNeeds(project));
  for (const m of METHOD_CATALOG) {
    let rows = m.detectProject ? m.detectProject(project, needsNow) : 0;
    // A method only applies to its declared kinds; this central gate lets the
    // cross-cutting detectors (icon, extra columns, localisation) stay simple.
    for (const c of project.components) {
      if (m.componentKinds.includes(kindOf(c))) rows += m.detect(c);
    }
    if (rows > 0) used.push({ id: m.id, label: m.label, rows });
  }
  return used;
}

/* -------------------------------- docs -------------------------------- */

const SAMPLE_KEYED: Record<string, string> = {
  resources: 'RESOURCE_WHEAT',
  terrains: 'TERRAIN_DESERT',
  specialists: 'SPECIALIST_MERCHANT',
};

/** A keyed-yield method's example SQL, by id, for the docs (only the three of core/methods have one). */
function keyedExample(id: string): string[] | null {
  const m = BUILDING_KEYED_YIELD_METHODS.find((k) => k.id === id);
  if (!m) return null;
  // Written as the building generator writes it.
  const building = newBuilding('Grand Aquarium');
  building.lists = { [m.table]: { added: [{ [m.keyColumn]: SAMPLE_KEYED[m.keyRef]!, YieldType: 'YIELD_CULTURE', Yield: 2 }] } };
  return childRowsSql(building, 'BUILDING_GRAND_AQUARIUM').statements.filter((line) => line !== '' && !line.startsWith('--'));
}

/**
 * Render the whole catalogue as Markdown reference docs, grouped by Civ V
 * behaviour category. Generated from the catalogue the engine reads, so the
 * docs cannot drift from the registered behaviour (a test asserts
 * docs/methods.md matches this).
 */
export function renderCatalogDocs(catalog: MethodDef[] = METHOD_CATALOG): string {
  const lines: string[] = [
    '# What 5CAM can write into a mod',
    '',
    '_Made from `src/core/methodCatalog.ts`: run `UPDATE_DOCS=1 npx vitest run tests/methodCatalog.test.ts` to remake it, and do not edit it by hand._',
    '',
    'Everything 5CAM can put in a mod: what it does in the game and what to know about it. The preview lists the ones your',
    'mod uses under “Technical details” of each part. The small print of each is for modders: the kind of file it is written in, and',
    'the game’s own names for the lists it writes to.',
    '',
  ];
  const order = Object.keys(METHOD_CATEGORY_LABELS) as MethodCategory[];
  for (const category of order) {
    const methods = catalog.filter((m) => m.category === category);
    if (methods.length === 0) continue;
    lines.push(`## ${METHOD_CATEGORY_LABELS[category]}`, '');
    // The own words of each kind are the same but for the kind: said once, then a line for each.
    const words = methods.filter((m) => WORDS_METHODS.includes(m));
    if (words.length > 1) {
      lines.push(
        '### Uses its own words', '',
        'The texts you write for an item. One you leave empty gets the game’s own or words made from its name, and is not counted here.', '',
        ...words[0]!.limitations.map((l) => `- ${l}`), '',
        `Written as ${METHOD_MECHANISM_LABELS[words[0]!.mechanism]}, for:`, '',
        ...words.map((m) => `- ${m.componentKinds.map((k) => COMPONENT_DEFS[k].label).join(', ')} <sub>\`${m.id}\` · ${m.tables.map((t) => `\`${t}\``).join(', ')}</sub>`), '',
      );
    }
    for (const m of methods.filter((x) => words.length < 2 || !words.includes(x))) {
      const applies = m.componentKinds.length ? m.componentKinds.map((k) => COMPONENT_DEFS[k].label).join(', ') : 'The whole mod';
      lines.push(
        `### ${m.label}`,
        '',
        m.summary,
        '',
        ...m.limitations.map((l) => `- ${l}`),
        '',
        `For: ${applies}.`,
        '',
        `<sub>\`${m.id}\` · written as ${METHOD_MECHANISM_LABELS[m.mechanism]}${m.tables.length ? ` · ${m.tables.map((t) => `\`${t}\``).join(', ')}` : ''}</sub>`,
        '',
      );
      const example = keyedExample(m.id);
      if (example) {
        lines.push('For example:', '', '```sql', ...example, '```', '');
      }
    }
  }
  return lines.join('\n');
}
