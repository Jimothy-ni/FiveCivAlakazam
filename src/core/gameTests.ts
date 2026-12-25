/**
 * The game tests (docs/game-tests.md): claims about the game that neither the database export nor the game's code
 * read could settle, each numbered G1, G2, … with the steps that settle it in a game.
 * A mod comes with the list of the tests its own content needs, "not yet seen in a game", shown under
 * Health and written into the exported mod folder.
 *
 * One list: the table in docs/game-tests.md is the source. Each row's fifth cell names its subjects, what a mod
 * writes that brings the test into that mod's checklist; {@link parseGameTestTable} reads the table, and
 * `gameTests.generated.ts` is made from it by `tests/game-tests.test.ts` (UPDATE_GAME_TESTS=1), which fails while a
 * row lacks subjects, names something that does not exist, or the generated file is out of date. The same subjects
 * say which tables a test covers: docs/db-coverage.md's "not yet seen in a game" list is made from them
 * ({@link subjectTables}). The format is written above that table.
 *
 * Subjects (separated by ", "; within one, " & " joins parts one item must all have, " + " parts that may be on
 * different items of the mod):
 * - `all`: every mod (how a mod is loaded); `none`: tied to nothing a mod writes (the game itself, something 5CAM
 *   refuses or leaves out, a hand-written test mod).
 * - `Table`: the mod writes a row of its own in that game table: a new item of it, a change to one of its rows, or a
 *   list of that table edited (rows added or removed).
 * - `Table.Column`: the mod sets that column itself, in its own row or in a list row it adds, to something other
 *   than 0, No or blank (a test of the value, below, reads 0 too).
 * - `-Table`, `-Table.Column=V`: a row it removes from a list (a starting kit's Palace).
 * - `@Table.Column=V` (any test below): the value the item ends with, its own or the one it keeps from its base
 *   (a copy of the Pasture looks like the Pasture).
 * - `@Table` (no column): it ends with a row in that list, its own or its base's (a unit that can be upgraded at all).
 * - `Table.Column=V`, `!=V`, `<N`, `>N`, `~T`, `:non-ascii`, `:own`: a value it sets there is V, is not V, is below
 *   or above N, holds the text T, holds a letter outside plain English (é), names one of this mod's own new items.
 * - `Table.Column->Other.Column2=V` (or `!=`, `<`, `>`, or no test: set at all): the row the value names, in table
 *   Other (this mod's own item of that name, else the game's row), has that in Column2.
 * - `!part` inside an ` & ` group: the item does not have that part.
 * - `new:<kind>`, `new:<kind>=<GAME_NAME>`, `change:<area>`, `change:<area>=<GAME_NAME>`: a new item of that kind, or
 *   one based on that row (through this mod's own items it is based on); a change to the game's items of that area,
 *   or to that one row.
 * - `method:<id>` (a way of writing the method catalogue names), `picture:<place>` (an imported picture in that place;
 *   a leader's are `leader.<place>`), `pack:<use>` (a file under Maps and media with that use), `rule:<kind>`
 *   (a gameplay rule of that kind), `property:<key>=<value>` (a setting under Mod properties: `pictureFiles=exact`),
 *   `package:<id>` (an expansion or pack the mod requires: `package:spainInca`), `text:non-ascii` (an item's own
 *   words, names and list words with a letter outside plain English), `text:translated` (an item with words in
 *   another language), `text:plural-name` (its English name marked plural), `text:translated-lines` (a leader's own lines
 *   among them), `text:name-grammar` (a translated name given a gender, an article or a plural), `text:missing-language`
 *   (one of the game's languages has no words of this mod's own), `sound:<place>` (a recording in that place:
 *   art/audio.ts), `pack:map=script` and `pack:map=worldbuilder` (which kind of map file), `value:number` (an item that
 *   sets a number, in its own row or a list row it adds), `value:upgrades` (a new promotion that a unit which can be
 *   upgraded may have: not one held only by units that never are).
 *
 * A row whose fourth cell starts "Developer:" needs what a player does not have (FireTuner, the AI logs, a game the
 * computer plays by itself, a second mod made for the test, a damaged install, the same mod exported two ways): it stays
 * in the table, out of Health and out of the checklist file.
 *
 * The claim cell's first part is what a player reads; what follows "**Grounds:**" there is for developers (code and data
 * citations, dates, the test as first written) and never leaves the table.
 *
 * Browser-safe, no React.
 */

import type { ComponentKind, ModComponent, ModProject } from './types';
import { isNew, isTweak, kindOf } from './types';
import { improvementBuildStyle } from './schema/improvementData';
import { gameValue, hookListRows, hookListTables, itemView, kindTable, viewContext, type ItemView } from './itemView';
import { TWEAK_TARGETS } from './schema/tweaks';
import { normalizeTypePrefix } from './ids';
import { andList, quotedName } from './format';
import { METHOD_CATALOG } from './methodCatalog';
import { packageNeeds } from './validate';
import { requiredPackages, type PackageNeed } from './schema/packages';
import { GAME_TESTS } from './gameTests.generated';
import { GAME_LANGUAGES, gameLanguage, translatedRow, type WrittenText } from './languages';
import { chosenFor, type Matched } from './gameTestChoices';
import { generateMod } from './generate';
import { audioPlaces } from './art/audio';
import { promotionGivers } from './validate/itemRules';
import { firstUpgrade } from './validate/freeOnlyAndUpgradeRules';
import { isYes } from './yes';

