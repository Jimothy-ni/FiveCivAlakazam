/**
 * Shared by tests/surface-reach.test.ts (validation, the preview, the method
 * catalogue, the words) and tests/surface-reach-goto.test.tsx ("Go to"): the
 * component each setting starts from, the value a probe gives a setting, and
 * the shrink-only allow-list in tests/fixtures/surface-reach-allow.json.
 *
 * Not a test file itself (vitest runs only *.test.*).
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Setting } from '../src/core/settings';
import { childTableSpec, choiceValues } from '../src/core/schema/childTables';
import { baseRow } from '../src/core/schema/baseRows';
import { BASE_CHILD } from '../src/core/schema/baseRows.generated';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { TECHNOLOGIES } from '../src/core/schema/civ5data';
import { COMPONENT_DEFS } from '../src/core/registry';
import { civilizationStart, newProject, newTweak } from '../src/core/factory';
import type { ComponentKind, ModComponent, ModProject, TweakTarget } from '../src/core/types';
import { assetIdsOf, basedOn, isTweak } from '../src/core/types';
import { RULE_INPUTS, newRule, withInput, type GameplayRule, type ScriptKind } from '../src/core/gameplay';

// ---------------------------------------------------------------- a civilization's script effects

/** The rule of a script effect's input (`key` `<kind>.<input>`) on a civilization: its first rule of that kind, made when there is none. */
function effectOf(c: ModComponent, s: Setting): { rule: Record<string, unknown>; input: (typeof RULE_INPUTS)[ScriptKind][number]; kind: ScriptKind } {
  const [kind, key] = s.key!.split('.') as [ScriptKind, string];
  const ext = c.ext as { gameplayRules?: GameplayRule[] };
  ext.gameplayRules ??= [];
  let rule = ext.gameplayRules.find((r) => r.kind === kind);
  if (!rule) ext.gameplayRules.push((rule = newRule(kind)));
  return { rule: rule as unknown as Record<string, unknown>, input: RULE_INPUTS[kind].find((i) => i.key === key)!, kind };
}

/** Write a value to a script effect's input as it is (a wrong value too). */
function writeEffect(c: ModComponent, s: Setting, v: Val): void {
  const { rule, input } = effectOf(c, s);
  rule[input.key] = input.kind === 'pick' ? [v] : v;
}

/**
 * Set a script effect's input to a value other than its start (a new rule's), through the editor's own write
 * (`withInput`: a choice that resets another does so), so a box shown only when it holds a value is shown.
 */
function probeEffect(c: ModComponent, s: Setting): void {
  const { rule, input, kind } = effectOf(c, s);
  const start = newRule(kind) as unknown as Record<string, unknown>;
  const was = rule[input.key] ?? input.start;
  const from = start[input.key] ?? input.start;
  const project = projectWith(c);
  let v: unknown;
  switch (input.kind) {
    case 'number': {
      const max = typeof input.max === 'function' ? Math.max(input.max(rule as never), input.min! + 1) : input.max!;
      v = pickNumber([from, was], input.min, max);
      break;
    }
    case 'flag':
      v = from !== true;
      break;
    case 'target':
      v = 'NOT_A_TYPE_PROBE';
      break;
    case 'choice':
      v = input.options!(project, rule as never).find((o) => o.value !== from && o.value !== was)?.value ?? 'NOT_A_TYPE_PROBE';
      break;
    case 'pick': {
      const now = (Array.isArray(from) ? from : []) as string[];
      v = [input.options!(project, rule as never).find((o) => !now.includes(o.value))?.value ?? 'NOT_A_TYPE_PROBE'];
      break;
    }
  }
  const ext = c.ext as { gameplayRules: GameplayRule[] };
  ext.gameplayRules = ext.gameplayRules.map((r) => (r === (rule as unknown) ? withInput(r, input, v) : r));
}

/** Every surface the allow-list may name, and what it means. */
export const SURFACES = {
  b1: 'validation gives a new problem naming it, given a wrong value',
  b2: '“Go to” reaches it: a tab\'s fields hold its key and that tab shows it',
  c: '“What this mod does” changes when it is set, and a changed line names it by its label',
  e: 'a method of the catalogue whose tables include its table counts it when it is set',
  hLabel: 'its label is worded by hand',
  hHint: 'it has a hint',
} as const;
export type Surface = keyof typeof SURFACES;
/** The lists of the allow file: one per surface, and `typed`, the settings still edited through typed fields. */
export type AllowList = Surface | 'typed';
const LIST_ORDER: AllowList[] = ['typed', ...(Object.keys(SURFACES) as Surface[])];

