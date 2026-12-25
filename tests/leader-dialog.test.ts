/**
 * The game leaders' own words, read from the user's own Civilization V install at run time and never shipped with
 * 5CAM (src/core/schema/leaderDialog.ts, src/main/civ5Game.ts). Every line here is invented: no game text is in the
 * tests or in docs/reference.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isLeaderDialogFile, LEADER_DIALOG_LIMITS, leaderDialogOrder, leaderLinesFrom, parseEnglishRows } from '../src/core/schema/leaderDialog';
import { civ5AssetsFolders, findLeaderLines, leaderLinesOnce, parseSteamPath, readBoundedFile, readLeaderLines, steamLibraries, steamRoots } from '../src/main/civ5Game';
import type { LeaderLinesResult } from '../src/core/schema/leaderDialog';
import { readSteamLibraries } from '../src/main/civ5Mods';

const file = (rows: [string, string][], extra = '') =>
  `<?xml version="1.0" encoding="utf-8"?>\n<GameData>${extra}\n<Language_en_US>\n${rows.map(([t, w]) => `<Row Tag="${t}">\n<Text>${w}</Text>\n</Row>`).join('\n')}\n</Language_en_US>\n</GameData>\n`;

describe('the parser (untrusted input, strings only)', () => {
  it('reads English rows, decodes only the five entities and numeric references, and takes CDATA as it is', () => {
    const rows = parseEnglishRows(file([['TXT_KEY_A_1', 'Fish &amp; chips &lt;3 &#233; &nbsp;'], ['TXT_KEY_A_2', '<![CDATA[Raw & <b>]]>']]));
    expect([...rows]).toEqual([
      ['TXT_KEY_A_1', 'Fish & chips <3 é &nbsp;'],
      ['TXT_KEY_A_2', 'Raw & <b>'],
    ]);
    // Other languages and comments are not read.
    expect(parseEnglishRows('<GameData><Language_de_DE><Row Tag="TXT_KEY_A"><Text>Hallo</Text></Row></Language_de_DE><!-- <Language_en_US><Row Tag="TXT_KEY_B"><Text>x</Text></Row></Language_en_US> --></GameData>').size).toBe(0);
  });

  it('refuses a file that declares a DOCTYPE or an entity, and stops at its limits', () => {
    expect(parseEnglishRows(file([['TXT_KEY_A', '&boom;']], '<!DOCTYPE x [<!ENTITY boom "lol">]>')).size).toBe(0);
    const long = 'x'.repeat(LEADER_DIALOG_LIMITS.textChars + 10);
    expect(parseEnglishRows(file([['TXT_KEY_A', long]])).get('TXT_KEY_A')).toHaveLength(LEADER_DIALOG_LIMITS.textChars);
    const many = Array.from({ length: 20 }, (_, i) => [`TXT_KEY_R_${i}`, 'w'] as [string, string]);
    expect(parseEnglishRows(file(many), { ...LEADER_DIALOG_LIMITS, rowsPerFile: 5 }).size).toBe(5);
    expect(parseEnglishRows(file(many), { ...LEADER_DIALOG_LIMITS, fileBytes: 10 }).size).toBe(0);
  });

  it('knows the dialogue files and the game’s load order, never a scenario’s', () => {
    expect(isLeaderDialogFile('Gameplay/XML/NewText/EN_US/LeaderDialog/Civ5_Dialog_X.xml')).toBe(true);
    expect(isLeaderDialogFile('DLC/Expansion2/Gameplay/XML/Text/en_US/LeaderDialog/Civ5_Dialog_Y.xml')).toBe(true);
    expect(isLeaderDialogFile('DLC/DLC_01/Scenarios/Mongol Scenario/Text/LeaderDialog/x.xml')).toBe(false);
    expect(isLeaderDialogFile('DLC/Expansion2/Gameplay/XML/Text/en_US/CIV5GameTextInfos_Scenario.xml')).toBe(false);
    expect(isLeaderDialogFile('Gameplay/XML/NewText/DE_DE/LeaderDialog/x.xml')).toBe(false);
    expect(leaderDialogOrder(['DLC/Expansion2/a.xml', 'Gameplay/b.xml', 'DLC/DLC_02/c.xml', 'DLC/Expansion/d.xml'])).toEqual(['Gameplay/b.xml', 'DLC/Expansion/d.xml', 'DLC/DLC_02/c.xml', 'DLC/Expansion2/a.xml']);
  });

  it('gives each game leader row its lines in key order, by the game’s LIKE; shared rows are left out', () => {
    const texts = new Map([
      ['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_2', 'Second invented.'],
      ['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'First invented.'],
      ['TXT_KEY_GENERIC_GREETING_NEUTRAL_HELLO_1', 'Shared invented.'],
    ]);
    const lines = leaderLinesFrom(texts);
    expect(lines['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING%']).toEqual(['First invented.', 'Second invented.']);
    expect(Object.values(lines).flat()).not.toContain('Shared invented.');
  });
});

describe('the locator and reader, on a fake Steam layout', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const temp = () => {
    const d = mkdtempSync(join(tmpdir(), '5cam-steam-'));
    made.push(d);
    return d;
  };

  it('finds the Assets folder in a library its libraryfolders.vdf names, and reads its dialogue in load order', async () => {
    const home = temp();
    const library = temp();
    const root = join(home, '.local', 'share', 'Steam');
    mkdirSync(join(root, 'steamapps'), { recursive: true });
    writeFileSync(join(root, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n "0" { "path" "${root}" }\n "1" { "path" "${library}" }\n}\n`);
    const assets = join(library, 'steamapps', 'common', "Sid Meier's Civilization V", 'Assets');
    const base = join(assets, 'Gameplay', 'XML', 'NewText', 'EN_US', 'LeaderDialog');
    const bnw = join(assets, 'DLC', 'Expansion2', 'Gameplay', 'XML', 'Text', 'en_US', 'LeaderDialog');
    mkdirSync(base, { recursive: true });
    mkdirSync(bnw, { recursive: true });
    writeFileSync(join(base, 'Civ5_Dialog_A.xml'), file([['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'Old invented.'], ['TXT_KEY_LEADER_ALEXANDER_DEFEATED_1', 'Gone invented.']]));
    writeFileSync(join(bnw, 'Civ5_Dialog_A.xml'), file([['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'New invented.']]));
    // A scenario's text and a file declaring an entity are not read.
    writeFileSync(join(bnw, 'Civ5_Dialog_Scenario.xml'), file([['TXT_KEY_LEADER_ALEXANDER_DEFEATED_2', 'Scenario invented.']]));
    writeFileSync(join(bnw, 'Civ5_Dialog_Evil.xml'), file([['TXT_KEY_LEADER_ALEXANDER_DEFEATED_3', '&x;']], '<!DOCTYPE g [<!ENTITY x "y">]>'));
    const before = readdirSync(bnw).sort();

    const libraries = await steamLibraries(await steamRoots({ platform: 'linux', home, env: {} }), 'linux');
    expect(libraries).toContain(library);
    const found = await civ5AssetsFolders(libraries);
    expect(found).toEqual([assets]);
    const r = await readLeaderLines(found[0]!);
    expect(r.found).toBe(true);
    if (!r.found) return;
    // Brave New World loads last: its text wins.
    expect(r.lines['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING%']).toEqual(['New invented.']);
    expect(r.lines['TXT_KEY_LEADER_ALEXANDER_DEFEATED%']).toEqual(['Gone invented.']);
    // Read-only: nothing written into the game folder.
    expect(readdirSync(bnw).sort()).toEqual(before);
  });

  it('finds the native Linux game, whose folders are under steamassets and all in lower case', async () => {
    const home = temp();
    const assets = join(home, '.local', 'share', 'Steam', 'steamapps', 'common', "Sid Meier's Civilization V", 'steamassets', 'assets');
    const base = join(assets, 'gameplay', 'xml', 'newtext', 'en_us', 'leaderdialog');
    const bnw = join(assets, 'dlc', 'expansion2', 'gameplay', 'xml', 'text', 'en_us', 'leaderdialog');
    mkdirSync(base, { recursive: true });
    mkdirSync(bnw, { recursive: true });
    writeFileSync(join(base, 'civ5_dialog_a.xml'), file([['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'Old invented.'], ['TXT_KEY_LEADER_ALEXANDER_DEFEATED_1', 'Gone invented.']]));
    writeFileSync(join(bnw, 'civ5_dialog_a.xml'), file([['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'New invented.']]));
    const r = await findLeaderLines({ platform: 'linux', home, env: {} });
    expect(r.found && [r.lines['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING%'], r.lines['TXT_KEY_LEADER_ALEXANDER_DEFEATED%']]).toEqual([['New invented.'], ['Gone invented.']]);
  });

  it('says the game is not there when no library holds it, or it has no dialogue', async () => {
    const home = temp();
    expect(await civ5AssetsFolders(await steamLibraries(await steamRoots({ platform: 'linux', home, env: {} }), 'linux'))).toEqual([]);
    expect(await findLeaderLines({ platform: 'linux', home, env: {} })).toEqual({ found: false, why: 'notInLibraries' });
    const assets = temp();
    expect(await readLeaderLines(assets)).toEqual({ found: false, why: 'noDialogue' });
  });

  it('knows where Steam is on Windows (the registry first; read, not tried on Windows)', async () => {
    const win = await steamRoots({ platform: 'win32', home: 'C:\\Users\\x', env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)' } }, () => Promise.resolve('D:\\Games\\Steam'));
    expect(win[0]).toBe('D:\\Games\\Steam');
    expect(win[1]).toMatch(/Program Files \(x86\).Steam$/);
    expect(parseSteamPath('\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    SteamPath    REG_SZ    d:/games/steam\r\n')).toBe('d:\\games\\steam');
    expect(parseSteamPath('ERROR: The system was unable to find the specified registry key or value.')).toBeUndefined();
  });

  it('the repository holds no game dialogue: docs/reference has no leader text', () => {
    const files = readdirSync(join(__dirname, '../docs/reference'), { recursive: true }).map(String);
    expect(files.filter((f) => /LeaderDialog|Dialog_/i.test(f))).toEqual([]);
    expect(readFileSync(join(__dirname, '../docs/reference/game-code/diplomacy-lines.md'), 'utf8')).not.toMatch(/<Text>/);
  });
});

describe('the parser against hostile input', () => {
  const w = (t: string) => `<Language_en_US><Row Tag="K"><Text>${t}</Text></Row></Language_en_US>`;
  const g = (t: string) => parseEnglishRows(w(t)).get('K');
  const timed = (input: string) => {
    const s = performance.now();
    parseEnglishRows(input);
    return performance.now() - s;
  };

  it('is linear: unclosed comments, blocks and rows over a few hundred KB parse in well under a second', () => {
    const n = 300_000;
    // These took minutes on a 2 MB file with the regular expressions (quadratic).
    expect(timed('<!--'.repeat(n / 4))).toBeLessThan(500);
    expect(timed('<Language_en_US>'.repeat(n / 16))).toBeLessThan(500);
    expect(timed(`<Language_en_US>${'<Row Tag="a"><Text></Text>x'.repeat(n / 28)}</Language_en_US>`)).toBeLessThan(500);
    expect(timed(`<Language_en_US>${'<Row Tag="K"><Text>x</Text></Row>'.repeat(n / 32)}</Language_en_US>`)).toBeLessThan(500);
    expect(timed(`<Language_en_US><Row Tag="${'A'.repeat(n)}"><Text>x</Text></Row></Language_en_US>`)).toBeLessThan(500);
  });

  it('a comment marker inside CDATA wipes nothing; mixed CDATA and plain text decode', () => {
    const rows = parseEnglishRows('<Language_en_US><Row Tag="K"><Text><![CDATA[<!--]]></Text></Row><Row Tag="L"><Text>L</Text></Row><!-- --></Language_en_US>');
    expect([...rows]).toEqual([
      ['K', '<!--'],
      ['L', 'L'],
    ]);
    expect(g('a &amp; <![CDATA[b & <i>]]> c &lt;')).toBe('a & b & <i> c <');
    expect(g('<![CDATA[x</Text>]]>')).toBe('x</Text>');
  });

  it('references to characters XML forbids are not decoded, and such characters are taken out', () => {
    expect(g('&#1;&#x7;&#0;&#xD800;&#xFFFE;&#x110000;ok')).toBe('&#1;&#x7;&#0;&#xD800;&#xFFFE;&#x110000;ok');
    expect(g('<![CDATA[a\u0001b￿c]]>')).toBe('abc');
    expect(g('tab\tand&#10;line')).toBe('tab\tand\nline');
  });
});

describe('the reader against hostile files', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const temp = () => {
    const d = mkdtempSync(join(tmpdir(), '5cam-hostile-'));
    made.push(d);
    return d;
  };
  const ok = file([['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'Invented hello.']]);
  const dialogue = (assets: string) => {
    const d = join(assets, 'Gameplay', 'XML', 'NewText', 'EN_US', 'LeaderDialog');
    mkdirSync(d, { recursive: true });
    return d;
  };
  const posix = process.platform !== 'win32';

  it.skipIf(!posix)('a FIFO named like a dialogue file is skipped at once, never waited on', async () => {
    const assets = temp();
    const d = dialogue(assets);
    writeFileSync(join(d, 'Civ5_Dialog_A.xml'), ok);
    execFileSync('mkfifo', [join(d, 'Civ5_Dialog_B.xml')], { stdio: 'ignore' });
    const s = performance.now();
    const r = await readLeaderLines(assets);
    expect(performance.now() - s).toBeLessThan(2000);
    expect(r.found && r.files).toBe(1);
  });

  it.skipIf(!posix)('a symbolic link to a big file, and a dialogue folder linked outside the game, are not read', async () => {
    const assets = temp();
    const outside = temp();
    const d = dialogue(assets);
    writeFileSync(join(d, 'Civ5_Dialog_A.xml'), ok);
    // A big file (just over a small limit is enough to prove it is never read through the link).
    writeFileSync(join(outside, 'big.xml'), 'x'.repeat(300_000));
    symlinkSync(join(outside, 'big.xml'), join(d, 'Civ5_Dialog_Big.xml'));
    expect(await readBoundedFile(join(d, 'Civ5_Dialog_Big.xml'), 1_000_000)).toBeUndefined();
    // A DLC's whole LeaderDialog folder linked to a folder outside Assets.
    writeFileSync(join(outside, 'Civ5_Dialog_Secret.xml'), file([['TXT_KEY_LEADER_ALEXANDER_DEFEATED_1', 'From outside.']]));
    const dlc = join(assets, 'DLC', 'DLC_99', 'Gameplay', 'XML', 'Text', 'en_US');
    mkdirSync(dlc, { recursive: true });
    symlinkSync(outside, join(dlc, 'LeaderDialog'));
    const r = await readLeaderLines(assets);
    expect(r.found && r.files).toBe(1);
    if (r.found) expect(Object.values(r.lines).flat()).toEqual(['Invented hello.']);
  });

  it('a file saved as UTF-16 or in an old encoding is read with its letters', async () => {
    const said = file([['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'Olé, café.']]);
    const wide = Buffer.from('\ufeff' + said, 'utf16le');
    for (const [name, bytes] of Object.entries({ 'UTF-8': Buffer.from(said), 'UTF-16': wide, 'UTF-16, big end first': Buffer.from(wide).swap16(), 'Windows-1252': Buffer.from(said, 'latin1') })) {
      const assets = temp();
      writeFileSync(join(dialogue(assets), 'Civ5_Dialog_A.xml'), bytes);
      const r = await readLeaderLines(assets);
      expect(r.found && Object.values(r.lines).flat(), name).toEqual(['Olé, café.']);
    }
  });

  it('a file over its limit is skipped by a bounded read into a fixed buffer', async () => {
    const dir = temp();
    writeFileSync(join(dir, 'f.xml'), 'y'.repeat(2_000));
    expect(await readBoundedFile(join(dir, 'f.xml'), 1_999)).toBeUndefined();
    expect((await readBoundedFile(join(dir, 'f.xml'), 2_000))?.length).toBe(2_000);
    expect(await readBoundedFile(dir, 10)).toBeUndefined();
  });

  it('a not-found answer is not kept: the next ask looks again; a found one is kept', async () => {
    let asks = 0;
    const answers: LeaderLinesResult[] = [{ found: false, why: 'notInLibraries' }, { found: true, files: 1, lines: {} }];
    const find = () => Promise.resolve(answers[asks++]!);
    expect((await leaderLinesOnce(find)).found).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect((await leaderLinesOnce(find)).found).toBe(true);
    expect((await leaderLinesOnce(find)).found).toBe(true);
    expect(asks).toBe(2);
  });
});

describe('the parser: characters, other languages and stray tags', () => {
  const timed = (input: string) => {
    const s = performance.now();
    const r = parseEnglishRows(input);
    return { ms: performance.now() - s, r };
  };

  it('strips forbidden characters in one pass, after capping each piece: no quadratic text', () => {
    const n = 80_000;
    const { ms, r } = timed(`<Language_en_US><Row Tag="K"><Text>${'a'.repeat(n)}${'\u0001'.repeat(n)}</Text></Row></Language_en_US>`);
    // It took 4.9 s at this size (a rescan from the start after each removal, on uncapped text).
    expect(ms).toBeLessThan(500);
    expect(r.get('K')).toHaveLength(LEADER_DIALOG_LIMITS.textChars);
    expect(timed(`<Language_en_US><Row Tag="K"><Text><![CDATA[${'\u0001'.repeat(n)}x]]></Text></Row></Language_en_US>`).ms).toBeLessThan(500);
  });

  it('a block of another language cannot smuggle in rows, through CDATA, a comment or nesting', () => {
    const smuggle = [
      '<Language_de_DE><Row Tag="A"><Text><![CDATA[</Text></Row></Language_de_DE><Language_en_US><Row Tag="X"><Text>no</Text></Row></Language_en_US>]]></Text></Row></Language_de_DE>',
      '<Language_de_DE><!-- <Language_en_US><Row Tag="X"><Text>no</Text></Row></Language_en_US> --></Language_de_DE>',
      '<Language_de_DE><Language_en_US><Row Tag="X"><Text>no</Text></Row></Language_en_US></Language_de_DE>',
    ];
    for (const s of smuggle) expect(parseEnglishRows(s).has('X'), s).toBe(false);
  });

  it('a close tag in a comment does not end the block; <Row/> and <Rows> swallow nothing; attributes and single quotes are read', () => {
    const rows = parseEnglishRows(
      `<Language_en_US version="1"><!-- </Language_en_US> --><Rows><Row/><Row Tag='A'><Text lang="en">Alpha</Text></Row></Rows><Row Tag="B"><Text>Beta</Text></Row></Language_en_US>`
    );
    expect([...rows]).toEqual([
      ['A', 'Alpha'],
      ['B', 'Beta'],
    ]);
    // Names keep their case: a lower-case tag is not the game's.
    expect(parseEnglishRows('<language_en_us><row Tag="A"><text>a</text></row></language_en_us>').size).toBe(0);
  });
});

describe('the locator: pipes and folders of two spellings', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const temp = () => {
    const d = mkdtempSync(join(tmpdir(), '5cam-loc-'));
    made.push(d);
    return d;
  };

  it.skipIf(process.platform === 'win32')('a libraryfolders.vdf that is a FIFO is skipped at once, for the game and for the MODS folder', async () => {
    const root = temp();
    mkdirSync(join(root, 'steamapps'), { recursive: true });
    execFileSync('mkfifo', [join(root, 'steamapps', 'libraryfolders.vdf')], { stdio: 'ignore' });
    const s = performance.now();
    expect(await steamLibraries([root], 'linux')).toEqual([root]);
    expect(await readSteamLibraries([root])).toEqual([]);
    expect(performance.now() - s).toBeLessThan(2_000);
  });

  it('a dialogue file under both EN_US and en_US is read once', async () => {
    const assets = temp();
    for (const lang of ['EN_US', 'en_US']) {
      const d = join(assets, 'Gameplay', 'XML', 'NewText', lang, 'LeaderDialog');
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, 'Civ5_Dialog_A.xml'), file([['TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1', 'Invented.']]));
    }
    const r = await readLeaderLines(assets);
    expect(r.found && r.files).toBe(1);
  });
});

describe('the Windows registry, and messages of the worker', () => {
  it('runs reg.exe by its full path in the system folder, never a bare name the current folder could answer', async () => {
    const { regExePath } = await import('../src/main/civ5Game');
    expect(regExePath('D:\\WINNT')).toBe('D:\\WINNT\\System32\\reg.exe');
    expect(regExePath(undefined)).toBe('C:\\Windows\\System32\\reg.exe');
    expect(regExePath('relative')).toBe('C:\\Windows\\System32\\reg.exe');
  });

  it('ignores a SteamPath reg could not write in the console code page (U+FFFD)', () => {
    expect(parseSteamPath('    SteamPath    REG_SZ    c:/spiele/st\uFFFDam\r\n')).toBeUndefined();
  });

  it('lists each Windows Steam root once, whatever its case', async () => {
    const roots = await steamRoots({ platform: 'win32', home: 'C:\\Users\\x', env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)' } }, () => Promise.resolve('c:\\program files (x86)\\steam'));
    expect(roots).toEqual(['c:\\program files (x86)\\steam']);
  });

  it('takes a worker message only in the right shape and within bounds', async () => {
    const { isLeaderLinesResult } = await import('../src/main/civ5Game');
    expect(isLeaderLinesResult({ found: true, files: 1, lines: { 'TXT_KEY_A%': ['a'] } })).toBe(true);
    expect(isLeaderLinesResult({ found: true, files: 1.5, lines: {} })).toBe(false);
    expect(isLeaderLinesResult({ found: true, files: -1, lines: {} })).toBe(false);
    expect(isLeaderLinesResult({ found: true, files: 1, lines: { k: ['x'.repeat(LEADER_DIALOG_LIMITS.textChars + 1)] } })).toBe(false);
    expect(isLeaderLinesResult({ found: true, files: 1, lines: Object.fromEntries(Array.from({ length: 2_001 }, (_, i) => [`K${i}`, []])) })).toBe(false);
    expect(isLeaderLinesResult({ found: false, why: 'made up' })).toBe(false);
  });

  it('the worker is built under the name the main process starts it by, and the service stays in index.js', async () => {
    const { WORKER_FILE } = await import('../src/main/leaderLinesService');
    const config = readFileSync(join(__dirname, '../electron.vite.config.ts'), 'utf8');
    const entry = WORKER_FILE.replace(/\.js$/, '');
    expect(config).toMatch(new RegExp(`\\b${entry}: resolve\\(__dirname, 'src/main/leaderLinesWorker\\.ts'\\)`));
    expect(config).toMatch(/\bindex: resolve\(__dirname, 'src\/main\/index\.ts'\)/);
    // The service is imported statically by index.ts (so it is bundled into index.js, beside which WORKER_FILE lies).
    expect(readFileSync(join(__dirname, '../src/main/index.ts'), 'utf8')).toMatch(/^import \{ leaderLinesForApp \} from '\.\/leaderLinesService';$/m);
  });
});
