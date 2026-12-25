/**
 * The full pictures a mod can carry, one kind each: its size, its shape in words, where the game shows it, and the
 * one kind that wears a frame (the map picture). Browser-safe: the generators, validation, the build and the
 * editors' words all read this one table. The format each is written in is ./artFormat.ts.
 *
 * Every size is the game's own, read from the headers of its files
 * (`docs/reference/game-dds-headers.py`, DX9 archives, the DX9_Low copies left out):
 *
 * | Kind | Size | The game's own files | Read by |
 * |---|---|---|---|
 * | Dawn of Man | 1024x768 | every `DOM_*` / `dom_*` picture | `UI/FrontEnd/LoadScreen.lua` 89 (`Civilizations.DawnOfManImage`) |
 * | Leader still | 1600x900 | 34 of the 35 images the game's 41 scene files name as `FallbackImage` (26 DXT1, 8 DXT5, the five steampunk stills in `SteamPunkTextures.fpk` among them); Dido's is 1896x1068 | the game's program, through `Leaders.ArtDefineTag` = the scene file's name (`CvInfos.cpp` 5512, handed over at `CvDllLeaderheadInfo.cpp` 85-87; no UI script reads it) |
 * | Wonder picture | 972x568 | 47 of the 60 `WonderConcept*.dds` (45 DXT1, 2 DXT5); 6 are 976x576, 3 972x448, and four others are one-offs | `UI/InGame/Popups/WonderPopup.lua` 39-48: `SetTextureAndResize`, so the file's own size is the size drawn, in a 971x565 frame (`WonderPopup.xml` 6-7) |
 * | Painting (a Great Work's) | its own shape, 576 high, at most 976 wide, both sides multiples of 4 ({@link paintingSize}) | 79 `gw_*` in `Expansion2UITextures.fpk` (78 DXT1, 1 DXT5; 67 of them 576 high, the widest 976) | `UI/InGame/Popups/GreatWorkPopup.lua` 101: `SetTextureAndResize`, in a 957x563 area (`GreatWorkPopup.xml` 15) |
 * | Map picture | 360x412 | 51 of the 55 `Map*512.dds` / `Map*360x410.dds` (all DXT5); the 45 different ones share one alpha frame, see {@link mapFrameAlpha} | `GameSetupScreen.lua` 501, `LoadMenu.lua` 314, `SaveMenu.lua` 316, `LoadReplayMenu.lua` 203 (`Civilizations.MapImage`) |
 */

import { ownFileName } from '../ids';
import { createImage, resample, type RgbaImage } from '../vendor/modules/image';
import { MAX_IMAGE_SIDE } from './pictureHeader';

/** A full picture's kind. */
export type PictureKind =
  | 'dawnOfMan'
  | 'leaderScene'
  | 'wonderSplash'
  | 'map'
  | 'painting'
  | 'sessionSplash'
  | 'projectSplash'
  | 'victoryBackground'
  // A Great Work slot's two pictures, a kind of city-state's three, an influence level's two.
  | 'slotFilled'
  | 'slotEmpty'
  | 'kindIcon'
  | 'kindTitle'
  | 'kindBackground'
  | 'statusIcon'
  | 'statusBar';

interface PictureSpec {
  width: number;
  height: number;
  /** Its shape in words, for the shape warning ("4:3"). */
  shape: string;
  /** What it is, in words, with its article ("a Dawn of Man picture"). */
  what: string;
  /** Where the game shows it, in words (hints and the preview). */
  where: string;
  /** The game's frame applied to it at export (the map picture's rounded edge). */
  frame?: 'map' | undefined;
  /**
   * The picture keeps its own shape (a Great Work's painting): written at {@link pictureSize} of its imported size, so
   * there is nothing to fit or crop and no fit choice. `width` and `height` are then the largest it is written at.
   */
  ownShape?: true | undefined;
  /**
   * A small screen picture drawn over other art (a slot's button, a city-state symbol): another shape gets transparent
   * margins, not black bars, and it is always written uncompressed, as every one of the game's own is (32-bit).
   */
  overlay?: true | undefined;
  /**
   * A button's picture: the file holds its four looks one under another (as it is, lit when the pointer is over it, as
   * it is when pressed, dimmed when it cannot be used), as the game's own GreatWorks_Artifact.dds is (32x128 for a
   * 32x32 button). `width` and `height` are one look's.
   */
  buttonStates?: true | undefined;
}

