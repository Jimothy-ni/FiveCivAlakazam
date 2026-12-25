/**
 * Every sentence the app puts together from parts, for tests/composed-sentences.test.ts: "What this mod does", its
 * headings and the problems, for each kind of new item and each area of the game a change can be to, with every column
 * and every list of it set in turn (the first, the last and this mod's own choice of a picker; one, none and less than
 * none of a number; a list's entry kept, changed, new, removed and removed though it is not there).
 */

import { analyzeProject } from '../../src/core/analyze';
import { componentTypeName } from '../../src/core/ids';
import { newProject, newTweak, startingItem } from '../../src/core/factory';
import { COMPONENT_DEFS } from '../../src/core/registry';
import { baseChildRows } from '../../src/core/schema/baseRows';
import { childTablesFor, childTableSpec, choiceValues, type ChildTableSpec } from '../../src/core/schema/childTables';
import { TABLE_FIELDS, columnWords, ownBoxColumns } from '../../src/core/schema/tableFields';
import { ownChoiceSources, type ColumnChoices } from '../../src/core/schema/tableFields/types';
import { areaLayout, layoutWords } from '../../src/core/schema/editorLayout';
import { TWEAK_CHILD_TABLES, TWEAK_TARGETS, autoTweakName, tweakTargetInfo } from '../../src/core/schema/tweaks';
import { TECHNOLOGIES } from '../../src/core/schema/civ5data';
import type { ChildRow, ModComponent, ModProject, NewKind, TweakComponent } from '../../src/core/types';
import { basedOn, isTweak } from '../../src/core/types';

export interface Sentence { from: string; text: string }

/** This mod's own items, one a kind, for the pickers that offer them: names of two words, one ending in s, one starting with The. */
const NAMES: Partial<Record<NewKind, string>> = {
  civilization: 'The Bakers', unit: 'Frost Guards', building: 'Snow Kitchen', technology: 'Ice Lore', promotion: 'Warm Boots', policy: 'Night Shift', resource: 'Candy Canes',
  improvement: 'Sled Track', greatWork: 'Song of Bells', concept: 'Old Winter', project: 'Great Thaw', religion: 'Way of Stars', unitCombat: 'Sled Riders', goodyHut: 'Lost Mittens',
  handicap: 'Snowed In', era: 'Long Night', victory: 'Last Lantern', resolution: 'World Truce', leagueProject: 'World Bonfire', leagueReward: 'Bonfire Prize', flavor: 'Sledding',
};
const PREFIX = 'XMAS';
const OWN: ModComponent[] = Object.entries(NAMES).map(([kind, name]) => ({ ...structuredClone(startingItem(kind as NewKind)), id: `own-${kind}`, name }) as ModComponent);
const kindOfSource = (s: string): NewKind | undefined =>
  ({ unitClass: 'unit', buildingClass: 'building', uniqueBuilding: 'building', anyPolicy: 'policy', carriedWork: 'greatWork', sessionResolution: 'resolution' } as Record<string, NewKind>)[s] ?? (s as NewKind);
const ownTypes = (choices: ColumnChoices | undefined): string[] =>
  ownChoiceSources(choices).flatMap((s) => {
    const c = OWN.find((x) => x.area === kindOfSource(s));
    return c ? [componentTypeName((s === 'unitClass' || s === 'buildingClass' ? s : c.area) as never, c, PREFIX)] : [];
  });
const picks = (choices: ColumnChoices | undefined): string[] => {
  const all = choices?.techs ? TECHNOLOGIES.map((t) => t.type) : [...choiceValues(choices)];
  return [...new Set([all[0], all.at(-1), ...ownTypes(choices)])].filter((v): v is string => !!v);
};

/** A sentence, cut right after its comma where the summary shortens it. */
const LONG = 'Every city of yours begins with a free Granary and Library, and so on.';

type Values = readonly (string | number | boolean | null)[];
function columnValues(table: string, column: string): Values {
  const words = columnWords(table, column);
  if (!words) return [1];
  if (words.box === 'flag') return [true, false];
  if (words.box === 'number') return [1, 2, 0, -3];
  const spec = words.spec as ColumnChoices & { options?: unknown; choices?: ColumnChoices; noneLabel?: string };
  const from = words.box === 'select' ? spec : spec.choices;
  return from ? [...picks(from), ...(spec.noneLabel ? [null] : [])] : ['Some words', LONG];
}

/** Rows for a list: an added one for each choice of each picker and each kind of number, the rest as the game's own rows have it. */
function rowsOf(spec: ChildTableSpec, like: ChildRow | undefined): ChildRow[] {
  const plain: ChildRow = {};
  for (const c of spec.columns) {
    const value = like?.[c.column] ?? (c.kind === 'ref' ? picks({ ...c.ref })[0] : c.kind === 'text' || c.kind === 'words' ? 'Some words' : c.kind === 'flag' ? 1 : 2);
    if (value !== undefined) plain[c.column] = value;
  }
  const out = [plain];
  for (const c of spec.columns) {
    const values = c.kind === 'ref' ? picks({ ...c.ref }) : c.kind === 'flag' ? [0, 1] : c.kind === 'number' || c.kind === 'percent' ? [1, 2, 0, -3] : [];
    for (const v of values) out.push({ ...plain, [c.column]: v });
  }
  return out;
}
const keyOf = (spec: ChildTableSpec, row: ChildRow) => Object.fromEntries(spec.key.filter((k) => row[k] !== undefined).map((k) => [k, row[k]!]));

