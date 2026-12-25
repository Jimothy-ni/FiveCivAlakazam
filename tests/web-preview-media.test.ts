// @vitest-environment jsdom
/** The browser rehearsal of the app takes maps and media as the desktop does. */
import { afterEach, expect, it, vi } from 'vitest';
import { dataUrlOf, previewSaveMedia } from '../tools/web-preview/saveMedia';
import { png, wav } from './support/media';

afterEach(() => vi.unstubAllGlobals());
const text = (s: string) => Uint8Array.from(new TextEncoder().encode(s));

it('keeps a script and a trigger file as files, with the desktop’s record, and never opens them as pictures', async () => {
  const decode = vi.fn();
  vi.stubGlobal('createImageBitmap', decode);
  const kept: Record<string, string> = {};
  const save = previewSaveMedia((fileName, url) => { kept[fileName] = url; });
  for (const [name, content] of [['Isles.lua', 'function GetMapScriptInfo() return {} end'], ['fx.ftsxml', '<trigger_system/>']] as const) {
    const asset = await save('/x', name, text(content), 'pack');
    expect(asset).toEqual({ id: asset.id, fileName: `${asset.id}.pack`, originalName: name, width: 0, height: 0 });
    expect(atob(kept[asset.fileName]!.split(',')[1]!)).toBe(content);
  }
  expect(decode).not.toHaveBeenCalled();
  await expect(save('/x', 'Cut.dds', text('DDS '), 'pack')).rejects.toThrow(/texture/i);
});

it('still reads a picture’s size and a recording’s length', async () => {
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 3, close }));
  const save = previewSaveMedia(() => undefined);
  expect(await save('/x', 'A.png', png(4, 3), 'png')).toMatchObject({ width: 4, height: 3 });
  expect(close).toHaveBeenCalledOnce();
  expect((await save('/x', 'A.wav', wav(44100), 'wav')).duration).toBeCloseTo(1);
});

it('hands a picture over as its data, as the desktop does: the picture preview reads the bytes', async () => {
  expect(await dataUrlOf(new Blob(['abc'], { type: 'image/png' }))).toBe('data:image/png;base64,YWJj');
});
