// @vitest-environment jsdom
/** The tab row's keyboard behaviour (TabList): one tab stop, arrows, Home and End. */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import React from 'react';
import { TabList } from '../src/renderer/src/ui';
import { render } from './support/renderer';

describe('TabList keyboard', () => {
  it('moves with the arrow keys, Home and End, wrapping, with one tab stop', async () => {
    const tabs = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }];
    function Harness() {
      const [active, setActive] = React.useState('a');
      return <TabList label="Test" idBase="t" tabs={tabs} active={active} onSelect={setActive} />;
    }
    const c = await render(<Harness />);
    const list = c.querySelector('[role="tablist"]')!;
    const selected = () => c.querySelector('[aria-selected="true"]')!.textContent;
    const key = (k: string) => act(async () => list.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
    expect(Array.from(c.querySelectorAll('[role="tab"]')).map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    await key('ArrowRight');
    expect(selected()).toBe('B');
    expect(document.activeElement).toBe(c.querySelector('#t-tab-b')); // focus follows, in this tablist
    await key('End');
    expect(selected()).toBe('C');
    await key('ArrowRight'); // wraps
    expect(selected()).toBe('A');
    await key('ArrowLeft'); // wraps back
    expect(selected()).toBe('C');
    await key('Home');
    expect(selected()).toBe('A');
    expect(c.querySelector('#t-tab-a')!.getAttribute('aria-controls')).toBe('t-panel');
  });
});
