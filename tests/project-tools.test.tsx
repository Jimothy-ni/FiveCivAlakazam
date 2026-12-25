// @vitest-environment jsdom
import { act } from 'react';
import { expect, it } from 'vitest';
import { newProject } from '../src/core/factory';
import { buttonByText, click, mountApp, openAdd } from './support/renderer';

it('routes media problems from export and imports a map without creating a component', async () => {
  const project = newProject('Map test', 'A');
  project.pack = { files: [{ sourceAssetId: 'no-file', purpose: 'support', name: 'Trees.dds', target: '' }] };
  const c = await mountApp(project, { saveMedia: async (_, name) => ({
    id: 'one', originalName: name, fileName: 'one.pack', width: 0, height: 0,
  }) });
  await click(c.querySelector('#export-blocked-show')!);
  expect(c.querySelector('#editor-heading')?.textContent).toBe('Maps and media');
  // The problem's "Go to" opened the file's row.
  await click(buttonByText(c, 'Remove from mod')!);
  const sidebar = c.querySelector('#side')!;
  // Maps and media is always in the side list, as a place; with no files it shows no count.
  expect(buttonByText(sidebar, 'Maps and media')).toBeDefined();
  expect(buttonByText(sidebar, /^Maps and media\d/)).toBeUndefined();
  await openAdd(c, 'Add files');
  const input = c.querySelector<HTMLInputElement>('input[type=file]')!;
  const source = { name:'Winding.lua', size:42, arrayBuffer:async () => new TextEncoder().encode('function GetMapScriptInfo() return { Name = "Winding" } end').buffer };
  Object.defineProperty(input, 'files', { value:[source] });
  await act(async () => { input.dispatchEvent(new Event('change', {bubbles:true})); });
  expect(c.querySelector('#main')?.textContent).toContain('Winding.lua');
  expect(c.querySelector('#export-blocked-show')).toBeNull();
  await click(buttonByText(sidebar, /^Mod properties/)!);
  expect(sidebar.querySelectorAll('.fc-side-section .fc-nav')).toHaveLength(0);
  expect(buttonByText(sidebar, /^Maps and media1 file$/)).toBeDefined();
  await click(buttonByText(sidebar, /^Maps and media/)!);
  expect(c.querySelector('#main')?.textContent).toContain('Winding.lua');
});

it('a 3D model says why features are missing only when the project has a feature the choice leaves out', async () => {
  const { newTweak } = await import('../src/core/factory');
  const { FEATURE_MODEL_WHY } = await import('../src/core/packFiles');
  const shown = async (area: string, existing: string) => {
    const project = newProject('Models', 'A');
    const t = newTweak('Item');
    t.area = area as typeof t.area;
    t.row = { existing };
    project.components.push(t);
    project.pack = { files: [{ sourceAssetId: 'm', purpose: 'model', name: 'Thing.fxsxml', target: '' }] };
    const c = await mountApp(project);
    await click(buttonByText(c.querySelector('.fc-side')!, /^Maps and media/)!);
    await click(buttonByText(c, /Thing.fxsxml/)!);
    expect(c.querySelector('h1')?.textContent).toBe('Maps and media');
    return c.textContent!.includes(FEATURE_MODEL_WHY);
  };
  // A forest is painted with the land: it is not offered, and the note says why.
  expect(await shown('feature', 'FEATURE_FOREST')).toBe(true);
  // A unit's model: nothing about features.
  expect(await shown('unit', 'UNIT_WARRIOR')).toBe(false);
  // A natural wonder is offered: nothing is missing.
  expect(await shown('feature', 'FEATURE_KILIMANJARO')).toBe(false);
});
