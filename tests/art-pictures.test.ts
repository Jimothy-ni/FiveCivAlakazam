/**
 * A mod's own pictures (art/pictures.ts): a leader's still scene, a wonder's picture (new,
 * and a change to a game wonder), a civilization's map picture. What each writes (its file, its column, the scene file
 * of the game's own still kind), its words in "What this mod does", its checks (missing, small, not a world wonder),
 * the map frame drawn after the game's own, and what export writes (sizes and formats).
 */

import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { buildMod } from '../src/core/build';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { newBuilding, newCivilization, newLeagueSession, newTweak } from '../src/core/factory';
import { decodeDds, readDdsHeader } from '../src/core/art/ddsCompressed';
import { fitWords, mapFrameAlpha, PICTURES, pictureFitOf, pictureTooSmall, shrinkKeepingShape, toShape, withPictureFrame } from '../src/core/art/pictures';
import { assetIdsOf, withAsset } from '../src/core/types';
import { strayParts } from '../src/core/schema/areas';
import { type BuildingComponent, type CivilizationComponent, type ModProject, type TweakComponent } from '../src/core/types';
import { isWorldWonderEdit } from '../src/core/wonderPicture';
import { namesEdit } from './support/lists';
import { markedProject } from './support/ownFiles';

/** An opaque PNG of a size, a smooth gradient. */
function png(width: number, height: number): Buffer {
  const p = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      p.data[i] = (x * 255) / width;
      p.data[i + 1] = (y * 255) / height;
      p.data[i + 2] = 128;
      p.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(p);
}

function asset(project: ModProject, id: string, width: number, height: number): string {
  project.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width, height });
  return id;
}

/** A civilization with its own leader picture and map picture (and Dawn of Man), at the game's sizes unless told. */
function civProject(sizes: { scene?: [number, number]; map?: [number, number]; dom?: [number, number] } = {}): { project: ModProject; civ: CivilizationComponent } {
  const project = markedProject('Pictures', 'A');
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
  civ.ext.borrowSceneFromLeader = 'LEADER_ALEXANDER';
  project.components.push(civ);
  const [sw, sh] = sizes.scene ?? [1600, 900];
  const [mw, mh] = sizes.map ?? [360, 412];
  const [dw, dh] = sizes.dom ?? [1024, 768];
  civ.ext.leader.assets = { ...civ.ext.leader.assets, scene: asset(project, 'scene', sw, sh) };
  civ.assets = { ...civ.assets, map: asset(project, 'map', mw, mh), dawnOfMan: asset(project, 'dom', dw, dh) };
  return { project, civ };
}

function wonderProject(): { project: ModProject; b: BuildingComponent } {
  const project = markedProject('Wonders', 'A');
  const b = newBuilding('Lighthouse of Atlantis');
  b.row = { new: 'BUILDING_COLOSSUS' };
  b.ext.availability = { mode: 'wonder' };
  b.assets = { wonderSplash: asset(project, 'splash', 972, 568) };
  b.columns = { WonderSplashAnchor: 'L,B' };
  project.components.push(b);
  return { project, b };
}

function changeProject(row = 'BUILDING_PYRAMID'): { project: ModProject; t: TweakComponent } {
  const project = markedProject('Changes', 'A');
  // The mod's mark in a change's file names: its identifier prefix, else its mod id's first 8 characters.
  project.properties.guid = 'ab12cd34-0000-4000-8000-000000000000';
  const t = newTweak('Pyramids picture');
  t.area = 'building';
  t.row = { existing: row };
  t.assets = { wonderSplash: asset(project, 'splash', 972, 568) };
  project.components.push(t);
  return { project, t };
}

const fileOf = (project: ModProject, path: string) => generateMod(project).files.find((f) => f.path === path);
const issuesAt = (project: ModProject, field: string) => validateProject(project).filter((i) => i.field === field);

