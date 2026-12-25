/**
 * A mod's own pictures: a look-alike copies the game's own look
 * whatever the order of items (database state); a game leader's still says it has no voice; a fit the editor cannot
 * show is dropped on opening and said; the preview is the build's own pixels; change files carry the mod's mark;
 * a tiny picture keeps its shape.
 */

import { describe, expect, it, vi } from 'vitest';
import { PNG } from 'pngjs';
import { newCivilization, newGreatWork, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { buildMod } from '../src/core/build';
import { loadProject } from '../src/core/migrate';
import { exportPicture, fitWords, PICTURES, pictureSize, shapeOf, toShape } from '../src/core/art/pictures';
import { resample } from '../src/core/vendor/modules/image';
import { packageNeeds } from '../src/core/validate';
import { requiredPackages } from '../src/core/schema/packages';
import { picturePreview } from '../src/core/art/picturePreview';
import { decodeDds } from '../src/core/art/ddsCompressed';
import { largestDrawnSizes } from '../src/core/generate/shared';
import { tidiedNotice } from '../src/renderer/src/state';
import type { ModProject } from '../src/core/types';
import { namesEdit } from './support/lists';
import { projectDatabaseState } from './support/civ5dbState';
import { markedProject } from './support/ownFiles';

const add = (p: ModProject, id: string, w: number, h: number) => {
  p.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: w, height: h });
  return id;
};

/** Atlantis looks like Greece (Alexander's scene); changes give Greece and Alexander pictures of their own. */
function lookAlike(changesFirst: boolean): ModProject {
  const project = markedProject('Db', 'A');
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
  civ.ext.borrowSceneFromLeader = 'LEADER_ALEXANDER';
  const greece = newTweak('Greece pics');
  greece.area = 'civilization';
  greece.row = { existing: 'CIVILIZATION_GREECE' };
  greece.assets = { map: add(project, 'm', 360, 412), dawnOfMan: add(project, 'd', 1024, 768) };
  const alex = newTweak('Alex pic');
  alex.area = 'leader';
  alex.row = { existing: 'LEADER_ALEXANDER' };
  alex.assets = { scene: add(project, 's', 1600, 900) };
  project.components.push(...(changesFirst ? [greece, alex, civ] : [civ, greece, alex]));
  return project;
}

describe('a look-alike copies the game’s own look, whatever the order of items', () => {
  for (const changesFirst of [false, true]) {
    it(`changes ${changesFirst ? 'before' : 'after'} the civilization in the project`, () => {
      const state = projectDatabaseState(lookAlike(changesFirst));
      expect(state.errors).toEqual([]);
      const tables = state.tables as Record<string, { added?: Record<string, unknown>[]; changed?: { key: Record<string, unknown>; columns: Record<string, unknown[]> }[] }>;
      const atlantis = tables.Civilizations!.added!.find((r) => r.Type === 'CIVILIZATION_ATLANTIS')!;
      expect([atlantis.MapImage, atlantis.DawnOfManImage]).toEqual(['MapMacedonia512.dds', 'DOM_Alex.dds']);
      const leader = tables.Leaders!.added!.find((r) => r.Type !== undefined)!;
      expect(leader.ArtDefineTag).toBe('Alexander_Scene.xml');
      // Greece and Alexander themselves are changed.
      expect(tables.Civilizations!.changed![0]!.columns.MapImage![1]).toMatch(/^FC_AB12CD34_MapTweak_/);
      expect(tables.Leaders!.changed![0]!.columns.ArtDefineTag![1]).toMatch(/^FC_AB12CD34_LeaderSceneTweak_.*\.xml$/);
      // The "Looks like" line is true in both orders.
      const said = generateMod(lookAlike(changesFirst)).explain.flatMap((e) => e.details).join('\n');
      expect(said).toContain("Looks like Greece (Alexander’s diplomacy scene)");
    });
  }
});

describe('a game leader’s still scene', () => {
  it('says in its line that it is shown without its voice', () => {
    const said = generateMod(lookAlike(false)).explain.flatMap((e) => e.details).join('\n');
    expect(said).toContain('Leader picture: its own, 1600×900, shown instead of its animated scene, without its voice');
  });
});

