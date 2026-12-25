/**
 * Warnings a complete beginner needs before they export: things that export and load but do not do
 * what the mod's author meant.
 *
 * - A building given free (../buildingRoutes.ts), by a new item or a change, that
 *   is this mod's own and can still be built by every civilization.
 * - A unique ability with no description.
 * - An item left under its starting name, or exactly as the item it is based on.
 * - A World or National Wonder with no help text.
 */

import { quotedName } from '../format';
import type { BuildingComponent, ModComponent, ModProject, NewComponent, NewKind, TweakTarget } from '../types';
import { componentTypeName } from '../ids';
import { itemView, oncePerPass } from '../itemView';
import { freeBuildingsOf } from '../buildingRoutes';
import { componentChecks, viewsOf, type V } from './shared';
import { helpTextOf, isNew, isTweak, textOf } from '../types';
import { hasStartingName, isStartingName, NEUTRAL_PROMOTION, STARTING_NAMES, startingItem } from '../factory';
import { isNamed, partsByText } from '../referenceList';
import { tableOf } from '../referenceFields';
import { childTableSpec } from '../schema/childTables';
import { civNames } from '../schema/civilizationLists';
import { columnLabel } from '../schema/tableFields';
import { TWEAK_TARGETS, tweakRowName } from '../schema/tweaks';

/**
 * This mod's building with that Type, or (`byClass`) the building of this mod whose own class that is, unique ones
 * too (Buildings.FreeBuilding names a class, and keeps this mod's item by it while it is unique: core/itemView.ts
 * classAsWritten), if any.
 */
function projectBuilding(project: ModProject, prefix: string, type: string, byClass = false): BuildingComponent | undefined {
  return project.components.find(
    (c): c is BuildingComponent =>
      isNew(c, 'building') && componentTypeName(byClass ? 'buildingClass' : 'building', c, prefix) === type
  );
}

/** The warnings for the buildings an item gives free: one of this mod's that every civilization can also build. */
function checkFreeBuildings(v: V, c: ModComponent, project: ModProject, warn: (m: string, f?: string) => void): void {
  for (const g of freeBuildingsOf(itemView(c, viewsOf(v)))) {
    if (!g.own) continue;
    // A game building is none of this mod's: giving one free is the game's own way (the Pyramids' free Workers, Rome's).
    const b = projectBuilding(project, v.prefix, g.value, g.byClass);
    if (b?.ext.availability.mode !== 'everyone') continue;
    warn(
      `${g.what} is ${quotedName(b.name)}, which every civilization can also build, so it shows in every city’s build list. If it is only meant to be given, open ${quotedName(b.name)} and set “Who can build it” to “Nobody (only given free)”.`,
      g.field
    );
  }
}

/** Whether a column holds no edit: blank. None (null) is one: it takes the base's value away. */
const blank = (x: unknown): boolean => x === undefined || x === '';
const empty = (x: unknown): boolean =>
  x === undefined || x === null || x === '' || x === false || (Array.isArray(x) && x.length === 0) || (typeof x === 'object' && x !== null && Object.keys(x).length === 0);

/** A policy's place in its branch, which 5CAM fills in: moving it is not an effect. */
const PLACE = new Set(['GridX', 'GridY']);

/**
 * Whether an item based on a game row changes nothing of it: its words, art, AI wishes (`…_Flavors` lists) and who
 * builds it aside, and what 5CAM set itself when the item was added (startingItem) aside too.
 */
export function changesNothing(c: ModComponent): boolean {
  if (isTweak(c) || !('new' in c.row) || !c.row.new) return false;
  const start = startingItem(c.area);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const columns = Object.entries(c.columns).filter(([key, v]) => !blank(v) && !(c.area === 'policy' && PLACE.has(key)) && v !== start.columns[key as keyof typeof start.columns]);
  const lists = Object.entries(c.lists ?? {}).filter(([table, e]) => {
    const edit = e as { added?: unknown[]; removed?: unknown[] } | undefined;
    return !table.endsWith('_Flavors') && ((edit?.added?.length ?? 0) > 0 || (edit?.removed?.length ?? 0) > 0) && !same(edit, (start.lists as Record<string, unknown> | undefined)?.[table]);
  });
  const own = Object.entries(c.ext).filter(([key, v]) => key !== 'availability' && !empty(v) && !same(v, (start.ext as Record<string, unknown>)[key]));
  const copied = !!(c.row as { noCopiedEffects?: boolean }).noCopiedEffects && !(start.row as { noCopiedEffects?: boolean }).noCopiedEffects;
  return columns.length === 0 && lists.length === 0 && own.length === 0 && !copied;
}

/**
 * Kinds whose own name is all a finished one needs (a city-state, a meeting's name), whose lack is said by its own check
 * (an era's technologies), or that start unlike the game's row (a victory won by population, a session in a later era).
 */
