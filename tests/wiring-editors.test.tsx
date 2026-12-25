// @vitest-environment jsdom
/**
 * Every editor, walked whole: every component of every example project, one
 * component of every kind in the Add menu, and one tweak per tweak target is
 * opened in the real app; every tab is visited and every fold opened (lazy
 * folds included). Field and Select are wrapped so each field's
 * label, hint and key, and each picker's options, are recorded as they render.
 *
 * Checked over the walk:
 *  - every Type a picker offers exists in the game data (any Type or Name
 *    column of docs/reference/civ5db) or is one this project makes;
 *  - every hint a field is given says something;
 *  - no two fields in one editor share a label;
 *  - every start's `field` (src/core/starts.ts) is a label or field key of
 *    the editor of the kind it adds, and every start's kind is in the Add menu;
 *  - every control has a real accessible name: not empty, not "on", not only
 *    its "Keep (…)" placeholder, not a raw game Type; no choice shows a raw Type.
 */
import { isGameSound2d } from '../src/core/schema/gameSounds2d';
import { describe, it, expect, vi } from 'vitest';
import React, { useEffect } from 'react';
import { act } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type * as UiModule from '../src/renderer/src/ui';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { ADD_ENTRIES } from '../src/renderer/src/editors/registry';
import { STARTS } from '../src/core/starts';
import { mintedTypes } from '../src/core/ids';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import type { ModProject } from '../src/core/types';
import { click, fakeFiveCam, render, unmountAll } from './support/renderer';
import { sourceProjects, editorKey } from './support/issueWalk';
import { badlyNamedControls } from './support/accessibleName';
import { isNew, kindOf } from '../src/core/types';
import { KEYS } from '../src/core/schema/uiActions';

interface Seen {
  fields: { label: string; hint: unknown; hasHint: boolean; fieldKey: string | undefined }[];
  options: string[];
}
const seen = vi.hoisted(() => ({ current: { fields: [], options: [] } as Seen }));

vi.mock('../src/renderer/src/ui', async (importOriginal) => {
  const orig = await importOriginal<typeof UiModule>();
  const Field = (p: Parameters<typeof orig.Field>[0]) => {
    seen.current.fields.push({ label: p.label, hint: p.hint, hasHint: 'hint' in p && p.hint !== undefined, fieldKey: p.fieldKey });
    return React.createElement(orig.Field, p);
  };
  const Select = (p: Parameters<typeof orig.Select>[0]) => {
    for (const o of p.options ?? []) seen.current.options.push(o.value);
    for (const g of p.groups ?? []) for (const o of g.options) seen.current.options.push(o.value);
    return React.createElement(orig.Select, p);
  };
  return { ...orig, Field, Select };
});

