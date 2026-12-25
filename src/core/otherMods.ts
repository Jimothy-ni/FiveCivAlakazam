/**
 * Settings another mod adds: a mod built on another can write the columns and tables that mod adds to the game's database. 5CAM learns them by reading the
 * other mod's own database files (the SQL and XML its `.modinfo` runs as UpdateDatabase): `ALTER TABLE … ADD COLUMN`,
 * `CREATE TABLE`, and an XML `<Table>` definition, with each column's type and starting value where the file says them.
 * What it learns is kept in the project, on the rule naming that mod (`ModRelationship.learned`), so the project opens
 * and exports without the other mod's files.
 *
 * The one model: a column another mod adds to a game table is a column of the item's row like any other (its value is
 * in the item's `columns`, or a civilization's leader's or ability's), and a table another mod adds that hangs on an
 * item (a column naming the item's game name) is a list of the item (its rows in `lists`). The game's own generators
 * write only the game's columns (managedColumns.ts `writableExtraColumns`); the rest is written here, in a file of its
 * own after the item's, so the item's own rows stand even if the other mod changes (a column it drops stops that file
 * only). Validation (validate/shared.ts, validate/otherMods.ts) refuses a column no named mod adds, one from a mod this
 * mod cannot be used with, and a value of the wrong type, and warns for one from a mod it only loads after. Rows of a
 * table another mod makes that hangs on no item are an item of their own (types.ts OtherModListComponent).
 *
 * Which mods may give settings. A missing column fails its statement when SQLite compiles it ("no such column"; an
 * XML GameData column the table lacks drops the whole file), and no WHERE can guard that, so a mod
 * writing another's columns should not run without it. A `<Dependencies>` entry makes the game's Mods screen refuse to
 * turn the mod on without the other (UI/FrontEnd/Modding/InstalledPanel.lua 308-327: Modding.CanEnableMod's status 3
 * disables Enable with TXT_KEY_MODDING_MOD_MISSING_DEPENDENCIES, "Mod is missing required dependencies",
 * CIV5ModdingText.xml 554-555). That the game also runs a dependency's files first is not shown by any game file 5CAM
 * can read: the program orders the mods (its strings name GetEnabledModsByActivationOrder and a ModRelationships table
 * of RelModId, MinVersion, MaxVersion); not tried in a game (G515).
 *
 * 5CAM offers both "Needs it", which keeps the mod from running without the other, and "Loads after
 * it" with a warning, its lists made as empty stand-ins first and its columns last in the item's own file (game test
 * G517). The game's own default MaxVersion is 2147483647 (the program's ModRelationships table); 5CAM writes 999, as
 * the game's own ModBuddy does, which no mod's version is likely to reach.
 *
 * Browser-safe: pure text parsing; the Electron main process reads the files (main/otherModFiles.ts).
 */

import { readableText } from './gameText';
import { HIGHEST_VERSION } from './modinfo';
import { gameTables } from './gameTables.generated';
import { cleanGuid } from './schema/packages';
import { asciiLower } from './vendor/modules/ts-utils';
import type { ColumnValue, ModComponent, ModProject, ModRelationship } from './types';

/** What a column of another mod holds, as its declared type says: a whole number, any number, Yes/No, words, or any (no type given). */
export type OtherModKind = 'whole' | 'number' | 'flag' | 'text' | 'any';

/** One column another mod adds: to a game table (`ALTER TABLE … ADD COLUMN`), or one of a table it makes. */
export interface OtherModColumn {
  column: string;
  kind: OtherModKind;
  /** Its starting value as the other mod's file declares it (DEFAULT), when it gives one; null for NULL. */
  default?: string | number | null;
  /** The game table whose game names it holds (`REFERENCES Units(Type)`, XML `reference="Units(Type)"`), when it says. */
  reference?: string;
  /**
   * The column of `reference` it holds, when the file names one (`Type` in `Units(Type)`, `ID` in `Units(ID)`). Absent:
   * the file names none, so the table's key is meant (a game table's ID), read as ID for a whole-number column and as
   * the game name otherwise (otherModItems.ts `linkColumnOf`).
   */
  referenceColumn?: string;
  /** A column of a table the mod makes that must be given a value (NOT NULL with no DEFAULT, or DEFAULT NULL): a row without it fails. */
  required?: boolean;
  /** NOT NULL: a value given as nothing (null) fails, even where a starting value would fill a column left out. */
  notNull?: boolean;
  /** UNIQUE, or a PRIMARY KEY that is not the row number: two rows with the same value fail. */
  unique?: boolean;
}

/** A column another mod adds to one of the game's tables. */
export interface OtherModAddedColumn extends OtherModColumn {
  table: string;
}

/**
 * A table another mod makes, with its columns (an ID the database numbers itself is left out: no one sets it).
 * `ifNotExists`: made with CREATE TABLE IF NOT EXISTS, so that several mods can share it: another mod loaded earlier may have made it first, with other columns.
 */
export interface OtherModTable {
  table: string;
  columns: OtherModColumn[];
  ifNotExists?: boolean;
  /** Sets of columns no two rows may share (a table's UNIQUE (A, B) or PRIMARY KEY (A, B)), each as its columns. */
  keys?: string[][];
  /**
   * What 5CAM read of the table but does not check or write, in words (a CHECK rule, a column under a name 5CAM does
   * not write, a FOREIGN KEY): a row 5CAM accepts may still be refused by the game.
   */
  unsupported?: string[];
  /** Columns that must be filled in that 5CAM cannot write (a name it does not write): no row of it can be added. */
  unwritable?: string[];
}

/**
 * What 5CAM learned of another mod from its database files: kept on the rule naming it ({@link ModRelationship}
 * `learned`). `version` is the version its `.modinfo` gave when it was read; `unread` the files it runs that 5CAM could
 * not read (missing, too large, not plain text), whose additions are not known; `unclear` the statements that change
 * the database's shape in a way 5CAM does not follow (a table made from a query, a game list dropped or renamed), and
 * the first statement of a file the game may refuse, each as "<file>: <statement start>", so the mod is said to be not
 * fully read.
 */
export interface OtherModSchema {
  version: number | null;
  columns: OtherModAddedColumn[];
  tables: OtherModTable[];
  unread: string[];
  unclear?: string[];
}

/** Every key a saved `learned` may hold, and each column's: a key outside these is one a newer 5CAM wrote (migrate.ts). */
const OTHER_MOD_KEYS: ReadonlySet<string> = new Set(['version', 'columns', 'tables', 'unread', 'unclear']);
const OTHER_MOD_COLUMN_KEYS: ReadonlySet<string> = new Set(['table', 'column', 'kind', 'default', 'reference', 'referenceColumn', 'required', 'notNull', 'unique']);
const OTHER_MOD_TABLE_KEYS: ReadonlySet<string> = new Set(['table', 'columns', 'ifNotExists', 'keys', 'unsupported', 'unwritable']);
const OTHER_MOD_KINDS: readonly OtherModKind[] = ['whole', 'number', 'flag', 'text', 'any'];

export { OTHER_MOD_TABLE_KINDS } from './otherModKinds';

/** A name the game's database can hold as a plain identifier: the only names 5CAM learns and writes. */
const PLAIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The most text read of one mod in all (characters): past it, files count as unread, so reading stays bounded. */
export const OTHER_MOD_PARSE_LIMIT = 96 * 1024 * 1024;

/**
 * The most columns read of one table: SQLite, which the game's database is, takes no more. The rest of the limits stand
 * far past what a mod holds, so a file made to be endless ends in a plain "not fully read" instead.
 */
export const OTHER_MOD_TABLE_COLUMNS = 2_000;
/** The most tables, and columns in all, learned of one mod. */
export const OTHER_MOD_TABLES = 2_000;
const OTHER_MOD_COLUMNS = 20_000;
/** The longest statement changing a table that is read, in characters, and the longest starting value. */
const STATEMENT_LIMIT = 1024 * 1024;
const DEFAULT_LIMIT = 1_000;
/** The most notes and rules on values taken once kept of one table. */
const TABLE_NOTES = 20;
const TABLE_KEYS = 100;

