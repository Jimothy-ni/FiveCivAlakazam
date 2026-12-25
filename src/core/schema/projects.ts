/**
 * What a project (like the Manhattan Project; table Projects) does in the game,
 * in words, and the traps its settings hold: one place for the validation of a
 * new project and of a change to a game project, for the editor's notes and
 * for the "What this mod does" line. Every claim is from
 * docs/reference/game-code/projects.md (read in the game's code, not run).
 * Pure data and functions, browser-safe.
 */

import type { ChildRow, ModComponent, ModProject, ProjectComponent } from '../types';
import { VICTORIES } from './tableFields/choices';
import { NUKES_WORDS } from './tableFields/projects';
import { itemView, ownItemOfType, viewContext, viewOfType, type ItemViewContext } from '../itemView';
import { isYes as on } from '../yes';
import { isNew, isTweak } from '../types';
import { numOrBlank as num, set } from '../cells';
import { rowAmount } from './childTables';
import { quotedName } from '../format';

/** The game's spaceship parts: made by their units, never built in a city (Cost -1), each a part of the science victory. */
const SPACESHIP_PARTS = ['PROJECT_SS_COCKPIT', 'PROJECT_SS_STASIS_CHAMBER', 'PROJECT_SS_ENGINE', 'PROJECT_SS_BOOSTER'];

/** The game's Science victory, which needs the spaceship's parts (its Project_VictoryThresholds rows). */
const SCIENCE_VICTORY = 'VICTORY_SPACE_RACE';

/** How many of a project a victory's row asks a team to have finished: its "Needed to win", or, at 0, its "Shown" (CvGame::testVictory). */
const victoryNeed = (row: ChildRow | undefined): number => Number(row?.MinThreshold ?? 0) || Number(row?.Threshold ?? 0);

/** The project every spaceship unit needs first (Units.ProjectPrereq), so the science victory needs it too. */
const SPACE_RACE_PROJECT = 'PROJECT_APOLLO_PROGRAM';

/**
 * The unit classes with a limit per player (UnitClasses.MaxPlayerInstances;
 * every other class has -1). A unit that adds a project is trained only while
 * the project's count plus its class's units stay under this limit
 * (CvPlayer::canTrain), so only a unit of these classes can ever add one.
 * Checked against docs/reference/civ5db by tests/game-projects.test.ts.
 */
export const UNIT_CLASS_PLAYER_LIMITS: Record<string, number> = {
  UNITCLASS_SS_COCKPIT: 1,
  UNITCLASS_SS_STASIS_CHAMBER: 1,
  UNITCLASS_SS_ENGINE: 1,
  UNITCLASS_SS_BOOSTER: 3,
};

/** The smallest technology sharing that does not hand out almost every technology (P13). */
const TECH_SHARE_MIN = 3;
/** The game ignores technology sharing above the number of teams (CvTeam::changeProjectCount: TechShare <= MAX_TEAMS). */
const TECH_SHARE_MAX = 64;

/** What "Allows nuclear weapons" does, in the words every place uses (lives with its box, tableFields/projects.ts). */
export { NUKES_WORDS };


/** A project's value in one column as it ends up (its own change, else what it keeps). */
type ProjectValue = (column: string) => unknown;

const ownProject = (ctx: ItemViewContext, type: string): ProjectComponent | undefined => {
  const own = ownItemOfType(ctx, 'Projects', type);
  return own && isNew(own, 'project') ? own : undefined;
};

/** A new project's value in one column as it ends (its {@link ItemView}): its own, else what it keeps from its base. */
export function projectEndValue(project: ModProject | undefined, c: ProjectComponent, prefix: string): ProjectValue {
  const view = itemView(c, viewContext(project, prefix));
  return (column) => view.get(column);
}

