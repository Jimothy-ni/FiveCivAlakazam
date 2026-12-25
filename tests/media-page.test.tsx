// @vitest-environment jsdom
/**
 * Maps and media, as a person uses it: what a batch with a bad file says, what the page reads from a model's and a
 * script's files, and a recording's name when its use changes.
 */
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FiveCamApi } from '../src/preload/api';
import type { ModProject } from '../src/core/types';
import { newProject, newTweak } from '../src/core/factory';
import { needsFirst, purposes, type PackFile } from '../src/core/packFiles';
import { packTargets } from '../src/core/packPlan';
import { buttonByText, chooseOption, click, key, mountApp, unmountAll } from './support/renderer';
import { dds, wav } from './support/media';

const saveMedia: FiveCamApi['saveMedia'] = async (_dir, name, _bytes, kind) => ({ id: name, originalName: name, fileName: `${name}.${kind}`, width: 0, height: 0 });

async function openMedia(project: ModProject, overrides: Partial<FiveCamApi> = {}) {
  const app = await mountApp(project, { saveMedia, ...overrides });
  await click(buttonByText(app.querySelector<HTMLElement>('.fc-side')!, /^Maps and media/)!);
  return { app, main: app.querySelector<HTMLElement>('#main')! };
}
async function drop(main: HTMLElement, files: Record<string, string | Uint8Array>) {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { files: Object.entries(files).map(([name, data]) => {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    return { name, size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
  }) } });
  await act(async () => { main.querySelector('.fc-file-drop')!.dispatchEvent(event); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const status = (main: HTMLElement) => main.querySelector('.fc-file-drop + [role=status]')!.textContent!;
const row = (main: HTMLElement, name: string) => main.querySelector<HTMLElement>(`[data-file="${name}"]`)!;
const box = (at: HTMLElement, label: string) => [...at.querySelectorAll('label')].find((l) => l.textContent?.startsWith(label))?.control;
const field = (at: HTMLElement, label: string) => {
  const found = box(at, label);
  return found instanceof HTMLSelectElement ? found : undefined;
};

describe('a file with nothing in the mod to use it', () => {
  it('names what that use needs', async () => {
    const project = newProject('Icons', 'A');
    project.pack = { files: [{ name: 'Small.png', sourceAssetId: 'x', purpose: 'glyph', target: '' } as PackFile] };
    const { main } = await openMedia(project);
    const open = main.querySelector<HTMLButtonElement>('[data-file="Small.png"] button[aria-expanded="false"]');
    if (open) await click(open);
    expect(row(main, 'Small.png').textContent).toContain('Add a resource or a religion first');
  });

  it('every use that needs an item has its own words', () => {
    const empty = newProject('Icons', 'A');
    for (const purpose of Object.keys(purposes) as PackFile['purpose'][]) {
      if (purpose === 'map' || purpose === 'support' || purpose === 'unitSound' || packTargets(empty, purpose).length) continue;
      expect(needsFirst[purpose], purpose).toBeTruthy();
    }
  });
});

describe('a batch with a file that cannot be used', () => {
  it('says what is wrong with that file and adds the others', async () => {
    const { main } = await openMedia(newProject('Batch', 'A'));
    await drop(main, { 'Cut.dds': dds(16, 16).subarray(0, -1), 'Whole.dds': dds(16, 16), 'Quiet.wav': wav(0) });
    expect(status(main)).toMatch(/^Cut\.dds: This texture is incomplete/m);
    expect(status(main)).toMatch(/^Quiet\.wav: This recording has no sound in it/m);
    expect(status(main)).not.toContain('Whole.dds');
    expect(row(main, 'Whole.dds')).toBeTruthy();
    expect(row(main, 'Cut.dds')).toBeNull();
  });

  it('passes on what the main process says, but never a system message or a folder', async () => {
    const save = vi.fn(async (_dir: string, name: string): Promise<never> => {
      throw new Error(name === 'A.dds' ? 'There is no room.' : "EACCES: permission denied, open '/home/me/x.pack'");
    });
    const { main } = await openMedia(newProject('Batch', 'A'), { saveMedia: save });
    await drop(main, { 'A.dds': dds(4, 4), 'B.dds': dds(4, 4) });
    expect(status(main)).toContain('A.dds: There is no room.');
    expect(status(main)).toContain('B.dds: Could not import this file.');
    expect(status(main)).not.toMatch(/EACCES|\/home/);
  });
});

describe('what the page reads from a file', () => {
  it('a model’s sounds and companions, not what a comment mentions', async () => {
    const { main } = await openMedia(newProject('Model', 'A'));
    await drop(main, {
      'Puffin.fxsxml': '<Asset><!-- was "old.dds" --><Mesh file="Art\\Puffin.gr2"/><Texture>Beak.dds</Texture></Asset>',
      'Puffin.ftsxml': `<t><trigger type='FTimedTriggerSound' event='AS3D_UNIT_PUFFIN_CRY'/><!-- <trigger type="FTimedTriggerSound" event="AS3D_UNIT_PUFFIN_OLD"/> --></t>`,
    });
    expect(main.textContent).toContain('Puffin.fxsxml uses files that are not in the mod: Puffin.gr2, Beak.dds.');
    expect(main.textContent).toContain('AS3D_UNIT_PUFFIN_CRY');
    expect(main.textContent).not.toMatch(/old\.dds|PUFFIN_OLD/);
  });

  it('a script that only mentions the map function is a helper, and can still be made the map', async () => {
    const { main } = await openMedia(newProject('Scripts', 'A'));
    await drop(main, { 'Helper.lua': '-- helper for GetMapScriptInfo\nfunction MakeTerrain() end', 'Isles.lua': 'function GetMapScriptInfo() return { ["Name"] = "Big\\032Isles" } end' });
    expect(buttonByText(main, /^Helper\.lua · Supporting file/)).toBeTruthy();
    expect(row(main, 'Isles.lua').querySelector<HTMLInputElement>('input')!.value).toBe('Big Isles');
    await click(buttonByText(main, /^Helper\.lua/)!);
    expect(row(main, 'Helper.lua').textContent).toContain('If this is your main map script');
    await chooseOption(field(row(main, 'Helper.lua'), 'Use as')!, 'map');
    expect(main.textContent).toContain('Helper.lua: This file does not hold the part that tells setup about the map.');
  });

  it('does not start the map’s name with letters it could not read', async () => {
    const { main } = await openMedia(newProject('Scripts', 'A'));
    await drop(main, { 'Isles.lua': 'function GetMapScriptInfo() return { Name = "Isles\\200" } end' });
    expect(row(main, 'Isles.lua').querySelector<HTMLInputElement>('input')!.value).toBe('Isles');
  });
});

describe('a recording’s name when its use changes', () => {
  async function recording(file: Partial<PackFile>) {
    const project = newProject('Tags', 'A', { typePrefix: 'TG' });
    const england = newTweak('England');
    england.area = 'civilization';
    england.row = { existing: 'CIVILIZATION_ENGLAND' };
    project.components.push(england);
    project.pack = { files: [
      { purpose: 'support', name: 'fx.ftsxml', target: '', sourceAssetId: 't', sounds: ['AS3D_UNIT_TG_CRY'] },
      { purpose: 'support', name: 'Cry.wav', target: '', sourceAssetId: 'c', ...file },
    ] };
    project.assets = project.pack.files.map((f) => ({ id: f.sourceAssetId, fileName: f.sourceAssetId + '.pack', originalName: f.name, width: 0, height: 0 }));
    const saves: ModProject[] = [];
    const { main } = await openMedia(project, { saveProject: async (_dir, p) => { saves.push(structuredClone(p)); } });
    await click(buttonByText(main, /^Cry\.wav/)!);
    return {
      use: (purpose: string) => chooseOption(field(row(main, 'Cry.wav'), 'Use as')!, purpose),
      choice: (label: string) => field(row(main, 'Cry.wav'), label)?.value,
      // A long list is a search box: it shows the choice's words.
      playsWith: () => (box(row(main, 'Cry.wav'), 'Plays with') as HTMLInputElement).value,
      options: (label: string) => [...field(row(main, 'Cry.wav'), label)!.options].map((o) => o.value),
      tag: async () => {
        await key(window, { key: 's', ctrlKey: true });
        await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
        return saves.at(-1)!.pack!.files[1]!.tag;
      },
    };
  }

  it('a model sound’s name does not become a set of music, and comes back with its use', async () => {
    const f = await recording({ purpose: 'unitSound', tag: 'AS3D_UNIT_TG_CRY' });
    await f.use('track');
    expect(f.playsWith()).toBe('Only this mod’s recordings');
    expect(await f.tag()).toBeUndefined();
    await f.use('support');
    await f.use('unitSound');
    expect(f.choice('Sound in the model')).toBe('AS3D_UNIT_TG_CRY');
    expect(await f.tag()).toBe('AS3D_UNIT_TG_CRY');
  });

  it('a set of music does not become a model sound, and comes back with its use', async () => {
    const f = await recording({ purpose: 'track', tag: 'AZTEC' });
    await f.use('unitSound');
    expect(f.choice('Sound in the model')).toBe('');
    expect(f.options('Sound in the model')).toEqual(['', 'AS3D_UNIT_TG_CRY']);
    await f.use('support');
    await f.use('track');
    expect(f.playsWith()).toMatch(/Aztec/);
    expect(await f.tag()).toBe('AZTEC');
  });

  it('a supporting file keeps the name for its old use, and only for that one', async () => {
    const f = await recording({ purpose: 'support', tag: 'AS3D_UNIT_TG_CRY' });
    await f.use('track');
    expect(f.playsWith()).toBe('Only this mod’s recordings');
    await unmountAll();
    const g = await recording({ purpose: 'support', tag: 'AS3D_UNIT_TG_CRY' });
    await g.use('unitSound');
    expect(g.choice('Sound in the model')).toBe('AS3D_UNIT_TG_CRY');
  });
});

it('what is wrong with the files stands above them: errors in red, then warnings in amber', async () => {
  const { main } = await openMedia(newProject('Notices', 'Me'));
  const cut = 'function GetMapScriptInfo() return { Name = "Banks" } end\nfunction GeneratePlotTypes()\n  for i = 1, 3 do\n';
  await drop(main, { 'Banks.lua': cut, 'Rivers.lua': 'function GetMapScriptInfo() return { Name = "Banks" } end\n' });
  const notices = [...main.querySelectorAll('.fc-file-drop ~ p.rj-notice')].map((p) => p.className.replace('rj-notice ', ''));
  expect(new Set(notices)).toEqual(new Set(['rj-bad', 'rj-warn']));
  expect(notices).toEqual([...notices].sort());
  expect([...main.querySelectorAll('.fc-file-drop ~ p.fc-note')].filter((p) => /may not work/.test(p.textContent!))).toEqual([]);
});
