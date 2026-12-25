/**
 * Another mod's files are read when the player asks to look inside it or build on it, and are not the player's own: one
 * broken or made to be hostile may not freeze or kill the app.
 *  - The readers take time in step with a file's size: shapes that once took 5 to 40 s, or gigabytes, end at once.
 *  - What is read is bounded, far past what a mod should hold, and past the bounds the reader is told.
 *  - The reading runs in a worker (src/main/otherModWorker.ts, built here the way electron-vite builds it), which is
 *    ended when its time or memory is up.
 */

import { learnFromSql, learnFromXml } from './support/learn';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { inspectModinfo, MANIFEST_TAG_LIMIT } from '../src/core/inspect';
import { learnOtherMod, OTHER_MOD_TABLE_COLUMNS, OTHER_MOD_TABLES } from '../src/core/otherMods';
import { inspectSources } from '../src/main/inspectSources';
import { OTHER_MOD_WORKER_FILE, readOtherMod, readOtherModInWorker } from '../src/main/otherModRead';
import { callWorker } from '../src/main/workerCall';

const times = (n: number, of: (i: number) => string) => Array.from({ length: n }, (_, i) => of(i)).join('');
/** What `run` gives, which must take far less than the seconds and minutes it once did (a busy machine allowed for). */
function quickly<T>(run: () => T): T {
  const from = performance.now();
  const value = run();
  expect(performance.now() - from).toBeLessThan(2_500);
  return value;
}
const learn = (sql: string) => learnOtherMod(1, [{ path: 'a.sql', text: sql }]);

describe('the database reader takes time in step with the file', () => {
  it('a type of brackets never closed', () => {
    const l = quickly(() => learn(`ALTER TABLE Units ADD Odd INT${'(1'.repeat(400_000)};`));
    expect(l.columns).toMatchObject([{ table: 'Units', column: 'Odd', kind: 'whole' }]);
    expect(learnFromSql('CREATE TABLE T (A VARCHAR(20) NOT NULL, B DECIMAL(5,2))').tables[0]!.columns).toMatchObject([{ column: 'A', kind: 'text' }, { column: 'B', kind: 'number' }]);
  });

  it('many columns, one at a time, dropped and renamed', () => {
    const n = 1_900;
    const l = quickly(() =>
      learn(`CREATE TABLE T (C0 INTEGER);${times(n, (i) => `ALTER TABLE T ADD D${i} INTEGER;`)}${times(60_000, (i) => `ALTER TABLE T RENAME COLUMN ${i ? `E${i}` : 'D5'} TO E${i + 1};`)}${times(5, (i) => `ALTER TABLE T DROP COLUMN D${i};`)}`)
    );
    expect(l.tables[0]!.columns.map((c) => c.column).slice(0, 3)).toEqual(['C0', 'E60000', 'D6']);
    expect(l.tables[0]!.columns).toHaveLength(n - 4);
  });

  it('many lists dropped again, rules on one list, and comments', () => {
    const dropped = quickly(() => learn(times(15_000, (i) => `ALTER TABLE Gone${i} ADD A INTEGER;`) + times(15_000, (i) => `DROP TABLE Gone${i};`)));
    expect(dropped.columns).toEqual([]);
    const rules = quickly(() => learn(`CREATE TABLE T (A, B);${times(20_000, (i) => `CREATE UNIQUE INDEX I${i} ON T (A, B);`)}`));
    expect(rules.tables[0]!.keys!.length).toBeLessThanOrEqual(100);
    expect(rules.tables[0]!.unsupported).toEqual(['some of its many rules on values taken once']);
    expect(quickly(() => learnFromXml(`<GameData>${'<!-- -->x'.repeat(400_000)}<Table name="T"><Column name="A" type="text"/></Table></GameData>`)).tables).toHaveLength(1);
  });

  it('a key follows a column given another name, and goes with one dropped', () => {
    const sql = 'CREATE TABLE T (A TEXT, B TEXT, C TEXT, UNIQUE (A, B), UNIQUE (B, C));ALTER TABLE T RENAME COLUMN A TO Z;ALTER TABLE T DROP COLUMN C;';
    expect(learn(sql).tables).toEqual([{ table: 'T', columns: [{ column: 'Z', kind: 'text' }, { column: 'B', kind: 'text' }], keys: [['Z', 'B']] }]);
  });
});

