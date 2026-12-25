/**
 * Factories that create new projects/components pre-filled with sensible
 * defaults. Most components are exportable as soon as they are named; a few
 * need one more required field — a civilization needs at least one city name,
 * so `newCivilization` alone fails validation, while the `civilizationStart`
 * quick start adds a "Capital" city name and exports as-is.
 */

import { newGuid, newLocalId, normalizeTypePrefix } from './ids';
import { foldText } from './vendor/modules/text-fold';
import { autoTweakName, NEUTRAL_PROMOTION, tweakTargetInfo } from './schema/tweaks';
import { ERA_TECH_SPANS, eraTechSpan, freeTechSpot } from './schema/tableFields/technologies';
import { freePolicySquare } from './schema/policyTree';
import { baseRow } from './schema/baseRows';
import { PERSONALITY_FIELDS } from './schema/civ5data';
import { techPrereqs } from './schema/childTables/technologies';
import { CURRENT_FORMAT_VERSION, isNew } from './types';
import type {
  ModComponent,
  BeliefComponent,
  BuildingComponent,
  CivilizationComponent,
  BasedRowComponent,
  EraComponent,
  GameSpeedComponent,
  ProjectComponent,
  CityStateComponent,
  GreatWorkComponent,
  ReligionComponent,
  ProcessComponent,
  ConceptComponent,
  AiLeaningComponent,
  FlavorComponent,
  OtherModListComponent,
  GoodyHutComponent,
  UnitCombatComponent,
  VictoryComponent,
  VictoryAwardComponent,
  ResolutionComponent,
  LeagueSessionComponent,
  LeagueNameComponent,
  LeagueProjectComponent,
  LeagueRewardComponent,
  HandicapComponent,
  ImprovementComponent,
  ModProject,
  PolicyComponent,
  PromotionComponent,
  ResourceComponent,
  TechnologyComponent,
  TweakComponent,
  UnitComponent,
  NewKind,
} from './types';

/**
 * A new leader's value of a personality column: its own edit (`leaderChanges`), else the new leader's starting value
 * (civ5data PERSONALITY_FIELDS `start`, 6 or 5), which is what the generator writes for a box left unset.
 */
export function leaderValue(civ: Pick<CivilizationComponent, 'ext'>, column: string): string | number | boolean | null | undefined {
  const own = civ.ext.leader.columns[column];
  return own !== undefined ? own : PERSONALITY_FIELDS.find((f) => f.column === column)?.start;
}

/**
 * The identifier prefix a new project starts with, made from its name: the
 * initials of a name of several words ("My First Mod" → "MFM"), the first three
 * letters of a one-word name ("Atlantis" → "ATL", "Łódź" → "LOD"). With it, a new item named
 * like one of the game's ("Warrior") gets its own database name
 * (UNIT_MFM_WARRIOR) instead of clashing with the game's. Blank when the name
 * has no letters or digits.
 */
export function defaultTypePrefix(name: string): string {
  const words = foldText(name, { transliterate: true, foldCase: false }).match(/[A-Za-z0-9]+/g) ?? [];
  if (words.length === 0) return '';
  const raw = words.length === 1 ? words[0]!.slice(0, 3) : words.slice(0, 4).map((w) => w[0]).join('');
  // A prefix starting with a digit would start a database name fragment with one: lead with a letter.
  const prefix = normalizeTypePrefix(/^[0-9]/.test(raw) ? `M${raw}` : raw);
  return prefix;
}

/**
 * A new, empty project. `typePrefix` defaults to none, which tests and the
 * worked examples rely on; the app passes {@link defaultTypePrefix} of the name
 * when the user creates a project (main/projectStore.ts).
 */
