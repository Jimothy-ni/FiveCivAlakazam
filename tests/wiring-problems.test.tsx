// @vitest-environment jsdom
/**
 * Problems lead to their fields, for every problem the walk can reach
 * (tests/support/issueWalk.ts: the examples, every starter and tweak target,
 * each field mutated to bad values, every column of each table).
 *
 * For each distinct (editor, field) pair, the real app is mounted on the
 * project that raised it, the component is opened, and the problem's "Go to"
 * is pressed: it must exist (a tab's `fields`, or the page, holds the field)
 * and must put focus inside the element keyed by the field or one of its
 * candidates (`fieldCandidates`). Problems that name no field are listed and
 * must be ones with no control to lead to.
 */
import { describe, it, expect } from 'vitest';
import React, { useEffect } from 'react';
import { act } from 'react';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { fieldCandidates } from '../src/renderer/src/editors/shared/widgets';
import { withoutGameNames } from '../src/renderer/src/gameNames';
import { withMinus } from '../src/core/format';
import { hintParts } from '../src/core/hintParts';
import { click, fakeFiveCam, render, unmountAll } from './support/renderer';
import { newProject, newUnit } from '../src/core/factory';
import { editorKey, issuesOf, messageShape, rawCodesOf, walkIssues, withoutName, type FoundIssue, type Variant } from './support/issueWalk';

const walk = walkIssues();

/**
 * Problems with no field, by the reason no control can hold them. Every
 * fieldless problem the walk finds must match one of these.
 */
const NO_CONTROL: [RegExp, string][] = [
  [/^new eras are appended after the X/, 'a note about every new era; nothing in the editor changes it'],
  [/^X mod has no parts yet/, 'about the project as a whole; the fix is to add a component'],
  [/^this change does nothing yet/, 'about the tweak as a whole; any of its values fixes it'],
  [/^it holds settings (?:it cannot change|an? [a-z -]+ does not have)/, 'rows of a table no control shows (a hand edit or another version); they are not written'],
  [/^something in it could not be written/, 'a value of the wrong kind held in memory (no load lets one in): the whole item, no one box'],
  [/^(?:The|X) mod’s files could not be made/, 'the generator stopped (a value of the wrong kind held in memory): the whole mod, no one box'],
  [/^it holds new words for a text an? [a-z -]+ does not have here/, 'words for a text column no box shows (a hand edit or another version); they are not written'],
];

/** Open `selection` once the project has loaded. */
function Open({ selection }: { selection: string }) {
  const { state, dispatch } = useAppState();
  const loaded = state.project !== null;
  useEffect(() => {
    if (loaded) dispatch({ type: 'select', selection });
  }, [loaded, selection, dispatch]);
  return null;
}

async function mountOn(variant: Variant, selection: string): Promise<HTMLElement> {
  await unmountAll();
  fakeFiveCam(variant.project);
  const c = await render(React.createElement(StateProvider, null, React.createElement(App), React.createElement(Open, { selection })));
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return c;
}

const focusedKey = () => {
  const keys: string[] = [];
  for (let el = document.activeElement?.closest('[data-field]'); el; el = el.parentElement?.closest('[data-field]') ?? null) keys.push(el.getAttribute('data-field')!);
  return keys;
};

/** Press Go to and wait (a few short ticks) for focus to land in the field. */
async function goTo(li: Element, field: string): Promise<string[]> {
  const button = Array.from(li.querySelectorAll('button')).find((b) => /^Go to( |$)/.test(b.textContent ?? ''))!;
  await act(async () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
  });
  await click(button);
  const want = fieldCandidates(field);
  for (let i = 0; i < 30; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    const keys = focusedKey();
    if (keys.some((k) => want.includes(k))) return keys;
  }
  return focusedKey();
}

/** Where the app lists a problem (analysis.tsx): its page, its item, or the mod's own page. */
const placeOf = (i: { page?: string | undefined; componentId: string | null }): string => i.page ?? i.componentId ?? 'properties';

/** Group the fielded issues by the variant and selection that raised them, fewest mounts first covering most. */
function mounts(): { variant: Variant; selection: string; issues: FoundIssue[] }[] {
  const byMount = new Map<string, { variant: Variant; selection: string; issues: FoundIssue[] }>();
  for (const f of walk.withField.values()) {
    // Shown in place, with its own buttons, instead of in the problem list (widgets.tsx SHOWN_IN_PLACE).
    if (f.issue.code === 'prefix-changed') continue;
    const selection = placeOf(f.issue);
    const key = `${f.variant.label}\u0000${selection}`;
    const m = byMount.get(key) ?? byMount.set(key, { variant: f.variant, selection, issues: [] }).get(key)!;
    m.issues.push(f);
  }
  return [...byMount.values()].sort((a, b) => b.issues.length - a.issues.length);
}

