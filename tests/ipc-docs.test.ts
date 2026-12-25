/** The channel table in docs/codebase/desktop-app.md lists exactly the channels src/main handles and sends. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = join(__dirname, '..');
const main = readdirSync(join(root, 'src/main')).map((f) => ({ name: f, text: readFileSync(join(root, 'src/main', f), 'utf8') }));
const page = readFileSync(join(root, 'docs/codebase/desktop-app.md'), 'utf8');
const channels = (pattern: RegExp) => main.flatMap((f) => [...f.text.matchAll(pattern)].map((m) => m[1]!)).sort();

it('the table has a row for every handler, and no other', () => {
  const rows = [...page.matchAll(/^\| `([a-z0-9]+:[A-Za-z]+)` \|/gm)].map((m) => m[1]!).sort();
  expect(rows).toEqual(channels(/ipcMain\.handle\('([^']+)'/g));
});

it('the page names every message main sends', () => {
  const sent = channels(/webContents\.send\('([^']+)'/g);
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.filter((c) => !page.includes(`\`${c}\``))).toEqual([]);
});

it('the page names every file of the main process', () => {
  expect(main.map((f) => f.name).filter((f) => !page.includes(`\`${f}\``))).toEqual([]);
});