export const ALLOW_FILE = join(__dirname, 'fixtures/surface-reach-allow.json');
export const SEEDING = process.env.SEED_SURFACE_ALLOW === '1';

/** The allow file's lists; none when it does not exist yet. A file that does not parse throws. */
export function readAllow(): Partial<Record<AllowList, string[]>> {
  if (!existsSync(ALLOW_FILE)) return {};
  return JSON.parse(readFileSync(ALLOW_FILE, 'utf8')) as Partial<Record<AllowList, string[]>>;
}

/** Run `f` holding a lock on the allow file, so the two files' seeding cannot overwrite each other's lists. */
function withLock(f: () => void): void {
  const lock = `${ALLOW_FILE}.lock`;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (let tries = 0; ; tries++) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      if (tries > 400) throw new Error(`${lock} is held; delete it if no seeding run is in progress.`);
      Atomics.wait(wait, 0, 0, 25);
    }
  }
  try {
    f();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/**
 * First creation only: write today's misses of `lists` as their allow-lists, keeping the other lists. Refuses on CI,
 * and for a list that already exists, even empty (a list is only ever shrunk by hand after it is created).
 */
export function seedAllow(misses: Partial<Record<AllowList, string[]>>): void {
  if (process.env.CI) throw new Error('SEED_SURFACE_ALLOW is for creating the allow-lists on a developer machine, never on CI.');
  withLock(() => {
    const now = readAllow();
    const taken = (Object.keys(misses) as AllowList[]).filter((l) => now[l] !== undefined);
    if (taken.length) throw new Error(`SEED_SURFACE_ALLOW refuses: ${taken.join(', ')} already exist in ${ALLOW_FILE}. The lists may only shrink, by hand.`);
    for (const [list, ids] of Object.entries(misses) as [AllowList, string[]][]) now[list] = [...ids].sort();
    const ordered = Object.fromEntries(LIST_ORDER.filter((l) => now[l]).map((l) => [l, now[l]]));
    writeFileSync(ALLOW_FILE, `${JSON.stringify(ordered, null, 2)}\n`);
  });
}

/**
 * What a list's check finds: settings that miss it and are not listed (fail), and listed entries that no longer
 * miss it (fail: delete them, so the list only shrinks).
 */
export function allowCheck(list: AllowList, results: ReadonlyMap<string, boolean>): { unlisted: string[]; stale: string[] } {
  const allowed = new Set(readAllow()[list] ?? []);
  const unlisted = [...results].filter(([id, ok]) => !ok && !allowed.has(id)).map(([id]) => id);
  const stale = [...allowed].filter((id) => results.get(id) !== false);
  return { unlisted, stale };
}

export function allowMessages(list: AllowList): { unlisted: string; stale: string } {
  const what = list === 'typed' ? 'are edited through a typed field of their own (not yet a column or list record)' : `miss surface ${list} (${SURFACES[list]})`;
  return {
    unlisted: `These settings ${what} and are not on the “${list}” list. Make them reach it; do not add them to tests/fixtures/surface-reach-allow.json.`,
    stale: `These entries of “${list}” in tests/fixtures/surface-reach-allow.json now pass (or are no longer settings): delete them, so the list only shrinks.`,
  };
}

export const COUNTS_FILE = join(__dirname, 'fixtures/surface-reach-counts.json');
export const UPDATING_COUNTS = process.env.UPDATE_SURFACE_COUNTS === '1';
/** What to do when a count moved. */
export const UPDATE_COUNTS = 'The settings that reach a surface, or that an owner has, are not those of tests/fixtures/surface-reach-counts.json. If you added or took away settings on purpose, run both files with UPDATE_SURFACE_COUNTS=1 and read the diff; if not, something dropped out.';

/** How many settings reach each surface and miss it, and how many each owner has. */
export interface ReachCounts {
  counts: Partial<Record<AllowList, { pass: number; miss: number }>>;
  owners: Record<string, number>;
}
export const readCounts = (): ReachCounts => JSON.parse(readFileSync(COUNTS_FILE, 'utf8')) as ReachCounts;

/** UPDATE_SURFACE_COUNTS=1: writes the counts given, keeping the others. Refused on CI. */
export function writeCounts(part: Partial<ReachCounts>): void {
  if (process.env.CI) throw new Error('UPDATE_SURFACE_COUNTS is refused on CI.');
  withLock(() => {
    const now = readCounts();
    const counts = { ...now.counts, ...part.counts };
    const owners = part.owners ?? now.owners;
    const next: ReachCounts = {
      counts: Object.fromEntries(LIST_ORDER.filter((l) => counts[l]).map((l) => [l, counts[l]])),
      owners: Object.fromEntries(Object.entries(owners).sort(([a], [b]) => (a < b ? -1 : 1))),
    };
    writeFileSync(COUNTS_FILE, `${JSON.stringify(next, null, 2)}\n`);
  });
}

// ---------------------------------------------------------------- the component a setting starts from

export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** A fresh component of the setting's owner: a new item of the kind, or a change to the area's first game row. */
export function ownerComponent(owner: string): ModComponent {
  if (owner.startsWith('tweak:')) {
    const area = owner.slice('tweak:'.length) as TweakTarget;
    const t = newTweak(`Probe ${area}`);
    t.area = area;
    t.row = { existing: area === 'defines' ? '' : [...tweakTargetInfo(area).types][0]! };
    return t;
  }
  const kind = owner as ComponentKind;
  if (kind === 'civilization') return civilizationStart('Probe Civ')[0];
  return (COMPONENT_DEFS[kind] as { create: (name?: string) => ModComponent }).create(`Probe ${kind}`);
}

/**
 * A project holding the component, with every image it names imported (a probe of an image setting names an image
 * the project then has, as the picker does when you import one; the preview claims only images the project has).
 */
export function projectWith(c: ModComponent): ModProject {
  const p = newProject('Probe', 'A', { typePrefix: 'PR' });
  p.components.push(c);
  for (const id of assetIdsOf(c)) p.assets.push({ id, fileName: `${id}.png`, originalName: 'probe.png', width: 256, height: 256 });
  return p;
}

/** The game row a component starts from (a change's target), if any. */
export function sourceTypeOf(c: ModComponent): string | undefined {
  return isTweak(c) ? c.row.existing : (basedOn(c) ?? undefined);
}

// ---------------------------------------------------------------- values

type Val = string | number | boolean | null;

function pickNumber(avoid: unknown[], min?: number, max?: number): number {
  const taken = avoid.filter((v) => v !== undefined && v !== null).map(Number);
  for (const c of [1, 2, 3, 5, 10, min ?? 1, max ?? 1, -1, 0]) if (!taken.includes(c) && (min === undefined || c >= min) && (max === undefined || c <= max)) return c;
  return 1;
}

function optionValues(spec: unknown): string[] {
  const s = spec as { techs?: boolean } | undefined;
  if (s?.techs) return TECHNOLOGIES.map((t) => t.type);
  return [...choiceValues(spec as Parameters<typeof choiceValues>[0])];
}

/**
 * A value for a box that differs from every value in `avoid` (the base row's, and the component's own when it
 * starts with one): a number in its limits, the other flag, another option.
 */
export function probeValue(s: Setting, avoid: unknown[]): Val {
  const spec = s.spec as { min?: number; max?: number; scale?: number; textKey?: boolean; choices?: unknown } | undefined;
  const other = (options: string[]) => options.find((v) => !avoid.includes(v));
  const base = avoid[0];
  switch (s.valueKind) {
    case 'number':
      return pickNumber(avoid.map((v) => (v === undefined || v === null ? v : Number(v) / (spec?.scale ?? 1))), spec?.min, spec?.max) * (spec?.scale ?? 1);
    case 'flag':
      if (s.record === 'field') return true;
      return avoid.some((v) => Number(v)) ? 0 : 1;
    case 'select':
      return other(optionValues(spec)) ?? 'NOT_A_TYPE';
    case 'text':
      if (spec?.textKey) return 'TXT_KEY_PROBE_WORDS';
      return spec?.choices ? (other(optionValues(spec.choices)) ?? 'Probe words') : 'Probe words';
    default:
      return typeof base === 'number' ? pickNumber(avoid) : 'PROBE_VALUE';
  }
}

/** A wrong value for a box, or undefined when it takes any text. */
export function wrongValue(s: Setting, base: unknown): Val | undefined {
  const kind = s.valueKind ?? (typeof base === 'number' ? 'number' : 'text');
  if (kind === 'number' || kind === 'flag') return 'abc';
  if (kind === 'select') return 'NOT_A_REAL_TYPE_PROBE';
  return undefined;
}

/** The value the setting's box starts with on this component (its base row's), for a box. */
export function startValue(s: Setting, c: ModComponent): unknown {
  if (!s.column) return undefined;
  return (baseRow(s.table, sourceTypeOf(c)) ?? {})[s.column];
}

/** The record a setting's value is stored in (its `record` path), on a component. */
function recordOf(s: Setting, c: ModComponent, make = false): Record<string, unknown> | undefined {
  let o = c as unknown as Record<string, unknown>;
  for (const k of (s.record ?? '').split('.')) {
    if (o[k] === undefined && make) o[k] = {};
    o = o[k] as Record<string, unknown>;
    if (o === undefined) return undefined;
  }
  return o;
}

/** The value the component itself holds for a box (a new policy's place in the tree), or undefined. */
export function ownValue(s: Setting, c: ModComponent): unknown {
  const x = c as unknown as Record<string, unknown>;
  if (s.record === 'field') return s.fieldKeys[0]!.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], x);
  if (!s.record || s.record === 'lists' || s.record === 'ext.gameplayRules') return undefined;
  return recordOf(s, c)?.[s.key ?? s.column!];
}

