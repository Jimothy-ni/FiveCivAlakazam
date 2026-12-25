/**
 * When the settings file cannot be written, choosing a MODS folder must still take effect: the side
 * panel shows the chosen folder, so the next export must go there, not to the folder the settings file still names.
 */

import { describe, expect, it } from 'vitest';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SettingsStore } from '../src/main/settingsStore';
import { exportFolderChoice } from '../src/main/exportRun';

const canChmod = process.platform !== 'win32' && process.getuid?.() !== 0;

describe('a chosen export folder is used even when it cannot be remembered', () => {
  it.skipIf(!canChmod)('a readable settings file in a folder where it cannot be replaced', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-f07-'));
    try {
      const old = join(dir, 'OLD MODS');
      const picked = join(dir, 'NEW MODS');
      await mkdir(old);
      await mkdir(picked);
      const settingsDir = join(dir, 'settings');
      await mkdir(settingsDir);
      await writeFile(join(settingsDir, 'settings.json'), JSON.stringify({ lastExportDir: old }));
      await chmod(settingsDir, 0o555);
      const choice = exportFolderChoice(new SettingsStore(join(settingsDir, 'settings.json'), () => undefined));
      expect(choice.current()).toBe(old);
      choice.choose(picked);
      // What the side panel shows and where the next export goes are the same folder.
      expect(choice.current()).toBe(picked);
      await chmod(settingsDir, 0o755);
    } finally {
      await chmod(join(dir, 'settings'), 0o755).catch(() => undefined);
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('a choice is remembered for next time', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-f07-'));
    try {
      const choice = exportFolderChoice(new SettingsStore(join(dir, 'settings.json'), () => undefined));
      expect(choice.current()).toBeUndefined();
      choice.choose(dir);
      expect(exportFolderChoice(new SettingsStore(join(dir, 'settings.json'), () => undefined)).current()).toBe(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
