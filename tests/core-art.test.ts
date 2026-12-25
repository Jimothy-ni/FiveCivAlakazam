import { describe, expect, it } from 'vitest';
import { resample } from '../src/core/vendor/modules/image';
import { encodeDds } from '../src/core/vendor/modules/dds';
import { CIV5_ICON_SIZES, deriveWhiteSymbol, placeholderIcon } from '../src/core/vendor/domains/civ5/alpha-icon';
import { standInIcons } from '../src/core/art/standIn';
import { newCivilization, newProject, newReligion, newTechnology } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { analyzeProject } from '../src/core/analyze';

describe('art pipeline', () => {
  it('encodes a correct uncompressed BGRA DDS header', () => {
    const img = placeholderIcon(4);
    const dds = encodeDds(img);
    expect(dds.length).toBe(128 + 4 * 4 * 4);
    const view = new DataView(dds.buffer);
    expect(view.getUint32(0, true)).toBe(0x20534444); // "DDS "
    expect(view.getUint32(4, true)).toBe(124);
    expect(view.getUint32(12, true)).toBe(4); // height
    expect(view.getUint32(16, true)).toBe(4); // width
    expect(view.getUint32(88, true)).toBe(32); // bpp
    expect(view.getUint32(92, true)).toBe(0x00ff0000); // R mask
  });

  it('resamples down with area averaging', () => {
    const img = placeholderIcon(64);
    const small = resample(img, 32, 32);
    expect(small.width).toBe(32);
    expect(small.data.length).toBe(32 * 32 * 4);
    // Center stays opaque, corners stay transparent.
    const center = (16 * 32 + 16) * 4;
    expect(small.data[center + 3]).toBe(255);
    expect(small.data[3]).toBe(0);
  });

  it('derives a white symbol preserving the alpha silhouette', () => {
    const img = placeholderIcon(8);
    const white = deriveWhiteSymbol(img, { mode: 'alpha' }).image;
    const center = (4 * 8 + 4) * 4;
    expect(white.data[center]).toBe(255);
    expect(white.data[center + 1]).toBe(255);
    expect(white.data[center + 3]).toBe(img.data[center + 3]);
  });
});

describe('the stand-in for a picture nobody has imported yet', () => {
  const coloursOf = (img: { data: Uint8Array }) => new Set(Array.from({ length: img.data.length / 4 }, (_, i) => i * 4).filter((i) => img.data[i + 3]! > 0).map((i) => `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`));
  const alphaAt = (img: { data: Uint8Array; width: number }, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]!;

  it('as a symbol the game colours is white on transparent, a ring at every size', () => {
    for (const [size, img] of standInIcons(CIV5_ICON_SIZES.alpha, true)) {
      expect([...coloursOf(img)], String(size)).toEqual(['255,255,255']);
      const mid = Math.floor(size / 2);
      expect(alphaAt(img, mid, mid), `${size}: the hole`).toBe(0);
      expect(alphaAt(img, mid, Math.round(size * 0.12)), `${size}: the ring`).toBeGreaterThan(200);
      expect(alphaAt(img, 0, 0), `${size}: the corner`).toBe(0);
    }
  });

  it('has smooth slanted edges, and keeps its two colours as an icon', () => {
    const img = standInIcons([64]).get(64)!;
    expect(Array.from({ length: 64 * 64 }, (_, i) => img.data[i * 4 + 3]!).some((a) => a > 0 && a < 255)).toBe(true);
    expect(coloursOf(img).size).toBeGreaterThan(1);
  });

  it('a civilization and a religion with no icon get the white one for their symbols, and every part shown with one says so', () => {
    const civ = newCivilization('Frisia');
    const religion = newReligion('Saltism');
    const tech = newTechnology('Peat');
    const project = { ...newProject('M', 'me', { typePrefix: 'M' }), components: [civ, religion, tech] };
    const jobs = generateMod(project).iconJobs.filter((j) => j.source.kind === 'placeholder');
    expect(jobs.map((j) => [j.fileBase.replace(/[A-Z][a-z]+$/, ''), 'white' in j.source && !!j.source.white] as const).filter(([, white]) => white)).toHaveLength(2);
    const said = analyzeProject(project).allIssues.filter((i) => /stand-in/.test(i.message));
    expect([...new Set(jobs.map((j) => j.componentId))].sort()).toEqual([...new Set(said.map((i) => i.componentId))].sort());
    expect(said.every((i) => i.todo && i.field)).toBe(true);
  });
});
