/**
 * The database state a generated mod leaves in the game's gameplay database,
 * measured on the real all-DLC export (docs/reference/civ5db/*.csv).
 *
 * `applyModToRealDb` builds the mod the way an export does (buildMod, art
 * off), reads the `.modinfo` it writes, and runs every OnModActivated >
 * UpdateDatabase file in that order against a fresh copy of every export
 * table: SQL files with SQLite, GameData XML files with the small applier
 * below. `databaseState` then lists, per table, the rows that differ from the
 * unmodded database: added, removed, and (for rows with a key) changed, with
 * the changed columns. Row order, file names and SQL text do not show in it,
 * so two generators that leave the same database have the same state.
 *
 * How this differs from the game, plainly:
 * - Column types, defaults and keys come from the game's own schema
 *   (tests/fixtures/civ5-schema.json, extracted from the installed game by
 *   tools/extract-civ5-schema.mjs; 349 of the 367 export tables: every
 *   gameplay one, and the program's own sound tables from its
 *   SQL/Civ5EngineDatabaseSchema.sql, each with exactly the export's
 *   columns): a column a row leaves out gets the game's default, so an
 *   explicit NULL and a left-out column differ, as in the game. The other 18
 *   (art defines, maps and map scripts, files: not read) get types
 *   inferred from the export's values, an auto-numbered ID and a UNIQUE Type.
 *   A key or NOT NULL the export's own rows break is left out (an empty
 *   export cell is NULL here; the game may hold ''). Foreign keys
 *   (`reference=`) are not enforced, as the game does not refuse a row for one.
 * - The text tables (Language_*) are not in the export. Language_en_US starts
 *   with a stand-in row ("(game text)") for every English text key the game
 *   has (src/core/schema/gameTextKeys.ts, extracted from the installed game)
 *   and for every key the mod's XML deletes from it (the game's text it
 *   replaces, such as a policy screen's title); other languages start empty. So a replaced game text shows as
 *   changed from "(game text)", and a mod inserting a game key without
 *   deleting it first fails, as it would in the game (a unit named "Brute"
 *   writing the Barbarian Warrior's TXT_KEY_UNIT_BRUTE loses its whole text
 *   file).
 * - Lists whose order the game reads (city names: the first is the capital;
 *   a game speed's calendar)
 *   also get `order`: for each parent whose rows the game reads in another
 *   order than the unmodded game's (rowid), all its rows in that order.
 * - A failing SQL statement stops its file and keeps the statements before it;
 *   a failing XML operation discards the whole XML file. Both are recorded in
 *   the state's `errors` rather than thrown, as the game logs them and goes on.
 * - XML values: "true"/"false" are stored as 1/0 and numeric text as a number
 *   in a boolean, integer or float column; a text or "variant" column
 *   (Defines.Value) keeps the words as written.
 * - Text keys the mod makes are written as their English words ("«Brave»")
 *   and listed apart, with the places that name them, in `textKeys` (see
 *   canonicalTexts).
 * - Tables the game reads by ID keep the order of the IDs of the rows a mod
 *   adds (`idOrder`).
 */

import { PNG } from 'pngjs';
import { neededModsSchema } from './otherMod';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildMod } from '../../src/core/build';
import { allChildTableSpecs } from '../../src/core/schema/childTables';
import type { ModProject } from '../../src/core/types';
import { EMPTY_TEXT, exportTableRows, exportTables } from './civ5dbReal';
import { gameTextKeys } from '../../src/core/schema/gameTextKeys';

/** The applier met XML it does not model: a test bug, never recorded as a game error. */
export class ApplierUnsupported extends Error {}

const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;

interface TableSchema {
  columns: string[];
  /** Column definitions (and a composite key) for CREATE TABLE. */
  defs: string[];
}

interface GameColumn {
  name: string;
  type: string;
  default?: string;
  primaryKey?: true;
  autoIncrement?: true;
  unique?: true;
  notNull?: true;
}

/**
 * The game's column type names: the long ones most tables use and the short
 * ones a few use (int, bool, string: PolicyBranchTypes, Trait_MovesChangeUnitCombats,
 * Building_ThemingBonuses, …), each as the long name.
 */
export const GAME_TYPE_NAMES: Readonly<Record<string, string>> = { integer: 'integer', int: 'integer', boolean: 'boolean', bool: 'boolean', float: 'float', text: 'text', string: 'text', variant: 'variant' };

/** The game's own schema (tools/extract-civ5-schema.mjs): column types (long names), defaults and keys, by table. */
export const GAME_SCHEMA = (JSON.parse(readFileSync(join(__dirname, '../fixtures/civ5-schema.json'), 'utf8')) as { tables: Record<string, { columns: GameColumn[] }> }).tables;
for (const t of Object.values(GAME_SCHEMA)) for (const c of t.columns) c.type = GAME_TYPE_NAMES[c.type] ?? c.type;

/** SQLite's declared type for a game column type (boolean has NUMERIC affinity, as in the game's database). */
export const SQL_TYPE: Readonly<Record<string, string>> = { integer: 'INTEGER', boolean: 'BOOLEAN', float: 'FLOAT', text: 'TEXT', variant: '' };

const sqlString = (v: string) => `'${v.replace(/'/g, "''")}'`;

