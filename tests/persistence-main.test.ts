/**
 * Project persistence in the main process:
 * the kept backup and fallback, new-project folder checks, unique
 * temp names for concurrent writers, save payload checks, open
 * error messages, asset containment and clean-up, and the
 * main-side record of what is open.
 */

import { describe, expect, it } from 'vitest';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  assertFolderFreeForNewProject,
  assertSavePayload,
  BAK_SUFFIX,
  createProjectFiles,
  PROJECT_FILE,
  readProjectAt,
  realAssetPath,
  referencedAssetIds,
  removeUnreferencedAssets,
  writeProjectFileAtomic,
} from '../src/main/projectFiles';
import { Session } from '../src/main/session';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { withAsset } from '../src/core/types';

async function withDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), '5cam-p-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const named = (name: string) => newProject(name, 'Me');

describe('saves keep the last good copy, and open falls back to it', () => {
  it('keeps the previous project as .bak after a save', () =>
    withDir(async (dir) => {
      await writeProjectFileAtomic(dir, named('First'));
      await writeProjectFileAtomic(dir, named('Second'));
      const bak = JSON.parse(await readFile(join(dir, PROJECT_FILE + BAK_SUFFIX), 'utf8'));
      expect(bak.properties.name).toBe('First');
    }));

  it('opens the backup when the project file is damaged, and says so', () =>
    withDir(async (dir) => {
      await writeProjectFileAtomic(dir, named('Good'));
      await writeProjectFileAtomic(dir, named('Good too'));
      // A cut-off write: half a JSON document.
      await writeFile(join(dir, PROJECT_FILE), '{"formatVersion": 5, "proper', 'utf8');
      const { project, recovered } = await readProjectAt(join(dir, PROJECT_FILE));
      expect(recovered).toBe(true);
      expect(project.properties.name).toBe('Good');
    }));

  it('a save over a damaged file does not replace the good backup', () =>
    withDir(async (dir) => {
      await writeProjectFileAtomic(dir, named('Good'));
      await writeProjectFileAtomic(dir, named('Good too'));
      await writeFile(join(dir, PROJECT_FILE), 'garbage', 'utf8');
      await writeProjectFileAtomic(dir, named('After'));
      const bak = JSON.parse(await readFile(join(dir, PROJECT_FILE + BAK_SUFFIX), 'utf8'));
      expect(bak.properties.name).toBe('Good');
    }));

  it('does not fall back to an older backup for a file from a newer app', () =>
    withDir(async (dir) => {
      await writeProjectFileAtomic(dir, named('Old'));
      await writeProjectFileAtomic(dir, named('Old too'));
      await writeFile(join(dir, PROJECT_FILE), JSON.stringify({ ...named('Newer'), formatVersion: 999 }), 'utf8');
      await expect(readProjectAt(join(dir, PROJECT_FILE))).rejects.toThrow(/newer version/);
    }));
});

describe('a new project never deletes an earlier one', () => {
  it('refuses a folder holding only a backup copy', () =>
    withDir(async (dir) => {
      await writeFile(join(dir, PROJECT_FILE + BAK_SUFFIX), JSON.stringify(named('Lost work')), 'utf8');
      await expect(assertFolderFreeForNewProject(dir)).rejects.toThrow(/backup copy/);
      await expect(createProjectFiles(dir, named('New'))).rejects.toThrow(/backup copy/);
      const bak = JSON.parse(await readFile(join(dir, PROJECT_FILE + BAK_SUFFIX), 'utf8'));
      expect(bak.properties.name).toBe('Lost work');
    }));

  it('creates the project through the atomic writer, with an assets folder', () =>
    withDir(async (dir) => {
      await createProjectFiles(dir, named('Fresh'));
      expect((await readdir(dir)).sort()).toEqual(['assets', PROJECT_FILE]);
      await expect(createProjectFiles(dir, named('Again'))).rejects.toThrow(/already contains/);
    }));
});

describe('two writers on one project', () => {
  it('concurrent saves each stage their own temp file and the result is one whole project', () =>
    withDir(async (dir) => {
      await writeProjectFileAtomic(dir, named('Start'));
      const names = Array.from({ length: 8 }, (_, i) => `Writer ${i}`);
      await Promise.all(names.map((n) => writeProjectFileAtomic(dir, named(n))));
      const onDisk = JSON.parse(await readFile(join(dir, PROJECT_FILE), 'utf8'));
      expect(names).toContain(onDisk.properties.name);
      expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    }));
});

describe('the save handler checks what it is given', () => {
  it('refuses a payload that is not a whole current project', () => {
    expect(() => assertSavePayload({ hello: 1 })).toThrow(/not saved/);
    expect(() => assertSavePayload({ ...named('M'), components: 'nope' })).toThrow(/not saved/);
    expect(() => assertSavePayload({ ...named('M'), formatVersion: 1 })).toThrow(/another version’s format \(1, not \d+\)/);
    expect(() => assertSavePayload(named('M'))).not.toThrow();
  });
});

