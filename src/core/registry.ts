/**
 * Central component registry.
 *
 * One entry per component kind ties together what would otherwise be spread
 * across parallel switch statements and hand-kept lists: the display label, the
 * factory, the per-kind validator, and the file generator. Adding a component
 * kind becomes a registry entry (plus an editor — see the renderer's editor
 * registry) rather than edits scattered across a dozen files.
 *
 * Kept React/Electron-free so the core stays usable headless. The dispatch
 * helpers (`generateComponent`, `validateComponent`) localise the one cast the
 * correlated union of (kind → typed def) otherwise forces on every call site.
 */

import { kindOf, type ComponentKind, type ComponentOfKind, type ModComponent } from './types';
import { FIVE_CAM_STAMP, type Ctx, type GeneratedTextFile } from './generate/shared';
import type { V } from './validate/shared';
import { renderGameDataXml } from './emit/xml';
import { renderSqlScript } from './emit/sql';
import { toFileFragment } from './ids';

import {
  newBelief,
  newBuilding,
  newCivilization,
  newEra,
  newGameSpeed,
  newHandicap,
  newGameProject,
  newCityState,
  newGreatWork,
  newReligion,
  newProcess,
  newConcept,
  newUnitCombat,
  newGoodyHut,
  newVictory,
  newVictoryAward,
  newResolution,
  newLeagueSession,
  newLeagueName,
  newLeagueProject,
  newLeagueReward,
  newAiLeaning,
  newFlavor,
  newOtherModList,
  newImprovement,
  newPolicy,
  newPromotion,
  newResource,
  newTechnology,
  newTweak,
  newUnit,
} from './factory';

import { generateCivilization } from './generate/civilization';
import { generateUnit } from './generate/unit';
import { generateBuilding } from './generate/building';
import { generateImprovement } from './generate/improvement';
import { generateResource } from './generate/resource';
import { generateTechnology } from './generate/technology';
import { generateEra } from './generate/era';
import { generateClonedComponent } from './generate/clonedComponent';
import { generateTweak } from './generate/tweak';
import { generateGreatWork } from './generate/greatWork';
import { generateReligion } from './generate/religion';
import { generateConcept } from './generate/concept';
import { generateAiLeaning } from './generate/aiLeaning';
import { generateFlavor } from './generate/flavor';
import { generateOtherModList } from './generate/otherModList';
import { validateOtherModList } from './validate/validateOtherModList';

import { validateCivilization } from './validate/validateCivilization';
import { validateUnit } from './validate/validateUnit';
import { validateBuilding } from './validate/validateBuilding';
import { validateImprovement } from './validate/validateImprovement';
import { validateResource } from './validate/validateResource';
import { validateTechnology } from './validate/validateTechnology';
import { validateEra } from './validate/validateEra';
import { validateClonedComponent } from './validate/validateClonedComponent';
import { validateTweak } from './validate/validateTweak';
import { validateGreatWork } from './validate/validateGreatWork';
import { validateVictoryAward } from './validate/validateVictoryAward';
import { generateVictoryAward } from './generate/victoryAward';
import { validateReligion } from './validate/validateReligion';
import { validateConcept } from './validate/validateConcept';
import { validateAiLeaning } from './validate/validateAiLeaning';
import { validateFlavor } from './validate/validateFlavor';

type ComponentOf<K extends ComponentKind> = ComponentOfKind<K>;

interface ComponentDef<K extends ComponentKind = ComponentKind> {
  kind: K;
  /** Singular display label, e.g. "Civilization", "Social policy": the side list's badge, the Delete button, the kind counts. */
  label: string;
  /** The words of its line in the Add menu, when longer than the label ("Change something already in the game"). */
  addLabel?: string;
  /** One line under it in the Add menu: what a beginner makes with it. */
  description: string;
  /** Create a new component of this kind with playable defaults. */
  create: (name?: string) => ComponentOf<K>;
  /** Per-kind validation; the project-wide and common checks run first (validate/index.ts). */
  validate: (v: V, c: ComponentOf<K>) => void;
  /** Produce this component's generated mod files (XML/SQL). */
  generate: (ctx: Ctx, c: ComponentOf<K>) => GeneratedTextFile[];
}