/** One row of the table. */
export interface GameTestRow {
  /** G1, G2, … */
  id: string;
  /** What should happen, in the player's words (the second cell, before "Grounds:"). */
  claim: string;
  /** What the claim rests on, for developers (the second cell, after "Grounds:"); not in the generated list. */
  grounds?: string;
  /** The third cell: the safest wording until tested, or the test's state. */
  state: string;
  /** What to do in a game (the fourth cell). */
  steps: string;
  /** What in a mod brings it into the mod's checklist (the fifth cell). */
  subjects: string[];
  /** The third cell starts with "seen YYYY-MM-DD:": it was played, and leaves every checklist. */
  seen: boolean;
  /** The fourth cell starts "Developer:": it needs what a player does not have, so no player's list has it. */
  developer: boolean;
}

/** The document that holds the table. */
export const GAME_TEST_DOC = 'docs/game-tests.md';
/** The file the export writes into the mod folder (not in the mod's file list, so the game never reads it). */
export const GAME_TESTS_FILE = 'GameTests.txt';

const SECTION = /^## The list$/;
/** A played test's state cell: `seen 2027-01-02: what was seen`. */
const SEEN = /^seen (\d{4}-\d{2}-\d{2}):/;
/** Whether a state cell says the test was played: `seen`, a day of the calendar, a colon. */
function isSeen(state: string): boolean {
  const day = SEEN.exec(state)?.[1];
  const at = day ? new Date(`${day}T00:00:00Z`) : undefined;
  return at !== undefined && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day!);
}
/** A test for the developer, not for a player: its steps start so. */
const DEVELOPER = /^Developer:\s*/;
/** Where a claim cell turns from the player's words to the developer's. */
const GROUNDS = /\s*\*\*Grounds:\*\*\s*/;
const CELL_SPLIT = /(?<!\\)\|/;

/** Markdown out of a cell's words: code marks and bold go, escaped bars come back. */
function plainCell(text: string): string {
  return text.replace(/\\\|/g, '|').replace(/\*\*/g, '').replace(/`/g, '').trim();
}

/**
 * Reads the game-test table: every row under "## The list" that starts with a G-number. `problems` lists rows
 * that do not have the five cells, lack subjects, or repeat a number.
 */
export function parseGameTestTable(markdown: string): { rows: GameTestRow[]; problems: string[] } {
  const lines = markdown.split('\n');
  const start = lines.findIndex((l) => SECTION.test(l));
  const rows: GameTestRow[] = [];
  const problems: string[] = [];
  if (start < 0) return { rows, problems: [`${GAME_TEST_DOC} has no section "## The list"`] };
  const seenIds = new Set<string>();
  for (let i = start + 1; i < lines.length && !/^## /.test(lines[i]!); i++) {
    const line = lines[i]!;
    const head = /^\|\s*(G\d+)\s*\|/.exec(line);
    if (!head) {
      // A row whose number has another form would be left out of every list without a word.
      if (/^\|\s*G/.test(line)) problems.push(`Line ${i + 1} starts "${line.slice(0, 12)}": a row's number is G and digits only.`);
      continue;
    }
    const id = head[1]!;
    const cells = line.split(CELL_SPLIT).slice(1, -1).map((c) => c.trim());
    if (cells.length !== 5) {
      problems.push(`${id} (line ${i + 1}) has ${cells.length} cells, not 5 (number, claim, state, steps, subjects).`);
      continue;
    }
    if (seenIds.has(id)) problems.push(`${id} is in the table twice (line ${i + 1}).`);
    seenIds.add(id);
    const subjects = plainCell(cells[4]!)
      .split(/,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (subjects.length === 0) problems.push(`${id} (line ${i + 1}) has no subjects: name what a mod writes that needs the test, or "none".`);
    // A played test written another way would stay on every mod's checklist, and an impossible day is a slip.
    const state = plainCell(cells[2]!);
    if (/^seen/i.test(state) && !isSeen(state)) problems.push(`${id} (line ${i + 1}) starts "${state.slice(0, 16)}": a played test's state is "seen YYYY-MM-DD:" and what was seen.`);
    const [claim = '', ...grounds] = cells[1]!.split(GROUNDS);
    if (grounds.length > 1) problems.push(`${id} (line ${i + 1}) has "Grounds:" twice in its claim.`);
    rows.push({
      id,
      claim: plainCell(claim),
      ...(grounds.length > 0 ? { grounds: plainCell(grounds.join(' ')) } : {}),
      state: plainCell(cells[2]!),
      steps: plainCell(cells[3]!).replace(DEVELOPER, ''),
      subjects,
      seen: isSeen(plainCell(cells[2]!)),
      developer: DEVELOPER.test(plainCell(cells[3]!)),
    });
  }
  return { rows, problems };
}