/** The projects a project needs first, as it ends up: its "Projects needed first" rows and "Someone in the world must have finished". */
function projectNeeds(ctx: ItemViewContext, type: string): { type: string; amount: number; anyone: boolean }[] {
  const view = viewOfType('Projects', type, ctx);
  const out = (view?.rows('Project_Prereqs') ?? []).map((r) => ({ type: String(r.PrereqProjectType ?? ''), amount: rowAmount('Project_Prereqs', r, 'AmountNeeded'), anyone: false }));
  const anyone = view?.get('AnyonePrereqProject');
  if (set(anyone)) out.push({ type: String(anyone), amount: 1, anyone: true });
  return out.filter((n) => n.type && n.amount > 0);
}

/** The units of this mod (and its changes to the game's units) that make the project `type` when they reach the capital (Units.SpaceshipProject). */
export function whatMakesProject(project: ModProject | undefined, type: string): ModComponent[] {
  if (!project || !type) return [];
  return project.components.filter(
    (c) => (isNew(c, 'unit') && c.columns.SpaceshipProject === type) || (isTweak(c) && c.area === 'unit' && c.columns.SpaceshipProject === type)
  );
}

/** Every item of the mod that needs the project `type`: units ("Needs this project first"), other projects, and victories ("Projects the team must finish"). */
export function whatNeedsProject(project: ModProject | undefined, type: string, prefix: string): ModComponent[] {
  if (!project || !type) return [];
  const ctx = viewContext(project, prefix);
  return project.components.filter((c) => {
    const view = itemView(c, ctx);
    if (view.table === 'Units') return c.columns.ProjectPrereq === type;
    if (view.table === 'Projects') return !!view.ownType && view.ownType !== type && projectNeeds(ctx, view.ownType).some((n) => n.type === type);
    return view.table === 'Victories' && view.rows('Project_VictoryThresholds').some((r) => r.ProjectType === type && victoryNeed(r) > 0);
  });
}

/**
 * What finishing the project does, honestly: by itself it only counts (and uses
 * up the resources it needs); it matters through technology sharing, nukes, and
 * what needs it. `needs` names this mod's items that need it, `makes` the units that make it.
 */
export function projectDoesWords(value: ProjectValue, needs: string[], makes: string[] = [], project?: ModProject, prefix = ''): string {
  const does: string[] = [];
  const share = num(value('TechShare')) ?? 0;
  if (share > 0 && share <= TECH_SHARE_MAX) does.push(`its team gets free every technology that at least ${share} other ${share === 1 ? 'team it has met knows' : 'teams it has met know'}`);
  if (on(value('AllowsNukes'))) does.push(NUKES_WORDS);
  if (needs.length > 0) does.push(`${needs.join(', ')} ${needs.length === 1 ? 'needs' : 'need'} it`);
  const plain = 'When it is finished it counts as built for its team, every major civilization is told, and any resources it needs are used up for good.';
  const madeBy = makes.length > 0 ? ` ${makes.join(', ')} ${makes.length === 1 ? 'makes' : 'make'} it on reaching the capital.` : '';
  const victory = victoryWords(value('VictoryPrereq'), project, prefix);
  const where = victory ? ` It shows only in games where the ${victory} is on.` : '';
  if (does.length === 0) {
    return `${plain}${madeBy} That is all it does by itself: it matters only through a unit, another project or a victory that needs it, or technology sharing.${where}`;
  }
  return `${plain}${madeBy} Besides that: ${does.join('; ')}.${where}`;
}

/** A victory a project needs switched on, in words ("science victory", or this mod's own by its name), or undefined for none. */
export function victoryWords(type: unknown, project?: ModProject, prefix = ''): string | undefined {
  if (typeof type !== 'string' || !type) return undefined;
  const own = ownItemOfType({ project, prefix }, 'Victories', type);
  if (own) return `${quotedName(own.name)} victory`;
  const label = VICTORIES.options?.find((o) => o.value === type)?.label;
  return label ? label.replace(/ \(.*\)$/, '').replace(/^./, (c) => c.toLowerCase()) : `victory ${type}`;
}