// Civilizations author XML tables plus a companion art SQL file; technologies
// author XML tables. Both are wrapped into GeneratedTextFiles here so every
// registry entry presents the same uniform `generate -> files` shape.
function generateCivilizationFiles(ctx: Ctx, civ: ComponentOf<'civilization'>): GeneratedTextFile[] {
  const { tables, sqlFiles } = generateCivilization(ctx, civ);
  return [
    {
      path: `XML/Civ_${toFileFragment(civ)}.xml`,
      updateDatabase: true,
      content: renderGameDataXml(tables, `${FIVE_CAM_STAMP}\nCivilization: ${civ.name}`),
    },
    ...sqlFiles,
  ];
}

function generateTechnologyFiles(ctx: Ctx, tech: ComponentOf<'technology'>): GeneratedTextFile[] {
  const { tables, sqlStatements } = generateTechnology(ctx, tech);
  return [
    {
      path: `XML/Tech_${toFileFragment(tech)}.xml`,
      updateDatabase: true,
      content: renderGameDataXml(tables, `${FIVE_CAM_STAMP}\nTechnology: ${tech.name}`),
    },
    // Its rows naming something this mod makes in SQL (a promotion), after that exists: SQL runs after every XML file.
    ...(sqlStatements.length > 0
      ? [{ path: `SQL/Tech_${toFileFragment(tech)}.sql`, updateDatabase: true, content: renderSqlScript({ header: `${FIVE_CAM_STAMP}\nTechnology: ${tech.name}, rows naming this mod’s own items.`, statements: sqlStatements }) }]
      : []),
  ];
}

/** Identity helper that pins each entry's `K` to its `kind` for the mapped type below. */
function def<K extends ComponentKind>(d: ComponentDef<K>): ComponentDef<K> {
  return d;
}

/**
 * The registry. Order is the order the UI lists the Add buttons. The
 * clone-and-author kinds (promotion/policy/belief/gameSpeed/handicap/project/cityState/process/unitCombat/goodyHut) share one
 * validator and one generator but each keep their own factory and label.
 */