function* variants(start: ModComponent, table: string | undefined, source: string | undefined, specs: readonly ChildTableSpec[]): Generator<[string, ModComponent]> {
  yield ['as it starts', start];
  for (const column of layoutWords(start.area, isTweak(start) ? 'change' : 'new').texts.keys()) for (const words of ['It works.', LONG]) yield [`text ${column}`, { ...start, texts: { ...start.texts, [column]: words } } as ModComponent];
  if (table) for (const column of new Set([...(TABLE_FIELDS[table]?.groups ?? []).flatMap((g) => [...(g.numbers ?? []), ...(g.flags ?? []), ...(g.selects ?? []), ...(g.texts ?? [])].map((s) => s.column)), ...ownBoxColumns(table)]))
    for (const value of columnValues(table, column)) yield [`${column}=${value}`, { ...start, columns: { ...start.columns, [column]: value } } as ModComponent];
  for (const spec of specs) {
    const kept = source ? (baseChildRows(spec.table, source) as ChildRow[]) : [];
    const list = (what: string, edit: object): [string, ModComponent] => [`${spec.table} ${what}`, { ...start, lists: { ...start.lists, [spec.table]: edit } } as ModComponent];
    const rows = rowsOf(spec, kept[0]);
    for (const row of rows) yield list(`+${JSON.stringify(row)}`, { added: [row] });
    if (rows.length > 2) yield list('two added', { added: [rows[0]!, rows.find((r) => JSON.stringify(keyOf(spec, r)) !== JSON.stringify(keyOf(spec, rows[0]!))) ?? rows[1]!] });
    for (const row of [kept[0], ...rows.slice(0, 3)]) if (row) yield list(`-${JSON.stringify(keyOf(spec, row))}`, { removed: [keyOf(spec, row)] });
  }
}

/** Every variant of one kind of new item, or of a change to one area of the game, each under its own id and name. */
function* oneArea(mode: 'new' | 'change', area: string): Generator<{ from: string; item: ModComponent }> {
  if (mode === 'new') {
    const start = { ...structuredClone(startingItem(area as NewKind)), id: `new-${area}`, name: 'Test Piece' } as ModComponent;
    for (const [what, item] of variants(start, areaLayout(area as NewKind, 'new')?.table, basedOn(start), childTablesFor(area as NewKind))) yield { from: `new ${area}: ${what}`, item };
    return;
  }
  const target = area as (typeof TWEAK_TARGETS)[number]['target'];
  const info = tweakTargetInfo(target);
  const specs = (TWEAK_CHILD_TABLES[target] ?? []).map((t) => childTableSpec(t.table)).filter((s): s is ChildTableSpec => !!s);
  const rows = info.groups.flatMap((g) => g.options).map((o) => o.value);
  // The row of the game that has the most of these lists, so there is something to keep, change and remove.
  const row = rows.reduce((best, r) => { const n = specs.filter((s) => baseChildRows(s.table, r).length > 0).length; return n > best.n ? { r, n } : best; }, { r: rows[0]!, n: -1 }).r;
  const start = { ...newTweak(autoTweakName(target, row)), area: target, row: { existing: row }, id: `change-${area}` } as TweakComponent;
  for (const [what, item] of variants(start, info.table, row, specs)) yield { from: `change ${area}: ${what}`, item };
}

/**
 * Every setting in turn, one of each kind (or area) to a project, beside one item of this mod of every kind: the items
 * of a project are of different kinds, so each is said as it would be alone.
 */
export function* everySetting(mode: 'new' | 'change'): Generator<{ project: ModProject; from: ReadonlyMap<string, string> }> {
  const areas = mode === 'new' ? Object.keys(COMPONENT_DEFS).filter((k) => k !== 'tweak' && k !== 'otherModList') : TWEAK_TARGETS.map((t) => t.target).filter((t) => t !== 'defines');
  let left = areas.map((a) => oneArea(mode, a));
  while (left.length) {
    const next = left.map((g) => ({ g, value: g.next().value as { from: string; item: ModComponent } | undefined })).filter((x) => x.value);
    left = next.map((x) => x.g);
    if (left.length) yield { project: { ...newProject('Winter', 'T', { typePrefix: PREFIX }), components: [...next.map((x) => x.value!.item), ...OWN] }, from: new Map(next.map((x) => [x.value!.item.id, x.value!.from])) };
  }
}

/** What is said of a project's items (`from`, by id): their headings and lines in "What this mod does", and their problems. */
export function sentencesOf(project: ModProject, from: ReadonlyMap<string, string>): Sentence[] {
  const a = analyzeProject(project);
  return [
    ...a.groups.components.flatMap((g) => (from.has(g.id) ? [g.title, ...g.details].map((text) => ({ from: from.get(g.id)!, text })) : [])),
    // Why the mod needs an expansion or pack, as Mod properties ends each.
    ...a.packageNeeds.flatMap((n) => n.reasons.map((r, i) => ({ from: 'What players need', text: `${r.words}${r.componentId === null ? (n.reasons.length > i + 1 ? '. Also: the next.' : '.') : ''}` }))),
    ...a.allIssues.flatMap((i) => (i.componentId && from.has(i.componentId) ? [{ from: `${from.get(i.componentId)!} (problem)`, text: i.message }] : [])),
  ];
}
