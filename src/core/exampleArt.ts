/** The pictures an example names: files in its `assets/` folder, sized here (tests/examples.test.ts checks both). */

import type { PackFile } from './packFiles';
import type { ArtAsset } from './types';

/** A PNG in the example's `assets/` folder; its id is its name. */
export const picture = (name: string, width: number, height: number): ArtAsset => ({ id: name, fileName: `${name}.png`, originalName: `${name}.png`, width, height });

/** A small icon for the game's text, kept as Maps and media keeps one. */
export function textIcon(name: string, target: string): { asset: ArtAsset; file: PackFile } {
  return {
    asset: { id: name, fileName: `${name}.pack`, originalName: `${name}.png`, width: 0, height: 0 },
    file: { sourceAssetId: name, name: `${name}.png`, purpose: 'glyph', target },
  };
}
