// @vitest-environment jsdom
/**
 * A mod's own pictures in the editors: where each picker is, that it is offered only where the game
 * shows the picture (a world wonder), that every button has a name of its own, and what "Use a different leader scene"
 * says while the leader's own picture wins.
 */
import { describe, expect, it, vi } from 'vitest';
import { newBuilding, newCivilization, newProject, newTweak } from '../src/core/factory';
import type { BuildingComponent, ModProject, TweakComponent } from '../src/core/types';
import { click, mountApp } from './support/renderer';
import { act } from 'react';
import { LEADER_PICTURE_WINS, LEADER_PICTURE_WINS_FOLLOWS } from '../src/core/schema/fieldLabels';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(project: ModProject, open: string) {
  const c = await mountApp(project, { saveProject: vi.fn(() => Promise.resolve()) });
  await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes(open))!);
  return c;
}
const tab = async (c: HTMLElement, name: string) => {
  const t = Array.from(c.querySelectorAll('.editor [role=tab]')).find((x) => x.textContent === name || x.textContent?.startsWith(name + ' '));
  expect(t, `tab ${name}`).toBeTruthy();
  await click(t!);
};
const field = (c: Element, key: string) => c.querySelector(`.editor [data-field="${key}"]`) as HTMLElement | null;
async function openFolds(c: HTMLElement) {
  await act(async () => {
    for (const d of Array.from(c.querySelectorAll('.editor details'))) {
      (d as HTMLDetailsElement).open = true;
      d.dispatchEvent(new Event('toggle'));
    }
  });
}
/** The accessible names of the editor's buttons that occur more than once. */
const duplicateNames = (c: Element) => {
  // A marked word of the game opens the same tip wherever it stands: its name may come twice.
  const names = Array.from(c.querySelectorAll('.editor button:not(.rj-help)')).map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');
  return names.filter((n, i) => names.indexOf(n) !== i);
};

describe('a new civilization', () => {
  it('offers its map picture and its leader picture under More pictures, each button named for its picture', async () => {
    const p = newProject('Civ', 'T');
    p.components.push(newCivilization('Atlantis'));
    const c = await mount(p, 'Atlantis');
    await openFolds(c);
    for (const key of ['assets.map', 'ext.leader.assets.scene']) expect(field(c, key), key).toBeTruthy();
    const buttons = Array.from(c.querySelectorAll('.editor button')).map((b) => b.getAttribute('aria-label'));
    expect(buttons).toEqual(expect.arrayContaining(['Import PNG for Map picture…', 'Import PNG for Leader picture…']));
    expect(duplicateNames(c)).toEqual([]);
    // No picture yet: the scene choice says nothing about one.
    expect(c.textContent).not.toContain(LEADER_PICTURE_WINS);
    expect(c.textContent).not.toContain(LEADER_PICTURE_WINS_FOLLOWS);
  });

  it('with its leader picture set, More pictures starts open and the scene choice says the picture is shown instead', async () => {
    const p = newProject('Civ', 'T');
    const civ = newCivilization('Atlantis');
    p.assets.push({ id: 'scene', fileName: 'scene.png', originalName: 'leader.png', width: 1600, height: 900 });
    civ.ext.leader.assets = { ...civ.ext.leader.assets, scene: 'scene' };
    p.components.push(civ);
    const c = await mount(p, 'Atlantis');
    const more = Array.from(c.querySelectorAll('.editor details')).find((d) => d.querySelector('summary')?.textContent === 'More pictures') as HTMLDetailsElement;
    expect(more.open).toBe(true);
    const scene = field(c, 'ext.borrowSceneFromLeader')!;
    // No scene chosen here (it follows Looks like): the note says so, without promising a kept choice.
    expect(scene.textContent).toContain(LEADER_PICTURE_WINS_FOLLOWS);
    expect(scene.textContent).not.toContain(LEADER_PICTURE_WINS);
    // The select stays: the choice is kept for if the picture is removed.
    expect(scene.querySelector('select, input, [role=combobox]')).toBeTruthy();
    expect(Array.from(c.querySelectorAll('.editor button')).map((b) => b.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining(['Replace Leader picture…', 'Remove Leader picture image'])
    );
    expect(duplicateNames(c)).toEqual([]);
  });
});

function building(edit: (b: BuildingComponent) => void): ModProject {
  const p = newProject('B', 'T');
  const b = newBuilding('Tower');
  edit(b);
  p.components.push(b);
  return p;
}

describe('a new building', () => {
  it('a world wonder offers its picture and its corner on the Text tab, beside its icon; another building does not', async () => {
    const wonder = await mount(building((b) => { b.row = { new: 'BUILDING_COLOSSUS' }; b.ext.availability = { mode: 'wonder' }; }), 'Tower');
    await tab(wonder, 'Text, art and sound');
    expect(field(wonder, 'assets.wonderSplash')).toBeTruthy();
    expect(field(wonder, 'WonderSplashAnchor')).toBeTruthy();
    const options = Array.from(field(wonder, 'WonderSplashAnchor')!.querySelectorAll('option')).map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(['Top right (most of the game’s wonders)', 'Top left', 'Bottom left', 'Bottom right']));
    expect(duplicateNames(wonder)).toEqual([]);
    const plain = await mount(building(() => {}), 'Tower');
    await tab(plain, 'Text, art and sound');
    expect(field(plain, 'assets.wonderSplash')).toBeNull();
    expect(field(plain, 'WonderSplashAnchor')).toBeNull();
  });
});