/** The DEFAULT clause of a game column, or '' when it has none (or NULL). */
function defaultClause(col: GameColumn): string {
  const d = col.default;
  if (d === undefined || (col.type === 'text' && d === 'NULL')) return '';
  if (col.type === 'boolean') return /^(true|1)$/i.test(d) ? ' DEFAULT 1' : /^(false|0)$/i.test(d) ? ' DEFAULT 0' : ` DEFAULT ${sqlString(d)}`;
  if ((col.type === 'integer' || col.type === 'float') && NUMBER.test(d)) return ` DEFAULT ${d}`;
  return ` DEFAULT ${sqlString(d)}`;
}

/** CREATE TABLE definitions from the game's schema, for a table whose rows `rows` must still load. */
function gameDefs(name: string, columns: readonly string[], rows: readonly string[][]): string[] {
  const game = GAME_SCHEMA[name]!.columns;
  const values = (col: string) => rows.map((r) => r[columns.indexOf(col)] ?? '');
  // A constraint the export's own rows break is left out (an empty export cell is NULL here, maybe '' in the game).
  const holds = (col: string, unique: boolean, notNull: boolean) => {
    const v = values(col);
    return (!notNull || v.every((x) => x !== '')) && (!unique || new Set(v.filter((x) => x !== '')).size === v.filter((x) => x !== '').length);
  };
  const keys = game.filter((c) => c.primaryKey);
  const defs = game.map((c) => {
    const type = SQL_TYPE[c.type];
    if (type === undefined) throw new Error(`${name}.${c.name}: game column type "${c.type}" has no SQLite type here`);
    let def = `"${c.name}"${type ? ` ${type}` : ''}`;
    if (keys.length === 1 && c.primaryKey && holds(c.name, true, false)) {
      def += c.type === 'integer' ? ' PRIMARY KEY' + (c.autoIncrement ? ' AUTOINCREMENT' : '') : ' PRIMARY KEY';
    } else if (c.unique && holds(c.name, true, false)) def += ' UNIQUE';
    if (c.notNull && holds(c.name, false, true)) def += ' NOT NULL';
    return def + defaultClause(c);
  });
  if (keys.length > 1) {
    const v = rows.map((r) => JSON.stringify(keys.map((k) => r[columns.indexOf(k.name)] ?? '')));
    if (new Set(v).size === v.length) defs.push(`PRIMARY KEY (${keys.map((k) => `"${k.name}"`).join(', ')})`);
  }
  return defs;
}

const schemaCache = new Map<string, TableSchema>();
/**
 * A table's columns and definitions: the game's schema where it has the table
 * with the export's columns in the export's order (349 of the 367 tables), else
 * types inferred from the export's values (the art-define, map and file tables).
 */
function exportSchema(name: string): TableSchema {
  let schema = schemaCache.get(name);
  if (schema) return schema;
  const [head, ...rows] = exportTableRows(name);
  const columns = head!;
  const game = GAME_SCHEMA[name];
  if (game && JSON.stringify(game.columns.map((c) => c.name)) === JSON.stringify(columns)) {
    schema = { columns, defs: gameDefs(name, columns, rows) };
  } else {
    const defs = columns.map((col, i) => {
      const values = rows.map((r) => r[i] ?? '').filter((v) => v !== '');
      const unique = new Set(values).size === values.length && values.length === rows.length;
      if (col === 'ID' && unique && values.every((v) => /^-?\d+$/.test(v))) return '"ID" INTEGER PRIMARY KEY AUTOINCREMENT';
      const affinity = values.length === 0 ? '' : values.every((v) => NUMBER.test(v)) ? ' NUMERIC' : ' TEXT';
      return `"${col}"${affinity}${col === 'Type' && unique ? ' UNIQUE' : ''}`;
    });
    schema = { columns, defs };
  }
  schemaCache.set(name, schema);
  return schema;
}

/** CREATE TABLE definitions of a text table (Language_en_US, …), from the game's localization schema. */
function languageDefs(table: string): string {
  const game = GAME_SCHEMA[table] ?? GAME_SCHEMA.Language_en_US!;
  return gameDefs(table, game.columns.map((c) => c.name), []).join(', ');
}

/** The fixture text every stand-in game text row holds (see {@link GAME_TEXT_TAGS}). */
export const GAME_TEXT = '(game text)';

let gameTextTags: string[] | undefined;
/**
 * The game's own text keys: every English key of the installed game (the
 * extracted list the app validates against, src/core/schema/gameTextKeys.ts).
 * The game's text database is not in the export, so each is loaded as a
 * stand-in row (Text = {@link GAME_TEXT}) in Language_en_US. A mod that
 * rewrites one (a <Delete Tag> then a <Row>) then shows as a changed text, and
 * a mod that inserts one without deleting it first fails, as in the game. A key
 * a game table names that has no text in the game (235 of them, such as a unit
 * class's TXT_KEY_UNIT_PROPHET) is not loaded: the game has no row for it, so a
 * mod inserting it succeeds there too.
 */
export function GAME_TEXT_TAGS(): string[] {
  return (gameTextTags ??= [...gameTextKeys()]);
}

function loadExport(db: DatabaseSync, schemaName: 'main' | 'base', textTags: readonly string[]): void {
  db.exec('BEGIN');
  for (const name of exportTables(/./)) {
    const { columns, defs } = exportSchema(name);
    db.exec(`CREATE TABLE ${schemaName}."${name}" (${defs.join(', ')});`);
    const insert = db.prepare(`INSERT INTO ${schemaName}."${name}" VALUES (${columns.map(() => '?').join(', ')})`);
    for (const r of exportTableRows(name).slice(1)) insert.run(...columns.map((c, i) => ((r[i] ?? '') === '' ? (EMPTY_TEXT[name]?.includes(c) ? '' : null) : r[i]!)));
  }
  db.exec(`CREATE TABLE ${schemaName}."Language_en_US" (${languageDefs('Language_en_US')})`);
  const text = db.prepare(`INSERT OR IGNORE INTO ${schemaName}."Language_en_US" (Tag, Text) VALUES (?, ?)`);
  for (const tag of textTags) text.run(tag, GAME_TEXT);
  db.exec('COMMIT');
}