export function newProject(name: string, authors: string, options: { typePrefix?: string } = {}): ModProject {
  return {
    formatVersion: CURRENT_FORMAT_VERSION,
    properties: {
      name,
      // Empty until its maker says what it does: validation asks for them (validate/index.ts).
      teaser: '',
      description: '',
      authors,
      version: 1,
      guid: newGuid(),
      affectsSavedGames: true,
      supportsSinglePlayer: true,
      supportsMultiplayer: true,
      supportsHotSeat: true,
      // The app's game data is Brave New World's; every other expansion and pack is required when something needs it.
      packages: { braveNewWorld: 'require' },
      typePrefix: options.typePrefix ?? '',
    },
    components: [],
    assets: [],
  };
}

/**
 * Every name 5CAM itself gives something new, the one source of them: the creators below and the buttons that add an
 * item use these, and the to-do list asks for another one while an item still has any of them ({@link hasStartingName}): a name of an earlier version stays, after the present one.
 */
export const STARTING_NAMES = {
  civilization: ['New Civilization'], leader: 'New Leader', capital: 'Capital',
  unit: ['New Unit', 'Unique Unit'], building: ['New Building', 'New Wonder', 'Unique Building'], improvement: ['New Improvement', 'Unique Improvement'],
  resource: ['New Resource'], technology: ['New Technology'], era: ['New Era'], promotion: ['New Promotion'], policy: ['New Policy'], belief: ['New Belief'],
  gameSpeed: ['New Game Speed'], handicap: ['New Difficulty'], project: ['New Project'], cityState: ['New City-State'], greatWork: ['New Great Work'],
  religion: ['New Religion'], process: ['New City Focus'], concept: ['New Civilopedia Page', 'New Encyclopedia Page'], unitCombat: ['New Combat Type', 'New Unit Type'], goodyHut: ['New Ruin Reward'],
  victory: ['New Victory'], victoryAward: ['New Victory Points Award'], resolution: ['New Resolution'], leagueSession: ['New Special Session'],
  leagueProject: ['New World Congress Project'], leagueReward: ['New Project Reward'], aiLeaning: ['New Leaning'], flavor: ['New Goal'],
} as const satisfies Partial<Record<NewKind, readonly [string, ...string[]]>> & { leader: string; capital: string };

/** What a technology added from an era's own page is called until it is named. */
export const eraTechnologyName = (era: string): string => `New ${era.trim() || 'Era'} Technology`;

/** "New Unit", and "New Unit 2" for the next one. */
export const isStartingName = (name: string, start: string): boolean =>
  name === start || (name.startsWith(`${start} `) && /^\d+$/.test(name.slice(start.length + 1)));

/** Whether an item still has a name 5CAM gave it. `eras`: the names of the eras its project has, for a technology added from one. */
export function hasStartingName(kind: NewKind, name: string, eras: readonly string[] = []): boolean {
  const names = kind in STARTING_NAMES ? (STARTING_NAMES as Partial<Record<NewKind, readonly string[]>>)[kind]! : [];
  return [...names, ...(kind === 'technology' ? ['', ...eras].map(eraTechnologyName) : [])].some((start) => isStartingName(name.trim(), start));
}

export function newCivilization(name: string = STARTING_NAMES.civilization[0]): CivilizationComponent {
  return {
    id: newLocalId(),
    area: 'civilization',
    row: { new: null },
    name,
    // Its own row's columns, texts and images: none set.
    columns: {},
    texts: {},
    assets: {},
    ext: {
      // Its leader (every personality box at its starting value) and its ability: nothing set.
      leader: { name: STARTING_NAMES.leader, columns: {}, texts: {}, assets: {} },
      ability: { name: '', columns: {}, texts: {}, assets: {} },
      primaryColor: { r: 30, g: 60, b: 130 },
      secondaryColor: { r: 235, g: 235, b: 235 },
      // Not chosen yet: the editor's "Looks like" asks for one, validation warns
      // until it is set, and the generator falls back to Greece and Alexander.
      borrowArtFromCiv: '',
      borrowSceneFromLeader: '',
    },
  };
}