function change(row: string): ModProject {
  const p = newProject('C', 'T');
  const t: TweakComponent = newTweak('Wonder change');
  t.area = 'building';
  t.row = { existing: row };
  p.components.push(t);
  return p;
}

describe('a change to a game building', () => {
  it('a game world wonder offers its own picture and corner on Basics; a library does not', async () => {
    const pyramids = await mount(change('BUILDING_PYRAMID'), 'Wonder change');
    expect(field(pyramids, 'assets.wonderSplash')).toBeTruthy();
    expect(field(pyramids, 'WonderSplashAnchor')).toBeTruthy();
    expect(duplicateNames(pyramids)).toEqual([]);
    const library = await mount(change('BUILDING_LIBRARY'), 'Wonder change');
    expect(field(library, 'assets.wonderSplash')).toBeNull();
  });
});

describe('changes to a game civilization or leader', () => {
  it("offer a game civilization's map and Dawn of Man pictures, and a game leader's picture, each named", async () => {
    const civ = newProject('C', 'T');
    const t = newTweak('America pictures');
    t.area = 'civilization';
    t.row = { existing: 'CIVILIZATION_AMERICA' };
    civ.components.push(t);
    const c = await mount(civ, 'America pictures');
    await openFolds(c);
    expect(field(c, 'assets.map')).toBeTruthy();
    expect(field(c, 'assets.dawnOfMan')).toBeTruthy();
    expect(duplicateNames(c)).toEqual([]);
    const lead = newProject('L', 'T');
    const l = newTweak('Washington picture');
    l.area = 'leader';
    l.row = { existing: 'LEADER_WASHINGTON' };
    lead.components.push(l);
    const d = await mount(lead, 'Washington picture');
    expect(field(d, 'assets.scene')).toBeTruthy();
    expect(Array.from(d.querySelectorAll('.editor button')).map((b) => b.getAttribute('aria-label'))).toContain('Import PNG for Leader picture…');
  });
});

