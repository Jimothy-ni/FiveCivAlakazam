/**
 * An export goes where the person says, but never into a folder the game does not read without a word: the game's MODS
 * folder is known by its place and what lies beside it on every system, the one meant is offered, and afterwards the
 * report says what to do.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstStepAfterExport, moreAfterExport } from '../src/core/exportProfiles';
import { newBuilding, newProject } from '../src/core/factory';
import { exportPlace, placeQuestion, settleExportFolder } from '../src/main/modsFolder';
import { longPathWarnings, runExport, type ExportDeps } from '../src/main/exportRun';

let root = '';
beforeEach(async () => void (root = await mkdtemp(join(tmpdir(), '5cam-place-'))));
afterEach(() => rm(root, { recursive: true, force: true }));

const GAME = "Sid Meier's Civilization 5";
/** The game's settings folder at `path` as the game leaves it, with or without its MODS folder. Returns the MODS folder. */
async function game(path: string, mods = 'MODS'): Promise<string> {
  for (const d of ['cache', 'Logs', 'ModUserData', 'Saves', ...(mods ? [mods] : [])]) await mkdir(join(root, path, d), { recursive: true });
  for (const f of ['config.ini', 'UserSettings.ini', 'GraphicsSettingsDX11.ini']) await writeFile(join(root, path, f), '');
  return join(root, path, mods || 'MODS');
}

describe('the game’s MODS folder', () => {
  it.each([
    ['Windows', `Documents/My Games/${GAME}`],
    ['Windows, Documents in OneDrive under its own name', `OneDrive - Firma/Dokumente/My Games/${GAME}`],
    ['Linux, the native game', `.local/share/Aspyr/${GAME}`],
    ['Linux, Proton', `steamapps/compatdata/8930/pfx/drive_c/users/steamuser/Documents/My Games/${GAME}`],
    ['a settings folder with another name', 'Civ settings'],
  ])('is known by its place on %s, though 5CAM did not find it itself', async (_what, path) => {
    const mods = await game(path);
    expect(await exportPlace(mods, [])).toEqual({ isMods: true });
    // The folder it is in, picked instead; and a mod's own folder in it.
    expect(await exportPlace(join(root, path), [])).toEqual({ isMods: false, modsFolder: mods });
    await mkdir(join(mods, 'Other (v 1)', 'SQL'), { recursive: true });
    expect(await exportPlace(join(mods, 'Other (v 1)', 'SQL'), [])).toEqual({ isMods: false, modsFolder: mods });
  });

  it('is found from Documents, My Games and Aspyr', async () => {
    const mods = await game(`Documents/My Games/${GAME}`);
    for (const p of ['.', 'Documents', 'Documents/My Games']) expect(await exportPlace(join(root, p), []), p).toEqual({ isMods: false, modsFolder: mods });
    const linux = await game(`share/Aspyr/${GAME}`);
    for (const p of ['share', 'share/Aspyr']) expect(await exportPlace(join(root, p), []), p).toEqual({ isMods: false, modsFolder: linux });
  });

  it('is offered before the game has made it, and found by any spelling', async () => {
    const none = await game('A', '');
    expect(await exportPlace(join(root, 'A'), [])).toEqual({ isMods: false, modsFolder: none });
    const lower = await game('B', 'Mods');
    expect(await exportPlace(lower, [])).toEqual({ isMods: true });
  });

  it('is not any folder called MODS, nor an empty one with the game’s name', async () => {
    const stick = join(root, 'USB', 'MODS');
    await mkdir(stick, { recursive: true });
    await mkdir(join(root, 'Local', GAME), { recursive: true });
    expect(await exportPlace(stick, [])).toEqual({ isMods: false });
    expect(await exportPlace(join(root, 'Local', GAME), [])).toEqual({ isMods: false });
    // Where the game is found on this computer, its folder is the one offered.
    const mods = await game('here');
    expect(await exportPlace(stick, [join(root, 'gone', 'MODS'), mods])).toEqual({ isMods: false, modsFolder: mods });
  });

  it.runIf(process.platform !== 'win32')('is known through a link, from either end', async () => {
    const mods = await game('here');
    await symlink(mods, join(root, 'link'));
    expect(await exportPlace(join(root, 'link'), [])).toEqual({ isMods: true });
    // MODS kept elsewhere, with a link beside the settings.
    await mkdir(join(root, 'big-disk'));
    await rm(mods, { recursive: true });
    await symlink(join(root, 'big-disk'), mods);
    expect(await exportPlace(mods, [])).toEqual({ isMods: true });
    expect(await exportPlace(join(root, 'big-disk'), [mods])).toEqual({ isMods: true });
  });
});

