import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { buildMod } from '../src/core/build';
import { sampleProject } from './support/sampleProject';
import { withAsset } from '../src/core/types';

/** A square PNG: `inside` paints the centre disc, `outside` the rest. */
function png(size: number, inside: [number, number, number, number], outside: [number, number, number, number]): Buffer {
  const img = new PNG({ width: size, height: size });
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = Math.hypot(x - c, y - c) <= size * 0.35 ? inside : outside;
      img.data.set(px, (y * size + x) * 4);
    }
  }
  return PNG.sync.write(img);
}

function build(icon: Buffer) {
  const { project, civ } = sampleProject();
  project.assets.push({ id: 'icon1', fileName: 'icon1.png', originalName: 'icon.png', width: 64, height: 64 });
  civ.assets = withAsset(civ.assets, 'icon', 'icon1');
  const result = buildMod(project, () => icon);
  const alpha = result.files.find((f) => f.path === 'Art/FC_AB12CD34_CivAtlantis__Alpha_64.dds')!.content as Uint8Array;
  const opaque = alpha.subarray(128).filter((_, i) => i % 4 === 3 && alpha[128 + i]! > 0).length;
  const found = result.warnings.filter((w) => w.message.match(/^The white (?:civilization )?symbol/));
  return { opaque, messages: found.map((w) => w.message), found, civ };
}

describe('white symbol in the build', () => {
  it('traces cut-out art by its alpha, with no white-symbol warning', () => {
    const { opaque, messages } = build(png(64, [240, 200, 40, 255], [0, 0, 0, 0]));
    expect(opaque).toBeGreaterThan(0);
    expect(opaque).toBeLessThan(64 * 64);
    expect(messages).toEqual([]);
  });

  it('traces art on an opaque background by contrast, and says so', () => {
    const { opaque, messages } = build(png(64, [240, 240, 240, 255], [20, 40, 120, 255]));
    expect(opaque).toBeGreaterThan(0);
    expect(opaque).toBeLessThan(64 * 64); // not the solid square alpha mode would give
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^The white civilization symbol of “[^”]+” was traced from colour contrast/);
    expect(messages[0]).not.toMatch(/second colour/);
  });

  it('says when a hole drawn in a second colour is filled in', () => {
    const ring = PNG.sync.read(png(64, [240, 200, 20, 255], [20, 40, 120, 255]));
    for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) ring.data.set([255, 255, 255, 255], (y * 64 + x) * 4);
    const { messages } = build(PNG.sync.write(ring));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/traced from colour contrast.*a hole or detail in a second colour is filled in\. Check/);
  });

  it('warns when the symbol can hardly be seen, and says why', () => {
    const near = build(png(64, [50, 70, 150, 255], [20, 40, 120, 255]));
    expect(near.opaque).toBeGreaterThan(0);
    expect(near.messages).toHaveLength(1);
    expect(near.messages[0]).toMatch(/can hardly be seen: the shape in its image is too close in colour to the background/);
    const clear = build(png(64, [240, 200, 40, 90], [0, 0, 0, 0]));
    expect(clear.messages).toHaveLength(1);
    expect(clear.messages[0]).toMatch(/can hardly be seen: its image is nearly see-through/);
  });

  it('warns when the symbol comes out empty, on the civilization at its icon', () => {
    const { opaque, messages, found, civ } = build(png(64, [20, 40, 120, 255], [20, 40, 120, 255]));
    expect(opaque).toBe(0);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^The white civilization symbol of “[^”]+” came out empty: its image has no shape to trace/);
    expect(found.map((w) => [w.severity, w.componentId, w.field])).toEqual([['warning', civ.id, 'assets.icon']]);
  });
});
