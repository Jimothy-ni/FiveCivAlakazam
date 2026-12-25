/**
 * Child rows a component adds or removes: one model for every child table,
 * not a typed field per table.
 *
 * Every table a clone copies (src/core/schema/cloneCoverage.ts) gets a generic
 * spec made from its CSV header (the columns in ./baseRows.generated.ts): a
 * column naming a Type the catalogues know is a picker (`ref`), a column whose
 * base values are all numbers is a number, anything else is text; the key is
 * the ref and text columns. Each area words its own tables in an area file
 * (./units.ts, ./buildings.ts, …): labels, hints, flags, percentages, how a row
 * reads, and whole specs for tables no clone copies.
 *
 * One helper set serves generation (src/core/generate/childRows.ts),
 * validation (src/core/validate/childRows.ts), the preview's explanation and
 * the editors (ChildRowsEditor, InheritedRows): {@link childTableSpec},
 * {@link childTablesFor}, {@link describeChildRow}, {@link childRowKey},
 * {@link sameChildKey}, {@link childValueKnown}.
 */

import { humanizeColumn, humanizeType, signedNumber } from '../../format';
import { componentTypeName, normalizeTypePrefix } from '../../ids';
import { tweakTargetInfo } from '../tweaks';
import type { ChildRow, ChildRowKey, ComponentKind, ModComponent, ModProject, TweakComponent } from '../../types';
import { baseChildRows } from '../baseRows';
import { setListRules } from '../cityStateValues';
import { BASE_CHILD } from '../baseRows.generated';
import { addPickerLabels, baseTypeInTable, gameTypeLabel, hasTypeLabel } from '../catalog';
import { CLONE_RELATIONSHIPS, cloneChildRole, copiedChildTables } from '../cloneCoverage';
import { BASE_TYPES } from '../baseData.generated';
import { TECHNOLOGIES } from '../civ5data';
import {
  BUILDING_CLASSES,
  BUILDINGS,
  DOMAINS,
  ERAS,
  FEATURES,
  FLAVORS,
  IMPROVEMENTS,
  POLICIES,
  PROMOTIONS,
  RESOURCES,
  SPECIALISTS,
  TECHS,
  TERRAINS,
  UNIT_AIS,
  UNIT_CLASSES,
  UNIT_COMBATS,
  UNITS,
  YIELDS,
} from '../tableFields/choices';
import type { ColumnChoices } from '../tableFields/types';
import { WORDS } from '../../vocabulary';
import { CHILD_TABLES as BUILDING_TABLES } from './buildings';
import { CHILD_TABLES as CIVILIZATION_TABLES } from './civilizations';
import { CHILD_TABLES as IMPROVEMENT_TABLES } from './improvements';
import { CHILD_TABLES as PROMOTION_TABLES } from './promotions';
import { CHILD_TABLES as RESOURCE_TABLES } from './resources';
import { CHILD_TABLES as UNIT_TABLES } from './units';
import { CHILD_TABLES as TWEAK_TABLES, TWEAK_TABLE_NAMES } from './tweaks';
// Technologies, policies, beliefs, game speeds, difficulty levels.
import { CHILD_TABLES as TECHNOLOGY_TABLES } from './technologies';
import { CHILD_TABLES as POLICY_TABLES } from './policies';
import { CHILD_TABLES as BELIEF_TABLES } from './beliefs';
import { CHILD_TABLES as GAME_SPEED_TABLES } from './gameSpeeds';
import { CHILD_TABLES as HANDICAP_TABLES } from './handicaps';
import { CHILD_TABLES as BUILD_TABLES } from './builds';
import { CHILD_TABLES as TERRAIN_TABLES } from './terrains';
// Projects.
import { CHILD_TABLES as PROJECT_TABLES } from './projects';
// Policy branches.
import { CHILD_TABLES as POLICY_BRANCH_TABLES } from './policyBranches';
// City-states.
import { CHILD_TABLES as CITY_STATE_TABLES } from './cityStates';
// Encyclopedia pages.
import { CHILD_TABLES as CONCEPT_TABLES } from './concepts';
// A unit type's promotions and an ancient ruin reward's difficulty levels.
import { CHILD_TABLES as UNIT_COMBAT_TABLES } from './unitCombats';
import { CHILD_TABLES as GOODY_HUT_TABLES } from './goodyHuts';
// The era's sound lists, worded by hand.
import { CHILD_TABLES as ERA_TABLES } from './eras';
// The road's and railroad's lists, and a city focus's.
import { CHILD_TABLES as ROUTE_TABLES } from './routes';
import { CHILD_TABLES as PROCESS_TABLES } from './processes';
import { CHILD_TABLES as VICTORY_TABLES } from './victories';
// The computer players' lists.
import { CHILD_TABLES as AI_TABLES } from './aiStrategies';
import { OWN_NAME, type ChildColumnSpec, type ChildTableSpec, type ChildTableSpecPatch, type ChildValueLabel, type KeptContext } from './types';
import { basedOn, isTweak, kindOf, noCopiedEffects } from '../../types';
import { num } from '../../cells';

export * from './types';

/**
 * Columns that name a Type, by column name: what a picker offers and which game
 * table's Types are valid. A column here is a `ref` in every generic spec.
 */