/** Every value of every Type or Name column in the game database export. */
const BASE_TYPES = (() => {
  const dir = join(process.cwd(), 'docs/reference/civ5db');
  const out = new Set<string>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.csv'))) {
    const text = readFileSync(join(dir, f), 'utf8');
    const lines = text.split(/\r?\n/);
    const head = lines[0]!.split(',');
    // PediaType holds the game's Civilopedia sections (PEDIA_MELEE …), a list with no table of its own (the promotion's picker).
    // The era's city attack effect and win/loss sounds are lists the Eras table holds, with no table of their own (their pickers).
    // The building 3D-model picker offers the art tags Buildings.ArtDefineTag holds (DB_BUILDING_ART_TAGS, generated from it).
    // A leader's line is for a situation the game's rows name (Diplomacy_Responses.ResponseType), a list with no table of its own.
    // An encyclopedia page's section is one the game's pages name (Concepts.CivilopediaHeaderType), a list in the encyclopedia's script.
    // An end-of-game rank is known by its name's text key (HistoricRankings.HistoricLeader): the table has no Type.
    // A victory's end-screen speech is one the game's victories name (Victories.Audio), likewise.
    // An improvement's and a resource's “Looks like” offer the models those tables hold.
    const cols = head
      .map((h, i) =>
        /^(Type|Name|PediaType|CityBombardEffectTag|AudioUnitVictoryScript|AudioUnitDefeatScript)$/.test(h.replace(/"/g, '')) || (['Buildings.csv', 'Improvements.csv', 'Resources.csv'].includes(f) && h === 'ArtDefineTag') || (f === 'Diplomacy_Responses.csv' && h === 'ResponseType') || (f === 'Concepts.csv' && h === 'CivilopediaHeaderType') || (f === 'HistoricRankings.csv' && h === 'HistoricLeader') || (f === 'Victories.csv' && h === 'Audio') ? i : -1
      )
      .filter((i) => i >= 0);
    if (cols.length === 0) continue;
    for (const line of lines.slice(1)) {
      // Type and Name values never hold commas or quotes, so a plain split finds them.
      const cells = line.split(',');
      for (const i of cols) if (cells[i]) out.add(cells[i]!.replace(/"/g, ''));
    }
  }
  // The keyboard keys the game knows are a list in its code, not a table (CvHotKeyInfo::GetHotKeyInt, CvInfos.cpp 168-290).
  for (const k of KEYS) out.add(k.value);
  return out;
})();

const TYPE_LIKE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;

function Open({ selection }: { selection: string }) {
  const { state, dispatch } = useAppState();
  const loaded = state.project !== null;
  useEffect(() => {
    if (loaded) dispatch({ type: 'select', selection });
  }, [loaded, selection, dispatch]);
  return null;
}

const tick = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

/** Open every fold under `root`, again until none is left closed (a fold may hold folds). */
async function openAllFolds(root: Element) {
  for (let round = 0; round < 6; round++) {
    const closed = Array.from(root.querySelectorAll('details')).filter((d) => !d.open);
    if (closed.length === 0) return;
    await act(async () => {
      for (const d of closed) {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      }
    });
    await tick();
  }
}

interface EditorWalk {
  editor: string;
  name: string;
  fields: Seen['fields'];
  options: string[];
  domKeys: Set<string>;
  legends: Set<string>;
  /** The editor's heading, and how many tabs it has. */
  heading: string;
  tabs: number;
  /** Controls without a real accessible name, as found on each tab. */
  badNames: Set<string>;
}

/** Mount the app on `project`, open component `id`, visit every tab with every fold open. */
async function walkEditor(project: ModProject, id: string, editor: string, name: string): Promise<EditorWalk> {
  await unmountAll();
  seen.current = { fields: [], options: [] };
  fakeFiveCam(project);
  const c = await render(React.createElement(StateProvider, null, React.createElement(App), React.createElement(Open, { selection: id })));
  await tick();
  await tick();
  const domKeys = new Set<string>();
  const legends = new Set<string>();
  const badNames = new Set<string>();
  const collect = () => {
    const ed = c.querySelector('.editor');
    if (!ed) return;
    for (const b of badlyNamedControls(ed)) badNames.add(b);
    for (const el of Array.from(ed.querySelectorAll('[data-field]'))) domKeys.add(el.getAttribute('data-field')!);
    for (const el of Array.from(ed.querySelectorAll('legend, summary'))) legends.add(el.textContent!.trim());
  };
  await openAllFolds(c);
  collect();
  const tabs = Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
  for (let i = 0; i < tabs.length; i++) {
    const tab = Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'))[i]!;
    await click(tab);
    await tick();
    await openAllFolds(c.querySelector('.editor')!);
    collect();
  }
  const heading = c.querySelector('.editor h1')?.textContent?.trim() ?? '';
  // The side list and top bar, once per editor (the Show game names switch, the Add menu).
  for (const b of badlyNamedControls(c.querySelector('.fc-side') ?? c)) badNames.add(`side list: ${b}`);
  return { editor, name, fields: seen.current.fields, options: seen.current.options, domKeys, legends, heading, tabs: tabs.length, badNames };
}

/** Every component of every source project (examples, starters, tweak targets), walked once per project. */
async function walkAll(): Promise<{ walks: EditorWalk[]; projectTypes: Set<string> }> {
  const walks: EditorWalk[] = [];
  const projectTypes = new Set<string>();
  for (const { project } of sourceProjects()) {
    const prefix = normalizeTypePrefix(project.properties.typePrefix);
    for (const c of project.components) for (const m of mintedTypes(c, prefix)) projectTypes.add(m.type);
    // A class column (a free building, an ability's free unit) also offers this mod's unique items by the class they
    // have while everyone's: the game gets their base's while they are unique (core/itemView.ts classAsWritten).
    for (const c of project.components) {
      if (isNew(c, 'unit')) projectTypes.add(componentTypeName('unitClass', c, prefix));
      if (isNew(c, 'building')) projectTypes.add(componentTypeName('buildingClass', c, prefix));
    }
    walks.push(await walkEditor(project, 'properties', 'properties', `${project.properties.name}: Mod properties`));
    for (const c of project.components) {
      walks.push(await walkEditor(project, c.id, editorKey({ component: c } as Parameters<typeof editorKey>[0]), `${project.properties.name}: ${kindOf(c)} "${c.name}"`));
    }
  }
  return { walks, projectTypes };
}

describe('every editor, walked whole', () => {
  let result: Awaited<ReturnType<typeof walkAll>>;

  it('walks every component of every source project', async () => {
    result = await walkAll();
    const editors = new Set(result.walks.map((w) => w.editor));
    for (const e of ADD_ENTRIES.map((a) => a.kind)) expect([...editors].some((x) => x === e || x.startsWith(`${e}:`)), e).toBe(true);
    expect(result.walks.length).toBeGreaterThan(40);
    // Every component opened an editor of its own, with at least one field.
    for (const w of result.walks) {
      expect(w.heading, w.name).not.toBe('');
      expect(w.fields.length, w.name).toBeGreaterThan(0);
    }
    expect(result.walks.reduce((n, w) => n + w.fields.length, 0)).toBeGreaterThan(1000);
  }, 600_000);

  it('every Type a picker offers is in the game data or this project', () => {
    const missing = new Set<string>();
    let checked = 0;
    for (const w of result.walks) {
      for (const v of new Set(w.options)) {
        if (!TYPE_LIKE.test(v)) continue;
        checked++;
        if (!BASE_TYPES.has(v) && !isGameSound2d(v) && !result.projectTypes.has(v)) missing.add(`${w.editor}: ${v}`);
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect([...missing]).toEqual([]);
  });

  it('every hint a field is given says something', () => {
    const blank = new Set<string>();
    for (const w of result.walks) {
      for (const f of w.fields) {
        if (f.hasHint && typeof f.hint === 'string' && (!f.hint.trim() || /^undefined\b/.test(f.hint))) blank.add(`${w.editor}: ${f.label}`);
      }
    }
    expect([...blank]).toEqual([]);
  });

  it('no two fields in one editor share a label', () => {
    const clashes = new Set<string>();
    for (const w of result.walks) {
      const byLabel = new Map<string, Set<string>>();
      for (const f of w.fields) {
        const keys = byLabel.get(f.label) ?? byLabel.set(f.label, new Set()).get(f.label)!;
        keys.add(f.fieldKey ?? '(no key)');
      }
      for (const [label, keys] of byLabel) if (keys.size > 1) clashes.add(`${w.editor}: "${label}" on ${[...keys].join(', ')}`);
    }
    expect([...clashes]).toEqual([]);
  });

  it("every start's field is a label or field key in the editor of its kind, and its kind is in the Add menu", () => {
    const addKinds = new Set(ADD_ENTRIES.map((a) => a.kind));
    const bad: string[] = [];
    for (const r of STARTS) {
      if (!addKinds.has(r.kind)) bad.push(`${r.id}: kind ${r.kind} is not in the Add menu`);
      const walks = result.walks.filter((w) => w.editor === r.kind || w.editor.startsWith(`${r.kind}:`));
      const names = new Set<string>();
      for (const w of walks) {
        for (const f of w.fields) {
          names.add(f.label);
          if (f.fieldKey) names.add(f.fieldKey);
        }
        for (const k of w.domKeys) names.add(k);
        for (const l of w.legends) names.add(l);
      }
      if (!names.has(r.field)) bad.push(`${r.id}: "${r.field}" is not a label or field key in the ${r.kind} editor`);
    }
    expect(bad).toEqual([]);
  });

  it('every control has a real accessible name, and no choice shows a raw game Type', () => {
    const bad = new Set<string>();
    for (const w of result.walks) for (const b of w.badNames) bad.add(`${w.editor}: ${b}`);
    expect([...bad]).toEqual([]);
  });
});