/** The base project a project starts from, through this mod's own projects, or undefined. */
export function gameBaseOf(project: ModProject | undefined, cloneFrom: string, prefix: string): string | undefined {
  const ctx = { project, prefix };
  const seen = new Set<string>();
  let at = cloneFrom;
  while (at && !seen.has(at)) {
    seen.add(at);
    const own = ownProject(ctx, at);
    if (!own) return at;
    at = own.row.new;
  }
  return undefined;
}

/** A project's name in words: this mod's, else the game's. */
function projectName(ctx: ItemViewContext, type: string): string {
  const own = ownProject(ctx, type);
  if (own) return quotedName(own.name);
  const words = type.replace(/^PROJECT_(SS_)?/, '').toLowerCase().replace(/_/g, ' ');
  return `the ${type.startsWith('PROJECT_SS_') ? 'spaceship ' : ''}${words.replace(/\b\w/g, (ch) => ch.toUpperCase())}`;
}

interface ProjectCheck {
  severity: 'error' | 'warning';
  message: string;
  field: string;
  /** A problem about one row the item adds to `field`'s list: the project that row needs, so "Go to" lands on it. */
  needs?: string | undefined;
}

interface ProjectCheckContext {
  /** Its game name. */
  ownType: string | undefined;
  /** For a new project: the game project its chain starts from. Undefined for a change to the game's own. */
  base?: string | undefined;
  /** For a change to the game's own: the game project it changes. */
  target?: string | undefined;
  /** The whole mod, for what makes or needs it and the projects it needs. */
  project?: ModProject | undefined;
  prefix?: string | undefined;
}

/**
 * The traps of a project's settings (projects.md P8-P23 and Part 4).
 * `value` gives what it ends with; `changed` whether the item itself sets a
 * column (a change to a game project warns only about what it changes: the
 * Manhattan Project's own nukes are the game's).
 */
