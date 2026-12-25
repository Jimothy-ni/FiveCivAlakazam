// @vitest-environment jsdom
/** Marked words open tips, tips hold words that open theirs, and keys, presses and typing do what they should (terms.tsx over house-tips.js). */
import { act, useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArrowWords, Field, Select } from '../src/renderer/src/ui';
import { focusField } from '../src/renderer/src/editors/shared/widgets';
import { markedBefore, Terms, TipsLine, useHelpKey, Words } from '../src/renderer/src/terms';
import { cost, placeOn } from '../src/renderer/src/tipPlace';
import { newProject, newUnit } from '../src/core/factory';
import { buttonByText, click, mountApp, render } from './support/renderer';
import { installTips, markedWords, openTip, openTips, press } from './support/popover';

beforeAll(installTips);
beforeEach(() => window.localStorage?.removeItem('fivecam.tipsLineSeen'));

const word = (el: Element, text: string) => [...el.querySelectorAll<HTMLElement>('.rj-help')].find((h) => h.textContent === text)!;
const focus = (el: HTMLElement) => act(async () => el.focus());
const point = async (el: Element) => {
  await act(async () => { el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 330)); });
};
const HINT = `Added to its combat strength in every fight.\n${'Another tile is not the same. '.repeat(5)}Each citizen counts.`;
function Form() {
  useHelpKey();
  return (
    <>
      <Field label="Bonus" hint={HINT}><input /></Field>
      <Field label="Next" hint="Its number."><input id="next" /></Field>
    </>
  );
}

describe('a marked word', () => {
  it('opens its entry when pointed at, and a press keeps it open while the pointer leaves', async () => {
    const c = await render(<p><Words text="Gives every unit a promotion." /></p>);
    expect(markedWords(c)).toEqual(['promotion']);
    expect(c.querySelector('.rj-tip')).toBeNull();
    const w = word(c, 'promotion');
    await point(w);
    expect(openTips()).toEqual(['Promotion']);
    expect(openTip().textContent).toContain('A lasting ability of one unit');
    await point(document.body);
    expect(openTips()).toEqual([]);
    await point(w);
    await click(w);
    await point(document.body);
    expect(openTips()).toEqual(['Promotion*']);
    expect(openTip().textContent).toMatch(/Pinned\. Click to close$/);
    await click(w);
    expect(openTips()).toEqual([]);
    // Its words are on the page only while it is open.
    expect(c.textContent).not.toContain('A lasting ability');
  });

  it('opens for a press that no pointer or focus came before, as a screen reader sends', async () => {
    const c = await render(<p><Words text="Gives every unit a promotion." /></p>);
    await act(async () => word(c, 'promotion').click());
    expect(openTips()).toEqual(['Promotion*']);
  });

  it('opens the words inside its tip, each inside the last, and Escape closes the innermost', async () => {
    const c = await render(<p><Words text="Gives every unit a promotion." /></p>);
    let w = word(c, 'promotion');
    const chain = ['Promotion*'];
    await click(w);
    for (let depth = 0; depth < 5; depth++) {
      w = openTip().querySelector<HTMLElement>('.fc-tip-words .rj-help')!;
      await focus(w);
      await click(w);
      expect(openTip().parentElement!.closest('.rj-tip')).not.toBeNull();
      chain.push(`${openTip().querySelector('strong')!.textContent}*`);
      expect(openTips()).toEqual(chain);
    }
    // No tip offers a word that is already open around it.
    expect(new Set(chain).size).toBe(chain.length);
    while (chain.length) {
      await press('Escape');
      chain.pop();
      expect(openTips()).toEqual(chain);
    }
  });

  it('an Escape that closed a tip does not reach what is around it', async () => {
    const heard = vi.fn();
    const c = await render(<div onKeyDown={(e) => heard(e.key)}><Words text="A promotion." /></div>);
    await focus(word(c, 'promotion'));
    expect(openTips()).toEqual(['Promotion']);
    await press('Escape');
    expect(heard).not.toHaveBeenCalled();
    await press('Escape');
    expect(heard).toHaveBeenCalledWith('Escape');
  });
});