export function newUnit(name: string = STARTING_NAMES.unit[0]): UnitComponent {
  // Every box blank: it keeps the base's value.
  return { id: newLocalId(), area: 'unit', row: { new: 'UNIT_SWORDSMAN' }, name, columns: {}, texts: {}, assets: {}, ext: { availability: { mode: 'everyone' } } };
}

export function newBuilding(name: string = STARTING_NAMES.building[0]): BuildingComponent {
  return { id: newLocalId(), area: 'building', row: { new: 'BUILDING_LIBRARY' }, name, columns: {}, texts: {}, assets: {}, ext: { availability: { mode: 'everyone' } } };
}

/**
 * A building nobody can build, only given free: the one carrier of a bonus (an ability's free building, an effect
 * during play). Based on the Monument with none of its effects (it has no location rules or scalar bonuses of its own);
 * being only given free, it has no upkeep and no free start era. `lists`: what it starts by giving.
 */
export function newFreeBonusBuilding(name: string, lists?: BuildingComponent['lists']): BuildingComponent {
  return {
    ...newBuilding(name),
    row: { new: 'BUILDING_MONUMENT', noCopiedEffects: true },
    // No upkeep: what choosing "Only given free" sets in the editor (hooks/building.tsx), as for a building made
    // free by hand; its free start era is cleared by "Only given free" itself (core/itemView.ts HOOK_COLUMNS). Made
    // buildable later, it keeps the 0 it holds.
    columns: { GoldMaintenance: 0 },
    ext: { availability: { mode: 'freeOnly' } },
    ...(lists ? { lists } : {}),
  };
}

export function newImprovement(name: string = STARTING_NAMES.improvement[0]): ImprovementComponent {
  return {
    id: newLocalId(),
    area: 'improvement',
    row: { new: 'IMPROVEMENT_FARM' },
    name,
    columns: {},
    // The Farm's own terrains, so a new improvement can be built somewhere from the start.
    lists: { Improvement_ValidTerrains: { added: ['TERRAIN_GRASS', 'TERRAIN_PLAINS', 'TERRAIN_DESERT'].map((t) => ({ TerrainType: t })) } },
    texts: {},
    assets: {},
    ext: { availability: { mode: 'everyone' }, builderUnits: ['UNIT_WORKER'], prereqTech: null, buildTime: null },
  };
}

export function newResource(name: string = STARTING_NAMES.resource[0]): ResourceComponent {
  return { id: newLocalId(), area: 'resource', row: { new: 'RESOURCE_WHEAT' }, name, columns: {}, texts: {}, assets: {}, ext: {} };
}

/**
 * A new technology. It starts in `era` (Ancient unless given) at a free square
 * of that era's columns, costing the middle of the era's base costs and
 * requiring the base technology to its left, so it opens with no warning.
 * `taken` holds the squares ("x,y") this mod's other technologies use.
 */
export function newTechnology(name: string = STARTING_NAMES.technology[0], era = 'ERA_ANCIENT', taken?: ReadonlySet<string>): TechnologyComponent {
  const spot = freeTechSpot(era, taken);
  const span = eraTechSpan(era);
  return {
    id: newLocalId(),
    area: 'technology',
    // Its row is written fresh: it starts with its cost, era and square set.
    row: { new: null },
    name,
    columns: { Cost: span?.midCost ?? ERA_TECH_SPANS.at(-1)!.maxCost, Era: era, GridX: spot.gridX, GridY: spot.gridY },
    // What it requires is a list (format 8): the technology to its left.
    ...(spot.prereq ? { lists: { Technology_PrereqTechs: { added: [{ PrereqTech: spot.prereq }] } } } : {}),
    texts: {},
    assets: {},
    ext: {},
  };
}

/**
 * What changes when a technology's era is changed (for the editor's era
 * picker). Its square, cost and Requires move with the era when they are still
 * the ones the app chose for the old era (a new technology's place), so no stale
 * prerequisite of the old era is kept; anything the user set stays, and only
 * the era changes. `taken` is as for {@link newTechnology}.
 */
