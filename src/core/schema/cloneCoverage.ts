/**
 * Clone-coverage catalogue — the single source of which child tables each
 * "clone a base row" component family copies, so what a clone does and does not
 * inherit is explicit data rather than lists scattered across the generators.
 *
 * Civ V mods made here author a new row by cloning an existing one (a unit,
 * building, resource, or a promotion/policy/belief/game-speed/difficulty/project/city-state/city focus) and
 * then copying a curated set of that row's child-table rows. The main row clone
 * copies every column; the child clone copies only the tables listed here. This
 * catalogue makes that boundary first-class:
 *
 *   - the generators read their copied child tables from here (one source, so
 *     what is said to be copied can't drift from what is),
 *   - the build audit reports, per cloning kind, exactly which child tables were
 *     inherited and which known ones were intentionally left out and why,
 *   - the words keep them apart: a *curated semantic clone* (row + the
 *     listed child tables), not an unrestricted "full clone" of every child table.
 *
 * Every table of the game's own database keyed by a copied kind is either copied
 * or left out by name in `omitted`, with why. A table another mod adds is not
 * known here. Kept React/Electron-free like the rest of core.
 */

import type { ComponentKind } from '../types';

/**
 * What a copied child table is to the user:
 *   - 'effect': something the item does or needs, which a player sees (a
 *     promotion, a yield, an upgrade path, the worker builds);
 *   - 'ai': how much the AI wants it (`*_Flavors`);
 *   - 'plumbing': what makes the item work at all but is not an effect
 *     (selection sounds, AI roles, era music and voice-overs).
 * "Start with no copied effects" skips the 'effect' tables only.
 */
export type CloneChildRole = 'effect' | 'ai' | 'plumbing';

interface CloneChildTable {
  /** Child table cloned, e.g. 'Unit_FreePromotions'. */
  table: string;
  /** Foreign-key column joining the child row to its parent, e.g. 'UnitType'. */
  parentColumn: string;
  /** What the table is to the user; see {@link CloneChildRole}. */
  role: CloneChildRole;
}

/**
 * Tables that are neither an effect nor AI wishes: sounds, AI roles, era music,
 * and a game speed's turn schedule (GameSpeed_Turns), without which the speed
 * has no calendar at all.
 */
const PLUMBING = new Set([
  'UnitGameplay2DScripts', 'Unit_AITypes', 'Unit_NotAITypes', 'Era_Soundtracks', 'Era_NewEraVOs', 'Era_CitySoundscapes', 'GameSpeed_Turns',
  // What a unit type is (the promotions its units can take: without them none can ever be
  // promoted) and where an ancient ruin reward is found (the difficulty levels whose ruins give it: without them it never
  // appears). Neither is an effect to leave out (ruins-victories-congress.md Parts A and B).
  'UnitCombat_Promotions', 'Goody_Handicaps',
]);

/** The role of a copied table: `*_Flavors` are AI wishes, {@link PLUMBING} is plumbing, everything else an effect. */
export function cloneChildRole(table: string): CloneChildRole {
  if (/_Flavors$/.test(table)) return 'ai';
  return PLUMBING.has(table) ? 'plumbing' : 'effect';
}

interface CloneRelationship {
  /** The component kind authored by cloning this parent. */
  kind: ComponentKind;
  /** Base table the main row is cloned from, e.g. 'Units'. */
  parentTable: string;
  /** Key column the clone matches on (always the row Type). */
  parentKey: string;
  /** Child tables cloned, in generation order (the single source the generators read). */
  copied: CloneChildTable[];
  /** Known child tables deliberately NOT cloned, with why (not exhaustive — see file header). */
  omitted: { table: string; reason: string }[];
  /** A human note on the clone's coverage, when worth stating (e.g. row/art only). */
  note?: string;
}

/** Build a copied-child-table list from table names sharing one foreign-key column. */
const fk = (parentColumn: string, tables: string[]): CloneChildTable[] => tables.map((table) => ({ table, parentColumn, role: cloneChildRole(table) }));