const REF_COLUMNS: Record<string, { choices: ColumnChoices; table?: string; label: string }> = {
  BuildingClassType: { choices: BUILDING_CLASSES, table: 'BuildingClasses', label: 'Building' },
  BuildingType: { choices: BUILDINGS, table: 'Buildings', label: 'Building' },
  BuildType: { choices: { options: typesOf('Builds', 'BUILD_') }, table: 'Builds', label: 'Worker action' },
  DomainType: { choices: DOMAINS, table: 'Domains', label: 'Units of' },
  EraType: { choices: ERAS, table: 'Eras', label: 'Era' },
  FeatureType: { choices: FEATURES, label: 'Feature' },
  FlavorType: { choices: FLAVORS, table: 'Flavors', label: 'Goal' },
  ImprovementType: { choices: IMPROVEMENTS, table: 'Improvements', label: 'Improvement' },
  NewPromotion: { choices: PROMOTIONS, table: 'UnitPromotions', label: 'Promotion' },
  PassableTech: { choices: TECHS, table: 'Technologies', label: 'Passable after' },
  PolicyDisable: { choices: POLICIES, table: 'Policies', label: 'Policy' },
  PrereqPolicy: { choices: POLICIES, table: 'Policies', label: 'Policy' },
  PromotionType: { choices: PROMOTIONS, table: 'UnitPromotions', label: 'Promotion' },
  ResourceType: { choices: RESOURCES, table: 'Resources', label: 'Resource' },
  SpecialistType: { choices: SPECIALISTS, table: 'Specialists', label: 'Specialist' },
  TechType: { choices: TECHS, table: 'Technologies', label: 'Technology' },
  TerrainType: { choices: TERRAINS, table: 'Terrains', label: 'Terrain' },
  UnitAIType: { choices: UNIT_AIS, table: 'UnitAIInfos', label: 'Role' },
  UnitClassType: { choices: UNIT_CLASSES, table: 'UnitClasses', label: 'Unit' },
  UnitCombatType: { choices: UNIT_COMBATS, table: 'UnitCombatInfos', label: 'Combat type' },
  UnitType: { choices: UNITS, table: 'Units', label: 'Unit' },
  YieldType: { choices: YIELDS, label: 'Yield' },
};

/** A base table's Types as options, by the names the catalogues have for them, else in words ("BUILD_FARM" → "Farm"). */
function typesOf(table: string, prefix: string): { value: string; label: string }[] {
  return (BASE_TYPES[table] ?? []).map((t) => ({ value: t, label: hasTypeLabel(t) ? gameTypeLabel(t) : humanizeType(t, prefix).replace(/^./, (c) => c.toUpperCase()) }));
}

/**
 * The yields a yield grid has a box for: the ones its YieldType column offers when the list is limited to some
 * (a city focus's Gold, Science and Food), else all six. Undefined for a list that is not a yield grid.
 */
export function gridYieldTypes(spec: ChildTableSpec): string[] | undefined {
  if (spec.present !== 'yieldGrid') return undefined;
  const col = spec.columns.find((c) => c.column === 'YieldType');
  return [...choiceValues(col?.limit ? col.ref : YIELDS)];
}

/** Every option value a choice list holds (techs come from the game table instead). */
export function choiceValues(choices: ColumnChoices | undefined): Set<string> {
  return new Set([...(choices?.options ?? []), ...(choices?.groups ?? []).flatMap((g) => g.options)].map((o) => o.value));
}
const choiceLabelCache = new Map<ColumnChoices, Map<string, string>>();
/** The words a choice list gives a value, or undefined. */
export function choiceLabel(choices: ColumnChoices | undefined, value: string): string | undefined {
  if (!choices) return undefined;
  let m = choiceLabelCache.get(choices);
  if (!m) {
    m = new Map([...(choices.options ?? []), ...(choices.groups ?? []).flatMap((g) => g.options)].map((o) => [o.value, o.label]));
    choiceLabelCache.set(choices, m);
  }
  return m.get(value);
}

/** A column or table name in words, in the app's vocabulary (British spelling, "unique ability" for a trait). */
function words(name: string): string {
  return humanizeColumn(name)
    .replace(/\bdefense\b/gi, (w) => (w[0] === 'D' ? 'Defence' : 'defence'))
    .replace(/\btraits?\b/gi, (w) => (w[0] === 'T' ? 'Unique ability' : 'unique ability'));
}

/** "Building_DomainFreeExperiences" → "Domain free experiences". */
function tableWords(table: string): string {
  const rest = table.includes('_') ? table.slice(table.indexOf('_') + 1) : table;
  return words(rest.replace(/_/g, ''));
}

/** Columns that are never part of a row's identity: the encyclopedia group, and the tech that lifts a rule. */
const NOT_KEY = new Set(['PediaType', 'PassableTech']);

/** The kinds whose clone copies `table`. */
function copyingKinds(table: string): ComponentKind[] {
  return CLONE_RELATIONSHIPS.filter((r) => r.copied.some((c) => c.table === table)).map((r) => r.kind);
}

