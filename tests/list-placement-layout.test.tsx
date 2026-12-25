// @vitest-environment jsdom
/**
 * Where every list is, in every editor: the layout
 * beginners know must not move while the lists are moved to one list field
 * and their placement to data.
 *
 * The real App is mounted once per kind and once per change area, with every
 * setting the model can write set (as tests/surface-reach-goto.test.tsx does,
 * so lists shown only when they hold rows are shown). Each tab is visited and
 * every fold opened. For every list setting (a child table, or the typed field
 * that edits one), each element keyed by one of its keys (`data-field`) is
 * placed: its tab, and the folds and "What it keeps" sections around it. The
 * record is per tab, in the order the lists come on the page, and is compared
 * with tests/baselines/list-placement.json.
 *
 * A deliberate move is made by rewriting the baseline (UPDATE_BASELINES=1,
 * refused on CI).
 */

import { beforeAll, describe, expect, it } from 'vitest';
import React, { useEffect } from 'react';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { newProject } from '../src/core/factory';
import { allSettings, type Setting } from '../src/core/settings';
import { fakeFiveCam, render, unmountAll } from './support/renderer';
import { forEachSection, openAllFolds, tick } from './support/editorSections';
import { ownerComponent, setProbe } from './surface-reach-shared';
import { KEEPS_KINDS, listPlace, listPlaces, placeKey } from '../src/core/schema/listPlacement';
import { allChildTableSpecs } from '../src/core/schema/childTables';
import { accessibleName } from './support/accessibleName';

const BASELINE = join(__dirname, 'baselines/list-placement.json');
const UPDATE = process.env.UPDATE_BASELINES === '1';

function Open({ selection }: { selection: string }) {
  const { state, dispatch } = useAppState();
  const loaded = state.project !== null;
  useEffect(() => {
    if (loaded) dispatch({ type: 'select', selection });
  }, [loaded, selection, dispatch]);
  return null;
}

/** A fold's words without its counts ("What it keeps from Market (7)" → "What it keeps from Market"). */
function foldWords(d: Element): string {
  const summary = d.querySelector(':scope > summary');
  const own = Array.from(summary?.childNodes ?? [])
    .filter((n) => n.nodeType === 3)
    .map((n) => n.textContent ?? '')
    .join('');
  return own.replace(/\s*\(\d+\)\s*$/, '').trim();
}

/** The folds and "What it keeps" sections around an element, outermost first. */
function pathOf(el: Element, ed: Element): string {
  const parts: string[] = [];
  for (let p = el.parentElement; p && p !== ed; p = p.parentElement) {
    if (p.tagName === 'DETAILS') parts.unshift(foldWords(p));
    else if (p.classList.contains('fc-keeps')) parts.unshift('[what it keeps]');
  }
  return parts.join(' > ');
}

/** Per tab, the lists in page order, each as `<setting list> @ <folds>`. */
type Layout = Record<string, string[]>;

/** Every key on the page (`data-field`), with the places it is at (`<tab> @ <folds>`). */
type Keys = Map<string, Set<string>>;

/** What the walk found wrong on a page: a list with no control (PlacedLists' fallback), two controls of one tab with the same name. */
const missingSlots: string[] = [];
const sameNames: string[] = [];

