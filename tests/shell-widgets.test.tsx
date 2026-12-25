// @vitest-environment jsdom
/**
 * The Files view, the shared widgets' names and descriptions, notes outside
 * fields, badges, the side column's search, and the combobox's matching.
 */
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import React from 'react';
import { newProject, newResource } from '../src/core/factory';
import { ConfirmDialog, Field, IconPicker, NumberInput, Select, Tabs } from '../src/renderer/src/ui';
import { StateProvider, useAppDispatch } from '../src/renderer/src/state';
import type { ModProject } from '../src/core/types';
import { atlantis, buttonByText, click, key, mountApp, openAdd, mountElement, fakeFiveCam, typeInto } from './support/renderer';


const openFiles = async (c: HTMLElement) => {
  await click(Array.from(c.querySelectorAll('.fc-preview .rj-tab')).find((t) => t.textContent?.startsWith('Files'))!);
};

it('filters eight media files, removes the named match and keeps focus on the next file', async () => {
  const project = newProject('Media', 'Tester');
  const names = ['Grass', 'Water', 'Sky', 'Blue-Cloud', 'Rock', 'Rain', 'Trees', 'Blue Cloudy'];
  project.pack = {
    files: names.map(name => ({ name: name + '.dds', sourceAssetId: name, purpose: 'support', target: '' })),
  };
  const c = await mountApp(project);
  await openAdd(c, 'Add files');
  // Let chooser navigation focus its heading before the first interaction.
  await act(async () => { await new Promise(requestAnimationFrame); });
  const main = c.querySelector('#main')!;
  const find = main.querySelector<HTMLInputElement>('input[type="search"]')!;
  await typeInto(find, 'ＢＬÜＥcloud');
  expect(main.querySelectorAll('.fc-pack-item')).toHaveLength(2);
  await click(buttonByText(main, /^Blue-Cloud\.dds/)!);
  await click(buttonByText(main, 'Remove from mod')!);
  expect(document.activeElement).toBe(buttonByText(main, /^Blue Cloudy\.dds/));
  await typeInto(find, '');
  expect(main.querySelectorAll('.fc-pack-item')).toHaveLength(7);
  expect(buttonByText(main, /^Blue-Cloud\.dds/)).toBeUndefined();
  expect(buttonByText(main, /^Grass\.dds/)).toBeTruthy();
});

describe('the Files view', () => {
  it('shows line numbers, groups files by folder, and finds lines', async () => {
    const project = atlantis();
    project.components.push(newResource('Pear'), newResource('Cherry'));
    const c = await mountApp(project);
    await openFiles(c);
    const code = c.querySelector('pre.fc-file')!;
    const numbers = Array.from(code.querySelectorAll('.rj-lines .rj-n')).map((n) => n.textContent);
    expect(numbers.slice(0, 3)).toEqual(['1', '2', '3']);
    const picker = c.querySelector<HTMLInputElement>('.fc-files input[role="combobox"]')!;
    await click(picker);
    expect(c.querySelectorAll('.fc-files [role="group"]').length).toBeGreaterThan(0);
    await typeInto(picker, 'ｇＡＭＥ-TÉXT.ｘｍｌ');
    expect(c.querySelectorAll('.fc-files [role="option"]')).toHaveLength(1);
    await key(picker, { key: 'Enter' });
    expect(code.getAttribute('aria-label')).toMatch(/GameText\.xml$/i);
    const find = c.querySelector('input[aria-label="Find in this file"]') as HTMLInputElement;
    await typeInto(find, 'zzz-not-there');
    expect(c.querySelector('.fc-file-find')!.textContent).toContain('Nothing matches “zzznotthere”.');
    const firstLine = code.querySelectorAll('.rj-lines > span:not(.rj-n)')[0]!.textContent!.trim().slice(0, 6);
    await typeInto(find, firstLine);
    expect(code.querySelectorAll('.fc-hit').length).toBeGreaterThan(0);
  });

  it('copies the whole file, then says Copied', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const c = await mountApp(atlantis());
    await openFiles(c);
    const copy = c.querySelector('.fc-files .rj-copy') as HTMLButtonElement;
    expect(copy.textContent).toBe('Copy');
    // Named by the file it copies; outside the scrolling code box, so it never scrolls away.
    const path = c.querySelector('pre.fc-file')!.getAttribute('aria-label')!.replace(/^Contents of /, '');
    expect(path).toBeTruthy();
    expect(copy.getAttribute('aria-label')).toBe(`Copy ${path}`);
    expect(copy.closest('pre')).toBeNull();
    await click(copy);
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect((writeText.mock.calls[0] as unknown[])[0]).toMatch(/\S/);
    expect(copy.textContent).toBe('Copied');
    expect(copy.classList.contains('rj-copied')).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(2100);
    });
    expect(copy.textContent).toBe('Copy');
  });

  it('a failed copy says so', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true });
    const c = await mountApp(atlantis());
    await openFiles(c);
    const copy = c.querySelector('.fc-files .rj-copy') as HTMLButtonElement;
    await click(copy);
    await act(async () => {
      await Promise.resolve();
    });
    expect(copy.textContent).toBe('Copy failed');
  });
});

