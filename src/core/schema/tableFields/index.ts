/**
 * The single source of truth for the friendly, grouped column fields every
 * table-backed editor shows. Each table (one file per table) lists:
 *   - `featured`: columns owned by a dedicated control (identity, the
 *     stat/name/text/art inputs, child-table sub-editors), not repeated here;
 *   - `hidden`: columns deliberately not offered, each with its reason;
 *   - `groups`: every remaining column, placed in a themed group as a typed,
 *     labelled input (number / Yes-No flag / text / picker);
 *   - `tabs`: the editor's goal tabs, in order (a group names its tab).
 *
 * Together `featured`, `hidden` and the grouped columns cover the whole table,
 * and tests/table-fields-coverage.test.ts fails if a column is missed or listed
 * twice. Core code reads labels through {@link columnLabel}.
 */

import { humanizeColumn } from '../../format';
import { BELIEFS_FIELDS } from './beliefs';
import { BUILDINGS_FIELDS } from './buildings';
import { CITY_STATES_FIELDS } from './cityStates';
import { CONCEPTS_FIELDS } from './concepts';
import {
  AI_CITY_STRATEGIES_FIELDS,
  AI_ECONOMIC_STRATEGIES_FIELDS,
  AI_MILITARY_STRATEGIES_FIELDS,
  CITY_SPECIALIZATIONS_FIELDS,
  MULTI_UNIT_FORMATIONS_FIELDS,
  SPECIAL_UNITS_FIELDS,
  TACTICAL_MOVES_FIELDS,
} from './aiStrategies';
import { MOVEMENT_RATES_FIELDS } from './movementRates';
import { ERAS_FIELDS } from './eras';
import { GAME_SPEEDS_FIELDS } from './gameSpeeds';
import { GREAT_WORKS_FIELDS } from './greatWorks';
import { RELIGIONS_FIELDS } from './religions';
import { HANDICAPS_FIELDS } from './handicaps';
import { IMPROVEMENTS_FIELDS } from './improvements';
import { LEADERS_FIELDS } from './leaders';
import { POLICIES_FIELDS } from './policies';
import { POLICY_BRANCHES_FIELDS } from './policyBranches';
import { PROJECTS_FIELDS } from './projects';
import { PROCESSES_FIELDS } from './processes';
import { VICTORIES_FIELDS } from './victories';
import { SMALL_AWARDS_FIELDS } from './smallAwards';
import { RESOLUTIONS_FIELDS } from './resolutions';
import { LEAGUE_SESSIONS_FIELDS } from './leagueSessions';
import { LEAGUE_NAMES_FIELDS } from './leagueNames';
import { LEAGUE_PROJECTS_FIELDS } from './leagueProjects';
import { LEAGUE_REWARDS_FIELDS } from './leagueRewards';
import { PROMOTIONS_FIELDS } from './promotions';
import { RESOURCES_FIELDS } from './resources';
import { TECHNOLOGIES_FIELDS } from './technologies';
import { TRAITS_FIELDS } from './traits';
import { UNITS_FIELDS } from './units';
import { CHANGE_ONLY_WORDS } from './changeOnly';
import { UNIT_COMBATS_FIELDS } from './unitCombats';
import { GOODY_HUTS_FIELDS } from './goodyHuts';
import { NATURAL_WONDER_PLACEMENT_FIELDS } from './naturalWonders';
import { WORDS } from '../../vocabulary';
import { MANAGED_COLUMNS } from '../managedColumns';
import type { ColumnChoices, ColumnFlagSpec, ColumnGroup, ColumnNumberSpec, ColumnSelectSpec, ColumnTextSpec, ColumnWordSpecs, TableFields } from './types';
import { groupSpecs } from './types';
import { addPickerLabels, baseTypeInTable, columnKind } from '../catalog';
import { BASE_TYPES } from '../baseData.generated';

export * from './types';