async function walk(settings: Setting[]): Promise<{ layout: Layout; keys: Keys }> {
  await unmountAll();
  const comp = ownerComponent(settings[0]!.owner);
  for (const s of settings) setProbe(comp, s);
  const p = newProject('Probe', 'A', { typePrefix: 'PR' });
  p.components.push(comp);
  fakeFiveCam(p);
  const c = await render(React.createElement(StateProvider, null, React.createElement(App), React.createElement(Open, { selection: comp.id })));
  await tick();
  await tick();
  const lists = settings.filter((s) => s.control === 'list');
  const out: Layout = {};
  const keys: Keys = new Map();
  await forEachSection(c, async (ed, shown, i) => {
    await openAllFolds(ed);
    const id = shown ?? `#${i}`;
    // Every element keyed by a list's key, in page order.
    const found: { el: Element; what: string }[] = [];
    for (const s of lists) {
      for (const key of s.fieldKeys) {
        for (const el of Array.from(ed.querySelectorAll(`[data-field="${key.replace(/["\\]/g, '\\$&')}"]`))) found.push({ el, what: s.list ?? s.table });
      }
    }
    found.sort((a, b) => (a.el === b.el ? 0 : a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const seen: string[] = [];
    for (const f of found) {
      const entry = `${f.what} @ ${pathOf(f.el, ed)}`;
      if (!seen.includes(entry)) seen.push(entry);
    }
    if (seen.length) out[id] = seen;
    for (const el of Array.from(ed.querySelectorAll('.fc-missing-slot'))) missingSlots.push(`${settings[0]!.owner} › ${id}: ${el.textContent}`);
    // Every control of a list field (its kept rows' buttons, its row boxes, Add) has a name no other control of the tab has.
    const names = new Map<string, number>();
    for (const el of Array.from(ed.querySelectorAll<HTMLElement>('[data-child-table] button:not(.rj-help), [data-child-table] input, [data-child-table] select, .fc-game-rows button:not(.rj-help)'))) {
      const n = accessibleName(el);
      names.set(n, (names.get(n) ?? 0) + 1);
    }
    for (const [n, k] of names) if (k > 1) sameNames.push(`${settings[0]!.owner} › ${id}: "${n}" ×${k}`);
    for (const el of Array.from(ed.querySelectorAll('[data-field]'))) {
      const key = el.getAttribute('data-field')!;
      if (!keys.has(key)) keys.set(key, new Set());
      keys.get(key)!.add(`${id} @ ${pathOf(el, ed)}`);
    }
  });
  return { layout: out, keys };
}

const walked = new Map<string, { layout: Layout; keys: Keys }>();

beforeAll(async () => {
  const byOwner = new Map<string, Setting[]>();
  for (const s of allSettings()) if (s.fieldKeys.length > 0) byOwner.set(s.owner, [...(byOwner.get(s.owner) ?? []), s]);
  for (const [owner, settings] of [...byOwner].sort(([a], [b]) => a.localeCompare(b))) {
    if (!settings.some((s) => s.control === 'list')) continue;
    walked.set(owner, await walk(settings));
  }
  await unmountAll();
}, 300_000);

/**
 * Lists the page shows only sometimes, so the probe does not find them: the kinds of land a new civilization prefers
 * or avoids show once that start bias is chosen (the probe cannot set those typed fields; while they are not shown,
 * "Go to" lands on the start bias choice, which names them in its `data-fields`).
 */
const SOMETIMES = new Set<string>(['civilization/Civilization_Start_Region_Priority', 'civilization/Civilization_Start_Region_Avoid']);

describe('every list stays where beginners know it', () => {
  it('each list is on the same tab, in the same folds and order as the baseline', () => {
    const now = Object.fromEntries([...walked].map(([owner, w]) => [owner, w.layout]));
    if (UPDATE) {
      if (process.env.CI) throw new Error('UPDATE_BASELINES is refused on CI.');
      writeFileSync(BASELINE, `${JSON.stringify(now, null, 1)}\n`);
    }
    expect(existsSync(BASELINE), 'run once with UPDATE_BASELINES=1 to write the baseline').toBe(true);
    const before = JSON.parse(readFileSync(BASELINE, 'utf8')) as Record<string, Layout>;
    expect(now).toEqual(before);
  });

  it('the placement data says where each list is drawn: its tab, in its fold', () => {
    const wrong: string[] = [];
    for (const [owner, w] of walked) {
      const [mode, area] = owner.startsWith('tweak:') ? (['change', owner.slice('tweak:'.length)] as const) : (['new', owner] as const);
      for (const p of listPlaces(area, mode)) {
        const key = placeKey(p);
        if (SOMETIMES.has(`${owner}/${p.table}`)) continue;
        const at = [...(w.keys.get(key) ?? [])];
        const ok = at.some((x) => x.startsWith(`${p.tab} @ `) && (!p.fold || x.slice(`${p.tab} @ `.length).split(' > ').includes(p.fold)));
        if (!ok) wrong.push(`${owner}/${p.table} (${key}): placed ${p.tab}${p.fold ? ` > ${p.fold}` : ''}, drawn at ${at.join('; ') || 'nowhere'}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('every list placed with a control of the editor\'s own gets that control (no "No control for" fallback)', () => {
    expect(missingSlots).toEqual([]);
  });

  it('no two controls of the lists on one tab share a name', () => {
    expect(sameNames).toEqual([]);
  });

  it('every list says what its "Add" adds, in its own words (no words made from the key)', () => {
    expect(allChildTableSpecs().filter((s) => !s.add).map((s) => s.table)).toEqual([]);
  });

  it('every list a new item of a kind writes is placed, or kept in "What it keeps"', () => {
    const missing: string[] = [];
    for (const spec of allChildTableSpecs()) {
      for (const kind of spec.kinds) {
        if (kind === 'tweak') continue;
        if (listPlace(kind, 'new', spec.table) || KEEPS_KINDS.includes(kind)) continue;
        missing.push(`${kind}/${spec.table}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