describe('what is learned of one mod is bounded, and said', () => {
  it('a table of more columns than the game’s database takes', () => {
    const cols = (n: number) => Array.from({ length: n }, (_, i) => `C${i} INTEGER`).join(',');
    expect(learn(`CREATE TABLE T (${cols(OTHER_MOD_TABLE_COLUMNS)});`).tables[0]!.columns).toHaveLength(OTHER_MOD_TABLE_COLUMNS);
    const past = quickly(() => learn(`CREATE TABLE T (${cols(200_000)});CREATE TABLE U (A INTEGER);`));
    expect(past.tables.map((t) => t.table)).toEqual(['U']);
    expect(past.unclear).toEqual([expect.stringContaining('a.sql: CREATE TABLE T')]);
    const xml = learnOtherMod(1, [{ path: 'a.xml', text: `<GameData><Table name="T">${times(OTHER_MOD_TABLE_COLUMNS + 1, (i) => `<Column name="C${i}"/>`)}</Table></GameData>` }]);
    expect(xml.tables).toEqual([]);
    expect(xml.unclear).toHaveLength(1);
  });

  it('more lists or settings than any mod has', () => {
    const lists = quickly(() => learn(times(OTHER_MOD_TABLES + 5, (i) => `CREATE TABLE T${i} (A INTEGER);`)));
    expect(lists.tables).toHaveLength(OTHER_MOD_TABLES);
    expect(lists.unclear).toEqual([expect.stringContaining('more than 5CAM reads')]);
    expect(quickly(() => learn(times(3_000, (i) => `ALTER TABLE Units ADD C${i} INTEGER;`))).columns).toHaveLength(OTHER_MOD_TABLE_COLUMNS);
  });
});

describe('the report on a mod takes time and memory in step with its description file', () => {
  it('thousands of files and entries of one name', () => {
    const n = 14_000;
    const names = quickly(() => inspectModinfo(`<Mod><Files>${times(n, (i) => `<File import="1">d${i}/a.lua</File>`)}</Files><EntryPoints>${'<EntryPoint type="InGameUIAddin" file="a.lua"/>'.repeat(n)}</EntryPoints></Mod>`));
    expect(names.files).toHaveLength(n);
    expect(names.warnings).toHaveLength(201);
    expect(names.warnings[0]).toContain('And 13995 more.');
    expect(names.warnings.at(-1)).toBe('And 13,800 more warnings of these kinds.');
    // An entry whose warning is not listed points at none.
    expect(names.entrySources[199]!.warningIndex).toBe(199);
    expect(names.entrySources[200]!.warningIndex).toBeUndefined();
    const path = quickly(() => inspectModinfo(`<Mod><Files>${'<File>a.sql</File>'.repeat(n)}</Files><Actions><OnModActivated>${'<UpdateDatabase>a.sql</UpdateDatabase>'.repeat(n)}</OnModActivated></Actions></Mod>`));
    expect(path.files.at(-1)).toMatchObject({ updatesDatabase: true });
    expect(path.files.at(-1)!.roles).toHaveLength(21);
  });

  it('a name megabytes long, named by every entry', () => {
    const r = quickly(() => inspectModinfo(`<Mod><Files><File>${'x'.repeat(2_000_000)}/a.lua</File></Files><EntryPoints>${'<EntryPoint type="InGameUIAddin" file="a.lua"/>'.repeat(5_000)}</EntryPoints></Mod>`));
    expect(r.warnings.join('').length).toBeLessThan(200_000);
  });

  it('tags that never end, and more tags than any mod has', () => {
    expect(quickly(() => inspectModinfo(`<Mod id="A">${'<a b=" "c="'.repeat(300_000)}`)).warnings.join()).toContain('may leave things out');
    expect(inspectModinfo(`<Mod>${'<a/>'.repeat(MANIFEST_TAG_LIMIT - 1)}</Mod>`).warnings).toEqual([]);
    expect(() => inspectModinfo(`<Mod>${'<a/>'.repeat(MANIFEST_TAG_LIMIT)}</Mod>`)).toThrow(/more than 30,000 entries.*did not read it/);
  });
});

