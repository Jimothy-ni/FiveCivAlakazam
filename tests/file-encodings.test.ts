/**
 * Files not saved as UTF-8: read as what they are when that is certain (UTF-16), and otherwise read as best they can be,
 * said, with the original kept before the first save. No letter goes without a word.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readText } from '../src/core/fileText';
import { newProject } from '../src/core/factory';
import { asUtf8, checkSource, readFromSource, TEXT_LIMIT, tooLarge } from '../src/core/packFiles';
import { readOtherMod } from '../src/main/otherModRead';
import { createProjectFiles, PROJECT_FILE, readProjectAt, writeProjectFileAtomic } from '../src/main/projectFiles';
import { saveMedia } from '../src/main/saveMedia';
import { SettingsStore } from '../src/main/settingsStore';
import { tidiedNotice } from '../src/renderer/src/state';

let dir = '';
beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), '5cam-text-'))));
afterEach(() => rm(dir, { recursive: true, force: true }));

const utf16be = (text: string) => Buffer.from(text, 'utf16le').swap16();
const project = () => newProject('Forêt Ligue', 'Zoë');

describe('a project file', () => {
  const save = async (bytes: Buffer) => writeFile(join(dir, PROJECT_FILE), bytes);
  const json = () => JSON.stringify(project(), null, 2);

  it.each([
    ['UTF-16 with its mark', () => Buffer.from(`\ufeff${json()}`, 'utf16le')],
    ['UTF-16 the other way round', () => utf16be(`\ufeff${json()}`)],
    ['UTF-16 with no mark', () => Buffer.from(json(), 'utf16le')],
    ['UTF-8 with a mark', () => Buffer.from(`\ufeff${json()}`)],
  ])('in %s opens whole, with nothing to say', async (_what, bytes) => {
    await save(bytes());
    const read = await readProjectAt(join(dir, PROJECT_FILE));
    expect(read.project.properties.name).toBe('Forêt Ligue');
    expect(read.tidied).toBeUndefined();
  });

  it.each([
    ['in the Windows (ANSI) encoding keeps its letters', (t: string) => Buffer.from(t, 'latin1'), 'Forêt Ligue', /not saved as UTF-8.*letters with accents.*check the names/],
    ['with a damaged byte shows where', (t: string) => { const b = Buffer.from(t); b[b.indexOf('Ligue')] = 0xff; return b; }, 'Forêt \ufffdigue', /letters in the file were damaged and now show as �/],
  ])('%s, says so, and is kept as it was', async (_what, as, name, said) => {
    const bytes = as(json());
    await save(bytes);
    const read = await readProjectAt(join(dir, PROJECT_FILE));
    expect(read.project.properties.name).toBe(name);
    expect(tidiedNotice(read.tidied!)).toMatch(said);
    const written = await writeProjectFileAtomic(dir, read.project, { expected: read.stamp, ours: false });
    await writeProjectFileAtomic(dir, read.project, { expected: written.stamp, ours: true });
    // After any number of saves, one file holds it byte for byte; the project itself is UTF-8, and says nothing more.
    const same = [];
    for (const n of (await readdir(dir)).filter((x) => x !== 'assets')) if ((await readFile(join(dir, n))).equals(bytes)) same.push(n);
    expect(same).toEqual([`${PROJECT_FILE}.format${read.project.formatVersion}`]);
    expect((await readProjectAt(join(dir, PROJECT_FILE))).tidied).toBeUndefined();
  });

  it('every byte of an old encoding is some letter', () => {
    const all = Uint8Array.from({ length: 255 }, (_, i) => i + 1);
    expect(new Set(readText(all).text).size).toBe(255);
    expect(readText(new Uint8Array())).toEqual({ text: '' });
  });
});

describe('the settings', () => {
  const file = () => join(dir, 'settings.json');
  const store = () => new SettingsStore(file(), () => undefined);
  it('saved by hand as UTF-16 or in an old encoding still name the folder, and the original is kept where letters are in doubt', async () => {
    const text = JSON.stringify({ lastExportDir: 'C:\\Users\\Zoë\\MODS' });
    await writeFile(file(), Buffer.from(`\ufeff${text}`, 'utf16le'));
    expect(store().getLastExportDir()).toBe('C:\\Users\\Zoë\\MODS');
    await writeFile(file(), Buffer.from(text, 'latin1'));
    expect(store().getLastExportDir()).toBe('C:\\Users\\Zoë\\MODS');
    store().addRecent('/p', 'P');
    expect((await readFile(`${file()}.damaged`)).equals(Buffer.from(text, 'latin1'))).toBe(true);
    expect(store().getLastExportDir()).toBe('C:\\Users\\Zoë\\MODS');
  });
});

describe('another mod’s files in UTF-16', () => {
  const modinfo = '<?xml version="1.0" encoding="utf-16"?><Mod id="aaaaaaaa-1111-4111-8111-111111111111" version="1"><Properties><Name>Other</Name></Properties><Files><File>a.xml</File></Files><Actions><OnModActivated><UpdateDatabase>a.xml</UpdateDatabase></OnModActivated></Actions></Mod>';
  const table = '<?xml version="1.0" encoding="utf-16"?><GameData><Table name="Foo"><Column name="A" type="text"/></Table></GameData>';
  it('are read: its description, and the tables it adds', async () => {
    await writeFile(join(dir, 'm.modinfo'), Buffer.from(`\ufeff${modinfo}`, 'utf16le'));
    await writeFile(join(dir, 'a.xml'), utf16be(`\ufeff${table}`));
    const learned = await readOtherMod({ read: 'learn', file: join(dir, 'm.modinfo') });
    expect(learned).toMatchObject({ name: 'Other', learned: { tables: [{ table: 'Foo' }], unread: [] } });
    const seen = await readOtherMod({ read: 'inspect', file: join(dir, 'm.modinfo'), sources: true });
    expect(JSON.stringify(seen)).toContain('Starts with <GameData>');
  });
});

describe('a script or model file added in Maps and media', () => {
  const model = '<?xml version="1.0" encoding="utf-16"?>\n<Asset><Model file="Ä.gr2"/></Asset>';
  it('saved as UTF-16 goes into the project as UTF-8, as the game’s own are, and any other as it is', async () => {
    await createProjectFiles(dir, project());
    for (const [name, text, want] of [['a.fxsxml', model, model.replace('utf-16', 'utf-8')], ['a.lua', 'function f() end', 'function f() end']] as const) {
      const wide = new Uint8Array(Buffer.from(`\ufeff${text}`, 'utf16le'));
      const asset = await saveMedia(dir, name, wide, 'pack', new Set());
      expect(await readFile(join(dir, 'assets', asset.fileName), 'utf8')).toBe(want);
      const plain = new Uint8Array(Buffer.from(want));
      expect(asUtf8(name, plain)).toBe(plain);
    }
    await mkdir(join(dir, 'x'));
    expect(() => checkSource('a.fxsxml', asUtf8('a.fxsxml', new Uint8Array(Buffer.from('\ufeff<!DOCTYPE a><a/>', 'utf16le'))))).toThrow(/DOCTYPE/);
  });

  it('is refused past 5 MB, with the reason; what is no text keeps its limit', async () => {
    expect(tooLarge('Earth.lua', TEXT_LIMIT)).toBeUndefined();
    expect(tooLarge('Earth.lua', 12 * 1024 * 1024)).toMatch(/^This file is 12 MB\. .*up to 5 MB: they are text.*make a map file \(\.civ5map\)/);
    expect(tooLarge('a.gr2', 12 * 1024 * 1024)).toBeUndefined();
    expect(tooLarge('a.gr2', 101 * 1024 * 1024)).toMatch(/up to 100 MB/);
    await expect(saveMedia(dir, 'Earth.lua', new Uint8Array(TEXT_LIMIT + 1), 'pack', new Set())).rejects.toThrow(/up to 5 MB/);
    // The largest it takes is read in little time.
    const start = Date.now();
    readFromSource('Earth.lua', `function GetMapScriptInfo() return {Name="M"} end\nlocal t = {${'{12,3,"GRASS",-1},'.repeat(TEXT_LIMIT / 18 - 10)}}`);
    expect(Date.now() - start).toBeLessThan(10_000);
  });
});
