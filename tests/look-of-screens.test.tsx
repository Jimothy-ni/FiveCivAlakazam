// @vitest-environment jsdom
/** How the screens lead the eye: what is chosen is in view, headings and values are told apart, every box has its name in sight. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { civilizationStart, newProject, newTechnology, newTweak, newUnit } from '../src/core/factory';
import type { TweakComponent, TweakTarget } from '../src/core/types';
import { CHANGE_AREAS, CREATE_CHOICES } from '../src/renderer/src/addChoices';
import { showChosen } from '../src/renderer/src/chosenInView';
import { HOLDS_CHANGE, HOLDS_CREATE } from '../src/renderer/src/StartPanel';
import '../src/renderer/src/tipKeep';
import { editorTabs, field, mountOn } from './support/clonedEditor';
import { click, mountApp, openFoldsAround, unmountAll, wait } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);
const change = (area: TweakTarget, existing: string): TweakComponent => ({ ...newTweak('A change'), area, row: { existing } }) as TweakComponent;
const css = (name: string) => readFileSync(join(process.cwd(), 'src/renderer/src', name), 'utf8');

/** A list 100 high of rows 20 high under a heading each `per` rows, laid out by hand, as jsdom has no layout. */
function laidOut(rows: number, chosen: number, per = 10): HTMLElement {
  const list = document.createElement('div');
  list.className = 'rj-browse-list';
  const tops = new Map<Element, number>();
  let y = 0;
  for (let i = 0; i < rows; i++) {
    if (i % per === 0) {
      const head = document.createElement('div');
      head.className = 'rj-browse-group';
      Object.defineProperty(head, 'offsetHeight', { value: 20 });
      list.append(head);
      y += 20;
    }
    const row = document.createElement('button');
    row.className = 'rj-browse-row';
    if (i === chosen) row.setAttribute('aria-current', 'true');
    list.append(row);
    tops.set(row, y);
    y += 20;
  }
  let at = 0;
  Object.defineProperty(list, 'scrollTop', { get: () => at, set: (v: number) => { at = Math.max(0, Math.min(v, y - 100)); } });
  Object.defineProperty(list, 'clientHeight', { value: 100 });
  Object.defineProperty(list, 'scrollHeight', { value: y });
  const rect = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100 }) as DOMRect;
  list.getBoundingClientRect = () => rect(50, 100);
  for (const [row, top] of tops) row.getBoundingClientRect = () => rect(50 + top - at, 20);
  document.body.append(list);
  return list;
}

describe('what is chosen is in view', () => {
  it.each([0, 3, 11, 19, 25, 39])('row %i of 40 stands wholly in the list, clear of the heading over it', (chosen) => {
    const list = laidOut(40, chosen);
    // From the top of the list, and from where it stands at the upper edge, under the heading that stays there.
    const chosenRow = list.querySelector('[aria-current]')!;
    for (const from of ['top', 'under the heading'] as const) {
      list.scrollTop = 0;
      if (from !== 'top') list.scrollTop = chosenRow.getBoundingClientRect().top - 50;
      const covered = chosenRow.getBoundingClientRect().top < 70;
      const moved = showChosen(list);
      if (covered) expect(moved, from).toBe(true);
      expect(chosenRow.getBoundingClientRect().top, from).toBeGreaterThanOrEqual(50 + 20);
    }
    const row = chosenRow.getBoundingClientRect();
    expect(row.top).toBeGreaterThanOrEqual(50 + 20);
    expect(row.bottom).toBeLessThanOrEqual(150);
    // Already there: nothing moves.
    const now = list.scrollTop;
    expect(showChosen(list)).toBe(false);
    expect(list.scrollTop).toBe(now);
    list.remove();
  });

  it('the first rows of a group bring its heading, and a list with nothing chosen stays', () => {
    const list = laidOut(40, 11);
    showChosen(list);
    expect(list.scrollTop).toBe(220);
    list.querySelector('[aria-current]')!.removeAttribute('aria-current');
    list.scrollTop = 0;
    expect(showChosen(list)).toBe(false);
    list.remove();
  });
});