export const COMPONENT_DEFS: { [K in ComponentKind]: ComponentDef<K> } = {
  civilization: def({ kind: 'civilization', label: 'Civilization', description: 'A new civilization to play, with its leader and unique ability', create: newCivilization, validate: validateCivilization, generate: generateCivilizationFiles }),
  unit: def({ kind: 'unit', label: 'Unit', description: 'A new unit based on one of the game’s, for everyone or for one civilization', create: newUnit, validate: validateUnit, generate: generateUnit }),
  building: def({ kind: 'building', label: 'Building', description: 'A new building based on one of the game’s, such as a Market with more gold, for everyone or for one civilization', create: newBuilding, validate: validateBuilding, generate: generateBuilding }),
  improvement: def({ kind: 'improvement', label: 'Improvement', description: 'Something workers build on a tile, such as a Farm or a Mine', create: newImprovement, validate: validateImprovement, generate: generateImprovement }),
  resource: def({ kind: 'resource', label: 'Resource', description: 'A new bonus, luxury or strategic resource, scattered over new maps or given by a building, an ability or city-states', create: newResource, validate: validateResource, generate: generateResource }),
  technology: def({ kind: 'technology', label: 'Technology', description: 'A new technology in the tech tree', create: newTechnology, validate: validateTechnology, generate: generateTechnologyFiles }),
  era: def({ kind: 'era', label: 'Era', description: 'A new era after the game’s last one', create: newEra, validate: validateEra, generate: generateEra }),
  promotion: def({ kind: 'promotion', label: 'Promotion', description: 'A new bonus units can earn or start with', create: newPromotion, validate: validateClonedComponent, generate: generateClonedComponent }),
  policy: def({ kind: 'policy', label: 'Social policy', description: 'A new social policy in a policy branch', create: newPolicy, validate: validateClonedComponent, generate: generateClonedComponent }),
  belief: def({ kind: 'belief', label: 'Religious belief', description: 'A new bonus to choose for a pantheon or a religion', create: newBelief, validate: validateClonedComponent, generate: generateClonedComponent }),
  gameSpeed: def({ kind: 'gameSpeed', label: 'Game speed', description: 'A new game speed, for a longer or shorter game', create: newGameSpeed, validate: validateClonedComponent, generate: generateClonedComponent }),
  handicap: def({ kind: 'handicap', label: 'Difficulty level', description: 'A new difficulty level, with its own bonuses for you and for computer players', create: newHandicap, validate: validateClonedComponent, generate: generateClonedComponent }),
  project: def({ kind: 'project', label: 'Project', addLabel: 'Project, like the Manhattan Project', description: 'Something a city works on until it is finished, like the Apollo Program, that unlocks units or other projects', create: newGameProject, validate: validateClonedComponent, generate: generateClonedComponent }),
  cityState: def({ kind: 'cityState', label: 'City-state', description: 'A new city-state, like Geneva or Riga, that joins the ones a game picks from', create: newCityState, validate: validateClonedComponent, generate: generateClonedComponent }),
  greatWork: def({
    kind: 'greatWork',
    label: 'Great Work',
    addLabel: 'Great Work: a book, a painting, a piece of music or an artifact',
    description: 'A new writing, painting, piece of music or archaeological find for Great Work slots, carried by a Great Person or dug up',
    create: newGreatWork,
    validate: validateGreatWork,
    generate: generateGreatWork,
  }),
  religion: def({
    kind: 'religion',
    label: 'Religion',
    addLabel: 'Religion players can found',
    description: 'A new religion to found, with its own name, text and symbol, beside the game’s own',
    create: newReligion,
    validate: validateReligion,
    generate: generateReligion,
  }),
  process: def({ kind: 'process', label: 'City focus', addLabel: 'City focus, like Wealth or Research', description: 'Something a city works on instead of building, turning part of its production into gold, science or food', create: newProcess, validate: validateClonedComponent, generate: generateClonedComponent }),
  concept: def({ kind: 'concept', label: 'Civilopedia page', addLabel: 'Civilopedia page, in Game Concepts', description: 'A page of your own in the Civilopedia, to explain what your mod adds', create: newConcept, validate: validateConcept, generate: generateConcept }),
  unitCombat: def({ kind: 'unitCombat', label: 'Combat type', addLabel: 'Combat type, like Melee or Mounted', description: 'A new kind of unit, like Melee or Mounted, that bonuses and promotions can be aimed at', create: newUnitCombat, validate: validateClonedComponent, generate: generateClonedComponent }),
  goodyHut: def({ kind: 'goodyHut', label: 'Ancient ruin reward', description: 'A new reward a unit can find in ancient ruins, like gold or a free technology', create: newGoodyHut, validate: validateClonedComponent, generate: generateClonedComponent }),
  // docs/reference/game-code/ruins-victories-congress.md: victories and the World Congress.
  victory: def({ kind: 'victory', label: 'Victory', addLabel: 'Victory, a new way to win', description: 'A new way to win the game, switched on at game setup, with the conditions a team must meet', create: newVictory, validate: validateClonedComponent, generate: generateClonedComponent }),
  victoryAward: def({ kind: 'victoryAward', label: 'Victory points award', addLabel: 'Victory points award', description: 'Victory points a team earns once, for having a number of cities, or one city of a certain size', create: newVictoryAward, validate: validateVictoryAward, generate: generateVictoryAward }),
  resolution: def({ kind: 'resolution', label: 'World Congress resolution', addLabel: 'World Congress resolution', description: 'A new resolution the World Congress can vote on, with its effects', create: newResolution, validate: validateClonedComponent, generate: generateClonedComponent }),
  leagueSession: def({ kind: 'leagueSession', label: 'World Congress special session', addLabel: 'World Congress special session', description: 'A special session held when the world reaches an era, setting delegates and how often the Congress meets', create: newLeagueSession, validate: validateClonedComponent, generate: generateClonedComponent }),
  leagueName: def({ kind: 'leagueName', label: 'World Congress name', addLabel: 'World Congress name', description: 'Another name the World Congress can take when its host changes', create: newLeagueName, validate: validateClonedComponent, generate: generateClonedComponent }),
  leagueProject: def({ kind: 'leagueProject', label: 'World Congress project', addLabel: 'World Congress project, like the World’s Fair', description: 'A project every civilization can put production into once a resolution starts it, with rewards by share', create: newLeagueProject, validate: validateClonedComponent, generate: generateClonedComponent }),
  leagueReward: def({ kind: 'leagueReward', label: 'World Congress project reward', addLabel: 'World Congress project reward', description: 'A reward a World Congress project gives for a share of its cost', create: newLeagueReward, validate: validateClonedComponent, generate: generateClonedComponent }),
  aiLeaning: def({
    kind: 'aiLeaning',
    label: 'Computer players’ leaning',
    // CvEconomicAI.cpp 715-718, CvMilitaryAI.cpp 2542-2545 (schema/aiLeanings.ts).
    addLabel: 'What every computer player leans towards',
    description: 'Make every computer player (or city-state) care more, or less, about something: wonders, expansion, ships or gold',
    create: newAiLeaning,
    validate: validateAiLeaning,
    generate: (ctx, c) => generateAiLeaning(ctx, c),
  }),
  // docs/reference/game-code/other-settings.md, "Flavors": a goal of this mod's own.
  flavor: def({
    kind: 'flavor',
    label: 'Goal for computer players',
    addLabel: 'Goal for computer players, one of your own',
    description: 'A new goal, like Naval or Wonders. Your leaders, city-states and items can be given a number for it, and computer players weigh them together',
    create: newFlavor,
    validate: validateFlavor,
    generate: generateFlavor,
  }),
  // core/otherMods.ts: rows of a list another mod makes that belongs to no item of the game.
  otherModList: def({
    kind: 'otherModList',
    label: 'Entries of another mod’s list',
    addLabel: 'Entries of another mod’s list (a mod this one needs)',
    description: 'Add entries to a list another mod makes, or remove entries that mod adds',
    create: newOtherModList,
    validate: validateOtherModList,
    generate: generateOtherModList,
  }),
  tweak: def<'tweak'>({ kind: 'tweak', label: 'Change to the game', addLabel: 'Change something already in the game', description: 'Change a unit, building, rule or anything else the game already has', create: newTweak, validate: validateTweak, generate: generateTweak }),
};

