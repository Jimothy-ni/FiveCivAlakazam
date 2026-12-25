/**
 * Which DDS format each kind of art is written in, chosen from the game's own
 * files, and the one call export makes to encode it. Browser-safe.
 *
 * Evidence (`docs/reference/game-dds-headers.py`): the DDS header of
 * every texture in the game's install was read, 11,281 in all: every `.dds` inside `Resource/**\/*.fpk` (the
 * archives' own directories give name, offset and size) and every loose `.dds`
 * under `Assets/`. Counted per kind of picture 5CAM writes (DX9 archives; the
 * DX9_Low copies left out):
 *
 * | Kind 5CAM writes | The game's own files | 5CAM writes |
 * |---|---|---|
 * | Icon atlases, every size (civilization, leader, unit, building, tech… icons) | 363 of 363 icon atlases uncompressed 32-bit with no mipmaps (`*Portraits*`, `CivSymbolsColor*`, `TechnologyAtlas*` in the archives; loose `Assets/DLC/Shared/UI/Art/Icons/Resource_DLC_07_{45,64,80,256}.dds` and `Assets/UI/Art/Icons/BuildingPortraits3_{45,64,128,256}_Exp2Patch.dds`) | uncompressed 32-bit, no mipmaps |
 * | White civilization symbols ("alpha" icons) | 122 of 122 `CivSymbolWhite*` / `CivSymbolsWhite*` uncompressed 32-bit | uncompressed |
 * | Unit flags | 31 of 31 `UnitFlagAtlas*` uncompressed 32-bit | uncompressed |
 * | Dawn of Man (kind `dawnOfMan`, 1024x768) | 36 DXT1, 32 DXT5, 2 uncompressed (`dom_catherine`, `dom_nebuchadnezzar`), none with mipmaps | DXT1 when opaque (always, since 5CAM letterboxes it on black), DXT5 if it had transparency |
 * | Leader still picture (kind `leaderScene`, 1600x900, a scene's `FallbackImage`) | the 35 images the game's 41 scene files name: 26 DXT1 and 8 DXT5 (the five steampunk stills among them) at 1600x900, 1 DXT1 at 1896x1068 (Dido); none uncompressed, none with mipmaps | same rule |
 * | Wonder picture (`WonderConcept*`; kind `wonderSplash`, 972x568) | 55 DXT1, 2 DXT5, 3 uncompressed (`Broadway` 974x575, `GreatWall` and `NotreDame` 971x565: none of the three has both sides multiples of 4), none with mipmaps; at 972x568, 45 DXT1 and 2 DXT5 (`BigBen`, `Kremlin`) | same rule |
 * | Map picture (`Map*512`, `Map*360x410`; kind `map`, 360x412) | 51 DXT5, 4 uncompressed (`MapNetherlands512` and `MapSweden512` 410x360, `MapDENMARK360x410` 253x211); every DXT5 one carries the same rounded frame in its alpha (./pictures.ts `mapFrameAlpha`) | same rule; 5CAM applies the game's frame, so it is DXT5 too |
 * | Great Work painting (`gw_*` in Expansion2UITextures.fpk) | 79: 78 DXT1, 1 DXT5; 67 of them 576 high; every side a multiple of 4; none with mipmaps | same rule (kind `painting`, following the setting; its own shape kept, ./pictures.ts `paintingSize`) |
 * | Screen pictures over other art (a Great Work slot's, a city-state kind's symbol and heading picture, an influence level's backdrop and bar; ./pictures.ts `overlay`) | every one uncompressed 32-bit: `GreatWorks*.dds`, `CityState{Cultured,…}.dds`, `CityStatePopupTop*.dds`, `CityStateMeter*.dds` in the UI archives, the loose `GreatWorks_Artifact*.dds` | uncompressed, whatever the setting |
 * | A city-state kind's background (`citystatebackground*.dds`, 524x300) | 5 of 5 DXT1 (Expansion2UITextures.fpk) | the full-picture rule |
 *
 * Of the game's 4,338 DXT files (every folder), none has a width or height that is not a
 * multiple of 4, so a picture whose size is not is written uncompressed rather
 * than padded (padding would change the size the game draws it at: the wonder
 * popup draws the file at its own pixel size, `WonderPopup.lua` 39-48).
 * Icons are never compressed: the game never does it, their sizes include 45
 * and 214, and compression blurs the hard alpha edge of a white symbol.
 *
 * Mipmaps: none of the kinds above has any in the game's files (mipmap count 0
 * or 1), so 5CAM writes none.
 */

import type { RgbaImage } from '../vendor/modules/image';
import { encodeDds } from '../vendor/modules/dds';
import { encodeDdsCompressed } from './ddsCompressed';
import { PICTURES, type PictureKind } from './pictures';

/** The project setting: how the big pictures are written. */
export type PictureFiles = 'compressed' | 'exact';

/** Absent in a project means this: what the game's own files do. */
export const DEFAULT_PICTURE_FILES: PictureFiles = 'compressed';

/** The setting's choices, in a beginner's words, for the Mod properties page. */
export const PICTURE_FILES_CHOICES: { value: PictureFiles; label: string; hint: string }[] = [
  {
    value: 'compressed',
    label: 'Smaller files, as the game’s own pictures are (compressed)',
    hint:
      'Big pictures (the Dawn of Man screen and other full pictures) are compressed the way the game compresses its own: four to eight times smaller, with a slight softening of fine colour detail that is hard to see on screen. A picture with any transparency at all, even one see-through pixel, is saved in the larger kind, twice the size of a fully solid one.',
  },
  {
    value: 'exact',
    label: 'Exact colours (uncompressed, bigger files)',
    hint: 'Big pictures keep every colour exactly, once 5CAM has made them the size the game shows. A Dawn of Man picture is then about 3 MB instead of 0.4 to 0.8 MB.',
  },
];

/** What a piece of art is, for the format choice. */
type ArtKind =
  /** Icons at every atlas size, the white civilization symbol, the unit flag: always uncompressed. */
  | 'icon'
  /** A full picture of its own kind (Dawn of Man, leader still, wonder, map, a Great Work's painting; ./pictures.ts): compressed by default. */
  | PictureKind;

type ArtEncoding = 'A8R8G8B8' | 'DXT1' | 'DXT5';

/** The format a piece of art is written in. */
export function chooseArtEncoding(image: RgbaImage, kind: ArtKind, setting: PictureFiles | undefined): ArtEncoding {
  if (kind === 'icon') return 'A8R8G8B8';
  // A small screen picture over other art (a slot's button, a city-state symbol): uncompressed, as every one of the
  // game's own is (./pictures.ts `overlay`).
  if (PICTURES[kind].overlay) return 'A8R8G8B8';
  if ((setting ?? DEFAULT_PICTURE_FILES) === 'exact') return 'A8R8G8B8';
  if (image.width % 4 !== 0 || image.height % 4 !== 0) return 'A8R8G8B8';
  return isOpaque(image) ? 'DXT1' : 'DXT5';
}

/** Every pixel fully opaque. */
function isOpaque(image: RgbaImage): boolean {
  const d = image.data;
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return false;
  return true;
}

/** The DDS file for a piece of art, in the format {@link chooseArtEncoding} picks. */
export function encodeArt(image: RgbaImage, kind: ArtKind, setting: PictureFiles | undefined): Uint8Array {
  const encoding = chooseArtEncoding(image, kind, setting);
  if (encoding === 'DXT1') return encodeDdsCompressed(image, 'BC1');
  if (encoding === 'DXT5') return encodeDdsCompressed(image, 'BC3');
  return encodeDds(image);
}