describe('picture files carry the mod’s mark', () => {
  it('the mod id’s first 8 characters, whatever the identifier prefix, for a change and a new civilization alike', () => {
    const p = lookAlike(false);
    const names = (q: ModProject) => generateMod(q).imageJobs.map((j) => j.fileName);
    p.properties.guid = 'ab12cd34-0000-4000-8000-000000000000';
    expect(names(p)).toEqual(['FC_AB12CD34_MapTweak_Greece_Pics.dds', 'FC_AB12CD34_DOMTweak_Greece_Pics.dds', 'FC_AB12CD34_LeaderSceneTweak_Alex_Pic.dds']);
    p.properties.typePrefix = 'ART';
    expect(names(p)).toEqual(['FC_AB12CD34_MapTweak_Greece_Pics.dds', 'FC_AB12CD34_DOMTweak_Greece_Pics.dds', 'FC_AB12CD34_LeaderSceneTweak_Alex_Pic.dds']);
    const civ = p.components.find((c) => c.area === 'civilization' && 'new' in c.row)!;
    civ.assets = { ...civ.assets, map: add(p, 'cm', 360, 412) };
    expect(names(p)).toContain('FC_AB12CD34_Map_CivAtlantis.dds');
  });
});

describe('a fit the editor cannot show is dropped when the project opens', () => {
  it('a value that is not a choice, or a fit with no picture; each said in the opening notice', () => {
    const p = lookAlike(false);
    const civ = p.components.find((c) => c.area === 'civilization' && 'new' in c.row)! as ModProject['components'][number] & { ext: { leader: { assets: Record<string, string> } } };
    civ.ext.leader.assets = { scene: add(p, 'cs', 1600, 900), 'scene.fit': 'stretch' };
    civ.assets = { ...civ.assets, 'map.fit': 'fill' };
    const changed: string[] = [];
    const loaded = loadProject(JSON.parse(JSON.stringify(p)), [], changed);
    const back = loaded.components.find((c) => c.id === civ.id)! as typeof civ;
    expect(back.ext.leader.assets).toEqual({ scene: 'cs' });
    expect(back.assets['map.fit']).toBeUndefined();
    expect(changed).toEqual([
      '“Atlantis”: how its map picture fills its shape (“fill”) was kept with no picture, so it was removed',
      '“Atlantis”: how its leader picture fills its shape (“stretch”) is not one of the choices, so it was removed',
    ]);
    expect(tidiedNotice(changed)).toContain('so it changed or removed some of it');
    // A good fit is kept.
    civ.ext.leader.assets = { scene: 'cs', 'scene.fit': 'fill-end' };
    expect((loadProject(JSON.parse(JSON.stringify(p))).components.find((c) => c.id === civ.id) as typeof civ).ext.leader.assets['scene.fit']).toBe('fill-end');
  });
});

/** A PNG with a pattern: columns of colour, so a crop or a stretch shows. */
function png(width: number, height: number): Buffer {
  const p = new PNG({ width, height });
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      p.data[i] = (x * 37) & 255;
      p.data[i + 1] = (y * 53) & 255;
      p.data[i + 2] = ((x ^ y) * 11) & 255;
      p.data[i + 3] = 255;
    }
  return PNG.sync.write(p);
}

