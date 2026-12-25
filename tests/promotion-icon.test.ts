/** A promotion's icon: one picture from the maker, and at each size the ground the game's own promotions have there. */
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { hasOwnGround, promotionGround, promotionIcon } from '../src/core/art/promotionIcon';
import { buildMod } from '../src/core/build';
import { newPolicy, newProject, newPromotion, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { ATLAS_SIZES } from '../src/core/schema/civ5data';
import { changeIconWords, fieldLabel } from '../src/core/schema/fieldLabels';
import type { ModComponent } from '../src/core/types';
import { pictureWords } from '../src/renderer/src/PreviewPane';

const GOLD = [250, 210, 0, 255] as const;
/** A picture 256 across: gold where `inside` says (coordinates from -0.5 to 0.5), clear elsewhere. */
function picture(inside: (u: number, v: number) => boolean) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (inside((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5)) data.set(GOLD, (y * size + x) * 4);
  return { width: size, height: size, data };
}
const cross = picture((u, v) => (Math.abs(u) < 0.06 && Math.abs(v) < 0.25) || (Math.abs(v) < 0.06 && Math.abs(u) < 0.25));
const disc = picture((u, v) => Math.hypot(u, v) < 0.336);
const wide = picture((_, v) => Math.abs(v) < 0.08);
type Image = { width: number; height: number; data: Uint8Array };
const at = (i: Image, x: number, y: number) => [...i.data.subarray((y * i.width + x) * 4, (y * i.width + x) * 4 + 4)];
const solidBox = (i: Image, is: (p: number[]) => boolean) => {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < i.height; y++) {
    for (let x = 0; x < i.width; x++) {
      if (!is(at(i, x, y))) continue;
      xs.push(x);
      ys.push(y);
    }
  }
  return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
};
const isGold = (p: number[]) => p[3]! > 128 && p[0]! > 150 && p[2]! < 100;

describe('the ground at each size', () => {
  it('is the game’s: a disc at 256, nothing at 64 and 45, a plate at 32', () => {
    expect([256, 64, 45, 32].map(promotionGround)).toEqual(['disc', 'none', 'none', 'plate']);
    expect(solidBox(promotionIcon(cross, 32), (p) => p[3]! > 128)).toEqual([4, 26, 5, 27]);
    expect(solidBox(promotionIcon(cross, 256), (p) => p[3]! > 128)).toEqual([42, 213, 42, 213]);
    for (const size of [64, 45]) expect(solidBox(promotionIcon(cross, size), (p) => p[3]! > 128)).toEqual(solidBox(promotionIcon(cross, size), isGold));
  });

  it('keeps the shape itself, gold on blue at 32 and gold on black at 256', () => {
    expect(isGold(at(promotionIcon(cross, 32), 16, 16))).toBe(true);
    const [r, , b, a] = at(promotionIcon(cross, 32), 7, 8);
    expect(a).toBe(255);
    expect(b).toBeGreaterThan(r! + 30);
    expect(isGold(at(promotionIcon(cross, 256), 128, 128))).toBe(true);
    expect(Math.max(...at(promotionIcon(cross, 256), 60, 150).slice(0, 3))).toBeLessThan(90);
  });

  it('makes a shape that would leave the plate smaller, and centres it on the plate', () => {
    const [left, right, top, bottom] = solidBox(promotionIcon(wide, 32), isGold);
    expect(left).toBeGreaterThanOrEqual(5);
    expect(right).toBeLessThanOrEqual(26);
    expect(left! + right!).toBe(30);
    expect(top! + bottom!).toBe(32);
  });

  it('knows a picture that brings its own background', () => {
    expect([cross, wide, disc, picture(() => true)].map(hasOwnGround)).toEqual([false, false, true, true]);
  });
});

describe('in a mod', () => {
  const change = newTweak('Shocking');
  change.area = 'promotion';
  change.row = { existing: 'PROMOTION_SHOCK_1' };
  const mod = (c: ModComponent) => {
    const p = newProject('Promo', 'T');
    p.assets = [{ id: 'pic', fileName: 'pic.png', originalName: 'pic.png', width: 256, height: 256 }];
    c.assets = { icon: 'pic' };
    p.components = [c];
    return p;
  };
  const png = (i: Image) => {
    const out = new PNG({ width: i.width, height: i.height });
    out.data.set(i.data);
    return PNG.sync.write(out);
  };
  /** Whether the 32 size has anything beside the shape: the pixel at (6, 25), on the plate and off the cross. */
  const plated = (c: ModComponent, i: Image) => {
    const files = buildMod(mod(c), () => png(i)).files.filter((f) => /^Art\/.*_32\.dds$/.test(f.path));
    expect(files).toHaveLength(1);
    return (files[0]!.content as Uint8Array)[128 + (25 * 32 + 6) * 4 + 3] === 255;
  };

  it('a new promotion and a change to one get the grounds; a picture with its own is left as it is', () => {
    expect(plated(newPromotion('Flight'), cross)).toBe(true);
    expect(plated(change, cross)).toBe(true);
    expect(plated(newPromotion('Flight'), disc)).toBe(false);
    expect(plated(newPolicy('Plain'), cross)).toBe(false);
  });

  it('says so in the preview and under the box', () => {
    const jobs = generateMod(mod(newPromotion('Flight'))).iconJobs;
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.sizes).toEqual(ATLAS_SIZES.standard);
    expect(pictureWords(jobs[0]!, () => 'Flight')).toContain('blue plate');
    expect(fieldLabel('promotion', 'assets.icon')!.hint).toContain('blue plate');
    expect(changeIconWords('promotion', 'icon').hint).toContain('blue plate');
    expect(changeIconWords('policy', 'icon').hint).not.toContain('blue plate');
  });
});
