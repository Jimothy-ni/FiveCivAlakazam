// @vitest-environment jsdom
/**
 * The startup error, which must not come
 * back after Close project, the editor problems' live region mounted
 * together with its words, number boxes that never said their range, and the
 * columns the app writes itself offered in the column pickers and groups.
 */
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import React from 'react';
import App from '../src/renderer/src/App';
import { StateProvider } from '../src/renderer/src/state';
import { Field, NumberInput } from '../src/renderer/src/ui';
import { AdvancedColumnsEditor } from '../src/renderer/src/editors/shared';
import { newEra, newProject, newUnit } from '../src/core/factory';
import { buttonByText, click, fakeFiveCam, mountApp, mountElement, render, typeInto, wait } from './support/renderer';

describe('the startup error', () => {
  it('is gone once a project opens, and does not come back after Close project', async () => {
    fakeFiveCam(null, {
      initialProject: () => Promise.reject(new Error('boom')),
      openProject: () => Promise.resolve({ projectDir: '/tmp/a', project: newProject('Alpha', 'T') }),
    });
    const c = await render(React.createElement(StateProvider, null, React.createElement(App)));
    await wait(5);
    expect(c.querySelector('[role=status]')?.textContent).toMatch(/could not be opened/);
    await click(buttonByText(c, /^Open project folder/)!);
    await wait(5);
    expect(c.querySelector('.fc-project')?.textContent).toBe('Alpha');
    await click(buttonByText(c, 'Close project')!);
    await wait(5);
    expect(c.querySelector('.fc-project')).toBeNull();
    expect(Array.from(c.querySelectorAll('[role=status]')).map((a) => a.textContent).join('')).not.toMatch(/could not be opened/);
  });
});

describe('a project recovered at startup', () => {
  it('says why, and names the damaged copy that was kept', async () => {
    const c = await mountApp(newProject('Saved', 'T'), {
      initialProject: () =>
        Promise.resolve({
          projectDir: '/tmp/x',
          project: newProject('Saved', 'T'),
          recovered: true,
          recovery: { reason: 'The project file was damaged.', details: 'Unexpected token } in JSON', damagedCopy: '/tmp/x/project.5cam.damaged-1.json' },
        }),
    });
    await wait(5);
    const editor = c.querySelector('#main')!.textContent ?? '';
    expect(editor).toMatch(/The project file was damaged\./);
    expect(editor).toMatch(/project\.5cam\.damaged-1\.json/);
    expect(editor).toMatch(/Unexpected token/);
  });
});

describe("the editor's problems", () => {
  it('mount their live region empty and fill it after', async () => {
    const project = newProject('Live', 'T');
    const unit = newUnit('Raider');
    unit.columns = { ...unit.columns, Range: 'abc' };
    project.components.push(unit);
    const c = await mountApp(project);
    const filled: Node[] = [];
    const watch = new MutationObserver((records) => {
      for (const r of records) if (r.addedNodes.length) filled.push(r.target);
    });
    watch.observe(c, { childList: true, subtree: true });
    await click(buttonByText(c.querySelector('.fc-side')!, /Raider/)!);
    await act(async () => {
      await Promise.resolve();
    });
    watch.disconnect();
    const region = c.querySelector('.editor .rj-words[role=status]')!;
    expect(region.textContent).toMatch(/error blocks export/);
    // Words added into a region already on the page: the region itself is a mutation target.
    expect(filled).toContain(region);
  });

  it('keep the same region while the problems change', async () => {
    const project = newProject('Live', 'T');
    const unit = newUnit('Raider');
    unit.columns = { ...unit.columns, Range: 'abc' };
    project.components.push(unit);
    const c = await mountApp(project);
    await click(buttonByText(c.querySelector('.fc-side')!, /Raider/)!);
    const region = c.querySelector('.editor .rj-words[role=status]')!;
    expect(region.textContent).toMatch(/error blocks export/);
    await click(buttonByText(c.querySelector('.editor .fc-problems')!, 'Go to')!);
    await wait(150);
    await typeInto(document.activeElement as HTMLInputElement, '2');
    await wait(5);
    expect(c.querySelector('.editor .rj-words[role=status]')).toBe(region);
    expect(region.textContent).not.toMatch(/error/);
  });
});

describe('a number box with a range', () => {
  it('is described by its range, and says it when a draft breaks it', async () => {
    const c = await mountElement(
      <Field label="Boldness" hint="1 to 12.">
        <NumberInput value={5} integer min={1} max={12} onChange={() => {}} />
      </Field>
    );
    const input = c.querySelector('input')!;
    const described = () => (input.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(described()).toEqual(['A whole number from 1 to 12.', '1 to 12.']);
    await typeInto(input, '40');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const rule = c.querySelector('.rj-error')!;
    expect(rule.textContent).toBe('Not saved: a whole number from 1 to 12.');
    expect(described()[0]).toBe(rule.textContent);
    await typeInto(input, '2.5');
    expect(c.querySelector('.rj-error')?.textContent).toBe('Not saved: a whole number from 1 to 12.');
  });

  it('says nothing extra when any number goes', async () => {
    const c = await mountElement(<NumberInput value={1} onChange={() => {}} label="Any" />);
    expect(c.querySelector('input')!.hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('columns the app writes itself', () => {
  const offered = async (keepManaged: boolean, query: string) => {
    const c = await mountElement(<AdvancedColumnsEditor table="Units" value={{}} onChange={() => {}} keepManaged={keepManaged} />);
    const box = c.querySelector('.fc-combobox input') as HTMLInputElement;
    await typeInto(box, query);
    return Array.from(c.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent);
  };

  it('are not offered by a column adder, except to a tweak', async () => {
    expect(await offered(false, 'Strategy')).toEqual([]);
    expect(await offered(false, 'Unit flag atlas')).toEqual([]);
    expect((await offered(true, 'Strategy')).length).toBeGreaterThan(0);
  });

  it("are left out of an editor's column groups unless one is already set", async () => {
    const project = newProject('Managed', 'T');
    project.components.push(newEra('Space'));
    const c = await mountApp(project);
    await click(buttonByText(c.querySelector('.fc-side')!, /Space/)!);
    await click(Array.from(c.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith('More settings'))!);
    const groups = Array.from(c.querySelectorAll<HTMLElement>('.fc-groups [data-fields]')).map((g) => g.dataset.fields!.split(' '));
    const all = groups.flat();
    expect(all).not.toContain('ShortDescription');
    expect(all).not.toContain('Strategy');
  });
});

describe('a number box', () => {
  const paste = async (text: string, min?: number) => {
    const got: (number | null)[] = [];
    const c = await mountElement(<NumberInput value={3} min={min} onChange={(n) => got.push(n)} />);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { getData: () => text } });
    await act(async () => { c.querySelector('input')!.dispatchEvent(event); });
    return { got, taken: event.defaultPrevented, says: c.textContent };
  };

  it('takes a number copied from the app’s own words, which have a real minus sign', async () => {
    expect((await paste('\u22121')).got).toEqual([-1]);
    expect((await paste(' \u221215 ')).got).toEqual([-15]);
  });

  it('refuses one below its lowest in words, and leaves every other paste to the browser', async () => {
    const low = await paste('\u22121', 0);
    expect(low.got).toEqual([]);
    expect(low.says).toContain('Not saved');
    for (const other of ['-1', '12', 'a\u22121']) expect((await paste(other)).taken).toBe(false);
  });
});