/** The generic spec of a copied table, from its header and base values. */
function seedSpec(table: string): ChildTableSpec | undefined {
  const t = BASE_CHILD[table];
  if (!t) return undefined;
  const values = (i: number) => Object.values(t.rows).flatMap((rows) => rows.map((r) => r[i]));
  const columns: ChildColumnSpec[] = t.columns.map((column, i) => {
    const ref = REF_COLUMNS[column];
    if (ref) return { column, label: ref.label, kind: 'ref', ref: ref.choices, refTable: ref.table };
    if (column === 'Flavor') return { column, label: 'How much', kind: 'number' };
    const vs = values(i).filter((v) => v !== null);
    const numeric = vs.every((v) => typeof v === 'number') && !/Type$/.test(column);
    return { column, label: words(column), kind: numeric ? 'number' : 'text' };
  });
  // A number column worded like a picker beside it (the Yield amount beside the
  // Yield picker) is the amount: every box in a row needs a name of its own.
  for (const c of columns) if (c.kind === 'number' && columns.some((o) => o !== c && o.label === c.label)) c.label = 'Amount';
  const identity = columns.filter((c) => (c.kind === 'ref' || c.kind === 'text') && !NOT_KEY.has(c.column)).map((c) => c.column);
  // A yield table ("YieldType" and one amount). A flat yield table (…YieldChanges) reads "+2 Gold (Wheat)";
  // any other ("PerPop", "Modifiers") as describeChildRow has it: "Gold (Wheat) 50", with % where its name says percent.
  const amounts = columns.filter((c) => c.kind === 'number');
  const flat = /YieldChanges$/.test(table);
  const yieldDescribe =
    flat && columns.some((c) => c.column === 'YieldType') && amounts.length === 1
      ? (row: ChildRow, value: ChildValueLabel) => {
          const n = Number(row[amounts[0]!.column] ?? 0);
          const others = columns.filter((c) => c.kind === 'ref' && c.column !== 'YieldType' && row[c.column] !== undefined).map((c) => value(c.column));
          const where = others.length ? ` (${others.join(', ')})` : '';
          return `${n >= 0 ? '+' : ''}${n} ${value('YieldType')}${where}`;
        }
      : undefined;
  return {
    table,
    parent: t.parent,
    kinds: copyingKinds(table),
    describe: yieldDescribe,
    key: identity.length > 0 ? identity : columns.map((c) => c.column),
    columns,
    // An AI-wishes table is named the one way the vocabulary allows.
    label: /_Flavors$/.test(table) ? WORDS.aiWants : tableWords(table),
    role: cloneChildRole(table),
  };
}

/** Lay a hand-written patch over a seed (or take it whole for a table no clone copies). */
function merge(seed: ChildTableSpec | undefined, patch: ChildTableSpecPatch): ChildTableSpec {
  const dropped = new Set((patch.columns ?? []).filter((p) => p.drop).map((p) => p.column));
  // A whole spec that words every column of a table the base data also holds (a list a change shows the game's rows of)
  // keeps its own column order; a patch of some columns keeps the table's.
  const whole = !!patch.parent && !!patch.kinds && !!seed && seed.columns.every((c) => patch.columns?.some((p) => p.column === c.column));
  const columns: ChildColumnSpec[] = (
    seed && !whole
      ? seed.columns.map((c) => ({ ...c, ...(patch.columns?.find((p) => p.column === c.column) ?? {}) }) as ChildColumnSpec)
      : ((patch.columns ?? []) as ChildColumnSpec[])
  )
    .filter((c) => !dropped.has(c.column))
    .map((c) => {
      const out = { ...c } as ChildColumnSpec & { drop?: boolean };
      delete out.drop;
      return out;
    });
  const spec = { ...(seed ?? {}), ...patch, columns } as ChildTableSpec;
  if (dropped.size > 0 && spec.key) {
    const key = spec.key.filter((k) => !dropped.has(k));
    spec.key = key.length > 0 ? key : columns.map((c) => c.column);
  }
  for (const field of ['parent', 'kinds', 'key', 'label', 'role'] as const) {
    if (spec[field] === undefined) throw new Error(`childTables: ${patch.table} has no ${field} (a table no clone copies needs a whole spec)`);
  }
  return spec;
}

/** Every area file's hand-written specs. A new area file's list goes here. */
const AREA_TABLES: ChildTableSpecPatch[] = [...UNIT_TABLES, ...BUILDING_TABLES, ...PROMOTION_TABLES, ...RESOURCE_TABLES, ...CIVILIZATION_TABLES, ...IMPROVEMENT_TABLES, ...TECHNOLOGY_TABLES, ...POLICY_TABLES, ...BELIEF_TABLES, ...GAME_SPEED_TABLES, ...HANDICAP_TABLES, ...BUILD_TABLES, ...TERRAIN_TABLES, ...PROJECT_TABLES, ...POLICY_BRANCH_TABLES, ...CITY_STATE_TABLES, ...CONCEPT_TABLES, ...ERA_TABLES, ...ROUTE_TABLES, ...PROCESS_TABLES, ...UNIT_COMBAT_TABLES, ...GOODY_HUT_TABLES, ...VICTORY_TABLES, ...AI_TABLES];

const SPECS = new Map<string, ChildTableSpec>();
for (const table of Object.keys(BASE_CHILD)) {
  const seed = seedSpec(table);
  if (seed) SPECS.set(table, seed);
}
for (const patch of AREA_TABLES) SPECS.set(patch.table, merge(SPECS.get(patch.table), patch));
// A change to the game (a tweak) edits the child rows of the game row it changes: every table its areas list may be
// written by a tweak, and its own spec words a table only while no area above words it. (A table only a tweak writes
// still has a generic seed: its game rows are in the base data, so the tweak lists them.)
const worded = new Set(AREA_TABLES.map((p) => p.table));
for (const patch of TWEAK_TABLES) if (!worded.has(patch.table)) SPECS.set(patch.table, merge(SPECS.get(patch.table), patch));
for (const table of TWEAK_TABLE_NAMES) {
  const spec = SPECS.get(table);
  if (spec && !spec.kinds.includes('tweak')) SPECS.set(table, { ...spec, kinds: [...spec.kinds, 'tweak'] });
}

// A list with one amount and nothing else needs it in every row: a blank gives nothing, and where the game's column takes
// no blank its file would stop there. (Not where the game's table gives a blank an amount: `gameDefault`.)
for (const [table, spec] of SPECS) {
  const values = spec.columns.filter((c) => !spec.key.includes(c.column));
  const amount = values.length === 1 && values[0]!.gameDefault === undefined && (values[0]!.kind === 'number' || values[0]!.kind === 'percent') ? values[0] : undefined;
  if (amount && !amount.required) SPECS.set(table, { ...spec, columns: spec.columns.map((c) => (c === amount ? { ...c, required: true } : c)) });
}