export function projectChecks(value: ProjectValue, changed: (column: string) => boolean, ctx: ProjectCheckContext): ProjectCheck[] {
  const { ownType, base, target, project } = ctx;
  const prefix = ctx.prefix ?? '';
  const views = viewContext(project, prefix);
  const out: ProjectCheck[] = [];
  const warn = (field: string, message: string) => out.push({ severity: 'warning', field, message });
  const err = (field: string, message: string, needs?: string) => out.push({ severity: 'error', field, message, ...(needs ? { needs } : {}) });
  const cost = num(value('Cost'));
  const global = num(value('MaxGlobalInstances'));
  const team = num(value('MaxTeamInstances'));
  const share = num(value('TechShare')) ?? 0;
  const makers = ownType ? whatMakesProject(project, ownType) : [];
  // Made by units, not built in a city: a game spaceship part, or any project with a cost of -1 that a unit of this mod makes.
  const madeByUnits = cost === -1 && (makers.length > 0 || (!!target && SPACESHIP_PARTS.includes(target)));

  if (base && SPACESHIP_PARTS.includes(base)) {
    const needsApollo = ownType ? projectNeeds(views, ownType).some((n) => n.type === SPACE_RACE_PROJECT && !n.anyone) : false;
    const keeps = [
      on(value('Spaceship')) ? 'space production bonuses count towards it (“Counts as a spaceship part”)' : undefined,
      needsApollo ? 'it needs the Apollo Program first' : undefined,
      cost === -1 ? 'its cost is -1' : undefined,
    ].filter(Boolean);
    warn(
      'row',
      `it is based on a spaceship part${keeps.length > 0 ? `, so it keeps what the part has: ${keeps.join(', ')}` : ''}. It does not count for the science victory. Base it on the Apollo Program for an ordinary project.`
    );
  }

  // The science victory as this mod leaves it: how many of each part it needs (in the game 1 Cockpit, 1 Stasis Chamber,
  // 1 Engine and 3 Boosters), all made by units that need the Apollo Program (CvPlayer::canTrain checks each part's team limit).
  const victoryProject = target && (SPACESHIP_PARTS.includes(target) || target === SPACE_RACE_PROJECT) ? target : undefined;
  if (victoryProject) {
    const what = victoryProject === SPACE_RACE_PROJECT ? 'the Apollo Program (every spaceship unit needs it first)' : projectName(views, victoryProject);
    const parts = viewOfType('Victories', SCIENCE_VICTORY, views)?.rows('Project_VictoryThresholds') ?? [];
    const need = victoryProject === SPACE_RACE_PROJECT ? 1 : victoryNeed(parts.find((r) => r.ProjectType === victoryProject));
    if (need > 0 && changed('MaxGlobalInstances') && global !== -1) {
      err('MaxGlobalInstances', (global ?? 0) <= 0
          ? `${what} could never be finished, so no one could win the science victory. Keep -1 for no limit.`
          : `only ${global} of ${what} can ever be finished in the whole world, so some teams might never be able to win the science victory. Keep -1 for no limit.`);
    }
    if (changed('MaxTeamInstances') && team !== -1 && (team ?? 0) < need) {
      err(
        'MaxTeamInstances',
        `a team must finish ${victoryProject === SPACE_RACE_PROJECT ? '' : `${need} of `}${what} to win the science victory, but it could finish ${(team ?? 0) <= 0 ? 'none' : `only ${team}`}, so no one could win it. Keep ${need} or more.`
      );
    }
    if (victoryProject === SPACE_RACE_PROJECT && changed('Cost') && cost === -1) {
      err('Cost', 'with a cost of -1 no city can build the Apollo Program, and every spaceship unit needs it first, so no one could win the science victory. Give it a cost.');
    }
  } else {
    // An ordinary project, or a part made by this mod's units.
    const never = (n: number | undefined) => n !== undefined && n !== -1 && n <= 0;
    const noOne = madeByUnits ? 'no unit can ever make it' : 'no one can ever build it';
    if (never(global)) warn('MaxGlobalInstances', `its limit in the whole world is ${global}, so ${noOne}. Use -1 for no limit, or 1 or more.`);
    if (never(team)) warn('MaxTeamInstances', `its limit for each team is ${team}, so ${noOne}. Use -1 for no limit, or 1 or more.`);
    if (cost === -1 && makers.length === 0 && (!target || changed('Cost'))) {
      warn('Cost', 'its cost is -1, so it can never be built in a city, and no unit of this mod makes it (“Spaceship part it adds” on a unit based on a spaceship unit). Give it a cost, such as 750.');
    } else if (cost !== -1 && !set(value('TechPrereq')) && (!target || changed('TechPrereq'))) {
      warn('TechPrereq', 'it needs no technology, so every player can build it from the first turn. Choose a technology under “Technology needed”.');
    }
    if (global === -1 && team === -1 && cost !== -1 && (!target || changed('MaxGlobalInstances') || changed('MaxTeamInstances'))) {
      warn(
        'MaxTeamInstances',
        'it has no limit in the world or for a team, so any city can build it again and again; each time it uses up its resources again and every major civilization is told. Set “How many each team can finish” to 1 to build it once.'
      );
    }
  }

  if (!target || changed('TechShare')) {
    if (share === 1) {
      err('TechShare', 'its technology sharing is 1: the team would get free every technology anyone it has met knows, city-states included, which breaks the game. Use 3 or more, or 0 for none.');
    } else if (share === 2) {
      warn('TechShare', 'its technology sharing is 2: the team gets free every technology that two teams it has met know, city-states included, so it catches up with the leaders almost at once. Use 3 or more for a milder catch-up.');
    } else if (share > TECH_SHARE_MAX) {
      warn('TechShare', `the game ignores technology sharing above ${TECH_SHARE_MAX}, so it does nothing. Use ${TECH_SHARE_MIN} to ${TECH_SHARE_MAX}, or 0 for none.`);
    }
  }
  if (on(value('AllowsNukes')) && changed('AllowsNukes')) {
    warn('AllowsNukes', `once anyone finishes it, ${NUKES_WORDS}.`);
  } else if (on(value('AllowsNukes')) && base) {
    warn('AllowsNukes', `it keeps “Allows nuclear weapons”: once anyone finishes it, ${NUKES_WORDS}.`);
  }
  if (ownType && value('AnyonePrereqProject') === ownType && (!target || changed('AnyonePrereqProject'))) {
    err('AnyonePrereqProject', 'it needs itself to be finished somewhere first, so no one can ever build it. Choose another project, or none.');
  }

  // The projects it needs first: never more than a team may finish, and never a loop.
  if (ownType && project && (!target || changed('Project_Prereqs') || changed('AnyonePrereqProject'))) {
    for (const n of projectNeeds(views, ownType)) {
      if (n.anyone) continue;
      const limit = num(viewOfType('Projects', n.type, views)?.get('MaxTeamInstances'));
      if (limit !== undefined && limit !== -1 && n.amount > limit) {
        err('Project_Prereqs', `it needs ${n.amount} of ${projectName(views, n.type)}, but a team can finish only ${limit}, so it can never be built. Lower “How many”.`);
      }
    }
    const loop = needsLoop(views, ownType);
    // Needing itself only through "Someone in the world must have finished" is said above.
    const selfInList = projectNeeds(views, ownType).some((n) => !n.anyone && n.type === ownType);
    if (loop && (loop.length > 1 || selfInList)) {
      err(
        'Project_Prereqs',
        loop.length === 1
          ? 'it needs itself first, so it can never be built. Remove it from “Projects needed first”.'
          : `it needs ${loop.slice(1).map((t) => projectName(views, t)).join(', which needs ')}, which needs it first, so none of them can ever be built. Break the loop.`,
        // The row that closes it: itself, or the first project of its own list on the way back (loop[1]), as policies do.
        loop.length === 1 ? ownType : loop[1]
      );
    }
  }
  return out;
}