const RELATIONSHIPS: Partial<Record<ComponentKind, CloneRelationship>> = {
  unit: {
    kind: 'unit',
    parentTable: 'Units',
    parentKey: 'Type',
    copied: fk('UnitType', [
      'Unit_AITypes',
      'Unit_FreePromotions',
      'Unit_ClassUpgrades',
      'Unit_Flavors',
      'Unit_ResourceQuantityRequirements',
      'Unit_Builds',
      'Unit_BuildingClassRequireds',
      'Unit_YieldFromKills',
      // Empty in the base export but filled by DLC and other mods' units, so a
      // clone of such a unit keeps what they hold.
      'Unit_Buildings',
      'Unit_GreatPersons',
      'Unit_NotAITypes',
      'Unit_ProductionModifierBuildings',
      'Unit_ProductionTraits',
      'Unit_TechTypes',
      // The unit's selection sounds: a clone without this row is silent.
      'UnitGameplay2DScripts',
    ]),
    omitted: [
      { table: 'Unit_UniqueNames', reason: "holds the source’s individual Great Person names (and their Great Works), which are wrong on a renamed clone." },
    ],
    note: 'Copies every Unit_* table keyed by UnitType except Unit_UniqueNames, plus UnitGameplay2DScripts (sounds).',
  },
  building: {
    kind: 'building',
    parentTable: 'Buildings',
    parentKey: 'Type',
    // Every Building_* table keyed by BuildingType in the all-DLC export: many
    // buildings keep their main effect in one of these (Barracks XP, Factory
    // coal, Museum theming, the Pyramids' Workers), so none is left behind.
    copied: fk('BuildingType', [
      'Building_Flavors',
      // The units it gives when finished (Pyramids: 2 Workers). The "free units"
      // field replaces a copied row of the same unit; the keeps list removes one.
      'Building_FreeUnits',
      'Building_YieldChanges',
      'Building_YieldModifiers',
      'Building_ResourceYieldChanges',
      'Building_TerrainYieldChanges',
      'Building_SeaPlotYieldChanges',
      'Building_SpecialistYieldChanges',
      'Building_TechEnhancedYieldChanges',
      'Building_LocalResourceOrs',
      'Building_ClassesNeededInCity',
      'Building_AreaYieldModifiers',
      'Building_BuildingClassHappiness',
      'Building_BuildingClassYieldChanges',
      'Building_DomainFreeExperiencePerGreatWork',
      'Building_DomainFreeExperiences',
      'Building_DomainProductionModifiers',
      'Building_FeatureYieldChanges',
      'Building_FreeSpecialistCounts',
      'Building_GlobalYieldModifiers',
      'Building_HurryModifiers',
      'Building_LakePlotYieldChanges',
      'Building_LocalResourceAnds',
      'Building_LockedBuildingClasses',
      'Building_PrereqBuildingClasses',
      'Building_ResourceCultureChanges',
      'Building_ResourceFaithChanges',
      'Building_ResourceQuantity',
      'Building_ResourceQuantityRequirements',
      'Building_ResourceYieldModifiers',
      'Building_RiverPlotYieldChanges',
      'Building_SeaResourceYieldChanges',
      'Building_TechAndPrereqs',
      'Building_ThemingBonuses',
      'Building_UnitCombatFreeExperiences',
      'Building_UnitCombatProductionModifiers',
      'Building_YieldChangesPerPop',
      'Building_YieldChangesPerReligion',
    ]),
    omitted: [],
    note: 'Copies every Building_* table keyed by BuildingType.',
  },
  resource: {
    kind: 'resource',
    parentTable: 'Resources',
    parentKey: 'Type',
    copied: fk('ResourceType', [
      'Resource_YieldChanges',
      'Resource_Flavors',
      'Improvement_ResourceTypes',
      'Improvement_ResourceType_Yields',
      'Resource_TerrainBooleans',
      'Resource_FeatureBooleans',
      'Resource_FeatureTerrainBooleans',
      'Resource_QuantityTypes',
    ]),
    omitted: [],
    note: 'Copies the resource row plus its yield, flavour, improvement-link and natural-placement child rows.',
  },
  promotion: {
    kind: 'promotion',
    parentTable: 'UnitPromotions',
    parentKey: 'Type',
    copied: fk('PromotionType', [
      'UnitPromotions_CivilianUnitType',
      'UnitPromotions_Domains',
      'UnitPromotions_Features',
      'UnitPromotions_PostCombatRandomPromotion',
      'UnitPromotions_Terrains',
      'UnitPromotions_UnitClasses',
      'UnitPromotions_UnitCombatMods',
    ]),
    // Written by the app as its own rows (childTables/promotions.ts `startsWith`).
    omitted: [
      {
        table: 'UnitPromotions_UnitCombats',
        reason: "copied when the game loads, it would also take a combat type of this mod that its base reached first, by file order; 5CAM writes the base’s combat types instead, as rows of the new promotion’s own.",
      },
    ],
  },
  policy: {
    kind: 'policy',
    parentTable: 'Policies',
    parentKey: 'Type',
    copied: fk('PolicyType', [
      'Policy_BuildingClassCultureChanges',
      'Policy_BuildingClassHappiness',
      'Policy_BuildingClassProductionModifiers',
      'Policy_BuildingClassTourismModifiers',
      'Policy_BuildingClassYieldChanges',
      'Policy_BuildingClassYieldModifiers',
      'Policy_CapitalYieldChanges',
      'Policy_CapitalYieldModifiers',
      'Policy_CapitalYieldPerPopChanges',
      'Policy_CityYieldChanges',
      'Policy_CoastalCityYieldChanges',
      'Policy_Disables',
      'Policy_Flavors',
      'Policy_FreeItems',
      'Policy_FreePromotions',
      'Policy_FreePromotionUnitCombats',
      'Policy_FreeUnitClasses',
      'Policy_GreatWorkYieldChanges',
      'Policy_HurryModifiers',
      'Policy_ImprovementCultureChanges',
      'Policy_ImprovementYieldChanges',
      'Policy_SpecialistExtraYields',
      'Policy_TourismOnUnitCreation',
      'Policy_UnitCombatFreeExperiences',
      'Policy_UnitCombatProductionModifiers',
      'Policy_ValidSpecialists',
      'Policy_YieldModifiers',
    ]),
    omitted: [
      { table: 'Policy_PrereqPolicies', reason: 'so a cloned policy starts unchained — its branch/prerequisite position is authored deliberately, not inherited.' },
      { table: 'Policy_PrereqORPolicies', reason: 'as above — prerequisite links are not inherited from the clone source.' },
    ],
  },
  belief: {
    kind: 'belief',
    parentTable: 'Beliefs',
    parentKey: 'Type',
    copied: fk('BeliefType', [
      'Belief_BuildingClassFaithPurchase',
      'Belief_BuildingClassHappiness',
      'Belief_BuildingClassTourism',
      'Belief_BuildingClassYieldChanges',
      'Belief_CityYieldChanges',
      'Belief_EraFaithUnitPurchase',
      'Belief_FeatureYieldChanges',
      'Belief_HolyCityYieldChanges',
      'Belief_ImprovementYieldChanges',
      'Belief_MaxYieldModifierPerFollower',
      'Belief_ResourceHappiness',
      'Belief_ResourceQuantityModifiers',
      'Belief_ResourceYieldChanges',
      'Belief_TerrainYieldChanges',
      'Belief_YieldChangeAnySpecialist',
      'Belief_YieldChangeNaturalWonder',
      'Belief_YieldChangePerForeignCity',
      'Belief_YieldChangePerXForeignFollowers',
      'Belief_YieldChangeTradeRoute',
      'Belief_YieldChangeWorldWonder',
      'Belief_YieldModifierNaturalWonder',
    ]),
    omitted: [],
  },
  gameSpeed: {
    kind: 'gameSpeed',
    parentTable: 'GameSpeeds',
    parentKey: 'Type',
    copied: fk('GameSpeedType', ['GameSpeed_Turns']),
    omitted: [],
  },
  handicap: {
    kind: 'handicap',
    parentTable: 'HandicapInfos',
    parentKey: 'Type',
    copied: fk('HandicapType', ['HandicapInfo_AIFreeTechs', 'HandicapInfo_FreeTechs']),
    // Its ancient ruin rewards are written by the app as its own rows (childTables/handicaps.ts
    // `startsWith`): copied when the game loads, they would also take any reward of this mod already on its base level,
    // depending on the order the files run, which its list could not show.
    omitted: [
      {
        table: 'HandicapInfo_Goodies',
        reason: "copied when the game loads, it would also take a reward of this mod that reached the base level first; 5CAM writes the base level’s game rewards instead, as rows of the new level’s own.",
      },
    ],
  },
  // docs/reference/game-code/projects.md, Part 2.
  project: {
    kind: 'project',
    parentTable: 'Projects',
    parentKey: 'Type',
    copied: fk('ProjectType', ['Project_Flavors', 'Project_Prereqs', 'Project_ResourceQuantityRequirements']),
    omitted: [
      {
        table: 'Project_VictoryThresholds',
        reason:
          "a spaceship part’s row would add a part every player must build to win by science (and could make that victory impossible), so a new project never counts towards a victory.",
      },
    ],
  },
  // docs/reference/game-code/city-states.md, Parts 2 and 3.
  cityState: {
    kind: 'cityState',
    parentTable: 'MinorCivilizations',
    parentKey: 'Type',
    copied: fk('MinorCivType', ['MinorCivilization_Flavors']),
    omitted: [
      {
        table: 'MinorCivilization_CityNames',
        reason:
          "the base’s city names are its own (its first is its capital’s name, the same as its own name), so a copy would name the new city-state’s capital after the base. A new city-state’s first city name is its own name instead, written by 5CAM.",
      },
    ],
  },
  // docs/reference/game-code/religions-great-works-routes.md, Part 9: a city focus keeps its base's share of
  // production turned into a yield and its AI wishes; the base is Wealth or Research, never a World Congress project's.
  process: {
    kind: 'process',
    parentTable: 'Processes',
    parentKey: 'Type',
    copied: fk('ProcessType', ['Process_ProductionYields', 'Process_Flavors']),
    omitted: [],
  },
  // docs/reference/game-code/ruins-victories-congress.md Part A: a unit type is a key. Its copy can
  // take the promotions its base can (its own rows of UnitPromotions_UnitCombats, by unit type: src/core/schema/listTables.ts),
  // and nothing else: the bonuses aimed at its base's units stay theirs.
  unitCombat: {
    kind: 'unitCombat',
    parentTable: 'UnitCombatInfos',
    parentKey: 'Type',
    copied: [],
    omitted: [
      {
        table: 'UnitCombat_Promotions',
        reason: "copied when the game loads, it would also take a promotion of this mod that its base reached first, by file order; 5CAM writes the base’s promotions instead, as rows of the new combat type’s own.",
      },
    ],
    note: "Copies only the promotions its base’s units can take. A bonus the game aims at its base’s units (Bonus vs Mounted (50), the Stable’s experience for them) is about those units, so it does not reach the new kind unless a promotion, building, policy or unique ability names it.",
  },
  // ruins-victories-congress.md Part B: an ancient ruin reward's row only. Its difficulty levels
  // (HandicapInfo_Goodies by reward: src/core/schema/listTables.ts) are written as its own rows, starting with its base's
  // game levels (childTables/goodyHuts.ts `startsWith`), so a level of this mod never joins it by the order files run.
  goodyHut: {
    kind: 'goodyHut',
    parentTable: 'GoodyHuts',
    parentKey: 'Type',
    copied: [],
    note: "Clones the reward’s row only (what it gives, its sound); its difficulty levels are written by 5CAM as its own rows, starting with its base’s game levels.",
    omitted: [
      {
        table: 'Goody_Handicaps',
        reason: "copied when the game loads, it would also take a difficulty level of this mod that the base reward reached first; 5CAM writes the game’s levels of the base reward instead, as rows of the new reward’s own.",
      },
    ],
  },
  // docs/reference/game-code/ruins-victories-congress.md: a victory keeps its base's "also needs"
  // counts and its awards; the World Congress rows have no lists of their own (a project's process and enabling
  // resolution are written by its generator, its rewards are rows it points at).
  victory: {
    kind: 'victory',
    parentTable: 'Victories',
    parentKey: 'Type',
    copied: fk('VictoryType', ['BuildingClass_VictoryThresholds', 'Project_VictoryThresholds', 'VictoryPointAwards']),
    omitted: [],
  },
  resolution: { kind: 'resolution', parentTable: 'Resolutions', parentKey: 'Type', copied: [], omitted: [], note: 'A resolution has no lists: its effects are columns of its row.' },
  leagueSession: { kind: 'leagueSession', parentTable: 'LeagueSpecialSessions', parentKey: 'Type', copied: [], omitted: [], note: 'A special session has no lists: its votes, era and delegates are columns of its row.' },
  leagueName: { kind: 'leagueName', parentTable: 'LeagueNames', parentKey: 'Type', copied: [], omitted: [], note: 'A congress name is only its words (its NameKey).' },
  leagueProject: {
    kind: 'leagueProject',
    parentTable: 'LeagueProjects',
    parentKey: 'Type',
    copied: [],
    omitted: [],
    note: 'Writes its own city focus (a copy of its base project’s, in Processes) and the resolution that starts it (a copy of its base project’s, in Resolutions).',
  },
  leagueReward: { kind: 'leagueReward', parentTable: 'LeagueProjectRewards', parentKey: 'Type', copied: [], omitted: [], note: 'A reward has no lists: what it gives is columns of its row.' },
  improvement: {
    kind: 'improvement',
    parentTable: 'Improvements',
    parentKey: 'Type',
    copied: [],
    omitted: [],
    note: 'Clones the row for its art define and column defaults only; yields, valid terrains and the worker build action are authored fresh, not inherited from child tables.',
  },
  era: {
    kind: 'era',
    parentTable: 'Eras',
    parentKey: 'Type',
    copied: fk('EraType', ['Era_Soundtracks', 'Era_NewEraVOs', 'Era_CitySoundscapes']),
    omitted: [],
    note: 'Clones the era’s pacing/cost columns and its music, new-era voice-over and city soundscapes; the row is appended after the Future era.',
  },
};

