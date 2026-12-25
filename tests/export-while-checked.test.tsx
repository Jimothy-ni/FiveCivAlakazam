// @vitest-environment jsdom
/** What asks the shared analysis while a change still waits for it, and what of it the preview draws again. */
import { expect, it, vi } from 'vitest';
import { act } from 'react';
import { newUnit } from '../src/core/factory';
import { LARGE_MOD } from '../src/renderer/src/analysis';
import { makeBenchProject } from './perf/fixtures';
import { click, key, mountApp, typeInto, wait } from './support/renderer';

const technical = vi.hoisted(() => ({ words: '' }));
vi.mock('../src/core/analyze', async (real) => {
  const m = await real<typeof import('../src/core/analyze')>();
  return { ...m, analyzeProject: (p: Parameters<typeof m.analyzeProject>[0]) => {
    const a = m.analyzeProject(p);
    return technical.words ? { ...a, groups: { ...a.groups, components: a.groups.components.map((g) => ({ ...g, technical: [technical.words] })) } } : a;
  } };
});

const withError = () => {
  const project = makeBenchProject(LARGE_MOD);
  project.components.unshift({ ...newUnit(''), id: 'nameless' });
  return project;
};
const nameBox = (c: HTMLElement) => c.querySelector<HTMLInputElement>('.editor [data-field="name"] input')!;
const exportButton = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('#export-body > button')!;

it('Ctrl+E and the button go on to the export while the last error may be mended already', async () => {
  const exportMod = vi.fn(async () => null);
  const c = await mountApp(withError(), { exportMod });
  await click(c.querySelector('#component-rows button')!);
  await wait(200);
  expect(exportButton(c).disabled).toBe(true);
  await key(window, { key: 'e', ctrlKey: true });
  expect(document.activeElement?.id).toBe('export-blocked-show');
  expect(exportMod).not.toHaveBeenCalled();
  nameBox(c).focus();
  await typeInto(nameBox(c), 'Raider');
  expect(exportButton(c).disabled).toBe(false);
  await key(window, { key: 'e', ctrlKey: true });
  expect(exportMod).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(nameBox(c));
  await wait(300);
  // The error made again and not analysed yet: the export looks at the project itself.
  await typeInto(nameBox(c), '');
  await wait(300);
  expect(exportButton(c).disabled).toBe(true);
});

it('“Show it” goes with the last error, and the focus goes on to the export button', async () => {
  const c = await mountApp(withError());
  await click(c.querySelector('#component-rows button')!);
  await wait(200);
  await act(async () => c.querySelector<HTMLElement>('#export-blocked-show')!.focus());
  await typeInto(nameBox(c), 'Raider');
  await wait(300);
  expect(document.activeElement).toBe(exportButton(c));
});

it('the preview draws a part again when only its technical lines change', async () => {
  technical.words = 'first technical words';
  const project = makeBenchProject(2);
  const c = await mountApp(project);
  await click(c.querySelector('#component-rows button')!);
  const preview = c.querySelector('#preview')!;
  const open = async () => { for (const d of preview.querySelectorAll<HTMLDetailsElement>('details:not([open])')) await act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')); }); };
  for (let i = 0; i < 3; i++) await open();
  expect(preview.textContent).toContain('first technical words');
  technical.words = 'second technical words';
  await typeInto(nameBox(c), `${nameBox(c).value}s`);
  await wait(50);
  technical.words = '';
  expect(preview.textContent).not.toContain('first technical words');
});
