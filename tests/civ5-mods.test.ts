import { normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { civ5ModsCandidates, detectCiv5ModsFolders } from '../src/main/civ5Mods';

// Paths use the host separator (node:path.join), so assert on segments rather
// than exact strings to stay portable across the OS the tests run on.
const has = (paths: string[], ...segments: string[]) =>
  paths.some((p) => segments.every((s) => p.includes(normalize(s))) && p.endsWith('MODS'));

describe('civ5 MODS folder candidates', () => {
  it('finds the Documents (and OneDrive) MODS path on Windows', () => {
    const paths = civ5ModsCandidates({ platform: 'win32', home: 'C:/Users/me', env: { USERPROFILE: 'C:/Users/me' } });
    expect(has(paths, 'Documents', 'My Games', "Sid Meier's Civilization 5")).toBe(true);
    expect(has(paths, 'OneDrive', 'Documents', 'My Games')).toBe(true);
    // Most-likely (plain Documents) candidate comes first.
    expect(paths[0]).toContain('My Games');
    expect(paths[0]).not.toContain('OneDrive');
  });

  it('finds the native Aspyr path and Proton prefixes on Linux', () => {
    const paths = civ5ModsCandidates({ platform: 'linux', home: '/home/me', env: {} });
    // Native Aspyr port under the default XDG data dir.
    expect(has(paths, '.local/share', 'Aspyr', "Sid Meier's Civilization 5")).toBe(true);
    // Proton/Steam Play prefix for Civ V's appid (8930).
    expect(has(paths, 'compatdata', '8930', 'steamuser', 'My Games')).toBe(true);
    // Flatpak Steam root is covered too.
    expect(has(paths, 'com.valvesoftware.Steam', 'compatdata', '8930')).toBe(true);
  });

  it('honours XDG_DATA_HOME for the Aspyr path on Linux', () => {
    const paths = civ5ModsCandidates({ platform: 'linux', home: '/home/me', env: { XDG_DATA_HOME: '/custom/data' } });
    expect(paths.some((p) => p.includes(normalize('/custom/data')) && p.includes('Aspyr'))).toBe(true);
  });

  it('de-duplicates candidates', () => {
    const paths = civ5ModsCandidates({ platform: 'linux', home: '/home/me', env: {} });
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('detectCiv5ModsFolders returns an array without throwing', async () => {
    expect(Array.isArray(await detectCiv5ModsFolders())).toBe(true);
  });
});
