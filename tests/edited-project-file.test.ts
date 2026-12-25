import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { BAK_SUFFIX, PROJECT_FILE, readProjectAt, removeUnreferencedAssets, writeProjectFileAtomic } from '../src/main/projectFiles';

/** The bytes an editor saves the same text as. */
const SAVED_AS: Record<string, (text: string) => Buffer> = {
  'UTF-8 with a byte order mark': (t) => Buffer.from(`\ufeff${t}`, 'utf8'),
  'UTF-16 (Notepad’s “UTF-16 LE”)': (t) => Buffer.from(`\ufeff${t}`, 'utf16le'),
  'UTF-16 with its bytes the other way round': (t) => Buffer.from(`\ufeff${t}`, 'utf16le').swap16(),
};

const project = (unit: string): ModProject => {
  const p = newProject('Edited', 'x');
  p.components.push(newUnit(unit));
  return p;
};
const names = (p: ModProject) => p.components.map((c) => c.name);

describe('a project file saved by a text editor', () => {
  let dir: string;
  beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), '5cam-edited-'))));
  afterEach(() => rm(dir, { recursive: true, force: true }));

  for (const [how, bytes] of Object.entries(SAVED_AS)) {
    it(`opens, is backed up and is saved over: ${how}`, async () => {
      const file = join(dir, PROJECT_FILE);
      await writeProjectFileAtomic(dir, project('Older'));
      await writeProjectFileAtomic(dir, project('Стрелец'));
      const edited = bytes(await readFile(file, 'utf8'));
      await writeFile(file, edited);
      const read = await readProjectAt(file);
      expect([names(read.project), read.recovered]).toEqual([['Стрелец'], false]);

      // The next save keeps the edited file, not the save before it, as the backup; and that backup opens too.
      await writeProjectFileAtomic(dir, project('Newest'));
      expect((await readFile(file + BAK_SUFFIX)).equals(edited)).toBe(true);
      await rm(file);
      expect(names((await readProjectAt(file)).project)).toEqual(['Стрелец']);
      expect((await readdir(dir)).filter((n) => n.includes('damaged'))).toEqual([]);
    });
  }

  it('keeps the pictures its backup uses, whatever the backup was saved as', async () => {
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'assets/a1.png'), 'x');
    const old = project('Archer');
    old.assets.push({ id: 'a1', fileName: 'a1.png', originalName: 'a.png', width: 1, height: 1 });
    old.components[0]!.assets.icon = 'a1';
    await writeFile(join(dir, PROJECT_FILE + BAK_SUFFIX), SAVED_AS['UTF-8 with a byte order mark']!(JSON.stringify(old)));
    const now = { ...old, components: [] };
    expect(await removeUnreferencedAssets(dir, now)).toEqual([]);
  });
});
