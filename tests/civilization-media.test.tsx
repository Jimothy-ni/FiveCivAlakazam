// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { newCivilization, newProject, newResource } from '../src/core/factory';
import { buttonByText, click, mountApp } from './support/renderer';
import { mp3, png } from './support/media';

const image = (id: string) => ({id, originalName:id + '.png', fileName:id + '.png', width:512, height:512});

async function mountProject(withFiles = false, secondResource = false) {
  const project = newProject('Civilization media', 'Test');
  const civ = newCivilization('Atlantis');
  civ.assets = {icon:'Falcon',alphaIcon:'Independent',peaceMusic:'Calm'};
  project.assets.push(image('Falcon'), image('Independent'), {id:'Calm',originalName:'Calm.mp3',fileName:'Calm.wav',width:0,height:0,duration:3});
  const resource = newResource('Amber');
  project.components.push(civ, resource);
  if (secondResource) project.components.push(newResource('Coral'));
  if (withFiles) {
    project.assets.push({id:'glyph', originalName:'Lost.png', fileName:'glyph.pack', width:0, height:0});
    project.pack = {files:[{name:'Lost.png',sourceAssetId:'glyph',purpose:'glyph',target:'removed-resource'}]};
  }
  const app = await mountApp(project, {
    importAsset: async () => image('Sun'),
    saveMedia: async (_, name, _bytes, kind) => ({...image(name),originalName:name,fileName:name + '.' + kind}),
  });
  const main = app.querySelector<HTMLElement>('#main')!;
  const sidebar = app.querySelector<HTMLElement>('.fc-side')!;
  const basics = () => click(buttonByText(sidebar, /Atlantis/)!);
  return { main, sidebar, basics, resource };
}