// A presentation draws a list of one shape (types.ts `present`): a spec that does not have it fails at load.
for (const spec of SPECS.values()) {
  const values = spec.columns.filter((c) => !spec.key.includes(c.column));
  const fits =
    spec.present === undefined ||
    (spec.present === 'yieldGrid' && spec.key.length === 1 && spec.key[0] === 'YieldType' && values.length === 1 && values[0]!.kind === 'number') ||
    ((spec.present === 'pickList' || spec.present === 'promotions' || spec.present === 'checklist') && spec.key.length === 1 && values.length === 0 && spec.columns[0]?.kind === 'ref') ||
    (spec.present === 'flavours' && spec.key.length === 1 && spec.key[0] === 'FlavorType' && values.length === 1 && values[0]!.kind === 'number') ||
    (spec.present === 'names' && spec.key.length === 1 && values.length === 0 && spec.columns[0]?.kind === 'words') ||
    (spec.present === 'oneChoice' && spec.key.length === 1 && values.length === 0 && spec.columns[0]?.kind === 'ref') ||
    // A line may also have one number of its own (a leader's line's "How often", ListPresentations.tsx LinesList).
    (spec.present === 'lines' && spec.key.length === 2 && values.length <= 1 && values.every((v) => v.kind === 'number') && spec.columns[0]?.kind === 'ref' && spec.columns[1]?.kind === 'words' && spec.key[0] === spec.columns[0].column && spec.key[1] === spec.columns[1].column);
  if (!fits) throw new Error(`childTables: ${spec.table} is drawn as ${spec.present}, which it does not fit (types.ts \`present\`)`);
  // A batch tool fits its list too (types.ts ListBulk): `amounts` writes rows whose key is its target (and the yield),
  // with a number column for the amount; `byUnitCombat` writes a combat category and a promotion.
  const bulk = spec.bulk;
  const bulkFits =
    !bulk ||
    (bulk.kind === 'amounts' && spec.key[0] === bulk.target && spec.key.length <= 2 && (spec.key.length === 1 || spec.key[1] === 'YieldType') &&
      values.length === 1 && values[0]!.column === bulk.amount && values[0]!.kind === 'number') ||
    (bulk.kind === 'byUnitCombat' && spec.key.join() === 'UnitCombatType,PromotionType' && values.length === 0);
  if (!bulkFits) throw new Error(`childTables: ${spec.table} has a batch tool (${bulk!.kind}) it does not fit (types.ts \`ListBulk\`)`);
}

// What a list's picker calls each thing, for a sentence about one the catalogues have no name for (catalog.ts gameTypeLabel).
addPickerLabels(function* () {
  for (const { columns } of SPECS.values()) for (const { ref } of columns) yield* [...(ref?.options ?? []), ...(ref?.groups ?? []).flatMap((x) => x.options)];
});

/**
 * Tables whose list label is written by hand in an area file (or a change's), rather than
 * made from the table's name by the generic seed ("Tech and prereqs").
 */
const HAND_LABELLED = new Set([
  ...AREA_TABLES.filter((p) => p.label !== undefined).map((p) => p.table),
  ...TWEAK_TABLES.filter((p) => !worded.has(p.table) && p.label !== undefined).map((p) => p.table),
]);

/** Whether a list's label is worded by hand (an area file gives it), not made from its table name. */
export function childTableLabelByHand(table: string): boolean {
  return HAND_LABELLED.has(table);
}

/** The spec of a child table, or undefined for one no clone copies and no area file lists. */
export function childTableSpec(table: string): ChildTableSpec | undefined {
  return SPECS.get(table);
}

/** Every child-table spec. */
export function allChildTableSpecs(): ChildTableSpec[] {
  return [...SPECS.values()];
}

/** What a row gives in a number column, as the game reads it: a blank is the table's own default (`gameDefault`), else 0. */
export function rowAmount(table: string, row: Readonly<Record<string, string | number>>, column: string): number {
  const stored = row[column];
  return num(stored === undefined || stored === '' ? SPECS.get(table)?.columns.find((c) => c.column === column)?.gameDefault : stored);
}

/** The child tables a component of `kind` may write, in registry order. */
export function childTablesFor(kind: ComponentKind): ChildTableSpec[] {
  return allChildTableSpecs().filter((s) => s.kinds.includes(kind));
}

/** The key part of a row (the spec's key columns). */
export function childRowKey(spec: ChildTableSpec, row: Readonly<Record<string, string | number>>): ChildRowKey {
  const key: ChildRowKey = {};
  for (const c of spec.key) {
    if (row[c] !== undefined && row[c] !== '') key[c] = row[c]!;
    // A number key column is always named, its blank as 0 (so a key stored before it joined the key is told apart).
    else if (numberKeyColumn(spec, c)) key[c] = 0;
    else if (row[c] !== undefined) key[c] = row[c]!;
  }
  return key;
}

/**
 * Whether `column` is a number column of the key (a theming bonus's "whose works": `keyWidened`), not a placed list's
 * place: its blank is 0, as the game reads a missing number (GetInt, GetBool), in comparisons and in the SQL that
 * deletes it (generate/childRows.ts `keyWhere`).
 */
export function numberKeyColumn(spec: ChildTableSpec, column: string): boolean {
  return column !== spec.place && spec.keyWidened?.[column] !== undefined;
}

/** A key column's value as compared: text, a number key column's blank as "0". */
function keyText(spec: ChildTableSpec, column: string, value: string | number | undefined): string {
  const v = String(value ?? '');
  return v === '' && numberKeyColumn(spec, column) ? '0' : v;
}