/** The shortest chain of needed projects from `own` back to it (`[own, …]`; `[own]` when it needs itself), or undefined. */
function needsLoop(ctx: ItemViewContext, own: string): string[] | undefined {
  const first = projectNeeds(ctx, own).map((n) => n.type);
  if (first.includes(own)) return [own];
  const parent = new Map<string, string>(first.map((t) => [t, '']));
  const queue = [...first];
  while (queue.length > 0) {
    const at = queue.shift()!;
    for (const next of projectNeeds(ctx, at).map((n) => n.type)) {
      if (next === own) {
        const path: string[] = [];
        for (let x: string | undefined = at; x; x = parent.get(x) || undefined) path.unshift(x);
        return [own, ...path];
      }
      if (!parent.has(next)) {
        parent.set(next, at);
        queue.push(next);
      }
    }
  }
  return undefined;
}

/**
 * A unit that adds a project when it reaches the capital (Units.SpaceshipProject)
 * is trained only while the project's count plus its kind's units stay under
 * the kind's limit per player (CvPlayer::canTrain); only the spaceship units'
 * kinds have one. A unit of another kind can never be trained. `baseClass` is
 * the unit class its kind comes from (its base's).
 */
export function spaceshipUnitCheck(made: unknown, baseClass: string | undefined): string | undefined {
  if (typeof made !== 'string' || !made || !baseClass) return undefined;
  if (UNIT_CLASS_PLAYER_LIMITS[baseClass] !== undefined) return undefined;
  return 'it adds a project when it reaches your capital, but the game trains such a unit only while its kind of unit has a limit per player, and only the spaceship units have one, so no city could ever train it. Base it on a spaceship unit (such as the SS Booster), or choose no project under “Spaceship part it adds”.';
}
