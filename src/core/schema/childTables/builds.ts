/**
 * A build action's lists, keyed by BuildType: what
 * the build does to a forest, jungle or marsh on the tile (BuildFeatures) and
 * how much quicker it gets with a technology (Build_TechTimeChanges). A new
 * improvement writes them for its own build; a change to a game build action
 * (tweak area 'build') edits the game's. How the game applies each is in
 * docs/reference/game-code/ability-and-improvement-lists.md (CvPlot::getBuildTime,
 * CvPlayer::getBuildCost, CvPlayer::IsBuildBlockedByFeature, CvTeam::processTech).
 *
 * A new improvement keeps its base improvement's build rows of BuildFeatures
 * as the improvement generator copies them: less the features it is built on
 * without clearing them, and with no extra time when it is built at once, as
 * the game's own builds done at once (Great People, the Work Boat) have none.
 * `baseParent` finds that build and `kept` says what the copy keeps, so the
 * editor, validation and the preview see the same rows.
 *
 * Times are in a Worker's turns of work: Builds.Time 700 is 7. A Worker adds 100
 * a turn and its first turn counts twice (CvUnit::build), so 700 is done in 6
 * turns; a Great Person adds 1 (Units.WorkRate).
 */

import type { ChildRow, ChildRowKey, ComponentKind } from '../../types';
import { improvementBuildStyle, improvementList, slowBuilders } from '../improvementData';
import { componentTypeName } from '../../ids';
import type { CitedValue } from '../tableFields/types';
import { FEATURES, TECHS } from '../tableFields/choices';
import { DB_BUILDS, DB_BUILD_UNITS, DB_UNITS } from '../civ5db.generated';
import type { ChildTableSpecPatch, KeptContext, NeededContext } from './types';
import { isNew, isTweak } from '../../types';

/**
 * The game build that makes `improvement` (BUILD_FARM for IMPROVEMENT_FARM): the
 * one that uses up the unit first, as the improvement generator copies it.
 */
export function buildOfImprovement(improvement: string): string | undefined {
  const builds = DB_BUILDS.filter((b) => b.improvement === improvement);
  return (builds.find((b) => b.kill) ?? builds[0])?.type;
}

/** For a new improvement, its base's build (the rows the copy keeps); a change to a game build edits its own. */
const fromBaseBuild = (kind: ComponentKind, sourceType: string) => (kind === 'improvement' ? buildOfImprovement(sourceType) : sourceType);

/** Work in a Worker's turns ("4 Worker turns"). */
const turns = (n: unknown) => {
  const t = Number(n ?? 0) / 100;
  return `${t} Worker ${t === 1 ? 'turn' : 'turns'}`;
};

/**
 * The units that can do the build and work slower than a Worker (a Great
 * Person adds 1 a turn, a Worker 100), by name: a new improvement's builders,
 * or the units that can do a game build in this mod (Unit_Builds).
 */
export function slowBuildersOf(item: Pick<NeededContext, 'component' | 'project' | 'prefix'>): string[] {
  const c = item.component;
  const units = isNew(c, 'improvement') ? (c.ext.builderUnits ?? []) : isTweak(c) ? unitsThatBuild(c.row.existing, item) : [];
  return slowBuilders(units, item.project, item.prefix).map((u) => unitName(u, item));
}

/** The units that can do a game build in this mod: the game's as its changes leave them, and this mod's own. */
function unitsThatBuild(build: string, item: Pick<NeededContext, 'project' | 'prefix'>): string[] {
  // An own key only: a hand edit may name anything, "constructor" too.
  const units = new Set(Object.hasOwn(DB_BUILD_UNITS, build) ? DB_BUILD_UNITS[build] : []);
  for (const x of item.project?.components ?? []) {
    const type = isNew(x, 'unit') ? componentTypeName('unit', x, item.prefix) : isTweak(x) && x.area === 'unit' ? x.row.existing : undefined;
    if (!type) continue;
    const edit = x.lists?.Unit_Builds;
    const names = (rows: readonly ChildRowKey[] | undefined) => !!rows?.some((r) => r.BuildType === build);
    const keeps = isNew(x, 'unit') ? !x.row.noCopiedEffects && units.has(x.row.new) : units.has(type);
    if (names(edit?.added) || (keeps && !names(edit?.removed))) units.add(type);
    else units.delete(type);
  }
  return [...units];
}

/** A unit's name: the game's, or this mod's unit's own. */
function unitName(type: string, item: Pick<NeededContext, 'project' | 'prefix'>): string {
  const own = item.project?.components.find((x) => isNew(x, 'unit') && componentTypeName('unit', x, item.prefix) === type);
  return own?.name.trim() || DB_UNITS.find((u) => u.type === type)?.label || type;
}

/** The warning for work time on a build some slow unit can do, ending with `advice`; undefined when none can. */
export function slowBuildWarning(names: string[], advice = 'Leave it empty, as the game’s Great Person builds do.'): string | undefined {
  if (names.length === 0) return undefined;
  const who = names.length === 1 ? `${names[0]} works` : `${names.join(' and ')} work`;
  return `${who} 100 times slower than a Worker, so work time makes the build take very long for ${names.length === 1 ? 'it' : 'them'}. ${advice}`;
}