describe('the words under a box', () => {
  it('are no stop for Tab; F1 goes through them and back to the box, and typing stays in the box', async () => {
    const c = await render(<Form />);
    const box = c.querySelector('input')!;
    const all = [...c.querySelectorAll<HTMLElement>('.rj-help')];
    expect(all.map((h) => [h.textContent, h.tabIndex])).toEqual([['combat strength', -1], ['More', -1]]);
    await focus(box);
    await press('a');
    expect(document.activeElement).toBe(box);
    expect(openTips()).toEqual([]);
    await press('F1');
    expect(document.activeElement).toBe(all[0]);
    expect(openTips()).toEqual(['Combat strength']);
    await press('F1');
    expect(openTips()).toEqual(['Bonus']);
    await press('F1');
    expect(document.activeElement).toBe(box);
    expect(openTips()).toEqual([]);
    // From inside a tip too, whose words are stops only while the focus is in it.
    await press('F1');
    const inner = openTip().querySelector<HTMLElement>('.fc-tip-words .rj-help')!;
    expect(inner.tabIndex).toBe(-1);
    await focus(inner);
    expect(inner.tabIndex).toBe(0);
    await press('F1');
    expect(openTips()).toEqual(['Bonus']);
  });

  it('F1 goes back to the box it left, in a field that has several', async () => {
    const Two = () => { useHelpKey(); return <Field compound label="Bonus" hint="Each promotion."><input /><input id="second" /></Field>; };
    const c = await render(<Two />);
    const second = c.querySelector<HTMLInputElement>('#second')!;
    await focus(second);
    await press('F1');
    expect(openTips()).toEqual(['Promotion']);
    await press('F1');
    expect(document.activeElement).toBe(second);
  });

  it('F1 does nothing in a box with no words under it', async () => {
    const c = await render(<Form />);
    const next = c.querySelector<HTMLInputElement>('#next')!;
    await focus(next);
    await press('F1');
    expect(document.activeElement).toBe(next);
  });

  it('describe the box by the line that shows, not by the tip or its button', async () => {
    const c = await render(<Form />);
    const note = document.getElementById(c.querySelector('input')!.getAttribute('aria-describedby')!)!;
    expect(note.textContent).toBe('Added to its combat strength in every fight.');
  });
});

describe('a kept tip while its box is filled in', () => {
  const choices = ['Archer', 'Scout', 'Settler', 'Worker', 'Warrior', 'Spearman', 'Swordsman', 'Pikeman', 'Knight'].map((label) => ({ value: label, label }));
  const Picker = () => {
    const [v, set] = useState('Scout');
    return (
      <div className="around">
        <Field label="Free unit" hint="It starts with a promotion."><Select value={v} onChange={set} options={choices} /></Field>
        <Field label="Next" hint="Its number."><input id="next" /></Field>
      </div>
    );
  };
  const keep = async (c: HTMLElement) => { await click(word(c, 'promotion')); expect(openTips()).toEqual(['Promotion*']); };

  it('stays when the box, its label or a choice of its list is pressed, with what is inside it; a press elsewhere closes it', async () => {
    const c = await render(<Picker />);
    await keep(c);
    const inner = openTip().querySelector<HTMLElement>('.fc-tip-words .rj-help')!;
    await click(inner);
    const both = openTips();
    expect(both).toHaveLength(2);
    const box = c.querySelector<HTMLInputElement>('[role=combobox]')!;
    await focus(box);
    await click(box);
    expect(openTips()).toEqual(both);
    expect(document.activeElement).toBe(box);
    await click([...c.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === 'Knight')!);
    expect(box.value).toBe('Knight');
    await click(c.querySelector<HTMLElement>('label')!);
    expect(openTips()).toEqual(both);
    await click(c.querySelector<HTMLElement>('#next')!);
    expect(openTips()).toEqual([]);
  });

  it('closes by its own line, and by Escape without taking the focus from the box', async () => {
    const c = await render(<Picker />);
    const box = c.querySelector<HTMLInputElement>('[role=combobox]')!;
    await keep(c);
    await click(openTip().querySelector<HTMLElement>('.rj-tip-pin')!);
    expect(openTips()).toEqual([]);
    await keep(c);
    await focus(box);
    await click(box);
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    await press('Escape');
    await press('Escape');
    expect(openTips()).toEqual([]);
    expect(document.activeElement).toBe(box);
  });

  it('one not kept closes at a press in the box, as before', async () => {
    const c = await render(<Picker />);
    await point(word(c, 'promotion'));
    expect(openTips()).toEqual(['Promotion']);
    await click(c.querySelector<HTMLElement>('label')!);
    expect(openTips()).toEqual([]);
  });

  it('Escape closes the list opened after a tip, then the tip; a tip opened after the list goes first', async () => {
    const c = await render(<Picker />);
    const box = c.querySelector<HTMLInputElement>('[role=combobox]')!;
    const list = () => box.getAttribute('aria-expanded') === 'true';
    await keep(c);
    await click(box);
    expect([list(), openTips()]).toEqual([true, ['Promotion*']]);
    await press('Escape');
    expect([list(), openTips()]).toEqual([false, ['Promotion*']]);
    await press('Escape');
    expect(openTips()).toEqual([]);
    await click(box);
    await point(word(c, 'promotion'));
    expect([list(), openTips()]).toEqual([true, ['Promotion']]);
    await press('Escape');
    expect([list(), openTips()]).toEqual([true, []]);
    await press('Escape');
    expect(list()).toBe(false);
  });
});