/** Whether a table is one of the game's own (the all-DLC database's 367 tables, gameTables.generated.ts), in any case. */
export function isGameTable(table: string): boolean {
  return gameTableName(table) !== undefined;
}

/** Whether two names of a table or column are one: SQLite reads names in any case (`units` is `Units`). */
export function sameName(a: string | undefined, b: string | undefined): boolean {
  return a !== undefined && b !== undefined && a.toLowerCase() === b.toLowerCase();
}

/**
 * The key a record of the project (an item's columns, a line of a list, the lists themselves) holds a column or table
 * of another mod under: as that mod spells it, else in any case, as SQLite reads it. A newer version of the mod may
 * spell a name another way than the one the value was set under. The one look-up for the generator, validation and the
 * editor, so what a check passes is what is written and shown.
 */
export function storedKey(values: object | undefined, name: string): string | undefined {
  if (!values) return undefined;
  return Object.hasOwn(values, name) ? name : Object.keys(values).find((k) => sameName(k, name));
}

/** The value a record holds for a column or table of another mod, its name in any case ({@link storedKey}). */
export function storedValue<T>(values: Record<string, T> | undefined, name: string): T | undefined {
  const key = storedKey(values, name);
  return key === undefined ? undefined : values![key];
}

/** The record with a column or table of another mod set to `value` (undefined: taken out), under this spelling alone. */
export function withStored<T>(values: Partial<Record<string, T>> | undefined, name: string, value: T | undefined): Record<string, T> {
  const next = Object.fromEntries(Object.entries(values ?? {}).filter(([k]) => k === name || !sameName(k, name))) as Record<string, T>;
  if (value === undefined) delete next[name];
  else next[name] = value;
  return next;
}

let GAME_TABLES_BY_LOWER: Map<string, string> | undefined;
/** The game's own spelling of one of its tables, named in any case, or undefined for a table the game does not have. */
function gameTableName(table: string): string | undefined {
  if (Object.hasOwn(gameTables, table)) return table;
  GAME_TABLES_BY_LOWER ??= new Map(Object.keys(gameTables).map((t) => [t.toLowerCase(), t]));
  return GAME_TABLES_BY_LOWER.get(table.toLowerCase());
}

/* ------------------------------------------------------------------ reading */

/** The kind of a column from its declared type, by SQLite's own rules of affinity (INT anywhere: a whole number, …). */
function kindOfDeclaredType(type: string): OtherModKind {
  const t = type.toUpperCase();
  if (!t.trim()) return 'any';
  if (/BOOL/.test(t)) return 'flag';
  if (/INT/.test(t)) return 'whole';
  if (/CHAR|CLOB|TEXT/.test(t)) return 'text';
  if (/REAL|FLOA|DOUB|NUMERIC|DECIMAL/.test(t)) return 'number';
  return 'any';
}

/**
 * A declared starting value as stored: a number or words; undefined when it gives none 5CAM can show (NULL, the
 * clock's CURRENT_TIME/DATE/TIMESTAMP, an expression).
 */
function defaultValue(raw: string, kind: OtherModKind): string | number | undefined {
  const v = raw.trim();
  if (v.length > DEFAULT_LIMIT || isNullDefault(v) || /^current_(time|date|timestamp)$/i.test(v)) return undefined;
  if (/^true$/i.test(v)) return 1;
  if (/^false$/i.test(v)) return 0;
  // Only the quote that delimits it is doubled inside ('a""b' holds two double quotes).
  const single = /^'((?:[^']|'')*)'$/.exec(v);
  const double = single ? null : /^"((?:[^"]|"")*)"$/.exec(v);
  const quoted = single ?? double;
  const words = single ? single[1]!.replace(/''/g, "'") : double ? double[1]!.replace(/""/g, '"') : v;
  // A number as SQLite reads one (exponents too, 1e3); in quotes, a number only where the column's type makes it one
  // (an untyped column keeps '5' as words, as SQLite does).
  if (DECIMAL.test(words) && kind !== 'text' && !(quoted && kind === 'any')) return finite(Number(words));
  if (!quoted && /^[-+]?0x[0-9a-f]+$/i.test(words) && kind !== 'text') return finite(Number.parseInt(words.replace(/^\+/, ''), 16) || 0);
  // A whole number in a column of words is kept as its words.
  if (quoted || (kind === 'text' && /^\d+$/.test(words)) || ((kind === 'text' || kind === 'any') && PLAIN_NAME.test(words))) return words;
  return undefined;
}

/**
 * A number too large for JavaScript (`9e999`) is Infinity, which a project file cannot hold: every save would be refused
 * for it. Such a starting value is one 5CAM does not read.
 */
const finite = (n: number): number | undefined => (Number.isFinite(n) ? n : undefined);

/** A decimal number as SQLite reads one: digits, a point, an exponent (no hexadecimal, no spaces). */
const DECIMAL = /^[-+]?(\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?$/i;

/** Whether a DEFAULT is NULL (`NULL`, `(NULL)`): no starting value at all. */
function isNullDefault(raw: string): boolean {
  return /^\(*\s*null\s*\)*$/i.test(raw.trim());
}

/**
 * The text with every quoted part ('…', "…", `…`, […]) blanked to spaces, the same length: a constraint word inside
 * a quoted starting value ('REFERENCES Buildings', 'PRIMARY KEY') is no constraint.
 */
function blankQuotes(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      let end = text.indexOf(close, i + 1);
      // A doubled quote inside is part of the quoted text.
      while (end >= 0 && close !== ']' && text[end + 1] === close) end = text.indexOf(close, end + 2);
      if (end < 0) end = text.length - 1;
      out += ch + ' '.repeat(Math.max(0, end - i - 1)) + (end > i ? text[end]! : '');
      i = end;
    } else out += ch;
  }
  return out;
}

/** A declared type without what stands in brackets (`VARCHAR(20)`), found with indexOf: linear when none is closed. */
function withoutBrackets(type: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const open = type.indexOf('(', at);
    const close = open < 0 ? -1 : type.indexOf(')', open);
    if (close < 0) return out + type.slice(at);
    out += type.slice(at, open);
    at = close + 1;
  }
}

/** An identifier as written ('Name', "Name", `Name`, [Name] or bare), or undefined when it is not a plain one. */
function identifier(raw: string): string | undefined {
  const m = /^(?:'([^']*)'|"([^"]*)"|`([^`]*)`|\[([^\]]*)\]|([A-Za-z_][A-Za-z0-9_]*))$/.exec(raw.trim());
  const name = m ? (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5])! : undefined;
  return name && PLAIN_NAME.test(name) ? name : undefined;
}
const NAME = String.raw`('[^']*'|"[^"]*"|\x60[^\x60]*\x60|\[[^\]]*\]|[A-Za-z_][A-Za-z0-9_]*)`;
// Made once: a file can hold a million statements.
const NAME_FIRST = new RegExp(String.raw`^\s*${NAME}`);
const NAME_AND_REST = new RegExp(String.raw`^\s*${NAME}([\s\S]*)$`);
/** A rule of a whole table, with the name it may have been given. */
const TABLE_RULE = new RegExp(String.raw`^\s*(?:CONSTRAINT\s+${NAME}\s*)?(?<rule>PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK)\b\s*(?:\((?<columns>[^)]*)\))?`, 'i');
const REFERENCES = new RegExp(String.raw`^REFERENCES\s+${NAME}\s*(?:\(\s*${NAME}\s*\))?`, 'i');
const ALTER_TABLE = new RegExp(String.raw`^ALTER\s+TABLE\s+${NAME}\s+([\s\S]+)$`, 'i');
const RENAME_TO = new RegExp(String.raw`^RENAME\s+TO\s+${NAME}\s*$`, 'i');
const RENAME_COLUMN = new RegExp(String.raw`^RENAME\s+(?:COLUMN\s+)?${NAME}\s+TO\s+${NAME}\s*$`, 'i');
const DROP_COLUMN = new RegExp(String.raw`^DROP\s+(?:COLUMN\s+)?${NAME}\s*$`, 'i');
const DROP_TABLE = new RegExp(String.raw`^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?${NAME}\s*$`, 'i');
const UNIQUE_INDEX = new RegExp(String.raw`^CREATE\s+UNIQUE\s+INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}\s+ON\s+${NAME}\s*\(([\s\S]*)\)([^)]*)$`, 'i');
const CREATE_AS = new RegExp(String.raw`^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}\s+AS\b`, 'i');
const CREATE_TABLE = new RegExp(String.raw`^CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\s+(IF\s+NOT\s+EXISTS\s+)?${NAME}\s*\(([\s\S]*)\)[^)]*$`, 'i');