describe("a leader’s own still scene", () => {
  it('writes the game\'s still scene file, imported into the game’s files, and names it in Leaders.ArtDefineTag', () => {
    const { project } = civProject();
    const generated = generateMod(project);
    const scene = generated.files.find((f) => f.path === 'Art/FC_AB12CD34_LeaderScene_CivAtlantis.xml')!;
    expect(scene.importIntoVFS).toBe(true);
    expect(scene.updateDatabase).toBe(false);
    // The form Firaxis ships (Curnow_Scenario_Scene.xml): a comment line, then the scene with only FallbackImage.
    expect(scene.content).toBe('<!-- Made by FiveCivAlakazam: a still leader scene, its picture shown in diplomacy. -->\r\n<LeaderScene FallbackImage="FC_AB12CD34_LeaderScene_CivAtlantis.dds">\r\n</LeaderScene>\r\n');
    const xml = generated.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(xml).toContain('<ArtDefineTag>FC_AB12CD34_LeaderScene_CivAtlantis.xml</ArtDefineTag>');
    // The borrowed scene is not written over it.
    const sql = generated.files.find((f) => f.path === 'SQL/Civ_Atlantis_Art.sql')!.content;
    expect(sql).not.toMatch(/UPDATE Leaders/);
    expect(generated.imageJobs.find((j) => j.kind === 'leaderScene')).toMatchObject({ fileName: 'FC_AB12CD34_LeaderScene_CivAtlantis.dds', width: 1600, height: 900 });
  });

  it('without a picture, the scene is borrowed as before', () => {
    const { project, civ } = civProject();
    delete civ.ext.leader.assets.scene;
    const sql = fileOf(project, 'SQL/Civ_Atlantis_Art.sql')!.content;
    expect(sql).toContain("UPDATE Leaders SET ArtDefineTag = (SELECT ArtDefineTag FROM Leaders WHERE Type = 'LEADER_ALEXANDER')");
    expect(fileOf(project, 'Art/FC_AB12CD34_LeaderScene_CivAtlantis.xml')).toBeUndefined();
  });

  it('the .modinfo imports the scene file and its picture, and runs neither on the database', () => {
    const { project } = civProject();
    const read = (id: string) => (id === 'scene' ? png(1600, 900) : id === 'map' ? png(360, 412) : png(1024, 768));
    const result = buildMod(project, read);
    const modinfo = result.files.find((f) => f.path === result.modinfoFileName)!.content as string;
    expect(modinfo).toMatch(/import="1">Art\/FC_AB12CD34_LeaderScene_CivAtlantis\.xml</);
    expect(modinfo).toMatch(/import="1">Art\/FC_AB12CD34_LeaderScene_CivAtlantis\.dds</);
    expect(modinfo).not.toMatch(/<UpdateDatabase>Art\/LeaderScene/);
  });

  it('the picture wins over a chosen scene: the scene is not checked or written, and the preview says so', () => {
    const { project, civ } = civProject();
    civ.ext.borrowSceneFromLeader = 'NOT_A_LEADER';
    expect(issuesAt(project, 'ext.borrowSceneFromLeader')).toEqual([]);
    const explain = generateMod(project).explain.find((e) => e.componentId === civ.id)!;
    expect(explain.details.join('\n')).toContain("its leader’s own picture in diplomacy, not a scene");
    expect(explain.details.join('\n')).toMatch(/Its pictures: .*Leader picture/);
  });
});