export function techEraChange(tech: TechnologyComponent, era: string, taken?: ReadonlySet<string>): Partial<TechnologyComponent> {
  const cols = tech.columns;
  const oldEra = typeof cols.Era === 'string' ? cols.Era : '';
  const was = freeTechSpot(oldEra, taken);
  const wasSpan = eraTechSpan(oldEra);
  const prereqs = techPrereqs(tech);
  const edit = tech.lists?.Technology_PrereqTechs;
  const placedByApp =
    cols.GridX === was.gridX &&
    cols.GridY === was.gridY &&
    prereqs.length === (was.prereq ? 1 : 0) &&
    !edit?.removed?.length &&
    (!was.prereq || prereqs[0] === was.prereq);
  if (!placedByApp) return { columns: { ...cols, Era: era } };
  const spot = freeTechSpot(era, taken);
  const span = eraTechSpan(era);
  const otherLists = { ...(tech.lists ?? {}) };
  delete otherLists.Technology_PrereqTechs;
  const lists = { ...otherLists, ...(spot.prereq ? { Technology_PrereqTechs: { added: [{ PrereqTech: spot.prereq }] } } : {}) };
  return {
    columns: {
      ...cols,
      Era: era,
      GridX: spot.gridX,
      GridY: spot.gridY,
      ...(wasSpan && cols.Cost === wasSpan.midCost ? { Cost: span?.midCost ?? ERA_TECH_SPANS.at(-1)!.maxCost } : {}),
    },
    lists: Object.keys(lists).length ? lists : undefined,
  };
}

/** A new change to the game: the Warrior, named after it until the user names it ("Warrior changes"). */
export function newTweak(name = autoTweakName('unit', 'UNIT_WARRIOR')): TweakComponent {
  return { id: newLocalId(), area: 'unit', row: { existing: 'UNIT_WARRIOR' }, name, columns: {}, texts: {}, assets: {}, ext: {} };
}

/** A new item based on the first row of its area, with no own parts (`ext`): a promotion, policy, … */
function newBasedRow<K extends Exclude<BasedRowComponent['area'], 'unit' | 'building' | 'improvement'>>(kind: K, name: string): Extract<BasedRowComponent, { area: K }> {
  const info = tweakTargetInfo(kind);
  return {
    id: newLocalId(),
    area: kind,
    row: { new: (info.newGroups ?? info.groups)[0]?.options[0]?.value ?? '' },
    name,
    columns: {},
    texts: {},
    assets: {},
    ext: {},
  } as Extract<BasedRowComponent, { area: K }>;
}

/**
 * A new promotion, based on the game's Bonus vs Helicopters promotion
 * (not the first in the list, Accuracy I, which has
 * bonuses). In UnitPromotions.csv it is the one promotion with no effect of
 * its own, no child rows and no unit type it is offered to, so a new one adds
 * only what is set on it; it is not offered at level-up until unit types are
 * chosen. Its name and help text are the new promotion's own.
 */
export { NEUTRAL_PROMOTION };

export function newPromotion(name: string = STARTING_NAMES.promotion[0]): PromotionComponent {
  const p = newBasedRow('promotion', name);
  return tweakTargetInfo('promotion').types.has(NEUTRAL_PROMOTION) ? { ...p, row: { new: NEUTRAL_PROMOTION } } : p;
}

/** A new policy: based on the first game policy, on a free square of its branch in the unchanged game (freeSquares.ts moves it off one this mod uses). */
export function newPolicy(name: string = STARTING_NAMES.policy[0]): PolicyComponent {
  const p = newBasedRow('policy', name);
  const branch = baseRow('Policies', p.row.new)?.PolicyBranchType;
  const square = typeof branch === 'string' ? freePolicySquare(branch) : undefined;
  return square ? { ...p, columns: { GridX: square.gridX, GridY: square.gridY } } : p;
}

