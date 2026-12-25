import { describe, it, expect } from 'vitest';
import { join, sep } from 'node:path';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  assetPath,
  PROJECT_FILE,
  readProjectAt,
  referencedAssetIds,
  writeProjectFileAtomic,
} from '../src/main/projectFiles';
import { newProject } from '../src/core/factory';
import { assertProjectEnvelope, DEV_FORMATS } from '../src/core/migrate';
import { CURRENT_FORMAT_VERSION } from '../src/core/types';
import { reducer, upgradedNotice, type AppState } from '../src/renderer/src/state';

describe('assetPath', () => {
  const projectDir = sep === '\\' ? 'C:\\proj' : '/home/me/proj';

  it('resolves a plain file name inside the assets folder', () => {
    const p = assetPath(projectDir, 'abc.png');
    expect(p.endsWith(`assets${sep}abc.png`)).toBe(true);
    expect(p.startsWith(projectDir)).toBe(true);
  });

  it('rejects a parent-directory traversal', () => {
    expect(() => assetPath(projectDir, '../secret.txt')).toThrow(/not inside the project’s own assets folder/);
    expect(() => assetPath(projectDir, '../../etc/passwd')).toThrow(/not inside the project’s own assets folder/);
  });

  it('rejects an absolute path that escapes the assets folder', () => {
    const outside = sep === '\\' ? 'C:\\Windows\\system32' : '/etc/passwd';
    expect(() => assetPath(projectDir, outside)).toThrow(/not inside the project’s own assets folder/);
  });

  it('rejects a nested traversal that climbs back out', () => {
    expect(() => assetPath(projectDir, 'sub/../../escape.png')).toThrow(/not inside the project’s own assets folder/);
  });
});