describe('a Field names its box by the label alone', () => {
  it('names the box by the label and describes it by the note', async () => {
    const c = await mountElement(
      <Field label="Production cost" hint="Hammers to build it. For example, 120.">
        <input type="number" defaultValue="80" />
      </Field>
    );
    const input = c.querySelector('input')!;
    const name = c.querySelector('.rj-name')!;
    const note = c.querySelector('.rj-note > [id]')!;
    expect(input.getAttribute('aria-labelledby')).toBe(name.id);
    expect(input.getAttribute('aria-describedby')).toBe(note.id);
    expect(document.getElementById(input.getAttribute('aria-labelledby')!)!.textContent).toBe('Production cost');
  });

  it('reaches the box inside the app\'s own controls, and keeps a box\'s own name', async () => {
    const c = await mountElement(
      <>
        <Field label="Range" hint="Tiles. For example, 2.">
          <NumberInput value={2} onChange={() => {}} />
        </Field>
        <Field label="Strength">
          <NumberInput value={8} onChange={() => {}} label="Melee strength" />
        </Field>
      </>
    );
    const [range, strength] = Array.from(c.querySelectorAll('input'));
    // Named by the Field's label words, and described by its note.
    const rangeName = c.querySelectorAll('.rj-field .rj-name')[0]!;
    expect(range!.getAttribute('aria-labelledby')).toBe(rangeName.id);
    expect(rangeName.textContent).toBe('Range');
    expect(range!.getAttribute('aria-describedby')).toBe(c.querySelectorAll('.rj-note > [id]')[0]!.id);
    expect(strength!.getAttribute('aria-label')).toBe('Melee strength');
    expect(strength!.hasAttribute('aria-labelledby')).toBe(false);
    expect(strength!.hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('the image picker', () => {
  const withImage = (): ModProject => {
    const project = newProject('M', 'T');
    project.assets.push({ id: 'img1', fileName: 'img1.png', originalName: 'wave.png', width: 256, height: 256 } as ModProject['assets'][number]);
    return project;
  };
  function Loaded({ project }: { project: ModProject }) {
    const dispatch = useAppDispatch();
    React.useEffect(() => dispatch({ type: 'loadProject', projectDir: '/p', project }), [dispatch, project]);
    return <IconPicker assetId="img1" onChange={() => {}} />;
  }

  it('names Remove by what it removes, and says when the image cannot be read', async () => {
    fakeFiveCam(null, { readAssetDataUrl: () => Promise.reject(new Error('ENOENT')) });
    const c = await mountElement(
      <StateProvider>
        <Loaded project={withImage()} />
      </StateProvider>
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(buttonByText(c, 'Remove')!.getAttribute('aria-label')).toBe('Remove image');
    expect(c.querySelector('.fc-icon-thumb')!.textContent).toBe('Not readable');
    expect(c.textContent).toMatch(/could not be read/);
    expect(c.textContent).not.toMatch(/No image/);
  });
});

describe('the side column and the preview', () => {
  it('uses no rj-note outside a Field, and no hover-only text', async () => {
    const c = await mountApp(atlantis(), { detectModsFolders: () => Promise.resolve(['/a/MODS', '/b/MODS']) });
    await act(async () => {
      await Promise.resolve();
    });
    const stray = Array.from(c.querySelectorAll('.rj-note')).filter((n) => !n.parentElement?.classList.contains('rj-field'));
    // The editors are another area's; the shell (side column, preview, top bar) has none.
    expect(stray.filter((n) => !n.closest('main'))).toEqual([]);
    expect(Array.from(c.querySelectorAll('.fc-side [title], .fc-preview [title]'))).toEqual([]);
    expect(c.querySelector('.fc-export details')!.textContent).toContain('/b/MODS');
  });

  it('shows a method as words, not as a long badge', async () => {
    const c = await mountApp(atlantis());
    const withMethods = c.querySelector('.fc-explain-group .fc-methods');
    expect(withMethods).not.toBeNull();
    expect(c.querySelectorAll('.fc-explain-group .rj-badge').length).toBe(0);
    expect(withMethods!.textContent).toMatch(/\(\d+ entr(?:y|ies)\)/);
    expect(withMethods!.textContent).not.toMatch(/safe/i);
  });

});

describe('the combobox finds the game\'s own names', () => {
  const units = Array.from({ length: 15 }, (_, i) => ({ value: `UNIT_TYPE_${i}`, label: `Type ${i}` })).concat([
    { value: 'UNIT_WARRIOR', label: 'Warrior' },
    { value: 'UNIT_GREAT_WAR_BOMBER', label: 'Great War Bomber' },
  ]);
  const optionsShown = (c: HTMLElement) => Array.from(c.querySelectorAll('[role=option]')).map((o) => o.textContent);

  it.each([
    ['UNIT_WARRIOR', ['Warrior']],
    ['unit warrior', ['Warrior']],
    ['great_war', ['Great War Bomber']],
    ['great   war', ['Great War Bomber']],
  ])('"%s" finds %j', async (typed, expected) => {
    const c = await mountElement(<Select value="" onChange={() => {}} options={units} label="Unit" />);
    const input = c.querySelector('input[role=combobox]') as HTMLInputElement;
    await act(async () => input.focus());
    await typeInto(input, typed);
    expect(optionsShown(c)).toEqual(expected);
  });
});

describe('dialog and tab panel', () => {
  it('two dialogs never share an id, and each is described by its message', async () => {
    const c = await mountElement(
      <>
        <ConfirmDialog title="Delete A?" message="A goes." confirmLabel="Delete" onConfirm={() => {}} onCancel={() => {}} />
        <ConfirmDialog title="Delete B?" message="B goes." confirmLabel="Delete" onConfirm={() => {}} onCancel={() => {}} />
      </>
    );
    const dialogs = Array.from(c.querySelectorAll('dialog'));
    const titles = dialogs.map((d) => d.getAttribute('aria-labelledby'));
    expect(new Set(titles).size).toBe(2);
    dialogs.forEach((d, i) => {
      expect(document.getElementById(d.getAttribute('aria-labelledby')!)!.textContent).toBe(i ? 'Delete B?' : 'Delete A?');
      expect(document.getElementById(d.getAttribute('aria-describedby')!)!.textContent).toBe(i ? 'B goes.' : 'A goes.');
    });
  });

  it('the tab panels can take focus', async () => {
    const c = await mountElement(<Tabs tabs={[{ id: 'a', label: 'A', render: () => <p>Text only</p> }, { id: 'b', label: 'B', render: () => null }]} />);
    expect(c.querySelector('[role=tabpanel]')!.getAttribute('tabindex')).toBe('0');
    const app = await mountApp(newProject('M', 'T'));
    expect(app.querySelector('.fc-preview [role=tabpanel]')!.getAttribute('tabindex')).toBe('0');
  });
});