const NAME_IS_ENOUGH = new Set<NewKind>(['cityState', 'leagueName', 'resource', 'era', 'victory', 'leagueSession']);
/** Kinds that start with a name players may well keep, or never see. */
const KEEPS_ITS_NAME = new Set<NewKind>(['leagueName', 'otherModList', 'aiLeaning', 'flavor']);
/** The box to go to for a first change, by kind. Its label is read from the schemas. */
export const FIRST_CHANGE: Partial<Record<NewKind, string>> = {
  unit: 'Combat', building: 'Building_YieldChanges', improvement: 'Improvement_Yields', policy: 'Policy_CityYieldChanges', belief: 'HappinessPerCity',
  promotion: 'CombatPercent', gameSpeed: 'GrowthPercent', handicap: 'HappinessDefault', project: 'Cost', process: 'Process_ProductionYields',
  unitCombat: 'UnitCombat_Promotions', goodyHut: 'Gold', resolution: 'QuorumPercent',
  leagueProject: 'CostPerPlayer', leagueReward: 'Happiness',
};

/** Which parts of the mod hold each text, worked out once per pass. */
const textsOfPass = oncePerPass((view) => partsByText(view.project?.components ?? []));

/**
 * An item still as it was added: under its starting name, or exactly what it is based on. One line for both, since the
 * same visit to its editor mends them. What an unchanged copy may be for is left alone: something else in the mod
 * names it, a file is for it, or who can have it is the point (a wonder, one only given free, one civilization's extra).
 */
function checkUntouched(v: V, c: NewComponent, project: ModProject): void {
  const { todo } = componentChecks(v, c);
  const kind = COMPONENT_WORDS[c.area] ?? 'item';
  // Only a technology can be named after an era (eraTechnologyName), so only one that looks it reads the project's.
  const eras = isNew(c, 'technology') && /^New .* Technology\b/.test(c.name.trim()) ? project.components.filter((x) => isNew(x, 'era')).map((x) => x.name) : [];
  const unnamed = !KEEPS_ITS_NAME.has(c.area) && hasStartingName(c.area, c.name, eras);
  const mode = (c.ext as { availability?: { mode?: string } }).availability?.mode ?? 'everyone';
  const unique = mode === 'unique' && (isNew(c, 'unit') || isNew(c, 'building'));
  // A copy of something neither the game nor the mod has is no copy: that is said by its own check, with where to go.
  const base = c.row.new ? v.projectItemByType.get(c.row.new)?.name ?? tweakRowName(c.area as TweakTarget, c.row.new) : undefined;
  const same = base !== undefined && base !== c.row.new && (unique || mode === 'everyone') && !NAME_IS_ENOUGH.has(c.area) && changesNothing(c)
    && (unique || !isNamed(project, c, textsOfPass(itemView(c, viewsOf(v)))));
  if (!same) {
    if (unnamed) todo(`it still has the name it started with, which players will read. Give it a name of its own.`, 'name');
    else if (isNew(c, 'civilization') && isStartingName(c.ext.leader.name.trim(), STARTING_NAMES.leader)) todo(`its leader still has the name “${STARTING_NAMES.leader}”, which players will read. Give the leader a name.`, 'ext.leader.name');
    return;
  }
  const type = c.row.new!;
  const field = FIRST_CHANGE[c.area] ?? 'row';
  const label = childTableSpec(field)?.label ?? columnLabel(tableOf(c) ?? '', field);
  const what = type === NEUTRAL_PROMOTION
    ? 'does nothing yet'
    : `is still exactly the same as ${THINGS.has(c.area) ? 'the ' : ''}${base}, ${THINGS.has(c.area) ? `the ${kind} ` : 'which '}it is based on${unique ? ', so nothing about it is unique' : ''}`;
  todo(
    `this ${unique ? 'unique ' : ''}${kind} ${what}${unnamed ? ', and it still has the name it started with' : ''}. ${unnamed ? 'Give it a name of its own, and change' : 'Change'} something, for example “${label}”.`,
    unnamed ? 'name' : field
  );
}

/** Kinds whose names read as things ("the Swordsman"); the rest as names ("Marathon"). */
const THINGS = new Set<NewKind>(['unit', 'building', 'improvement', 'project']);
/** What each kind is called inside a sentence, where its column of the change areas says it otherwise. */
const COMPONENT_WORDS = Object.fromEntries(TWEAK_TARGETS.map((t) => [t.target, t.noun])) as Partial<Record<NewKind, string>>;

export function validateReadiness(v: V, c: ModComponent, project: ModProject): void {
  const { warn, todo } = componentChecks(v, c);
  checkFreeBuildings(v, c, project, warn);
  if (isNew(c, 'civilization')) {
    if (!textOf(c.ext.ability, 'Description')?.trim()) {
      todo(
        `its unique ability has no description, so players only read “The unique ability of ${c.name.trim() || 'this civilization'}.” and not what it does. Write one under Unique ability.`,
        'ext.ability.texts.Description'
      );
    }
  }
  if (isNew(c, 'civilization') && civNames(c, 'Civilization_CityNames').some((n) => n.trim() === STARTING_NAMES.capital)) {
    todo(`one of its cities still has the name “${STARTING_NAMES.capital}”, which 5CAM filled in and players will read. Change it to a real city name, for example the first city of your civilization.`, 'Civilization_CityNames');
  }
  if (isNew(c, 'building')) {
    if ((c.ext.availability.mode === 'wonder' || c.ext.availability.mode === 'national') && !helpTextOf(c).trim()) {
      todo(`this wonder has no help text, so its tooltip only shows its name and not what it does. Write a line under “Help text”.`, 'texts.Help');
    }
  }
  if (!isTweak(c)) checkUntouched(v, c, project);
}
