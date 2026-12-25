/**
 * A large source image is shrunk once, not resampled from full size for
 * every icon size the mod needs.
 */

import { describe, expect, it, vi } from 'vitest';
import { PNG } from 'pngjs';
import { buildMod } from '../src/core/build';
import { newProject, newTechnology } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { withAsset } from '../src/core/types';

const fullSizeResamples: number[] = [];
vi.mock('../src/core/vendor/modules/image', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/core/vendor/modules/image')>();
  return {
    ...real,
    resample: (src: { width: number; height: number; data: Uint8Array }, w: number, h: number) => {
      if (src.width >= 2048) fullSizeResamples.push(w);
      return real.resample(src, w, h);
    },
  };
});

describe('export shrinks each large source once', () => {
  it('resamples a 2048 px icon from full size only once', () => {
    const project = newProject('Big Art', 'Me');
    const tech = newTechnology('Big Tech');
    tech.assets = withAsset(tech.assets, 'icon', 'big');
    project.components.push(tech);
    project.assets.push({ id: 'big', fileName: 'big.png', originalName: 'big.png', width: 2048, height: 2048 });
    expect(validateProject(project).filter((i) => i.severity === 'error')).toEqual([]);

    const big = PNG.sync.write(new PNG({ width: 2048, height: 2048 }));
    const result = buildMod(project, () => big);

    expect(result.files.filter((f) => f.path.startsWith('Art/')).length).toBeGreaterThan(1);
    // Resampling every icon size from the 2048 px source would be slow.
    expect(fullSizeResamples).toHaveLength(1);
  });
});

describe('a long, low picture', () => {
  it('of more than 4096 pixels still makes its icons, centred on a transparent square', () => {
    const project = newProject('Long Art', 'Me');
    const tech = newTechnology('Long Tech');
    tech.assets = withAsset(tech.assets, 'icon', 'long');
    project.components.push(tech);
    project.assets.push({ id: 'long', fileName: 'long.png', originalName: 'long.png', width: 6000, height: 300 });
    const img = new PNG({ width: 6000, height: 300 });
    img.data.fill(255);
    const result = buildMod(project, () => PNG.sync.write(img));
    const icon = result.files.find((f) => /^Art\/.*_256\.dds$/.test(f.path))!.content as Uint8Array;
    const alpha = (y: number) => icon[128 + (y * 256 + 128) * 4 + 3]!;
    expect([alpha(0), alpha(128), alpha(255)]).toEqual([0, 255, 0]);
  });
});