describe("a civilization's map picture", () => {
  it('names its own file in Civilizations.MapImage instead of borrowing one', () => {
    const { project } = civProject();
    expect(fileOf(project, 'XML/Civ_Atlantis.xml')!.content).toContain('<MapImage>FC_AB12CD34_Map_CivAtlantis.dds</MapImage>');
    expect(fileOf(project, 'SQL/Civ_Atlantis_Art.sql')!.content).not.toContain('MapImage');
  });

  it("the frame is the game's: a rounded rectangle, opaque inside, clear at the edges and corners", () => {
    const a = mapFrameAlpha(360, 412);
    const at = (x: number, y: number) => a[y * 360 + x]!;
    expect(at(180, 206)).toBe(255);
    expect([at(0, 0), at(2, 206), at(180, 1), at(359, 411)]).toEqual([0, 0, 0, 0]);
    // The game's own alpha at these pixels (MapAmerica512.dds and the 44 others): either side of
    // each edge 32 and 223, the corner pixel clear. Its frame is a pixel off centre: 5 in from the left, 4 from the right.
    expect([at(4, 206), at(5, 206), at(6, 206)]).toEqual([32, 223, 255]);
    expect([at(356, 206), at(355, 206), at(354, 206)]).toEqual([32, 223, 255]);
    expect([at(180, 3), at(180, 4), at(180, 5)]).toEqual([32, 223, 255]);
    expect([at(180, 407), at(180, 406), at(180, 405)]).toEqual([32, 223, 255]);
    expect(at(5, 5)).toBe(0);
  });

  it('keeps a picture\'s own transparency inside the frame, and leaves other kinds untouched', () => {
    const img = { width: 360, height: 412, data: new Uint8Array(360 * 412 * 4).fill(255) };
    img.data[(206 * 360 + 180) * 4 + 3] = 100;
    const framed = withPictureFrame(img, 'map');
    expect(framed.data[(206 * 360 + 180) * 4 + 3]).toBe(100);
    expect(framed.data[3]).toBe(0);
    expect(img.data[3]).toBe(255);
    expect(withPictureFrame(img, 'leaderScene')).toBe(img);
  });
});

describe("a wonder's own picture", () => {
  it('a new world wonder writes WonderSplashImage and its corner, with its picture at 972x568', () => {
    const { project } = wonderProject();
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Building_Lighthouse_Of_Atlantis.sql')!.content;
    expect(sql).toContain("WonderSplashAnchor = 'L,B', WonderSplashImage = 'FC_AB12CD34_WonderSplash_BuildingLighthouse_Of_Atlantis.dds'");
    // Said in its box's words, never as the game's code.
    const said = generated.explain[0]!.details.join('\n');
    expect(said).toContain('Corner that stays in view: none → Bottom left');
    expect(said).toContain('Its pictures: Wonder picture.');
    expect(generated.imageJobs).toEqual([expect.objectContaining({ kind: 'wonderSplash', fileName: 'FC_AB12CD34_WonderSplash_BuildingLighthouse_Of_Atlantis.dds', width: 972, height: 568 })]);
  });

  it('a change to a game wonder sets its picture in place, and says so', () => {
    const { project, t } = changeProject();
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Tweak_Pyramids_Picture.sql')!.content;
    expect(sql).toContain("WonderSplashImage = 'FC_AB12CD34_WonderSplashTweak_Pyramids_Picture.dds'");
    expect(sql).toContain("WHERE Type = 'BUILDING_PYRAMID'");
    expect(generated.explain.find((e) => e.componentId === t.id)!.details.join('\n')).toContain('Wonder picture: its own, 972×568');
  });

  it('is a world wonder: a new one of its own class or replacing a game wonder, or a change to a game wonder', () => {
    const b = newBuilding('X');
    expect(isWorldWonderEdit(b)).toBe(false);
    b.ext.availability = { mode: 'wonder' };
    expect(isWorldWonderEdit(b)).toBe(true);
    b.ext.availability = { mode: 'unique', civilizationComponentId: null };
    expect(isWorldWonderEdit(b)).toBe(false);
    b.row = { new: 'BUILDING_PYRAMID' };
    expect(isWorldWonderEdit(b)).toBe(true);
    expect(isWorldWonderEdit(changeProject('BUILDING_PYRAMID').t)).toBe(true);
    expect(isWorldWonderEdit(changeProject('BUILDING_LIBRARY').t)).toBe(false);
    expect(isWorldWonderEdit(changeProject('BUILDING_HEROIC_EPIC').t)).toBe(false);
  });
});

