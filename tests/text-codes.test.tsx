// @vitest-environment jsdom
/**
 * "Icons and colours" under a long text box: every code is one the game has, and a press puts it where the
 * caret is, a colour around the words selected.
 */
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newUnit } from '../src/core/factory';
import { TEXT_CODES, withCode } from '../src/core/schema/textCodes';
import { field, mountOn, savedComponent, tab } from './support/clonedEditor';
import { buttonByText, click, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const codes = TEXT_CODES.flatMap((g) => g.codes);
const csv = (name: string, column: number) => new Set(readFileSync(`docs/reference/civ5db/${name}.csv`, 'utf8').split('\n').slice(1).map((l) => l.split(',')[column]));

describe('text codes', () => {
  it('are all the game’s own, each said once', () => {
    const icons = csv('IconFontMapping', 0);
    const colours = csv('Colors', 1);
    const unknown = codes.map((c) => c.code.slice(1, -1)).filter((c) => !(c.startsWith('ICON_') ? icons.has(c) : colours.has(c)));
    expect(unknown).toEqual([]);
    expect(new Set(codes.map((c) => c.label)).size).toBe(codes.length);
    expect(codes.filter((c) => c.code.startsWith('[COLOR_')).every((c) => c.end === '[ENDCOLOR]')).toBe(true);
  });

  it('go in at the caret, a colour around what is selected', () => {
    const gold = codes.find((c) => c.label === 'Gold')!;
    const green = codes.find((c) => c.code === '[COLOR_POSITIVE_TEXT]')!;
    expect(withCode('+2  Gold', 3, 3, gold)).toEqual({ text: '+2 [ICON_GOLD] Gold', caret: 14 });
    expect(withCode('a good day', 2, 6, green)).toEqual({ text: 'a [COLOR_POSITIVE_TEXT]good[ENDCOLOR] day', caret: 27 });
  });

  it('are under a unit’s long texts, and a press writes in that text and keeps the caret there', async () => {
    const { c, saveProject } = await mountOn([{ ...newUnit('Raider'), texts: { Help: 'Earns  Gold.' } }], 'Raider');
    await tab(c, 'Text');
    const box = field(c, 'texts.Help')!;
    const area = box.querySelector('textarea')!;
    const fold = box.nextElementSibling as HTMLDetailsElement;
    expect(fold.querySelector('summary')!.textContent).toBe('Icons and colours for “Help text”');
    await act(async () => {
      fold.open = true;
      fold.dispatchEvent(new Event('toggle'));
    });
    await act(async () => {
      area.focus();
      area.setSelectionRange(6, 6);
    });
    await click(buttonByText(fold, /^Gold$/)!);
    expect(area.value).toBe('Earns [ICON_GOLD] Gold.');
    expect(document.activeElement).toBe(area);
    expect(area.selectionStart).toBe('Earns [ICON_GOLD]'.length);
    expect((await savedComponent(saveProject, 'Raider')).texts.Help).toBe('Earns [ICON_GOLD] Gold.');
  });
});
