// @vitest-environment jsdom
/**
 * A new civilization's leader has words of its own for its Civilopedia page: its article, and the line of dates
 * (`ext.leader.texts.Civilopedia` and `.Lived`). Blank, the page is as it was: the civilization's history, no dates.
 */

import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { newCivilization, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { itemTranslatables } from '../src/core/translationTexts';
import { loadProject } from '../src/core/migrate';
import type { CivilizationComponent, ModProject } from '../src/core/types';
import { boxName, buttonByText, click, mountApp, typeInto } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setup(texts: Record<string, string>) {
  const p = newProject('Pages', 'Test');
  const civ = newCivilization('Atlantis');
  civ.texts = { ...civ.texts, Civilopedia: 'An island.' };
  civ.ext.leader = { ...civ.ext.leader, name: 'Ada', texts };
  p.components.push(civ);
  return { p, civ };
}
const words = (p: ModProject) => new Map(generateMod(p).writtenTexts!.map((t) => [t.tag, t.text]));
const PAGE = 'TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_ADA';

describe('a leader’s own Civilopedia page', () => {
  it('blank: the civilization’s history, and an empty line of dates (a missing one would show its key)', () => {
    const w = words(setup({}).p);
    expect(w.get(`${PAGE}_TEXT_1`)).toBe('An island.');
    expect(w.has('TXT_KEY_LEADER_ADA_PEDIA')).toBe(false);
    expect(w.get(`${PAGE}_LIVED`)).toBe('');
  });

  it('its own words go to the leader’s page only, and are kept in the file, said and offered for translation', () => {
    const { p, civ } = setup({ Civilopedia: 'She counted.', Lived: 'c. 800 BC' });
    const copy = loadProject(JSON.parse(JSON.stringify(p)));
    expect((copy.components[0] as CivilizationComponent).ext.leader.texts).toEqual({ Civilopedia: 'She counted.', Lived: 'c. 800 BC' });
    const w = words(copy);
    expect(w.get(`${PAGE}_TEXT_1`)).toBe('She counted.');
    expect(w.get(`${PAGE}_LIVED`)).toBe('c. 800 BC');
    expect(w.get('TXT_KEY_CIV5_5CAM_ATLANTIS_TEXT_1')).toBe('An island.');
    const mod = generateMod(p);
    expect(mod.explain.flatMap((e) => e.details).join(' ')).toContain('When the leader lived “c. 800 BC”');
    const labels = itemTranslatables(civ, mod)!.map((t) => t.box);
    expect(labels).toEqual(expect.arrayContaining(['Civilopedia history of the leader', 'When the leader lived']));
  });

  it('has its two boxes on Cities, text and speech', async () => {
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(setup({}).p, { saveProject });
    await click(buttonByText(c.querySelector('.fc-side')!, /Atlantis/)!);
    await click(Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]')).find((t) => t.textContent?.startsWith('Cities, text and speech'))!);
    const box = (label: string) =>
      Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === label)!.querySelector<HTMLInputElement>('input, textarea')!;
    const setArea = (el: HTMLElement, text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, text);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await setArea(box('Civilopedia history of the leader'), 'She counted.');
    await typeInto(box('When the leader lived'), '1869 - 1948 AD');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const civ = (saveProject.mock.calls.at(-1)![1]).components[0] as CivilizationComponent;
    expect(civ.ext.leader.texts).toEqual({ Civilopedia: 'She counted.', Lived: '1869 - 1948 AD' });
    expect(civ.texts.Civilopedia).toBe('An island.');
  });
});