describe('checks', () => {
  it('a missing picture is an error on its picker, for each kind', () => {
    const { project, civ } = civProject();
    project.assets = project.assets.filter((a) => a.id === 'dom');
    expect(issuesAt(project, 'ext.leader.assets.scene').map((i) => i.severity)).toEqual(['error']);
    expect(issuesAt(project, 'assets.map').map((i) => i.severity)).toEqual(['error']);
    expect(issuesAt(project, 'assets.map')[0]!.message).toContain('“Map picture”');
    expect(civ.id).toBeTruthy();
    const w = wonderProject();
    w.project.assets = [];
    expect(issuesAt(w.project, 'assets.wonderSplash').map((i) => i.severity)).toEqual(['error']);
    const c = changeProject();
    c.project.assets = [];
    expect(issuesAt(c.project, 'assets.wonderSplash').map((i) => i.severity)).toEqual(['error']);
  });

  it('a small picture is a warning on its picker; the game’s size is none', () => {
    expect(issuesAt(civProject().project, 'ext.leader.assets.scene')).toEqual([]);
    const { project } = civProject({ scene: [800, 450], map: [180, 206], dom: [640, 480] });
    for (const [field, size] of [['ext.leader.assets.scene', '1600×900'], ['assets.map', '360×412'], ['assets.dawnOfMan', '1024×768']] as const) {
      const found = issuesAt(project, field);
      expect(found.map((i) => i.severity), field).toEqual(['warning']);
      expect(found[0]!.message).toContain(size);
    }
  });

  it('a small picture is said once in the export', () => {
    const { project } = civProject({ scene: [64, 36], map: [64, 73], dom: [64, 48] });
    const session = newLeagueSession('Moot');
    session.assets = { sessionSplash: asset(project, 'session', 64, 39) };
    project.components.push(session);
    const sizes: Record<string, [number, number]> = { scene: [64, 36], map: [64, 73], dom: [64, 48], session: [64, 39] };
    const said = buildMod(project, (id) => png(...sizes[id]!)).warnings.filter((w) => /enlarged/.test(w.message));
    expect(said.map((w) => w.field).sort()).toEqual(['assets.dawnOfMan', 'assets.map', 'assets.sessionSplash', 'ext.leader.assets.scene']);
  });

  it('a wonder picture on a building that is not a world wonder is a warning; a corner not offered is an error', () => {
    const { project, b } = wonderProject();
    expect(issuesAt(project, 'assets.wonderSplash')).toEqual([]);
    b.ext.availability = { mode: 'everyone' };
    expect(issuesAt(project, 'assets.wonderSplash').map((i) => i.severity)).toEqual(['warning']);
    b.columns = { WonderSplashAnchor: 'C,C' };
    expect(issuesAt(project, 'WonderSplashAnchor').map((i) => i.severity)).toEqual(['error']);
    expect(issuesAt(changeProject('BUILDING_LIBRARY').project, 'assets.wonderSplash').map((i) => i.severity)).toEqual(['warning']);
  });
});