/**
 * How every statement the game's database knows begins. It is SQLite 3.7.17 (its version stands in
 * CivilizationV_DX11.exe), older than WITH and VALUES as statements. "END" closes a trigger, whose own statements are
 * told apart at their semicolons too.
 */
const SQL_START = /^(?:ALTER\s+TABLE|ANALYZE|ATTACH|BEGIN|COMMIT|CREATE\s+(?:(?:TEMP|TEMPORARY)\s+)?(?:TABLE|VIEW|TRIGGER)|CREATE\s+(?:UNIQUE\s+)?INDEX|CREATE\s+VIRTUAL\s+TABLE|DELETE\s+FROM|DETACH|DROP\s+(?:TABLE|VIEW|TRIGGER|INDEX)|END|EXPLAIN|INSERT\s+(?:INTO|OR)|PRAGMA|REINDEX|RELEASE|REPLACE\s+INTO|ROLLBACK|SAVEPOINT|SELECT|UPDATE|VACUUM)\b/i;

/**
 * The statements of an SQL file, without comments, split at semicolons outside quotes and brackets: one pass, each
 * quote's end found with indexOf (linear, even when a quote or comment is never closed). One at a time, so a file of
 * millions is never held as a list. Returns whether the file ends inside a quote.
 */
function* eachStatement(sql: string): Generator<string, boolean> {
  let inQuote = false;
  let current: string[] = [];
  let start = 0;
  const flush = (to: number) => {
    if (to > start) current.push(sql.slice(start, to));
  };
  for (let i = 0; i < sql.length; i++) {
    const ch = sql.charCodeAt(i);
    // ' " ` [
    if (ch === 39 || ch === 34 || ch === 96 || ch === 91) {
      const end = sql.indexOf(ch === 91 ? ']' : sql[i]!, i + 1);
      inQuote = end < 0;
      i = end < 0 ? sql.length : end;
    } else if (ch === 45 && sql.charCodeAt(i + 1) === 45) {
      flush(i);
      const end = sql.indexOf('\n', i);
      i = end < 0 ? sql.length : end;
      start = i;
    } else if (ch === 47 && sql.charCodeAt(i + 1) === 42) {
      flush(i);
      current.push(' ');
      const end = sql.indexOf('*/', i + 2);
      i = end < 0 ? sql.length : end + 1;
      start = i + 1;
    } else if (ch === 59) {
      flush(i);
      const statement = current.join('').trim();
      if (statement) yield statement;
      current = [];
      start = i + 1;
    }
  }
  flush(sql.length);
  const last = current.join('').trim();
  if (last) yield last;
  return inQuote;
}

/** Split at commas outside quotes and brackets (a table's column list); undefined for more than `most` parts. */
function splitCommas(text: string, most: number): string[] | undefined {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const end = text.indexOf(ch === '[' ? ']' : ch, i + 1);
      i = end < 0 ? text.length : end;
    } else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      if (parts.length + 1 >= most) return undefined;
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** A column definition's name as written, plain or not (for a note naming a column 5CAM does not write). */
function writtenName(def: string): string {
  const m = NAME_FIRST.exec(def);
  return m ? m[1]! : def.trim().split(/\s+/)[0] ?? '';
}

/**
 * A column definition: its name, its type (until the first constraint), its DEFAULT, REFERENCES, NOT NULL, UNIQUE and
 * PRIMARY KEY; `unsupported` what 5CAM does not check or read of it (CHECK, a generated column, a starting value worked
 * out from others, a UNIQUE that ignores capitals); `collated` whether it compares words its own way. Undefined when its name
 * is not a plain one (`"Required Value"`): 5CAM does not write it.
 */
function columnFromDefinition(def: string): (OtherModColumn & { intKey: boolean; integer: boolean; collated?: boolean; unsupported?: string }) | undefined {
  const m = NAME_AND_REST.exec(def);
  if (!m) return undefined;
  const column = identifier(m[1]!);
  if (!column) return undefined;
  const rest = m[2]!;
  // Constraints are looked for outside quotes only; their values are read from the text as written, at the same place.
  const bare = blankQuotes(rest);
  const typeEnd = /\b(?:PRIMARY|NOT|NULL|UNIQUE|CHECK|DEFAULT|COLLATE|REFERENCES|CONSTRAINT|GENERATED|AS)\b/i.exec(bare)?.index ?? rest.length;
  const type = rest.slice(0, typeEnd);
  const kind = kindOfDeclaredType(withoutBrackets(type));
  const integer = /^\s*INTEGER\s*$/i.test(type);
  const primary = /\bPRIMARY\s+KEY\b/i.test(bare);
  const out: OtherModColumn & { intKey: boolean; integer: boolean; collated?: boolean; unsupported?: string } = { column, kind, integer, intKey: primary && integer };
  // DEFAULT 5, DEFAULT(5), DEFAULT '…', DEFAULT -1, DEFAULT 1e3.
  const at = /\bDEFAULT\b/i.exec(bare);
  const dflt = at ? /^DEFAULT\s*('(?:[^']|'')*'|"(?:[^"]|"")*"|\(([^)]*)\)|[^\s,()]+)/i.exec(rest.slice(at.index)) : null;
  if (dflt) {
    const value = defaultValue(dflt[2] ?? dflt[1]!, kind);
    if (value !== undefined) out.default = value;
  }
  const refAt = /\bREFERENCES\b/i.exec(bare);
  const ref = refAt ? REFERENCES.exec(rest.slice(refAt.index)) : null;
  const refTable = ref ? identifier(ref[1]!) : undefined;
  if (refTable) {
    out.reference = refTable;
    const refColumn = ref![2] ? identifier(ref![2]) : undefined;
    if (refColumn) out.referenceColumn = refColumn;
  }
  const notNull = /\bNOT\s+NULL\b/i.test(bare);
  if (notNull) out.notNull = true;
  // A starting value of NULL is none: NOT NULL DEFAULT NULL must be given a value as surely as NOT NULL alone.
  if (notNull && (!dflt || isNullDefault(dflt[2] ?? dflt[1]!))) out.required = true;
  if ((primary && !integer) || /\bUNIQUE\b/i.test(bare)) out.unique = true;
  out.collated = COLLATED.test(bare);
  const unsupported = [
    /\bCHECK\b/i.test(bare) && 'a CHECK rule',
    /\b(GENERATED|AS)\b/i.test(bare) && 'a computed value',
    at && out.default === undefined && !(dflt && isNullDefault(dflt[2] ?? dflt[1]!)) && 'a starting value 5CAM does not read',
    out.unique && out.collated && LOOSE_KEY,
  ].filter(Boolean);
  if (unsupported.length) out.unsupported = `${column}: ${unsupported.join(' and ')}`;
  return out;
}