/** A row's key as text, one part per key column (a number key column's blank as "0"): for counting rows that share one. */
export function childKeyParts(spec: ChildTableSpec, row: Readonly<Record<string, string | number>>): string[] {
  return spec.key.map((c) => keyText(spec, c, row[c]));
}

/** Whether a row (or key) has the key `key` (string and number compared as text). */
export function sameChildKey(spec: ChildTableSpec, row: Readonly<Record<string, string | number>>, key: Readonly<Record<string, string | number>>): boolean {
  return spec.key.every((c) => keyText(spec, c, row[c]) === keyText(spec, c, key[c]));
}

/** The words for a value of one column: the picker's label for a Type, "Yes"/"No" for a flag, else the value. */
export function childValueWords(spec: ChildTableSpec, column: string, value: string | number | undefined, names?: TypeNames): string {
  if (value === undefined || value === '') return '';
  if (value === OWN_NAME) return 'its own name';
  const col = spec.columns.find((c) => c.column === column);
  if (col?.kind === 'flag') return Number(value) ? 'Yes' : 'No';
  if (col?.kind === 'ref') {
    const type = String(value);
    const own = names?.(type);
    if (own) return own;
    // A unit or building by its name alone: its picker adds what it replaces, its era and the pack it needs.
    if (/^(?:Unit|Building)(?:s|Classes)$/.test(col.refTable ?? '') && hasTypeLabel(type)) return gameTypeLabel(type);
    return (
      choiceLabel(col.ref, type) ?? (col.limit ? choiceLabel(col.limit.of, type) : undefined) ?? (col.ref?.techs ? TECH_LABELS.get(type) : undefined) ??
      // Told this mod's names, there is no name left to look for: the words of its code. Else its Type stays, for the caller to name.
      (names && /^[A-Z][A-Z0-9]*_/.test(type) ? gameTypeLabel(type).replace(/(?<= )\p{Ll}/gu, (ch) => ch.toUpperCase()) : type)
    );
  }
  if (col?.kind === 'percent') return `${value}%`;
  if (col?.scale && typeof value === 'number') return String(value / col.scale);
  return String(value);
}

/** A technology's name, for a column whose picker offers the technologies (they come from the game table, not a choice list). */
const TECH_LABELS = new Map(TECHNOLOGIES.map((t) => [t.type, t.label]));

/** This mod's own items by their Types, for words about a row that names one (itemView.ts `ownNamesIn`). */
export type TypeNames = (type: string) => string | undefined;

const PERCENT = /percent|%/i;
/** The words of the columns that name a row: "Food (Wheat)", "Scouts, Shock I"; a column that names nothing by itself with its label. */
function keyWords(spec: ChildTableSpec, row: Readonly<Record<string, string | number>>, value: ChildValueLabel, columns: readonly string[]): string {
  const said = columns.filter((k) => row[k] !== undefined && row[k] !== '').map((k) => {
    const kind = spec.columns.find((c) => c.column === k)?.kind;
    return { k, words: kind === 'ref' || kind === 'words' ? value(k) : `${spec.columns.find((c) => c.column === k)?.label ?? k}: ${value(k)}` };
  });
  const amount = said.find((s) => s.k === 'YieldType');
  const others = said.filter((s) => s !== amount).map((s) => s.words).join(', ');
  return amount ? `${amount.words}${others ? ` (${others})` : ''}` : others;
}

/**
 * One row in words: the spec's `describe`, else the names in it and its number ("Happiness 10", "Wheat 25%", "+25% Food
 * (Wheat)"); a row of several numbers has each after its label. `names`: this mod's own items by their names.
 */
export function describeChildRow(spec: ChildTableSpec, row: ChildRow, names?: TypeNames): string {
  const value: ChildValueLabel = (column) => childValueWords(spec, column, row[column], names);
  return rowInWords(spec, row, value);
}

function rowInWords(spec: ChildTableSpec, row: ChildRow, value: ChildValueLabel): string {
  if (spec.describe) return spec.describe(row, value);
  const set = spec.columns.filter((c) => row[c.column] !== undefined && row[c.column] !== '' && c.column !== 'PediaType');
  const amounts = set.filter((c) => !spec.key.includes(c.column));
  const key = keyWords(spec, row, value, set.filter((c) => spec.key.includes(c.column)).map((c) => c.column));
  const only = amounts.length === 1 && (amounts[0]!.kind === 'number' || amounts[0]!.kind === 'percent') ? amounts[0]! : undefined;
  if (only && key) {
    const percent = only.kind === 'percent' || PERCENT.test(only.label) || PERCENT.test(spec.label);
    const number = value(only.column).replace(/%$/, '');
    return percent && row.YieldType ? `${signedNumber(number)}% ${key}` : `${key} ${number}${percent ? '%' : ''}`;
  }
  return [key, ...amounts.map((c) => (c.kind === 'ref' ? value(c.column) : `${c.label}: ${value(c.column)}`))].filter(Boolean).join(', ');
}

/** The words that open a phrase about where or when: what a row may repeat from the end of its list's name. */
const PLACE = /^(?:in|on|for|from|with|when|at|to|next|by|each|after|per)$/i;
const wordsOfText = (s: string) => s.split(' ');
const sameWords = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((w, i) => w.toLowerCase() === b[i]!.toLowerCase());

