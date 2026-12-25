/**
 * Every setting on every surface. For each setting of allSettings()
 * (src/core/settings.ts) it drives the real code, from a fresh component of the
 * setting's owner:
 *
 * - b1: given a wrong value ('abc' in a number or Yes/No box, a Type that does
 *   not exist in a picker or a list's first picker column), validation gives a
 *   problem it did not give before, whose field names the setting. A box taking
 *   any text has no wrong value.
 * - c:  set to a value other than its start (a list given a row), "What this mod
 *   does" changes, and a line that changed names the setting by its label (or
 *   by the words the preview says it by, `Setting.said`: a change's "renamed
 *   to"): the label leads a part of the line, ends at a word boundary, and is
 *   the longest label of its owner that leads there. A probe of an image
 *   imports it into the project first (projectWith).
 * - e:  set, what the method catalogue reports changes (a method's row count,
 *   or whether it is used), against the component without the setting, for a
 *   method whose tables include the setting's table. The catalogue names tables,
 *   not columns. A column of a row a new item always writes (a new
 *   civilization's name, its leader's name and personality, its ability's
 *   name) cannot move any count by design, and is listed. What the catalogue
 *   counts is read from the component itself, so a probe that fails to
 *   generate moves no
 * count.
 * - hLabel, hHint: its label is worded by hand, and it has a hint. On hHint's list are the texts whose name says all there
 *   is to say ("Civilopedia advice"): a line under them would only repeat it.
 *
 * "Go to" (b2) needs the editors mounted, so it is in tests/surface-reach-goto.test.tsx.
 *
 * Settings a bespoke part of the app writes rather than a box of their record
 * (a new item's name, who can build it, a civilization's colours and start
 * bias) are the "typed" list. A
 * typed setting whose key the model does not know is measured on no surface.
 *
 * Today's gaps are in tests/fixtures/surface-reach-allow.json, by list, by
 * setting id. A setting that misses a surface and is not listed fails; a listed
 * one that now reaches it fails too, with a message to delete its entry, so the
 * lists only shrink. Fix the setting, never add to the list.
 *
 * How many settings reach each surface, and how many each owner has, is in
 * tests/fixtures/surface-reach-counts.json, so a kind, a list or a box that drops
 * out of the index is seen. After settings were added or taken away on purpose:
 *   UPDATE_SURFACE_COUNTS=1 npx vitest run tests/surface-reach.test.ts tests/surface-reach-goto.test.tsx --maxWorkers 1
 * and read the diff: fewer passes, or more misses, need a reason in the commit.
 *
 * SEED_SURFACE_ALLOW=1 writes the lists from today's misses. It is for the
 * lists' first creation only: it refuses a list that already has entries, and
 * refuses on CI. Each file writes only its own lists:
 *   SEED_SURFACE_ALLOW=1 npx vitest run tests/surface-reach.test.ts
 *   SEED_SURFACE_ALLOW=1 npx vitest run tests/surface-reach-goto.test.tsx
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { allSettings, type Setting } from '../src/core/settings';
import { childTableSpec } from '../src/core/schema/childTables';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { METHOD_CATALOG, componentMethodsUsed } from '../src/core/methodCatalog';
import type { ModComponent, NewKind } from '../src/core/types';
import { layoutWords, nameColumns } from '../src/core/schema/editorLayout';
import { COMPONENT_KINDS } from '../src/core/registry';
import { areaSpec } from '../src/core/schema/areas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The typed allow-list as written (tests/fixtures/surface-reach-allow.json). */
const allowedTyped = (): string[] => (JSON.parse(readFileSync(join(__dirname, 'fixtures/surface-reach-allow.json'), 'utf8')) as { typed: string[] }).typed;
import {
  SEEDING,
  UPDATE_COUNTS,
  UPDATING_COUNTS,
  addRow,
  allowCheck,
  allowMessages,
  clone,
  listRow,
  ownValue,
  ownerComponent,
  projectWith,
  readCounts,
  seedAllow,
  setProbe,
  startValue,
  withoutOwn,
  wrongValue,
  writeCounts,
  writeValue,
  type Surface,
} from './surface-reach-shared';

const CORE = ['b1', 'c', 'e', 'hLabel', 'hHint'] as const satisfies readonly Surface[];

interface Seen {
  lines: string[];
  methods: Map<string, number>;
}