it('a note marks its own words once, and leaves a button, code and what is quoted alone', async () => {
  const c = await render(<p className="rj-note"><Terms>A promotion and {2} promotions, <strong>one era</strong>, <button type="button">Add a promotion</button> <code>specialist</code> “Golden age”.</Terms></p>);
  expect(markedWords(c)).toEqual(['promotion', 'era']);
  expect(c.textContent).toBe('A promotion and 2 promotions, one era, Add a promotion specialist “Golden age”.');
});

it('a list of lines marks a word only in the first line that has it, on either side of an arrow', async () => {
  const lines = ['Gold 1 → 2 gold', 'More gold and faith', 'Faith again'];
  const skip = markedBefore(lines);
  const c = await render(<ul>{lines.map((l) => <li key={l}><ArrowWords text={l} skip={skip.get(l)} /></li>)}</ul>);
  expect(markedWords(c)).toEqual(['Gold', 'faith']);
});

it('"Go to" a field focuses its box or button, never a marked word before it', async () => {
  const c = await render(<div className="editor"><div className="rj-field" data-field="X"><p className="rj-note"><Terms>Which promotions.</Terms></p><button type="button">Add one</button></div></div>);
  await act(async () => { focusField('X'); await new Promise((r) => setTimeout(r, 30)); });
  expect(document.activeElement).toBe(buttonByText(c, 'Add one'));
});

it('a tip takes the free side: over its box or past the window is worse than over another tip', () => {
  const window = { width: 1000, height: 700 };
  const at = { left: 100, top: 100, right: 420, bottom: 200 };
  const box = { left: 90, top: 60, right: 300, bottom: 99 };
  expect(cost(at, [], [box], window)).toBe(0);
  const overTip = cost(at, [{ left: 0, top: 0, right: 500, bottom: 500 }], [box], window);
  const cut = cost({ ...at, left: 900, right: 1220 }, [], [box], window);
  const overBox = cost({ ...at, top: 70, bottom: 170 }, [], [box], window);
  expect(overTip).toBeGreaterThan(0);
  expect(cut).toBeGreaterThan(overTip);
  expect(overBox).toBeGreaterThan(cost({ ...at, left: 990, right: 1002 }, [], [box], window));
});

it('a place is worked out on every side of its anchor, a little apart from it and inside its two edges', () => {
  const anchor = { left: 100, top: 100, right: 200, bottom: 120 };
  const size = { width: 50, height: 30 };
  expect(placeOn('bottom span-right', anchor, size)).toEqual({ left: 104, top: 124, right: 154, bottom: 154 });
  expect(placeOn('top span-left', anchor, size)).toEqual({ left: 146, top: 66, right: 196, bottom: 96 });
  expect(placeOn('right span-bottom', anchor, size)).toEqual({ left: 204, top: 104, right: 254, bottom: 134 });
  expect(placeOn('left span-top', anchor, size)).toEqual({ left: 46, top: 86, right: 96, bottom: 116 });
});

describe('the line for a newcomer', () => {
  it('stands in an editor until "Got it", and is remembered', async () => {
    const c = await render(<TipsLine />);
    expect(c.textContent).toMatch(/are explained when you point at them/);
    expect(markedWords(c)).toEqual(['promotion']);
    await click(buttonByText(c, 'Got it')!);
    expect(c.textContent).toBe('');
    expect((await render(<TipsLine />)).textContent).toBe('');
  });

  it('is in the app, and no marked word stands in a label but the name of a box, a button, a heading or a live region', async () => {
    const p = newProject('Tips', 'Builder');
    p.components.push(newUnit('Promotion Rider'));
    const c = await mountApp(p);
    await click(buttonByText(c, /^Promotion Rider/)!);
    expect(c.querySelector('#main .fc-tips-line')).not.toBeNull();
    const words = [...c.querySelectorAll('.rj-help')];
    expect(words.length).toBeGreaterThan(5);
    expect(words.filter((w) => w.parentElement!.closest('label:not(.rj-name), button, summary, a, legend, h1, h2, h3, [role=option], [role=status], [aria-live]')).map((w) => w.parentElement!.outerHTML.slice(0, 200))).toEqual([]);
  });
});

it('the start page says once what the dotted words are, in one sentence', async () => {
  window.localStorage.clear();
  const c = await mountApp(null);
  const line = c.querySelector('.fc-welcome .fc-tips-line')!;
  expect(line.textContent).toBe('Words with a dotted line, such as promotion, are explained when you point at them. Got it');
  await click(buttonByText(line, 'Got it')!);
  expect(c.querySelector('.fc-tips-line')).toBeNull();
  expect(document.activeElement!.id).toBe('welcome-title');
});