describe('export: each picture at its size and in its format', () => {
  const read = (id: string) => {
    const sizes: Record<string, [number, number]> = { scene: [1600, 900], map: [360, 412], dom: [1024, 768], splash: [972, 568] };
    const [w, h] = sizes[id] ?? [256, 256];
    return png(w, h);
  };
  const dds = (project: ModProject, path: string) => buildMod(project, read).files.find((f) => f.path === path)!.content as Uint8Array;

  it('leader still 1600x900 DXT1, map 360x412 DXT5 (its frame is transparency), wonder 972x568 DXT1', () => {
    const { project } = civProject();
    const scene = readDdsHeader(dds(project, 'Art/FC_AB12CD34_LeaderScene_CivAtlantis.dds'));
    expect([scene.width, scene.height, scene.fourCC]).toEqual([1600, 900, 'DXT1']);
    const mapBytes = dds(project, 'Art/FC_AB12CD34_Map_CivAtlantis.dds');
    const map = readDdsHeader(mapBytes);
    expect([map.width, map.height, map.fourCC]).toEqual([360, 412, 'DXT5']);
    const decoded = decodeDds(mapBytes);
    expect(decoded.data[3]).toBe(0);
    expect(decoded.data[(206 * 360 + 180) * 4 + 3]).toBe(255);
    const wonder = readDdsHeader(dds(wonderProject().project, 'Art/FC_AB12CD34_WonderSplash_BuildingLighthouse_Of_Atlantis.dds'));
    expect([wonder.width, wonder.height, wonder.fourCC]).toEqual([972, 568, 'DXT1']);
    const change = readDdsHeader(dds(changeProject().project, 'Art/FC_AB12CD34_WonderSplashTweak_Pyramids_Picture.dds'));
    expect([change.width, change.height, change.fourCC]).toEqual([972, 568, 'DXT1']);
  });

  it('"exact colours" writes every picture uncompressed, the map with its frame still in its transparency', () => {
    const { project } = civProject();
    project.properties.pictureFiles = 'exact';
    for (const [path, w, h] of [['Art/FC_AB12CD34_LeaderScene_CivAtlantis.dds', 1600, 900], ['Art/FC_AB12CD34_Map_CivAtlantis.dds', 360, 412]] as const) {
      const bytes = dds(project, path);
      expect(readDdsHeader(bytes).fourCC).toBe('');
      expect(bytes.length).toBe(128 + w * h * 4);
    }
    expect(decodeDds(dds(project, 'Art/FC_AB12CD34_Map_CivAtlantis.dds')).data[3]).toBe(0);
  });

  it('a picture of the wrong shape is letterboxed and said so in its kind\'s words', () => {
    const { project } = civProject();
    const result = buildMod(project, (id) => (id === 'scene' ? png(1200, 900) : read(id)));
    expect(result.warnings.some((w) => /1200×900, not the 1600×900 \(16:9\) shape of a leader picture/.test(w.message))).toBe(true);
  });

  it('every picture kind is a size DXT can hold', () => {
    // A small screen picture over other art (an influence bar is 81x7, the size its screens draw) is always
    // written uncompressed, as the game's own are (art/artFormat.ts), so its size need not be one DXT holds.
    for (const spec of Object.values(PICTURES)) if (!spec.overlay) expect([spec.width % 4, spec.height % 4]).toEqual([0, 0]);
  });
});

// ---------------------------------------------------------------- crop or letterbox (fit), and changes to game items