// ---------------------------------------------------------------------------
// Subjects.

type Op = '=' | '!=' | '<' | '>' | '~' | ':non-ascii' | ':own';
interface Test {
  op: Op;
  value: string;
}
type MarkerPrefix = 'new' | 'change' | 'method' | 'picture' | 'sound' | 'pack' | 'rule' | 'property' | 'package' | 'text' | 'value';
export type SubjectPart = { not?: boolean | undefined } & (
  | { kind: 'marker'; prefix: MarkerPrefix; name: string; value?: string | undefined }
  | {
      kind: 'table';
      table: string;
      /** `-Table`: a row it removes. */
      removed?: boolean | undefined;
      /** `@Table.Column`: the value it ends with, its base's when it sets none. */
      end?: boolean | undefined;
      column?: string | undefined;
      ref?: { table: string; column: string } | undefined;
      test?: Test | undefined;
    }
);
/** `groups`: parts joined by ` + ` (each anywhere in the mod), each a list joined by ` & ` (all on one item). */
export type Subject = { kind: 'all' } | { kind: 'none' } | { kind: 'parts'; groups: SubjectPart[][] };

const MARKER = /^(new|change|method|picture|sound|pack|rule|property|package|text|value):([A-Za-z0-9_.-]+)(?:=([A-Za-z0-9_]+))?$/;
const TABLE_PART = /^([-@]?)([A-Za-z0-9_]+)(?:\.([A-Za-z0-9_]+)(?:->([A-Za-z0-9_]+)\.([A-Za-z0-9_]+))?(?:(!=|=|<|>|~)([^\s&]+)|(:non-ascii|:own))?)?$/;

/** A subject's parts, or a sentence saying what is wrong with its form. */
export function parseSubject(text: string): Subject | string {
  const s = text.trim();
  if (s === 'all') return { kind: 'all' };
  if (s === 'none') return { kind: 'none' };
  const groups: SubjectPart[][] = [];
  for (const group of s.split(/\s+\+\s+/)) {
    const parts: SubjectPart[] = [];
    for (const raw of group.split(/\s+&\s+/)) {
      const part = parsePart(raw);
      if (typeof part === 'string') return part;
      parts.push(part);
    }
    if (parts.every((p) => p.not)) return `"${group}": a group needs a part the item has, not only parts it lacks`;
    groups.push(parts);
  }
  return { kind: 'parts', groups };
}

function parsePart(text: string): SubjectPart | string {
  const not = text.startsWith('!');
  const raw = not ? text.slice(1) : text;
  const m = MARKER.exec(raw);
  if (m) return { not, kind: 'marker', prefix: m[1] as MarkerPrefix, name: m[2]!, value: m[3] };
  const t = TABLE_PART.exec(raw);
  if (!t) return `"${raw}" is not a subject: write all, none, Table, Table.Column (with =, !=, <, >, ~, :non-ascii, :own or ->), -Table, @Table.Column, or new:, change:, method:, picture:, sound:, pack:, rule:, property:, package:, text:, value:`;
  const test: Test | undefined = t[8] ? { op: t[8] as Op, value: '' } : t[6] ? { op: t[6] as Op, value: t[7]! } : undefined;
  if (test && (test.op === '<' || test.op === '>') && !Number.isFinite(Number(test.value))) return `"${raw}": ${test.op} needs a number`;
  return { not, kind: 'table', table: t[2]!, removed: t[1] === '-', end: t[1] === '@', column: t[3], ref: t[4] ? { table: t[4], column: t[5]! } : undefined, test };
}

/**
 * The game tables a subject is about: the tables it names, the tables a way of writing it names writes, and the
 * tables of the kinds and areas it names. docs/db-coverage.md lists, for each table no game row uses, the tests
 * about it (tests/db-coverage.test.ts).
 */
export function subjectTables(subject: Subject): string[] {
  if (subject.kind !== 'parts') return [];
  const out = new Set<string>();
  for (const p of subject.groups.flat()) {
    if (p.not) continue;
    if (p.kind === 'table') {
      out.add(p.table);
      if (p.ref) out.add(p.ref.table);
    } else if (p.prefix === 'method') for (const t of METHOD_CATALOG.find((m) => m.id === p.name)?.tables ?? []) out.add(t);
    else if (p.prefix === 'new') {
      const t = kindTable(p.name as ComponentKind);
      if (t) out.add(t);
    } else if (p.prefix === 'change') {
      const t = TWEAK_TARGETS.find((x) => x.target === p.name);
      if (t && t.target !== 'defines') out.add(t.table);
    } else if (p.prefix === 'pack') for (const t of PACK_TABLES[p.name] ?? []) out.add(t);
  }
  return [...out];
}

// ---------------------------------------------------------------------------
// What a project writes.

