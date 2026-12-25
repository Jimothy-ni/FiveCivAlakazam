// @vitest-environment jsdom
/**
 * An item's background sound on the map is where a beginner looks, under "Sound" on a change
 * to a game terrain and on a new improvement's Text tab, beside its icon; a unit model's sound and civilization music
 * are chosen under Maps and media (tests/model-sounds-and-maps.test.ts has what each writes).
 */
import { act } from 'react';
import { expect, it } from 'vitest';
import { newImprovement, newProject, newTweak } from '../src/core/factory';
import { buttonByText, click, mountApp } from './support/renderer';
import { readMapScriptInfo } from '../src/core/mapScriptInfo';
import { newMapPack } from '../src/core/mapPacks';
import { mp3 } from './support/media';

async function mount() {
  const project = newProject('Sound places', 'Test');
  const grass = newTweak('Quiet grass');
  grass.area = 'terrain';
  grass.row = { existing: 'TERRAIN_GRASS' };
  grass.assets = { ambience: 'Wind' };
  const orchard = newImprovement('Orchard');
  project.components.push(grass, orchard);
  project.assets.push({ id: 'Wind', originalName: 'Wind.wav', fileName: 'Wind.wav', width: 0, height: 0, duration: 3 });
  const app = await mountApp(project, {
    saveMedia: async (_, name, _bytes, kind) => ({ id: name, originalName: name, fileName: name + '.' + kind, width: 0, height: 0 }),
  });
  return { app, main: app.querySelector<HTMLElement>('#main')!, sidebar: app.querySelector<HTMLElement>('.fc-side')! };
}

it('offers both recordings under Sound on a change to a game terrain, with the one set', async () => {
  const { main, sidebar } = await mount();
  await click(buttonByText(sidebar, /Quiet grass/)!);
  expect(main.textContent).toContain('Sound');
  const bed = main.querySelector('[data-field="assets.ambience"]');
  const now = main.querySelector('[data-field="assets.ambienceSound"]');
  expect(bed?.textContent).toContain('Background sound on the map');
  expect(bed?.textContent).toContain('Wind.wav');
  expect(now?.textContent).toContain('Now-and-then sound on the map');
  expect(bed?.textContent).toContain('ot tried in a game yet');
});

it('offers them on a new improvement’s “Text, art and sound” tab, beside its icon', async () => {
  const { main, sidebar } = await mount();
  await click(buttonByText(sidebar, /Orchard/)!);
  const tab = [...main.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => /Text, art and sound/.test(t.textContent ?? ''));
  expect(tab).toBeDefined();
  await act(async () => { tab!.click(); });
  expect(main.querySelector('[data-field="assets.ambience"]')).not.toBeNull();
  expect(main.querySelector('[data-field="assets.ambienceSound"]')).not.toBeNull();
});