/**
 * The kinds one generator, validator and editor layout serve (generate/clonedComponent.ts): a new row that is a copy of
 * a game row with its settings and lists changed. The other kinds above (a unit, building, resource, improvement or
 * era) copy a row too, each with a generator of its own.
 */
export const CLONED_KINDS = ['promotion', 'policy', 'belief', 'gameSpeed', 'handicap', 'project', 'cityState', 'process', 'unitCombat', 'goodyHut', 'victory', 'resolution', 'leagueSession', 'leagueName', 'leagueProject', 'leagueReward'] as const satisfies readonly ComponentKind[];

/** Every clone relationship in a stable order (for deterministic reporting). */
export const CLONE_RELATIONSHIPS: CloneRelationship[] = Object.values(RELATIONSHIPS).filter((r): r is CloneRelationship => r !== undefined);

/** The clone relationship for a kind, or undefined for kinds that don't clone a base row. */
export function cloneRelationship(kind: ComponentKind): CloneRelationship | undefined {
  return RELATIONSHIPS[kind];
}

/**
 * The child tables a kind's clone copies, in generation order — the single list
 * the generators iterate. Empty for kinds that clone the row only (improvement)
 * or that don't clone at all.
 */
export function cloneChildTables(kind: ComponentKind): CloneChildTable[] {
  return RELATIONSHIPS[kind]?.copied ?? [];
}

/**
 * The child tables a kind's clone copies for one component: all of them, or,
 * when the component starts with no copied effects, only the AI and plumbing
 * tables. `skipped` lists the effect tables left out, for the audit.
 */
export function copiedChildTables(kind: ComponentKind, noCopiedEffects: boolean | undefined): { copied: CloneChildTable[]; skipped: CloneChildTable[] } {
  const all = cloneChildTables(kind);
  if (!noCopiedEffects) return { copied: all, skipped: [] };
  return { copied: all.filter((t) => t.role !== 'effect'), skipped: all.filter((t) => t.role === 'effect') };
}