/** A row (or part of one) the mod writes itself, with its owner: a component id, or 'project'. */
interface Fact {
  table: string;
  owner: string;
  values: Record<string, unknown>;
}

/** What a mod writes, read once per pass through the one item view. */
export interface ModUse {
  facts: Fact[];
  /** Markers ('new:unit', 'change:route=ROUTE_ROAD', 'method:civ.trait', 'picture:icon', …) by owner. */
  markers: Map<string, Set<string>>;
  /** Each item's view, by owner, for a value it ends with (`@Table.Column`). */
  views: Map<string, ItemView>;
  /** The game names of this mod's own new items (`:own`). */
  ownTypes: Set<string>;
  /** The languages an item's words are translated into, by name; what grammar its names have there; its words with other letters (é). */
  languages: Map<string, Set<string>>;
  grammar: Map<string, string[]>;
  accented: Map<string, string[]>;
  /** The game's languages this mod has no words of its own in, by name. */
  missingLanguages: string[];
  /** The value of a column of a row named by its game name, in a table: this mod's item, else the game's row. */
  lookup: (table: string, type: string, column: string) => unknown;
}

/**
 * The rows a file under Maps and media writes (its use: packPlan.ts), where a test is about the table: a model's own
 * sounds are Audio_3DSounds rows.
 */
const PACK_TABLES: Readonly<Record<string, readonly string[]>> = { unitSound: ['Audio_3DSounds'] };

const blank = (v: unknown) => v === undefined || v === null || v === '';
/** Set to something: not blank, and not 0 or No (a box added and left at its start). */
const setTo = (v: unknown) => !blank(v) && v !== 0 && v !== false && v !== '0';
/** The key of one of a leader's own lines, as an item's translations keep it. */
const LEADER_LINE = /^TXT_KEY_LEADER_\{LEADER\}_.+_\d+$/;
/** A letter outside plain English (é, ö); not a curly quote or a dash. */
const hasOtherLetters = (text: string) => [...text].some((ch) => ch.charCodeAt(0) > 127 && /\p{L}/u.test(ch));

/**
 * What `project` writes: its own rows and list rows, the kinds of what it adds and changes, its ways and files.
 * `written`: the generated mod's texts (GeneratedMod `writtenTexts`), so a translation of a text no longer written counts
 * for nothing; without them every translation's role is taken as written.
 */
