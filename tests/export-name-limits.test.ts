/**
 * A mod name long enough that its export folder (with the writer's scratch suffix) or its .modinfo
 * is longer than a filesystem allows for one name passed validation with only a path-length warning, and then could
 * not be written. Validation now refuses it as an error, counted in UTF-8 bytes (a three-byte letter counts three),
 * and the longest name it accepts really writes, folder and zip, on this filesystem.
 */

import { describe, expect, it } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { buildMod } from '../src/core/build';
import { writeModToDisk } from '../src/core/write';
import { zipArchive } from '../src/core/vendor/modules/zip';
import { EXPORT_SCRATCH_ROOM, longestExportNamePart, MAX_NAME_PART_BYTES } from '../src/core/exportNames';
import type { ModProject } from '../src/core/types';

function named(name: string): ModProject {
  const p = newProject(name, 'Tester');
  p.components.push(newUnit('Tiger'));
  return p;
}
const nameErrors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error' && i.field === 'name');

describe('a name part too long to write is an error', () => {
  it('refuses a 245-letter ASCII name', () => {
    const errors = nameErrors(named('A'.repeat(245)));
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toMatch(/too long/);
  });

  it('refuses ninety three-byte letters (270 bytes), counted in bytes, not letters', () => {
    expect(nameErrors(named('€'.repeat(90)))).toHaveLength(1);
    // Ninety ASCII letters are fine.
    expect(nameErrors(named('A'.repeat(90)))).toHaveLength(0);
  });

  it('accepts the longest name that fits, and that name really writes, folder and zip', async () => {
    // " (v 1)" is 6 bytes; the scratch suffix is EXPORT_SCRATCH_ROOM more.
    const longest = 'B'.repeat(MAX_NAME_PART_BYTES - 6 - EXPORT_SCRATCH_ROOM);
    const p = named(longest);
    expect(longestExportNamePart(p.properties)).toBe(MAX_NAME_PART_BYTES);
    expect(nameErrors(p)).toHaveLength(0);
    expect(nameErrors(named(longest + 'B'))).toHaveLength(1);
    const dir = await mkdtemp(join(tmpdir(), '5cam-f14-'));
    try {
      const result = buildMod(p, () => Buffer.alloc(0));
      const zip = zipArchive(result.files, result.folderName, { refuseCaseVariants: true });
      await writeModToDisk(result, dir, { zip, modId: p.properties.guid });
      expect((await readdir(dir)).sort()).toEqual([result.folderName, `${result.folderName}.zip`].sort());
      // A second export replaces it through the same scratch names.
      await writeModToDisk(result, dir, { zip, modId: p.properties.guid });
      expect((await readdir(dir)).sort()).toEqual([result.folderName, `${result.folderName}.zip`].sort());
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