const BOXES = ['numbers', 'selects', 'texts', 'flags'] as const;
const idle = (spec: { label: string }) => spec.label.endsWith(WORDS.noEffectTag);
/** The groups for what few need: one a table has for all its tabs. */
const RARE = new Set(['rare', 'rarely']);

/**
 * A box that does nothing in the game does not stand among those that work: it goes into the table's "Rarely used" group,
 * or, in a table that has none, after the others of its group.
 */
export function idleBoxesLast(groups: readonly ColumnGroup[]): ColumnGroup[] {
  const rare = groups.find((g) => RARE.has(g.id));
  const out = groups.map((g) => {
    const next = { ...g };
    for (const k of BOXES) {
      const specs = g[k] as { label: string }[] | undefined;
      if (!specs?.some(idle)) continue;
      const moved = rare && g !== rare ? [] : specs.filter(idle);
      Object.assign(next, { [k]: [...specs.filter((s) => !idle(s)), ...moved] });
    }
    return next;
  });
  if (!rare) return out;
  const last = out[groups.indexOf(rare)]!;
  for (const g of groups) if (g !== rare) for (const k of BOXES) {
    const specs = (g[k] as { label: string }[] | undefined)?.filter(idle) ?? [];
    if (specs.length) Object.assign(last, { [k]: [...((last[k] as unknown[] | undefined) ?? []), ...specs] });
  }
  return out;
}
const placed = (all: Record<string, TableFields>): Record<string, TableFields> =>
  Object.fromEntries(Object.entries(all).map(([table, fields]) => [table, { ...fields, groups: idleBoxesLast(fields.groups) }]));

export const TABLE_FIELDS: Record<string, TableFields> = placed({
  Units: UNITS_FIELDS,
  Buildings: BUILDINGS_FIELDS,
  Technologies: TECHNOLOGIES_FIELDS,
  Resources: RESOURCES_FIELDS,
  Improvements: IMPROVEMENTS_FIELDS,
  Eras: ERAS_FIELDS,
  UnitPromotions: PROMOTIONS_FIELDS,
  Policies: POLICIES_FIELDS,
  Beliefs: BELIEFS_FIELDS,
  GameSpeeds: GAME_SPEEDS_FIELDS,
  HandicapInfos: HANDICAPS_FIELDS,
  Traits: TRAITS_FIELDS,
  Leaders: LEADERS_FIELDS,
  Projects: PROJECTS_FIELDS,
  // A change to a game policy branch or ideology (no new ones: the policy screen cannot show them).
  PolicyBranchTypes: POLICY_BRANCHES_FIELDS,
  // A city-state, new or one of the game's.
  MinorCivilizations: CITY_STATES_FIELDS,
  // A new Great Work (a writing, a piece of music or an artifact).
  GreatWorks: GREAT_WORKS_FIELDS,
  // A new religion.
  Religions: RELIGIONS_FIELDS,
  // A city focus, new or one of the game's (Wealth, Research).
  Processes: PROCESSES_FIELDS,
  // An encyclopedia page, new or one of the game's.
  Concepts: CONCEPTS_FIELDS,
  // A unit type and an ancient ruin reward, new or the game's; where a new map places a natural
  // wonder (a change to the game's 17 only: a new one needs a feature with art of its own).
  UnitCombatInfos: UNIT_COMBATS_FIELDS,
  GoodyHuts: GOODY_HUTS_FIELDS,
  Natural_Wonder_Placement: NATURAL_WONDER_PLACEMENT_FIELDS,
  // Victories, victory-point awards and the World Congress, new or the game's own.
  Victories: VICTORIES_FIELDS,
  SmallAwards: SMALL_AWARDS_FIELDS,
  Resolutions: RESOLUTIONS_FIELDS,
  LeagueSpecialSessions: LEAGUE_SESSIONS_FIELDS,
  LeagueNames: LEAGUE_NAMES_FIELDS,
  LeagueProjects: LEAGUE_PROJECTS_FIELDS,
  LeagueProjectRewards: LEAGUE_REWARDS_FIELDS,
  // How the computer players behave (a change to the game's rows; a leaning of this mod's own is an
  // economic or military strategy).
  AIEconomicStrategies: AI_ECONOMIC_STRATEGIES_FIELDS,
  AIMilitaryStrategies: AI_MILITARY_STRATEGIES_FIELDS,
  AICityStrategies: AI_CITY_STRATEGIES_FIELDS,
  MovementRates: MOVEMENT_RATES_FIELDS,
  TacticalMoves: TACTICAL_MOVES_FIELDS,
  CitySpecializations: CITY_SPECIALIZATIONS_FIELDS,
  MultiUnitFormations: MULTI_UNIT_FORMATIONS_FIELDS,
  SpecialUnits: SPECIAL_UNITS_FIELDS,
});