/** A name as a file writes it, without its quotes ("Required Value"). */
export const spokenName = (written: string): string => written.replace(/^["'`[](.*)["'`\]]$/s, '$1');

/** What is said of a column whose name 5CAM does not write: one that must be filled in stops every row of its table. */
const unwritableColumn = (name: string, required: boolean) => `the setting “${spokenName(name)}”, whose name has spaces or signs 5CAM cannot write${required ? ', and which every entry needs' : ''}`;

/** A column or key that compares words its own way (NOCASE: 'a' and 'A' are one), not letter for letter. */
const COLLATED = /\bCOLLATE\b(?!\s*["'`[]?BINARY\b)/i;
const LOOSE_KEY = 'a value taken once whatever its capitals or spaces';

const strip = <T extends { intKey: boolean; integer: boolean; collated?: boolean; unsupported?: string }>(c: T): Omit<T, 'intKey' | 'integer' | 'collated' | 'unsupported'> => {
  const { intKey: _k, integer: _i, collated: _c, unsupported: _u, ...rest } = c;
  void _k;
  void _i;
  void _c;
  void _u;
  return rest;
};

/** One change to the database's shape, in file order. */
type SchemaOp =
  | { op: 'create'; table: string; columns: OtherModColumn[]; ifNotExists: boolean; keys?: string[][]; unsupported?: string[]; unwritable?: string[] }
  | { op: 'add'; table: string; column: OtherModColumn }
  | { op: 'dropTable'; table: string }
  | { op: 'renameTable'; table: string; to: string }
  | { op: 'renameColumn'; table: string; column: string; to: string }
  | { op: 'dropColumn'; table: string; column: string }
  | { op: 'createAs'; table: string; text: string }
  | { op: 'uniqueIndex'; table: string; columns: string[] | undefined; text: string }
  | { op: 'unclear'; text: string };

/** How a statement begins, on one line. */
const startOf = (s: string): string => s.slice(0, 1_000).replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, 80);

/** The shape changes of one SQL statement (none for a statement that changes rows only). */
function statementOps(s: string): SchemaOp[] {
  if (!/^(?:ALTER|CREATE|DROP)\b/i.test(s)) return [];
  const start = () => startOf(s);
  const unclear = (): SchemaOp[] => [{ op: 'unclear', text: start() }];
  // Rows can be written from a query of any length; a change to a table is a few lines.
  if (s.length > STATEMENT_LIMIT) return /^(?:ALTER\s+TABLE|DROP\s+TABLE|CREATE\s+(?:TABLE|UNIQUE\s+INDEX))\b/i.test(s) ? unclear() : [];
  const alter = ALTER_TABLE.exec(s);
  if (alter) {
    const table = identifier(alter[1]!);
    const rest = alter[2]!;
    if (!table) return unclear();
    const rename = RENAME_TO.exec(rest);
    if (rename) return identifier(rename[1]!) ? [{ op: 'renameTable', table, to: identifier(rename[1]!)! }] : unclear();
    const renameCol = RENAME_COLUMN.exec(rest);
    if (renameCol) {
      const [from, to] = [identifier(renameCol[1]!), identifier(renameCol[2]!)];
      return from && to ? [{ op: 'renameColumn', table, column: from, to }] : unclear();
    }
    const drop = DROP_COLUMN.exec(rest);
    if (drop) return identifier(drop[1]!) ? [{ op: 'dropColumn', table, column: identifier(drop[1]!)! }] : unclear();
    const add = /^ADD\s+(?:COLUMN\s+)?([\s\S]+)$/i.exec(rest);
    const col = add ? columnFromDefinition(add[1]!) : undefined;
    if (!col) return unclear();
    return [{ op: 'add', table, column: strip(col) }, ...(col.unsupported ? [{ op: 'unclear' as const, text: `${table}.${col.unsupported} 5CAM does not check` }] : [])];
  }
  const dropTable = DROP_TABLE.exec(s);
  if (dropTable) return identifier(dropTable[1]!) ? [{ op: 'dropTable', table: identifier(dropTable[1]!)! }] : unclear();
  // CREATE UNIQUE INDEX … ON Table (A, B): no two rows share those values, as with UNIQUE (A, B) in the table itself.
  // `columns` only when it is that plain: an index of some rows (WHERE), of a worked-out value or with its own way of
  // comparing words is said as not checked.
  if (/^CREATE\s+UNIQUE\s+INDEX\b/i.test(s)) {
    const index = UNIQUE_INDEX.exec(s);
    const on = index ? identifier(index[2]!) : undefined;
    if (!index || !on) return unclear();
    const cols = (splitCommas(index[3]!, OTHER_MOD_TABLE_COLUMNS) ?? ['']).map((k) => identifier(k.replace(/\b(ASC|DESC|COLLATE\s+BINARY)\b/gi, '')));
    const plain = !index[4]!.trim() && cols.every((k) => k !== undefined);
    return [{ op: 'uniqueIndex', table: on, columns: plain ? (cols as string[]) : undefined, text: start() }];
  }
  if (!/^CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\b/i.test(s)) return [];
  // A TEMP table lasts only while the files run: no other mod sees it.
  if (/^CREATE\s+TEMP/i.test(s)) return [];
  // A table made from a query: its columns are not known; mods use it as a scratch copy and drop it again (learnOtherMod).
  const asQuery = CREATE_AS.exec(s);
  if (asQuery) {
    const t = identifier(asQuery[1]!);
    return t ? [{ op: 'createAs', table: t, text: start() }] : unclear();
  }
  const create = CREATE_TABLE.exec(s);
  const table = create ? identifier(create[2]!) : undefined;
  // A table made from a query (CREATE TABLE … AS SELECT) or under a name 5CAM does not write: its columns are not known.
  if (!create || !table) return unclear();
  const defs: NonNullable<ReturnType<typeof columnFromDefinition>>[] = [];
  const keys: { cols: string[]; primary: boolean; collated: boolean }[] = [];
  const unsupported: string[] = [];
  const unwritable: string[] = [];
  // Its columns and its rules; a table of more columns than SQLite takes is one the game refuses.
  const parts = splitCommas(create[3]!, 2 * OTHER_MOD_TABLE_COLUMNS);
  if (!parts) return unclear();
  for (const def of parts) {
    if (!def.trim()) continue;
    const constraint = TABLE_RULE.exec(def);
    if (constraint) {
      // PRIMARY KEY (A, B) or UNIQUE (A, B) as a table constraint: no two rows share those values.
      if (/^(PRIMARY|UNIQUE)/i.test(constraint.groups!.rule!) && constraint.groups!.columns) {
        keys.push({ cols: constraint.groups!.columns.split(',').map((k) => identifier(k.replace(/\b(ASC|DESC|COLLATE\s+\w+)\b/gi, '')) ?? k.trim()), primary: /^PRIMARY/i.test(constraint.groups!.rule!), collated: COLLATED.test(constraint.groups!.columns) });
      }
      else unsupported.push(`${/^CHECK/i.test(constraint.groups!.rule!) ? 'a CHECK rule' : 'a FOREIGN KEY'} (${def.trim().replace(/\s+/g, ' ').slice(0, 60)})`);
      continue;
    }
    const col = columnFromDefinition(def);
    if (col) {
      defs.push(col);
      if (col.unsupported) unsupported.push(col.unsupported);
      continue;
    }
    // A column under a name 5CAM does not write ("Required Value"): said, and one that must be filled in stops every row.
    const name = writtenName(def);
    const bare = blankQuotes(def);
    const required = /\bNOT\s+NULL\b/i.test(bare) && !/\bDEFAULT\b/i.test(bare) && !/\bPRIMARY\s+KEY\b/i.test(bare);
    unsupported.push(unwritableColumn(name, required));
    if (required) unwritable.push(name);
  }
  if (defs.length > OTHER_MOD_TABLE_COLUMNS) return unclear();
  // The first of a name counts, as in the table.
  const byName = new Map<string, (typeof defs)[number]>();
  for (const d of defs) if (!byName.has(d.column.toLowerCase())) byName.set(d.column.toLowerCase(), d);
  const named = (k: string) => byName.get(k.toLowerCase());
  // PRIMARY KEY (ID) as a table constraint: an INTEGER column named alone there is the row number too.
  const rowNumber = keys.find((k) => k.primary && k.cols.length === 1 && !!named(k.cols[0]!)?.integer);
  const rowNumberColumn = rowNumber ? named(rowNumber.cols[0]!) : undefined;
  // The row number the database gives itself (INTEGER PRIMARY KEY) is set by no one.
  const columns = defs.filter((d) => !d.intKey && d !== rowNumberColumn).map(strip);
  const settable = new Map<string, OtherModColumn>();
  for (const c of columns) if (!settable.has(c.column.toLowerCase())) settable.set(c.column.toLowerCase(), c);
  // A key of one column is that column's own; one naming the row number or a column 5CAM does not write is not checked.
  const tableKeys: string[][] = [];
  for (const k of keys) {
    if (k === rowNumber || k.cols.some((x) => named(x)?.intKey || (rowNumberColumn && sameName(x, rowNumberColumn.column)))) continue;
    const cols = k.cols.map((x) => settable.get(x.toLowerCase())?.column);
    if (cols.some((x) => !x)) {
      unsupported.push(`a rule that no two entries may share the same ${k.cols.join(', ')}`);
      continue;
    }
    if (k.collated || k.cols.some((x) => named(x)?.collated)) unsupported.push(`${cols.join(', ')}: ${LOOSE_KEY}`);
    if (cols.length === 1) settable.get(cols[0]!.toLowerCase())!.unique = true;
    else tableKeys.push(cols as string[]);
  }
  return [{ op: 'create', table, columns, ifNotExists: !!create[1], ...(tableKeys.length ? { keys: tableKeys } : {}), ...(unsupported.length ? { unsupported } : {}), ...(unwritable.length ? { unwritable } : {}) }];
}

/**
 * The shape changes of one SQL file, in its order, one at a time. The game stops a file at the first statement it
 * refuses (generate/otherMods.ts), so one that begins like none it knows (INSRT INTO …), and a quote never closed, which
 * takes the rest of the file into it, are `unclear`: what the file adds after them may not be there.
 */
function* sqlSchemaOps(sql: string): Generator<SchemaOp> {
  const statements = eachStatement(sql);
  let refused = false;
  let last = '';
  for (;;) {
    const next = statements.next();
    if (next.done) {
      if (next.value && !refused) yield { op: 'unclear', text: `${startOf(last)} (a quote in it is never closed)` };
      return;
    }
    last = next.value;
    if (!refused && !SQL_START.test(last)) {
      refused = true;
      yield { op: 'unclear', text: `${startOf(last)} (the game may stop reading the file here)` };
    }
    yield* statementOps(last);
  }
}

/** An attribute of an XML tag, or undefined. */
function xmlAttr(attrs: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
  return m ? (m[1] ?? m[2] ?? '').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : undefined;
}

/**
 * The `<Table name="…">` definitions of one GameData XML file (the game's XML way to make a table), found by a linear
 * scan with indexOf (comments skipped; a tag or table never closed ends the scan), never by a regular expression over
 * the whole file.
 */
function* xmlSchemaOps(xml: string): Generator<SchemaOp> {
  // Comments and CDATA blanked first, the same length, so nothing inside one is read: a Column commented out inside a
  // Table is no column. One linear pass.
  const lower = lowerInPlace(blankXmlComments(xml));
  let i = 0;
  for (;;) {
    const open = lower.indexOf('<table', i);
    if (open < 0) break;
    const after = lower.charCodeAt(open + 6);
    // <Tables…> or <TableX…> is another tag.
    if (!isTagEnd(after)) {
      i = open + 6;
      continue;
    }
    const tagEnd = lower.indexOf('>', open);
    if (tagEnd < 0) break;
    const attrs = xml.slice(open + 6, tagEnd);
    if (attrs.endsWith('/')) {
      i = tagEnd + 1;
      continue;
    }
    const close = lower.indexOf('</table', tagEnd);
    if (close < 0) break;
    i = close + 7;
    const table = xmlAttr(attrs, 'name');
    if (!table || !PLAIN_NAME.test(table)) continue;
    const body = lower.slice(tagEnd, close);
    const columns: OtherModColumn[] = [];
    const unsupported: string[] = [];
    const unwritable: string[] = [];
    const primaries: OtherModColumn[] = [];
    let j = 0;
    while (columns.length <= OTHER_MOD_TABLE_COLUMNS) {
      const c = body.indexOf('<column', j);
      if (c < 0) break;
      const end = body.indexOf('>', c);
      if (end < 0) break;
      j = end + 1;
      // <Columns…> or <ColumnX…> is another tag.
      if (!isTagEnd(body.charCodeAt(c + 7))) continue;
      const a = xml.slice(tagEnd + c + 7, tagEnd + end);
      const column = xmlAttr(a, 'name');
      if (!column || !PLAIN_NAME.test(column)) {
        if (column) {
          const dflt = xmlAttr(a, 'default');
          const required = /^true$/i.test(xmlAttr(a, 'notnull') ?? '') && (dflt === undefined || isNullDefault(dflt)) && !/^true$/i.test(xmlAttr(a, 'primarykey') ?? '');
          unsupported.push(unwritableColumn(column, required));
          if (required) unwritable.push(column);
        }
        continue;
      }
      const type = xmlAttr(a, 'type') ?? '';
      const primary = /^true$/i.test(xmlAttr(a, 'primarykey') ?? '');
      if (primary && (/^true$/i.test(xmlAttr(a, 'autoincrement') ?? '') || /^integer$/i.test(type.trim()))) continue;
      const kind = kindOfDeclaredType(type);
      const col: OtherModColumn = { column, kind };
      const dflt = xmlAttr(a, 'default');
      const nullDefault = dflt !== undefined && isNullDefault(dflt);
      if (dflt !== undefined && !nullDefault) {
        const value = defaultValue(kind === 'text' ? `'${dflt.replace(/'/g, "''")}'` : dflt, kind);
        if (value !== undefined) col.default = value;
      }
      const ref = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\))?/.exec(xmlAttr(a, 'reference') ?? '');
      if (ref) {
        col.reference = ref[1]!;
        if (ref[2]) col.referenceColumn = ref[2];
      }
      if (/^true$/i.test(xmlAttr(a, 'notnull') ?? '')) {
        col.notNull = true;
        if (dflt === undefined || nullDefault) col.required = true;
      }
      if (/^true$/i.test(xmlAttr(a, 'unique') ?? '')) col.unique = true;
      if (primary) primaries.push(col);
      columns.push(col);
    }
    // A table of more columns than SQLite takes is one the game refuses.
    if (columns.length > OTHER_MOD_TABLE_COLUMNS) {
      yield { op: 'unclear', text: `its list “${table}” has more than ${OTHER_MOD_TABLE_COLUMNS} settings, more than the game takes` };
      continue;
    }
    // primarykey on one column: its values are unique; on several, the set of them is (a key of the table).
    if (primaries.length === 1) primaries[0]!.unique = true;
    const keys = primaries.length > 1 ? [primaries.map((c) => c.column)] : [];
    yield { op: 'create', table, columns, ifNotExists: false, ...(keys.length ? { keys } : {}), ...(unsupported.length ? { unsupported } : {}), ...(unwritable.length ? { unwritable } : {}) };
  }
}

/**
 * The text in small letters, every character at the place it had, so a place found in it is that place in the text as
 * written. `toLowerCase` makes two characters of "İ" (of no other letter), which would shift all that follows: a text
 * holding one has only A to Z lowered. The rest take the built-in, many times faster on a large file.
 */
function lowerInPlace(text: string): string {
  const lower = text.toLowerCase();
  return lower.length === text.length ? lower : asciiLower(text);
}

/** Whether a character code ends a tag's name (a space, `>` or `/`). */
function isTagEnd(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 62 || code === 47;
}

/** The XML with every comment and CDATA section blanked to spaces, the same length (an unclosed one runs to the end). */
function blankXmlComments(xml: string): string {
  const parts: string[] = [];
  let at = 0;
  // Each looked for again only once passed: a file of many comments and no CDATA is searched through once, not per comment.
  let comment = xml.indexOf('<!--');
  let cdata = xml.indexOf('<![CDATA[');
  for (;;) {
    if (comment >= 0 && comment < at) comment = xml.indexOf('<!--', at);
    if (cdata >= 0 && cdata < at) cdata = xml.indexOf('<![CDATA[', at);
    const start = comment < 0 ? cdata : cdata < 0 ? comment : Math.min(comment, cdata);
    if (start < 0) break;
    const isComment = start === comment;
    const close = xml.indexOf(isComment ? '-->' : ']]>', start + (isComment ? 4 : 9));
    const end = close < 0 ? xml.length : close + 3;
    parts.push(xml.slice(at, start), ' '.repeat(end - start));
    at = end;
  }
  parts.push(xml.slice(at));
  return parts.join('');
}

/**
 * What a mod adds, from its database files in the order its `.modinfo` runs them (`files`: each path with its text,
 * or null when it could not be read), every shape change applied in that order: a table made, a column added (to a
 * table it made, or to one of the game's 367), a table or column dropped or renamed. A column the game already has, or
 * added twice, is kept once; a game table made "if not exists" is the game's; a change 5CAM does not follow is
 * `unclear`. Bounded: past {@link OTHER_MOD_PARSE_LIMIT} characters in all, the rest count as unread.
 */
export function learnOtherMod(version: number | null, files: readonly { path: string; text: string | null }[]): OtherModSchema {
  // Keyed by the name in small letters: SQLite reads `units` as `Units` and `extrathings` as `ExtraThings`.
  // A game table keeps the game's spelling; a table the mod makes, the spelling it was first made with.
  const columns = new Map<string, OtherModAddedColumn>();
  /** The keys in `columns` of each table's. */
  const columnsOf = new Map<string, Set<string>>();
  const tables = new Map<string, LearnedTable>();
  const unread: string[] = [];
  const unclear: string[] = [];
  const scratch = new Map<string, string>();
  const low = (name: string) => name.toLowerCase();
  const colKey = (table: string, column: string) => `${low(table)}.${low(column)}`;
  const forget = (key: string, table: string) => {
    columns.delete(key);
    columnsOf.get(low(table))?.delete(key);
  };
  const keep = (key: string, col: OtherModAddedColumn) => {
    columns.set(key, col);
    const of = columnsOf.get(low(col.table)) ?? new Set();
    columnsOf.set(low(col.table), of.add(key));
  };
  /** Columns of the tables the mod makes, as they stand. */
  let made = 0;
  let over = false;
  /** Whether `more` columns may be added to a table of `has`; else the mod is said to add more than is read. */
  const room = (has: number, more: number): boolean => {
    if (has + more <= OTHER_MOD_TABLE_COLUMNS && columns.size + made + more <= OTHER_MOD_COLUMNS) return true;
    over = true;
    return false;
  };
  let budget = OTHER_MOD_PARSE_LIMIT;
  for (const file of files) {
    if (file.text === null || file.text.length > budget) {
      unread.push(file.path);
      continue;
    }
    budget -= file.text.length;
    const ops = /\.sql$/i.test(file.path) ? sqlSchemaOps(file.text) : xmlSchemaOps(file.text);
    // Kept to the first 20: enough to say the mod is not fully read and where.
    const say = (text: string) => void (unclear.length < 20 && unclear.push(`${file.path}: ${text}`));
    for (const o of ops) {
      switch (o.op) {
        case 'unclear':
          say(o.text);
          break;
        case 'createAs':
          // Said only if it stays: a scratch copy dropped again later changes nothing.
          scratch.set(low(o.table), `${file.path}: ${o.text}`);
          break;
        case 'create': {
          const game = gameTableName(o.table);
          if (game) {
            if (!o.ifNotExists) say(`makes the game’s own list ${game} again`);
            break;
          }
          if (tables.has(low(o.table))) {
            if (!o.ifNotExists) say(`makes ${o.table} a second time`);
            break;
          }
          if (tables.size >= OTHER_MOD_TABLES) {
            over = true;
            break;
          }
          if (!room(0, o.columns.length)) break;
          // What 5CAM does not check or write of it is said with the mod too, so the mod reads as not fully read.
          for (const u of o.unsupported ?? []) say(`${o.table}: ${u}`);
          const t = new LearnedTable(o);
          tables.set(low(o.table), t);
          made += t.size;
          break;
        }
        case 'add': {
          const own = tables.get(low(o.table));
          if (own) {
            if (!own.column(o.column.column) && room(own.size, 1)) {
              own.add(o.column);
              made++;
            }
            break;
          }
          const game = gameTableName(o.table);
          if (game && gameTables[game]!.some((x) => sameName(x, o.column.column))) break;
          const key = colKey(o.table, o.column.column);
          if (!columns.has(key) && room(columnsOf.get(low(o.table))?.size ?? 0, 1)) keep(key, { table: game ?? o.table, ...o.column });
          break;
        }
        case 'uniqueIndex': {
          const own = tables.get(low(o.table));
          const cols = o.columns?.map((k) => own?.column(k));
          if (own && cols?.every((k): k is LearnedColumn => k !== undefined)) {
            if (cols.length === 1) cols[0]!.def = { ...cols[0]!.def, unique: true };
            else own.addKey(cols);
          } else {
            say(o.text);
            own?.note(`a rule that no two entries may have the same value (${o.text})`);
          }
          break;
        }
        case 'dropTable': {
          const wasScratch = scratch.delete(low(o.table));
          const own = tables.get(low(o.table));
          if (wasScratch || own || !isGameTable(o.table)) {
            made -= own?.size ?? 0;
            tables.delete(low(o.table));
            for (const k of columnsOf.get(low(o.table)) ?? []) columns.delete(k);
            columnsOf.delete(low(o.table));
          } else say(`drops the game’s own list ${gameTableName(o.table)}`);
          break;
        }
        case 'renameTable': {
          const own = tables.get(low(o.table));
          if (!own) {
            say(`renames the list ${o.table}`);
            break;
          }
          tables.delete(low(o.table));
          made -= tables.get(low(o.to))?.size ?? 0;
          own.table = o.to;
          tables.set(low(o.to), own);
          break;
        }
        case 'renameColumn':
        case 'dropColumn': {
          const own = tables.get(low(o.table));
          const key = colKey(o.table, o.column);
          const to = o.op === 'renameColumn' ? o.to : undefined;
          const column = own?.column(o.column);
          if (own && column) {
            if (to) own.rename(column, to);
            else {
              own.drop(column);
              made--;
            }
          } else if (columns.has(key)) {
            const col = columns.get(key)!;
            forget(key, o.table);
            if (to) keep(colKey(o.table, to), { ...col, column: to });
          } else say(`${to ? 'renames' : 'drops'} the column ${o.column} of ${o.table}`);
          break;
        }
      }
    }
  }
  for (const text of scratch.values()) if (unclear.length < 20) unclear.push(text);
  if (over) unclear.push(`it adds more than 5CAM reads of one mod (${OTHER_MOD_TABLES} lists, ${OTHER_MOD_COLUMNS} settings, ${OTHER_MOD_TABLE_COLUMNS} in one list)`);
  // A reference names its table as the game or the mod spells it.
  const own = (name: string) => tables.get(low(name))?.table;
  const spelled = <C extends OtherModColumn>(c: C): C => {
    if (!c.reference) return c;
    const name = gameTableName(c.reference) ?? own(c.reference);
    const column = c.referenceColumn && name && gameTables[name]?.find((x) => sameName(x, c.referenceColumn));
    return { ...c, ...(name ? { reference: name } : {}), ...(column ? { referenceColumn: column } : {}) };
  };
  return {
    version,
    columns: [...columns.values()].map(spelled),
    tables: [...tables.values()].map((t) => t.schema()).map((t) => ({ ...t, columns: t.columns.map(spelled) })),
    unread,
    ...(unclear.length ? { unclear } : {}),
  };
}

/** A column of a table being learned: its definition changes in place, so the keys naming it follow. */
interface LearnedColumn {
  def: OtherModColumn;
  dropped?: boolean;
}

/** A table a mod makes, while its files are read: every change to it takes the same time however many columns it has. */
class LearnedTable {
  table: string;
  /** In the order made. */
  private readonly columns: LearnedColumn[] = [];
  private readonly byName = new Map<string, LearnedColumn>();
  private readonly keys: LearnedColumn[][] = [];
  private readonly unsupported: string[];

  constructor(private readonly made: Extract<SchemaOp, { op: 'create' }>) {
    this.table = made.table;
    this.unsupported = (made.unsupported ?? []).slice(0, TABLE_NOTES);
    for (const c of made.columns) if (!this.column(c.column)) this.add(c);
    for (const k of made.keys ?? []) this.addKey(k.map((x) => this.column(x)!));
  }

  get size(): number {
    return this.byName.size;
  }

  column(name: string): LearnedColumn | undefined {
    return this.byName.get(name.toLowerCase());
  }

  add(def: OtherModColumn): void {
    const c = { def };
    this.columns.push(c);
    this.byName.set(def.column.toLowerCase(), c);
  }

  addKey(columns: LearnedColumn[]): void {
    if (this.keys.length < TABLE_KEYS) this.keys.push(columns);
    else this.note('some of its many rules on values taken once');
  }

  note(text: string): void {
    if (this.unsupported.length < TABLE_NOTES && !this.unsupported.includes(text)) this.unsupported.push(text);
  }

  rename(c: LearnedColumn, to: string): void {
    // A name another column has: SQLite refuses the statement.
    if ((this.column(to) ?? c) !== c) return;
    this.byName.delete(c.def.column.toLowerCase());
    c.def = { ...c.def, column: to };
    this.byName.set(to.toLowerCase(), c);
  }

  drop(c: LearnedColumn): void {
    this.byName.delete(c.def.column.toLowerCase());
    c.dropped = true;
  }

  schema(): OtherModTable {
    const keys = this.keys.filter((k) => !k.some((c) => c.dropped)).map((k) => k.map((c) => c.def.column));
    return {
      table: this.table,
      columns: this.columns.filter((c) => !c.dropped).map((c) => c.def),
      ...(this.made.ifNotExists ? { ifNotExists: true } : {}),
      ...(keys.length ? { keys } : {}),
      ...(this.unsupported.length ? { unsupported: this.unsupported } : {}),
      ...(this.made.unwritable?.length ? { unwritable: this.made.unwritable.slice(0, TABLE_NOTES) } : {}),
    };
  }
}

/** The files a `.modinfo` runs as database updates (OnModActivated > UpdateDatabase), in its order, SQL and XML only. */
export function databaseFilesOf(actions: readonly { event: string; type: string; target: string }[]): string[] {
  return [...new Set(actions.filter((a) => /^OnModActivated$/i.test(a.event) && /^UpdateDatabase$/i.test(a.type) && /\.(sql|xml)$/i.test(a.target)).map((a) => a.target))];
}

/* ------------------------------------------------------------- in a project */

/** The rules of a project naming a mod 5CAM has read. */
export function learnedMods(project: Pick<ModProject, 'properties'>): (ModRelationship & { learned: OtherModSchema })[] {
  return (project.properties.modRelationships ?? []).filter((r): r is ModRelationship & { learned: OtherModSchema } => r.target === 'mod' && !!r.learned);
}

/** A mod's name as the editor shows it: its title without the game's codes, or "another mod" when it has none. */
export function otherModName(r: Pick<ModRelationship, 'title'>): string {
  return readableText(r.title ?? '').replace(/\s+/g, ' ') || 'another mod';
}

/**
 * Another mod's name for a column or table, made readable (5CAM has no words of its own for it): split at capitals,
 * underscores and digits, its acronyms kept (GP, TR, CS), the rest in lower case. "Is…" reads as a Yes/No
 * ("IsNoWater": "No water (Yes/No)"), "Num…" as a count ("NumFreeGP": "Number of free GP").
 */
export function readableName(name: string): string {
  const tokens = name
    .replace(/_/g, ' ')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean);
  let suffix = '';
  let prefix = '';
  if (tokens.length > 1 && tokens[0] === 'Is') {
    tokens.shift();
    suffix = ' (Yes/No)';
  } else if (tokens.length > 1 && tokens[0] === 'Num') {
    tokens.shift();
    prefix = 'Number of ';
  }
  const words = tokens.map((w) => (/^[A-Z0-9]{2,}$/.test(w) || /^\d+$/.test(w) || w.length === 1 ? w : w.toLowerCase())).join(' ');
  const text = prefix + words + suffix;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A column another mod adds, in words. */
export function otherModColumnLabel(column: string): string {
  return readableName(column);
}

/** A table another mod makes, in words. */
export function otherModTableLabel(table: string): string {
  return readableName(table);
}

/** The plain note every box of another mod's setting carries. */
export function otherModNote(r: Pick<ModRelationship, 'title'>): string {
  return `From ${otherModName(r)}. 5CAM does not know what this setting does.\nThat mod’s own documentation says it.`;
}

/**
 * The columns of one of the game's tables (the full all-DLC list, gameTables.generated.ts), or undefined for a table the
 * game does not have. This module imports no schema module, so the schema may read it without an import cycle.
 */
function gameColumnsOf(table: string): readonly string[] | undefined {
  return gameTables[table];
}

/** Whether a column is one of the game's own for its table (false for a table the game does not have). */
export function isGameColumn(table: string, column: string): boolean {
  return !!gameColumnsOf(table)?.includes(column);
}

/** The values of a row's columns that are the game's own (what the game's generators write). */
export function gameColumnsOnly<T>(table: string, values: Record<string, T>): Record<string, T> {
  const known = gameColumnsOf(table);
  if (!known) return values;
  return Object.fromEntries(Object.entries(values).filter(([col]) => known.includes(col)));
}

/** The mods (of `learned`) that add `table.column`, each with its column. */
export function modsAddingColumn(project: Pick<ModProject, 'properties'>, table: string, column: string): { mod: ModRelationship & { learned: OtherModSchema }; col: OtherModAddedColumn }[] {
  return learnedMods(project).flatMap((mod) => {
    const col = mod.learned.columns.find((c) => sameName(c.table, table) && sameName(c.column, column));
    return col ? [{ mod, col }] : [];
  });
}

/** The mods (of `learned`) that make `table`, each with its table. */
export function modsMakingTable(project: Pick<ModProject, 'properties'>, table: string): { mod: ModRelationship & { learned: OtherModSchema }; table: OtherModTable }[] {
  return learnedMods(project).flatMap((mod) => {
    const t = mod.learned.tables.find((x) => sameName(x.table, table));
    return t ? [{ mod, table: t }] : [];
  });
}

/**
 * One row of an item another mod's columns can be set on: its table, the record holding its values (the item's own
 * `columns`, or a new civilization's leader's or ability's), the key its boxes go by (a column of the item's own row by
 * its name, a linked row's as `<table>.<column>`), and the parent columns another mod's table may hang on it by.
 */
export interface OtherModRow {
  table: string;
  /** Where its values are: the item's own columns, a linked edit's, or its own kind's (a unit's or building's class). */
  holder: 'columns' | 'leader' | 'ability' | 'class';
  /** Before a column in a box's key (`Leaders.`), '' for the item's own row. */
  fieldPrefix: string;
}

/** The rows of an item another mod's columns can be set on (none for the global rules, which have no row of their own). */
export function otherModRowsOf(c: Pick<ModComponent, 'area' | 'row'>, tableOf: (c: Pick<ModComponent, 'area' | 'row'>) => string | undefined): OtherModRow[] {
  const table = tableOf(c);
  if (!table) return [];
  const own: OtherModRow = { table, holder: 'columns', fieldPrefix: '' };
  if (c.area === 'civilization' && 'new' in c.row) {
    return [own, { table: 'Leaders', holder: 'leader', fieldPrefix: 'Leaders.' }, { table: 'Traits', holder: 'ability', fieldPrefix: 'Traits.' }];
  }
  // A new unit or building with a kind (class) of its own, which 5CAM writes with it (ids.ts mintedTypes): that row too.
  // A unique one uses the game's kind, shared with the game's units or buildings of it: not this item's to set.
  if ((c.area === 'unit' || c.area === 'building') && 'new' in c.row && (c as { ext?: { availability?: { mode?: string } } }).ext?.availability?.mode !== 'unique') {
    const table = c.area === 'unit' ? 'UnitClasses' : 'BuildingClasses';
    return [own, { table, holder: 'class', fieldPrefix: `${table}.` }];
  }
  return [own];
}

/** The values a row of an item holds (its own columns, or a linked edit's). */
export function valuesOf(c: ModComponent, row: OtherModRow): Record<string, ColumnValue> {
  if (row.holder === 'columns') return c.columns;
  if (row.holder === 'class') return (c.ext as { classColumns?: Record<string, ColumnValue> } | undefined)?.classColumns ?? {};
  const ext = c.ext as { leader?: { columns: Record<string, ColumnValue> }; ability?: { columns: Record<string, ColumnValue> } } | undefined;
  return ext?.[row.holder]?.columns ?? {};
}

/**
 * The column of another mod's table that hangs its rows on a row of `parentTable`: one that says it holds that table's
 * game names (`REFERENCES Units(Type)`), else one named as the game's own lists of that table name their item
 * (`parentColumns`: UnitType for Units, GameSpeedType for GameSpeeds).
 */
export function parentColumnOf(t: OtherModTable, parentTable: string, parentColumns: readonly string[]): string | undefined {
  return t.columns.find((c) => sameName(c.reference, parentTable) && !!linkOf(c))?.column ?? t.columns.find((c) => parentColumns.some((p) => sameName(p, c.column)) && !c.reference)?.column;
}

/**
 * What a column naming an item holds of it: its game name (`Type`) or its row number (`ID`), as the file
 * says (`Units(Type)`, `Units(ID)`); a file naming no column means the table's key, the row number of a game table, so a
 * whole-number column holds the ID and any other the game name. Undefined for another column (`Units(Class)`): 5CAM
 * does not hang a row on an item by it.
 */
export function linkOf(c: Pick<OtherModColumn, 'kind' | 'referenceColumn'>): 'Type' | 'ID' | undefined {
  if (c.referenceColumn === undefined) return c.kind === 'whole' ? 'ID' : 'Type';
  if (sameName(c.referenceColumn, 'Type')) return 'Type';
  if (sameName(c.referenceColumn, 'ID')) return 'ID';
  return undefined;
}

/** Why a value does not suit a column of another mod (its declared type), or undefined when it does. */
export function otherModValueProblem(kind: OtherModKind, value: unknown): string | undefined {
  if (value === null) return undefined;
  // Words read as a number only in decimal, as SQLite reads them ("0x10" stays words in a number column).
  const n = typeof value === 'number' ? value : typeof value === 'string' && DECIMAL.test(value.trim()) ? Number(value.trim()) : NaN;
  switch (kind) {
    case 'whole':
      // Past 2^53 JavaScript cannot hold every whole number: 9007199254740993 would be written 9007199254740992.
      return Number.isSafeInteger(n) ? undefined : Number.isInteger(n) ? `a whole number from ${-Number.MAX_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}` : 'a whole number';
    case 'number':
      return Number.isFinite(n) ? undefined : 'a number';
    case 'flag':
      return [0, 1, '0', '1', true, false].includes(value as never) ? undefined : 'Yes or No (1 or 0)';
    case 'text':
      return typeof value === 'string' ? undefined : 'words';
    default:
      return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? undefined : 'a number or words';
  }
}

/** The kind of a column in words, for a note at its box ("holds a whole number"). */
export function otherModKindWords(kind: OtherModKind): string {
  return { whole: 'a whole number', number: 'a number', flag: 'Yes or No', text: 'words or a game name', any: 'a number or words' }[kind];
}

/** Whether a learned record has the shape this version writes (migrate.ts refuses the rest as damaged). */
export function isOtherModSchema(v: unknown): v is OtherModSchema {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  const value = (x: unknown) => x === undefined || x === null || typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x));
  const column = (c: unknown, withTable: boolean): boolean => {
    if (!c || typeof c !== 'object') return false;
    const o = c as Record<string, unknown>;
    return (!withTable || (typeof o.table === 'string' && PLAIN_NAME.test(o.table))) && typeof o.column === 'string' && PLAIN_NAME.test(o.column)
      && OTHER_MOD_KINDS.includes(o.kind as OtherModKind) && value(o.default) && (o.reference === undefined || (typeof o.reference === 'string' && PLAIN_NAME.test(o.reference)))
      && (o.referenceColumn === undefined || (typeof o.referenceColumn === 'string' && PLAIN_NAME.test(o.referenceColumn)))
      && [o.required, o.notNull, o.unique].every((b) => b === undefined || typeof b === 'boolean');
  };
  const strings = (x: unknown) => x === undefined || (Array.isArray(x) && x.every((u) => typeof u === 'string'));
  const keys = (x: unknown) => x === undefined || (Array.isArray(x) && x.every((k) => Array.isArray(k) && k.length > 0 && k.every((n) => typeof n === 'string' && PLAIN_NAME.test(n))));
  return (s.version === null || (typeof s.version === 'number' && Number.isFinite(s.version)))
    && Array.isArray(s.columns) && s.columns.every((c) => column(c, true))
    && Array.isArray(s.tables) && s.tables.every((t) => !!t && typeof t === 'object' && typeof (t as OtherModTable).table === 'string' && PLAIN_NAME.test((t as OtherModTable).table)
      && Array.isArray((t as OtherModTable).columns) && (t as OtherModTable).columns.every((c) => column(c, false))
      && keys((t as OtherModTable).keys) && strings((t as OtherModTable).unsupported) && strings((t as OtherModTable).unwritable)
      && [undefined, true, false].includes((t as OtherModTable).ifNotExists))
    && Array.isArray(s.unread) && s.unread.every((u) => typeof u === 'string')
    && strings(s.unclear);
}

