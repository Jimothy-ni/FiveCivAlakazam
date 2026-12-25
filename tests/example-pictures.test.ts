/** The examples' small pictures are made from the examples' own, are up to date with them, and stay small. */
import { readFileSync, statSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_PROJECTS } from '../src/core/examples';
import { examplePicture, HEIGHT, pictureFile, SLUGS, WIDTH } from '../tools/example-pictures.mjs';

describe('the examples’ small pictures', () => {
  it('there is one for each example', () => {
    expect([...SLUGS].sort()).toEqual(EXAMPLE_PROJECTS.map((e) => e.slug).sort());
  });

  it.each(SLUGS)('%s is what tools/example-pictures.mjs makes of the example’s picture now', (slug) => {
    const { width, height, data } = PNG.sync.read(readFileSync(pictureFile(slug)));
    expect([width, height]).toEqual([WIDTH, HEIGHT]);
    expect(Buffer.compare(data, Buffer.from(examplePicture(slug).data))).toBe(0);
    expect(statSync(pictureFile(slug)).size).toBeLessThan(200_000);
  });
});