export function newBelief(name: string = STARTING_NAMES.belief[0]): BeliefComponent {
  return newBasedRow('belief', name);
}

/** A new game speed: based on Standard, the speed every other is measured against (its costs are 100%). */
export function newGameSpeed(name: string = STARTING_NAMES.gameSpeed[0]): GameSpeedComponent {
  return basedOn('gameSpeed', name, 'GAMESPEED_STANDARD') as GameSpeedComponent;
}

/** A new difficulty level: based on Prince, the game's normal level. */
export function newHandicap(name: string = STARTING_NAMES.handicap[0]): HandicapComponent {
  return basedOn('handicap', name, 'HANDICAP_PRINCE') as HandicapComponent;
}

/**
 * A new project like the Manhattan Project (table Projects; not the mod, which
 * is newProject). Based on the Apollo Program: the Manhattan Project switches
 * nukes on for everyone and the four spaceship parts cannot be built in a city
 * (docs/reference/game-code/projects.md, base rows).
 */
export const DEFAULT_PROJECT_BASE = 'PROJECT_APOLLO_PROGRAM';

export function newGameProject(name: string = STARTING_NAMES.project[0]): ProjectComponent {
  const p = newBasedRow('project', name);
  if (!tweakTargetInfo('project').types.has(DEFAULT_PROJECT_BASE)) return p;
  // The Apollo Program's wish for the spaceship (250) would make every computer player rush the new project:
  // it starts at 0 (shown in "How much the AI wants it" beside the Apollo Program's Keep (250)); its milder wishes stay.
  return { ...p, row: { new: DEFAULT_PROJECT_BASE }, lists: { Project_Flavors: { added: [{ FlavorType: 'FLAVOR_SPACESHIP', Flavor: 0 }] } } };
}

/**
 * A new city-state (table MinorCivilizations), based on
 * Riga. Cultured, Maritime and Mercantile are the commonest traits (14
 * city-states each); a Maritime one's bonus (food for its friends) is the same
 * in every game, where a Mercantile one's luxury is picked at random. Riga's
 * AI wishes are exactly the Maritime set, its city look is one of the game's
 * whole sets (European), and no civilization of the game has a city named Riga
 * (docs/reference/game-code/city-states.md, base rows).
 */
export const DEFAULT_CITY_STATE_BASE = 'MINOR_CIV_RIGA';

export function newCityState(name: string = STARTING_NAMES.cityState[0]): CityStateComponent {
  const c = newBasedRow('cityState', name);
  return tweakTargetInfo('cityState').types.has(DEFAULT_CITY_STATE_BASE) ? { ...c, row: { new: DEFAULT_CITY_STATE_BASE } } : c;
}

/**
 * A new Great Work (GreatWorks), written fresh. It starts as a writing, the kind most often
 * made and one that needs no picture; "What kind" is the first box of its editor. Nothing carries it yet, which its
 * editor and a warning say, with the way to give it to a Great Writer's name.
 */
export function newGreatWork(name: string = STARTING_NAMES.greatWork[0]): GreatWorkComponent {
  return { id: newLocalId(), area: 'greatWork', row: { new: null }, name, columns: { GreatWorkClassType: 'GREAT_WORK_LITERATURE' }, texts: {}, assets: {}, ext: {} };
}

/** A new religion (Religions), written fresh and appended after the game's. */
export function newReligion(name: string = STARTING_NAMES.religion[0]): ReligionComponent {
  return { id: newLocalId(), area: 'religion', row: { new: null }, name, columns: {}, texts: {}, assets: {}, ext: {} };
}

/**
 * A new city focus (table Processes), based on Wealth: a
 * city working on it turns 25% of its production into Gold, from Guilds, and the
 * computer players want it for gold and diplomacy
 * (docs/reference/game-code/religions-great-works-routes.md, base rows).
 */
const DEFAULT_PROCESS_BASE = 'PROCESS_WEALTH';