/**
 * What in a saved rule's `learned` only a newer 5CAM writes (a key or kind this version does not know), or undefined.
 * Said as such by the loader (NewerProjectError), not as damage, as for Maps and media (packFiles.ts).
 */
export function newerLearnedPart(rules: unknown): string | undefined {
  if (!Array.isArray(rules)) return undefined;
  for (const r of rules) {
    const learned = (r as { learned?: unknown } | null)?.learned;
    if (!learned || typeof learned !== 'object') continue;
    const l = learned as Record<string, unknown>;
    const key = Object.keys(l).find((k) => !OTHER_MOD_KEYS.has(k));
    if (key) return `the setting “${key}”`;
    for (const c of Array.isArray(l.columns) ? l.columns : []) {
      const k = c && typeof c === 'object' ? Object.keys(c).find((x) => !OTHER_MOD_COLUMN_KEYS.has(x)) : undefined;
      if (k) return `the setting “${k}”`;
      const kind = (c as { kind?: unknown } | null)?.kind;
      if (typeof kind === 'string' && !OTHER_MOD_KINDS.includes(kind as OtherModKind)) return `the kind of value “${kind}”`;
    }
    for (const t of Array.isArray(l.tables) ? l.tables : []) {
      const k = t && typeof t === 'object' ? Object.keys(t).find((x) => !OTHER_MOD_TABLE_KEYS.has(x)) : undefined;
      if (k) return `the setting “${k}”`;
      for (const c of Array.isArray((t as { columns?: unknown } | null)?.columns) ? (t as { columns: unknown[] }).columns : []) {
        const kc = c && typeof c === 'object' ? Object.keys(c).find((x) => !OTHER_MOD_COLUMN_KEYS.has(x) || x === 'table') : undefined;
        if (kc) return `the setting “${kc}”`;
        const kind = (c as { kind?: unknown } | null)?.kind;
        if (typeof kind === 'string' && !OTHER_MOD_KINDS.includes(kind as OtherModKind)) return `the kind of value “${kind}”`;
      }
    }
  }
  return undefined;
}

