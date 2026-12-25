/**
 * The game tests as data: the table of
 * docs/game-tests.md is the one list, read by src/core/gameTests.ts. This file
 * checks the table's form (five cells, subjects that name what exists, plain words
 * in the cell a player reads), keeps src/core/gameTests.generated.ts made from it
 * (UPDATE_GAME_TESTS=1 writes it), and checks which tests a project's content
 * brings into its checklist, and the checklist file the export writes beside the
 * .modinfo, outside its file list.
 */

import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gameTables } from '../src/core/gameTables.generated';
import { GAME_TESTS } from '../src/core/gameTests.generated';
import { GAME_TEST_DOC, GAME_TESTS_FILE, gameTestGroups, gameTestsFor, parseGameTestTable, parseSubject, playerClaim, renderGameTestChecklist, type GameTestRow } from '../src/core/gameTests';
import { TEST_CHOICES } from '../src/core/gameTestChoices';
import { METHOD_CATALOG } from '../src/core/methodCatalog';
import { COMPONENT_KINDS } from '../src/core/registry';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { areaAssets } from '../src/core/schema/areas';
import { audioPlaces } from '../src/core/art/audio';
import { purposes } from '../src/core/packFiles';
import * as base from '../src/core/schema/civ5db.generated';
import { DLC_PACKAGES } from '../src/core/schema/packages';
import { KEPT_KINDS, SCRIPT_KINDS } from '../src/core/gameplay';
import { newBuilding, newCivilization, newGameProject, newImprovement, newProject, newPromotion, newResource, newTweak, newUnit } from '../src/core/factory';
import { kindTable } from '../src/core/itemView';
import { componentTypeName } from '../src/core/ids';
import { loadProject } from '../src/core/migrate';
import { buildMod } from '../src/core/build';
import { validateProject } from '../src/core/validate';
import type { ModProject, NewKind } from '../src/core/types';

const ROOT = process.cwd();
const UPDATE = process.env.UPDATE_GAME_TESTS === '1';
const GENERATED = join(ROOT, 'src/core/gameTests.generated.ts');
const parsed = parseGameTestTable(readFileSync(join(ROOT, GAME_TEST_DOC), 'utf8'));

/** The game names of a table's rows (its Type, else its Name column), from the database export. */
function rowNames(table: string): Set<string> | undefined {
  const file = join(ROOT, 'docs/reference/civ5db', `${table}.csv`);
  if (!existsSync(file)) return undefined;
  const [head, ...lines] = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  const cols = head!.split(',');
  const at = cols.indexOf('Type') >= 0 ? cols.indexOf('Type') : cols.indexOf('Name');
  return at < 0 ? undefined : new Set(lines.map((l) => l.split(',')[at]!));
}

const KINDS = new Set<string>(COMPONENT_KINDS.filter((k) => k !== 'tweak'));
const AREAS = new Map(TWEAK_TARGETS.map((t) => [t.target as string, t.table]));
const PLACES = new Set<string>([
  ...[...KINDS].flatMap((k) => areaAssets(k as NewKind, 'new').map((a) => a.place)),
  ...TWEAK_TARGETS.filter((t) => t.target !== 'defines').flatMap((t) => areaAssets(t.target, 'existing').map((a) => a.place)),
  'leader.icon',
  'leader.scene',
]);
const SOUNDS = new Set<string>([...KINDS, ...AREAS.keys()].flatMap((k) => [...audioPlaces(k, 'new'), ...audioPlaces(k, 'existing')].map((a) => a.place)));
const METHODS = new Set(METHOD_CATALOG.map((m) => m.id));
const RULES = new Set<string>([...SCRIPT_KINDS, ...KEPT_KINDS]);
const PROPERTIES = new Set([...Object.keys(newProject('Probe', 'x').properties), 'pictureFiles', 'typePrefix']);

/** What is wrong with the names a subject uses (a table, column, kind, area, way, place, use or rule that does not exist). */
function nameProblems(text: string): string[] {
  const s = parseSubject(text);
  if (typeof s === 'string') return [s];
  if (s.kind !== 'parts') return [];
  const out: string[] = [];
  const column = (table: string, col: string) => {
    if (table === 'Defines') return rowNames('Defines')?.has(col) ? null : `no game rule ${col}`;
    return gameTables[table]?.includes(col) ? null : `${table} has no column ${col}`;
  };
  for (const p of s.groups.flat()) {
    if (p.kind === 'marker') {
      const known: Record<string, boolean> = {
        new: KINDS.has(p.name),
        change: AREAS.has(p.name),
        method: METHODS.has(p.name),
        picture: PLACES.has(p.name),
        pack: Object.hasOwn(purposes, p.name),
        rule: RULES.has(p.name),
        property: PROPERTIES.has(p.name) || /^packages\.\w+$/.test(p.name),
        package: DLC_PACKAGES.some((d) => d.id === p.name),
        text: ['non-ascii', 'translated', 'translated-lines', 'plural-name', 'name-grammar', 'missing-language'].includes(p.name),
        sound: SOUNDS.has(p.name),
        value: p.name === 'number' || p.name === 'upgrades',
      };
      if (!known[p.prefix]) out.push(`${p.prefix}:${p.name} does not exist`);
      if (p.value && p.prefix === 'pack' && !(p.name === 'map' && ['script', 'worldbuilder'].includes(p.value))) out.push(`pack:${p.name}=${p.value} does not exist`);
      if (p.value && (p.prefix === 'new' || p.prefix === 'change')) {
        const table = p.prefix === 'new' ? kindTable(p.name as NewKind) : AREAS.get(p.name);
        const names = table ? rowNames(table) : undefined;
        if (names && !names.has(p.value)) out.push(`${table} has no row ${p.value}`);
      }
      continue;
    }
    const table = p.table;
    if (!gameTables[table] && table !== 'Defines') {
      out.push(`no game table ${table}`);
      continue;
    }
    if (p.column) {
      const c = column(table, p.column);
      if (c) out.push(c);
    }
    if (p.ref) {
      if (!gameTables[p.ref.table]) out.push(`no game table ${p.ref.table}`);
      else if (!gameTables[p.ref.table]!.includes(p.ref.column)) out.push(`${p.ref.table} has no column ${p.ref.column}`);
    }
  }
  return out;
}

