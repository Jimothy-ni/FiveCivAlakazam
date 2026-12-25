// @vitest-environment jsdom
/**
 * Every setting on the "Go to" surface (b2; the other surfaces are in
 * tests/surface-reach.test.ts, which says how the allow-list works).
 *
 * A problem's "Go to" switches to the tab whose `fields` hold the problem's
 * field (`tabHolding`) and focuses the control keyed by it in that tab's DOM
 * (`focusField`), each trying the key's candidates (`fieldCandidates`:
 * `personality.boldness` also stands for `personality`). So a setting is
 * reached when, for one of its keys (`Setting.fieldKeys`), the tab `tabHolding`
 * picks has, with every fold open, an element keyed by the key or a candidate
 * (`data-field` / `data-fields`). The visited tabs are tied to the editor's
 * declared tabs by id (the tab panel names the tab it shows).
 *
 * The real App is mounted once per kind and once per change area, with every
 * setting the model can write set (a problem is only ever about a setting that
 * has a value, and some boxes show only then: a policy's ideology tier). Each tab
 * is visited and every fold opened.
 *
 * A typed field the model does not know the key of is not measured. Today's
 * misses are the "b2" list of tests/fixtures/surface-reach-allow.json, which
 * may only shrink, and its counts are in surface-reach-counts.json. SEED_SURFACE_ALLOW=1 is for the
 * list's first creation only (it refuses a list with entries, and on CI).
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';
import React, { useEffect } from 'react';
import type * as UiModule from '../src/renderer/src/ui';
import type { TabSpec } from '../src/renderer/src/ui';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { newProject } from '../src/core/factory';
import { allSettings, type Setting } from '../src/core/settings';
import { fakeFiveCam, render, unmountAll } from './support/renderer';
import { forEachSection, openAllFolds, tick } from './support/editorSections';
import { fieldCandidates, tabHolding } from '../src/renderer/src/editors/shared/widgets';
import { SEEDING, UPDATE_COUNTS, UPDATING_COUNTS, allowCheck, allowMessages, ownerComponent, readCounts, seedAllow, setProbe, writeCounts } from './surface-reach-shared';

/** The tabs each editor declares, as `Tabs` receives them. */
const rec = vi.hoisted(() => ({ tabs: [] as { id: string; fields?: string[] | undefined }[][] }));
vi.mock('../src/renderer/src/ui', async (importOriginal) => {
  const orig = await importOriginal<typeof UiModule>();
  const Tabs = (p: Parameters<typeof orig.Tabs>[0]) => {
    if (p.tabs.some((t) => t.fields)) rec.tabs.push(p.tabs.map((t) => ({ id: t.id, fields: t.fields })));
    return React.createElement(orig.Tabs, p);
  };
  return { ...orig, Tabs };
});

function Open({ selection }: { selection: string }) {
  const { state, dispatch } = useAppState();
  const loaded = state.project !== null;
  useEffect(() => {
    if (loaded) dispatch({ type: 'select', selection });
  }, [loaded, selection, dispatch]);
  return null;
}

/** The keys of a tab's DOM: `exact`, those a control's holder carries (`data-field`); `folds`, those a fold or section names (`data-fields`). */
function keysIn(ed: Element): { exact: Set<string>; folds: Set<string> } {
  const exact = new Set<string>();
  const folds = new Set<string>();
  for (const el of Array.from(ed.querySelectorAll('[data-field], [data-fields]'))) {
    const one = el.getAttribute('data-field');
    if (one) exact.add(one);
    for (const k of (el.getAttribute('data-fields') ?? '').split(/\s+/)) if (k) folds.add(k);
  }
  return { exact, folds };
}

/** An owner's editor as walked: its tabs as declared (in order, with their `fields`), and each tab's DOM keys by tab id. */
interface Walked {
  owner: string;
  declared: TabSpec[];
  dom: Map<string, { exact: Set<string>; folds: Set<string> }>;
}

async function walk(settings: Setting[]): Promise<Walked> {
  await unmountAll();
  rec.tabs = [];
  const owner = settings[0]!.owner;
  const comp = ownerComponent(owner);
  for (const s of settings) setProbe(comp, s);
  const p = newProject('Probe', 'A', { typePrefix: 'PR' });
  p.components.push(comp);
  fakeFiveCam(p);
  const c = await render(React.createElement(StateProvider, null, React.createElement(App), React.createElement(Open, { selection: comp.id })));
  await tick();
  await tick();
  const dom = new Map<string, { exact: Set<string>; folds: Set<string> }>();
  await forEachSection(c, async (ed, id, i) => {
    await openAllFolds(ed);
    if (!id) throw new Error(`${owner}: tab ${i} shows no labelled panel`);
    dom.set(id, keysIn(ed));
  });
  // The tabs as the editor declared them last: the call holding every tab visited.
  const last = [...rec.tabs].reverse().find((tabs) => [...dom.keys()].every((id) => tabs.some((t) => t.id === id)));
  if (!last) throw new Error(`${owner}: no declared tab list holds the tabs shown (${[...dom.keys()].join(', ')})`);
  return { owner, declared: last.map((t) => ({ id: t.id, label: t.id, render: () => null, fields: t.fields })), dom };
}

