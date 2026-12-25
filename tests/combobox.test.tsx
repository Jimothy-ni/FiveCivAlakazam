// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act, useState } from 'react';
import { Field, Select, type SelectGroup } from '../src/renderer/src/ui';
import { RELIGION_OPTIONS, unitOptionGroups } from '../src/core/schema/catalog';
import { DB_UNIT_COMBATS } from '../src/core/schema/civ5db.generated';
import { key, render, typeInto as type } from './support/renderer';

const fire = (el: Element, type: string) => act(async () => el.dispatchEvent(new MouseEvent(type, { bubbles: true })));

const bigGroups: SelectGroup[] = [
  { label: 'Group A', options: Array.from({ length: 10 }, (_, i) => ({ value: `a${i}`, label: `Alpha ${i}` })) },
  { label: 'Group B', options: Array.from({ length: 10 }, (_, i) => ({ value: `b${i}`, label: `Beta ${i}` })) },
];

describe('Select / searchable combobox', () => {
  it('keeps a short list as a native <select>', async () => {
    const c = await render(<Select value="b" onChange={() => {}} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />);
    expect(c.querySelector('select')).not.toBeNull();
    expect(c.querySelector('.fc-combobox')).toBeNull();
  });

  it('searches from eight choices, matches compact codes and preserves the saved spelling', async () => {
    const onChange = vi.fn();
    const options = [...bigGroups[0]!.options.slice(0, 7), { label: 'Straße Café', value: 'UNIT_STRASSE_CAFE' }];
    const short = await render(<Select value="" options={options.slice(0, 7)} onChange={onChange} />);
    expect(short.querySelector('select')).not.toBeNull();
    const c = await render(<Field label="Road" hint="Pick one road"><Select value="" options={options} onChange={onChange} /></Field>);
    const input = c.querySelector('input')!;
    expect(c.querySelector('label')!.control).toBe(input);
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Pick one road');
    await act(async () => { input.focus(); input.click(); });
    await type(input, 'ＵＮＩＴ–strasse cafe');
    expect(c.querySelector('[role="option"]')?.textContent).toBe('Straße Café');
    await key(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('UNIT_STRASSE_CAFE');
    await fire(input, 'click');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    await type(input, 'missing');
    expect(c.querySelector('[role="status"]')?.textContent).toContain('Nothing matches “');
    await type(input, 'STRASSE CAFE');
    await key(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('finds a game item by another name players know it by', async () => {
    const onChange = vi.fn();
    const c = await render(<Select value="" onChange={onChange} options={RELIGION_OPTIONS} />);
    const input = c.querySelector('input')!;
    for (const q of ['Catholicism', 'Christianity']) {
      await type(input, q);
      expect(Array.from(c.querySelectorAll('[role="option"]')).map((o) => o.textContent), q).toEqual(['Catholicism']);
    }
    const combat = await render(<Select value="" onChange={onChange} options={DB_UNIT_COMBATS.map((i) => ({ value: i.type, label: i.label }))} />);
    await type(combat.querySelector('input')!, 'Recon Units');
    expect(Array.from(combat.querySelectorAll('[role="option"]')).map((o) => o.textContent)).toEqual(['Scouts']);
  });

  it('upgrades a long list to a searchable combobox that filters and selects', async () => {
    const onChange = vi.fn();
    const c = await render(<Select value="a5" onChange={onChange} groups={bigGroups} allowEmpty="(none)" />);

    const input = c.querySelector('.fc-combobox input') as HTMLInputElement;
    expect(input).not.toBeNull();
    // Closed, it shows the current selection's label.
    expect(input.value).toBe('Alpha 5');
    expect(c.querySelector('select')).toBeNull();

    // Typing filters the list by label across groups.
    await type(input, 'beta 3');
    const opts = Array.from(c.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent);
    expect(opts).toEqual(['Beta 3']);

    // Choosing an option reports its value and closes the list.
    await fire(c.querySelector('.fc-picker-list .rj-item')!, 'click');
    expect(onChange).toHaveBeenCalledWith('b3');
    expect(c.querySelector('.fc-picker-list')).toBeNull();
  });

  it('highlights the exact Scout label without moving Pathfinder or overriding arrow navigation', async () => {
    const onChange = vi.fn();
    const c = await render(<Select value="" onChange={onChange} groups={unitOptionGroups()} allowEmpty="Choose an item" />);
    const input = c.querySelector('input')!;
    await type(input, 'Scout');
    const options = c.querySelectorAll('[role="group"] [role="option"]');
    expect(options[0]?.textContent).toMatch(/^Pathfinder/);
    expect(options[1]?.textContent).toBe('Scout');
    await key(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('UNIT_SCOUT');

    await type(input, 'scout');
    const active = () => document.getElementById(input.getAttribute('aria-activedescendant')!)?.textContent;
    expect(active()).toBe('Scout');
    await key(input, { key: 'ArrowUp' });
    expect(active()).toMatch(/^Pathfinder/);
    const marked = c.querySelectorAll('[role=option][aria-selected=true]');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.id).toBe(input.getAttribute('aria-activedescendant'));
    await key(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('UNIT_SHOSHONE_PATHFINDER');
  });

  it.each(['', 'UNIT_WARRIOR'])('starts a fresh search after Escape with value "%s"', async (value) => {
    const onChange = vi.fn();
    const c = await render(<Field label="Which unit?">
      <Select value={value} onChange={onChange} groups={unitOptionGroups()} allowEmpty="Choose an item" />
    </Field>);
    const input = c.querySelector('input')!;
    await act(async () => { input.focus(); });
    await type(input, 'Scout');
    await key(input, { key: 'Escape' });
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(onChange).not.toHaveBeenCalled();
    // A real keystroke replaces the selection, preserving everything outside it.
    await type(input, input.value.slice(0, input.selectionStart!) + 'Scout' + input.value.slice(input.selectionEnd!));
    expect(input.value).toBe('Scout');
    const list = c.querySelector('[role="listbox"]')!;
    const name = list.getAttribute('aria-labelledby');
    expect(name).toBe(input.getAttribute('aria-labelledby'));
    expect(document.getElementById(name!)?.textContent).toBe('Which unit?');
    await key(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('UNIT_SCOUT');
  });

  it('shares an explicit picker name with its popup', async () => {
    const c = await render(<Select value="" onChange={() => {}} groups={bigGroups} label="Choose a symbol" />);
    await type(c.querySelector('input')!, 'Beta');
    expect(c.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Choose a symbol');
  });

  it('keeps the scrollable popup out of the Tab sequence when a picker opens', async () => {
    const c = await render(<Select value="b3" onChange={() => {}} groups={bigGroups} />);
    const input = c.querySelector('input')!;
    await act(async () => { input.focus(); input.click(); });
    // Chromium makes scroll containers a Tab stop unless explicitly excluded.
    expect(c.querySelector('.fc-picker-list')?.getAttribute('tabindex')).toBe('-1');
  });

  it('closes and reverts the field when focus leaves (keyboard tab-out)', async () => {
    const c = await render(<Select value="a5" onChange={() => {}} groups={bigGroups} allowEmpty="(none)" />);
    const input = c.querySelector('.fc-combobox input') as HTMLInputElement;
    await type(input, 'beta'); // opens and shows the query
    expect(c.querySelector('.fc-picker-list')).not.toBeNull();

    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(c.querySelector('.fc-picker-list')).toBeNull(); // closed
    expect((c.querySelector('.fc-combobox input') as HTMLInputElement).value).toBe('Alpha 5'); // reverted
  });

  it('offers the allow-empty entry and clears the value when picked', async () => {
    const onChange = vi.fn();
    const c = await render(<Select value="a1" onChange={onChange} groups={bigGroups} allowEmpty="(none)" />);
    const input = c.querySelector('.fc-combobox input') as HTMLInputElement;
    await type(input, 'none');
    const opts = Array.from(c.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent);
    expect(opts).toEqual(['(none)']);
    await fire(c.querySelector('.fc-picker-list .rj-item')!, 'click');
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('opens at the chosen item, and Enter never replaces a value that is not an option', async () => {
    const key = (el: Element, k: string) => act(async () => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
    // The chosen value is highlighted on open.
    const onChange = vi.fn();
    let c = await render(<Select value="b3" onChange={onChange} groups={bigGroups} />);
    let input = c.querySelector('.fc-combobox input') as HTMLInputElement;
    await act(async () => { input.focus(); input.click(); });
    expect(c.querySelector('.fc-picker-list [aria-selected="true"]')?.textContent).toBe('Beta 3');
    // A value outside the options: nothing is highlighted, and Enter changes nothing.
    const onUnknown = vi.fn();
    c = await render(<Select value="CUSTOM_THING" onChange={onUnknown} groups={bigGroups} />);
    input = c.querySelector('.fc-combobox input') as HTMLInputElement;
    await act(async () => { input.focus(); input.click(); });
    expect(c.querySelector('.fc-picker-list [aria-selected="true"]')).toBeNull();
    await key(input, 'Enter');
    expect(onUnknown).not.toHaveBeenCalled();
  });

  describe('opening, choosing and leaving', () => {
    const units = ['Archer', 'Scout', 'Warrior', 'Settler', 'Worker', 'Spearman', 'Trireme', 'Horseman', 'Knight'].map((l) => ({ value: `UNIT_${l.toUpperCase()}`, label: l }));
    const setUp = async (options = units, value = 'UNIT_ARCHER') => {
      const chosen: string[] = [];
      function Box() {
        const [v, set] = useState(value);
        return <form onSubmit={(e) => { e.preventDefault(); chosen.push('submitted'); }}>
          <Select value={v} options={options} label="Unit" onChange={(x) => { chosen.push(x); set(x); }} /><button type="button">Next</button></form>;
      }
      const c = await render(<Box />);
      const input = c.querySelector<HTMLInputElement>('input')!;
      return { c, input, chosen, open: () => input.getAttribute('aria-expanded') === 'true', option: (name: string) => [...c.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === name)!,
        enter: () => act(async () => input.focus()), leave: () => act(async () => c.querySelector<HTMLElement>('form > button')!.focus()), said: () => c.querySelector('[role=status]')!.textContent };
    };

    it('the focus alone opens nothing, and selects the words so a letter replaces them; a press or an arrow opens at the choice', async () => {
      const { c, input, open, enter } = await setUp();
      await enter();
      expect(open()).toBe(false);
      expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'Archer'.length]);
      for (const k of ['ArrowDown', 'ArrowUp']) {
        await key(input, { key: k });
        expect(open(), k).toBe(true);
        expect(c.querySelector('[aria-selected=true]')!.textContent, k).toBe('Archer');
        await key(input, { key: 'Escape' });
      }
      await fire(input, 'click');
      expect(open()).toBe(true);
    });

    it('a press on a choice takes nothing until it is let go there, and never the focus', async () => {
      const { input, option, enter, chosen, open } = await setUp();
      await enter();
      await fire(input, 'click');
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      await act(async () => void option('Knight').dispatchEvent(press));
      expect(press.defaultPrevented).toBe(true);
      expect(chosen).toEqual([]);
      expect(open()).toBe(true);
      await fire(option('Knight'), 'click');
      expect(chosen).toEqual(['UNIT_KNIGHT']);
      expect(document.activeElement).toBe(input);
    });

    it('left with a whole name typed, takes it, once', async () => {
      const { input, enter, leave, chosen, said } = await setUp();
      await enter();
      await type(input, 'knight');
      await leave();
      expect(chosen).toEqual(['UNIT_KNIGHT']);
      expect(input.value).toBe('Knight');
      expect(said()).toBe('');
      // The one it has already is no change.
      await enter();
      await type(input, 'Knight');
      await leave();
      expect(chosen).toEqual(['UNIT_KNIGHT']);
    });

    it('the name is whole without what the app adds to it, and by the game’s own name', async () => {
      const { input, enter, leave, chosen } = await setUp([...units, { value: 'UNIT_INQUISITOR', label: 'Inquisitor (Gods and Kings or Brave New World)' }, { value: 'UNIT_MAYAN_ATLATLIST', label: 'Atlatlist — Maya’s unique Archer (Gods and Kings)' }]);
      for (const text of ['Inquisitor', 'atlatlist', 'UNIT_WARRIOR', 'Archer']) {
        await enter();
        await type(input, text);
        await leave();
      }
      expect(chosen).toEqual(['UNIT_INQUISITOR', 'UNIT_MAYAN_ATLATLIST', 'UNIT_WARRIOR', 'UNIT_ARCHER']);
    });

    it('left with other words, changes nothing and says so until it is used again', async () => {
      const { input, enter, leave, chosen, said } = await setUp();
      await enter();
      await type(input, 'Knig');
      await leave();
      expect(chosen).toEqual([]);
      expect(input.value).toBe('Archer');
      expect(said()).toBe('“Knig” was not chosen, so this is still “Archer”. Choose from the list.');
      await fire(input, 'click');
      expect(said()).toBe('');
      // Escape drops what was typed.
      await type(input, 'Knight');
      await key(input, { key: 'Escape' });
      await leave();
      expect(chosen).toEqual([]);
      expect(said()).toBe('');
    });

    it('a name two choices have is not guessed at', async () => {
      const { input, enter, leave, chosen, said } = await setUp([...units, { value: 'UNIT_KNIGHT_2', label: 'Knight' }]);
      await enter();
      await type(input, 'Knight');
      await leave();
      expect(chosen).toEqual([]);
      expect(said()).toContain('“Knight” was not chosen');
    });

    it('Enter is not the form’s while the list is open, with nothing to take', async () => {
      const { input, enter } = await setUp();
      await enter();
      await type(input, 'nothing like it');
      const press = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      await act(async () => void input.dispatchEvent(press));
      expect(press.defaultPrevented).toBe(true);
    });

    it('two choices with one value are both drawn, and a search leaves none of them behind', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { c, input } = await setUp([{ value: 'UNIT_SAME', label: 'Same' }, { value: 'UNIT_SAME', label: 'Same' }, ...units]);
      const drawn = () => [...c.querySelectorAll('[role=option]')].map((o) => o.textContent);
      await type(input, 'same');
      expect(drawn()).toEqual(['Same', 'Same']);
      await type(input, 'knight');
      expect(drawn()).toEqual(['Knight']);
      const short = await render(<Select value="" onChange={() => {}} options={[{ value: 'a', label: 'A' }, { value: 'a', label: 'A' }]} />);
      expect(short.querySelectorAll('option')).toHaveLength(3);
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    });
  });
});
