// @vitest-environment jsdom
/** What stands where on the screens and what it is called: rows, headings, the paragraph under them, what is left to do. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { areaKindName, TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { areaLayout } from '../src/core/schema/editorLayout';
import { columnSpec, idleBoxesLast, TABLE_FIELDS, type ColumnGroup } from '../src/core/schema/tableFields';
import { markTerms } from '../src/core/glossaryMarks';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { newCivilization, newProject, newResource, newTweak, newUnit } from '../src/core/factory';
import { WORDS } from '../src/core/vocabulary';
import { validateProject } from '../src/core/validate';
import type { TweakComponent, TweakTarget, ValidationIssue } from '../src/core/types';
import { toDoLast } from '../src/renderer/src/analysis';
import { Terms } from '../src/renderer/src/terms';
import { placesAround, placeTip } from '../src/renderer/src/tipPlace';
import { mountOn } from './support/clonedEditor';
import { buttonByText, click, mountApp, openIntro, render } from './support/renderer';

const change = (area: TweakTarget, existing: string): TweakComponent => ({ ...newTweak('A change'), area, row: { existing } }) as TweakComponent;
const css = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8');

describe('rows taken from the game', () => {
  it('are the boxed rows, words first and Change and Remove together at the end', async () => {
    const { c } = await mountOn([change('leader', 'LEADER_HARUN_AL_RASHID')], 'A change');
    await click([...c.querySelectorAll('[role=tab]')].find((t) => /Goals/.test(t.textContent!))!);
    const list = c.querySelector('[data-field="Leader_Flavors"] .fc-game-rows')!;
    expect(list.matches('.rj-rows')).toBe(true);
    expect(list.children.length).toBeGreaterThan(20);
    for (const li of list.children) {
      expect([...li.children].map((x) => x.className)).toEqual(['rj-grow', 'rj-row-actions']);
      expect([...li.querySelectorAll('.rj-row-actions > button')].map((b) => b.textContent)).toEqual(['Change', 'Remove']);
    }
    // What follows them does not touch the last one.
    expect(css).toMatch(/\.fc-game-rows \+ \*[^{]*\{\s*margin-top: var\(--space-8\)/);
  });

  it('a list on the same tab is not repeated above with Change and Remove of its own: one line leads to it', async () => {
    const unit = newUnit('Iron Hand');
    unit.row.new = 'UNIT_SWORDSMAN';
    const { c } = await mountOn([unit], 'Iron Hand');
    expect(c.querySelectorAll('button[aria-label^="Remove Needs 1 Iron"]')).toHaveLength(1);
    const line = [...c.querySelectorAll('.fc-keeps .rj-note')].find((p) => /Needs a resource: 1 Iron/.test(p.textContent!))!;
    await click(line.querySelector('button')!);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(document.activeElement!.closest('[data-field="Unit_ResourceQuantityRequirements"]')).not.toBeNull();
  });
});

describe('the head of an editor', () => {
  it('names the kind without the example that helps to choose it', async () => {
    for (const t of TWEAK_TARGETS) expect(areaKindName(t.target)).not.toMatch(/, | like |:/);
    expect(areaKindName('leagueProject')).toBe('World Congress project');
    const { c } = await mountOn([change('leader', 'LEADER_HARUN_AL_RASHID')], 'A change');
    expect(c.querySelector('#editor-heading')!.textContent).toBe('Arabia (Harun al-Rashid) · Leader');
  });

  it('keeps the first words of its paragraph in sight and the rest behind More', async () => {
    const unit = newUnit('Iron Hand');
    const { c } = await mountOn([unit], 'Iron Hand');
    const intro = c.querySelector('.fc-intro')!;
    expect(intro.textContent).not.toContain('Pick the nearest one first');
    await openIntro(c);
    expect(intro.textContent).toMatch(/^A new unit starts as the unit it is based on.*Pick the nearest one first/);
    expect(intro.querySelector('button.rj-more-btn')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('lists what is left to do in the order of the page, the name first', async () => {
    const { c } = await mountOn([newCivilization()], 'New Civilization');
    const goes = [...c.querySelectorAll('.fc-problems .rj-row')].map((r) => r.textContent!);
    expect(goes.length).toBeGreaterThan(4);
    expect(goes[0]).toMatch(/name/i);
    expect(goes.findIndex((t) => /icon/.test(t))).toBeGreaterThan(0);
  });
});

it('a picture of one’s own stands under the choice it replaces', () => {
  for (const [area, place] of [['victory', 'victoryPicture'], ['leagueSession', 'sessionSplash'], ['leagueProject', 'projectSplash']] as const) {
    const layout = JSON.stringify(areaLayout(area, 'change'));
    expect(layout.match(new RegExp(`"place":"${place}"`, 'g')), area).toHaveLength(1);
    expect(layout, area).toMatch(new RegExp(`"tweak-(?:victory|session|project)-look":\\[\\{"t":"image","place":"${place}"`));
  }
});

it('a box that does nothing goes to the rarely used ones, or last where a table has none', () => {
  const f = (column: string, label: string) => ({ column, label, hint: '' });
  const group = (id: string, ...flags: ReturnType<typeof f>[]): ColumnGroup => ({ id, label: id, flags });
  const dead = f('Dead', `Dead ${WORDS.noEffectTag}`);
  const cols = (g: ColumnGroup[]) => g.map((x) => x.flags!.map((y) => y.column));
  expect(cols(idleBoxesLast([group('a', dead, f('A', 'A')), group('rare', f('R', 'R'))]))).toEqual([['A'], ['R', 'Dead']]);
  expect(cols(idleBoxesLast([group('a', dead, f('A', 'A'))]))).toEqual([['A', 'Dead']]);
  expect(columnSpec('Units', 'IgnoreBuildingDefense')!.group.id).toBe('rare');
  // No heading in a programmer's or an empty word.
  const heads = Object.values(TABLE_FIELDS).flatMap((t) => t.groups.map((g) => g.flagsHeading)).filter(Boolean);
  expect(heads.filter((h) => /^(?:Flags|Switches|Yes or no.*)$/i.test(h!))).toEqual([]);
});

it('the kind a resource keeps is marked among its cards', async () => {
  const r = newResource('Moon Salt');
  r.row.new = 'RESOURCE_WHEAT';
  const { c } = await mountOn([r], 'Moon Salt');
  const cards = [...c.querySelectorAll<HTMLInputElement>('[data-field="ResourceClassType"] input[type=radio]')];
  expect(cards.filter((x) => x.checked).map((x) => x.getAttribute('aria-label'))).toEqual(['Bonus']);
});

describe('words', () => {
  it('“gold” as a colour of a shape is not the game’s gold', () => {
    expect(markTerms('Square PNG, a gold shape on a transparent background.').some((m) => m.id)).toBe(false);
    expect(markTerms('It gives gold every turn.').filter((m) => m.id).map((m) => m.id)).toEqual(['gold']);
  });

  it('a full stop, a bracket or “’s” goes with its marked word to the next line, and no letter is lost', async () => {
    const say = 'For a (promotion), an era’s end and golden ages/luxuries.';
    const c = await render(<p><Terms>{say}</Terms></p>);
    expect(c.textContent).toBe(say);
    expect([...c.querySelectorAll('.fc-with-word')].map((s) => s.textContent)).toEqual(['(promotion),', 'era’s']);
  });

  it('a part with no name is “Unnamed” in its problems', () => {
    const p = newProject('Test', 'Me');
    const u = newUnit('');
    u.translations = [{ key: 'texts.Nothing', of: 'Old words', words: { fr_FR: 'Mots' } }];
    p.components.push(u, { ...change('unit', 'UNIT_WARRIOR'), name: '' });
    const said = validateProject(p).map((i) => i.message);
    expect(said.some((m) => m.includes('“Unnamed”'))).toBe(true);
    expect(said.filter((m) => /“\s*”/.test(m))).toEqual([]);
    // Each message is made so where it is made: unnamed parts of every kind, and changes of every kind twice.
    const nameless = (name: string) => /“\s*”/.test(name);
    for (const kind of COMPONENT_KINDS) {
      const all = newProject('Test', 'Me');
      for (const name of ['', ' ']) all.components.push({ ...COMPONENT_DEFS[kind].create(name), id: `new${name.length}`, name });
      expect(validateProject(all).map((i) => i.message).filter(nameless), kind).toEqual([]);
    }
    for (const t of TWEAK_TARGETS) {
      const all = newProject('Test', 'Me');
      const cost = [...t.types][0]!;
      for (const n of [1, 2]) all.components.push({ ...change(t.target, cost), id: `change${n}`, name: '', columns: { Cost: n, Description: `Words ${n}` } });
      expect(validateProject(all).map((i) => i.message).filter(nameless), t.target).toEqual([]);
    }
  });
});

it('problems stand in the order errors, warnings, to do', () => {
  const issue = (message: string, severity: 'error' | 'warning', todo = false) => ({ severity, message, componentId: null, ...(todo ? { todo } : {}) }) as ValidationIssue;
  const all = [issue('w', 'warning'), issue('t', 'warning', true), issue('e', 'error'), issue('v', 'warning')];
  expect(toDoLast(all).map((i) => i.message)).toEqual(['e', 'w', 'v', 't']);
  const sorted = toDoLast(all);
  expect(toDoLast(sorted)).toBe(sorted);
});

describe('the window', () => {
  it('says why a project cannot be made yet, under the box of its name', async () => {
    const c = await mountApp(null);
    const box = c.querySelector<HTMLInputElement>('form input')!;
    const note = () => (box.getAttribute('aria-describedby') ? document.getElementById(box.getAttribute('aria-describedby')!)!.textContent : '');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, ' ');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(buttonByText(c, 'Create project')!.hasAttribute('disabled')).toBe(true);
    expect(note()).toMatch(/^Type a name first/);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'Moon');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(note()).toBe('');
  });

  it('can fold the preview where it lies under the editor', async () => {
    const c = await mountApp(newProject('Fold', 'Me'));
    const fold = c.querySelector<HTMLElement>('#preview > .fc-preview-fold')!;
    expect([fold.textContent, fold.getAttribute('aria-expanded')]).toEqual(['Hide the preview', 'true']);
    await click(fold);
    expect([fold.textContent, fold.getAttribute('aria-expanded')]).toEqual(['Show the preview', 'false']);
    expect(c.querySelector('.fc-split')!.classList.contains('fc-preview-folded')).toBe(true);
    // Only there: beside the editor the button is not drawn.
    expect(css).toMatch(/^\.fc-preview-fold \{\s*display: none;/m);
  });

  it('keeps a failed save beside its buttons, and gives a list of picks a line of its own', () => {
    expect(css).toMatch(/\.rj-inner:has\(\.rj-save\.rj-bad\) \{\s*flex-wrap: nowrap;/);
    expect(css).toMatch(/\.rj-form-grid > :has\(\.change-list\) \{\s*grid-column: 1 \/ -1;/);
  });
});

describe('where a tip goes', () => {
  const size = { width: 320, height: 150 };
  it('just above its box when its word stands at the window’s bottom edge, not above the whole field', () => {
    const word = { left: 400, top: 680, right: 430, bottom: 698 };
    const box = { left: 280, top: 636, right: 600, bottom: 672 };
    const free = placesAround(word, size, [box], { width: 1100, height: 700 }).filter((p) => p.bottom <= 700 && p.right <= 1100 && p.left >= 0 && !(p.left < box.right && p.right > box.left && p.top < box.bottom && p.bottom > box.top));
    expect(free[0]).toEqual({ left: 404, top: 482, right: 724, bottom: 632 });
  });
  it('under its word, pushed sideways, in a window too narrow for either side', () => {
    const word = { left: 200, top: 100, right: 230, bottom: 118 };
    const p = placesAround(word, size, [], { width: 400, height: 700 }).filter((x) => x.left >= 0 && x.right <= 400);
    expect(p[0]).toEqual({ left: 72, top: 122, right: 392, bottom: 272 });
  });

  it('beside its word, pushed up, when it is too tall for above and below', () => {
    const word = { left: 470, top: 372, right: 499, bottom: 390 };
    const p = placesAround(word, { width: 320, height: 424 }, [], { width: 1100, height: 700 }).filter((x) => x.top >= 0 && x.bottom <= 700 && x.right <= 1100 && x.left >= 0);
    expect(p[0]).toEqual({ left: 503, top: 268, right: 823, bottom: 692 });
  });

  it('a kept tip stays where it is while its place is free, and moves when it is not', async () => {
    const c = await render(<p><button type="button" popoverTarget="its-tip">word</button><span className="rj-tip" id="its-tip" /></p>);
    const [word, tip] = [c.querySelector('button')!, c.querySelector<HTMLElement>('span')!];
    const { matches } = tip;
    tip.matches = ((s: string) => s === ':popover-open' || matches.call(tip, s)) as typeof tip.matches;
    const rect = (el: Element, left: number, top: number, w: number, h: number) => { el.getBoundingClientRect = () => ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top, toJSON() {} }) as DOMRect; };
    const put: string[] = [];
    const { setProperty } = tip.style;
    tip.style.setProperty = (k: string, v: string | null) => { if (k === 'top') put.push(v!); setProperty.call(tip.style, k, v); };
    rect(tip, 0, 0, 320, 150);
    rect(word, 100, innerHeight - 60, 40, 18);
    placeTip(tip);
    expect(put).toEqual(['calc(anchor(top) + -154px)']);
    // The page scrolled up a little: there is room below too, but it is free where it is.
    rect(word, 100, innerHeight - 260, 40, 18);
    placeTip(tip, true);
    expect(put).toHaveLength(1);
    // Now it would lie past the top edge.
    rect(word, 100, 40, 40, 18);
    placeTip(tip, true);
    expect(put).toEqual(['calc(anchor(top) + -154px)', 'calc(anchor(top) + 22px)']);
  });
});