export const PICTURES: Readonly<Record<PictureKind, PictureSpec>> = {
  dawnOfMan: { width: 1024, height: 768, shape: '4:3', what: 'a Dawn of Man picture', where: 'the loading screen, behind the opening speech' },
  leaderScene: { width: 1600, height: 900, shape: '16:9', what: 'a leader picture', where: 'diplomacy, when you meet or talk to the leader' },
  wonderSplash: { width: 972, height: 568, shape: 'about 12:7', what: 'a wonder picture', where: 'the popup when the wonder is finished' },
  map: { width: 360, height: 412, shape: 'about 7:8', what: 'a map picture', where: 'game setup and the load and save screens', frame: 'map' },
  painting: { width: 976, height: 576, shape: 'its own shape', what: 'a painting', where: 'the Great Work’s page when it is opened', ownShape: true },
  // A World Congress special session's announcement (a 924 by 560 frame, LeagueSplash.xml), a
  // World Congress project's picture when finished (shown at its own size, LeagueProjectPopup.lua 94-95; the game's are
  // 939 by 614, written here at 940 by 616, the nearest DXT size), a game victory's end-screen picture (a 953 by 531
  // frame, EndGameMenu.xml; written at 952 by 532).
  sessionSplash: { width: 924, height: 560, shape: 'about 5:3', what: 'a World Congress special session picture', where: 'the announcement when the special session opens' },
  projectSplash: { width: 940, height: 616, shape: 'about 3:2', what: 'a World Congress project picture', where: 'the popup when the project is finished' },
  victoryBackground: { width: 952, height: 532, shape: 'about 9:5', what: 'a victory picture', where: 'the end screen when a team wins this victory' },
  // docs/reference/game-code/other-settings.md, "Left-out tables". Each size is the one its screens draw it
  // at (the game's own of these are packed in its archives, so their files' sizes say nothing): a slot's button is
  // 32x32 (CityView.xml 201-204, CultureOverview.xml 24-43), its file the four looks of the game's loose
  // GreatWorks_Artifact.dds (32x128); a city-state kind's symbol 32x32 (CityBannerManager.xml 129, DiploList.xml 137),
  // its heading picture 300x200 (CityStateDiploPopup.xml 7, CityStateGreetingPopup.xml 7), its background 524x300 (the
  // game's own, DXT1; drawn at 523x300, CityStateDiploPopup.xml 22); an influence level's backdrop 32x32
  // (CityBannerManager.xml 128) and its bar 81x7 (every TextureBar of the meter; CityStateStatusHelper.lua 16, 81 px).
  slotFilled: { width: 32, height: 32, shape: 'square', what: 'a filled slot picture', where: 'the city screen and the Culture Overview, for a slot holding a Great Work', overlay: true, buttonStates: true },
  slotEmpty: { width: 32, height: 32, shape: 'square', what: 'an empty slot picture', where: 'the city screen, the Culture Overview and the Civilopedia, for an empty slot', overlay: true, buttonStates: true },
  kindIcon: { width: 32, height: 32, shape: 'square', what: 'a city-state symbol', where: 'the city banner, the diplomacy list and the city-state screens', overlay: true },
  kindTitle: { width: 300, height: 200, shape: '3:2', what: 'a city-state heading picture', where: 'the top of the city-state screens', overlay: true },
  kindBackground: { width: 524, height: 300, shape: 'about 7:4', what: 'a city-state background', where: 'behind the city-state screens, faded' },
  statusIcon: { width: 32, height: 32, shape: 'square', what: 'an influence backdrop', where: 'behind the city-state symbol on its banner and screens', overlay: true },
  statusBar: { width: 81, height: 7, shape: 'about 12:1', what: 'an influence bar', where: 'the influence meter of the city banner and the city-state screens', overlay: true },
};

