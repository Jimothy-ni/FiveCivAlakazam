// Makes the app's icon files from their drawings (tools/icon: icon.svg, and icon-small.svg, the crown alone, for 24 pixels
// and below): build/icon.ico (Windows), build/icons/<size>.png (Linux: electron-builder.yml
// `linux.icon`). Needs `rsvg-convert` (librsvg); run it after changing
// a drawing. The files it makes are kept in the repository, so packaging needs no such tool.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const draw = (size) => execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), `${root}tools/icon/${size <= 24 ? 'icon-small' : 'icon'}.svg`], { maxBuffer: 1 << 26 });
mkdirSync(`${root}build/icons`, { recursive: true });

for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) writeFileSync(`${root}build/icons/${size}.png`, draw(size));

/** An .ico: a header, one entry for each size, then each size as a PNG. */
const sizes = [16, 24, 32, 48, 64, 128, 256];
const pictures = sizes.map(draw);
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
sizes.forEach((size, i) => {
  const entry = 6 + 16 * i;
  head[entry] = size % 256; // 0 means 256
  head[entry + 1] = size % 256;
  head.writeUInt16LE(1, entry + 4);
  head.writeUInt16LE(32, entry + 6);
  head.writeUInt32LE(pictures[i].length, entry + 8);
  head.writeUInt32LE(at, entry + 12);
  at += pictures[i].length;
});
writeFileSync(`${root}build/icon.ico`, Buffer.concat([head, ...pictures]));