/** A row's words under its list's name, less what the name says already: "+2 Food" under "Yields in every city", not "+2 Food in every city". */
export function underLabel(label: string, words: string): string {
  const head = wordsOfText(label);
  let said = wordsOfText(words);
  // What it starts with ("Upgrades to", "Needs", "Provides"), where the name has it too and a name or a number follows.
  for (let n = said.length - 1; n > 0; n--) {
    const lead = said.slice(0, n);
    if (/^[\d+−-]/.test(lead[0]!) || !/^(?:[A-Z0-9+−“-]|an? )/.test(said.slice(n).join(' '))) continue;
    if (!head.some((_, i) => sameWords(head.slice(i, i + n), lead))) continue;
    // A name's own first word ("Great Scientist" under "Free Great People") is not what the row does.
    if (n === 1 && !/s$/.test(lead[0]!)) continue;
    said = said.slice(n);
    break;
  }
  // What it ends with, where the name ends so too.
  for (let n = Math.min(head.length, said.length - 1); n > 1; n--) {
    const tail = said.slice(-n);
    if (!PLACE.test(tail[0]!) || !sameWords(tail, head.slice(-n))) continue;
    said = said.slice(0, -n);
    break;
  }
  return said.join(' ');
}

/** One row in words after its list's name and a colon: a list of one kind of thing gives the thing alone, a Yes/No list yes or no. */
export function rowUnder(spec: ChildTableSpec, label: string, row: ChildRow, names?: TypeNames): string {
  const shown = spec.columns.filter((c) => c.column !== 'PediaType');
  const only = shown.length === 1 ? shown[0]! : undefined;
  if (only?.kind === 'flag') return childValueWords(spec, only.column, row[only.column] ?? 0, names).toLowerCase();
  if (only?.kind === 'ref' && row[only.column]) return childValueWords(spec, only.column, row[only.column], names);
  return underLabel(label, describeChildRow(spec.describeUnder ? { ...spec, describe: spec.describeUnder } : spec, row, names));
}

/**
 * Whether the game takes an added row and does nothing with it: one of its columns holds a choice the list leaves out
 * because the game ignores it (`limit`). One that breaks the game instead (`limit.harmful`) is not ignored.
 */
export function rowIgnored(spec: ChildTableSpec, row: ChildRow): boolean {
  return spec.columns.some((c) => {
    const value = String(row[c.column] ?? '');
    return !!c.limit && !c.limit.harmful?.[value] && !choiceValues(c.ref).has(value) && choiceValues(c.limit.of).has(value);
  });
}

/** Whether `value` is a valid value for a `ref` column: a base Type of its table or list, or one of `projectTypes`. */
export function childValueKnown(col: ChildColumnSpec, value: string, projectTypes?: ReadonlySet<string>): boolean {
  if (projectTypes?.has(value)) return true;
  if (col.refTable && baseTypeInTable(col.refTable, value)) return true;
  return choiceValues(col.ref).has(value);
}

/**
 * The base rows of `parentType` an item keeps in a list before its own edits:
 * the parent's rows, as the spec's `kept` says the copy writes them (all,
 * unchanged, when it says nothing). One helper for generation, validation and
 * the editors.
 */
export function keptBaseRowsOf(spec: ChildTableSpec, parentType: string | undefined, item?: KeptContext, visited: ReadonlySet<string> = new Set()): ChildRow[] {
  // Rows every new item starts with (a civilization's starting kit) stand in for a base it does not have.
  if (spec.startsWith && item && !isTweak(item.component)) return spec.startsWith(item);
  if (!parentType) return [];
  // A change to the game's own keeps the game's rows as this mod's earlier changes to the same row leave them.
  if (item && isTweak(item.component) && item.project) return gameRowsAfterChanges(spec, parentType, changesBefore(item.project, item.component));
  // A new item copies its base as it stands when its file runs (generate/order.ts writes first every change of this mod
  // to that row, and the item it is based on when that is this mod's own): a game row as all of this mod's changes to
  // it leave it, or this mod's item as it ends (one rule with the item view and "What it keeps").
  // A new item that does not copy this list from its base (it starts with no copied effects): nothing kept.
  if (item && !copiesBaseList(item.component, spec.table)) return [];
  const project = item?.project;
  const prefix = project ? (item?.prefix ?? normalizeTypePrefix(project.properties.typePrefix)) : '';
  // This mod's own item it is based on, followed however long the chain (a depth limit of 16 lost the rows
  // of a longer one); an item met before is a loop, which validation refuses on its own (validateClonedComponent).
  const seen = new Set(visited).add(item?.component.id ?? '');
  const own = project
    ? project.components.find((x) => x !== item!.component && !isTweak(x) && !seen.has(x.id) && componentTypeName(x.area, x, prefix) === parentType)
    : undefined;
  const rows = own
    ? withOwnEdit(spec, basedOn(own) ? keptBaseRowsOf(spec, basedOn(own), { ...item!, component: own }, seen) : startOf(spec, own, item!), own)
    : project
      ? gameRowsAfterChanges(spec, parentType, changesTo(project, undefined, parentType).filter((c) => c.lists?.[spec.table]))
      : (baseChildRows(spec.table, parentType) as ChildRow[]);
  return item && spec.kept ? spec.kept(rows, item) : rows;
}

/**
 * Whether a new item copies a list from the row it is based on (one rule for the generator, keptBaseRowsOf, and the
 * item view, itemView `keptFrom`): every list its clone copies (cloneCoverage `copiedChildTables`), less its effect
 * lists when it starts with no copied effects; a list keyed by another of its rows (`baseParent`: a build's lists on an
 * improvement) follows that row. A change or an item written fresh copies nothing this way.
 */
export function copiesBaseList(c: ModComponent, table: string): boolean {
  if (isTweak(c)) return true;
  if (!basedOn(c)) return false;
  const spec = childTableSpec(table);
  if (spec?.baseParent) return true;
  return copiedChildTables(kindOf(c) as ComponentKind, noCopiedEffects(c)).copied.some((x) => x.table === table);
}