describe('fit and preview', () => {
  function civWith(width: number, height: number, fit?: string): ModProject {
    const p = newProject('Civ', 'T');
    const civ = newCivilization('Atlantis');
    p.assets.push({ id: 'scene', fileName: 'scene.png', originalName: 'leader.png', width, height });
    civ.ext.leader.assets = { scene: 'scene', ...(fit ? { 'scene.fit': fit } : {}) };
    p.components.push(civ);
    return p;
  }

  it('a picture of another shape offers fit inside or fill, keeping a part named for its shape, and saves the choice beside it', async () => {
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(civWith(1200, 900), { saveProject });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Atlantis'))!);
    const box = field(c, 'ext.leader.assets.scene')!;
    const select = box.querySelector('select[aria-label="How Leader picture fills its shape"]') as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'Fit inside (black bars at the sides)',
      'Fill (crop the edges, keep the middle)',
      'Fill (crop, keep the top)',
      'Fill (crop, keep the bottom)',
    ]);
    expect(box.textContent).toContain('As exported: 1600×900, black bars at the sides.');
    await act(async () => {
      select.value = 'fill-start';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(field(c, 'ext.leader.assets.scene')!.textContent).toContain('cropped to fill: its top and bottom cut off, keeping the top');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const saved = saveProject.mock.calls.at(-1)![1];
    const civ = saved.components[0] as { ext: { leader: { assets: Record<string, string> } } };
    expect(civ.ext.leader.assets).toEqual({ scene: 'scene', 'scene.fit': 'fill-start' });
  });

  it('accepts a dropped JPEG or pasted WebP, keeping a crop only along the same axis', async () => {
    const saveMedia = vi.fn(async (_dir: string, name: string) => ({
      id: name, fileName: name + '.png', originalName: name, width: name === 'wide.jpg' ? 2000 : 1200, height: 900,
    }));
    const c = await mountApp(civWith(2400, 900, 'fill-start'), { saveMedia });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Atlantis'))!);
    const picker = () => field(c, 'ext.leader.assets.scene')!;
    const send = async (type: 'drop' | 'paste', file: File) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, type === 'drop' ? 'dataTransfer' : 'clipboardData', { value: { files: [file] } });
      await act(async () => {
        picker().querySelector('button[aria-label="Choose JPEG or WebP for Leader picture…"]')!.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(true);
    };
    const close = vi.fn();
    const drawImage = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1200, height: 900, close }));
    vi.stubGlobal('OffscreenCanvas', class {
      getContext() { return { drawImage }; }
      async convertToBlob({ type }: { type: string }) {
        expect(type).toBe('image/png');
        return { arrayBuffer: async () => Uint8Array.of(1, 2).buffer };
      }
    });
    try {
      await send('drop', new File(['x'], 'wide.jpg', { type: 'image/jpeg' }));
      expect(saveMedia).toHaveBeenCalledWith(expect.any(String), 'wide.jpg', Uint8Array.of(1, 2), 'png');
      expect(picker().querySelector('select')?.value).toBe('fill-start');
      await send('paste', new File(['x'], 'tall.webp', { type: 'image/webp' }));
      expect(picker().textContent).toContain('tall.webp');
      expect(picker().querySelector('select')?.value).toBe('fit');
      await send('drop', new File(['x'], 'wrong.txt', { type: 'text/plain' }));
      expect(picker().textContent).toContain('Choose a PNG, JPEG or WebP picture.');
      expect(picker().textContent).toContain('tall.webp');
      expect(saveMedia).toHaveBeenCalledTimes(2);
      expect(drawImage).toHaveBeenCalledTimes(2);
      expect(close).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a picture of the right shape has no fit choice', async () => {
    const c = await mount(civWith(1600, 900), 'Atlantis');
    expect(field(c, 'ext.leader.assets.scene')!.querySelector('select')).toBeNull();
  });

  it('the preview opens full size in a dialog that closes with Close and gives focus back', async () => {
    const p = civWith(1200, 900, 'fill');
    const c = await mountApp(p, { saveProject: vi.fn(() => Promise.resolve()), readAssetDataUrl: () => Promise.resolve('data:image/png;base64,AAAA') });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Atlantis'))!);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const preview = c.querySelector('button[aria-label="Enlarge Leader picture as exported"]') as HTMLButtonElement;
    expect(preview).toBeTruthy();
    preview.focus();
    await click(preview);
    const dialog = document.querySelector('dialog.fc-picture-dialog') as HTMLDialogElement;
    expect(dialog.getAttribute('aria-label')).toBe('Leader picture as exported, 1600×900');
    expect(document.activeElement?.textContent).toBe('Close');
    await click(Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Close')!);
    expect(document.querySelector('dialog.fc-picture-dialog')).toBeNull();
    expect(document.activeElement).toBe(preview);
  });
});

