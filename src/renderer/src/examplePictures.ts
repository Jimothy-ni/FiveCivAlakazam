import type { ExampleParts } from '../../core/exampleTools';
import type { ArtAsset } from '../../core/types';

/**
 * The shipped examples' pictures, inside the app's own code as data URLs: the window may not read files, and its
 * security policy allows no fetch. Each is a chunk of its own, loaded only when its example is chosen.
 */
const FILES = import.meta.glob('../../../examples/*/assets/*', { query: '?url&inline', import: 'default' }) as Record<string, () => Promise<string>>;

function bytesOf(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0) throw new Error('One of the example’s pictures could not be read.');
  const text = atob(dataUrl.slice(comma + 1));
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0));
}

/** Copies an example's pictures into the project's folder. Gives the project's record of each, by the example's id for it. */
export async function saveExamplePictures(projectDir: string, slug: string, parts: ExampleParts): Promise<Map<string, ArtAsset>> {
  const saved = new Map<string, ArtAsset>();
  for (const asset of parts.assets) {
    const load = FILES[`../../../examples/${slug}/assets/${asset.fileName}`];
    if (!load) throw new Error(`The example’s picture ${asset.originalName} is missing from this copy of 5CAM.`);
    const kind = asset.fileName.endsWith('.pack') ? 'pack' : 'png';
    saved.set(asset.id, await window.fiveCam.saveMedia(projectDir, asset.originalName, bytesOf(await load()), kind));
  }
  return saved;
}