export type AnyColumnSpec = ColumnNumberSpec | ColumnSelectSpec | ColumnTextSpec | ColumnFlagSpec;

/** A column's spec and the group that holds it, or undefined when no group of the table lists it. */
export function columnSpec(table: string, column: string): { spec: AnyColumnSpec; group: ColumnGroup } | undefined {
  for (const group of TABLE_FIELDS[table]?.groups ?? []) {
    const spec = groupSpecs(group).find((s) => s.column === column);
    if (spec) return { spec, group };
  }
  return undefined;
}

const pickerTables = new Map<ColumnChoices, string | undefined>();
/** The game table whose rows a picker offers: the technologies, or the table that has every one of its choices; undefined for names of no table (3D models, pictures). */
function pickerTable(choices: ColumnChoices): string | undefined {
  if (choices.techs) return 'Technologies';
  if (!pickerTables.has(choices)) {
    const values = [...(choices.options ?? []), ...(choices.groups ?? []).flatMap((g) => g.options)].map((o) => o.value);
    pickerTables.set(choices, values.length ? Object.keys(BASE_TYPES).find((table) => values.every((v) => baseTypeInTable(table, v))) : undefined);
  }
  return pickerTables.get(choices);
}

/** A column's picker, whichever kind of box holds it. */
export function columnPicker(table: string, column: string): ColumnChoices | undefined {
  const found = columnWords(table, column);
  if (found?.box === 'select') return found.spec as ColumnSelectSpec;
  return found && 'choices' in found.spec ? found.spec.choices : undefined;
}

/**
 * The game table a column names a row of, so that a value naming none is a problem: as the game's own rows show
 * (columnKind), else as the column's picker offers (a column every game row leaves blank). Undefined for any other column.
 */
export function columnRefTable(table: string, column: string): string | undefined {
  const kind = columnKind(table, column);
  if (kind?.startsWith('ref:')) return kind.slice(4);
  const picker = columnPicker(table, column);
  return picker && pickerTable(picker);
}

/** Whether a column's picker may set it to nothing ("None", a `noneLabel`): the game reads an empty value there as none. */
export function columnAllowsNone(table: string, column: string): boolean {
  // The one word source, so a box placed by a layout (its words outside the groups, as a unit's technologies) counts too.
  const spec = columnWords(table, column)?.spec;
  return !!spec && 'noneLabel' in spec && !!spec.noneLabel;
}

/** Why a column must never be set to nothing (its spec's `requiredWhy`), or undefined. */
export function columnRequiredWhy(table: string, column: string): string | undefined {
  const spec = columnSpec(table, column)?.spec;
  return spec && 'requiredWhy' in spec ? spec.requiredWhy : undefined;
}

/** What kind of box a column is: a number, a Yes/No, a list of choices, or a text (a picker is a text with choices). */
type ColumnBoxKind = 'number' | 'flag' | 'select' | 'text';

/** A column's words (its spec: label, hint, limits, scale, choices) and the kind of box it is. */
interface ColumnWords {
  spec: AnyColumnSpec;
  box: ColumnBoxKind;
}