/** What an item of this mod written fresh (based on nothing) starts with in a list: its kind's starting rows, else none. */
function startOf(spec: ChildTableSpec, c: ModComponent, item: KeptContext): ChildRow[] {
  return spec.startsWith ? spec.startsWith({ ...item, component: c }) : [];
}

/** Rows with an item's own edit of the list applied, as it ends (editedRows, in its stored order). */
function withOwnEdit(spec: ChildTableSpec, rows: ChildRow[], c: ModComponent): ChildRow[] {
  const edit = spec.kinds.includes(kindOf(c) as ComponentKind) ? c.lists?.[spec.table] : undefined;
  return edit ? inOrder(spec, editedRows(spec, rows, edit), edit.order) : rows;
}

/**
 * This mod's changes to the same game row as `change` that are written before it (the project's order, which the
 * generator keeps for changes), only those whose area is the same. A change not in the project (one being checked)
 * comes after all of them.
 */
export function changesBefore(project: ModProject | undefined, change: ModComponent): TweakComponent[] {
  if (!isTweak(change) || !project) return [];
  const all = project.components;
  // By id: a generator may pass a copy of the change (its own lists only).
  const at = all.findIndex((c) => c.id === change.id);
  return all.filter((c, i): c is TweakComponent => isTweak(c) && c.id !== change.id && (at < 0 || i < at) && c.area === change.area && c.row.existing === change.row.existing);
}

/** Every change of this mod to one game row of an area, in the order they are written. */
export function changesTo(project: ModProject | undefined, target: TweakComponent['area'] | undefined, targetType: string): TweakComponent[] {
  return (project?.components ?? []).filter((c): c is TweakComponent => isTweak(c) && (target === undefined || c.area === target) && c.row.existing === targetType);
}

/**
 * The game's rows of a list for `parentType` after `columns` (this mod's changes to that row, in the order they are
 * written): each removes and replaces rows, adds its own (the same objects as its added rows, so a writer can tell
 * whose they are) and puts them in its order. One chain for validation, the generators and the editors.
 */
export function gameRowsAfterChanges(spec: ChildTableSpec, parentType: string, changes: readonly TweakComponent[]): ChildRow[] {
  let rows = baseChildRows(spec.table, parentType) as ChildRow[];
  for (const change of changes) {
    const edit = change.lists?.[spec.table];
    if (!edit) continue;
    rows = inOrder(spec, editedRows(spec, rows, edit), edit.order);
  }
  return rows;
}

// The city-state values load before this registry and read lists through its one way to apply an edit: hand it over.
setListRules({
  chain: (table, type, changes) => {
    const spec = childTableSpec(table);
    return spec ? gameRowsAfterChanges(spec, type, changes) : (baseChildRows(table, type) as ChildRow[]);
  },
  edited: (table, rows, edit) => {
    const spec = childTableSpec(table);
    return spec && edit ? inOrder(spec, editedRows(spec, rows, edit), edit.order) : rows;
  },
});

/** The earlier change of this mod that added `row` to a list, and the row's place among its added rows; undefined for a row of the game. */
export function addedBy(spec: ChildTableSpec, changes: readonly TweakComponent[], row: ChildRow): { change: TweakComponent; index: number } | undefined {
  for (const change of changes) {
    const index = change.lists?.[spec.table]?.added?.indexOf(row) ?? -1;
    if (index >= 0) return { change, index };
  }
  return undefined;
}

/** A row with {@link OWN_NAME} replaced by the item's name as it is now (for writing, checks and the preview's words). */
export function resolveStartRow(row: ChildRow, component: { name: string }): ChildRow {
  if (!Object.values(row).includes(OWN_NAME)) return row;
  const name = component.name.trim() || 'Unnamed';
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === OWN_NAME ? name : v])) as ChildRow;
}

/**
 * The rows a component ends with in a list: the kept rows (less removed and
 * replaced ones) and its added rows; for a list whose order the game reads
 * (`ordered`), in the order the edit stores ({@link inOrder}).
 */
export function rowsAfterList(spec: ChildTableSpec, parentType: string | undefined, edit: { added?: ChildRow[]; removed?: ChildRow[]; order?: ChildRow[] }, item?: KeptContext): ChildRow[] {
  return inOrder(spec, editedRows(spec, keptBaseRowsOf(spec, parentType, item), edit), edit.order);
}

/**
 * The rows a list ends with before any stored order: the rows it keeps (`kept`) less removed ones, then its added
 * rows (the same objects). For a list whose order the game reads (`ordered`), an added row with the key of a kept row
 * changes that row and takes its place: the game reads such a list from the first row (a theming bonus: the first set
 * that matches, CultureHelpers::GetThemingBonusIndex), so a changed row moved to the end could never be read (the
 * Museum's own-civilization set of 5 after its "any three" set of 1). Any other list's order is not
 * read, and its changed rows follow the kept ones, as they are written.
 */
export function editedRows(spec: ChildTableSpec, kept: readonly ChildRow[], edit: { added?: readonly ChildRow[] | undefined; removed?: readonly ChildRowKey[] | undefined }): ChildRow[] {
  const added = edit.added ?? [];
  const removed = edit.removed ?? [];
  const inPlace = new Set<ChildRow>();
  const out: ChildRow[] = [];
  for (const row of kept) {
    const changed = spec.ordered ? added.find((a) => !inPlace.has(a) && sameChildKey(spec, row, a)) : undefined;
    if (changed) {
      inPlace.add(changed);
      out.push(changed);
    } else if (!removed.some((g) => sameChildKey(spec, row, g)) && !added.some((a) => sameChildKey(spec, row, a))) out.push(row);
  }
  return [...out, ...added.filter((a) => !inPlace.has(a))];
}