/**
 * How "Go to" on a problem keyed `key` lands, as the app does it: the tab is the one the app's own `tabHolding` picks
 * from the declared tabs; in that tab's DOM, with every fold open, the control keyed by the key itself (`exact`), else
 * by one of its dotted parents (`parent`: a list's box per key), else only a fold or section that names it (`fold`:
 * focus lands on no control). `miss` when none.
 */
function landing(w: Walked, key: string): 'exact' | 'parent' | 'fold' | 'miss' {
  const tab = tabHolding(w.declared, key);
  const dom = tab === undefined ? undefined : w.dom.get(tab);
  if (!dom) return 'miss';
  if (dom.exact.has(key)) return 'exact';
  if (fieldCandidates(key).slice(1).some((k) => dom.exact.has(k))) return 'parent';
  return fieldCandidates(key).some((k) => dom.folds.has(k)) ? 'fold' : 'miss';
}

/** Whether "Go to" on a problem keyed `key` lands on a control (an exact or a parent key; a fold alone is not enough). */
function goesTo(w: Walked, key: string): boolean {
  const how = landing(w, key);
  return how === 'exact' || how === 'parent';
}

/**
 * Declared tab fields with no control keyed exactly by them on that tab, with why: a key a tab
 * declares that no control carries sends "Go to" to the wrong box or none. Every other declared field must be an
 * exact `data-field` of its tab.
 */
const NOT_EXACT: Readonly<Record<string, string>> = {
  'improvement/build/ext.buildWhileEmbarked':
    'Drawn only for an improvement built on water, or one that has it set (the only time a problem names it); a probe improvement is built on land.',
  'promotion/basics/row.noCopiedEffects':
    'Drawn only for a promotion based on one of the game’s: a probe promotion starts from nothing, so there is nothing to leave out.',
};

/** Declared fields of every walked editor with no exact control on their tab, as `<owner>/<tab>/<key>`. */
const notExact: string[] = [];

const results = new Map<string, boolean>();
let ms = 0;
let mounts = 0;

async function measure(): Promise<void> {
  const t0 = performance.now();
  const byOwner = new Map<string, Setting[]>();
  for (const s of allSettings()) if (s.fieldKeys.length > 0) byOwner.set(s.owner, [...(byOwner.get(s.owner) ?? []), s]);
  for (const settings of byOwner.values()) {
    const tabs = await walk(settings);
    mounts++;
    for (const s of settings) results.set(s.id, s.fieldKeys.some((k) => goesTo(tabs, k)));
    for (const t of tabs.declared) for (const k of t.fields ?? []) if (!tabs.dom.get(t.id)?.exact.has(k)) notExact.push(`${tabs.owner}/${t.id}/${k}`);
  }
  await unmountAll();
  ms = performance.now() - t0;
  if (SEEDING) seedAllow({ b2: [...results].filter(([, ok]) => !ok).map(([id]) => id) });
}

describe('every setting is reached by a problem’s "Go to"', () => {
  beforeAll(measure, 300_000);

  it('mounts every editor and measures every setting with a key', () => {
    expect(mounts).toBeGreaterThanOrEqual(35);
    expect(results.size).toBeGreaterThan(2000);
    expect(ms, 'one mount per kind and change area').toBeLessThan(60_000);
  });

  it('every field a tab declares is a control keyed exactly by it on that tab, or listed with why', () => {
    expect([...new Set(notExact)].filter((k) => !NOT_EXACT[k]).sort()).toEqual([]);
    expect(Object.keys(NOT_EXACT).filter((k) => !notExact.includes(k)), 'a listed field now has its control: delete it from NOT_EXACT').toEqual([]);
  });

  it('b2: reached by every setting not on its allow-list, and the list only shrinks', () => {
    const r = allowCheck('b2', results);
    const m = allowMessages('b2');
    expect(r.unlisted, m.unlisted).toEqual([]);
    expect(r.stale, m.stale).toEqual([]);
  });

  it('b2: as many settings reach it, and miss it, as the counts say', () => {
    const pass = [...results.values()].filter(Boolean).length;
    const now = { pass, miss: results.size - pass };
    if (UPDATING_COUNTS) writeCounts({ counts: { b2: now } });
    expect(now, UPDATE_COUNTS).toEqual(readCounts().counts.b2);
  });
});