export function newProcess(name: string = STARTING_NAMES.process[0]): ProcessComponent {
  const c = newBasedRow('process', name);
  return tweakTargetInfo('process').types.has(DEFAULT_PROCESS_BASE) ? { ...c, row: { new: DEFAULT_PROCESS_BASE } } : c;
}

/**
 * A new encyclopedia page (table Concepts), written fresh. It starts in the first section,
 * Cities, at its end, answered in the advisor's window by the Economic advisor, as 26 of the game's 36 Cities pages are
 * (docs/reference/game-code/encyclopedia-and-screens.md, base rows): a section and an advisor are needed for it to show at all.
 */
export function newConcept(name: string = STARTING_NAMES.concept[0]): ConceptComponent {
  return { id: newLocalId(), area: 'concept', row: { new: null }, name, columns: { CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'ECONOMIC' }, texts: {}, assets: {}, ext: {} };
}

/**
 * A new unit type (table UnitCombatInfos), based on Melee: its units can take the promotions
 * Melee units can (32 of them, the most of any base type), and nothing aimed at Melee units reaches them
 * (docs/reference/game-code/ruins-victories-congress.md Part A).
 */
const DEFAULT_UNIT_COMBAT_BASE = 'UNITCOMBAT_MELEE';

export function newUnitCombat(name: string = STARTING_NAMES.unitCombat[0]): UnitCombatComponent {
  const c = newBasedRow('unitCombat', name);
  return tweakTargetInfo('unitCombat').types.has(DEFAULT_UNIT_COMBAT_BASE) ? { ...c, row: { new: DEFAULT_UNIT_COMBAT_BASE } } : c;
}

/**
 * A new ancient ruin reward (table GoodyHuts), based on Culture: a reward with one effect, on
 * every difficulty level (so it is found in ruins from the start), with no unit and no turn limit
 * (docs/reference/game-code/ruins-victories-congress.md Part B).
 */
const DEFAULT_GOODY_HUT_BASE = 'GOODY_CULTURE';

export function newGoodyHut(name: string = STARTING_NAMES.goodyHut[0]): GoodyHutComponent {
  const c = newBasedRow('goodyHut', name);
  // Its message starts blank: it is written from what it gives (validate/ruinAndWonderRules.ts defaultRewardMessage).
  return tweakTargetInfo('goodyHut').types.has(DEFAULT_GOODY_HUT_BASE) ? { ...c, row: { new: DEFAULT_GOODY_HUT_BASE } } : c;
}

/** A new item of a cloned kind based on `base` when the game has it (else the area's first row), with its starting columns. */
function basedOn<K extends Exclude<BasedRowComponent['area'], 'unit' | 'building' | 'improvement'>>(kind: K, name: string, base: string, more: { noCopiedEffects?: boolean; columns?: Record<string, string | number> } = {}) {
  const c = newBasedRow(kind, name) as Extract<BasedRowComponent, { row: { new: string } }>;
  const row = (tweakTargetInfo(kind).newTypes ?? tweakTargetInfo(kind).types).has(base) ? { new: base } : c.row;
  return { ...c, row: more.noCopiedEffects ? { ...row, noCopiedEffects: true } : row, columns: { ...(more.columns ?? {}) } };
}

/**
 * docs/reference/game-code/ruins-victories-congress.md. A new victory starts as the Science victory
 * without its spaceship, won by a population share 30 points above the next team's (a victory needs a condition: with
 * none every team meets it from turn 10); a new resolution as Cultural Heritage
 * Sites (+3 culture for each world wonder); a new special session as the United Nations one, held in the Information Era (the game’s last)
 * (after the game's four, as sessions must be in era order); a name, a project and a reward as the game's first.
 */