async function select(input: HTMLSelectElement, value: string) {
  await act(async () => {
    input.value = value;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
}

async function drop(main: HTMLElement, name: string, content: string | Uint8Array) {
  const event = new Event('drop', {bubbles:true,cancelable:true});
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : Uint8Array.from(content);
  Object.defineProperty(event, 'dataTransfer', {value:{files:[{name,size:bytes.length,arrayBuffer:async () => bytes.buffer}]}});
  await act(async () => { main.querySelector('.fc-file-drop')!.dispatchEvent(event); });
}

it('only offers Animated leader for XML that contains a scene, including after switching to support', async () => {
  const { main, sidebar } = await mountProject();
  await click(buttonByText(sidebar,'Add to your mod')!);
  await click(buttonByText(main,'Add files')!);
  await drop(main, 'Buildings.xml', '<GameData><Buildings/></GameData>');
  await click(buttonByText(main, /Buildings.xml/)!);
  const use = () => main.querySelector<HTMLSelectElement>('.fc-pack-item select')!;
  expect(use().value).toBe('support');
  expect([...use().options].map(o => o.value)).toEqual(['building', 'support']);
  await drop(main, 'Jane.xml', '<LeaderScene FallbackImage="Jane.dds"/>');
  expect(use().value).toBe('scene');
  await select(use(), 'support');
  await select(use(), 'scene');
  expect(use().value).toBe('scene');
});

it('keeps incompatible PNGs unassigned and separates era, tag and supporting audio from diplomacy', async () => {
  const { main, sidebar, basics } = await mountProject();
  expect(buttonByText(sidebar,'Maps and media')).toBeDefined();
  await click(buttonByText(sidebar,'Add to your mod')!);
  await click(buttonByText(main,'Add files')!);
  expect(main.querySelector('.fc-design, .fc-sound-drop')).toBeNull();
  expect(main.textContent).toContain('Basics');
  await drop(main,'Logo.png',png(4,4));
  expect(main.querySelectorAll<HTMLSelectElement>('.fc-pack-item select')[1]!.value).toBe('');
  expect(buttonByText(main,/Logo.png/)!.textContent).not.toContain('Amber');
  await drop(main,'Ocean.mp3',mp3(2));
  const row = main.querySelectorAll('.fc-pack-item')[1]!;
  const purpose = row.querySelector('select')!;
  // A recording starts as civilization music: era music is probably silent.
  expect(purpose.value).toBe('track');
  expect(row.textContent).toContain('does not set a leader theme');
  expect(row.querySelector('button')?.textContent).toContain('not a leader theme');
  // Era music is offered only on a file already set to it.
  expect([...purpose.options].map((o) => o.value)).toEqual(['track', 'unitSound', 'support']);
  for (const [value, message] of [['track','not a leader theme'],['support','the game does not play it by itself']] as const) {
    await select(purpose, value);
    if (value === 'track') expect(row.querySelectorAll('select')[1]!.value).toBe('');
    expect(row.querySelector('button')?.textContent).toContain(message);
  }
  await basics();
  expect(main.querySelector('[data-field="assets.peaceMusic"]')?.textContent).toContain('Calm.mp3');
  await click(buttonByText(sidebar, /^Maps and media/)!);
  expect(buttonByText(main,/Ocean.mp3/)?.textContent).toContain('the game does not play it by itself');
});

it('keeps a file with a missing target available for reassignment without picking the only remaining resource', async () => {
  const { main, sidebar, resource, basics } = await mountProject(true);
  await click(buttonByText(sidebar,/^Maps and media/)!);
  const file = buttonByText(main,/^Lost.png/)!;
  expect(file.textContent).toContain('Choose an item');
  await click(file);
  const target = main.querySelectorAll<HTMLSelectElement>('.fc-pack-item select')[1]!;
  expect(target.value).toBe('');
  await select(target, resource.id);
  await basics();
  await click(buttonByText(sidebar,/^Maps and media/)!);
  expect(buttonByText(main,/Lost.png/)?.textContent).toContain('Amber');
});

it('edits the three recordings in Basics and makes symbol removal explicit after a colour replacement', async () => {
  const { main, basics } = await mountProject();
  await basics();
  for (const slot of ['peaceMusic','warMusic','narration']) expect(main.querySelector('[data-field="assets.' + slot + '"] .fc-sound-drop')).toBeTruthy();
  await click(main.querySelector('[aria-label="Remove Leader music at peace"]')!);
  expect(main.querySelector('[data-field="assets.peaceMusic"]')?.textContent).not.toContain('Calm.mp3');
  await click(buttonByText(main.querySelector('[data-field="assets.icon"]')!,/Replace image/)!);
  expect(main.querySelector('[data-field="assets.icon"]')?.textContent).toContain('Sun.png');
  expect(main.querySelector('[data-field="assets.icon"]')?.textContent).toContain('Independent.png');
  expect(main.querySelector('[data-field="assets.alphaIcon"]')?.textContent).toContain('Independent.png');
  await click(buttonByText(main,/Remove separate symbol/)!);
  expect(main.querySelector('[data-field="assets.alphaIcon"]')?.textContent).not.toContain('Independent.png');
});

it('lets the Basics designer keep an independently imported symbol', async () => {
  const { main, basics } = await mountProject();
  await basics();
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(cb => cb({arrayBuffer:async () => new ArrayBuffer(1)} as Blob));
  try {
    await click(buttonByText(main,/Design civilization icon/)!);
    await click(main.querySelector('.fc-studio input[type=checkbox]')!);
    await click(buttonByText(main,'Use icon and keep symbol')!);
    expect(main.querySelector('[data-field="assets.icon"]')?.textContent).toContain('Sun medallion.png');
    expect(main.querySelector('[data-field="assets.alphaIcon"]')?.textContent).toContain('Independent.png');
  } finally {
    vi.restoreAllMocks();
  }
});

it('marks the eligible origin by ID without choosing an owner or changing the file purpose', async () => {
  const { main, sidebar, resource } = await mountProject(false, true);
  await click(buttonByText(sidebar, /^Amber/)!);
  await click(buttonByText(sidebar, 'Add to your mod')!);
  await click(buttonByText(main, 'Add files')!);
  await drop(main, 'Stone.png',png(4,4));
  const [purpose, owner] = main.querySelectorAll<HTMLSelectElement>('.fc-pack-item select');
  expect(purpose!.value).toBe('glyph');
  expect(owner!.value).toBe('');
  const matches = Array.from(owner!.options).filter(o => o.textContent?.includes('where you started'));
  expect(matches.map(o => o.value)).toEqual([resource.id]);
  const other = Array.from(owner!.options).find(o => o.textContent === 'Coral')!;
  await select(owner!, other.value);
  expect(buttonByText(main, /Stone.png/)?.textContent).toContain('Coral');
  await select(owner!, resource.id);
  expect(buttonByText(main, /Stone.png/)?.textContent).toContain('Amber');
});