/** Component kinds in the order the UI lists them (sidebar Add buttons). */
export const COMPONENT_KINDS = Object.keys(COMPONENT_DEFS) as ComponentKind[];

/** Dispatch a component to its registered generator. */
export function generateComponent(ctx: Ctx, c: ModComponent): GeneratedTextFile[] {
  return (COMPONENT_DEFS[kindOf(c)].generate as (ctx: Ctx, c: ModComponent) => GeneratedTextFile[])(ctx, c);
}

/** Dispatch a component to its registered validator. */
export function validateComponent(v: V, c: ModComponent): void {
  (COMPONENT_DEFS[kindOf(c)].validate as (v: V, c: ModComponent) => void)(v, c);
}

/**
 * Back-fill a loaded component with its kind's factory defaults, so an older or
 * hand-edited project that omits a field still reaches the current component
 * shape before anything reads it. Saved values always win — only fields the file
 * is missing are filled, from the same factory the editor uses (one source of
 * defaults). Applied at the load boundary (see `migrate.loadProject`).
 *
 * An item's edits are never filled from a factory: none saved is none. Its `columns`, `texts`
 * and `assets` are empty records when missing (a new technology starts with four columns, a new project with a
 * flavour row, which a file holding none must not gain), its `lists` stay as saved. Its own parts (`ext`) are
 * filled one level deep (an improvement's builders, a civilization's colours and its leader's and ability's
 * records), the tagged `availability` only when missing, and a user-keyed map never regains a key.
 */
export function normalizeComponent(c: ModComponent): ModComponent {
  const defaults = (COMPONENT_DEFS[kindOf(c)].create as () => ModComponent)() as unknown as Record<string, unknown>;
  const x = c as unknown as Record<string, unknown>;
  const ext = { ...(defaults.ext as Record<string, unknown>), ...(isPlainRecord(x.ext) ? x.ext : {}) };
  for (const key of FIXED_SHAPE_EXT) {
    const def = (defaults.ext as Record<string, unknown>)[key];
    const value = isPlainRecord(x.ext) ? x.ext[key] : undefined;
    if (isPlainRecord(def) && isPlainRecord(value)) {
      const part: Record<string, unknown> = { ...def, ...value };
      // A linked edit's own records (a leader's columns, an ability's texts) are its edits: empty when missing.
      for (const r of ['columns', 'texts', 'assets']) if (r in def && !isPlainRecord(value[r])) part[r] = {};
      ext[key] = part;
    }
  }
  return { ...x, columns: x.columns ?? {}, texts: x.texts ?? {}, assets: x.assets ?? {}, ext } as ModComponent;
}

/** The fixed-shape records of an item's own parts, filled one level deeper: a civilization's leader, ability and colours. */
const FIXED_SHAPE_EXT = ['leader', 'ability', 'primaryColor', 'secondaryColor'] as const;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A kind's label inside a sentence: "era", "city-state", but a name of two capitalised words kept ("Great Work", "World Congress name"). */
export function kindNoun(kind: ComponentKind): string {
  const { label } = COMPONENT_DEFS[kind];
  return /^(\S+ [A-Z]|Civilopedia)/.test(label) ? label : label[0]!.toLowerCase() + label.slice(1);
}