/**
 * A fresh database: every export table in `main` (what the mod changes) and an
 * untouched copy in `base`, each with Language_en_US holding a stand-in row for
 * every game text key the export names plus `moreGameTexts` (keys of the
 * game's a mod replaces that no table names, such as a policy screen's title).
 */
export function freshRealDb(moreGameTexts: readonly string[] = []): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`ATTACH DATABASE ':memory:' AS base`);
  const tags = [...GAME_TEXT_TAGS(), ...moreGameTexts];
  loadExport(db, 'main', tags);
  loadExport(db, 'base', tags);
  return db;
}

// ---------------------------------------------------------------------------
// The mod's database files, in the order its .modinfo runs them.

export interface UpdateFile {
  path: string;
  content: string;
}

function unescapeXml(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]!);
}

/**
 * A minimal valid recording: 16-bit stereo PCM WAV at 44.1 kHz, one silent frame (art/wav.ts checks the layout; the
 * studio's own clips have this format).
 */
export function minimalWav(): Uint8Array {
  const bytes = new Uint8Array(48);
  const v = new DataView(bytes.buffer);
  const tag = (at: number, s: string) => [...s].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, 40, true); tag(8, 'WAVE');
  tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 44100 * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, 4, true);
  return bytes;
}

/**
 * Stand-in bytes for a project's file, by its name, that pass the export's checks (packFiles.ts checkSource and
 * build.ts): the database state reads no art and no sound, only what the files make the mod write. A recording is a
 * {@link minimalWav}; a file under Maps and media gets the smallest bytes of its kind (a map script declares
 * GetMapScriptInfo, a model description a Model, a leader scene a LeaderScene).
 */
export function stubAsset(project: ModProject, id: string): Uint8Array {
  const file = project.pack?.files.find((f) => f.sourceAssetId === id);
  const asset = project.assets.find((a) => a.id === id);
  if (!file) {
    if (asset?.fileName.endsWith('.wav')) return minimalWav();
    throw new Error(`database-state projects read no art (${asset?.fileName ?? id})`);
  }
  const text = (s: string) => new TextEncoder().encode(s);
  if (file.purpose === 'glyph') return PNG.sync.write(new PNG({ width: 32, height: 32 }));
  switch (file.name.split('.').pop()!.toLowerCase()) {
    case 'wav': return minimalWav();
    case 'ogg': return text('OggS\u0000\u0002 vorbis stand-in');
    case 'mp3': return text('ID3 stand-in');
    case 'lua': return text('function GetMapScriptInfo() return { Name = "Stand-in" } end\n');
    case 'fxsxml': return text('<Asset><Model file="stand-in.gr2"/></Asset>');
    case 'xml': return text(file.purpose === 'scene' ? '<LeaderScene/>' : '<GameData/>');
    case 'ftsxml': case 'fsmxml': case 'ggxml': return text('<stand-in/>');
    case 'dds': return new Uint8Array([...text('DDS '), ...new Uint8Array(124)]);
    case 'gr2': return new Uint8Array(32);
    default: return text('stand-in');
  }
}

/** Build the mod as an export does (art off) and return its UpdateDatabase files in .modinfo order. */
export function modUpdateFiles(project: ModProject): UpdateFile[] {
  const built = buildMod(project, (id) => Buffer.from(stubAsset(project, id)), { includeArt: false, readExistingArt: () => null });
  const modinfo = built.files.find((f) => f.path === built.modinfoFileName)!.content as string;
  const byPath = new Map(built.files.map((f) => [f.path, f.content]));
  return [...modinfo.matchAll(/<UpdateDatabase>([\s\S]*?)<\/UpdateDatabase>/g)].map((m) => {
    const path = unescapeXml(m[1]!.trim());
    const content = byPath.get(path);
    if (typeof content !== 'string') throw new Error(`.modinfo runs ${path}, which the build did not write as text`);
    return { path, content };
  });
}

// ---------------------------------------------------------------------------
// A minimal XML reader: elements, attributes, text, comments, CDATA and the
// declaration. Anything else (a DOCTYPE, an unknown entity) is refused.

export interface XmlElement {
  name: string;
  attrs: [string, string][];
  children: XmlElement[];
  text: string;
}

const NAME = /[A-Za-z_][\w.-]*/y;

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);?/g, (whole, e: string) => {
    if (!whole.endsWith(';')) throw new Error(`XML: bare & in ${JSON.stringify(text.slice(0, 40))}`);
    if (e.startsWith('#x')) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (e.startsWith('#')) return String.fromCodePoint(parseInt(e.slice(1), 10));
    const named = ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e];
    if (named === undefined) throw new Error(`XML: unknown entity &${e};`);
    return named;
  });
}