describe('a picture kept, replaced or taken out', () => {
  it('with a scene chosen, the note says the chosen scene is kept', async () => {
    const p = newProject('Civ', 'T');
    const civ = newCivilization('Atlantis');
    civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
    civ.ext.borrowSceneFromLeader = 'LEADER_WASHINGTON';
    p.assets.push({ id: 'scene', fileName: 'scene.png', originalName: 'leader.png', width: 1600, height: 900 });
    civ.ext.leader.assets = { scene: 'scene' };
    p.components.push(civ);
    const c = await mount(p, 'Atlantis');
    expect(field(c, 'ext.borrowSceneFromLeader')!.textContent).toContain(LEADER_PICTURE_WINS);
  });

  it('Remove keeps focus on the picker: its button, now Import', async () => {
    const p = newProject('Civ', 'T');
    const civ = newCivilization('Atlantis');
    p.assets.push({ id: 'map', fileName: 'map.png', originalName: 'map.png', width: 360, height: 412 });
    civ.assets = { ...civ.assets, map: 'map' };
    p.components.push(civ);
    const c = await mount(p, 'Atlantis');
    const remove = c.querySelector('button[aria-label="Remove Map picture image"]') as HTMLButtonElement;
    remove.focus();
    await click(remove);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Import PNG for Map picture…');
  });

  it('a stored fit is always shown so it can be reset, even on a picture of the right shape', async () => {
    const p = newProject('Civ', 'T');
    const civ = newCivilization('Atlantis');
    p.assets.push({ id: 'map', fileName: 'map.png', originalName: 'map.png', width: 360, height: 412 });
    civ.assets = { ...civ.assets, map: 'map', 'map.fit': 'fill' };
    p.components.push(civ);
    const c = await mount(p, 'Atlantis');
    const select = field(c, 'assets.map')!.querySelector('select[aria-label="How Map picture fills its shape"]') as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(select.value).toBe('fill');
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['fit', 'fill']);
  });

  it('a new picture of another shape than the last starts at "Fit inside"; one of the same shape keeps the choice', async () => {
    for (const [w, h, kept] of [[1600, 900, false], [900, 900, false], [2000, 900, true]] as const) {
      const p = newProject('Civ', 'T');
      const civ = newCivilization('Atlantis');
      p.assets.push({ id: 'old', fileName: 'old.png', originalName: 'old.png', width: 2400, height: 900 });
      civ.ext.leader.assets = { scene: 'old', 'scene.fit': 'fill-start' };
      p.components.push(civ);
      const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
      const c = await mountApp(p, { saveProject, importAsset: () => Promise.resolve({ id: 'new', fileName: 'new.png', originalName: 'new.png', width: w, height: h }) });
      await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Atlantis'))!);
      await click(c.querySelector('button[aria-label="Replace Leader picture…"]')!);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
        await new Promise((r) => setTimeout(r, 20));
      });
      const saved = saveProject.mock.calls.at(-1)![1].components[0] as unknown as { ext: { leader: { assets: Record<string, string> } } };
      expect(saved.ext.leader.assets, `${w}x${h}`).toEqual(kept ? { scene: 'new', 'scene.fit': 'fill-start' } : { scene: 'new' });
    }
  });
});
