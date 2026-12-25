/**
 * The web preview's stand-in for the main process's saveMedia (src/main/saveMedia.ts): the same record, kept in the page.
 * Its checks are the desktop's but for a picture, which the browser opens here: a PNG the app's own reader refuses for its
 * size or its insides may be taken.
 */
import { MAX_WAV_BYTES, checkWav } from '../../src/core/art/wav';
import { checkSource } from '../../src/core/packFiles';
import type { FiveCamApi } from '../../src/preload/api';

const TYPES = { wav: 'audio/wav', png: 'image/png', pack: 'application/octet-stream' } as const;

/** A file's bytes as the desktop hands them to the page: a data URL. */
export function dataUrlOf(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsDataURL(blob);
  });
}

/** `keep` holds the file, as a data URL, under the name the project gives it. */
export function previewSaveMedia(keep: (fileName: string, dataUrl: string) => void): FiveCamApi['saveMedia'] {
  return async (_dir, originalName, bytes, kind) => {
    // A map, script, model or other file under Maps and media: never opened as a picture.
    if (kind === 'pack') checkSource(originalName, bytes);
    if (kind === 'wav' && bytes.byteLength > MAX_WAV_BYTES) throw new Error('This media file is too large.');
    const id = 'studio-' + crypto.randomUUID();
    const fileName = id + '.' + kind;
    const blob = new Blob([new Uint8Array(bytes)], { type: TYPES[kind] });
    keep(fileName, await dataUrlOf(blob));
    if (kind === 'pack') return { id, fileName, originalName, width: 0, height: 0 };
    const shown = originalName.slice(0, 200) || fileName;
    if (kind === 'wav') return { id, fileName, originalName: shown, width: 0, height: 0, duration: checkWav(bytes) };
    const image = await createImageBitmap(blob);
    const { width, height } = image;
    image.close();
    return { id, fileName, originalName: shown, width, height };
  };
}
