/**
 * The app settings store (src/main/settingsStore.ts): remembers the last export
 * folder and the recent projects, and never lets a missing, corrupt or
 * unwritable file break the app. Each test uses its own temp settings file.
 * (settings-export.test.ts covers logging, atomic writes and the recent list.)
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SettingsStore } from '../src/main/settingsStore';

let root = '';
let file = '';
const quiet = () => undefined;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), '5cam-settings-'));
  file = join(root, 'settings.json');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('settings', () => {
  it('has no last export folder before one is saved', () => {
    expect(new SettingsStore(file, quiet).getLastExportDir()).toBeUndefined();
  });

  it('remembers the last export folder in settings.json', () => {
    const s = new SettingsStore(file, quiet);
    expect(s.setLastExportDir('/mods/out')).toBe(true);
    expect(s.getLastExportDir()).toBe('/mods/out');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ lastExportDir: '/mods/out' });
    s.setLastExportDir('/mods/other');
    expect(new SettingsStore(file, quiet).getLastExportDir()).toBe('/mods/other');
  });

  it('keeps the other settings it knows when one changes', () => {
    const s = new SettingsStore(file, quiet);
    s.addRecent('/projects/atlantis', 'Rise of Atlantis');
    s.setLastExportDir('/mods/out');
    expect(s.recentProjects()).toEqual([{ dir: '/projects/atlantis', name: 'Rise of Atlantis' }]);
    expect(s.getLastExportDir()).toBe('/mods/out');
  });

  it('reads a corrupt file as empty, and the next save replaces it', () => {
    writeFileSync(file, '{ not json');
    const s = new SettingsStore(file, quiet);
    expect(s.getLastExportDir()).toBeUndefined();
    s.setLastExportDir('/mods/out');
    expect(s.getLastExportDir()).toBe('/mods/out');
  });

  it('does not throw when the settings folder cannot be created, and says the write failed', () => {
    // A settings path whose parent is a file: the folder can never be made.
    writeFileSync(join(root, 'blocker'), '');
    const s = new SettingsStore(join(root, 'blocker', 'settings.json'), quiet);
    let ok = true;
    expect(() => {
      ok = s.setLastExportDir('/mods/out');
    }).not.toThrow();
    expect(ok).toBe(false);
    expect(s.getLastExportDir()).toBeUndefined();
  });

  it('remembers where the last file of each kind was picked, while the folder is there', () => {
    const s = new SettingsStore(file, quiet);
    expect(s.importDir('picture')).toBeUndefined();
    s.setImportDir('picture', root);
    s.setImportDir('modinfo', join(root, 'gone'));
    s.setLastExportDir('/mods/out');
    const again = new SettingsStore(file, quiet);
    expect(again.importDir('picture')).toBe(root);
    // A folder that has gone (a memory stick) is not offered.
    expect(again.importDir('modinfo')).toBeUndefined();
    writeFileSync(file, JSON.stringify({ importDirs: { picture: 7, other: root } }));
    expect(again.importDir('picture')).toBeUndefined();
  });
});