describe('open errors say what went wrong', () => {
  it('a missing project, a damaged one, and an unreadable one get different messages', () =>
    withDir(async (dir) => {
      await expect(readProjectAt(join(dir, PROJECT_FILE))).rejects.toThrow(/No 5CAM project/);
      await writeFile(join(dir, PROJECT_FILE), '{not json', 'utf8');
      await expect(readProjectAt(join(dir, PROJECT_FILE))).rejects.toThrow(/damaged: it is cut short or its text is garbled/);
      await mkdir(join(dir, 'x'));
      await mkdir(join(dir, 'x', PROJECT_FILE));
      await expect(readProjectAt(join(dir, 'x', PROJECT_FILE))).rejects.toThrow(/is a folder/);
      if (process.platform !== 'win32' && process.getuid?.() !== 0) {
        await writeFile(join(dir, PROJECT_FILE), JSON.stringify(named('Locked')), 'utf8');
        await chmod(join(dir, PROJECT_FILE), 0o000);
        try {
          await expect(readProjectAt(join(dir, PROJECT_FILE))).rejects.toThrow(/permission/);
        } finally {
          await chmod(join(dir, PROJECT_FILE), 0o644);
        }
      }
    }));
});

function projectWithAssets(): ModProject {
  const p = named('Art');
  const unit = newUnit('Pikeman');
  unit.assets = withAsset(unit.assets, 'icon', 'used');
  p.components.push(unit);
  p.assets.push(
    { id: 'used', fileName: 'used.png', originalName: 'a.png', width: 1, height: 1 },
    { id: 'old', fileName: 'old.png', originalName: 'b.png', width: 1, height: 1 }
  );
  return p;
}

describe('asset files', () => {
  it('finds asset references at any depth', () => {
    expect([...referencedAssetIds(projectWithAssets())]).toEqual(['used']);
  });

  it('removes images no component uses, but not ones just imported or not ours', () =>
    withDir(async (dir) => {
      await mkdir(join(dir, 'assets'));
      for (const f of ['used.png', 'old.png', 'fresh.png', 'notes.txt']) await writeFile(join(dir, 'assets', f), 'x');
      const removed = await removeUnreferencedAssets(dir, projectWithAssets(), new Set(['fresh.png']));
      expect(removed).toEqual(['old.png']);
      expect((await readdir(join(dir, 'assets'))).sort()).toEqual(['fresh.png', 'notes.txt', 'used.png']);
    }));

  it.skipIf(process.platform === 'win32')('refuses an asset that is a link out of the project, or an assets folder that is one', () =>
    withDir(async (dir) => {
      const outside = await mkdtemp(join(tmpdir(), '5cam-out-'));
      try {
        await writeFile(join(outside, 'secret.png'), 'secret');
        const project = join(dir, 'proj');
        await mkdir(join(project, 'assets'), { recursive: true });
        await symlink(join(outside, 'secret.png'), join(project, 'assets', 'link.png'));
        expect(() => realAssetPath(project, 'link.png')).toThrow(/not inside the project’s own assets folder/);
        expect(realAssetPath(project, 'new.png')).toBe(join(project, 'assets', 'new.png'));

        const project2 = join(dir, 'proj2');
        await mkdir(project2);
        await symlink(outside, join(project2, 'assets'));
        expect(() => realAssetPath(project2, 'secret.png')).toThrow(/not inside the project’s own assets folder/);
      } finally {
        await rm(outside, { recursive: true, force: true });
      }
    }));
});

describe('the main process decides which folders a window may use', () => {
  it('accepts only the project it opened for that window', () => {
    const s = new Session();
    expect(() => s.requireProject(1, '/p/mine')).toThrow(/No project is open/);
    s.open(1, '/p/mine');
    expect(s.requireProject(1, '/p/mine')).toBe(resolve('/p/mine'));
    expect(() => s.requireProject(1, '/p/other')).toThrow(/not the project/);
    expect(() => s.requireProject(2, '/p/mine')).toThrow(/No project is open/);
    s.close(1);
    expect(() => s.requireProject(1, '/p/mine')).toThrow(/No project is open/);
  });

  it('"Open folder" shows only the open project and folders an export wrote', () => {
    const s = new Session();
    s.open(1, '/p/mine');
    expect(s.mayShow(1, '/p/mine')).toBe(true);
    expect(s.mayShow(1, '/MODS/My Mod (v 1)')).toBe(false);
    s.wrote('/MODS/My Mod (v 1)');
    expect(s.mayShow(1, '/MODS/My Mod (v 1)')).toBe(true);
    expect(s.mayShow(1, '/usr/bin/evil')).toBe(false);
    expect(s.mayShow(1, 42)).toBe(false);
  });
});