describe('the preview is the export’s own pixels', () => {
  // Millions of pixels are encoded, decoded and compared: right or wrong is the point here, not speed, so the test has
  // room on a busy computer (tests/perf times the pipeline).
  it('shrunk to the largest size drawn in the mod, fitted, encoded and decoded: equal to the file the build writes', { timeout: 30_000 }, () => {
    const p = markedProject('Prev', 'A');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
    civ.ext.leader.assets = { scene: add(p, 'big', 3400, 2550), 'scene.fit': 'fill-start' };
    p.components.push(civ);
    // The same shape as 4000 × 3000 and still over twice the size drawn each way, so it is shrunk once first.
    const bytes = png(3400, 2550);
    const result = buildMod(p, () => bytes);
    const file = decodeDds(result.files.find((f) => f.path === 'Art/FC_AB12CD34_LeaderScene_CivAtlantis.dds')!.content as Uint8Array);
    const src = PNG.sync.read(bytes);
    const largest = largestDrawnSizes(generateMod(p)).get('big')!;
    expect(src.width > 2 * largest.w && src.height > 2 * largest.h).toBe(true);
    const preview = picturePreview({ width: src.width, height: src.height, data: new Uint8Array(src.data) }, { kind: 'leaderScene', fit: 'fill-start', setting: undefined, largest });
    expect([preview.width, preview.height]).toEqual([1600, 900]);
    expect(Buffer.from(preview.data).equals(Buffer.from(file.data))).toBe(true);
  });

  it('a tiny picture keeps its shape: a square fitted inside a 16:9 picture is square, give or take a pixel', () => {
    const tiny = { width: 5, height: 5, data: new Uint8Array(5 * 5 * 4).fill(255) };
    const out = exportPicture(tiny, 'leaderScene', 'fit');
    const row = 450;
    let lit = 0;
    for (let x = 0; x < 1600; x++) if (out.data[(row * 1600 + x) * 4]! > 128) lit++;
    expect(Math.abs(lit - 900)).toBeLessThanOrEqual(1);
    // Filled: the whole picture is the image, no bar.
    const filled = exportPicture(tiny, 'leaderScene', 'fill');
    expect(filled.data[(450 * 1600) * 4]).toBe(255);
  });
});

describe('a very long or very tall picture', () => {
  const FILLS = ['fill', 'fill-start', 'fill-end'] as const;
  /** Every pixel its own colour, changing along both sides. */
  const picture = (width: number, height: number) => {
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([Math.round(127 + 120 * Math.sin(x / 9)), Math.round(127 + 120 * Math.cos(y / 5)), (x * 3 + y) % 256, 255], (y * width + x) * 4);
    return { width, height, data };
  };
  /** Enlarged whole, then cut: what the cut before enlarging must come to. */
  const whole = (src: ReturnType<typeof picture>, width: number, height: number, fit: (typeof FILLS)[number]) => {
    const scale = Math.max(width / src.width, height / src.height);
    return resample(toShape(resample(src, Math.round(src.width * scale), Math.round(src.height * scale)), width, height, fit), width, height);
  };

  it('filled, it is the same picture cut before it is enlarged as after, at each end and in the middle', () => {
    const { width, height } = PICTURES.kindBackground;
    for (const [w, h] of [[901, 24], [900, 25], [24, 901], [25, 900]] as const) for (const fit of FILLS) {
      const src = picture(w, h);
      const [made, meant] = [exportPicture(src, 'kindBackground', fit), whole(src, width, height, fit)];
      let most = 0;
      let sum = 0;
      for (let i = 0; i < made.data.length; i++) { const d = Math.abs(made.data[i]! - meant.data[i]!); sum += d; if (d > most && i % 4 !== 2) most = d; }
      expect(sum / made.data.length, `${w}x${h} ${fit}`).toBeLessThan(0.2);
      expect(most, `${w}x${h} ${fit}`).toBeLessThanOrEqual(1);
    }
  }, 300_000);

  it('one that is not so long is made as before, to the byte', () => {
    for (const fit of FILLS) expect(Buffer.from(exportPicture(picture(500, 80), 'kindBackground', fit).data).equals(Buffer.from(whole(picture(500, 80), 524, 300, fit).data)), fit).toBe(true);
  });

  it('takes no more room than a large picture does, down to a side of one pixel', { timeout: 300_000 }, () => {
    const sizes: [number, number][] = [];
    const real = Uint8Array;
    for (const [w, h, kind, fit] of [[4096, 2, 'map', 'fill'], [8192, 1, 'leaderScene', 'fill-end'], [1, 8192, 'statusBar', 'fit'], [1, 8192, 'dawnOfMan', 'fill'], [8192, 1, 'map', 'fit']] as const) {
      let largest = 0;
      vi.stubGlobal('Uint8Array', new Proxy(real, { construct: (t, args) => { if (typeof args[0] === 'number') largest = Math.max(largest, args[0]); return Reflect.construct(t, args) as object; } }));
      try {
        const made = exportPicture({ width: w, height: h, data: new real(w * h * 4).fill(255) }, kind, fit);
        expect([made.width, made.height]).toEqual([PICTURES[kind].width, PICTURES[kind].height]);
        // The middle is the picture, whichever way it was made to shape.
        expect(made.data[((made.height >> 1) * made.width + (made.width >> 1)) * 4 + 3]).toBeGreaterThan(0);
      } finally {
        vi.unstubAllGlobals();
      }
      sizes.push([w, largest]);
      expect(largest, `${w}x${h} ${kind} ${fit}`).toBeLessThanOrEqual(8193 * 8193 * 4);
    }
    expect(sizes).toHaveLength(5);
  });
});