describe('fit inside or fill (crop)', () => {
  const solid = (w: number, h: number, paint: (x: number, y: number) => [number, number, number]) => {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...paint(x, y), 255], (y * w + x) * 4);
    return { width: w, height: h, data };
  };
  // A 4:3 picture whose left third is red, middle green, right blue.
  const thirds = solid(120, 90, (x) => (x < 40 ? [255, 0, 0] : x < 80 ? [0, 255, 0] : [0, 0, 255]));
  const px = (img: { width: number; data: Uint8Array }, x: number, y: number) => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

  it('fit inside: the whole picture on black bars; fill: cut to the shape keeping the middle, the start or the end', () => {
    const fit = toShape(thirds, 16, 9, 'fit');
    expect([fit.width, fit.height]).toEqual([160, 90]);
    expect(px(fit, 0, 45)).toEqual([0, 0, 0, 255]);
    expect(px(fit, 20, 45)).toEqual([255, 0, 0, 255]);
    const middle = toShape(thirds, 16, 9, 'fill');
    expect([middle.width, middle.height]).toEqual([120, 68]);
    const start = toShape(thirds, 3, 1, 'fill-start');
    const end = toShape(thirds, 3, 1, 'fill-end');
    // A 3:1 band of a 4:3 picture: 120x40, from the top, the middle or the bottom (the same colours, other rows).
    expect([start.width, start.height, end.height]).toEqual([120, 40, 40]);
    const tall = toShape(thirds, 1, 1, 'fill-start');
    expect([tall.width, px(tall, 0, 0)]).toEqual([90, [255, 0, 0, 255]]);
    expect(px(toShape(thirds, 1, 1, 'fill-end'), 89, 0)).toEqual([0, 0, 255, 255]);
    expect(px(toShape(thirds, 1, 1, 'fill'), 0, 0)).toEqual([255, 0, 0, 255]);
    expect(px(toShape(thirds, 1, 1, 'fill'), 30, 0)).toEqual([0, 255, 0, 255]);
  });

  it('its words, and when it is enlarged: fit inside only with both sides short, fill with either', () => {
    expect(fitWords(1200, 900, 'leaderScene', 'fit')).toBe('black bars at the sides');
    expect(fitWords(1200, 900, 'leaderScene', 'fill-start')).toBe('cropped to fill: its top and bottom cut off, keeping the top');
    expect(fitWords(2000, 900, 'leaderScene', 'fill')).toBe('cropped to fill: its left and right edges cut off, keeping the middle');
    expect(fitWords(1600, 900, 'leaderScene', 'fill')).toBe('');
    expect(pictureTooSmall(1600, 600, 'leaderScene', 'fit')).toBe(false);
    expect(pictureTooSmall(1600, 600, 'leaderScene', 'fill')).toBe(true);
    expect(pictureTooSmall(800, 450, 'leaderScene', 'fit')).toBe(true);
  });

  it('is stored beside the picture, is no image, goes with it when it is removed, and a stray one is reported', () => {
    const assets = { map: 'map', 'map.fit': 'fill-end' };
    expect(pictureFitOf(assets, 'map')).toBe('fill-end');
    expect(pictureFitOf({ map: 'map' }, 'map')).toBe('fit');
    expect(assetIdsOf({ assets })).toEqual(['map']);
    expect(withAsset(assets, 'map', null)).toEqual({});
    expect(withAsset(assets, 'map', 'other')).toEqual({ map: 'other', 'map.fit': 'fill-end' });
    const { civ } = civProject();
    civ.assets = { ...civ.assets, 'map.fit': 'fill' };
    expect(strayParts(civ).assets).toEqual([]);
    civ.assets = { ...civ.assets, 'icon.fit': 'fill' };
    expect(strayParts(civ).assets).toEqual(['icon.fit']);
  });

  it('export follows it: a 4:3 leader picture filled keeps no black bar; a fit not offered is an error on the picker', () => {
    const { project, civ } = civProject({ scene: [1200, 900] });
    civ.ext.leader.assets = { ...civ.ext.leader.assets, 'scene.fit': 'fill' };
    expect(generateMod(project).imageJobs.find((j) => j.kind === 'leaderScene')!.fit).toBe('fill');
    const read = (id: string) => (id === 'scene' ? png(1200, 900) : id === 'map' ? png(360, 412) : png(1024, 768));
    const result = buildMod(project, read);
    const still = decodeDds(result.files.find((f) => f.path === 'Art/FC_AB12CD34_LeaderScene_CivAtlantis.dds')!.content as Uint8Array);
    // Fit inside would leave a black column at the left edge; filled, the gradient's blue channel (128) is there.
    expect(still.data[(450 * 1600 + 2) * 4 + 2]).toBeGreaterThan(100);
    expect(result.warnings.some((w) => /it was cropped to fill: its top and bottom cut off, keeping the middle/.test(w.message))).toBe(true);
    civ.ext.leader.assets = { ...civ.ext.leader.assets, 'scene.fit': 'stretch' };
    expect(issuesAt(project, 'ext.leader.assets.scene').map((i) => i.severity)).toEqual(['error']);
  });

  it('the preview says how a picture of another shape is made to fit', () => {
    const { project, civ } = civProject({ map: [400, 412] });
    civ.assets = { ...civ.assets, 'map.fit': 'fill-start' };
    expect(generateMod(project).explain.find((e) => e.componentId === civ.id)!.details.join('\n')).toContain('Map picture (cropped to fill: its left and right edges cut off, keeping the left)');
  });

  it('a picture of another shape is shrunk keeping its shape, never stretched before it is fitted', () => {
    const big = { width: 4000, height: 3000, data: new Uint8Array(4000 * 3000 * 4) };
    const shrunk = shrinkKeepingShape(big, { w: 1600, h: 900 });
    expect([shrunk.width, shrunk.height]).toEqual([4000 * 0.8, 3000 * 0.8]);
    expect(shrinkKeepingShape(big, { w: 1024, h: 768 })).toMatchObject({ width: 2048, height: 1536 });
  });
});