export function parseXml(src: string): XmlElement {
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  const fail = (msg: string): never => {
    throw new Error(`XML: ${msg} at offset ${i}`);
  };
  const ws = () => {
    while (i < src.length && /\s/.test(src[i]!)) i++;
  };
  const skipMisc = () => {
    for (;;) {
      ws();
      if (src.startsWith('<!--', i)) {
        const end = src.indexOf('-->', i + 4);
        if (end < 0) fail('unclosed comment');
        i = end + 3;
      } else if (src.startsWith('<?', i)) {
        const end = src.indexOf('?>', i + 2);
        if (end < 0) fail('unclosed declaration');
        i = end + 2;
      } else if (src.startsWith('<!', i)) {
        fail('DOCTYPE or other declaration not supported');
      } else return;
    }
  };
  const name = (): string => {
    NAME.lastIndex = i;
    const m = NAME.exec(src);
    if (!m) fail('expected a name');
    i += m![0].length;
    return m![0];
  };
  const element = (): XmlElement => {
    if (src[i] !== '<') fail('expected <');
    i++;
    const el: XmlElement = { name: name(), attrs: [], children: [], text: '' };
    for (;;) {
      ws();
      if (src.startsWith('/>', i)) {
        i += 2;
        return el;
      }
      if (src[i] === '>') {
        i++;
        break;
      }
      const attr = name();
      ws();
      if (src[i] !== '=') fail(`expected = after ${attr}`);
      i++;
      ws();
      const quote = src[i];
      if (quote !== '"' && quote !== "'") fail('expected a quoted attribute value');
      const end = src.indexOf(quote!, i + 1);
      if (end < 0) fail('unclosed attribute value');
      el.attrs.push([attr, decodeEntities(src.slice(i + 1, end))]);
      i = end + 1;
    }
    for (;;) {
      if (i >= src.length) fail(`unclosed <${el.name}>`);
      if (src.startsWith('</', i)) {
        i += 2;
        const closing = name();
        if (closing !== el.name) fail(`</${closing}> closes <${el.name}>`);
        ws();
        if (src[i] !== '>') fail('expected >');
        i++;
        return el;
      }
      if (src.startsWith('<!--', i)) {
        const end = src.indexOf('-->', i + 4);
        if (end < 0) fail('unclosed comment');
        i = end + 3;
      } else if (src.startsWith('<![CDATA[', i)) {
        const end = src.indexOf(']]>', i + 9);
        if (end < 0) fail('unclosed CDATA');
        el.text += src.slice(i + 9, end);
        i = end + 3;
      } else if (src[i] === '<') {
        el.children.push(element());
      } else {
        const end = src.indexOf('<', i);
        el.text += decodeEntities(src.slice(i, end < 0 ? src.length : end));
        i = end < 0 ? src.length : end;
      }
    }
  };
  skipMisc();
  const root = element();
  skipMisc();
  if (i < src.length) fail('content after the root element');
  return root;
}

// ---------------------------------------------------------------------------
// The GameData applier.

/** Columns given by an element: its attributes, then its child elements' text. */
function columnsOf(el: XmlElement, where: string): [string, string][] {
  const cols: [string, string][] = [...el.attrs];
  for (const child of el.children) {
    if (child.children.length > 0) throw new ApplierUnsupported(`${where}: column <${child.name}> holds elements`);
    cols.push([child.name, child.text]);
  }
  if (el.children.length > 0 && el.text.trim() !== '') throw new ApplierUnsupported(`${where}: text beside column elements`);
  const names = cols.map(([c]) => c);
  if (new Set(names).size !== names.length) throw new ApplierUnsupported(`${where}: a column given twice`);
  return cols;
}

function declaredTypes(db: DatabaseSync, table: string): Map<string, string> {
  const info = db.prepare(`SELECT name, type FROM pragma_table_info(?)`).all(table) as { name: string; type: string }[];
  return new Map(info.map((c) => [c.name, c.type.toUpperCase()]));
}

/** An XML value as the game stores it in a typed column. */
function xmlValue(types: Map<string, string>, column: string, raw: string): string | number {
  const type = types.get(column) ?? '';
  // Text, and a "variant" column (Defines.Value) or one of no type: the words as written.
  if (type === 'TEXT' || type === '') return raw;
  if (/^(true|false)$/i.test(raw)) return raw.toLowerCase() === 'true' ? 1 : 0;
  if (NUMBER.test(raw)) return Number(raw);
  return raw;
}

function ensureTable(db: DatabaseSync, table: string): void {
  if (!/^Language_\w+$/.test(table)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS main."${table}" (${languageDefs(table)})`);
}

const quote = (c: string) => `"${c.replace(/"/g, '""')}"`;

