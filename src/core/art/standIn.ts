/**
 * The picture a part gets until its maker imports one: a diamond, plainly nobody's art. Drawn once, large, and shrunk to
 * each size, so its slanted edges are smooth. As a symbol the game colours (a civilization's on its banners and flags, a
 * religion's) it is white on transparent like every such symbol of the game, with a hole where the coloured one has its
 * centre: in colours of its own, the game's tint turned the ring as dark as the banner behind it.
 */
import { iconSet, placeholderIcon } from '../vendor/domains/civ5/alpha-icon';
import type { RgbaImage } from '../vendor/modules/image';

const DRAWN = 512;
let drawn: { colour: RgbaImage; white: RgbaImage } | undefined;

function drawings(): { colour: RgbaImage; white: RgbaImage } {
  if (drawn) return drawn;
  const colour = placeholderIcon(DRAWN);
  const white: RgbaImage = { ...colour, data: new Uint8Array(colour.data) };
  const centre = ((DRAWN / 2) * DRAWN + DRAWN / 2) * 4;
  for (let i = 0; i < white.data.length; i += 4) {
    const hole = colour.data[i] === colour.data[centre] && colour.data[i + 2] === colour.data[centre + 2];
    if (hole) white.data[i + 3] = 0;
    white.data.fill(255, i, i + 3);
  }
  return (drawn = { colour, white });
}

/** The stand-in at each of these sizes, by size. */
export function standInIcons(sizes: readonly number[], white = false): ReadonlyMap<number, RgbaImage> {
  return iconSet(drawings()[white ? 'white' : 'colour'], sizes);
}