export function newVictory(name: string = STARTING_NAMES.victory[0]): VictoryComponent {
  return basedOn('victory', name, 'VICTORY_SPACE_RACE', { noCopiedEffects: true, columns: { PopulationPercentLead: 30 } }) as VictoryComponent;
}
export function newResolution(name: string = STARTING_NAMES.resolution[0]): ResolutionComponent {
  return basedOn('resolution', name, 'RESOLUTION_CULTURAL_HERITAGE_SITES') as ResolutionComponent;
}
export function newLeagueSession(name: string = STARTING_NAMES.leagueSession[0]): LeagueSessionComponent {
  return basedOn('leagueSession', name, 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', { columns: { EraTrigger: 'ERA_FUTURE' } }) as LeagueSessionComponent;
}
export function newLeagueName(name = '[number] Assembly of [city]'): LeagueNameComponent {
  return basedOn('leagueName', name, 'LEAGUE_NAME_CONGRESS') as LeagueNameComponent;
}
export function newLeagueProject(name: string = STARTING_NAMES.leagueProject[0]): LeagueProjectComponent {
  return basedOn('leagueProject', name, 'LEAGUE_PROJECT_WORLD_FAIR') as LeagueProjectComponent;
}
export function newLeagueReward(name: string = STARTING_NAMES.leagueReward[0]): LeagueRewardComponent {
  return basedOn('leagueReward', name, 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_1') as LeagueRewardComponent;
}
/** A new victory-points award (SmallAwards), written fresh: the game has none. One point for a player with 10 cities, to change in its editor. */
export function newVictoryAward(name: string = STARTING_NAMES.victoryAward[0]): VictoryAwardComponent {
  return { id: newLocalId(), area: 'victoryAward', row: { new: null }, name, columns: { NumVictoryPoints: 1, NumCities: 10 }, texts: {}, assets: {}, ext: {} };
}

/**
 * A new leaning of every computer player, written fresh: for every computer civilization (not
 * city-states), from the start of the game, with no goals yet (validation asks for one).
 */
export function newAiLeaning(name: string = STARTING_NAMES.aiLeaning[0]): AiLeaningComponent {
  return { id: newLocalId(), area: 'aiLeaning', row: { new: null }, name, columns: {}, texts: {}, assets: {}, ext: { who: 'civilizations' } };
}

/** A new flavor, written fresh: only its name, from which its Type is made (FLAVOR_<prefix>_<name>). */
export function newFlavor(name: string = STARTING_NAMES.flavor[0]): FlavorComponent {
  return { id: newLocalId(), area: 'flavor', row: { new: null }, name, columns: {}, texts: {}, assets: {}, ext: {} };
}

/** Rows of another mod's list: no mod or list chosen yet. */
export function newOtherModList(name = 'Entries of another mod’s list'): OtherModListComponent {
  return { id: newLocalId(), area: 'otherModList', row: { new: null }, name, columns: {}, texts: {}, assets: {}, ext: { mod: '', table: '' } };
}

export function newEra(name: string = STARTING_NAMES.era[0]): EraComponent {
  return { id: newLocalId(), area: 'era', row: { new: 'ERA_FUTURE' }, name, columns: {}, texts: {}, assets: {}, ext: {} };
}

/** A unique unit, building or improvement of one civilization, as its Uniques tab and the Add search start one. */
export function newUnique(kind: 'unit' | 'building' | 'improvement', civilizationComponentId: string): UnitComponent | BuildingComponent | ImprovementComponent {
  const unique = { availability: { mode: 'unique' as const, civilizationComponentId } };
  if (kind === 'unit') { const c = newUnit(STARTING_NAMES.unit[1]); return { ...c, ext: { ...c.ext, ...unique } }; }
  if (kind === 'building') { const c = newBuilding(STARTING_NAMES.building[2]); return { ...c, ext: { ...c.ext, ...unique } }; }
  const c = newImprovement(STARTING_NAMES.improvement[1]);
  return { ...c, ext: { ...c.ext, ...unique } };
}

/** A World Wonder preset: a building capped at one in the world. */
export function newWonder(name: string = STARTING_NAMES.building[1]): BuildingComponent {
  const b = newBuilding(name);
  // Clone a real world wonder, so the new one starts with a wonder's cost,
  // splash art and behaviour rather than an ordinary building's (a Library's
  // 75 production and scientist slots). Every base world wonder has at least
  // two effects (Buildings.csv and its child tables; the fewest are the
  // Terracotta Army's and Cristo Redentor's), so the new one starts with none
  // (or it would keep Stonehenge's +5 Faith): Stonehenge,
  // an early wonder, with no copied effects (its +5 Faith) and its one Great
  // Engineer point a turn set to 0. Its cost and technology are kept.
  b.row = { new: 'BUILDING_STONEHENGE', noCopiedEffects: true };
  b.ext = { availability: { mode: 'wonder' } };
  b.columns = { GreatPeopleRateChange: 0 };
  return b;
}

/**
 * The quick start's civilization: the
 * civilization alone, with its capital named so it exports as it is. Its
 * unique unit, building or improvement is added from its Uniques tab when the
 * user wants one: the quick start adds no
 * unique building nobody asked for.
 */
export function civilizationStart(name: string = STARTING_NAMES.civilization[0]): [CivilizationComponent] {
  const civ = newCivilization(name);
  civ.lists = { Civilization_CityNames: { added: [{ CityName: STARTING_NAMES.capital }] } };
  return [civ];
}

/**
 * A copy of a component as a new, separate thing: a new local id, " copy" on its
 * name, and no frozen database identity, so the copy gets its own Types at the
 * next save instead of overwriting the original's rows in the game. A
 * civilization's leader and unique ability are identities of their own, so they
 * are renamed and unfrozen too. Links to other components (a unique unit's
 * civilization, imported images) are kept.
 */
export function duplicateComponent(component: ModComponent): ModComponent {
  const copy = structuredClone(component) as ModComponent & { dbName?: string };
  copy.id = newLocalId();
  copy.name = `${component.name.trim() || 'Unnamed'} copy`;
  delete copy.dbName;
  if (isNew(copy, 'civilization')) {
    const leader = { ...copy.ext.leader, name: `${copy.ext.leader.name.trim() || 'Leader'} copy` };
    delete leader.dbName;
    const ability = { ...copy.ext.ability, name: `${copy.ext.ability.name.trim() || `${component.name.trim()} Trait`} copy` };
    delete ability.dbName;
    copy.ext = { ...copy.ext, leader, ability };
  }
  if (copy.area === 'civilization' && copy.ext.gameplayRules) {
    copy.ext.gameplayRules = copy.ext.gameplayRules.map(rule => ({ ...rule, id: newLocalId() }));
  }
  return copy;
}

/** How each kind of new item starts, by kind (the registry's `create`, which nothing under validate/ can import). */
const STARTING_ITEMS: { [K in NewKind]: () => ModComponent } = {
  civilization: newCivilization, unit: newUnit, building: newBuilding, improvement: newImprovement, resource: newResource, technology: newTechnology,
  era: newEra, promotion: newPromotion, policy: newPolicy, belief: newBelief, gameSpeed: newGameSpeed, handicap: newHandicap, project: newGameProject,
  cityState: newCityState, greatWork: newGreatWork, religion: newReligion, process: newProcess, concept: newConcept, unitCombat: newUnitCombat,
  goodyHut: newGoodyHut, victory: newVictory, victoryAward: newVictoryAward, resolution: newResolution, leagueSession: newLeagueSession,
  leagueName: newLeagueName, leagueProject: newLeagueProject, leagueReward: newLeagueReward, aiLeaning: newAiLeaning, flavor: newFlavor, otherModList: newOtherModList,
};
const started = new Map<NewKind, ModComponent>();
/** A new item of this kind as it is before anything is set on it, to tell what the user has not touched. Do not change it. */
export function startingItem(kind: NewKind): ModComponent {
  return started.get(kind) ?? started.set(kind, STARTING_ITEMS[kind]()).get(kind)!;
}