function applyGameData(db: DatabaseSync, root: XmlElement, file: string): void {
  if (root.name !== 'GameData') throw new ApplierUnsupported(`${file}: root <${root.name}> is not <GameData>`);
  if (root.attrs.length || root.text.trim()) throw new ApplierUnsupported(`${file}: <GameData> has attributes or text`);
  for (const tableEl of root.children) {
    const table = tableEl.name;
    if (tableEl.attrs.length || tableEl.text.trim()) throw new ApplierUnsupported(`${file}: <${table}> has attributes or text`);
    ensureTable(db, table);
    const types = declaredTypes(db, table);
    const values = (cols: [string, string][]) => cols.map(([c, v]) => xmlValue(types, c, v));
    const where = (cols: [string, string][]) => (cols.length ? ` WHERE ${cols.map(([c]) => `${quote(c)} = ?`).join(' AND ')}` : '');
    for (const op of tableEl.children) {
      const at = `${file} <${table}><${op.name}>`;
      switch (op.name) {
        case 'Row':
        case 'Replace': {
          const cols = columnsOf(op, at);
          if (cols.length === 0) throw new ApplierUnsupported(`${at}: no columns`);
          const verb = op.name === 'Row' ? 'INSERT' : 'INSERT OR REPLACE';
          db.prepare(`${verb} INTO ${quote(table)} (${cols.map(([c]) => quote(c)).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...values(cols));
          break;
        }
        case 'Update': {
          if (op.attrs.length || op.text.trim()) throw new ApplierUnsupported(`${at}: attributes or text on <Update>`);
          const whereEls = op.children.filter((c) => c.name === 'Where');
          const setEls = op.children.filter((c) => c.name === 'Set');
          if (setEls.length !== 1 || whereEls.length > 1 || whereEls.length + setEls.length !== op.children.length) {
            throw new ApplierUnsupported(`${at}: expected one <Set> and at most one <Where>`);
          }
          const set = columnsOf(setEls[0]!, `${at}<Set>`);
          const filter = whereEls[0] ? columnsOf(whereEls[0], `${at}<Where>`) : [];
          if (set.length === 0) throw new ApplierUnsupported(`${at}: empty <Set>`);
          db.prepare(`UPDATE ${quote(table)} SET ${set.map(([c]) => `${quote(c)} = ?`).join(', ')}${where(filter)}`).run(...values(set), ...values(filter));
          break;
        }
        case 'Delete': {
          const filter = columnsOf(op, at);
          db.prepare(`DELETE FROM ${quote(table)}${where(filter)}`).run(...values(filter));
          break;
        }
        default:
          throw new ApplierUnsupported(`${at}: unknown GameData operation`);
      }
    }
  }
}

export interface ApplyError {
  file: string;
  message: string;
}

/** Run the files on `db` in order, as OnModActivated does; returns what failed. */
export function applyUpdateFiles(db: DatabaseSync, files: UpdateFile[]): ApplyError[] {
  const errors: ApplyError[] = [];
  for (const f of files) {
    if (f.path.toLowerCase().endsWith('.sql')) {
      try {
        db.exec(f.content);
      } catch (e) {
        errors.push({ file: f.path, message: (e as Error).message });
      }
    } else if (f.path.toLowerCase().endsWith('.xml')) {
      let root: XmlElement;
      try {
        root = parseXml(f.content);
      } catch (e) {
        errors.push({ file: f.path, message: (e as Error).message });
        continue;
      }
      db.exec('SAVEPOINT xml_file');
      try {
        applyGameData(db, root, f.path);
        db.exec('RELEASE xml_file');
      } catch (e) {
        db.exec('ROLLBACK TO xml_file');
        db.exec('RELEASE xml_file');
        if (e instanceof ApplierUnsupported) throw e;
        errors.push({ file: f.path, message: (e as Error).message });
      }
    } else {
      throw new ApplierUnsupported(`${f.path}: UpdateDatabase file is neither .sql nor .xml`);
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------
// The database state.

type Value = string | number | null;
type Row = Record<string, Value>;

export interface TableState {
  /** The mod created this table (other than a Language_* text table). */
  createdByMod?: true;
  /** The mod dropped this game table. */
  droppedByMod?: true;
  /** Column names, when the mod changed the table's columns. */
  columnsBefore?: string[];
  columnsAfter?: string[];
  added?: Row[];
  removed?: Row[];
  /** Rows with the same key before and after: the key, then each changed column as [before, after]. */
  changed?: { key: Row; columns: Record<string, [Value, Value]> }[];
  /**
   * Tables the game reads by ID (every table with an ID key: CvDllDatabaseUtility.h
   * PrefetchCollection, "ID > -1 ORDER BY ID"; the ID is the item's index, so an
   * era's place in the game is its ID's rank): the Types of the rows whose ID
   * the game did not give them (added, or renumbered by a delete and insert),
   * in ID order, when there are two or more.
   */
  idOrder?: Value[];
  /**
   * A list whose order the game reads (ORDERED_LISTS): for each parent whose
   * rows the game reads in another order than the unmodded game's, all its
   * rows in that order (each row's other columns; one column as its value).
   */
  order?: Record<string, (Value | Row)[]>;
}

/**
 * Lists whose order the game reads, by table, with their parent column: the
 * child-table specs marked `ordered` (city names: the first is the capital's),
 * and a game speed's calendar (GameSpeed_Turns: its steps are read in turn,
 * clonedComponent.ts), a Great Person's names (Unit_UniqueNames) and
 * a civilization's spy names (Civilization_SpyNames, saved by index),
 * which no spec marks. Other tables are
 * compared as sets of rows: their order in the database is not pinned.
 */
const ORDERED_LISTS: ReadonlyMap<string, string> = new Map([
  ...allChildTableSpecs()
    .filter((s) => s.ordered)
    .map((s): [string, string] => [s.table, s.parent]),
  ['GameSpeed_Turns', 'GameSpeedType'],
  // A Great Person's names are read in rowid order (CvUnitClasses.cpp 351: "... from Unit_UniqueNames where UnitType = ? ORDER BY rowid").
  ['Unit_UniqueNames', 'UnitType'],
  // A civilization's spy names are read in table order into a list (CvInfos.cpp 2473: "select SpyName from
  // Civilization_SpyNames where CivilizationType = ?"), and a spy's name is saved as its index in that list
  // (CvEspionageClasses.cpp 51/84, m_iName), so their order is what a saved game's spies are called.
  ['Civilization_SpyNames', 'CivilizationType'],
]);

/** For an ordered list, each parent's rows in rowid order, where that differs from the base. */
function orderChanges(db: DatabaseSync, table: string, parent: string, inBase: boolean, inMain: boolean): Record<string, (Value | Row)[]> | undefined {
  const seq = (schema: 'main' | 'base') => {
    const out = new Map<string, (Value | Row)[]>();
    for (const r of readRows(db, schema, table, ' ORDER BY rowid')) {
      const p = String(r[parent]);
      const rest = compact(r, Object.keys(r), [parent]);
      const vals = Object.values(rest);
      out.set(p, [...(out.get(p) ?? []), vals.length === 1 ? vals[0]! : rest]);
    }
    return out;
  };
  const before = inBase ? seq('base') : new Map<string, (Value | Row)[]>();
  const after = inMain ? seq('main') : new Map<string, (Value | Row)[]>();
  const out: Record<string, (Value | Row)[]> = {};
  for (const p of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const a = after.get(p) ?? [];
    if (JSON.stringify(before.get(p) ?? []) !== JSON.stringify(a)) out[p] = a;
  }
  return Object.keys(out).length ? out : undefined;
}

export interface DatabaseState {
  /** Files (by .modinfo path) whose statements failed, and SQLite's message. Empty for a healthy mod. */
  errors: ApplyError[];
  /**
   * The text keys the mod makes (Language_en_US tags the game does not have)
   * and the key prefixes its rows hold (a civilization's CivilopediaTag), each
   * with the places that name it ("Table.Column@Type", or "(under <prefix>)"):
   * kept apart from `tables`, where each is written as its words (see
   * canonicalTexts).
   */
  textKeys: Record<string, string[]>;
  tables: Record<string, TableState>;
}

/** A changed game row's new ID, which depends on the rows added before it (see databaseState). */
export const RENUMBERED = '(renumbered)';

/** How a text key the mod makes is written in `tables`: its English words. */
export const textRef = (text: string) => `«${text}»`;


function tableNames(db: DatabaseSync, schema: 'main' | 'base'): string[] {
  return (db.prepare(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[]).map((r) => r.name);
}

function columnsIn(db: DatabaseSync, schema: 'main' | 'base', table: string): string[] {
  return (db.prepare(`SELECT name FROM pragma_table_info(?, ?)`).all(table, schema) as { name: string }[]).map((r) => r.name);
}

function hasIdKey(db: DatabaseSync, schema: 'main' | 'base', table: string): boolean {
  const info = db.prepare(`SELECT name, pk, type FROM pragma_table_info(?, ?)`).all(table, schema) as { name: string; pk: number; type: string }[];
  return info.some((c) => c.name === 'ID' && c.pk === 1 && c.type.toUpperCase() === 'INTEGER');
}

/**
 * A table's rows. In a column of no type (Defines.Value is "variant"; the art
 * tables' all-empty columns) SQLite keeps what it is given, so the same value
 * written by XML ("4") and by SQL (4) would differ: a number written as text
 * is read as the number, in the base and the mod's rows alike.
 */
function readRows(db: DatabaseSync, schema: 'main' | 'base', table: string, order = ''): Row[] {
  const untyped = (db.prepare(`SELECT name FROM pragma_table_info(?, ?) WHERE type = ''`).all(table, schema) as { name: string }[]).map((c) => c.name);
  const rows = db.prepare(`SELECT * FROM ${schema}.${quote(table)}${order}`).all() as Row[];
  if (untyped.length) for (const r of rows) for (const c of untyped) if (typeof r[c] === 'string' && NUMBER.test(r[c] as string)) r[c] = Number(r[c]);
  return rows;
}

/** A row without its NULL columns (a missing column in the state means NULL), in table column order. */
function compact(row: Row, columns: string[], drop: string[] = []): Row {
  const out: Row = {};
  for (const c of columns) if (row[c] !== null && row[c] !== undefined && !drop.includes(c)) out[c] = row[c]!;
  return out;
}

const canon = (row: Row, columns: string[]) => JSON.stringify(columns.map((c) => row[c] ?? null));

function multisetDiff(before: Row[], after: Row[], columns: string[]): { added: Row[]; removed: Row[] } {
  const counts = new Map<string, { row: Row; n: number }>();
  for (const r of after) {
    const k = canon(r, columns);
    const e = counts.get(k);
    if (e) e.n++;
    else counts.set(k, { row: r, n: 1 });
  }
  for (const r of before) {
    const k = canon(r, columns);
    const e = counts.get(k);
    if (e) e.n--;
    else counts.set(k, { row: r, n: -1 });
  }
  const added: Row[] = [];
  const removed: Row[] = [];
  for (const { row, n } of counts.values()) {
    for (let i = 0; i < n; i++) added.push(row);
    for (let i = 0; i < -n; i++) removed.push(row);
  }
  return { added, removed };
}

/** Whether a table's rows differ, as multisets, between main and base (cheap, in SQL). */
function differs(db: DatabaseSync, table: string, columns: string[]): boolean {
  const cols = columns.map(quote).join(', ');
  const grouped = (schema: string) => `SELECT ${cols}, COUNT(*) FROM ${schema}.${quote(table)} GROUP BY ${cols}`;
  const row = db.prepare(`SELECT EXISTS (${grouped('main')} EXCEPT ${grouped('base')}) OR EXISTS (${grouped('base')} EXCEPT ${grouped('main')}) AS d`).get() as { d: number };
  return row.d === 1;
}

const sortRows = (rows: Row[]) => rows.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0));

/**
 * The rows of every table that differ from the unmodded database (see the
 * file header), canonical and sorted. IDs:
 * - An added row's `ID` is left out. The game numbers a new row by when it is
 *   inserted (MAX(ID) + 1 or autoincrement), so the same rows written by files
 *   in another order get other numbers, and nothing in the database names a
 *   row by its ID (references are by Type). The key keeps every ID unique; no
 *   "IDs run 0..n-1" check is made, as the export's own IDs already have gaps
 *   (Units: 148 rows, IDs 0-161).
 * - A changed row's new `ID` is written as {@link RENUMBERED}: a game row the
 *   mod deletes and inserts again gets a new number, which the game sees, but
 *   the number depends on the rows added before it; its rank is in idOrder.
 */
export function databaseState(db: DatabaseSync, errors: ApplyError[]): DatabaseState {
  const tables: Record<string, TableState> = {};
  const baseTables = new Set(tableNames(db, 'base'));
  const mainTables = new Set(tableNames(db, 'main'));
  for (const table of [...new Set([...baseTables, ...mainTables])].sort()) {
    const state: TableState = {};
    const inBase = baseTables.has(table);
    const inMain = mainTables.has(table);
    const before = inBase ? columnsIn(db, 'base', table) : [];
    const after = inMain ? columnsIn(db, 'main', table) : [];
    if (inBase && !inMain) state.droppedByMod = true;
    if (!inBase && inMain && !/^Language_\w+$/.test(table)) state.createdByMod = true;
    const sameColumns = inBase && inMain && JSON.stringify(before) === JSON.stringify(after);
    if (inBase && inMain && !sameColumns) {
      state.columnsBefore = before;
      state.columnsAfter = after;
    }
    const orderedParent = ORDERED_LISTS.get(table);
    const order = orderedParent ? orderChanges(db, table, orderedParent, inBase, inMain) : undefined;
    if (sameColumns && !order && !differs(db, table, after)) continue;
    const columns = [...new Set([...before, ...after])];
    const beforeRows = inBase ? readRows(db, 'base', table) : [];
    const afterRows = inMain ? readRows(db, 'main', table) : [];
    if (!inMain && beforeRows.length === 0) {
      tables[table] = state;
      continue;
    }
    let { added, removed } = multisetDiff(beforeRows, afterRows, columns);
    if (added.length === 0 && removed.length === 0 && !order && Object.keys(state).length === 0) continue;

    const idTable = inMain && hasIdKey(db, 'main', table);
    // Pair rows by their key (Type; Tag for text; Name for Defines) into "changed".
    const key = ['Type', 'Tag', 'Name'].find((c) => columns.includes(c)) ?? null;
    const changed: NonNullable<TableState['changed']> = [];
    if (key) {
      const once = (rows: Row[]) => {
        const seen = new Map<Value, number>();
        for (const r of rows) seen.set(r[key] ?? null, (seen.get(r[key] ?? null) ?? 0) + 1);
        return seen;
      };
      const a = once(added);
      const r = once(removed);
      const pairedKeys = new Set([...a.keys()].filter((k) => k !== null && a.get(k) === 1 && r.get(k) === 1));
      for (const k of pairedKeys) {
        const was = removed.find((x) => x[key] === k)!;
        const now = added.find((x) => x[key] === k)!;
        const diff: Record<string, [Value, Value]> = {};
        for (const c of columns) {
          if ((was[c] ?? null) === (now[c] ?? null)) continue;
          // A text's ID is not its identity (the game looks texts up by Tag), so a replaced text's new ID is left out.
          if (c === 'ID' && /^Language_\w+$/.test(table)) continue;
          // A game row the mod deletes and inserts again gets a new ID, which the game does see (the ID is the
          // item's index); but its number depends on how many rows were added before it, as an added row's does.
          // So only "renumbered" is kept, and its place among the mod's new IDs is in idOrder.
          diff[c] = c === 'ID' && idTable ? [was[c] ?? null, RENUMBERED] : [was[c] ?? null, now[c] ?? null];
        }
        changed.push({ key: { [key]: k }, columns: diff });
      }
      added = added.filter((x) => !pairedKeys.has(x[key] ?? null));
      removed = removed.filter((x) => !pairedKeys.has(x[key] ?? null));
    }
    const idKey = inMain && hasIdKey(db, 'main', table);
    if (added.length) state.added = sortRows(added.map((x) => compact(x, columns, idKey ? ['ID'] : [])));
    if (removed.length) state.removed = sortRows(removed.map((x) => compact(x, columns)));
    if (changed.length) state.changed = changed.sort((x, y) => (String(x.key[key!]) < String(y.key[key!]) ? -1 : 1));
    if (order) state.order = order;
    if (idKey && columns.includes('Type') && inBase) {
      // Rows with an ID the game did not give them: added ones, and game rows the mod renumbered.
      const sql = `SELECT m.Type FROM main.${quote(table)} m WHERE m.Type IS NOT NULL AND NOT EXISTS (SELECT 1 FROM base.${quote(table)} b WHERE b.Type = m.Type AND b.ID = m.ID) ORDER BY m.ID`;
      const newTypes = (db.prepare(sql).all() as { Type: Value }[]).map((r) => r.Type);
      if (newTypes.length > 1) state.idOrder = newTypes;
    }
    tables[table] = state;
  }
  return canonicalTexts(db, { errors, textKeys: {}, tables });
}

/**
 * Write every text key the mod makes as its English words ({@link textRef}),
 * and every key prefix of them (a CivilopediaTag) as the words of the texts
 * under it, each with the rest of its key ("HEADING_1=History"); and list in
 * `textKeys`, for each of those keys, the places that name it
 * ("Units.Help@UNIT_X"). So a key renamed shows only in `textKeys`; a text
 * changed shows in `tables`; and two keys with the same words swapped between
 * places (Help and Strategy both "Same") show in `textKeys`, where each key's
 * places change. An added text row loses its Tag (its words stand for it).
 * Keys the game has (a replaced text's) stay as they are.
 */
function canonicalTexts(db: DatabaseSync, state: DatabaseState): DatabaseState {
  const made = new Map<string, string>();
  // A key stands for its English words: the other languages' tables (every text written again) start empty
  // here, so each of their tags would look made by the mod, a rewritten game text's too, and read in another language.
  for (const table of tableNames(db, 'main').filter((t) => t === 'Language_en_US')) {
    const inBase = tableNames(db, 'base').includes(table);
    const sql = `SELECT Tag, Text FROM main.${quote(table)}${inBase ? ` WHERE Tag NOT IN (SELECT Tag FROM base.${quote(table)})` : ''}`;
    for (const r of db.prepare(sql).all() as { Tag: string; Text: string }[]) if (!made.has(r.Tag)) made.set(r.Tag, r.Text);
  }
  const tags = [...made.keys()].sort();
  const gameTags = new Set((db.prepare(`SELECT Tag FROM base."Language_en_US"`).all() as { Tag: string }[]).map((r) => r.Tag));
  const places = new Map<string, Set<string>>(tags.map((t) => [t, new Set<string>()]));
  const placed = (key: string, place: string) => {
    if (!places.has(key)) places.set(key, new Set());
    places.get(key)!.add(place);
  };
  const isPrefix = (v: string) => !gameTags.has(v) && !made.has(v) && tags.some((t) => t.startsWith(`${v}_`));
  for (const t of tags) for (const p of tags) if (p !== t && t.startsWith(`${p}_`)) placed(t, `(under ${p})`);
  const word = (v: Value, place?: string): Value => {
    if (typeof v !== 'string' || !v.startsWith('TXT_KEY_')) return v;
    const text = made.get(v);
    if (text !== undefined) {
      if (place) placed(v, place);
      return textRef(text);
    }
    if (isPrefix(v)) {
      if (place) placed(v, place);
      for (const t of tags) if (t.startsWith(`${v}_`)) placed(t, `(under ${v})`);
      return `«texts under a key prefix: ${tags
        .filter((t) => t.startsWith(`${v}_`))
        .map((t) => `${t.slice(v.length + 1)}=${made.get(t)}`)
        .join(' | ')}»`;
    }
    return v;
  };
  const ownerOf = (r: Row): string => {
    const own = r.Type ?? r.Tag ?? r.Name ?? Object.entries(r).find(([k, v]) => k.endsWith('Type') && typeof v === 'string')?.[1];
    return own === undefined || own === null ? '?' : String(own);
  };
  const row = (table: string, r: Row): Row => {
    const owner = ownerOf(r);
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, word(v, `${table}.${k}@${owner}`)]));
  };
  const cell = (x: Value | Row): Value | Row => (x !== null && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, word(v)])) : word(x));
  const tables: Record<string, TableState> = {};
  for (const [name, t] of Object.entries(state.tables)) {
    const next: TableState = { ...t };
    const isText = /^Language_\w+$/.test(name);
    if (t.added) next.added = sortRows(t.added.map((r) => (isText && typeof r.Tag === 'string' && made.has(r.Tag) ? compact(r, Object.keys(r), ['Tag']) : row(name, r))));
    if (t.removed) next.removed = sortRows(t.removed.map((r) => row(name, r)));
    if (t.changed) {
      next.changed = t.changed.map((c) => {
        const owner = ownerOf(c.key);
        return { key: c.key, columns: Object.fromEntries(Object.entries(c.columns).map(([k, [a, b]]) => [k, [word(a), word(b, `${name}.${k}@${owner}`)]])) };
      });
    }
    if (t.order) next.order = Object.fromEntries(Object.entries(t.order).map(([k, list]) => [k, list.map(cell)]));
    if (t.idOrder) next.idOrder = t.idOrder.map((v) => word(v));
    tables[name] = next;
  }
  const textKeys = Object.fromEntries([...places].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, p]) => [k, [...p].sort()]));
  return { errors: state.errors, textKeys, tables };
}

/** Text keys the mod's XML deletes from Language_en_US: the game's texts it replaces. */
export function replacedTexts(files: UpdateFile[]): string[] {
  const tags: string[] = [];
  for (const f of files) {
    if (!f.path.toLowerCase().endsWith('.xml')) continue;
    let root: XmlElement;
    try {
      root = parseXml(f.content);
    } catch {
      continue; // recorded as an error when the file is applied
    }
    for (const t of root.children) if (t.name === 'Language_en_US') for (const op of t.children) if (op.name === 'Delete') for (const [c, v] of op.attrs) if (c === 'Tag') tags.push(v);
  }
  return tags;
}

/** Build the project's mod, run it on a fresh real database, and return the resulting state. */
export function projectDatabaseState(project: ModProject): DatabaseState {
  const files = modUpdateFiles(project);
  const db = freshRealDb(replacedTexts(files));
  // The mods it needs run first, as the game loads them (support/otherMod.ts): in the base too, so the
  // state shows this mod's own effect.
  for (const schema of ['main', 'base']) db.exec(neededModsSchema(project, schema));
  try {
    const errors = applyUpdateFiles(db, files);
    return databaseState(db, errors);
  } finally {
    db.close();
  }
}
