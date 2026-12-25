// @vitest-environment jsdom
/**
 * The placed layout of every editor (src/core/schema/editorLayout.ts) against the area specs and the
 * shell's hooks: every area has a layout; every text and image the area spec says it holds has exactly one box, and no
 * box is placed for one it lacks; every hook a layout names is registered; every list the placement puts on a tab is
 * on a tab the editor has. The page as drawn is in
 * tests/list-placement-layout.test.tsx.
 */

import { describe, expect, it } from 'vitest';
import { allSlots, areaLayout, boxKey, slotFields, walkSlots, type Slot } from '../src/core/schema/editorLayout';
import { areaSpec } from '../src/core/schema/areas';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { TABLE_FIELDS } from '../src/core/schema/tableFields';
import { COMPONENT_KINDS } from '../src/core/registry';
import { HOOKS } from '../src/renderer/src/editors/hooks';
import type { NewKind, TweakTarget } from '../src/core/types';

const NEW = COMPONENT_KINDS.filter((k) => k !== 'tweak') as NewKind[];
const AREAS: [NewKind | TweakTarget, 'new' | 'change'][] = [...NEW.map((k) => [k, 'new'] as [NewKind, 'new']), ...TWEAK_TARGETS.map((t) => [t.target, 'change'] as [TweakTarget, 'change'])];

describe('editor layouts', () => {
  it('every kind and change area has one', () => {
    for (const [area, mode] of AREAS) expect(areaLayout(area, mode), `${mode} ${area}`).toBeDefined();
  });

  it('places a box for every text and image its area spec holds, once, and none for one it lacks', () => {
    for (const [area, mode] of AREAS) {
      const layout = areaLayout(area, mode)!;
      const spec = areaSpec(area, mode === 'new' ? 'new' : 'existing');
      const slots = allSlots(layout);
      const texts = slots.flatMap((s) => (s.t === 'text' && !s.of ? [s.column] : []));
      const images = slots.flatMap((s) => (s.t === 'image' && !s.of ? [s.place] : []));
      expect([...texts].sort(), `${mode} ${area} texts`).toEqual(spec.texts.map((t) => t.column).sort());
      // An influence level's own bar is placed in the fold of each side; only the side the level fills is drawn
      // (tableFields.ts groupFolds), so it is shown once. A Great Work's picture is placed for a painting, which must have
      // one, and for a writing or music, which may; one of the two is drawn. No other picture is placed twice.
      const twice = images.filter((p, i) => images.indexOf(p) !== i);
      expect(twice, `${mode} ${area} images placed twice`).toEqual(area === 'cityStateStatus' && mode === 'change' ? ['statusBar'] : area === 'greatWork' ? ['image'] : []);
      expect([...new Set(images)].sort(), `${mode} ${area} images`).toEqual(spec.assets.map((a) => a.place).sort());
      // Each text box and image picker is keyed by what it edits ("Go to" finds it by the key): texts.<column>, assets.<place>.
      for (const t of spec.texts) expect(slots.find((s) => s.t === 'text' && !s.of && s.column === t.column && boxKey(s) === `texts.${t.column}`), `${area} ${t.column}`).toBeDefined();
      for (const a of spec.assets) expect(slots.find((s) => s.t === 'image' && !s.of && s.place === a.place && boxKey(s) === `assets.${a.place}`), `${area} image ${a.place}`).toBeDefined();
    }
  });

  it('names only hooks the shell has, and groups its table has', () => {
    for (const [area, mode] of AREAS) {
      const layout = areaLayout(area, mode)!;
      const ids = allSlots(layout).flatMap((s) => [
        ...(s.t === 'hook' ? [s.id] : []),
        ...(s.t === 'when' ? [s.hook] : []),
        ...(s.t === 'details' ? [s.open] : []),
        ...(s.t === 'box' && s.with ? [s.with] : []),
        ...(s.t === 'keeps' && s.with ? [s.with] : []),
        ...(s.t === 'basedOn' && s.choices ? [s.choices] : []),
        ...(s.t === 'lists' ? Object.values(s.hooks ?? {}) : []),
        ...(s.t === 'folds' ? Object.values(s.hooks ?? {}) : []),
      ]);
      if ('hook' in layout.intro) ids.push(layout.intro.hook);
      if (layout.before) ids.push(layout.before);
      for (const id of ids) expect(HOOKS[id], `${mode} ${area}: hook ${id}`).toBeDefined();
      const groups = new Set((TABLE_FIELDS[layout.table ?? '']?.groups ?? []).map((g) => g.id));
      for (const s of allSlots(layout)) {
        if (s.t === 'group') expect(groups.has(s.id), `${area}: group ${s.id}`).toBe(true);
        if (s.t === 'folds') for (const g of s.groups) expect(groups.has(g), `${area}: group ${g}`).toBe(true);
      }
    }
  });

  it('puts every placed list on a tab the editor has, and its keys on that tab', () => {
    for (const [area, mode] of AREAS) {
      const layout = areaLayout(area, mode)!;
      const tabs = new Set(layout.tabs.map((t) => t.id));
      const goalTabs = new Set((TABLE_FIELDS[layout.table ?? '']?.tabs ?? []).map((t) => t.id));
      for (const p of areaSpec(area, mode === 'new' ? 'new' : 'existing').lists) expect(tabs.has(p.tab) || goalTabs.has(p.tab), `${mode} ${area}: ${p.table} on ${p.tab}`).toBe(true);
      // A list placed on a tab the layout writes is one of that tab's keys ("Go to" opens it there), unless a hook draws the tab.
      for (const t of layout.tabs) {
        const keys = slotFields(layout, t.slots);
        const byHook = t.slots.some((s) => s.t === 'hook');
        for (const p of areaSpec(area, mode === 'new' ? 'new' : 'existing').lists.filter((x) => x.tab === t.id && !x.hidden))
          if (!byHook) expect(keys, `${mode} ${area}: ${p.table} on ${t.id}`).toContain(p.own ?? p.table);
      }
    }
  });

  it('walks every slot, containers included, so a hook named by a `when` or `details` slot is checked', () => {
    const slots: Slot[] = [
      { t: 'when', hook: 'misspelt.when', slots: [{ t: 'heading', text: 'A' }] },
      { t: 'details', title: 'More', open: 'misspelt.open', slots: [{ t: 'row', slots: [{ t: 'hook', id: 'inner' }] }] },
    ];
    expect(walkSlots(slots).map((s) => s.t)).toEqual(['when', 'heading', 'details', 'row', 'hook']);
    // The building's wonder text and the civilization's "More pictures" are reached and registered.
    const named = (area: 'building' | 'civilization') => allSlots(areaLayout(area, 'new')!).flatMap((s) => (s.t === 'when' ? [s.hook] : s.t === 'details' ? [s.open] : []));
    expect(named('building')).toEqual(['building.wonderText', 'building.wonderPicture']);
    expect(named('civilization')).toEqual(['civilization.morePictures']);
    for (const id of [...named('building'), ...named('civilization')]) expect(HOOKS[id]).toBeDefined();
  });
});