describe('problems lead to their fields', () => {
  it('the walk reaches problems with and without fields', () => {
    expect(walk.variants).toBeGreaterThan(10000);
    expect(walk.withField.size).toBeGreaterThan(1000);
    // Every editor kind, and the mod itself, raises at least one problem with a field.
    const editors = new Set([...walk.withField.values()].map(editorKey));
    for (const e of ['properties', 'civilization', 'unit', 'building', 'improvement', 'resource', 'technology', 'era', 'promotion', 'policy', 'belief', 'gameSpeed', 'handicap', 'project', 'cityState']) {
      expect(editors, e).toContain(e);
    }
  });

  it('no message names a game code the user never typed, outside "(Modders: …)" (beginner words)', () => {
    // The beginner-words scan's rule (tests/beginner-words.test.tsx RAW_TYPE) over every message of the walk: a code is
    // allowed quoted, for modders, or when the project holds it (typed, picked, or left by a hand edit).
    // The guard catches a code made up from a name, and allows one the project holds or a modders' aside names.
    const held = [...walk.withField.values()][0]!.variant.project;
    expect(rawCodesOf('“Vanguard” would be known to the game as UNIT_VANGUARD_ZZ.', held)).toEqual(['UNIT_VANGUARD_ZZ']);
    expect(rawCodesOf('“Vanguard” would have the same game name (Modders: UNIT_VANGUARD_ZZ).', held)).toEqual([]);
    // Whole codes only, and only where the user puts values: a code inside a longer one, or in a name the app made up
    // and froze (dbName), is not held.
    const own = newProject('P', 'D');
    const unit = newUnit('Vanguard');
    unit.dbName = 'VANGUARD_ZZ';
    unit.columns = { ...unit.columns, Description: 'UNIT_VANGUARD_ZZ_LONGER' };
    own.components.push(unit);
    expect(rawCodesOf('It is UNIT_VANGUARD_ZZ.', own)).toEqual(['UNIT_VANGUARD_ZZ']);
    expect(rawCodesOf('It is VANGUARD_ZZ.', own)).toEqual(['VANGUARD_ZZ']);
    expect(rawCodesOf('It is UNIT_VANGUARD_ZZ_LONGER.', own)).toEqual([]);
    // A key the user put there is held too (a hand-edited image place).
    unit.assets = { ...unit.assets, BOGUS_PLACE: 'x' } as never;
    expect(rawCodesOf('It holds BOGUS_PLACE.', own)).toEqual([]);
    const found = [...walk.rawCodes.values()].map((f) => `${rawCodesOf(f.issue.message, f.variant.project).join(', ')} :: ${f.issue.message.slice(0, 200)}  [${f.variant.label}]`);
    expect(found).toEqual([]);
  });

  it('no problem names the game’s code: its files and classes belong in a comment beside the check', () => {
    expect([...walk.codeNames.values()].map((f) => f.issue.message)).toEqual([]);
  });

  it('a problem names a field unless no control could hold it', () => {
    const unexplained = [...walk.withoutField.values()]
      .map((f) => messageShape(withoutName(f.issue.message, f.component)))
      .filter((shape) => !NO_CONTROL.some(([re]) => re.test(shape)));
    expect([...new Set(unexplained)]).toEqual([]);
  });

  it("every problem's Go to opens its tab and focuses its field", async () => {
    const failures: string[] = [];
    let pressed = 0;
    for (const m of mounts()) {
      const c = await mountOn(m.variant, m.selection);
      // Problems whose words read the same (nine slots of one list, each set to the same wrong value) are listed in
      // order: the n-th such problem is the n-th such line. Counted among all the variant's problems of this item, not
      // only those kept for this mount (the walk keeps one per editor and field, and may have kept a sibling from an
      // earlier variant, which this editor still lists).
      const all = issuesOf(m.variant.project).filter((i) => placeOf(i) === m.selection);
      for (const f of m.issues) {
        const field = f.issue.field!;
        const where = `${editorKey(f)} ${field} (${m.variant.label}): ${f.issue.message.slice(0, 120)}`;
        const words = withoutGameNames(f.issue.message);
        const same = all.filter((i) => withoutGameNames(i.message) === words);
        const nth = Math.max(0, same.findIndex((i) => i.field === field && i.row === f.issue.row && i.severity === f.issue.severity));
        // Maps and media says its files' problems in lines of its own, above the files.
        const li = Array.from(c.querySelectorAll(m.selection === 'page:media' ? 'p.rj-notice, p.fc-note' : '.editor .fc-problems li')).filter((x) => x.textContent?.includes(withMinus(hintParts(words).stays)))[nth];
        if (!li) {
          failures.push(`not listed in the editor: ${where}`);
          continue;
        }
        if (!Array.from(li.querySelectorAll('button')).some((b) => /^Go to( |$)/.test(b.textContent ?? ''))) {
          failures.push(`no Go to: ${where}`);
          continue;
        }
        pressed++;
        const keys = await goTo(li, field);
        if (!keys.some((k) => fieldCandidates(field).includes(k))) failures.push(`focus went to [${keys.join(' < ')}]: ${where}`);
      }
    }
    if (process.env.WIRING_DUMP) (await import('node:fs')).writeFileSync(process.env.WIRING_DUMP, failures.join('\n'));
    expect(failures.length, failures.slice(0, 40).join('\n')).toBe(0);
    expect(pressed).toBe([...walk.withField.values()].filter((f) => f.issue.code !== 'prefix-changed').length);
  }, 900_000);
});