describe('the page stays where it is', () => {
  it('tick boxes below the window, and a list as tall as its rows, move nothing', () => {
    const moved: Element[] = [];
    const box = document.createElement('div');
    box.innerHTML = '<label><input type="checkbox" checked></label>';
    const label = box.firstElementChild!;
    label.scrollIntoView = () => void moved.push(label);
    const rect = (top: number, height: number) => ({ top, bottom: top + height, height }) as DOMRect;
    box.getBoundingClientRect = () => rect(3000, 100);
    label.getBoundingClientRect = () => rect(3500, 20);
    document.body.append(box);
    // The frame of tick boxes scrolls only where it hides some.
    for (const [scrollHeight, scrolls] of [[100, false], [900, true]] as const) {
      Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true });
      Object.defineProperty(box, 'scrollHeight', { value: scrollHeight, configurable: true });
      box.scrollTop = 0;
      expect(showChosen(box)).toBe(scrolls);
      expect(box.scrollTop > 0).toBe(scrolls);
    }
    expect(moved).toEqual([]);
    box.remove();
    // Rows that all stand in their list, the chosen one below the window: neither the list nor the page moves.
    const list = laidOut(4, 3);
    const row = list.querySelector<HTMLElement>('[aria-current]')!;
    row.scrollIntoView = () => void moved.push(row);
    Object.defineProperty(list, 'scrollHeight', { value: 100 });
    list.getBoundingClientRect = () => rect(700, 100);
    row.getBoundingClientRect = () => rect(780, 20);
    expect(showChosen(list)).toBe(false);
    expect(list.scrollTop).toBe(0);
    expect(moved).toEqual([]);
    list.remove();
  });
});

describe('the head of an editor stands low', () => {
  it('its folds are on the title’s line, the kind after the name is lighter, and “Basics” alone takes no room', async () => {
    const { c } = await mountOn([change('movementRate', 'MOVEMENTRATE_BIPED')], 'A change');
    const head = c.querySelector('.fc-head')!;
    expect(head.firstElementChild!.id).toBe('editor-heading');
    expect(head.querySelector('.fc-title-kind')!.textContent).toMatch(/^ · /);
    expect(head.querySelector(':scope > details.fc-head-fold > summary')!.textContent).toBe('Change target or rename');
    expect(head.querySelector('.fc-intro')!.textContent).toMatch(/^This change does nothing yet: set a value below\./);
    expect(c.querySelector('.fc-only-section')!.classList).toContain('rj-visually-hidden');
    // What the whole kind is about: two lines, the rest behind More.
    expect(c.querySelector('.editor-tabpanel .fc-intro .rj-more-btn')).not.toBeNull();
    expect(css('styles.css')).toMatch(/\.fc-head details\.fc-head-fold \{ display: contents; \}/);
  });

  it('what is left to do is beside the title; a tab says its number and, to a screen reader, what it counts', async () => {
    const c = await mountApp({ ...newProject('M', 'me', { typePrefix: 'M' }), components: civilizationStart() });
    await click(c.querySelector('#component-rows button')!);
    expect(c.querySelector('.fc-head .fc-problems-fold')).not.toBeNull();
    const badge = editorTabs(c)[0]!.querySelector('.rj-badge')!;
    expect(badge.firstChild!.textContent).toMatch(/^\d+$/);
    expect(badge.querySelector('.rj-visually-hidden')!.textContent).toBe(' to do');
  });
});