describe('the reading runs in a worker', () => {
  let dir = '';
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), '5cam-mod-read-'));
    await build({ entryPoints: [join(__dirname, '../src/main/otherModWorker.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: join(dir, OTHER_MOD_WORKER_FILE), logLevel: 'silent' });
    cpSync(join(__dirname, 'fixtures/other-mod'), join(dir, 'mods'), { recursive: true });
  }, 300_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const limits = { timeoutMs: 30_000, tooSlow: 'too slow', memoryMb: 256, tooLarge: 'too large' };

  it('gives what reading in place gives, and the reason when it cannot be read', async () => {
    const file = join(dir, 'mods/Fixture Speeds (v 3)/Fixture Speeds.modinfo');
    expect(await readOtherModInWorker(dir, { read: 'learn', file }, limits)).toEqual(await readOtherMod({ read: 'learn', file }));
    expect(await readOtherModInWorker(dir, { read: 'inspect', file, sources: true }, limits)).toEqual(await readOtherMod({ read: 'inspect', file, sources: true }));
    await expect(readOtherModInWorker(dir, { read: 'learn', file: join(dir, 'none.modinfo') }, limits)).rejects.toThrow(/could not be read/);
  }, 300_000);

  it('is ended when its time or its memory is up, the app going on meanwhile', async () => {
    const endless = join(dir, 'endless.cjs');
    writeFileSync(endless, 'for (;;) {}');
    let ticks = 0;
    const iv = setInterval(() => ticks++, 10);
    await expect(callWorker(endless, null, () => 'stopped', { ...limits, timeoutMs: 400 })).rejects.toThrow('too slow');
    clearInterval(iv);
    expect(ticks).toBeGreaterThan(5);
    const greedy = join(dir, 'greedy.cjs');
    writeFileSync(greedy, 'const a = []; for (;;) a.push(new Array(1e5).fill(1));');
    await expect(callWorker(greedy, null, () => 'stopped', { ...limits, memoryMb: 32 })).rejects.toThrow('too large');
    const quiet = join(dir, 'quiet.cjs');
    writeFileSync(quiet, 'process.exit(3)');
    await expect(callWorker(quiet, null, (code) => `stopped (${code})`, limits)).rejects.toThrow('stopped (3)');
  }, 300_000);

  it('comments never closed at the start of data files are passed over once', async () => {
    const mod = join(dir, 'comments');
    mkdirSync(mod);
    const names = Array.from({ length: 60 }, (_, i) => `d${i}.xml`);
    for (const n of names) writeFileSync(join(mod, n), '<!--'.repeat(16_000));
    writeFileSync(join(mod, 'e.xml'), '<?xml version="1.0"?>\n<!-- a --><Other/>');
    const report = inspectModinfo(`<Mod><Files>${[...names, 'e.xml'].map((n) => `<File>${n}</File>`).join('')}</Files><Actions><OnModActivated>${[...names, 'e.xml'].map((n) => `<UpdateDatabase>${n}</UpdateDatabase>`).join('')}</OnModActivated></Actions></Mod>`);
    const from = performance.now();
    await inspectSources(join(mod, 'm.modinfo'), report);
    expect(performance.now() - from).toBeLessThan(2_500);
    expect(report.files.at(-1)!.roles).toContain('Starts with <Other>');
  });
});