function observe(c: ModComponent): Seen {
  // What the catalogue counts is read from the component, whether or not it generates (a failure moves no count).
  const methods = new Map(componentMethodsUsed(c).map((m) => [m.id, m.rows]));
  let gen;
  try {
    gen = generateMod(projectWith(c));
  } catch (e) {
    return { lines: [`THREW ${String(e)}`], methods };
  }
  const ex = gen.explain.filter((e) => e.componentId === c.id);
  return { lines: ex.flatMap((e) => [e.title, ...e.details]), methods };
}

/** The fields a validation problem may name the setting by: the keys of its box (what it edits), and its column. */
function namesOf(s: Setting): string[] {
  if (s.control === 'list' || s.record === 'field') return s.fieldKeys;
  // A leader's box is keyed `Leaders.Boldness`, a text's `texts.Help`; a problem may name the column alone.
  return [...new Set([...s.fieldKeys, s.column!])];
}

/** A component's own problems, as field + message, with how many of each. */
function problems(c: ModComponent): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of validateProject(projectWith(c))) {
    if (i.componentId !== c.id) continue;
    const k = `${i.field ?? ''}\u0000${i.message}`;
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

/** Whether `after` has a problem `before` did not, naming one of `names`. */
function newProblemNames(before: Map<string, number>, after: Map<string, number>, names: string[]): boolean {
  // A problem about one key of a list (its box: 'Building_YieldChanges.YIELD_GOLD') names the list, as Go to finds it.
  const named = (field: string) => names.includes(field) || names.some((n) => field.startsWith(`${n}.`));
  return [...after].some(([k, n]) => n > (before.get(k) ?? 0) && named(k.split('\u0000')[0]!));
}

const TABLES = new Map(METHOD_CATALOG.map((m) => [m.id, m.tables]));

const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether a preview line names a setting by its label: the label leads a part of the line (the line's start, or after
 * ": ", ", ", "; ", ". " or "("), ends at a word boundary, and no longer label of the same owner leads there ("Discovery
 * speech" is not named by "Discovery speech heading …"; "Happiness" is not named inside "Extra happiness").
 */
function namesBy(line: string, fullLabel: string, ownerLabels: readonly string[]): boolean {
  // A percentage says its unit beside the number ("City-state influence: 50%" for "City-state influence (%)").
  const label = line.includes(`${fullLabel.replace(/ \(%\)$/, '')}: `) && line.includes('%') ? fullLabel.replace(/ \(%\)$/, '') : fullLabel;
  const lower = line.toLowerCase();
  const re = new RegExp(`(?:^|[:;,.]\\s+|\\(\\s*)(${escape(label.toLowerCase())})(?![\\p{L}\\p{N}])`, 'gu');
  for (const m of lower.matchAll(re)) {
    const at = m.index + m[0].length - m[1]!.length;
    const longer = ownerLabels.some((o) => o.length > label.length && lower.startsWith(o.toLowerCase(), at) && !/[\p{L}\p{N}]/u.test(lower[at + o.length] ?? ''));
    if (!longer) return true;
  }
  return false;
}

/**
 * The one rule that excuses a setting from the "typed" list: it is a new kind's own
 * name column (editorLayout.ts `nameColumns`, the columns its name box writes), a civilization's name aside, which is a
 * setting. Nothing else: not a text column, not a linked leader's or ability's name, not by prefix. Why a name
 * stays typed is guarded by "the names of new items stay typed" below, which also fails if one of
 * them stops being typed (the rule would then hide a change).
 */
function isOwnName(s: Setting): boolean {
  return s.owner === s.kind && s.kind !== 'tweak' && s.kind !== 'civilization' && !!s.column && nameColumns(s.kind as NewKind).includes(s.column);
}

const results = Object.fromEntries([...CORE, 'typed'].map((s) => [s, new Map<string, boolean>()])) as Record<Surface | 'typed', Map<string, boolean>>;
let ms = 0;

function measure(): void {
  const t0 = performance.now();
  const byOwner = new Map<string, Setting[]>();
  for (const s of allSettings()) byOwner.set(s.owner, [...(byOwner.get(s.owner) ?? []), s]);
  for (const [owner, settings] of byOwner) {
    const base = ownerComponent(owner);
    const before = observe(base);
    const beforeLines = new Set(before.lines);
    const beforeProblems = problems(base);
    const labels = [...new Set(settings.map((x) => x.label))];
    for (const s of settings) {
      // A kind's own name is excused by one rule, guarded below; every other setting is measured.
      if (!isOwnName(s)) results.typed.set(s.id, !s.typed);
      if (s.labelSource !== 'editor') {
        results.hLabel.set(s.id, s.labelSource === 'hand');
        results.hHint.set(s.id, !!s.hint?.trim());
      }
      const c = clone(base);
      if (!setProbe(c, s)) continue; // a typed field whose key the model does not know
      const after = observe(c);
      const changed = after.lines.filter((l) => !beforeLines.has(l));
      // Named by its label, or by the words the preview says it by (a change's "renamed to", `Setting.said`).
      results.c.set(s.id, !after.lines[0]?.startsWith('THREW') && changed.some((l) => namesBy(l, s.label, labels) || (!!s.said && namesBy(l, s.said, labels))));

      // e: setting it changes what a method reports (its rows, or whether it is used at all), compared with the
      // component without it, and that method's tables include the setting's table.
      const without = s.control !== 'list' && s.record !== 'field' && ownValue(s, base) !== undefined ? observe(withoutOwn(s, base)).methods : before.methods;
      const moved = [...new Set([...after.methods.keys(), ...without.keys()])].filter((id) => after.methods.get(id) !== without.get(id));
      results.e.set(s.id, moved.some((id) => TABLES.get(id)?.includes(s.table)));

      // b1: a wrong value
      const wrong = clone(base);
      if (s.control === 'list') {
        const ref = childTableSpec(s.table)!.columns.find((x) => x.kind === 'ref');
        if (!ref) continue;
        addRow(wrong, s, { ...listRow(s, wrong), [ref.column]: 'NOT_A_REAL_TYPE_PROBE' });
      } else {
        const bad = wrongValue(s, startValue(s, wrong));
        if (bad === undefined) continue;
        writeValue(wrong, s, bad);
      }
      results.b1.set(s.id, newProblemNames(beforeProblems, problems(wrong), namesOf(s)));
    }
  }
  ms = performance.now() - t0;
  if (SEEDING) seedAllow(Object.fromEntries((['typed', ...CORE] as const).map((list) => [list, [...results[list]].filter(([, ok]) => !ok).map(([id]) => id)])));
}

const count = (m: Map<string, boolean>) => ({ pass: [...m.values()].filter(Boolean).length, miss: [...m.values()].filter((ok) => !ok).length });

describe('every setting on every surface', () => {
  beforeAll(measure, 300_000);

  it('measures the whole index, quickly', () => {
    const all = allSettings();
    expect(new Set(all.map((s) => s.id)).size, 'setting ids are unique').toBe(all.length);
    for (const s of all) {
      if (!s.typed) expect(s.record, s.id).toBeDefined();
      if (s.record) expect(s.fieldKeys.length, s.id).toBeGreaterThan(0);
    }
    expect(ms, 'measuring every setting').toBeLessThan(60_000);
  });

  it('every owner keeps its settings (a kind or area dropping out of the index fails)', () => {
    const now: Record<string, number> = {};
    for (const s of allSettings()) now[s.owner] = (now[s.owner] ?? 0) + 1;
    if (UPDATING_COUNTS) writeCounts({ owners: now });
    expect(now, UPDATE_COUNTS).toEqual(readCounts().owners);
  });

  // The hand-words list holds the global rules whose titles a family
  // template or their game name made (settings.ts `generated`). There are none while every rule is worded by hand.
  it('hLabel: its misses are exactly the global rules still titled by a template or their game name', () => {
    const misses = [...results.hLabel].filter(([, ok]) => !ok).map(([id]) => id).sort();
    expect(misses).toEqual(allSettings().filter((s) => s.labelSource === 'generated').map((s) => s.id).sort());
    expect(misses.every((id) => id.startsWith('tweak:defines/Defines.'))).toBe(true);
  });

  for (const list of ['typed', ...CORE] as const) {
    it(`${list}: reached by every setting not on its allow-list, and the list only shrinks`, () => {
      const r = allowCheck(list, results[list]);
      const m = allowMessages(list);
      expect(r.unlisted, m.unlisted).toEqual([]);
      expect(r.stale, m.stale).toEqual([]);
    });

    it(`${list}: as many settings reach it, and miss it, as the counts say`, () => {
      const now = count(results[list]);
      if (UPDATING_COUNTS) writeCounts({ counts: { [list]: now } });
      expect(now, UPDATE_COUNTS).toEqual(readCounts().counts[list]);
    });
  }

});

/**
 * The Description (or ShortDescription) of each new kind but the civilization stays
 * typed. It is the item's identity, written from its `name` to its name columns (editorLayout.ts `nameColumns`), and
 * the title of every line about it. As a setting it would miss "What this mod does" (no line names its box: a rename
 * changes the title of the item’s lines instead) and, but for an era, the hint (its box has none), and the c and hHint
 * allow-lists are empty and may only shrink. A new civilization's name is a setting already: "Its words" names it.
 */
describe('the names of new items stay typed, for a reason that holds', () => {
  const names = allSettings().filter((s) => s.typed && s.owner === s.kind && s.kind !== 'tweak' && nameColumns(s.kind as NewKind).includes(s.column ?? ''));

  it('the rule excuses exactly the name column of every new kind but the civilization, the Great Work’s included, and each is still typed', () => {
    const excused = allSettings().filter(isOwnName);
    // Derived from the kinds, not from the settings: a kind added later is covered with no list to edit.
    const expected = COMPONENT_KINDS.filter((k) => k !== 'tweak' && k !== 'civilization').flatMap((k) => nameColumns(k as NewKind).map((col) => `${k}/${areaSpec(k as NewKind, 'new').table}.${col}`));
    expect(excused.map((s) => s.id).sort()).toEqual(expected.sort());
    expect(excused.map((s) => s.id)).toContain('greatWork/GreatWorks.Description');
    // A name that reaches the typed surfaces (a record and a key of its own) would no longer need the rule: it fails here.
    expect(excused.filter((s) => !s.typed || s.record !== undefined || s.fieldKeys.length > 0).map((s) => s.id)).toEqual([]);
    // The rule is the only excuse: no name is left on the typed allow-list.
    expect(allowedTyped().filter((id) => excused.some((s) => s.id === id))).toEqual([]);
  });

  it('are the name columns of every new kind but the civilization (20 settings, a city-state two)', () => {
    expect(names.map((s) => s.id).sort()).toEqual(
      [
        'belief/Beliefs.ShortDescription',
        'building/Buildings.Description',
        'cityState/MinorCivilizations.Description',
        'cityState/MinorCivilizations.ShortDescription',
        'concept/Concepts.Description',
        'era/Eras.Description',
        'gameSpeed/GameSpeeds.Description',
        'goodyHut/GoodyHuts.ChooseDescription',
        'greatWork/GreatWorks.Description',
        'handicap/HandicapInfos.Description',
        'improvement/Improvements.Description',
        'policy/Policies.Description',
        'process/Processes.Description',
        'project/Projects.Description',
        'promotion/UnitPromotions.Description',
        'religion/Religions.Description',
        'resource/Resources.Description',
        'technology/Technologies.Description',
        'unit/Units.Description',
        'unitCombat/UnitCombatInfos.Description',
        // A congress name's words are its NameKey.
        'victory/Victories.Description',
        'victoryAward/SmallAwards.Description',
        'resolution/Resolutions.Description',
        'leagueSession/LeagueSpecialSessions.Description',
        'leagueName/LeagueNames.NameKey',
        'leagueProject/LeagueProjects.Description',
        'leagueReward/LeagueProjectRewards.Description',
      ].sort()
    );
    // Typed, so measured on no surface: no record and no key of their own.
    for (const s of names) expect([s.record, s.fieldKeys], s.id).toEqual([undefined, []]);
  });

  it('a rename changes the titles of its lines, and no line names its box by the box’s words', () => {
    for (const s of names) {
      const box = layoutWords(s.kind as NewKind, 'new').name!;
      const base = ownerComponent(s.owner);
      const before = new Set(observe(base).lines);
      const c = structuredClone(base);
      c.name = 'Zqx Renamed';
      const changed = observe(c).lines.filter((l) => !before.has(l));
      expect(changed.some((l) => l.includes('Zqx Renamed')), s.id).toBe(true);
      expect(changed.some((l) => namesBy(l, box.label, [box.label])), `${s.id}: "${box.label}"`).toBe(false);
    }
  });

  it('all of their boxes but an era’s, a Great Work’s, a religion’s, an award’s and a congress name’s have no hint, so as settings they would grow the hint list too', () => {
    const noHint = [...new Set(names.map((s) => s.kind))].filter((k) => !layoutWords(k as NewKind, 'new').name?.hint).sort();
    expect(noHint).toEqual(['belief', 'building', 'cityState', 'gameSpeed', 'goodyHut', 'handicap', 'improvement', 'policy', 'process', 'project', 'promotion', 'resource', 'technology', 'unit', 'unitCombat', 'victory', 'resolution', 'leagueSession', 'leagueProject', 'leagueReward'].sort());
  });
});