/**
 * A rule with `patch` applied: what 5CAM read of a mod belongs to that mod, so a rule pointed at another (its id, in any
 * case, or a download instead of a mod) drops it. A download's versions are not a mod's, so they go with the target.
 */
export function editedRule(rule: ModRelationship, patch: Partial<ModRelationship>): ModRelationship {
  const next = { ...rule, ...patch };
  const sameMod = next.target === rule.target && cleanGuid(next.id) === cleanGuid(rule.id);
  if (!sameMod && !('learned' in patch)) delete next.learned;
  if (next.target !== rule.target) for (const key of ['minVersion', 'maxVersion'] as const) if (!(key in patch)) delete next[key];
  return next;
}

/** A mod's id as its own `.modinfo` spells it, without the braces some ids carry: its case is kept (game test G516). */
export function ownSpelling(id: string): string {
  return id.trim().replace(/^\{(.*)\}$/, '$1');
}

/**
 * The lowest version a mod read at `version` is accepted at: the game's versions are whole numbers, so a version
 * written "1.1" in a `.modinfo` is taken as 1 (its whole part), never rounded up past what the player may have.
 */
export function lowestVersionOf(version: number | null): number | undefined {
  return version !== null && Number.isFinite(version) && version >= 0 && version <= HIGHEST_VERSION ? Math.trunc(version) : undefined;
}