it('Maps and media offers a recording as civilization music or a model’s sound, in that order', async () => {
  const { main, sidebar } = await mount();
  await click(buttonByText(sidebar, 'Add to your mod')!);
  await click(buttonByText(main, 'Add files')!);
  const event = new Event('drop', { bubbles: true, cancelable: true });
  const bytes = Uint8Array.from(mp3(2));
  Object.defineProperty(event, 'dataTransfer', { value: { files: [{ name: 'Howl.mp3', size: bytes.length, arrayBuffer: async () => bytes.buffer }] } });
  await act(async () => { main.querySelector('.fc-file-drop')!.dispatchEvent(event); });
  const use = main.querySelector<HTMLSelectElement>('.fc-pack-item select')!;
  // Era music, probably silent, only for a file already set to it.
  expect([...use.options].map((o) => o.value)).toEqual(['track', 'unitSound', 'support']);
  await act(async () => { use.value = 'unitSound'; use.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(main.textContent).toContain('Sound in the model');
  expect(main.textContent).toContain('Add the model’s trigger file');
  // The leader-theme notice is for civilization music only.
  expect(main.textContent).not.toContain('does not set a leader theme');
});

/** A project with files under Maps and media: a map script whose declaration has problems, a trigger file and a sound. */
async function mountMedia() {
  const project = newProject('Media review', 'Test', { typePrefix: 'MR' });
  const mapInfo = readMapScriptInfo('function GetMapScriptInfo() return { Name = "Wild", Bogus = 1, CustomOptions = { { Name = "Size", Values = { "A", "B" }, DefaultValue = 5 } } } end');
  project.pack = { files: [
    { purpose: 'support', name: 'fx_wolf.ftsxml', target: '', sourceAssetId: 't', sounds: ['AS3D_UNIT_WOLF_BITE', 'AS3D_UNIT_WOLF_HOWL_VOX'] },
    { purpose: 'unitSound', name: 'Bite.wav', target: '', tag: 'AS3D_UNIT_WOLF_BITE', sourceAssetId: 'b' },
    { purpose: 'unitSound', name: 'Howl.wav', target: '', sourceAssetId: 'h' },
    { purpose: 'map', name: 'Wild.lua', target: '', sourceAssetId: 'w', map: { ...newMapPack('Maps/Wild.lua'), name: 'Wild' }, mapInfo },
  ] };
  for (const f of project.pack.files) project.assets.push({ id: f.sourceAssetId, fileName: f.sourceAssetId + '.pack', originalName: f.name, width: 0, height: 0 });
  const app = await mountApp(project);
  return { app, main: app.querySelector<HTMLElement>('#main')!, sidebar: app.querySelector<HTMLElement>('.fc-side')! };
}

it('a problem about one file under Maps and media opens that file’s row, from the whole mod’s problems', async () => {
  const { app, main, sidebar } = await mountMedia();
  await click(buttonByText(sidebar, /Media review|Mod properties/)!);
  const problems = app.querySelector<HTMLElement>('#preview .fc-problems-fold')!;
  problems.setAttribute('open', '');
  const item = [...problems.querySelectorAll('li')].find((li) => li.textContent?.includes('which setup does not read'))!;
  await click(buttonByText(item, /Open Maps and media/)!);
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const row = main.querySelector<HTMLElement>('[data-file="Wild.lua"]')!;
  expect(row.querySelector('button[aria-expanded]')!.getAttribute('aria-expanded')).toBe('true');
  expect(document.activeElement).toBe(row.querySelector('button[aria-expanded]'));
  // Its warnings sit beside their lines in "What setup will show", in plain words.
  const panel = row.querySelector('[aria-label="What setup will show"]')!;
  const size = [...panel.querySelectorAll('li')].find((li) => li.textContent?.startsWith('Option: Size'))!;
  expect(size.textContent).toContain('starts on value 5, but it has 2 values');
  expect(panel.textContent).not.toMatch(/GetMapScriptInfo|DefaultValue|RequiredDLC/);
  expect(panel.textContent).toContain('Setup shows the script’s own name');
});

it('a model’s sound is chosen by readable words, without the names another recording took, with its level', async () => {
  const { main, sidebar } = await mountMedia();
  await click(buttonByText(sidebar, /^Maps and media/)!);
  await click(buttonByText(main, /^Howl\.wav/)!);
  const row = main.querySelector<HTMLElement>('[data-file="Howl.wav"]')!;
  const name = [...row.querySelectorAll('select')][1]!;
  // AS3D_UNIT_WOLF_BITE is taken by Bite.wav.
  expect([...name.options].map((o) => [o.value, o.textContent])).toEqual([['', 'Choose…'], ['AS3D_UNIT_WOLF_HOWL_VOX', 'Wolf howl voice']]);
  await act(async () => { name.value = 'AS3D_UNIT_WOLF_HOWL_VOX'; name.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(row.querySelector('code')?.textContent).toBe('AS3D_UNIT_WOLF_HOWL_VOX');
  expect(row.textContent).toContain('Voice (35 to 60');
});

it('civilization music says what it plays with, the game’s sets by civilization, instead of a code name box', async () => {
  const project = newProject('Music review', 'Test', { typePrefix: 'MR' });
  const england = newTweak('England');
  england.area = 'civilization';
  england.row = { existing: 'CIVILIZATION_ENGLAND' };
  project.components.push(england);
  project.pack = { files: [{ purpose: 'track', name: 'Calm.ogg', target: england.id, sourceAssetId: 'c' }] };
  project.assets.push({ id: 'c', fileName: 'c.pack', originalName: 'Calm.ogg', width: 0, height: 0 });
  const app = await mountApp(project);
  const main = app.querySelector<HTMLElement>('#main')!;
  await click(buttonByText(app.querySelector<HTMLElement>('.fc-side')!, /^Maps and media/)!);
  await click(buttonByText(main, /^Calm\.ogg/)!);
  expect(main.textContent).toContain('Plays with');
  expect(main.textContent).not.toContain('Music name');
});

it('“Add to your mod” search for a map script opens Maps and media with that use chosen', async () => {
  const { main, sidebar } = await mount();
  await click(buttonByText(sidebar, 'Add to your mod')!);
  const search = main.querySelector<HTMLInputElement>('input[type=search]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'map script');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(buttonByText(main, /Add a file to Maps and media: Map or map script/)!);
  expect(main.querySelector('h1')?.textContent).toBe('Maps and media');
  expect(main.textContent).toContain('Add a file to use as Map or map script');
});