describe('every box has its name in sight', () => {
  const inSight = (box: Element) => {
    const name = box.closest('.rj-field')?.querySelector('.rj-name');
    return name && !name.closest('.rj-visually-hidden') ? name.textContent!.trim() : '';
  };

  it('a rule about another mod is a small form of named boxes', async () => {
    const project = { ...newProject('My changes', 'Modder') };
    project.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: '11111111-1111-4111-8111-111111111111', title: 'Seasons' }];
    const c = await mountApp(project);
    await openFoldsAround(c.querySelector('[data-fields~="modRelationships"] summary')!);
    await wait(20);
    const boxes = [...c.querySelectorAll('.fc-entry-form :is(input, select)')];
    expect(boxes.map(inSight)).toEqual(['What this mod does', 'With what', 'Mod name', 'Mod id (or type it)', 'Lowest version', 'Highest version']);
    // Each keeps the fuller name that tells it from the next rule's.
    for (const b of boxes) expect(b.getAttribute('aria-label')).toMatch(/^Rule 1: /);
  });

  it('“Total turns”, a model’s own name and the item that needs a technology', async () => {
    const speed = await mountOn([change('gameSpeed', 'GAMESPEED_EPIC')], 'A change');
    expect(inSight(speed.c.querySelector('[aria-label="Total turns"]')!)).toBe('Total turns');
    expect(speed.c.querySelector('[data-adder]')!.className).toBe('rj-add');
    const tech = await mountOn([newTechnology('Sledding')], 'Sledding');
    for (const t of editorTabs(tech.c)) {
      await click(t);
      if (field(tech.c, 'makeNeed')) break;
    }
    expect([...field(tech.c, 'makeNeed')!.querySelectorAll('input, select')].map(inSight)).toEqual(['Kind of item', 'Item']);
  });
});

describe('one look for one thing', () => {
  it('a list that keeps the game’s value is as grey as a number box that does', async () => {
    const { c } = await mountOn([change('unit', 'UNIT_SCOUT')], 'A change');
    const kept = [...c.querySelectorAll('.rj-typeahead-words, select')].filter((e) => /^Keep/.test(e.matches('select') ? (e as HTMLSelectElement).selectedOptions[0]!.text : e.textContent!));
    expect(kept.length).toBeGreaterThan(0);
    for (const k of kept) expect(k.classList).toContain('fc-unset');
    const own = await mountOn([newUnit('Raider')], 'Raider');
    expect(field(own.c, 'row')!.querySelector('.rj-typeahead-words')!.classList).not.toContain('fc-unset');
  });

  it('the two long folds of “Add to your mod” say what tells them apart, in kinds each really has', () => {
    const words = (s: string) => new Set(s.toLowerCase().match(/[a-z-]{4,}/g)!.filter((w) => !['what', 'already', 'something'].includes(w)));
    const both = [...words(HOLDS_CREATE)].filter((w) => words(HOLDS_CHANGE).has(w));
    expect(both).toEqual([]);
    const made = CREATE_CHOICES.map((c) => c.title.toLowerCase()).join('|');
    for (const k of ['civilization', 'unit', 'wonder', 'technology', 'city-state', 'religion', 'victory']) {
      expect(HOLDS_CREATE).toContain(k);
      expect(made).toContain(k);
    }
    const changed = CHANGE_AREAS.map((a) => a.areaLabel.toLowerCase()).join('|');
    for (const k of ['leader', 'terrain', 'natural wonder', 'road', 'map size', 'keyboard control']) {
      expect(HOLDS_CHANGE).toContain(k);
      expect(changed).toContain(k);
      expect(made).not.toMatch(new RegExp(`\\b${k}\\b`));
    }
  });
});

describe('kept tips', () => {
  it('only the one opened last is marked', async () => {
    const { tipOpened } = await import('../src/renderer/src/tipKeep');
    const tips = [1, 2, 3].map(() => Object.assign(document.createElement('span'), { className: 'rj-tip' }));
    document.body.append(...tips);
    const marked = () => tips.map((t) => t.hasAttribute('data-newest'));
    for (const t of tips) {
      tipOpened(t);
      t.setAttribute('data-rj-pinned', '');
      await wait(0);
    }
    expect(marked()).toEqual([false, false, true]);
    tips[2]!.removeAttribute('data-rj-pinned');
    await wait(0);
    expect(marked()).toEqual([false, true, false]);
    for (const t of tips) t.remove();
    expect(css('terms.css')).toMatch(/\[data-theme='dark'\] \.rj-popover\.fc-tip \{ background: color-mix/);
  });
});