describe('a change that only gives a DLC civilization or leader pictures needs its package', () => {
  it('a map and Dawn of Man picture for Polynesia, a still scene for Kamehameha: each a reason for the Polynesia DLC', () => {
    const p = markedProject('Pkg', 'A');
    const poly = newTweak('Polynesia pics');
    poly.area = 'civilization';
    poly.row = { existing: 'CIVILIZATION_POLYNESIA' };
    poly.assets = { map: add(p, 'm', 360, 412), dawnOfMan: add(p, 'd', 1024, 768) };
    const kam = newTweak('Kamehameha pic');
    kam.area = 'leader';
    kam.row = { existing: 'LEADER_KAMEHAMEHA' };
    kam.assets = { scene: add(p, 's', 1600, 900) };
    p.components.push(poly, kam);
    const need = packageNeeds(p).find((n) => n.package.label === 'Polynesia DLC');
    expect(need, 'Polynesia DLC needed').toBeDefined();
    expect(new Set(need!.reasons.map((r) => r.componentId))).toEqual(new Set([poly.id, kam.id]));
    expect(requiredPackages(p.properties, packageNeeds(p)).map((x) => x.label)).toContain('Polynesia DLC');
  });
});

describe('a painting goes through the one picture path (kind `painting`, its own shape)', () => {
  /** A painting whose imported picture is w x h. */
  const painting = (w: number, h: number) => {
    const p = markedProject('Paint', 'A');
    const g = newGreatWork('Fen at Dusk');
    g.columns = { ...g.columns, GreatWorkClassType: 'GREAT_WORK_ART' };
    g.assets = { image: add(p, 'img', w, h) };
    p.components.push(g);
    return { p, g };
  };

  it('its job is kind `painting`, at its own size; the preview is the file the build writes, byte for byte', { timeout: 30_000 }, () => {
    for (const [w, h] of [[2400, 1800], [1500, 3000], [300, 200]] as const) {
      const { p } = painting(w, h);
      const job = generateMod(p).imageJobs[0]!;
      expect(job.kind).toBe('painting');
      expect([job.width, job.height]).toEqual(Object.values(pictureSize('painting', w, h)));
      const bytes = png(w, h);
      const file = decodeDds(buildMod(p, () => bytes).files.find((f) => f.path === `Art/${job.fileName}`)!.content as Uint8Array);
      expect([file.width, file.height]).toEqual([job.width, job.height]);
      const src = PNG.sync.read(bytes);
      const preview = picturePreview({ width: w, height: h, data: new Uint8Array(src.data) }, { kind: 'painting', fit: 'fit', setting: undefined, largest: largestDrawnSizes(generateMod(p)).get('img') });
      expect(Buffer.from(preview.data).equals(Buffer.from(file.data)), `${w}x${h}`).toBe(true);
    }
  });

  it('keeps its shape: no fit choice, no shape words, and a stored fit is dropped when the project opens', () => {
    expect(shapeOf(123, 4567, 'painting')).toBe('same');
    expect(fitWords(123, 4567, 'painting', 'fill')).toBe('');
    const { p, g } = painting(1200, 900);
    g.assets = { ...g.assets, 'image.fit': 'fill' };
    const changed: string[] = [];
    const back = loadProject(JSON.parse(JSON.stringify(p)), [], changed).components.find((c) => c.id === g.id)!;
    expect(back.assets).toEqual({ image: 'img' });
    expect(changed).toEqual(['“Fen at Dusk”: how its painting fills its shape (“fill”) is not used (it keeps its own shape), so it was removed']);
  });
});