function modUse(project: ModProject, needsOf?: PackageNeed[], written?: readonly WrittenText[]): ModUse {
  const ctx = viewContext(project, normalizeTypePrefix(project.properties.typePrefix));
  const facts: Fact[] = [];
  const markers = new Map<string, Set<string>>();
  const mark = (key: string, owner: string) => {
    if (!markers.has(key)) markers.set(key, new Set());
    markers.get(key)!.add(owner);
  };
  // The roles each item's texts are written for, gathered once (undefined: every translation's role is taken as written).
  const rolesByOwner = written ? new Map<string, Set<string>>() : undefined;
  if (rolesByOwner) for (const w of written ?? []) if (w.key && w.owner !== undefined) (rolesByOwner.get(w.owner) ?? rolesByOwner.set(w.owner, new Set()).get(w.owner)!).add(w.key);
  const languages = new Map<string, Set<string>>();
  const grammar = new Map<string, string[]>();
  const accented = new Map<string, string[]>();
  const views = new Map<string, ItemView>();
  const byType = new Map<string, ItemView>();
  const ownTypes = new Set<string>();
  for (const c of project.components) {
    const view = itemView(c, ctx);
    views.set(c.id, view);
    if (view.table && view.ownType && view.mode === 'new') {
      byType.set(`${view.table}\u0000${view.ownType}`, view);
      ownTypes.add(view.ownType);
    }
  }
  for (const c of project.components) {
    const view = views.get(c.id)!;
    if (isTweak(c)) {
      mark(`change:${c.area}`, c.id);
      if (c.row.existing) mark(`change:${c.area}=${c.row.existing}`, c.id);
    } else {
      mark(`new:${kindOf(c)}`, c.id);
      // What it is based on, through this mod's own items it is based on (a copy of a copy of the Pasture:
      // `new:improvement=IMPROVEMENT_PASTURE`).
      const seen = new Set<string>();
      let base = typeof c.row.new === 'string' ? c.row.new : '';
      while (base && !seen.has(base)) {
        seen.add(base);
        mark(`new:${kindOf(c)}=${base}`, c.id);
        const own = view.table ? byType.get(`${view.table}\u0000${base}`)?.component : undefined;
        base = own && !isTweak(own) && typeof own.row.new === 'string' ? own.row.new : '';
      }
    }
    const before = facts.length;
    ownRows(c, view, facts, project);
    if (facts.slice(before).some((f) => Object.values(f.values).some((v) => typeof v === 'number'))) mark('value:number', c.id);
    if (isNew(c, 'promotion') && mayBeUpgradedWith(view, views)) mark('value:upgrades', c.id);
    const recordings = new Set<string>(audioPlaces(kindOf(c) === 'tweak' ? c.area : kindOf(c), isTweak(c) ? 'existing' : 'new').map((a) => a.place));
    for (const [place, asset] of Object.entries(c.assets ?? {})) if (asset) mark(`${recordings.has(place) ? 'sound' : 'picture'}:${place}`, c.id);
    const ext = (c as { ext?: { leader?: LinkedWords; ability?: LinkedWords; gameplayRules?: { kind: string }[] } }).ext;
    for (const [place, asset] of Object.entries(ext?.leader?.assets ?? {})) if (asset) mark(`picture:leader.${place}`, c.id);
    for (const r of ext?.gameplayRules ?? []) mark(`rule:${r.kind}`, c.id);
    // Its own words: its name, texts, a civilization's leader and ability, and the words of its lists (city names).
    const words = [c.name, ...Object.values(c.texts ?? {}), ext?.leader?.name ?? '', ...Object.values(ext?.leader?.texts ?? {}), ext?.ability?.name ?? '', ...Object.values(ext?.ability?.texts ?? {})];
    for (const edit of Object.values(c.lists ?? {})) for (const row of edit?.added ?? []) for (const v of Object.values(row)) if (typeof v === 'string') words.push(v);
    const other = words.filter((w) => typeof w === 'string' && hasOtherLetters(w)).flatMap((w) => (w.length > 40 ? w.split(/[^\p{L}'’-]+/u).filter(hasOtherLetters) : [w]));
    if (other.length > 0) mark('text:non-ascii', c.id);
    accented.set(c.id, other);
    if ((c as { namePlural?: true }).namePlural) mark('text:plural-name', c.id);
    // Its words in another language, and a name's grammar there (a gender, an article or a plural).
    // Only what the game is given: the rows written for a role the item still writes (`written`), in a
    // language the game has, with words; a gender, article or plural only where that language's row carries one.
    const roles = rolesByOwner ? (rolesByOwner.get(c.id) ?? new Set<string>()) : undefined;
    const rows = (c.translations ?? [])
      .filter((t) => !roles || roles.has(t.key))
      .flatMap((t) => Object.keys(t.words).map((code) => ({ code, row: translatedRow(t, code, undefined) })))
      .flatMap(({ code, row }) => (row ? [{ ...row, language: gameLanguage(code)!.name }] : []));
    languages.set(c.id, new Set(GAME_LANGUAGES.map((l) => l.name).filter((name) => rows.some((r) => r.language === name))));
    grammar.set(c.id, grammarWords(rows));
    if (rows.length > 0) mark('text:translated', c.id);
    // A leader's lines are the texts of its Diplomacy_Responses rows (TXT_KEY_LEADER_<leader>_<response>_<n>).
    if ((c.translations ?? []).some((t) => LEADER_LINE.test(t.key) && (!roles || roles.has(t.key)) && Object.values(t.words).some((w) => w.trim() !== ''))) mark('text:translated-lines', c.id);
    if (rows.some(hasNameGrammar)) mark('text:name-grammar', c.id);
  }
  const missingLanguages = GAME_LANGUAGES.map((l) => l.name).filter((name) => ![...languages.values()].some((set) => set.has(name)));
  if (missingLanguages.length > 0) mark('text:missing-language', 'project');
  let needs = needsOf;
  const needsNow = () => (needs ??= packageNeeds(project));
  // Its settings under Mod properties that change how it is written (pictures exact or compressed).
  for (const [key, value] of Object.entries(project.properties)) if (typeof value === 'string' || typeof value === 'boolean') mark(`property:${key}=${asText(value)}`, 'project');
  // Its choice for each pack (`property:packages.spainInca=dontRequire`); a pack with none is `auto`.
  for (const [id, choice] of Object.entries(project.properties.packages ?? {})) if (choice) mark(`property:packages.${id}=${choice}`, 'project');
  // The expansions and packs its .modinfo requires (a civilization pack: `package:spainInca`).
  for (const pkg of requiredPackages(project.properties, needsNow())) mark(`package:${pkg.id}`, 'project');
  for (const f of project.pack?.files ?? []) {
    const owner = project.components.some((c) => c.id === f.target) ? f.target : 'project';
    mark(`pack:${f.purpose}`, owner);
    if (f.purpose === 'map') mark(`pack:map=${/\.lua$/i.test(f.name) ? 'script' : 'worldbuilder'}`, owner);
    for (const table of PACK_TABLES[f.purpose] ?? []) facts.push({ table, owner, values: {} });
  }
  for (const m of METHOD_CATALOG) {
    if (m.detectProject && m.detectProject(project, needsNow) > 0) mark(`method:${m.id}`, 'project');
    for (const c of project.components) if (m.componentKinds.includes(kindOf(c)) && m.detect(c) > 0) mark(`method:${m.id}`, c.id);
  }
  const lookup = (table: string, type: string, column: string): unknown => {
    const own = byType.get(`${table}\u0000${type}`);
    return own ? own.get(column) : gameValue(table, type, column);
  };
  return { facts, markers, views, ownTypes, languages, grammar, accented, missingLanguages, lookup };
}

/** Whether some unit that can be upgraded may have the promotion: any it is offered to or given, unless only units with no next unit start with it. */
function mayBeUpgradedWith(promotion: ItemView, views: ReadonlyMap<string, ItemView>): boolean {
  const type = promotion.ownType;
  if (!type) return false;
  const holders = [...views.values()].filter((v) => v.table === 'Units' && v.rows('Unit_FreePromotions').some((row) => row.PromotionType === type));
  if (holders.length === 0 || holders.some((unit) => firstUpgrade(unit, unit))) return true;
  if (promotionGivers(promotion, type).some((c) => views.get(c.id)?.table !== 'Units')) return true;
  return !isYes(promotion.get('CannotBeChosen')) && ['UnitPromotions_UnitCombats', 'UnitPromotions_CivilianUnitType'].some((list) => promotion.rows(list).length > 0);
}

/** Whether a row is a name given a gender, or marked a plural: not an adjective's row, whose forms have both genders. */
function hasNameGrammar(r: { Gender: string | null; Plurality: string | null }): boolean {
  const genders = new Set((r.Gender ?? '').split('|').map((g) => g.split(':')[0]));
  return genders.size === 1 && (r.Gender !== null || !!r.Plurality?.startsWith('2'));
}

/** The names given a grammar, by language: "French: “Traîneau” (masculine)". Two names a language, the rest counted. */
function grammarWords(rows: readonly { language: string; Text: string; Gender: string | null; Plurality: string | null }[]): string[] {
  const out: string[] = [];
  for (const { name } of GAME_LANGUAGES) {
    const its = rows.filter((r) => r.language === name && hasNameGrammar(r));
    if (its.length === 0) continue;
    // One name can stand in several texts, with and without its other forms: it is listed once.
    const nameIn = (r: { Text: string }) => r.Text.split('|')[0]!.trim();
    const names = its.filter((r, i) => its.findIndex((x) => nameIn(x) === nameIn(r)) === i);
    const said = names.slice(0, 2).map((r) => `${quotedName(nameIn(r))} (${[r.Gender?.split(/[:|]/)[0], r.Plurality?.startsWith('2') ? 'plural' : undefined].filter(Boolean).join(', ')})`);
    const more = names.length - said.length;
    out.push(`${name}: ${said.join(', ')}${more > 0 ? ` and ${more} more` : ''}`);
  }
  return out;
}

interface LinkedWords {
  name?: string;
  texts?: Record<string, string>;
  assets?: Record<string, string>;
}

/** The rows an item writes itself: its own row's columns, a new civilization's leader and ability, and its list rows. */
function ownRows(c: ModComponent, view: ItemView, facts: Fact[], project: ModProject): void {
  const owner = c.id;
  if (isTweak(c) && c.area === 'defines') {
    facts.push({ table: 'Defines', owner, values: Object.fromEntries(Object.entries(c.columns).filter(([, v]) => !blank(v))) });
    return;
  }
  // Its own row: the columns it sets, and its words by the column that names them (a building's theming tip).
  const words = Object.entries(c.texts ?? {}).filter(([, w]) => !blank(w));
  if (view.table) facts.push({ table: view.table, owner, values: { ...Object.fromEntries(words), ...Object.fromEntries(view.columnsSet().map((col) => [col, view.get(col)])) } });
  if (!isTweak(c) && c.area === 'civilization') {
    const ext = c.ext;
    facts.push({ table: 'Leaders', owner, values: Object.fromEntries(Object.keys(ext.leader.columns).map((col) => [col, view.value('Leaders', col)]).filter(([, v]) => !blank(v))) });
    facts.push({ table: 'Traits', owner, values: Object.fromEntries(Object.keys(ext.ability.columns).map((col) => [col, view.value('Traits', col)]).filter(([, v]) => !blank(v))) });
  }
  if (isNew(c, 'improvement')) {
    // Its build action, written from its own fields (generate/improvement.ts): an instant one with Kill 1 and no time.
    const instant = improvementBuildStyle(c, project, view.prefix) === 'instant';
    const e = c.ext;
    const build: Record<string, unknown> = {
      ...(instant ? { Kill: 1 } : { Time: e.buildTime ?? 700 }),
      ...(e.prereqTech ? { PrereqTech: e.prereqTech } : {}),
      ...(e.buildGoldCost ? { Cost: e.buildGoldCost } : {}),
      ...(e.buildGoldPerImprovement ? { CostIncreasePerImprovement: e.buildGoldPerImprovement } : {}),
      ...(e.buildWhileEmbarked ? { CanBeEmbarked: 1 } : {}),
      ...Object.fromEntries(Object.entries(e.buildKeys ?? {}).filter(([, v]) => !blank(v))),
    };
    facts.push({ table: 'Builds', owner, values: build });
    for (const unit of (e.builderUnits ?? []).filter(Boolean)) facts.push({ table: 'Unit_Builds', owner, values: { UnitType: unit } });
    for (const r of e.resourceYields ?? []) if (r.resourceType) facts.push({ table: 'Improvement_ResourceType_Yields', owner, values: { ResourceType: r.resourceType, YieldType: r.yieldType } });
  }
  const lists = new Set([...Object.keys(c.lists ?? {}), ...hookListTables(c), ...(isTweak(c) ? [] : ['Improvement_ValidTerrains'])]);
  for (const t of lists) {
    if (!view.editsList(t)) continue;
    facts.push({ table: t, owner, values: {} });
    const edit = view.ownEdit(t);
    for (const row of [...(edit?.added ?? []), ...(hookListRows(c, t)?.set ?? [])]) facts.push({ table: t, owner, values: { ...row } });
    // A row it removes (a starting kit's Palace): `-Table` in a subject.
    for (const row of edit?.removed ?? []) facts.push({ table: `-${t}`, owner, values: { ...row } });
  }
}

const asText = (v: unknown) => (v === true ? '1' : v === false ? '0' : String(v));

function passes(value: unknown, test: Test | undefined, use: ModUse): boolean {
  if (!test) return setTo(value);
  if (blank(value)) return false;
  switch (test.op) {
    case '=':
      return asText(value) === test.value;
    case '!=':
      return asText(value) !== test.value;
    case '<':
      return Number(value) < Number(test.value);
    case '>':
      return Number(value) > Number(test.value);
    case '~':
      return asText(value).includes(test.value);
    case ':non-ascii':
      return hasOtherLetters(asText(value));
    case ':own':
      return use.ownTypes.has(asText(value));
  }
}

/** The owners (component ids, or 'project') of what in `use` brings in one part of a subject; empty when nothing does. */
function partOwners(part: SubjectPart, use: ModUse): Set<string> {
  if (part.kind === 'marker') return use.markers.get(part.value ? `${part.prefix}:${part.name}=${part.value}` : `${part.prefix}:${part.name}`) ?? new Set();
  const out = new Set<string>();
  if (part.end && !part.column) {
    for (const [owner, view] of use.views) if (view.rows(part.table).length > 0) out.add(owner);
    return out;
  }
  if (part.end && part.column) {
    for (const [owner, view] of use.views) if (view.table === part.table && passes(view.get(part.column), part.test, use)) out.add(owner);
    return out;
  }
  const table = part.removed ? `-${part.table}` : part.table;
  for (const f of use.facts) {
    if (f.table !== table) continue;
    if (!part.column) {
      out.add(f.owner);
      continue;
    }
    const v = f.values[part.column];
    if (blank(v)) continue;
    const ok = part.ref ? passes(use.lookup(part.ref.table, asText(v), part.ref.column), part.test, use) : passes(v, part.test, use);
    if (ok) out.add(f.owner);
  }
  return out;
}

/** The owners of what brings in a subject, or undefined when the mod does not have it ('all': the project). */
function subjectOwners(subject: Subject, use: ModUse): Set<string> | undefined {
  if (subject.kind === 'none') return undefined;
  if (subject.kind === 'all') return new Set(['project']);
  // Within a group, one item has every part ('project' stands for the whole mod, so it joins any item) and none of
  // its `!` parts; across groups, each is somewhere in the mod.
  const found: Set<string>[] = [];
  for (const group of subject.groups) {
    let owners: Set<string> | undefined;
    for (const part of group.filter((p) => !p.not)) {
      const here = partOwners(part, use);
      if (!owners) owners = here;
      else if (owners.has('project')) owners = new Set([...here]);
      else if (!here.has('project')) owners = new Set([...owners].filter((o) => here.has(o)));
    }
    for (const part of group.filter((p) => p.not)) {
      const without = partOwners({ ...part, not: false }, use);
      owners = new Set([...(owners ?? [])].filter((o) => !without.has(o)));
    }
    if (!owners || owners.size === 0) return undefined;
    found.push(owners);
  }
  return new Set(found.flatMap((s) => [...s]));
}

// ---------------------------------------------------------------------------
// A project's checklist.

/** One test in a project's checklist. */
export interface GameTestEntry {
  id: string;
  steps: string;
  /** What should happen, in the player's words. */
  claim: string;
  /** What the mod sets that the test speaks of (its number, its languages, its look), in words; none when it speaks of nothing picked. */
  chosen: string[];
  /** The names of the parts of the mod that need it; empty for a test every mod has. */
  for: string[];
  /** A test every mod has (how a mod loads), listed after the mod's own. */
  everyMod: boolean;
  /** A test that needs what a player does not have: kept out of Health and out of the file. */
  developer: boolean;
}

const numberOf = (id: string) => Number(id.slice(1));

/**
 * A claim as it may be shown. A player's test has its grounds after "Grounds:", which the reader of the table already
 * takes off; from a developer's test, whose claim is one piece, a bracket on where it was worked out
 * (notes, or the path of a document) goes whole.
 */
export function playerClaim(claim: string): string {
  const internal = /§|\bphase \d|docs\/|validateCivilization|validator\b|\bspecs?\b|was G\d/i;
  let out = claim;
  for (let i = 0; i < 3; i++) out = out.replace(/\s*\(([^()]*)\)/g, (whole, inner: string) => (internal.test(inner) ? '' : whole));
  return out.replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

/** The game tests a project's content needs that have not been seen in a game, by number; its own first, then every mod's. */
export function gameTestsFor(project: ModProject, needsOf?: PackageNeed[], rows: readonly GameTestRow[] = GAME_TESTS, written?: readonly WrittenText[]): GameTestEntry[] {
  // The texts it writes, for its translations (worked out here only when one has any and the caller has none).
  const texts = written ?? (project.components.some((c) => c.translations?.length) ? generateMod(project).writtenTexts : undefined);
  const use = modUse(project, needsOf, texts);
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const names = new Map(project.components.map((c) => [c.id, c.name.trim() || 'Unnamed']));
  const out: GameTestEntry[] = [];
  for (const row of rows) {
    if (row.seen) continue;
    const owners = new Set<string>();
    const matched: Matched[] = [];
    let everyMod = false;
    for (const text of row.subjects) {
      const subject = parseSubject(text);
      if (typeof subject === 'string') continue;
      const found = subjectOwners(subject, use);
      if (!found) continue;
      if (subject.kind === 'all') everyMod = true;
      for (const o of found) owners.add(o);
      matched.push({ subject, owners: found });
    }
    if (owners.size === 0) continue;
    const named = [...owners].filter((o) => o !== 'project').map((o) => names.get(o) ?? 'Unnamed');
    out.push({ id: row.id, steps: row.steps, claim: playerClaim(row.claim), chosen: chosenFor(row, matched, project, prefix, use), for: [...new Set(named)], everyMod: everyMod && named.length === 0, developer: row.developer });
  }
  return out.sort((a, b) => Number(a.developer) - Number(b.developer) || Number(a.everyMod) - Number(b.everyMod) || numberOf(a.id) - numberOf(b.id));
}

/** Words for whom a test is: "Frontier Folk and Ranger", or "your mod as a whole". */
function testForWords(entry: GameTestEntry): string {
  if (entry.for.length === 0) return entry.everyMod ? 'every mod' : 'your mod as a whole';
  return andList(entry.for);
}

/** A mod's own tests for players, grouped by what needs them (one item, several, or the mod as a whole), in first-test order. */
export function gameTestGroups(entries: readonly GameTestEntry[]): { for: string; tests: GameTestEntry[] }[] {
  const groups = new Map<string, GameTestEntry[]>();
  for (const e of entries.filter((x) => !x.everyMod && !x.developer)) {
    const key = testForWords(e);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  return [...groups].map(([key, tests]) => ({ for: key, tests }));
}

/** Plain text wrapped at `width`, each line after the first indented. */
function wrap(text: string, indent: string, width = 100): string {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if (line && line.length + 1 + w.length > width - indent.length) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines.join(`\n${indent}`);
}

/**
 * The checklist file the export writes into the mod folder ({@link GAME_TESTS_FILE}): plain text, the mod's own tests
 * by the item that needs them, then the ones every mod has. The developer's are left out: whoever opens the folder made
 * or downloaded the mod, and can do none of them; they are in {@link GAME_TEST_DOC}. Not in the mod's file list, so the
 * game never reads it.
 */
export function renderGameTestChecklist(project: ModProject, entries: readonly GameTestEntry[]): string {
  const p = project.properties;
  const groups = gameTestGroups(entries);
  const every = entries.filter((e) => e.everyMod && !e.developer);
  const own = groups.reduce((n, g) => n + g.tests.length, 0);
  const out: string[] = [`Not tried in a game yet: "${p.name}" (version ${p.version})`, ''];
  out.push(
    wrap(
      (own > 0
        ? "Nobody has got round to trying the things below in a game. The game's own files say what should happen, but that was only read. "
        : 'Nothing this mod adds or changes is on the list of things nobody has tried. ') +
        'You need not do anything with this list: it is here in case something in the mod seems off when you play.',
      ''
    ),
    ''
  );
  if (own > 0)
    out.push(wrap('If someone else made this mod, your unit means the unit this mod adds, and the line What is set says what its maker chose.', ''), '');
  out.push('Civilization V never reads this file.', '');
  let n = 0;
  const block = (e: GameTestEntry) => {
    n += 1;
    out.push(`${n}. ${wrap(e.steps, '   ')}`);
    if (e.chosen.length > 0) out.push(`   ${wrap(`What is set: ${e.chosen.join('. ')}.`, '   ')}`);
    out.push(`   ${wrap(`What should happen: ${e.claim}`, '   ')}`);
    out.push('');
  };
  for (const g of groups) {
    out.push(`For ${g.for} (${g.tests.length}):`, '');
    for (const e of g.tests) block(e);
  }
  if (every.length > 0) {
    out.push(`For any mod (${every.length}):`, '');
    for (const e of every) block(e);
  }
  return out.join('\n') + '\n';
}