/**
 * The size a painting is written at. The game's own paintings: 79 packed in `Resource/DX9/Expansion2UITextures.fpk`
 * (78 DXT1, 1 DXT5, no smaller copies; every width and height a multiple of 4, 67 of them 576 high, the
 * widest 976) and 19 loose `DLC/Expansion2/UI/Art/Civilopedia/GW_*.dds` (uncompressed, odd
 * sizes, the exceptions). The popup shows a picture at its own size (`SetTextureAndResize`, GreatWorkPopup.lua 101),
 * in a 957 by 563 area (GreatWorkPopup.xml 15). So an imported picture keeps its shape, 576 high, at most 976 wide (a
 * wider one is 976 wide and lower), both sides a multiple of 4 (what block compression needs; the compression itself
 * comes with the project's Pictures setting).
 */
const PAINTING_SIZE = { height: 576, maxWidth: 976 } as const;

/** A length rounded to the nearest multiple of 4, at least 4. */
const four = (n: number) => Math.max(4, Math.round(n / 4) * 4);

/** The width and height a painting imported at `w` by `h` is written at (PAINTING_SIZE): its shape, both sides multiples of 4. */
export function paintingSize(w: number, h: number): { width: number; height: number } {
  if (!(w > 0 && h > 0)) return { width: PAINTING_SIZE.height, height: PAINTING_SIZE.height };
  const wide = w / h > PAINTING_SIZE.maxWidth / PAINTING_SIZE.height;
  return wide
    ? { width: PAINTING_SIZE.maxWidth, height: four((PAINTING_SIZE.maxWidth * h) / w) }
    : { width: Math.min(PAINTING_SIZE.maxWidth, four((PAINTING_SIZE.height * w) / h)), height: PAINTING_SIZE.height };
}

/** The size a picture of a kind is written at, imported at `w` by `h`: its kind's, or its own shape's for a painting. */
export function pictureSize(kind: PictureKind, w: number, h: number): { width: number; height: number } {
  return PICTURES[kind].ownShape ? paintingSize(w, h) : { width: PICTURES[kind].width, height: PICTURES[kind].height };
}

/** "1600×900", as the editors and messages write a size. */
export const sizeWords = (kind: PictureKind): string => `${PICTURES[kind].width}×${PICTURES[kind].height}`;

/** "800×576", the size a picture imported at `w` by `h` is written at (a painting's own; else as {@link sizeWords}). */
export const sizeWordsFor = (kind: PictureKind, w: number, h: number): string => {
  const { width, height } = pictureSize(kind, w, h);
  return `${width}×${height}`;
};

/**
 * The game's map-picture frame, drawn: a rounded rectangle whose edges lie 5 px in from the left, 4 px from the right,
 * 4 px from the top and 5 px from the bottom (the game's is a pixel off centre, and so is this), its corners rounded at
 * a radius of 10 px, its edge softened over 4/3 px. Fitted to the alpha of the game's map pictures (read from
 * the DDS blocks of the 45 different DXT5 `Map*` files in the DX9 archives: all 45 have exactly the same alpha, opaque
 * inside, clear outside). This drawing gives the game's own values along the edges (32 and 223 either side of each)
 * and differs from it by 0.045 levels of 255 on average; 99.94% of pixels are within 8 levels; the rest are in the
 * corners, where the game's frame was drawn by hand and is not a true arc (the same in all 45). Drawn here, not copied
 * from the game's files.
 */
export function mapFrameAlpha(width: number, height: number): Uint8Array {
  const left = 5;
  const right = width - 4;
  const top = 4;
  const bottom = height - 5;
  const radius = 10;
  const soft = 4 / 3;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const py = y + 0.5;
    const cy = Math.min(Math.max(py, top + radius), bottom - radius);
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      const cx = Math.min(Math.max(px, left + radius), right - radius);
      const inside = radius - Math.hypot(px - cx, py - cy);
      out[y * width + x] = Math.round(255 * Math.min(1, Math.max(0, inside / soft + 0.5)));
    }
  }
  return out;
}

/** The picture with its kind's frame applied (its own transparency kept inside it), or the picture itself. */
export function withPictureFrame(image: RgbaImage, kind: PictureKind): RgbaImage {
  if (PICTURES[kind].frame !== 'map') return image;
  const alpha = mapFrameAlpha(image.width, image.height);
  const data = new Uint8Array(image.data);
  for (let i = 0; i < alpha.length; i++) data[i * 4 + 3] = Math.round((data[i * 4 + 3]! * alpha[i]!) / 255);
  return { width: image.width, height: image.height, data };
}

// ---------------------------------------------------------------- where each picture lives, and how it fills its shape