/** A copy of the component without its own value for a box (what it is before the setting is set). */
export function withoutOwn(s: Setting, c: ModComponent): ModComponent {
  const out = clone(c);
  if (s.record && s.record !== 'field' && s.record !== 'lists') delete recordOf(s, out)?.[s.key ?? s.column!];
  return out;
}

/** A row for a list: a base row of the table from another item (real values), else one made from its spec. */
export function listRow(s: Setting, c: ModComponent): Record<string, string | number> {
  const spec = childTableSpec(s.table)!;
  const bc = BASE_CHILD[s.table];
  const src = sourceTypeOf(c);
  let row: Record<string, string | number> = {};
  if (bc) {
    const parent = Object.keys(bc.rows).find((p) => p !== src);
    const r = parent ? bc.rows[parent]![0] : undefined;
    if (r) bc.columns.forEach((col, i) => {
      if (col !== bc.parent && r[i] !== null && r[i] !== undefined && spec.columns.some((x) => x.column === col)) row[col] = r[i]!;
    });
  }
  if (Object.keys(row).length === 0) {
    row = {};
    for (const col of spec.columns) {
      if (col.kind === 'ref') row[col.column] = optionValues(col.ref)[0] ?? 'NOT_A_TYPE';
      else if (col.kind === 'number' || col.kind === 'percent') row[col.column] = Math.max(col.min ?? 1, 1);
      else if (col.kind === 'flag') row[col.column] = 1;
      else row[col.column] = 'Probe';
    }
  }
  return row;
}

