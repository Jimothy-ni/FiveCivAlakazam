/**
 * A victory's lists: the buildings and projects a team must also own to win
 * (BuildingClass_VictoryThresholds, Project_VictoryThresholds; CvGame::testVictory, CvGame.cpp 8692-8727) and the
 * victory points the first teams to meet a victory that does not end the game get (VictoryPointAwards;
 * CvGame::DoPlaceTeamInVictoryCompetition, 6590-6653). Every claim: docs/reference/game-code/ruins-victories-congress.md,
 * Parts F and G and "Read again: victories and the World Congress". Not tried in a game: G272-G275.
 */

import { plural } from '../../format';
import type { CitedValue } from '../tableFields/types';
import { BUILDING_CLASSES, PROJECTS } from '../tableFields/choices';
import { VICTORY_POINT_AWARDS_MAX } from '../tableFields/victories';
import type { ChildTableSpecPatch, NeededContext } from './types';
import { isNew } from '../../types';
import { componentTypeName } from '../../ids';
import { DB_BUILDINGS, DB_PROJECTS } from '../civ5db.generated';
import { baseRow, PLACED_LISTS } from '../baseRows';

/** The spaceship parts the Victory Progress screen draws, and how many of each it has room for (VictoryProgress.xml: Booster1-3, Cockpit1, Chamber1, Engine1). */
export const SPACESHIP_ICONS: Readonly<Record<string, number>> = {
  PROJECT_SS_BOOSTER: 3,
  PROJECT_SS_COCKPIT: 1,
  PROJECT_SS_STASIS_CHAMBER: 1,
  PROJECT_SS_ENGINE: 1,
};

/** A game project's name ("Spaceship booster"). */
const projectName = (type: string) => DB_PROJECTS.find((p) => p.type === type)?.label ?? type;

/** Each game building class that is a wonder, and which kind (from its default building). */
const WONDER_KIND = new Map(
  DB_BUILDINGS.filter((b) => b.kind !== 'building' && !b.uniqueToCiv).flatMap((b) => {
    const cls = baseRow('Buildings', b.type)?.BuildingClass;
    return typeof cls === 'string' ? [[cls, b.kind] as const] : [];
  })
);

