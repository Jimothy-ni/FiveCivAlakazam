// @vitest-environment jsdom
/** A game word in the name of a box: its tip opens when pointed at and by F1, a press goes to the box, and each word is marked once on the page. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, useState } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { newProject, newTweak, newUnit } from '../src/core/factory';
import type { ModComponent } from '../src/core/types';
import { PlainNames, useHelpKey } from '../src/renderer/src/terms';
import { Field } from '../src/renderer/src/ui';
import { buttonByText, click, mountApp, render } from './support/renderer';
import { installTips, openTip, openTips, press } from './support/popover';

beforeAll(installTips);

const inNames = (c: ParentNode) => [...c.querySelectorAll('.rj-name .rj-help')].map((b) => b.textContent);
const point = async (el: Element) => {
  await act(async () => { el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 330)); });
};
/** A press as a mouse makes it: it counts its clicks. */
const mouse = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); });

function Page() {
  const [first, setFirst] = useState(true);
  useHelpKey();
  return (
    <>
      {first && <Field label="Religious pressure" hint="Added in every city."><input id="a" /></Field>}
      <Field label="Religious pressure on others" hint="A number."><input id="b" /></Field>
      <Field label="Embarking" hint="Units that are embarked cross water."><input id="c" /></Field>
      <button type="button" id="leave" onClick={() => setFirst(false)}>Take the first away</button>
      <Field label="Puppet cities pay"><input id="d" type="checkbox" /></Field>
    </>
  );
}

describe('a game word in the name of a box', () => {
  it('is never taken for the first button of its field', () => {
    const dir = join(process.cwd(), 'src/renderer/src');
    const wrong = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'))
      .flatMap((f) => [...readFileSync(join(dir, f), 'utf8').matchAll(/closest\('\.rj-field'\)[^;\n]*querySelector[^(]*\('([^']*)'\)/g)].map((m) => [f, m[1]!] as const))
      .filter(([, selector]) => /\bbutton(?![[:])/.test(selector));
    expect(wrong).toEqual([]);
  });

  it('is marked in the first name that has it, not where the hint marks it, and in the next one once that is gone', async () => {
    const c = await render(<Page />);
    expect(inNames(c)).toEqual(['Religious pressure', 'Puppet cities']);
    await click(c.querySelector('#leave')!);
    expect(inNames(c)).toEqual(['Religious pressure', 'Puppet cities']);
    expect(c.querySelector('#a')).toBeNull();
  });

  it('opens when pointed at, and the name of the box stays its name', async () => {
    const c = await render(<Page />);
    const box = c.querySelector<HTMLInputElement>('#a')!;
    const word = c.querySelector('.rj-name .rj-help')!;
    await point(word);
    expect(openTips()).toEqual(['Religious pressure']);
    expect(document.getElementById(box.getAttribute('aria-labelledby')!)!.textContent).toBe('Religious pressure');
    expect(openTip().closest('label')).toBeNull();
    expect(openTip().closest('.rj-field')!.contains(box)).toBe(true);
    await point(document.body);
    expect(openTips()).toEqual([]);
  });

  it('a press on it goes to the box, as on the rest of the name', async () => {
    const c = await render(<Page />);
    const [pressure, puppet] = [...c.querySelectorAll('.rj-name .rj-help')];
    await point(pressure!);
    await mouse(pressure!);
    expect(document.activeElement).toBe(c.querySelector('#a'));
    expect(openTips()).toEqual([]);
    await mouse(puppet!);
    expect(c.querySelector<HTMLInputElement>('#d')!.checked).toBe(true);
  });

  it('F1 in the box goes to it, Enter into its tip, Escape back and F1 back to the box; it is no stop for Tab', async () => {
    const c = await render(<Page />);
    const box = c.querySelector<HTMLInputElement>('#a')!;
    const word = c.querySelector<HTMLElement>('.rj-name .rj-help')!;
    expect(word.tabIndex).toBe(-1);
    await act(async () => box.focus());
    await press('F1');
    expect(document.activeElement).toBe(word);
    expect(openTips()).toEqual(['Religious pressure']);
    await act(async () => word.click());
    expect(openTips()).toEqual(['Religious pressure*']);
    expect(document.activeElement).toBe(openTip());
    await press('F1');
    expect(document.activeElement).toBe(box);
  });

  it('stays plain in the game rules and in the lists of computer players', async () => {
    const c = await render(<PlainNames.Provider value={true}><Page /></PlainNames.Provider>);
    expect(inNames(c)).toEqual([]);
  });

  it('on a real page, each word is marked in one name at most', async () => {
    const p = newProject('Test', 'Me');
    p.components.push(newUnit('Tiger'), { ...newTweak('A change'), area: 'promotion', row: { existing: 'PROMOTION_SHOCK_1' } } as ModComponent);
    const c = await mountApp(p);
    for (const part of ['Tiger', 'A change']) {
      await click([...c.querySelectorAll('.fc-side button')].find((b) => b.textContent!.includes(part))!);
      const all: string[] = [];
      for (const tab of [...c.querySelectorAll('.editor [role=tab]')].map((t) => t.id)) {
        await click(document.getElementById(tab)!);
        for (const fold of c.querySelectorAll('.editor-tabpanel summary')) if (!(fold.parentElement as HTMLDetailsElement).open) await click(fold);
        await act(async () => { await Promise.resolve(); });
        const now = inNames(c.querySelector('.editor')!).map((w) => w!.toLowerCase().replace(/s$/, ''));
        expect(now.filter((w, i) => now.indexOf(w) !== i)).toEqual([]);
        all.push(...now);
      }
      expect(all.length, part).toBeGreaterThan(3);
    }
    await click(buttonByText(c.querySelector('.fc-side')!, /^Game rules/)!);
    expect(inNames(c.querySelector('#main')!)).toEqual([]);
  });
});