function wordsIn(specs: ColumnWordSpecs | undefined, column: string): ColumnWords | undefined {
  if (!specs) return undefined;
  for (const [box, list] of [
    ['number', specs.numbers],
    ['flag', specs.flags],
    ['select', specs.selects],
    ['text', specs.texts],
  ] as const) {
    const spec = (list as AnyColumnSpec[] | undefined)?.find((s) => s.column === column);
    if (spec) return { spec, box };
  }
  return undefined;
}

/**
 * The one source of a column's words: its label, hint, limits, scale and choices, as every box of
 * the column shows them (a new item's and a change's), as validation names it and as the preview words it. Read
 * from the table's groups, else its featured columns' `words`, else the words of a table only a change edits
 * (./changeOnly.ts). Undefined when none has it.
 */
export function columnWords(table: string, column: string): ColumnWords | undefined {
  const fields = TABLE_FIELDS[table];
  for (const g of fields?.groups ?? []) {
    const found = wordsIn(g, column);
    if (found) return found;
  }
  return wordsIn(fields?.words, column) ?? wordsIn(CHANGE_ONLY_WORDS[table], column);
}

/** A column's spec from the one word source; throws when it has none, so a box placed without words fails at load. */
export function wordsOf(table: string, column: string): AnyColumnSpec {
  const found = columnWords(table, column);
  if (!found) throw new Error(`No words for ${table}.${column}: add them to its TABLE_FIELDS entry (its groups or \`words\`) or to tableFields/changeOnly.ts.`);
  return found.spec;
}

/** A number column's limits in its box's units, from the one word source: what every box of it (new item or change) takes. */
export function columnBoxLimits(table: string, column: string): { min?: number | undefined; max?: number | undefined } {
  const found = columnWords(table, column);
  if (found?.box !== 'number') return {};
  const spec = found.spec as ColumnNumberSpec;
  return { min: spec.min, max: spec.max };
}

/**
 * Featured columns of a new item's own row that a bespoke part of it writes rather than a box, besides the app's own (MANAGED_COLUMNS): who can build an improvement, and whether it is a water
 * improvement, which its terrains decide.
 */
const BESPOKE_COLUMNS: Readonly<Record<string, ReadonlySet<string>>> = {
  Improvements: new Set(['SpecificCivRequired', 'CivilizationType', 'Water']),
};

/**
 * The one list of a new item's own boxes on `table`: the columns its editor places itself, each a box
 * over the column of its `columns` — the table's featured columns but its identity, the app's own (texts, icon, class:
 * MANAGED_COLUMNS) and those a bespoke part writes. Read by the settings index, the editors (a value in one of them
 * is never "a setting with no box") and the guards.
 */
export function ownBoxColumns(table: string): string[] {
  const managed = MANAGED_COLUMNS[table];
  return (TABLE_FIELDS[table]?.featured ?? []).filter((c) => c !== 'ID' && c !== 'Type' && !managed?.has(c) && !BESPOKE_COLUMNS[table]?.has(c));
}

/** The words a column is shown under: from the one word source, else a hidden column's hand label, else its name in words. */
export function columnLabel(table: string, column: string): string {
  return columnWords(table, column)?.spec.label ?? TABLE_FIELDS[table]?.hidden?.find((h) => h.column === column)?.label ?? humanizeColumn(column);
}

// What a box's picker calls each thing, for a sentence about one the catalogues have no name for (catalog.ts gameTypeLabel).
addPickerLabels(function* () {
  for (const { groups } of Object.values(TABLE_FIELDS)) {
    for (const g of groups) {
      for (const c of [...(g.selects ?? []), ...(g.texts ?? []).flatMap((t) => t.choices ?? [])]) yield* [...(c.options ?? []), ...(c.groups ?? []).flatMap((x) => x.options)];
    }
  }
});