/** What a new improvement keeps of its base build's feature rules (see the file header). */
function keptFeatureRules(rows: ChildRow[], item: KeptContext): ChildRow[] {
  const c = item.component;
  if (!isNew(c, 'improvement')) return rows;
  const atOnce = improvementBuildStyle(c, item.project, item.prefix) === 'instant';
  return rows
    .filter((r) => !improvementList(c, 'Improvement_ValidFeatures').includes(String(r.FeatureType)))
    .map((r) => {
      if (!atOnce) return r;
      const out = { ...r };
      delete out.Time;
      return out;
    });
}

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'BuildFeatures',
    add: 'Add a land cover',
    parent: 'BuildType',
    kinds: ['improvement'],
    key: ['FeatureType'],
    role: 'effect',
    label: 'What happens to land cover (forest, jungle, marsh, fallout)',
    hint: 'With no entry here, the cover stays and the improvement sits on it.\nAn improvement’s other rules may still forbid that. For each kind of cover on the tile you set the extra work, gold, whether building clears it, and the production a city gets when it is cleared. The Farm clears a forest with 4 more Worker turns, for 20 production.',
    columns: [
      { column: 'FeatureType', label: 'Land cover', kind: 'ref', ref: FEATURES, refTable: 'Features' },
      { column: 'Remove', label: 'Clears it', kind: 'flag' },
      {
        column: 'Time',
        label: 'Extra Worker turns',
        kind: 'number',
        scale: 100,
        hint: 'Added whether or not it clears the cover. Leave it empty for anything a Great Person builds.\nA Great Person works 100 times slower than a Worker.',
      },
      { column: 'Production', label: 'Production when cleared', kind: 'number', hint: 'To the city working the tile, else your nearest city, and less when that city is far away.' },
      { column: 'Cost', label: 'Extra gold', kind: 'number' },
      { column: 'PrereqTech', label: 'Needs technology to clear it', kind: 'ref', ref: TECHS, refTable: 'Technologies' },
    ],
    describe: (row, value) => {
      const what = value('FeatureType');
      const parts = [Number(row.Remove) ? `Clears ${what}` : `Keeps ${what}`];
      if (Number(row.Time)) parts.push(`${turns(row.Time)} more`);
      if (Number(row.Production)) parts.push(`${Number(row.Production)} production`);
      if (Number(row.Cost)) parts.push(`${Number(row.Cost)} gold`);
      if (row.PrereqTech && Number(row.Remove)) parts.push(`with ${value('PrereqTech')}`);
      return parts.join(', ');
    },
    rowWarning: (row: ChildRow, item: NeededContext) => {
      if (Number(row.Time)) {
        const slow = slowBuildWarning(slowBuildersOf(item));
        if (slow) return slow;
      }
      // The improvement the build makes, as it ends: a new one, or the game's improvement of a game build.
      const made = item.view.area === 'improvement' ? item.view : item.viewOf('Improvements', String(item.view.get('ImprovementType') ?? ''));
      if (Number(row.Remove) && (made?.rows('Improvement_ValidFeatures') ?? []).some((r) => r.FeatureType === row.FeatureType)) {
        return 'it is built on this cover without clearing it (Built on these features), so an entry that clears it takes away what it sits on. Keep the cover, or remove it from that list.';
      }
      if (Number(row.Remove)) return undefined;
      if (row.PrereqTech) return 'the technology only counts for an entry that clears the cover, so here it does nothing.';
      if (Number(row.Production)) return 'production comes only when the cover is cleared, so here it never comes.';
      return undefined;
    },
    baseParent: fromBaseBuild,
    kept: keptFeatureRules,
  },
  {
    table: 'Build_TechTimeChanges',
    add: 'Add a technology',
    parent: 'BuildType',
    kinds: ['improvement'],
    key: ['TechType'],
    role: 'effect',
    label: 'Quicker once a technology is known',
    hint: 'Worker turns saved once it is researched; negative makes the job slower.\nFor you and your teammates. No build in the game uses it.',
    columns: [
      { column: 'TechType', label: 'Technology', kind: 'ref', ref: TECHS, refTable: 'Technologies' },
      { column: 'TimeChange', label: 'Worker turns quicker', kind: 'number', scale: -100, required: true },
    ],
    describe: (row, value) => {
      const n = -Number(row.TimeChange ?? 0);
      return n >= 0 ? `${turns(n)} quicker with ${value('TechType')}` : `${turns(-n)} slower with ${value('TechType')}`;
    },
    baseParent: fromBaseBuild,
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'BuildFeatures', type: 'BUILD_FARM', keyColumn: 'BuildType', column: 'Time', value: 400, where: { FeatureType: 'FEATURE_FOREST' } },
  { table: 'BuildFeatures', type: 'BUILD_FARM', keyColumn: 'BuildType', column: 'Production', value: 20, where: { FeatureType: 'FEATURE_FOREST' } },
];