describe('the question before the first export', () => {
  it('is not asked for the MODS folder, and offers it for another, which can be used all the same', async () => {
    const mods = await game('here');
    const other = join(root, 'here');
    const ask = vi.fn(async () => 0);
    expect(await settleExportFolder(async () => mods, async () => [], ask)).toBe(mods);
    expect(ask).not.toHaveBeenCalled();
    expect(await settleExportFolder(async () => other, async () => [], ask)).toBe(mods);
    // "Choose another folder", then the folder chosen.
    const picks = [other, root];
    const answers = [1, 2];
    expect(await settleExportFolder(async () => picks.shift()!, async () => [mods], async () => answers.shift()!)).toBe(root);
    expect(await settleExportFolder(async () => null, async () => [], ask)).toBeNull();
  });

  it('says what will happen, names both folders, and has a button for each answer', () => {
    const q = placeQuestion('/usb/stick', { isMods: false, modsFolder: '/docs/MODS' });
    expect(q.detail).toMatch(/\/usb\/stick[^]*it will not show a mod exported here[^]*\/docs\/MODS/);
    expect(q.buttons).toEqual(['Use the MODS folder', 'Choose another folder', 'Use the folder I chose']);
    expect(q.answers).toEqual(['mods', 'again', 'picked']);
    const unknown = placeQuestion('/usb/stick', { isMods: false });
    expect(unknown.detail).toMatch(/start the game once and it makes it/);
    expect(unknown.answers).toEqual(['again', 'picked']);
    expect(unknown.buttons).toHaveLength(2);
  });
});

describe('the report of an export', () => {
  const bakery = () => {
    const p = newProject('Bakeries', 'me');
    p.components.push(newBuilding('Bakery'));
    return p;
  };
  const deps = (dir: string, detected: string[]): ExportDeps => ({
    session: { wrote: () => undefined },
    remembered: () => dir,
    pick: async () => null,
    remember: () => undefined,
    place: (d) => exportPlace(d, detected),
  });

  it('into a folder the game does not read is made as asked, and says so with the way to play it', async () => {
    const mods = await game('here');
    const stick = join(root, 'stick');
    await mkdir(stick);
    const report = await runExport(deps(stick, [mods]), join(root, 'p'), bakery(), 'local-test');
    expect(await readdir(stick)).toEqual(['Bakeries (v 1)']);
    expect(report).toMatchObject({ notInMods: { modsFolder: mods } });
    const exported = { profile: 'Into the game, to play', modName: 'Bakeries', modDir: join(stick, 'Bakeries (v 1)'), notInMods: { modsFolder: mods } };
    expect(moreAfterExport(exported)).toContain(`copy the mod’s folder into “${mods}” yourself; then in Civilization V choose Mods, tick Bakeries`);
    expect(firstStepAfterExport(exported)).toMatch(/Choose “Change…” under Export options/);
    expect(firstStepAfterExport(exported)).not.toMatch(/^Next/);
    // Each version beside it is not "listed by the game".
    const second = bakery();
    second.properties = { ...second.properties, version: 2 };
    expect(await runExport(deps(stick, [mods]), join(root, 'p'), second, 'local-test')).not.toHaveProperty('otherVersions');
  });

  it('into the MODS folder, or the project’s build folder, says nothing of it', async () => {
    const mods = await game('here');
    await mkdir(join(root, 'p'));
    for (const profile of ['local-test', 'build']) expect(await runExport(deps(mods, []), join(root, 'p'), bakery(), profile), profile).not.toHaveProperty('notInMods');
  });

  it('on Windows counts the paths in the folder it went to', () => {
    const modDir = `C:\\Users\\${'n'.repeat(130)}\\MODS\\My Mod (v 1)`;
    expect(longPathWarnings(modDir, ['SQL/A.sql'], 'win32')).toEqual([]);
    const [warning] = longPathWarnings(modDir, ['SQL/A.sql', `SQL/${'B'.repeat(100)}.sql`], 'win32');
    expect(warning!.message).toMatch(new RegExp(`is ${modDir.length + 1 + 108} characters with its folder.*may not read one over 259`));
    expect(longPathWarnings(modDir, [`SQL/${'B'.repeat(100)}.sql`], 'linux')).toEqual([]);
  });
});