/** The place (key in an item's `assets`, or its leader's) each picture kind is imported at. */
const PICTURE_PLACES: Readonly<Record<string, PictureKind>> = {
  dawnOfMan: 'dawnOfMan',
  scene: 'leaderScene',
  wonderSplash: 'wonderSplash',
  map: 'map',
  image: 'painting',
  sessionSplash: 'sessionSplash',
  projectSplash: 'projectSplash',
  victoryPicture: 'victoryBackground',
  // Left-out tables.
  slotFilled: 'slotFilled',
  slotEmpty: 'slotEmpty',
  kindIcon: 'kindIcon',
  kindTitle: 'kindTitle',
  kindBackground: 'kindBackground',
  statusIcon: 'statusIcon',
  statusBar: 'statusBar',
};

/** The file of a change's own World Congress or victory picture, or undefined for another kind. */
export function changePictureName(kind: PictureKind, file: string, guid: string): string | undefined {
  const lead = (
    {
      sessionSplash: 'LeagueSession',
      projectSplash: 'LeagueProject',
      victoryBackground: 'Victory',
      // A Great Work slot's, a kind of city-state's and an influence level's pictures.
      slotFilled: 'SlotFilled',
      slotEmpty: 'SlotEmpty',
      kindIcon: 'CityStateKindIcon',
      kindTitle: 'CityStateKindTitle',
      kindBackground: 'CityStateKindBackground',
      statusIcon: 'InfluenceBackdrop',
      statusBar: 'InfluenceBar',
    } as Partial<Record<PictureKind, string>>
  )[kind];
  return lead ? `${ownFileName(guid, `${lead}Tweak_${file}`)}.dds` : undefined;
}

/** The picture kind of an image place, or undefined for an icon (`icon`, `alphaIcon`). */
export const pictureKindOf = (place: string): PictureKind | undefined => PICTURE_PLACES[place];

/**
 * How a picture of another shape is made to the kind's shape: `fit` (whole, with black bars: the start) or `fill`
 * (cut to the shape, keeping the middle), `fill-start` (keeping the left or the top) or `fill-end` (the right or the
 * bottom). Stored beside the picture in the same `assets` record, at `<place>.fit` (project format 10 holds any
 * key there); absent is `fit`.
 */
export type PictureFit = 'fit' | 'fill' | 'fill-start' | 'fill-end';
export const PICTURE_FITS: readonly PictureFit[] = ['fit', 'fill', 'fill-start', 'fill-end'];

/** The key of a place's fit in its `assets` record. */
export const fitKey = (place: string): string => `${place}.fit`;

/** Whether a key of an `assets` record is a picture's fit, not an image. */
export const isFitKey = (key: string): boolean => key.endsWith('.fit');

/** A place's fit as stored (`fit` when none, or when what is stored is not one). */
export function pictureFitOf(assets: Readonly<Record<string, string>>, place: string): PictureFit {
  const v = assets[fitKey(place)];
  return (PICTURE_FITS as readonly string[]).includes(v ?? '') ? (v as PictureFit) : 'fit';
}

/**
 * How a picture of a size compares with its kind's shape: the same, wider (bars above and below, or its sides cut) or
 * taller. A painting keeps its own shape, so it is always the same.
 */
export function shapeOf(width: number, height: number, kind: PictureKind): 'same' | 'wider' | 'taller' {
  if (PICTURES[kind].ownShape) return 'same';
  const { width: w, height: h } = PICTURES[kind];
  const d = width * h - height * w;
  return d === 0 ? 'same' : d > 0 ? 'wider' : 'taller';
}

/** The fit choices for a picture of this shape, in words (the side that is kept named for its shape). */
export function fitChoices(shape: 'wider' | 'taller', clear = false): { value: PictureFit; label: string }[] {
  const [start, end] = shape === 'wider' ? ['left', 'right'] : ['top', 'bottom'];
  return [
    // An overlay's margins are clear (see-through), a full picture's black (toShape).
    { value: 'fit', label: `Fit inside (${clear ? 'clear margins' : 'black bars'} ${shape === 'wider' ? 'above and below' : 'at the sides'})` },
    { value: 'fill', label: `Fill (crop the edges, keep the middle)` },
    { value: 'fill-start', label: `Fill (crop, keep the ${start})` },
    { value: 'fill-end', label: `Fill (crop, keep the ${end})` },
  ];
}