describe('writeProjectFileAtomic', () => {
  async function tempProjectDir(): Promise<string> {
    return mkdtemp(join(tmpdir(), '5cam-'));
  }

  it('writes a readable project file and leaves no scratch behind', async () => {
    const dir = await tempProjectDir();
    try {
      const project = newProject('My Mod', 'Me');
      await writeProjectFileAtomic(dir, project);

      const onDisk = JSON.parse(await readFile(join(dir, PROJECT_FILE), 'utf8'));
      expect(onDisk.properties.name).toBe('My Mod');
      // No leftover .tmp on success (and no .bak yet: there was nothing before).
      expect(await readdir(dir)).toEqual([PROJECT_FILE]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // Only the success path: the crash cases are the recovery tests below.
  it('replaces an existing project file and leaves no scratch behind', async () => {
    const dir = await tempProjectDir();
    try {
      await writeProjectFileAtomic(dir, newProject('First', 'Me'));
      await writeProjectFileAtomic(dir, newProject('Second', 'Me'));

      const onDisk = JSON.parse(await readFile(join(dir, PROJECT_FILE), 'utf8'));
      expect(onDisk.properties.name).toBe('Second');
      // The previous good copy is kept as the backup; no scratch is left.
      expect((await readdir(dir)).sort()).toEqual([PROJECT_FILE, PROJECT_FILE + '.bak']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('assertProjectEnvelope', () => {
  it('accepts a freshly created project', () => {
    const project = newProject('My Mod', 'Me');
    expect(() => assertProjectEnvelope(project)).not.toThrow();
  });

  it('rejects non-objects', () => {
    expect(() => assertProjectEnvelope(null)).toThrow();
    expect(() => assertProjectEnvelope('{}')).toThrow();
    expect(() => assertProjectEnvelope(42)).toThrow();
  });

  it('accepts the current and older format versions', () => {
    expect(() => assertProjectEnvelope(newProject('M', 'Me'))).not.toThrow(); // current (v3)
    expect(() => assertProjectEnvelope({ ...newProject('M', 'Me'), formatVersion: 1 })).not.toThrow(); // migratable
  });

  it('rejects a newer/unknown format version', () => {
    const project = { ...newProject('M', 'Me'), formatVersion: 99 };
    expect(() => assertProjectEnvelope(project)).toThrow(/newer version/);
  });

  it('rejects a project missing its properties', () => {
    const { properties, ...rest } = newProject('M', 'Me');
    void properties;
    expect(() => assertProjectEnvelope(rest)).toThrow(/properties/);
  });

  it('rejects a project whose components/assets are not arrays', () => {
    expect(() => assertProjectEnvelope({ ...newProject('M', 'Me'), components: {} })).toThrow(/list of parts or of pictures is missing/);
    expect(() => assertProjectEnvelope({ ...newProject('M', 'Me'), assets: null })).toThrow(/list of parts or of pictures is missing/);
  });
});

describe('a project from an older format: the old file is kept once (format 7)', () => {
  const V6 = join(__dirname, 'fixtures/format-history/v6.5cam.json');
  async function dirWithV6(): Promise<{ dir: string; file: string; old: string }> {
    const dir = await mkdtemp(join(tmpdir(), '5cam-upgrade-'));
    const old = await readFile(V6, 'utf8');
    await writeFile(join(dir, PROJECT_FILE), old);
    return { dir, file: join(dir, PROJECT_FILE), old };
  }

  it('opening says it was upgraded and names the copy; opening writes nothing', async () => {
    const { dir, file } = await dirWithV6();
    try {
      const opened = await readProjectAt(file);
      // Format 11: its change to a Gods and Kings unit now makes the mod require the expansion, said.
      expect(opened.upgraded).toEqual({ from: 6, copy: `${PROJECT_FILE}.format6`, changed: ['Mod properties: the mod now requires Gods and Kings, needed by “Pict no faith”: the unit it changes (Pictish Warrior); the older version did not require it. To leave it out, choose “Don’t require” under What players need'] });
      expect((await readdir(dir)).sort()).toEqual([PROJECT_FILE]);
      expect(upgradedNotice(opened.upgraded!)).toContain(`kept as ${PROJECT_FILE}.format6`);
      // The app shows it when the project opens.
      const state = reducer({ projectDir: null, project: null, selection: 'properties' } as unknown as AppState, { type: 'loadProject', projectDir: dir, project: opened.project, upgraded: opened.upgraded! });
      expect(state.notice).toMatch(/^This project was made with an older version of 5CAM\. It will be saved in the new format/);
      const current = await readProjectAt(file);
      await writeProjectFileAtomic(dir, current.project);
      expect((await readProjectAt(file)).upgraded).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('the first save keeps the old file as project.5cam.json.format6, and later saves never overwrite it', async () => {
    const { dir, file, old } = await dirWithV6();
    try {
      const { project } = await readProjectAt(file);
      await writeProjectFileAtomic(dir, project);
      await writeProjectFileAtomic(dir, { ...project, properties: { ...project.properties, name: 'Again' } });
      await writeProjectFileAtomic(dir, { ...project, properties: { ...project.properties, name: 'And again' } });
      expect(await readFile(join(dir, `${PROJECT_FILE}.format6`), 'utf8')).toBe(old);
      // .bak is refreshed every save, so it is the new format by now.
      expect(JSON.parse(await readFile(join(dir, `${PROJECT_FILE}.bak`), 'utf8')).formatVersion).toBe(CURRENT_FORMAT_VERSION);
      // Nothing is kept for a file already in the current format.
      expect((await readdir(dir)).filter((n) => n.includes('.format'))).toEqual([`${PROJECT_FILE}.format6`]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('a format-8 file: opening names what the upgrade changed, and the first save keeps project.5cam.json.format8', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-upgrade8-'));
    try {
      const file = join(dir, PROJECT_FILE);
      const old = await readFile(join(__dirname, 'fixtures/format-history/v8.5cam.json'), 'utf8');
      await writeFile(file, old);
      const opened = await readProjectAt(file);
      expect(opened.upgraded).toMatchObject({ from: 8, copy: `${PROJECT_FILE}.format8` });
      // Its unit's strength box and an extra setting of the same column: the value format 8 wrote stays, and the notice says so.
      expect(opened.upgraded!.changed).toEqual([
        '“U uc”: “Combat strength” (Combat) is 12, the value the game got (its box also held 9)',
        'Mod properties: the mod now requires Wonders of the Ancient World, needed by “B bd”: “Free building in every city”: Mausoleum of Halicarnassus; the older version did not require it. To leave it out, choose “Don’t require” under What players need',
      ]);
      expect(upgradedNotice(opened.upgraded!)).toContain('These are different now:\n• “U uc”: “Combat strength” (Combat) is 12');
      await writeProjectFileAtomic(dir, opened.project);
      expect(await readFile(join(dir, `${PROJECT_FILE}.format8`), 'utf8')).toBe(old);
      expect((await readProjectAt(file)).upgraded).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('a format-9 file: opening names what the upgrade removed, the first save keeps project.5cam.json.format9, and its images stay in use', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-upgrade9-'));
    try {
      const file = join(dir, PROJECT_FILE);
      const v9 = JSON.parse(await readFile(join(__dirname, 'fixtures/format-history/v9.5cam.json'), 'utf8')) as { components: Record<string, unknown>[] };
      // A new name for the global rules, which format 9 kept and never wrote.
      v9.components.find((c) => c.target === 'defines')!.rename = 'Odd';
      const old = JSON.stringify(v9, null, 2);
      await writeFile(file, old);
      const opened = await readProjectAt(file);
      expect(opened.upgraded).toMatchObject({ from: 9, copy: `${PROJECT_FILE}.format9` });
      expect(opened.upgraded!.changed).toEqual([
        '“Rules”: its new name (“Odd”) was never written, as a change cannot rename the game rule, and was removed',
      ]);
      expect(upgradedNotice(opened.upgraded!)).toContain('“Rules”: its new name (“Odd”) was never written');
      // Its images are its items' `assets` now, and still in use (the clean-up after a save must not delete them).
      expect([...referencedAssetIds(opened.project)].sort()).toEqual(['img1', 'img2']);
      expect([...referencedAssetIds(JSON.parse(old))].sort()).toEqual(['img1', 'img2']);
      await writeProjectFileAtomic(dir, opened.project);
      expect(await readFile(join(dir, `${PROJECT_FILE}.format9`), 'utf8')).toBe(old);
      const again = await readProjectAt(file);
      expect(again.upgraded).toBeUndefined();
      expect(again.project.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('a format-10 file: opening names the requirements it now has, and the first save keeps project.5cam.json.format10', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-upgrade10-'));
    try {
      const file = join(dir, PROJECT_FILE);
      const old = await readFile(join(__dirname, 'fixtures/format-history/v10.5cam.json'), 'utf8');
      await writeFile(file, old);
      const opened = await readProjectAt(file);
      expect(opened.upgraded).toMatchObject({ from: 10, copy: `${PROJECT_FILE}.format10` });
      expect(opened.upgraded!.changed).toHaveLength(3);
      expect(upgradedNotice(opened.upgraded!)).toContain('Mod properties: the mod now requires Gods and Kings, needed by “Atlantis”: its leader scene (Netherlands)');
      await writeProjectFileAtomic(dir, opened.project);
      expect(await readFile(join(dir, `${PROJECT_FILE}.format10`), 'utf8')).toBe(old);
      const again = await readProjectAt(file);
      expect(again.upgraded).toBeUndefined();
      expect(again.project.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('a file from a newer app is refused with the formats, and names an older copy this version can open', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-newer-'));
    try {
      const file = join(dir, PROJECT_FILE);
      // The first format after this version's (format 14 was a development format, read as the current one).
      const after = Math.max(CURRENT_FORMAT_VERSION, ...DEV_FORMATS) + 1;
      await writeFile(file, JSON.stringify({ ...newProject('M', 'Me'), formatVersion: after }));
      await expect(readProjectAt(file)).rejects.toThrow(`project format ${after}). This version opens project formats up to ${CURRENT_FORMAT_VERSION}`);
      await writeFile(join(dir, `${PROJECT_FILE}.format${CURRENT_FORMAT_VERSION}`), JSON.stringify(newProject('M', 'Me')));
      await expect(readProjectAt(file)).rejects.toThrow(`kept beside it as ${PROJECT_FILE}.format${CURRENT_FORMAT_VERSION}`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

it('keeps format 11 intact on disk when the first format 12 save adds a table edit', async () => {
  const dir = await mkdtemp(join(tmpdir(), '5cam-upgrade11-'));
  try {
    const file = join(dir, PROJECT_FILE);
    const old = await readFile(join(__dirname, 'fixtures/format-history/v11.5cam.json'), 'utf8');
    await writeFile(file, old);
    const { project, upgraded } = await readProjectAt(file);
    expect(upgraded).toMatchObject({ from:11, copy:PROJECT_FILE + '.format11' });
    expect(project.components[0]!.lists!.VictoryPointAwards!.added).toEqual([
      {Place:3, VictoryPoints:3}, {Place:1, VictoryPoints:1},
    ]);
    project.properties.name = 'Saved again';
    await writeProjectFileAtomic(dir, project);
    expect(await readFile(file + '.format11', 'utf8')).toBe(old);
    const again = await readProjectAt(file);
    expect(again.upgraded).toBeUndefined();
    expect(again.project).toEqual(project);
  } finally {
    await rm(dir, {recursive:true, force:true});
  }
});