/** Which kind of wonder a building class is, if any: this mod's wonder with a class of its own, else the game's. */
function wonderKind(cls: string, item: NeededContext): string | undefined {
  const own = item.project?.components.find((c) => isNew(c, 'building') && componentTypeName('buildingClass', c, item.prefix) === cls);
  const mode = own && isNew(own, 'building') ? own.ext.availability.mode : undefined;
  if (mode) return mode === 'wonder' ? 'worldWonder' : mode === 'national' ? 'nationalWonder' : undefined;
  return WONDER_KIND.get(cls);
}

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'BuildingClass_VictoryThresholds',
    add: 'Add a building',
    label: 'Buildings the team must also own',
    hint: 'At least this many of each, in all the team’s cities, on top of the other conditions.\nNo victory of the game has one. A world wonder can be owned once; a building no one can build makes the victory impossible. The Victory Progress screen does not show it, and taking every original capital wins a victory without it.',
    columns: [
      { column: 'BuildingClassType', label: 'Building', kind: 'ref', ref: BUILDING_CLASSES, refTable: 'BuildingClasses', required: true },
      { column: 'Threshold', label: 'How many', kind: 'number', min: 1, required: true },
    ],
    describe: (row, value) => `At least ${Number(row.Threshold ?? 0)} × ${value('BuildingClassType')}`,
    // A world wonder stands once in the world, a national wonder once in each empire.
    rowWarning: (row, item) => {
      const kind = wonderKind(String(row.BuildingClassType ?? ''), item);
      const n = Number(row.Threshold ?? 0);
      if (kind === 'worldWonder' && n > 1) return `a world wonder stands once in the whole world, so a team can never own ${n} of it: the victory can never be won.`;
      if (kind === 'nationalWonder' && n > 1) return `a national wonder stands once in each empire, so only a team of at least ${n} players can own ${n} of it.`;
      return undefined;
    },
  },
  {
    table: 'Project_VictoryThresholds',
    add: 'Add a project',
    label: 'Projects the team must finish',
    hint: 'As many as “Needed to win”, if a team can build that many. A spaceship part no victory lists breaks a screen.\nMore than a team can finish makes the victory impossible: a spaceship part 1, a booster 3. The Science victory needs 3 boosters, 1 cockpit, 1 stasis chamber and 1 engine. The Victory Progress screen draws the four spaceship parts only, as many as “Shown” (at most its room: 3 boosters, 1 of the others), and it stops with an error if no victory lists one of the four.',
    columns: [
      // A picker of the game's projects and this mod's (it was a text box).
      { column: 'ProjectType', label: 'Project', kind: 'ref', ref: PROJECTS, refTable: 'Projects', required: true },
      { column: 'MinThreshold', label: 'Needed to win', kind: 'number', min: 0, hint: '0: as many as “Shown”.' },
      { column: 'Threshold', label: 'Shown', kind: 'number', min: 1, required: true, hint: 'How many the Victory Progress screen draws; finishing one also checks at once whether the team has won.' },
    ],
    describe: (row, value) => `${Number(row.MinThreshold ?? 0) || Number(row.Threshold ?? 0)} × ${value('ProjectType')}`,
    // On the row at fault, so Go to lands on it: more than a team can finish (CvTeam.cpp 4212), more than
    // the Victory Progress screen has room for (VictoryProgress.lua 490).
    rowError: (row, item) => {
      const type = String(row.ProjectType ?? '');
      const needed = Number(row.MinThreshold ?? 0) || Number(row.Threshold ?? 0);
      const project = item.viewOf('Projects', type);
      const limit = Number(project?.get('MaxTeamInstances') ?? -1);
      return limit >= 0 && needed > limit
        ? `it needs ${needed} of ${project?.component?.name ?? projectName(type)}, but a team can finish only ${limit}, so it can never be won. Lower the number, or raise how many a team can finish.`
        : undefined;
    },
    rowWarning: (row, item) => {
      const type = String(row.ProjectType ?? '');
      const room = SPACESHIP_ICONS[type];
      const limit = Number(item.viewOf('Projects', type)?.get('MaxTeamInstances') ?? -1);
      return room !== undefined && Number(row.Threshold ?? 0) > room && (limit < 0 || limit > room)
        ? `the Victory Progress screen has room for ${room} of ${projectName(type)}; with more shown and finished, that screen stops with an error.`
        : undefined;
    },
  },
  {
    table: 'VictoryPointAwards',
    parent: 'VictoryType',
    kinds: ['victory', 'tweak'],
    add: 'Add an award',
    label: 'Victory points for the first teams to meet it',
    hint: `Only for a victory that does not end the game. The first team gets the most. At most 5.\nThe game sorts the points from highest to lowest, so the next team gets the next number, and so on. Two teams can get the same points. The award number only tells the entries apart here. The game keeps room for ${VICTORY_POINT_AWARDS_MAX}, and more would write past it. Victory points count only when a technology that ends the game is researched and a victory is “Won by victory points”. No victory of the game has any. After a game is saved and loaded, the places already given are forgotten for every victory after the game’s first four (the game saves them for those only), so the same places can be given again.`,
    place: PLACED_LISTS.VictoryPointAwards,
    key: [PLACED_LISTS.VictoryPointAwards!],
    columns: [
      { column: PLACED_LISTS.VictoryPointAwards!, label: 'Award number', kind: 'number', min: 1, required: true },
      { column: 'VictoryPoints', label: 'Victory points', kind: 'number', min: 1, required: true },
    ],
    describe: (row) => `${plural(Number(row.VictoryPoints ?? 0), 'victory point', 'victory points')}`,
  },
];

export const CITED: CitedValue[] = [
  { table: 'Project_VictoryThresholds', type: 'VICTORY_SPACE_RACE', column: 'Threshold', value: 3, where: { ProjectType: 'PROJECT_SS_BOOSTER' } },
  { table: 'Project_VictoryThresholds', type: 'VICTORY_SPACE_RACE', column: 'MinThreshold', value: 3, where: { ProjectType: 'PROJECT_SS_BOOSTER' } },
  { table: 'Project_VictoryThresholds', type: 'VICTORY_SPACE_RACE', column: 'MinThreshold', value: 1, where: { ProjectType: 'PROJECT_SS_COCKPIT' } },
  { table: 'Projects', type: 'PROJECT_SS_BOOSTER', column: 'MaxTeamInstances', value: 3 },
  { table: 'Projects', type: 'PROJECT_SS_COCKPIT', column: 'MaxTeamInstances', value: 1 },
];