/** Set a box or a typed field on a component (in place). */
export function writeValue(c: ModComponent, s: Setting, v: Val): void {
  const x = c as unknown as Record<string, unknown>;
  if (s.record === 'ext.gameplayRules') writeEffect(c, s, v);
  else if (s.record === 'field') {
    const path = s.fieldKeys[0]!.split('.');
    let o = x;
    for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
    o[path[path.length - 1]!] = v;
  } else if (s.record && s.record !== 'lists') {
    recordOf(s, c, true)![s.key ?? s.column!] = v;
  } else throw new Error(`${s.id}: not a box`);
}

/** Add a row to a list (in place), after the rows the component already adds (a new project starts with some). */
export function addRow(c: ModComponent, s: Setting, row: Record<string, string | number>): void {
  const x = c as unknown as { lists?: Record<string, { added?: unknown[] }> | undefined };
  const rows = { ...(x.lists ?? {}) };
  const edit = rows[s.table] ?? {};
  rows[s.table] = { ...edit, added: [...(edit.added ?? []), row] };
  x.lists = rows;
}

/** Set a setting to its probe value (a box) or give it a row (a list). False when the model cannot write it (a typed field it does not know). */
export function setProbe(c: ModComponent, s: Setting): boolean {
  if (!s.record) return false;
  if (s.record === 'ext.gameplayRules') probeEffect(c, s);
  else if (s.record === 'lists') addRow(c, s, listRow(s, c));
  else writeValue(c, s, probeValue(s, [startValue(s, c), ownValue(s, c)]));
  return true;
}