/**
 * The words a player must not read in the cell they read (as tests/beginner-words.test.tsx refuses them, and more:
 * column names, file paths, exe offsets and the developer's tools), log names allowed.
 */
const TABLE_NAMES = Object.keys(gameTables).filter((t) => t.includes('_') || /[a-z][A-Z]/.test(t));
const COLUMN_NAMES = [...new Set(Object.values(gameTables).flat())].filter((c) => c.includes('_') || /[a-z][A-Z]/.test(c));
const TOOLS = /\bFireTuner\b|\bautoplay|\bAI log|\bLua console|strategy log|flavour log|tactical log|operations log|specialisation log/i;
function rawWords(text: string): string[] {
  const t = text.replace(/\b(?:Lua|xml|Database|Modding|stopwatch)\.log\b/gi, '');
  const hits: string[] = [];
  const raw = /\b[A-Z]{3,}_[A-Z_]+\b/.exec(t);
  if (raw) hits.push(raw[0]);
  const table = TABLE_NAMES.find((n) => new RegExp(`\\b${n}\\b`).test(t));
  if (table) hits.push(table);
  const column = COLUMN_NAMES.find((n) => new RegExp(`\\b${n}\\b`).test(t));
  if (column) hits.push(column);
  for (const re of [/\bSQL\b/, /\bXML\b/, /\.modinfo\b/i, /\bLua\b/, /\bclon(e|ed|es|ing)\b/i, /\bno-ops?\b/i, /\b(?:SQL|XML|Art)\/\S+/, /\S+\.(?:sql|xml|dds|lua|cpp|h|fpk|ggxml|ftsxml|civ5map|civ5pkg|ani|exe|ts)\b/i, /\b0x[0-9a-f]+\b/i, /`/, TOOLS, /\bG\d+\b/]) {
    const m = re.exec(t);
    if (m) hits.push(m[0]);
  }
  return hits;
}

// ---------------------------------------------------------------------------
// What a player may read: a test's steps and claim, in Health and in the mod folder: no
// item the mod does not have, no contradiction, nothing of 5CAM's own history.

/** A test some mod brings into a player's list: not played yet, not the developer's, and tied to what a mod writes. */
const forPlayer = (r: GameTestRow) => !r.seen && !r.developer && r.subjects.some((s) => s !== 'none');
const PLAYER_ROWS = parsed.rows.filter(forPlayer);

/** Items made up for a test's first wording: no player's mod has them. */
const MADE_UP = /\b(?:Helium|Plantain|Falcon|Mace|Lacquer|Mercenar(?:y|ies)|Orbital|Refit|Some gold|Population lead)\b/;
/** What only whoever works on 5CAM can use: where a claim was read or checked, and when. */
const GROUNDS: readonly RegExp[] = [
  /\b(?:src|tests|docs|scripts|Assets|Resource|DLC)\/\S*/, // a path
  /\b\w+\.\w+:\d+/, // file:line
  /\b\d{3,5}-\d{3,5}\b/, // a range of source lines
  /\bCv[A-Z]\w+|\w+::\w+|\w+\(\)/, // the game’s code
  /\b(?:19|20)\d\d-\d\d(?:-\d\d)?\b/, // a date
  /\bphase \d+|\bdesign[- ](?:check|test|report)|\bread, not run|\bsettled by|\bnot run\b|\breview round|§|\bskill\b|\bspecs?\b/i,
  /\b5CAM\b|\bthe (?:first )?export\b|\bthe default since\b/i,
  /\b\w+\.log\b/i,
  /[—–]/,
];
/** Steps that make, change or export something: a player tests the mod as it is. */
const MAKING = /(?:^|[.;:,] |\bthen )(?:[Mm]ake|[Ii]mport|[Ee]xport|[Cc]reate|[Aa]dd|[Dd]elete|[Rr]ename|[Rr]emove|[Rr]eopen|[Cc]hoose Change)\b(?! the Great Work)|\bbased on (?:the )?[A-Z]|\b(?:test|hand-made|scratch|second) (?:mod|item|copy)\b|\bunder Mod properties\b/;
/** How a step starts: with what to do. A note such as "A Warrior with a promotion, upgraded" is not a step. */
const DOING =
  /^(?:Adopt|Attack|Be|Build|Capture|Compare|Create|Dig|Embark|End|Enter|Fight|Find|Finish|Found|Get|Give a unit|Give your|Hover|Improve|Let|Look|Meet|Move|Note|Once|Open|Order|Pick|Play|Press|Propose|Put|Reach|Read|Research|Select|Set the game|Start|Switch|Take|Trade|Train|Try|Turn|Upgrade|Visit|Watch|When|Win|Work)\b/;

/** The game's own items by name (units, buildings, technologies, resources, …), longest first. */
const BASE_ITEMS: ReadonlyMap<string, string[]> = (() => {
  const out = new Map<string, string[]>();
  const lists = [
    base.DB_UNITS, base.DB_BUILDINGS, base.DB_PROMOTIONS, base.DB_TECHNOLOGIES, base.DB_CIVILIZATIONS, base.DB_POLICIES, base.DB_POLICY_BRANCHES, base.DB_BELIEFS,
    base.DB_RESOURCES, base.DB_IMPROVEMENTS, base.DB_FEATURES, base.DB_RELIGIONS, base.DB_GAME_SPEEDS, base.DB_HANDICAPS, base.DB_PROJECTS, base.DB_VICTORIES, base.DB_RESOLUTIONS,
    base.DB_LEAGUE_PROJECTS, base.DB_CITY_STATES, base.DB_GREAT_WORKS, base.DB_PROCESSES, base.DB_UNIT_COMBATS,
  ] as readonly (readonly { type: string; label?: string; name?: string }[])[];
  for (const row of lists.flat()) {
    const name = (row.label ?? row.name ?? '').replace(/ \(.*\)$/, '');
    if (name) out.set(name, [...(out.get(name) ?? []), row.type]);
  }
  return out;
})();
/** Items of the game any player's test may name: every game has them, or the word is not the item's name there. */
const COMMON_ITEMS = new Set(['Gold', 'Settler', 'Worker', 'Ancient Ruins', 'Research', 'Order']);
/** Items one test may name, because what its subjects are about is tied to them. */
const TIED_ITEMS: Readonly<Record<string, readonly string[]>> = {
  G33: ['Palace'], // the row it is about is the Palace's
  G48: ['Great Writer'], // the only unit that makes a writing
  G49: ['Great Musician'], // the only unit that makes music
  G50: ['Archaeologist'], // the only unit that digs
  G54: ['Great Artist'], // the only unit that makes a painting
  G56: ['Standard'], // a map size, large enough for one religion more
  G192: ['Quick', 'Marathon'], // two game speeds to compare
  G276: ['Time victory'], // what is no longer given
  G287: ['World Leader'], // the vote that is not held
  G304: ['Camp'], // barbarian camps, not the improvement
  G632: ['Standard'], // the game speed the numbers are told for
  G499: ['Fishing Boats'], // the build it is about
};
/** The game's items a player's test names that neither its subjects nor the lists above account for. */
function strangeItems(id: string, text: string, subjects: readonly string[]): string[] {
  const about = subjects.join(' ');
  const named = (name: string) => new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?![\\w-])`).test(text);
  return [...BASE_ITEMS]
    .filter(([name, types]) => named(name) && !COMMON_ITEMS.has(name) && !TIED_ITEMS[id]?.includes(name) && !types.some((t) => about.includes(t)))
    .map(([name]) => name);
}
/** A name in quotation marks, straight or curly. */
const quoted = (text: string): string[] => [...text.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => m[1]!);

/** What is wrong with words a player reads, whichever part of a test they are. */
const wordProblems = (text: string): string[] => [...rawWords(text), ...[MADE_UP, ...GROUNDS].flatMap((re) => re.exec(text)?.[0] ?? [])];
/** What is wrong with a test's steps, besides its words. */
const stepProblems = (text: string): string[] => [...(DOING.test(text) ? [] : [`starts “${text.slice(0, 20)}”`]), ...(MAKING.exec(text)?.[0] ? [`has the player make something: "${MAKING.exec(text)![0]}"`] : [])];
/** Everything wrong with a player's test. */
function playerProblems(r: Pick<GameTestRow, 'id' | 'steps' | 'claim' | 'subjects'>): string[] {
  const whole = `${r.steps}\n${r.claim}`;
  return [
    ...stepProblems(r.steps),
    ...wordProblems(whole),
    ...strangeItems(r.id, whole, r.subjects).map((n) => `names ${n}, which its subjects are not about`),
    ...quoted(whole).map((q) => `quotes “${q}”`),
    ...[r.steps, r.claim].filter((x) => !/[.?!]$/.test(x)).map((x) => `does not end: "${x.slice(-20)}"`),
  ];
}

function renderGenerated(rows: readonly GameTestRow[]): string {
  return [
    '// Generated from docs/game-tests.md by tests/game-tests.test.ts',
    '// (UPDATE_GAME_TESTS=1 npx vitest run tests/game-tests.test.ts). Do not edit: edit the table.',
    "import type { GameTestRow } from './gameTests';",
    '',
    'export const GAME_TESTS: readonly GameTestRow[] = [',
    // What a claim rests on stays in the table.
    ...rows.map((r) => `  ${JSON.stringify({ ...r, grounds: undefined })},`),
    '];',
    '',
  ].join('\n');
}

describe('the game-test table (docs/game-tests.md)', () => {
  it('has five cells and subjects in every G-row', () => {
    expect(parsed.problems).toEqual([]);
    expect(parsed.rows.length).toBeGreaterThan(250);
    // A row numbered G514b was once skipped without a word, so no mod's list had it.
    expect(parseGameTestTable('## The list\n| G514b | It shows. | not run | Look at it. | `all` |').problems).toHaveLength(1);
  });

  it('names only tables, columns, kinds, areas, ways, places and uses that exist', () => {
    const problems = parsed.rows.flatMap((r) => r.subjects.flatMap((s) => nameProblems(s).map((p) => `${r.id} \`${s}\`: ${p}`)));
    expect(problems).toEqual([]);
  });

  it('says "none" alone, never beside another subject', () => {
    expect(parsed.rows.filter((r) => r.subjects.length > 1 && r.subjects.some((s) => s === 'none' || s === 'all')).map((r) => r.id)).toEqual([]);
  });

  it('words what to do plainly, in full, where a mod can bring the test in for a player (the player reads that cell)', () => {
    const forPlayers = parsed.rows.filter((r) => !r.seen && !r.developer && !(r.subjects.length === 1 && r.subjects[0] === 'none'));
    const bad = forPlayers.flatMap((r) => rawWords(r.steps).map((w) => `${r.id}: ${w}`));
    expect(bad).toEqual([]);
  });

  it('shows a player the claim without the notes on where it was worked out', () => {
    const bad = parsed.rows.filter((r) => /§|docs\/|\bspecs?\b/i.test(playerClaim(r.claim))).map((r) => `${r.id}: ${playerClaim(r.claim)}`);
    expect(bad).toEqual([]);
  });

  it('gives a player only what they can do with their own mod, in plain words, with nothing of how it was worked out', () => {
    expect(PLAYER_ROWS.length).toBeGreaterThan(200);
    const bad = PLAYER_ROWS.flatMap((r) => playerProblems({ ...r, claim: playerClaim(r.claim) }).map((p) => `${r.id}: ${p}`));
    expect(bad).toEqual([]);
  });

  it('would have refused what players were shown before (the checks above, tried on the old words)', () => {
    const old = (steps: string, claim: string, subjects: string[]) => playerProblems({ id: 'G0', steps, claim, subjects }).join('; ');
    const good = 'Look for it.';
    const claimed = 'It is there.';
    // Steps about an item the mod does not have.
    expect(old('Make a strategic resource “Helium” based on Uranium, and import a PNG.', claimed, ['pack:glyph'])).toMatch(/make something.*Helium.*names Uranium.*quotes/);
    expect(old('A resource “Plantain” based on Bananas (it keeps jungle). Start a game on the Earth map.', claimed, ['new:resource'])).toMatch(/starts “A resource.*Plantain.*names Bananas/);
    expect(old('Pick Falcon, swap colours and export.', claimed, ['new:civilization & picture:icon'])).toMatch(/make something|Falcon/);
    expect(old('Look at a unique Pikeman and its upgrade.', claimed, ['method:unit.unique_class'])).toMatch(/names Pikeman/);
    expect(old('A 4:3 Dawn of Man PNG with a transparent area: export, start a game and look at that area.', claimed, ['picture:dawnOfMan'])).toMatch(/starts “A 4:3/);
    // Claims about 5CAM's own history and files.
    expect(old(good, 'The first export used an invented shape.', ['pack:glyph'])).toContain('The first export');
    expect(old(good, 'It shows in the right colours, the default since 2020-01-02.', ['picture:dawnOfMan'])).toMatch(/2020-01-02/);
    expect(old(good, 'It has the shape of the game file, checked in tests/project-pack.test.ts.', ['pack:glyph'])).toContain('tests/project-pack.test.ts');
    expect(old(good, 'The unit keeps its upgrade (CvUnit.cpp 9017-9040).', ['all'])).toMatch(/CvUnit/);
    expect(old(good, 'It shows (EndGameMenu.lua:186; read, not run).', ['all'])).toMatch(/read, not run/);
    // The words now shown pass.
    expect(old(good, claimed, ['all'])).toBe('');
  });

  it('keeps the grounds of a claim in the table, out of what the app is given', () => {
    const g469 = parsed.rows.find((r) => r.id === 'G469')!;
    expect(g469.grounds).toContain('IconFontTextures');
    expect(PLAYER_ROWS.filter((r) => !r.grounds).map((r) => r.id)).toEqual([]);
    expect(GAME_TESTS.filter((r) => 'grounds' in r).map((r) => r.id)).toEqual([]);
    expect(readFileSync(GENERATED, 'utf8')).not.toContain('Longer steps');
  });

  it('reads a played test only with its date', () => {
    const told = (state: string) => parseGameTestTable(`## The list\n| G1 | a | ${state} | b | none |`);
    expect(told('seen 2001-01-20: it worked')).toMatchObject({ rows: [{ seen: true }], problems: [] });
    expect(told('not run')).toMatchObject({ rows: [{ seen: false }], problems: [] });
    // Written another way it would stay on every mod's checklist: said, never passed over.
    for (const slip of ['seen it', 'seen 2001-02-30: it worked', 'seen 2001-13-01: it worked', 'seen2001-01-20: it worked', 'Seen 2001-01-20: it worked', 'seen 2001-01-20 it worked']) {
      expect(told(slip).rows[0]!.seen, slip).toBe(false);
      expect(told(slip).problems.join(), slip).toMatch(/^G1 \(line 2\) starts ".*": a played test's state is "seen YYYY-MM-DD:"/);
    }
  });

  it('is what src/core/gameTests.generated.ts holds (UPDATE_GAME_TESTS=1 remakes it)', () => {
    const text = renderGenerated(parsed.rows);
    if (UPDATE) writeFileSync(GENERATED, text);
    expect(readFileSync(GENERATED, 'utf8'), 'run UPDATE_GAME_TESTS=1 npx vitest run tests/game-tests.test.ts').toBe(text);
    expect(GAME_TESTS.length).toBe(parsed.rows.length);
  });
});

const ids = (p: ModProject) => gameTestsFor(p).map((e) => e.id);

describe('a project\'s checklist', () => {
  it('has only the tests every mod shares when the mod is empty', () => {
    const p = newProject('Empty', 'Test');
    const list = gameTestsFor(p);
    expect(list.map((e) => e.id)).toEqual(['G1', 'G2']);
    expect(list.every((e) => e.everyMod)).toBe(true);
  });

  it('brings in the tests from what the mod writes, and names the item that needs each', () => {
    const p = newProject('Tables', 'Test');
    const civ = newCivilization('Pebbleland');
    civ.ext.ability.columns.FreeBuildingOnConquest = 'BUILDING_HARBOR';
    civ.lists = {
      ...civ.lists,
      Civilization_FreeBuildingClasses: { added: [{ BuildingClassType: 'BUILDINGCLASS_MONUMENT' }] },
      Civilization_CityNames: { added: [{ CityName: 'Montréal' }] },
    };
    const unit = newUnit('Cheap Swords');
    unit.columns.HurryCostModifier = -25;
    const ship = newUnit('Net Boat');
    ship.lists = { Unit_Builds: { added: [{ BuildType: 'BUILD_FISHING_BOATS_NO_KILL' }] } };
    const port = newBuilding('Port');
    port.columns.TradeRouteSeaGoldBonus = 300;
    const pasture = newImprovement('Corral');
    pasture.row = { new: 'IMPROVEMENT_PASTURE' };
    p.components.push(civ, unit, ship, port, pasture);
    const list = gameTestsFor(p);
    const of = (id: string) => list.find((e) => e.id === id);
    expect(of('G495')?.for).toEqual(['Cheap Swords']);
    expect(of('G496')?.for).toEqual(['Pebbleland']);
    expect(of('G497')?.for).toEqual(['Port']);
    // The Harbor needs the coast: the captured-city building of a coastal kind.
    expect(of('G498')?.for).toEqual(['Pebbleland']);
    expect(of('G499')?.for).toEqual(['Net Boat']);
    expect(of('G500')?.for).toEqual(['Corral']);
    expect(of('G501')?.for).toEqual(['Pebbleland']);
    expect(of('G101')?.for).toEqual(['Pebbleland']);
    expect(of('G105')).toBeUndefined();
    // Its own first, by number; then every mod's.
    expect(list.slice(-2).map((e) => e.id)).toEqual(['G1', 'G2']);
  });

  it('leaves out what the mod does not write: -1 (the game\'s own "cannot be bought"), the Palace, a plain city name', () => {
    const p = newProject('Plain', 'Test');
    const unit = newUnit('Rare');
    unit.columns.HurryCostModifier = 20;
    const civ = newCivilization('Plainland');
    civ.lists = { ...civ.lists, Civilization_CityNames: { added: [{ CityName: 'Montreal' }] } };
    p.components.push(unit, civ);
    expect(ids(p)).not.toContain('G495');
    expect(ids(p)).not.toContain('G496');
    expect(ids(p)).not.toContain('G501');
    unit.columns.HurryCostModifier = -1;
    expect(ids(p)).toContain('G495');
  });

  it('reads a change to the game, a removed row and a seen test', () => {
    const p = newProject('Changes', 'Test');
    const route = newTweak('Faster roads');
    Object.assign(route, { area: 'route', row: { existing: 'ROUTE_ROAD' }, columns: { Movement: 20 } });
    const civ = newCivilization('No Palace');
    civ.lists = { ...civ.lists, Civilization_FreeBuildingClasses: { removed: [{ BuildingClassType: 'BUILDINGCLASS_PALACE' }] } };
    p.components.push(route, civ);
    expect(ids(p)).toEqual(expect.arrayContaining(['G140', 'G33']));
    const seen = GAME_TESTS.map((r) => (r.id === 'G140' ? { ...r, seen: true } : r));
    expect(gameTestsFor(p, undefined, seen).map((e) => e.id)).not.toContain('G140');
  });
});

describe('subjects joined on one item (&), and values that name the mod’s own items (:own)', () => {
  it('needs the icon on the change itself for "change:unit & picture:icon", and a project of the mod’s own for G37', () => {
    const p = newProject('Joins', 'Test');
    const change = newTweak('Warrior changes');
    change.columns = { Combat: 9 };
    const civ = newCivilization('Iconic');
    civ.assets = { icon: 'asset-1' };
    p.components.push(change, civ);
    expect(ids(p)).not.toContain('G340');
    change.assets = { icon: 'asset-2' };
    expect(gameTestsFor(p).find((e) => e.id === 'G340')?.for).toEqual(['Warrior changes']);
    // G37: a unit that needs a project + a new project, two items.
    const unit = newUnit('Project Guard');
    unit.columns.ProjectPrereq = 'PROJECT_MANHATTAN_PROJECT';
    const dig = newGameProject('Big Dig');
    p.components.push(unit, dig);
    // G37 is about a project of this mod's own: the game's Manhattan Project beside a new project does not bring it in.
    expect(ids(p)).not.toContain('G37');
    unit.columns.ProjectPrereq = componentTypeName('project', dig, '');
    expect(gameTestsFor(p).find((e) => e.id === 'G37')?.for).toEqual(['Project Guard']);
  });
});

describe('matching a mod with the tests it needs', () => {
  it('reads 0 and No as not set unless the subject tests the value', () => {
    const p = newProject('Zero', 'Test');
    const imp = newImprovement('Open Field');
    imp.columns.NoTwoAdjacent = 0;
    p.components.push(imp);
    expect(ids(p)).not.toContain('G115');
    imp.columns.NoTwoAdjacent = 1;
    expect(ids(p)).toContain('G115');
  });

  it('follows the mod’s own chain of bases (a copy of a copy of the Pasture), and an own look stops G500', () => {
    const p = newProject('Chain', 'Test');
    const first = newImprovement('Corral');
    first.row = { new: 'IMPROVEMENT_PASTURE' };
    p.components.push(first);
    const second = newImprovement('Big Corral');
    second.row = { new: componentTypeName('improvement', first, '') };
    p.components.push(second);
    expect(gameTestsFor(p).find((e) => e.id === 'G500')?.for).toEqual(['Corral', 'Big Corral']);
    second.columns.ArtDefineTag = 'ART_DEF_IMPROVEMENT_FARM';
    expect(gameTestsFor(p).find((e) => e.id === 'G500')?.for).toEqual(['Corral']);
  });

  it('counts a name with a letter outside plain English (a civilization named Québec) for G501', () => {
    const p = newProject('Names', 'Test');
    p.components.push(newCivilization('Québec'));
    expect(gameTestsFor(p).find((e) => e.id === 'G501')?.for).toEqual(['Québec']);
  });

  it('reads the value an item ends with (@): a copy of a luxury is a luxury for G15, a copy of a bonus is not', () => {
    const p = newProject('Ends', 'Test');
    const res = newResource('Blue Plums');
    res.row = { new: 'RESOURCE_TRUFFLES' };
    p.components.push(res);
    expect(ids(p)).toContain('G15');
    res.row = { new: 'RESOURCE_WHEAT' };
    expect(ids(p)).not.toContain('G15');
  });

  it('leaves a test for the developer out of the player groups and out of the file', () => {
    const p = newProject('Leanings', 'Test');
    const change = newTweak('Losing money');
    Object.assign(change, { area: 'economicStrategy', row: { existing: 'ECONOMICAISTRATEGY_LOSING_MONEY' }, columns: { CheckTriggerTurnCount: 0 } });
    p.components.push(change);
    const list = gameTestsFor(p);
    const g385 = list.find((e) => e.id === 'G385')!;
    expect(g385.developer).toBe(true);
    expect(gameTestGroups(list).flatMap((g) => g.tests.map((t) => t.id))).not.toContain('G385');
    const file = renderGameTestChecklist(p, list);
    expect(file).not.toMatch(/G385|FireTuner|developer/i);
    expect(file).toContain('For Losing money');
  });

  it('gives the example tile improvement (a copy of the Fishing Boats) G500', () => {
    const kelp = loadProject(JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/examples/kelp-farm/project.5cam.json'), 'utf8')));
    expect(gameTestsFor(kelp).map((e) => e.id)).toContain('G500');
  });
});

describe('validation that goes with G495 and G499', () => {
  const issues = (p: ModProject, name: string) => validateProject(p).filter((i) => i.message.startsWith(`“${name}”`));
  it('refuses a gold price change below -100 (the price would pay the buyer) and warns from -90 to -100', () => {
    const p = newProject('Prices', 'Test');
    const unit = newUnit('Free Sword');
    const hall = newBuilding('Free Hall');
    p.components.push(unit, hall);
    unit.columns.HurryCostModifier = -150;
    hall.columns.HurryCostModifier = -101;
    expect(issues(p, 'Free Sword').filter((i) => i.severity === 'error' && /gives the buyer gold/.test(i.message))).toHaveLength(1);
    expect(issues(p, 'Free Hall').filter((i) => i.severity === 'error' && /gives the buyer gold/.test(i.message))).toHaveLength(1);
    unit.columns.HurryCostModifier = -95;
    expect(issues(p, 'Free Sword').filter((i) => /rounds a gold price down/.test(i.message)).map((i) => i.severity)).toEqual(['warning']);
    unit.columns.HurryCostModifier = -25;
    expect(issues(p, 'Free Sword').filter((i) => /gold price|buyer gold/.test(i.message))).toEqual([]);
    unit.columns.HurryCostModifier = -1;
    expect(issues(p, 'Free Sword').filter((i) => /gold price|buyer gold/.test(i.message))).toEqual([]);
  });

  it('warns on a unit that can build improvements with a building speed of 0', () => {
    const p = newProject('Builders', 'Test');
    const boat = newUnit('Net Boat');
    boat.lists = { Unit_Builds: { added: [{ BuildType: 'BUILD_FISHING_BOATS_NO_KILL' }] } };
    boat.columns.WorkRate = 0;
    p.components.push(boat);
    expect(issues(p, 'Net Boat').filter((i) => /never finishes one/.test(i.message)).map((i) => i.severity)).toEqual(['warning']);
    boat.columns.WorkRate = 100;
    expect(issues(p, 'Net Boat').filter((i) => /never finishes one/.test(i.message))).toEqual([]);
  });
});

describe('the example project\'s checklist (tests/fixtures/examples/frontier-folk)', () => {
  const project = loadProject(JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/examples/frontier-folk/project.5cam.json'), 'utf8')));
  const list = gameTestsFor(project);

  it('lists the tests its civilization, unit and building need', () => {
    expect(list.map((e) => e.id)).toEqual(expect.arrayContaining(['G35', 'G44', 'G119', 'G1', 'G2']));
    expect(list.filter((e) => !e.everyMod && e.for.length === 0).map((e) => e.id)).toEqual([]);
  });

  it('is written beside the .modinfo as plain text the game never reads', () => {
    const built = buildMod(project, () => {
      throw new Error('no art in this example');
    });
    const file = built.files.find((f) => f.path === GAME_TESTS_FILE);
    expect(file?.content).toBe(renderGameTestChecklist(project, list));
    expect(file).toMatchObject({ importIntoVFS: false, updateDatabase: false });
    const modinfo = String(built.files.find((f) => f.path === built.modinfoFileName)!.content);
    expect(modinfo).not.toContain(GAME_TESTS_FILE);
    expect(String(file!.content)).toMatch(/For Frontier Folk \(\d+\):\n\n1\. Found a city/);
    expect(String(file!.content)).toContain('Nobody has got round to trying');
  });
});

describe('subjects tightened so that a test comes only with what it is about', () => {
  it('a scattered resource is not said to be on no map (G4, G473 against G524)', () => {
    const p = newProject('Resources', 'Test');
    const still = newResource('Quiet Berries');
    const spread = newResource('Loud Berries');
    spread.ext.scatterPerCivilization = 1;
    p.components.push(still, spread);
    const of = (id: string) => gameTestsFor(p).find((e) => e.id === id)?.for;
    expect(of('G4')).toEqual(['Quiet Berries']);
    expect(of('G473')).toEqual(['Quiet Berries']);
    expect(of('G524')).toEqual(['Loud Berries']);
  });

  it('a small symbol in text brings in G469 only when it was imported for a new resource', () => {
    const p = newProject('Symbols', 'Test');
    const res = newResource('Quiet Berries');
    p.components.push(res);
    expect(ids(p)).not.toContain('G417');
    expect(ids(p)).not.toContain('G469');
    p.pack = { files: [{ purpose: 'glyph', name: 'berry.png', target: res.id, sourceAssetId: 'a' }] } as unknown as NonNullable<ModProject['pack']>;
    expect(gameTestsFor(p).find((e) => e.id === 'G469')?.for).toEqual(['Quiet Berries']);
  });

  it('a promotion kept by an upgrade is tried only where a unit that has it can be upgraded and keeps it (G110)', () => {
    const p = newProject('Ranks', 'Test');
    const rank = newPromotion('Old Guard');
    rank.columns = { ...rank.columns, CannotBeChosen: 1 };
    rank.lists = {};
    const robot = newUnit('Giant');
    robot.row = { new: 'UNIT_MECH' };
    robot.lists = { Unit_FreePromotions: { added: [{ PromotionType: componentTypeName('promotion', rank, '') }] } };
    p.components.push(rank, robot);
    expect(ids(p)).not.toContain('G110');
    // The Warrior has a next unit.
    robot.row = { new: 'UNIT_WARRIOR' };
    expect(ids(p)).toContain('G110');
    rank.columns.LostWithUpgrade = 1;
    expect(ids(p)).not.toContain('G110');
    // Picked on level-up, any unit of its kinds may have it.
    robot.row = { new: 'UNIT_MECH' };
    rank.columns = {};
    rank.row = { new: 'PROMOTION_SHOCK_1' };
    expect(ids(p)).toContain('G110');
  });

  it('a map script and a WorldBuilder map each bring in their own tests', () => {
    const p = newProject('Maps', 'Test');
    const file = (name: string) => ({ files: [{ purpose: 'map', name, target: '', sourceAssetId: 'a' }] }) as unknown as NonNullable<ModProject['pack']>;
    p.pack = file('Rings.lua');
    expect(ids(p)).toEqual(expect.arrayContaining(['G412', 'G433']));
    expect(ids(p)).not.toContain('G413');
    p.pack = file('Rings.Civ5Map');
    expect(ids(p)).toContain('G413');
    expect(ids(p)).not.toContain('G412');
  });

  it('a recording brings in the test of its own place, and the silent one goes (G119, G356, G434)', () => {
    const p = newProject('Sounds', 'Test');
    const civ = newCivilization('Pebbleland');
    p.components.push(civ);
    expect(ids(p)).toContain('G119');
    expect(ids(p)).not.toContain('G356');
    civ.assets = { ...civ.assets, narration: 'asset-1' };
    expect(ids(p)).toContain('G356');
    expect(ids(p)).not.toContain('G119');
    expect(ids(p)).not.toContain('G434');
    civ.assets = { ...civ.assets, leaderAmbience: 'asset-2' };
    expect(ids(p)).toContain('G434');
    // An improvement's sound on the map is not a leader's.
    const q = newProject('Fields', 'Test');
    const field = newImprovement('Open Field');
    field.assets = { ...field.assets, ambience: 'asset-3' };
    q.components.push(field);
    expect(ids(q)).toContain('G432');
    expect(ids(q)).not.toContain('G434');
  });

  it('a change that sets no number brings in no test of its numbers (G12)', () => {
    const p = newProject('Words', 'Test');
    const change = newTweak('Warrior words');
    change.texts = { Civilopedia: 'Old and brave.' };
    p.components.push(change);
    expect(ids(p)).not.toContain('G12');
    change.columns = { Combat: 9 };
    expect(ids(p)).toContain('G12');
  });
});

describe('what the mod sets, told with the test that speaks of it', () => {
  const chosen = (p: ModProject, id: string) => gameTestsFor(p).find((e) => e.id === id)?.chosen;
  const example = (slug: string) => loadProject(JSON.parse(readFileSync(join(ROOT, 'examples', slug, 'project.5cam.json'), 'utf8')));

  it('the example mods: the number, the ground, the languages, the look, the next unit and its resource', () => {
    const canes = example('candy-canes');
    expect(chosen(canes, 'G524')).toEqual(['about 2 tiles for each civilization in the game, on Tundra and Snow, only on flat land']);
    expect(chosen(canes, 'G513')!.join()).toMatch(/French: “.+” \(feminine, plural\).*Russian: /);
    expect(chosen(canes, 'G511')!.join()).toMatch(/^translated into French, .* and Chinese \(Traditional\)$/);
    const pole = example('north-pole');
    expect(chosen(pole, 'G35')).toEqual(['European (like England, France, Germany); compare it with Russia, which it looks like']);
    // The two tests of its music name the music, not its ability.
    expect(chosen(pole, 'G644')).toEqual([expect.stringMatching(/^Music during play: .*England/)]);
    expect(chosen(pole, 'G645')).toEqual([expect.stringMatching(/^Leader music: Poland \(Casimir III\)/)]);
    // A name with other forms in another text is listed once (the Italian Polo Nord).
    for (const line of chosen(pole, 'G513')!.join('; ').split('; ')) {
      const names = [...line.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
      expect(new Set(names).size, line).toBe(names.length);
    }
    expect(chosen(pole, 'G513')!.join()).toContain('“Babbo Natale”');
    expect(chosen(pole, 'G490')).toEqual(['the next unit is the Cavalry, learned with Military Science, and it takes 1 Horses']);
    // The sleigh flies and its promotion is lost with the upgrade: G646 and G647, and not G110.
    expect(gameTestsFor(pole).map((x) => x.id)).toEqual(expect.arrayContaining(['G646', 'G647']));
    expect(gameTestsFor(pole).map((x) => x.id)).not.toContain('G110');
    expect(chosen(pole, 'G501')).toEqual(['The North Pole: Drøbak', 'Reindeer Sleigh: Sámi']);
    // The file says it too, between what to do and what should happen.
    expect(renderGameTestChecklist(canes, gameTestsFor(canes)).replace(/\s+/g, ' ')).toMatch(/What is set: about 2 tiles for each civilization in the game, .* What should happen: /);
  });

  it('what a mod is built around has a test of its own, only when the mod has it', () => {
    const pole = ids(example('north-pole'));
    expect(pole).toEqual(expect.arrayContaining(['G632', 'G633', 'G635', 'G636', 'G637', 'G638', 'G639', 'G641']));
    expect(chosen(example('north-pole'), 'G632')!.join()).toMatch(/falls by 0\.75 a turn .* comes back by 1\.5 /);
    expect(chosen(example('north-pole'), 'G636')).toEqual(['Yields from worked terrain: +1 Production (Tundra); +1 Production (Snow)']);
    // The sleigh sees farther by the game's own promotion, not by one of the mod's.
    expect(pole).not.toContain('G634');
    const far = newPromotion('Far Eyes');
    far.columns = { ...far.columns, VisibilityChange: 1 };
    const eyes = newProject('Eyes', 'Test');
    eyes.components.push(far);
    expect(ids(eyes)).toContain('G634');
    // Nothing of its ability is left for the test of the other effects.
    expect(pole).not.toContain('G642');
    const plain = newProject('Plain', 'Test');
    plain.components.push(newCivilization('Plainland'), newBuilding('Hall'), newUnit('Guard'), newResource('Reeds'));
    for (const id of ['G632', 'G633', 'G634', 'G635', 'G636', 'G637', 'G638', 'G639', 'G642']) expect(ids(plain), id).not.toContain(id);
  });

  it('a language with no words of the mod’s own is looked for only while there is one (G510)', () => {
    const canes = example('candy-canes');
    expect(ids(canes)).not.toContain('G510');
    for (const c of canes.components) for (const t of c.translations ?? []) delete t.words.pl_PL;
    expect(chosen(canes, 'G510')).toEqual(['it has no words in Polish']);
  });

  it('a plural name is read where the game’s sentences ask for it', () => {
    const p = newProject('Many', 'Test');
    const wonder = newBuilding('Twin Towers');
    wonder.ext.availability = { mode: 'wonder' };
    const all = [newCivilization('The Elves'), wonder, newBuilding('Barns'), newUnit('Riders'), { ...newResource('Plums'), row: { new: 'RESOURCE_TRUFFLES' } }, { ...newResource('Oats'), row: { new: 'RESOURCE_WHEAT' } }];
    p.components.push(...(all.map((c) => ({ ...c, namePlural: true })) as typeof p.components));
    const whom = (id: string) => gameTestsFor(p).find((e) => e.id === id)?.for;
    expect([whom('G526'), whom('G630'), whom('G631')]).toEqual([['The Elves'], ['Twin Towers'], ['Plums']]);
  });

  it('a unit that is never upgraded has no test of its upgrade (G490)', () => {
    const p = newProject('Last', 'Test');
    const civ = newCivilization('Finland Two');
    const last = newUnit('Last Robot');
    last.row = { new: 'UNIT_MECH' };
    last.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    p.components.push(civ, last);
    expect(ids(p)).not.toContain('G490');
    last.row = { new: 'UNIT_KNIGHT' };
    expect(ids(p)).toContain('G490');
  });

  it('names only things that exist, in words', () => {
    const rows = new Map(GAME_TESTS.map((r) => [r.id, r]));
    expect(Object.keys(TEST_CHOICES).filter((id) => !rows.has(id) || rows.get(id)!.developer)).toEqual([]);
    const p = newProject('Loud', 'Test');
    const unit = newUnit('Rider');
    unit.columns = { Moves: 5, Class: 'UNITCLASS_WARRIOR', HurryCostModifier: -1, PrereqTech: 'TECH_SAILING' };
    p.components.push(unit);
    expect(chosen(p, 'G643')).toEqual(['Moves: 5; Unlocked by technology: Sailing']);
  });
});

describe('a leader\'s translated lines', () => {
  it('bring the test of the lines in another language only when one of them is translated', () => {
    const at = join(ROOT, 'tests/fixtures/examples/frontier-folk/project.5cam.json');
    const project = loadProject(JSON.parse(readFileSync(at, 'utf8')));
    const lists = (p: typeof project) => gameTestsFor(p).map((x) => x.id);
    expect(lists(project)).toContain('G47');
    // Its other words stay translated: they are not a leader's lines.
    const without = structuredClone(project);
    for (const c of without.components) if (c.translations) c.translations = c.translations.filter((x) => !/^TXT_KEY_LEADER_\{LEADER\}_/.test(x.key));
    expect(without.components.some((c) => (c.translations ?? []).length > 0)).toBe(true);
    expect(lists(without)).not.toContain('G47');
  });
});

describe('the lists of real projects', () => {
  const read = (dir: string) => readdirSync(join(ROOT, dir)).filter((n) => existsSync(join(ROOT, dir, n, 'project.5cam.json'))).map((n) => `${dir}/${n}`);
  const projects = [...read('examples'), ...read('tests/fixtures/examples')];

  it('covers both examples and the fixtures', () => {
    expect(projects).toEqual(expect.arrayContaining(['examples/north-pole', 'examples/candy-canes', 'tests/fixtures/examples/kelp-farm']));
    expect(projects.length).toBeGreaterThan(10);
  });

  it.each(projects)('%s: names only its own items and the game’s, and is all a player’s', (dir) => {
    const project = loadProject(JSON.parse(readFileSync(join(ROOT, dir, 'project.5cam.json'), 'utf8')));
    const list = gameTestsFor(project);
    const own = new Set(project.components.map((c) => c.name.trim()));
    const shown = list.filter((e) => !e.developer);
    // Whom each test is for is an item of this mod.
    expect(shown.flatMap((e) => e.for).filter((n) => !own.has(n))).toEqual([]);
    const file = renderGameTestChecklist(project, list).replace(/\n\s+/g, ' ');
    // The line on what is set quotes the mod's own words (its translated names).
    const names = quoted(file.replace(/What is set: .*?(?= What should happen: )/g, '')).filter((q) => q !== project.properties.name && !own.has(q) && !BASE_ITEMS.has(q));
    expect(names).toEqual([]);
    // The file as a whole, its own words with it: nothing of 5CAM's own, and no developer's test.
    let words = file;
    for (const name of [project.properties.name, ...own].sort((a, b) => b.length - a.length)) words = words.replaceAll(name, 'it');
    words = words.replace(/\bG\d+\b/g, 'it');
    expect(wordProblems(words)).toEqual([]);
    for (const e of list.filter((x) => x.developer)) expect(file).not.toMatch(new RegExp(`\\. ${e.id}\\b`));
    // No item is told two opposite things.
    for (const [a, b] of [['G4', 'G524'], ['G473', 'G524'], ['G119', 'G356'], ['G19', 'G475']] as const) {
      const [x, y] = [a, b].map((id) => shown.find((e) => e.id === id)?.for ?? []);
      expect(x!.filter((n) => y!.includes(n)), `${a} and ${b}`).toEqual([]);
    }
    // No two tests say the same thing to do.
    expect(new Set(shown.map((e) => e.steps)).size).toBe(shown.length);
  });
});
