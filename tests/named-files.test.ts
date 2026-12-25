/** Every file of this project a document or a comment names exists (tools/named-files.mjs says what counts). */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { missingNames } from '../tools/named-files.mjs';

it('the documents and comments name only files that are there', () => {
  const root = join(__dirname, '..');
  const missing = missingNames(root)
    .map((m) => `${m.file}:${m.line} ${m.name}`);
  expect(missing).toEqual([]);
});

it('finds a name that leads nowhere in a page and in a comment, and leaves strings alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'named-files-'));
  try {
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'README.md'), 'See [ids](src/ids.ts) and `docs/gone.md`.\n');
    writeFileSync(join(root, 'src', 'ids.ts'), "// As in lost.ts, and ids.ts.\nconst made = 'made/up.ts';\n");
    expect(missingNames(root)).toEqual([
      { file: 'README.md', line: 1, name: 'docs/gone.md' },
      { file: 'src/ids.ts', line: 1, name: 'lost.ts' },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
