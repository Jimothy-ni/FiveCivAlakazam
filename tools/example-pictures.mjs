// Makes the small pictures the app shows for its examples (src/renderer/src/example-pictures/<slug>.png) from the
// examples' own: the whole of The North Pole's leader scene, and the Candy Canes icon in the middle of a picture
// of the same shape, on the colour of its own edge, so both fill their frames. The ones in the examples are megabytes, and the start page shows them at the size of a card.
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tools/example-pictures.mjs
// Run it after changing one of those pictures; tests/example-pictures.test.ts says when it was not.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calledDirectly } from '../scripts/called-directly.mjs';
import { PNG } from 'pngjs';
import { createImage, resample } from '../src/core/vendor/modules/image.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const WIDTH = 400;
export const HEIGHT = 225;

/** What each is made from: a picture of the example's, and for an icon the square of it that holds the drawing. */
const FROM = {
  'north-pole': { file: 'santa-scene.png' },
  'candy-canes': { file: 'cane-icon.png', square: [80, 352] },
};
export const SLUGS = Object.keys(FROM);

/** The part of `image` that starts at x, y. */
function crop(image, x, y, width, height) {
  const out = createImage(width, height);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * image.width + x) * 4;
    out.data.set(image.data.subarray(from, from + width * 4), row * width * 4);
  }
  return out;
}

/** The mean colour just inside the rim of a round icon. */
function edgeColour({ width, data }) {
  const sum = [0, 0, 0], turns = 360, r = width * 0.46;
  for (let t = 0; t < turns; t++) {
    const x = Math.round(width / 2 + r * Math.cos((t * Math.PI) / 180)), y = Math.round(width / 2 + r * Math.sin((t * Math.PI) / 180));
    for (let c = 0; c < 3; c++) sum[c] += data[(Math.min(y, width - 1) * width + Math.min(x, width - 1)) * 4 + c];
  }
  return [...sum.map((v) => Math.round(v / turns)), 255];
}

/** An example's small picture, as pixels. */
export function examplePicture(slug) {
  const { file, square } = FROM[slug];
  const read = PNG.sync.read(readFileSync(join(root, 'examples', slug, 'assets', file)));
  const image = { width: read.width, height: read.height, data: new Uint8Array(read.data) };
  if (!square) return resample(image, WIDTH, HEIGHT);
  const [at, side] = square;
  const drawn = resample(crop(image, at, at, side, side), HEIGHT, HEIGHT);
  const out = createImage(WIDTH, HEIGHT);
  const ground = edgeColour(drawn);
  for (let i = 0; i < out.data.length; i += 4) out.data.set(ground, i);
  const left = Math.round((WIDTH - HEIGHT) / 2);
  for (let i = 0; i < HEIGHT * HEIGHT; i++) {
    const from = i * 4, to = (Math.floor(i / HEIGHT) * WIDTH + left + (i % HEIGHT)) * 4, a = drawn.data[from + 3] / 255;
    for (let c = 0; c < 3; c++) out.data[to + c] = Math.round(drawn.data[from + c] * a + ground[c] * (1 - a));
  }
  return out;
}

export const pictureFile = (slug) => join(root, 'src/renderer/src/example-pictures', `${slug}.png`);

if (calledDirectly(import.meta.url)) {
  for (const slug of SLUGS) {
    const { width, height, data } = examplePicture(slug);
    const png = new PNG({ width, height });
    png.data = Buffer.from(data);
    // A picture with no clear part is written without one, which is a quarter smaller.
    const clear = data.some((v, i) => i % 4 === 3 && v < 255);
    mkdirSync(dirname(pictureFile(slug)), { recursive: true });
    writeFileSync(pictureFile(slug), PNG.sync.write(png, { colorType: clear ? 6 : 2, deflateLevel: 9 }));
  }
}
