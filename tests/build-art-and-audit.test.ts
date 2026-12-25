/**
 * The pictures an export makes, and its audit file:
 * non-square and small images are padded rather than stretched, with warnings;
 * a no-art export keeps a full export's art or says what is missing; the audit
 * lists art files and every warning.
 */

import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { buildMod, BUILD_AUDIT_FILE } from '../src/core/build';
import { decodeDds } from '../src/core/art/ddsCompressed';
import { newCivilization } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { namesEdit } from './support/lists';
import { isNew } from '../src/core/types';
import { markedProject } from './support/ownFiles';

function png(width: number, height: number): Buffer {
  const img = new PNG({ width, height });
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = 200;
    img.data[i + 1] = 40;
    img.data[i + 2] = 40;
    img.data[i + 3] = 255;
  }
  return PNG.sync.write(img);
}

function civProject(): ModProject {
  const project = markedProject('Art Test', 'A');
  const civ = newCivilization('Foo');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Town']) };
  project.components.push(civ);
  return project;
}

function withAsset(project: ModProject, id: string, width: number, height: number, place: 'icon' | 'dawnOfMan') {
  project.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width, height });
  const civ = project.components[0]!;
  if (isNew(civ, 'civilization')) civ.assets = { ...civ.assets, [place]: id };
}

describe('art conversion', () => {
  it('pads a non-square icon onto a transparent square and warns, instead of stretching it', () => {
    const project = civProject();
    withAsset(project, 'wide', 200, 100, 'icon');
    const result = buildMod(project, () => png(200, 100));
    const dds = result.files.find((f) => f.path === 'Art/FC_AB12CD34_CivFoo_256.dds')!.content as Uint8Array;
    // Top-left pixel (after the 128-byte header) is padding: transparent. A
    // stretched image would be opaque red there.
    expect(dds[131]).toBe(0);
    const messages = result.warnings.map((w) => w.message).join('\n');
    expect(messages).toMatch(/wide\.png is 200×100, not square/);
    expect(messages).toMatch(/smaller than the 256×256 icon/);
    expect(result.warnings.find((w) => /not square/.test(w.message))!.componentId).toBe(project.components[0]!.id);
  });

  it('letterboxes a Dawn of Man image that is not 4:3, and warns', () => {
    const project = civProject();
    withAsset(project, 'dom', 800, 800, 'dawnOfMan');
    const result = buildMod(project, () => png(800, 800));
    const dds = result.files.find((f) => f.path.startsWith('Art/FC_AB12CD34_DOM_'))!.content as Uint8Array;
    // Written as DXT1 (src/core/art/artFormat.ts), so read it back decoded.
    const image = decodeDds(dds);
    // Left edge is a black bar (opaque black), not stretched red.
    expect([...image.data.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
    expect(result.warnings.map((w) => w.message).join('\n')).toMatch(/not the 1024×768 \(4:3\) shape/);
  });
});

describe('no-art export', () => {
  it("keeps the previous export's art, lists it in the .modinfo, and warns", () => {
    const project = civProject();
    const previous = new Map([['Art/FC_AB12CD34_CivFoo_256.dds', new Uint8Array([1, 2, 3])]]);
    const asked: string[] = [];
    const result = buildMod(project, () => png(1, 1), {
      includeArt: false,
      readExistingArt: (folder, path) => {
        asked.push(folder);
        return previous.get(path) ?? null;
      },
    });
    expect(asked[0]).toBe('Art Test (v 1)');
    const kept = result.files.find((f) => f.path === 'Art/FC_AB12CD34_CivFoo_256.dds');
    expect(kept?.content).toEqual(new Uint8Array([1, 2, 3]));
    const modinfo = result.files.find((f) => f.path === result.modinfoFileName)!.content as string;
    expect(modinfo).toMatch(/import="1">Art\/FC_AB12CD34_CivFoo_256\.dds</);
    const messages = result.warnings.map((w) => w.message).join('\n');
    expect(messages).toMatch(/1 art file was kept from the previous export/);
    expect(messages).toMatch(/do not exist/);
  });

  it('with no previous export, warns that the art the mod points at does not exist', () => {
    const result = buildMod(civProject(), () => png(1, 1), { includeArt: false });
    expect(result.files.some((f) => f.path.startsWith('Art/'))).toBe(false);
    expect(result.warnings.map((w) => w.message).join('\n')).toMatch(/files the mod points at do not exist/);
  });
});

describe('the audit file', () => {
  it('lists the art files and every warning the export returns', () => {
    const project = civProject();
    withAsset(project, 'wide', 200, 100, 'icon');
    const result = buildMod(project, () => png(200, 100));
    const audit = JSON.parse(result.files.find((f) => f.path === BUILD_AUDIT_FILE)!.content as string);
    const paths = audit.files.map((f: { path: string }) => f.path);
    expect(paths).toContain('Art/FC_AB12CD34_CivFoo_256.dds');
    expect(audit.files.find((f: { path: string }) => f.path === 'Art/FC_AB12CD34_CivFoo_256.dds').format).toBe('art');
    expect(audit.warnings).toEqual(result.warnings);
    expect(result.warnings.some((w) => /not square/.test(w.message))).toBe(true);
  });
});