/** What a fit does to a picture of a size, in words for the picker's note and the preview ("" when its shape is the kind's). */
export function fitWords(width: number, height: number, kind: PictureKind, fit: PictureFit): string {
  const shape = shapeOf(width, height, kind);
  if (shape === 'same') return '';
  // An overlay's margins are clear, not black (toShape).
  if (fit === 'fit') return `${PICTURES[kind].overlay ? 'clear margins' : 'black bars'} ${shape === 'wider' ? 'above and below' : 'at the sides'}`;
  const cut = shape === 'wider' ? 'its left and right edges' : 'its top and bottom';
  const keep = fit === 'fill' ? 'the middle' : shape === 'wider' ? (fit === 'fill-start' ? 'the left' : 'the right') : fit === 'fill-start' ? 'the top' : 'the bottom';
  return `cropped to fill: ${cut} cut off, keeping ${keep}`;
}

/** Whether a picture of a size is enlarged at export: fit inside, only when both sides are short; fill, when either is. */
export function pictureTooSmall(width: number, height: number, kind: PictureKind, fit: PictureFit): boolean {
  // A painting: lower than the game's 576 and narrower than its widest (validateGreatWork's warning).
  if (PICTURES[kind].ownShape) return height < PAINTING_SIZE.height && width < PAINTING_SIZE.maxWidth;
  const { width: w, height: h } = PICTURES[kind];
  return fit === 'fit' ? width < w && height < h : width < w || height < h;
}

/**
 * The image at the target's shape, at about its own resolution: centred on an opaque black canvas (fit; black, not
 * transparent: a full picture has nothing behind it), or cut to the shape (fill), keeping the middle, the start (left
 * or top) or the end. Unchanged when it already has the shape.
 */
export function toShape(src: RgbaImage, width: number, height: number, fit: PictureFit, clear = false): RgbaImage {
  if (src.width * height === src.height * width) return src;
  if (fit === 'fit') {
    const w = Math.max(src.width, Math.ceil((src.height * width) / height));
    const h = Math.max(src.height, Math.ceil((src.width * height) / width));
    const out = createImage(w, h);
    // An overlay's margins stay clear (see-through); a full picture's are black.
    if (!clear) for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
    const ox = Math.floor((w - src.width) / 2);
    const oy = Math.floor((h - src.height) / 2);
    for (let y = 0; y < src.height; y++) out.data.set(src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4), ((y + oy) * w + ox) * 4);
    return out;
  }
  const w = Math.min(src.width, Math.round((src.height * width) / height));
  const h = Math.min(src.height, Math.round((src.width * height) / width));
  const place = (spare: number) => (fit === 'fill-start' ? 0 : fit === 'fill-end' ? spare : Math.floor(spare / 2));
  const ox = place(src.width - w);
  const oy = place(src.height - h);
  const out = createImage(w, h);
  for (let y = 0; y < h; y++) out.data.set(src.data.subarray(((y + oy) * src.width + ox) * 4, ((y + oy) * src.width + ox + w) * 4), y * w * 4);
  return out;
}

/** The most pixels a picture is laid out on: what the largest picture that can be imported holds itself (pictureHeader.ts). */
const MOST_PIXELS = MAX_IMAGE_SIDE * MAX_IMAGE_SIDE;
/** Enlarged to more than this many times its kind's pixels, a filled picture is cut first. */
const MOST_ENLARGED = 16;

/**
 * A very long or very tall picture made small enough to work on, as it would otherwise be laid out many times larger than
 * anything of it is seen: 4096 × 2 filled to a map picture is enlarged to 843,776 × 412, a 1 × 8192 fitted inside an
 * influence bar gets bars to 94,794 × 8192. Filled: the part that is cut off is cut before it is enlarged, but for two
 * pixels each side, the next ones an enlarged edge is mixed with. Fitted: it is shrunk first. Any other picture is
 * returned as it is.
 */