describe('a change to a game civilization or leader takes its own pictures', () => {
  function change(area: 'civilization' | 'leader', row: string, place: string, size: [number, number]) {
    const project = markedProject('Changes', 'A');
    const t = newTweak(`${row} pictures`);
    t.area = area;
    t.row = { existing: row };
    t.assets = { [place]: asset(project, place, size[0], size[1]) };
    project.components.push(t);
    return { project, t };
  }

  it("a game civilization's map and Dawn of Man pictures, set in place", () => {
    const { project, t } = change('civilization', 'CIVILIZATION_AMERICA', 'map', [360, 412]);
    t.assets = { ...t.assets, dawnOfMan: asset(project, 'dom', 1024, 768) };
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content;
    expect(sql).toMatch(/UPDATE Civilizations SET .*MapImage = 'FC_AB12CD34_MapTweak_Civilization_America_Pictures\.dds'.* WHERE Type = 'CIVILIZATION_AMERICA'/);
    expect(sql).toMatch(/DawnOfManImage = 'FC_AB12CD34_DOMTweak_Civilization_America_Pictures\.dds'/);
    expect(generated.imageJobs.map((j) => [j.kind, j.width, j.height])).toEqual([['map', 360, 412], ['dawnOfMan', 1024, 768]]);
    expect(generated.explain.find((e) => e.componentId === t.id)!.details.join('\n')).toContain('Map picture: its own, 360×412');
  });

  it("a game leader's still scene: the scene file, imported, named by ArtDefineTag", () => {
    const { project, t } = change('leader', 'LEADER_WASHINGTON', 'scene', [1600, 900]);
    const generated = generateMod(project);
    const scene = generated.files.find((f) => f.path.endsWith('_Scene.xml') || f.path.startsWith('Art/FC_AB12CD34_LeaderSceneTweak_'))!;
    expect(scene.importIntoVFS).toBe(true);
    expect(scene.content).toContain(`<LeaderScene FallbackImage="${scene.path.slice(4, -4)}.dds">`);
    const sql = generated.files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content;
    expect(sql).toContain(`ArtDefineTag = '${scene.path.slice(4)}' WHERE Type = 'LEADER_WASHINGTON'`);
    expect(t.id).toBeTruthy();
  });

  it('the same checks: missing an error, small a warning, on the picker', () => {
    const small = change('leader', 'LEADER_WASHINGTON', 'scene', [800, 450]);
    expect(issuesAt(small.project, 'assets.scene').map((i) => i.severity)).toEqual(['warning']);
    small.project.assets = [];
    expect(issuesAt(small.project, 'assets.scene').map((i) => i.severity)).toEqual(['error']);
    const map = change('civilization', 'CIVILIZATION_AMERICA', 'map', [180, 206]);
    expect(issuesAt(map.project, 'assets.map').map((i) => i.severity)).toEqual(['warning']);
  });
});