/**
 * Rows in a stored order (`ChildRowsEdit.order`): the rows it names first, in
 * its order, then every other row in the order given. Only for an `ordered`
 * list; any other list, or no order, keeps the rows as given.
 */
export function inOrder(spec: ChildTableSpec, rows: ChildRow[], order: readonly ChildRowKey[] | undefined): ChildRow[] {
  // A placed list (an army's places) is in place order, as it is written (generate/childRows.ts).
  if (spec.place) return [...rows].sort((a, b) => Number(a[spec.place!] ?? 0) - Number(b[spec.place!] ?? 0));
  if (!spec.ordered || !order?.length) return rows;
  const rank = (r: ChildRow) => {
    const i = order.findIndex((k) => sameChildKey(spec, r, k));
    return i < 0 ? order.length : i;
  };
  // A stable sort: rows the order does not name keep their places among themselves, after the named ones.
  return rows.map((r, i) => ({ r, i, k: rank(r) })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.r);
}

/** The order that puts `row` first and keeps every other row the list ends with where it is (the "Make it first" control). */
export function orderWithFirst(spec: ChildTableSpec, ends: readonly ChildRow[], row: ChildRowKey): ChildRowKey[] {
  const key = childRowKey(spec, row);
  return [key, ...ends.filter((r) => !sameChildKey(spec, r, key)).map((r) => childRowKey(spec, r))];
}

/** The base rows of `table` for `parentType` that match `key` (normally one). */
export function baseRowsWithKey(spec: ChildTableSpec, parentType: string, key: ChildRowKey): ChildRow[] {
  return baseChildRows(spec.table, parentType).filter((r) => sameChildKey(spec, r, key)) as ChildRow[];
}

/**
 * The base Type a component starts from ('UNIT_ARCHER' for a unit based on the
 * Archer), or undefined for a kind that is not based on another row
 * (technology, civilization, tweak).
 */
export function componentSourceType(c: ModComponent): string | undefined {
  // One shape (format 10): a new row's base, none for one written fresh or a change.
  return basedOn(c);
}

/** A row's key in words ("Horses", "Food (Wheat)"), for a row known only by its key. */
export function describeChildKey(spec: ChildTableSpec, key: ChildRowKey, names?: TypeNames): string {
  const value: ChildValueLabel = (k) => childValueWords(spec, k, key[k], names);
  // A list of lines or of names (its key is the whole row): the row in its own words ("When you first meet: “Hello.”").
  const whole = spec.present === 'lines' || (spec.columns.length === 1 && spec.columns[0]!.kind === 'words');
  if (whole && spec.describe && spec.key.every((k) => key[k] !== undefined && key[k] !== '')) return spec.describe(key as ChildRow, value);
  if (spec.columns.length === 1 && spec.columns[0]!.kind === 'flag') return value(spec.key[0]!).toLowerCase();
  return keyWords(spec, key, value, spec.key);
}

/** Whether a key names a yield and nothing else, so a sentence says it as it is ("no Faith"), not in quotes. */
export const keyIsYield = (key: ChildRowKey): boolean => Object.keys(key).join() === 'YieldType';

/**
 * For a two-way list (`twoWay`): the rows other items of this mod write for
 * `parentType` through their mirror ("Tradition closes Liberty" is also a row
 * of Liberty's), each as `parentType` reads it, with the item that writes it.
 * `parentOf` gives an item's own parent in this list, or undefined when it
 * does not write the list. Empty for a one-way list.
 */
export function mirroredRowsFrom(
  spec: ChildTableSpec,
  components: readonly ModComponent[],
  parentType: string,
  parentOf: (c: ModComponent) => string | undefined
): { row: ChildRow; by: ModComponent }[] {
  const column = spec.twoWay?.column;
  if (!column) return [];
  const out: { row: ChildRow; by: ModComponent }[] = [];
  for (const c of components) {
    if (!spec.kinds.includes(kindOf(c))) continue;
    const parent = parentOf(c);
    if (!parent || parent === parentType) continue;
    for (const row of c.lists?.[spec.table]?.added ?? []) if (row[column] === parentType) out.push({ row: { ...row, [column]: parent }, by: c });
  }
  return out;
}

/**
 * A row another item of this mod writes for this one, in words: through its mirror (a two-way list, `twoWay`), or from
 * the other side of a shared game table (sharedLists.ts `describeOtherSideRow`, `column` the one naming the writer). The
 * item that writes it is named by its own name (a new item's game name is no word a player knows), a change by the game
 * row's words. One wording for the list's note, the problems and "What this mod does".
 */
export function describeMirroredRow(spec: ChildTableSpec, m: { row: ChildRow; by: ModComponent }, column: string | undefined = spec.twoWay?.column): string {
  const own = !isTweak(m.by) ? m.by.name.trim() || 'Unnamed' : undefined;
  const value: ChildValueLabel = (c) => (c === column && own ? own : childValueWords(spec, c, m.row[c]));
  return rowInWords(spec, m.row, value);
}

/** An item's own parent in a list, with this mod's prefix: a change's target when its area writes the list, else the item's game name. */
export function listParentOf(spec: ChildTableSpec, prefix: string): (c: ModComponent) => string | undefined {
  return (c) => {
    if (isTweak(c)) return c.area !== 'defines' && tweakTargetInfo(c.area).childTables.some((t) => t.table === spec.table) ? c.row.existing || undefined : undefined;
    return componentTypeName(c.area, c, prefix);
  };
}