function workable(src: RgbaImage, width: number, height: number, fit: PictureFit): RgbaImage {
  const { width: w, height: h } = src;
  if (fit === 'fit') {
    const canvas = Math.max(w, (h * width) / height) * Math.max(h, (w * height) / width);
    if (canvas <= MOST_PIXELS) return src;
    const scale = Math.sqrt(MOST_PIXELS / canvas);
    return resample(src, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  }
  const scale = Math.max(width / w, height / h);
  if (scale <= 1 || w * h * scale * scale <= MOST_ENLARGED * width * height) return src;
  // An even number of pixels off, so the middle stays the middle.
  const kept = (side: number, seen: number) => { const n = Math.ceil(seen) + 4; return Math.min(side, n + ((side - n) % 2)); };
  return w * height > h * width ? toShape(src, kept(w, (h * width) / height), h, fit) : toShape(src, w, kept(h, (w * height) / width), fit);
}

/**
 * Exactly the picture export writes for a kind (before its DDS encoding): made to the kind's shape by the fit, resized
 * to the kind's size, and given the kind's frame. The build and the editors' preview both call this. A painting keeps
 * its own shape: resized straight to `size` (the size of the picture as imported, {@link pictureSize}; `img` may have
 * been shrunk once), no bars, no crop, no frame.
 */
export function exportPicture(img: RgbaImage, kind: PictureKind, fit: PictureFit, size?: { width: number; height: number }): RgbaImage {
  if (PICTURES[kind].ownShape) {
    const own = size ?? pictureSize(kind, img.width, img.height);
    return resample(img, own.width, own.height);
  }
  const { width, height } = PICTURES[kind];
  const src = workable(img, width, height, fit);
  // A picture smaller than it is shown is enlarged first, keeping its shape, so the bars or the crop are measured in
  // the final pixels: made to shape at its own few pixels, a tiny picture's shape would round to a wrong one (a 5x5
  // picture filled to 16:9 would crop to 5x3, 6% too narrow), and be stretched by that much.
  const scale = fit === 'fit' ? Math.min(width / src.width, height / src.height) : Math.max(width / src.width, height / src.height);
  const big = scale > 1 ? resample(src, Math.max(1, Math.round(src.width * scale)), Math.max(1, Math.round(src.height * scale))) : src;
  const made = withPictureFrame(resample(toShape(big, width, height, fit, !!PICTURES[kind].overlay), width, height), kind);
  return PICTURES[kind].buttonStates ? buttonStrip(made) : made;
}

/**
 * A button's four looks one under another, as the game's own slot pictures hold them
 * (GreatWorks_Artifact.dds): as it is; lit, each colour 36% of the way to white (the game's own look, measured: 0.36); as it is again
 * (pressed); dimmed to 55% (the game's: 0.55). The transparency is the picture's own in all four.
 */
function buttonStrip(img: RgbaImage): RgbaImage {
  const n = img.width * img.height * 4;
  const out = createImage(img.width, img.height * 4);
  for (let look = 0; look < 4; look++) {
    for (let i = 0; i < n; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = img.data[i + c]!;
        out.data[look * n + i + c] = look === 1 ? Math.round(v + 0.36 * (255 - v)) : look === 3 ? Math.round(v * 0.55) : v;
      }
      out.data[look * n + i + 3] = img.data[i + 3]!;
    }
  }
  return out;
}

/**
 * A still leader scene: the game's own form, the whole of Firaxis's steampunk scenario scenes
 * (`<LeaderScene FallbackImage="Leader_Ignace_Curnow.dds">` and its close tag, Curnow_Scenario_Scene.xml), with the
 * comment line first as theirs has (theirs names the editor that wrote it).
 */
export function leaderSceneXml(picture: string): string {
  return `<!-- Made by FiveCivAlakazam: a still leader scene, its picture shown in diplomacy. -->\r\n<LeaderScene FallbackImage="${picture}">\r\n</LeaderScene>\r\n`;
}

/**
 * An imported image shrunk once before its sizes are made, when both its sides are over twice the largest size it is
 * drawn at: to at least twice that, keeping its shape. The build and the editors' preview both call this, so the
 * preview is what export writes. (Exactly twice would stretch a picture of another shape
 * before it is letterboxed.)
 */
export function shrinkKeepingShape(img: RgbaImage, largest: { w: number; h: number } | undefined): RgbaImage {
  if (!largest || img.width <= 2 * largest.w || img.height <= 2 * largest.h) return img;
  const scale = Math.max((2 * largest.w) / img.width, (2 * largest.h) / img.height);
  return resample(img, Math.round(img.width * scale), Math.round(img.height * scale));
}
