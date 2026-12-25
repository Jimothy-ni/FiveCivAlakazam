/**
 * What of the game's database 5CAM can reach, and what it cannot.
 *
 * Compares every table of the all-DLC export (docs/reference/civ5db/*.csv) with
 * what the app can write: the item editors (TABLE_FIELDS), the lists
 * (child-table specs), the changes to the game's own items (TWEAK_TARGETS) and
 * generated data. Partition the rest into verified preset writes,
 * script-managed tables, reference gaps and documented exclusions. The result
 * is docs/db-coverage.md (refresh with UPDATE_DOCS=1).
 */

import { packErrors } from './support/pack';
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reasonNotes } from './support/reasonNotes';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { allChildTableSpecs } from '../src/core/schema/childTables';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { METHOD_CATALOG, type MethodDef } from '../src/core/methodCatalog';
import { allSettings } from '../src/core/settings';
import { MANAGED_COLUMNS } from '../src/core/schema/managedColumns';
import { CLONE_RELATIONSHIPS, cloneChildTables } from '../src/core/schema/cloneCoverage';

const ROOT = process.cwd();
const DOC_PATH = join(ROOT, 'docs/db-coverage.md');

import { newProject, newTweak } from '../src/core/factory';
import { newMapPack } from '../src/core/mapPacks';
import { planPack } from '../src/core/packPlan';
import { exportTables, realDb } from './support/civ5dbReal';
import { gameTables } from '../src/core/gameTables.generated';
import { tableCautions as LEFT_OUT } from '../src/core/schema/tableCautions';
import { GAME_TESTS } from '../src/core/gameTests.generated';
import { parseSubject, subjectTables } from '../src/core/gameTests';

// Only additional tables. Updates to the target item and music registrations
// already belong to the component ledger. Count shared copies once.
const PRESETS = [
  {
    route: '3D model for a unit',
    tables: ['ArtDefine_UnitInfos', 'ArtDefine_UnitInfoMemberInfos', 'ArtDefine_UnitMemberInfos',
      'ArtDefine_UnitMemberCombats', 'ArtDefine_UnitMemberCombatWeapons', 'ArtDefine_StrategicView'],
  },
  {
    route: '3D model for an improvement, resource or feature',
    tables: ['ArtDefine_LandmarkTypes', 'ArtDefine_Landmarks', 'ArtDefine_StrategicView'],
  },
  { route: 'Small icon in text for a resource or religion', tables: ['IconFontTextures', 'IconFontMapping'] },
  { route: 'WorldBuilder map with a size and optional folder', tables: ['Maps', 'Map_Sizes', 'Map_Folders'] },
  // docs/reference/game-code/art-sounds-map-scripts.md "Audio_3DSounds".
  { route: 'Sound a model plays', tables: ['Audio_3DSounds'] },
];
const presetTables = new Set(PRESETS.flatMap(g => g.tables));
const scriptTables = ['MapScripts', 'MapScriptOptions', 'MapScriptOptionPossibleValues', 'MapScriptRequiredDLC'];
/**
 * Tables with no reason yet:
 * none. A new group needs one.
 */
const GAPS: { group: string; tables: string[] }[] = [];

/**
 * Tables the app writes that not one row of the game's own uses (0 rows in docs/reference/civ5db): nothing shows they
 * work until a game test does. Listed in
 * docs/db-coverage.md with the game tests about each, read from the game-test table's subjects (docs/game-tests.md;
 * src/core/gameTests.ts `subjectTables`): one list, so a table no test names fails below, and a table leaves the list
 * when every test about it has been seen in a game.
 */
const TESTS_BY_TABLE = new Map<string, { id: string; seen: boolean }[]>();
for (const row of GAME_TESTS) {
  for (const text of row.subjects) {
    const subject = parseSubject(text);
    if (typeof subject === 'string') continue;
    for (const table of subjectTables(subject)) {
      const list = TESTS_BY_TABLE.get(table) ?? [];
      if (!list.some((t) => t.id === row.id)) list.push({ id: row.id, seen: row.seen });
      TESTS_BY_TABLE.set(table, list);
    }
  }
}
/** A table's tests, as the list says them: "Game test G103." / "Game tests G431, G432." */
const unprovenNote = (table: string): string => {
  const ids = (TESTS_BY_TABLE.get(table) ?? []).filter((t) => !t.seen).map((t) => t.id);
  return ids.length === 0 ? '' : `${ids.join(', ')}.`;
};
/** Tables of 0 game rows every test of which has been seen in a game. */
const proven = (table: string): boolean => {
  const tests = TESTS_BY_TABLE.get(table) ?? [];
  return tests.length > 0 && tests.every((t) => t.seen);
};

const WRITTEN_BY_APP: Record<string, Record<string, string>> = {

  // docs/reference/game-code/civilization-starts.md. Its colours and city look are boxes of a change
  // to a game civilization; a new civilization's are its own boxes too. So are its
  // names, adjective and Dawn of Man words (a change's text boxes).
  Civilizations: {
    ID: 'The game numbers it.',
    Type: 'Its game name, from its name.',
    ArtDefineTag: 'From “Looks like” (stored, never read: CvInfos.cpp 2128 has no caller).',
    PackageID: 'Which download a civilization ships with; a mod\'s has none.',
    DerivativeCiv: 'The game’s code does not read it, and no civilization sets it.',
    Civilopedia: 'The game reads it but never uses it; the encyclopedia uses CivilopediaTag.',
    Strategy: 'The game reads it but never uses it.',
  },
};

interface Row {
  table: string;
  columns: string[];
  via: string[];
  notEditable: string[];
  hidden: Record<string, string>;
  /** How many rows the game's own database holds. */
  gameRows: number;
}

const gameRowCount = new Map<string, number>();

function readDb(): Record<string, string[]> {
  const dir = join(ROOT, 'docs/reference/civ5db');
  const db: Record<string, string[]> = {};
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.csv')).sort()) {
    const lines = readFileSync(join(dir, f), 'utf8').split(/\r?\n/);
    const head = lines[0]!.replace(/^\uFEFF/, '');
    db[f.slice(0, -4)] = head.split(',').map((c) => c.replace(/^"|"$/g, '').trim()).filter(Boolean);
    // Whether the game has any row is what matters here (a text column may hold a line break, so this counts lines).
    gameRowCount.set(f.slice(0, -4), lines.slice(1).filter((l) => l.trim()).length);
  }
  return db;
}

/** The reached tables no game row uses and no passed game test has shown to work. */
const unproven = (rows: Row[]) => rows.filter((x) => (x.via.length > 0 || presetTables.has(x.table)) && x.gameRows === 0 && !proven(x.table)).sort((a, b) => a.table.localeCompare(b.table));

function audit(): Row[] {
  const db = readDb();
  const reach = new Map<string, { via: Set<string>; editable: Set<string>; hidden: Record<string, string> }>();
  const r = (t: string) => {
    if (!reach.has(t)) reach.set(t, { via: new Set(), editable: new Set(), hidden: {} });
    return reach.get(t)!;
  };
  for (const [t, fields] of Object.entries(TABLE_FIELDS)) {
    const e = r(t);
    e.via.add('its own editor');
    for (const c of [...fields.featured, ...columnGroupColumns(fields.groups)]) e.editable.add(c);
    for (const h of fields.hidden ?? []) e.hidden[h.column] = h.reason;
  }
  r('Civilizations').editable.add('DawnOfManAudio');
  for (const s of allChildTableSpecs()) {
    const e = r(s.table);
    e.via.add('a list in an editor');
    e.editable.add(s.parent);
    for (const c of s.columns) e.editable.add(c.column);
    for (const [c, why] of Object.entries(s.noBox ?? {})) e.hidden[c] ??= why;
  }
  for (const t of TWEAK_TARGETS) {
    const e = r(t.table);
    e.via.add(`changing the game's own (${t.noun})`);
    // The boxes a change offers (the settings index), not every column it may set: those include the hidden ones,
    // which validation knows and no box shows.
    for (const s of allSettings()) if (s.owner === `tweak:${t.target}` && s.table === t.table && s.column) e.editable.add(s.column);
    for (const h of t.hidden) e.hidden[h.column] ??= h.reason;
    for (const ct of t.childTables) r(ct.table).via.add(`changing the game's own (${t.noun})`);
  }
  // The tables a method writes from an item's boxes: not the lists a new row copies from its base, which are reached as lists.
  const ownTables = (m: MethodDef) => {
    const copied = m.category === 'cloneRow' ? m.componentKinds.flatMap((k) => cloneChildTables(k).map((c) => c.table)) : [];
    return m.tables.filter((t) => !copied.includes(t));
  };
  // Every way a table is reached, not only the first found: a table a new item's own editor writes from its typed
  // boxes (the method catalogue's tables of each kind) is reached by that editor too, beside a change to the game's own.
  for (const m of METHOD_CATALOG) {
    if (m.id.startsWith('common.') || m.id.startsWith('tweak.')) continue;
    for (const t of ownTables(m)) if (t in db && m.componentKinds.some((k) => k !== 'tweak')) r(t).via.add('its own editor');
  }
  // The tables the generators write, from their registries (not a search of their source, which misses a table named
  // through a variable): the tables each kind's own methods write, the rows the app sets columns of itself
  // (MANAGED_COLUMNS), and each cloned kind's own table.
  const writtenTables = new Set<string>([
    ...METHOD_CATALOG.filter((m) => !m.id.startsWith('tweak.') && !m.id.startsWith('common.')).flatMap(ownTables),
    ...Object.keys(MANAGED_COLUMNS),
    ...CLONE_RELATIONSHIPS.map((rel) => rel.parentTable),
  ]);
  const written = (t: string) => writtenTables.has(t);
  for (const t of Object.keys(db)) {
    if (!reach.has(t) && written(t)) r(t).via.add('written by the app from other boxes');
  }
  return Object.entries(db).map(([table, columns]) => {
    const e = reach.get(table);
    // A table the generators write with settings no box sets (Civilizations' art, Colors) is also written by the app.
    if (e && written(table) && columns.some((c) => !e.editable.has(c))) e.via.add('written by the app from other boxes');
    return {
      table,
      columns,
      via: e ? [...e.via] : [],
      notEditable: e ? columns.filter((c) => !e.editable.has(c)) : columns,
      hidden: e?.hidden ?? {},
      gameRows: gameRowCount.get(table) ?? 0,
    };
  });
}

function render(rows: Row[]): string {
  const notSeen = new Set(unproven(rows).map((x) => x.table));
  const reached = rows.filter((x) => x.via.length > 0);
  const gaps = GAPS.flatMap(g => g.tables);
  const out = [
    '# What of the game\'s database 5CAM can reach',
    '',
    '_Generated by `tests/db-coverage.test.ts` from the all-DLC export in `docs/reference/civ5db/` — run with `UPDATE_DOCS=1` to refresh. Do not edit by hand._',
    '',
    `Browse all ${Object.keys(gameTables).length} original tables in [Look up the game](game-tables.md). 5CAM can write to ${reached.length + presetTables.size} of them: ${reached.length} through its forms, ${presetTables.size} more through Maps and media. Not every setting of a table has a box, and most of this has not been tried in a game.`,
    '',
    `The other ${rows.length - reached.length - presetTables.size} comprise ${scriptTables.length} game-managed map script tables${gaps.length ? `, ${gaps.length} reference-only tables` : ''} and ${Object.keys(LEFT_OUT).length} left out for the reasons below. A link to Maps and media alone does not count as a write.`,
    '',
    '## Additional tables written by Maps and media',
    '',
    '| Choose in [Maps and media](media.md) | Tables written |',
    '|---|---|',
    ...PRESETS.map(g => `| ${g.route} | ${g.tables.join(', ')} |`),
    '',
    'Both model routes can copy ArtDefine_StrategicView. A new unit icon can also copy ArtDefine_UnitInfos, ArtDefine_UnitInfoMemberInfos and ArtDefine_StrategicView when the source art carries an icon. Changing a game unit’s icon can update ArtDefine_UnitInfos. Each table counts once. Music registrations and updates to target items already appear under component coverage.',
    '',
    'The [coverage test](../tests/db-coverage.test.ts) runs [generated preset SQL](../src/core/packPlan.ts) against the all-DLC export in memory. See [model copies](../src/core/modelArt.ts), [map families](../src/core/mapPacks.ts) and [unit icon copies](../src/core/generate/shared.ts).',
    '',
    '## Guided component editors',
    '',
    '“Not a box” lists a table\'s settings the user cannot set directly. For a table written by the app, those are filled in from other boxes or fixed.',
    '',
    '| Table | How | Settings | Not a box |',
    '|---|---|---|---|',
    ...reached
      .sort((a, b) => a.table.localeCompare(b.table))
      .map((x) => `| ${x.table}${notSeen.has(x.table) ? ' (not tried in a game, see below)' : ''} | ${x.via.sort().join('; ')} | ${x.columns.length} | ${x.notEditable.length ? (WRITTEN_BY_APP[x.table] ? 'see below' : x.notEditable.join(', ')) : '—'} |`),
    '',
    '## Written, but not tried in a game yet',
    '',
    'No row of the game\'s own uses these tables, so nothing shows whether what the app writes there works. The numbers are those of [the list of things not tried](game-tests.md).',
    '',
    ...[...notSeen].map((t) => `- **${t}**: ${unprovenNote(t)}`),
    '',
    '## Settings outside the guided editors',
    '',
  ];
  for (const x of reached.filter((x) => Object.keys(x.hidden).length > 0)) {
    out.push(`### ${x.table}`, '');
    // Columns left out for the same reason are named together, in the place of the first.
    const byReason = new Map<string, string[]>();
    for (const [c, why] of Object.entries(x.hidden)) byReason.set(why, [...(byReason.get(why) ?? []), c]);
    for (const [why, columns] of byReason) out.push(`- ${columns.map((c) => `**${c}**`).join(', ')}: ${why}`);
    out.push('');
  }
  out.push('## Tables left out, and why', '');
  for (const [t, { why, source }] of Object.entries(LEFT_OUT)) out.push(`- **${t}**: ${why} (Read in \`${source}\`.)`);
  out.push('', '## Settings of tables the app writes itself, with why each has no box', '');
  for (const [table, why] of Object.entries(WRITTEN_BY_APP)) {
    out.push(`### ${table}`, '', ...Object.entries(why).map(([c, w]) => `- **${c}**: ${w}`), '');
  }
  out.push('## Map script tables managed by the game', '',
    'The game\'s program fills these from each enabled map script\'s GetMapScriptInfo when it finds the script (CivilizationV_DX11.exe: `INSERT INTO MapScripts`, `MapScriptOptions`, `MapScriptOptionPossibleValues`, `MapScriptRequiredDLC`), so a mod declares its name, options and required downloads in the script, never as rows. Maps and media writes the script\'s entry point and reads its declaration as text, never running it: it shows what setup will offer and warns about keys the game ignores, an option\'s start outside its values and an unknown download. Not tried in a game: [G412 and G433](game-tests.md). See [map setup](maps.md) and [the research note](reference/game-code/art-sounds-map-scripts.md).',
    '', ...scriptTables.map(t => `- ${t}`), '');
  if (GAPS.length) {
    out.push('## Reference only', '', 'Tables with no reason yet.', '');
    for (const g of GAPS) out.push(`### ${g.group}`, '', ...g.tables.map(t => `- ${t}`), '');
  }
  return out.join('\n');
}

describe('database coverage', () => {
  const rows = audit();
  it('exposes every exported table and column in Look up the game', () => {
    expect(gameTables).toEqual(readDb());
  });
  const missing = new Set(rows.filter((x) => x.via.length === 0 && !(x.table in LEFT_OUT)).map((x) => x.table));
  const sorted = [...presetTables, ...scriptTables, ...GAPS.flatMap(g => g.tables)];

  it('adds rows in every extra preset table against the game export', () => {
    const project = newProject('Coverage', 'A');
    const unit = newTweak('Warrior');
    unit.area = 'unit';
    unit.row = { existing: 'UNIT_WARRIOR' };
    const farm = newTweak('Farm');
    farm.area = 'improvement';
    farm.row = { existing: 'IMPROVEMENT_FARM' };
    const iron = newTweak('Iron');
    iron.area = 'resource';
    iron.row = { existing: 'RESOURCE_IRON' };
    project.components.push(unit, farm, iron);
    project.pack = { files: [
      { purpose: 'model', name: 'Warrior.fxsxml', target: unit.id, sourceAssetId: 'warrior' },
      { purpose: 'model', name: 'Farm.fxsxml', target: farm.id, sourceAssetId: 'farm' },
      { purpose: 'glyph', name: 'Iron.png', target: iron.id, sourceAssetId: 'iron' },
      { purpose: 'unitSound', name: 'Howl.wav', target: '', tag: 'AS3D_UNIT_WOLF_HOWL', sourceAssetId: 'howl' },
      { purpose: 'support', name: 'wolf.ftsxml', target: '', sounds: ['AS3D_UNIT_WOLF_HOWL'], sourceAssetId: 'wolf' },
      { purpose: 'map', name: 'Vale.Civ5Map', target: '', sourceAssetId: 'vale',
        map: { ...newMapPack('Maps/Vale.Civ5Map'), size: 'WORLDSIZE_DUEL', folder: 'Valleys' } },
    ] };
    project.assets = project.pack.files.map(({ sourceAssetId: id, name }) =>
      ({ id, fileName: id + '.pack', originalName: name, width: 0, height: 0 }));
    const plan = planPack(project);
    expect(packErrors(plan)).toEqual([]);
    const fixture = /^(Units|Improvements|Resources|ArtDefine_.*|IconFont.*|Maps|Map_.*|Audio_3DSounds|Audio_Sounds)$/;
    const db = realDb(fixture);
    try {
      const count = (t: string) => Number(db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get()!.n);
      const before = new Map(exportTables(fixture).map(t => [t, count(t)]));
      for (const file of plan.text) if (file.updateDatabase) db.exec(file.content);
      const added = [...before].filter(([t, n]) => count(t) > n).map(([t]) => t);
      // Audio_Sounds belongs to the component ledger (recordings); the preset's own table is Audio_3DSounds.
      expect(added.filter((t) => t !== 'Audio_Sounds').sort()).toEqual([...presetTables].sort());
    } finally {
      db.close();
    }
  });

  it('every table outside guided component editors without an engine limitation is sorted into a group', () => {
    expect([...missing].filter((t) => !sorted.includes(t)).sort()).toEqual([]);
  });

  it('every sorted table is a real table outside guided component editors, listed once', () => {
    expect(sorted.filter((t) => !missing.has(t)).sort()).toEqual([]);
    expect(sorted.filter((t, i) => sorted.indexOf(t) !== i)).toEqual([]);
  });

  it('a table left out on purpose is a real table 5CAM does not write, with its reason', () => {
    for (const [t, { why, source }] of Object.entries(LEFT_OUT)) {
      const row = rows.find((x) => x.table === t);
      expect(row, t).toBeDefined();
      expect(row!.via, t).toEqual([]);
      expect(why.length, t).toBeGreaterThan(40);
      // The reason was read in the game's code: the research file it names holds a section on the table.
      const [file] = source.split('#');
      expect(readFileSync(join(ROOT, file!), 'utf8'), t).toContain(`## ${t}`);
    }
  });

  it('a setting left out with a research note\'s "Left out" section names a note that has one', () => {
    // The note is named in the comment beside the reason (a reason is shown to players, so it holds no reference).
    // Two settings may share a reason's words: the one the comment is about is named just before it.
    const noteOf = (h: { at: string; why: string }) => reasonNotes()
      .filter((n) => n.reason === h.why && n.before.includes(`'${h.at.split('.')[1]!}'`))
      .map((n) => /([\w-]+\.md), Left out/.exec(n.note)?.[1])[0];
    const cited = rows.flatMap((x) => Object.entries(x.hidden).map(([c, why]) => ({ at: `${x.table}.${c}`, why })));
    const naming = cited.filter((h) => noteOf(h));
    // Routes.Value, Routes.Industrial, Processes.Strategy at least.
    expect(naming.map((h) => h.at)).toEqual(expect.arrayContaining(['Routes.Value', 'Routes.Industrial', 'Processes.Strategy']));
    for (const h of naming) {
      const file = noteOf(h)!;
      const note = readFileSync(join(ROOT, 'docs/reference/game-code', file), 'utf8');
      expect(note, h.at).toMatch(/^## Left out/m);
      // The section names the setting it leaves out.
      const section = note.slice(note.search(/^## Left out/m)).split(/\n## /)[0]!;
      expect(section, h.at).toContain(h.at.split('.')[1]!);
    }
  });

  it('a table the app writes says why each setting without a box has none', () => {
    for (const [table, why] of Object.entries(WRITTEN_BY_APP)) {
      const row = rows.find((x) => x.table === table)!;
      expect(row, table).toBeDefined();
      // Exactly the settings with no box: a reason goes stale once its setting gets one.
      expect(row.notEditable.filter((c) => !(c in why)), table).toEqual([]);
      expect(Object.keys(why).filter((c) => !row.notEditable.includes(c)), table).toEqual([]);
    }
  });

  it('the tables not yet seen in a game are every reached table with no game row, and a game test names each', () => {
    const notSeen = unproven(rows).map((x) => x.table);
    expect(notSeen).toEqual(expect.arrayContaining(['Improvement_CoastalLandYields', 'Improvement_Flavors', 'Civilization_Start_Along_River', 'Trait_Terrains']));
    // Each needs a G-row whose subjects name it (docs/game-tests.md): otherwise a mod that writes it gets no test.
    expect(notSeen.filter((t) => unprovenNote(t) === ''), 'add a game test naming each table (docs/game-tests.md)').toEqual([]);
    // And one a player can do: a table whose only tests are the developer's is in no mod's list.
    const players = new Set(GAME_TESTS.filter((r) => !r.developer).flatMap((r) => r.subjects).flatMap((x) => {
      const subject = parseSubject(x);
      return typeof subject === 'string' ? [] : subjectTables(subject);
    }));
    expect(notSeen.filter((t) => !players.has(t)), 'tables with only a developer\'s game test').toEqual([]);
  });

  it('reports every way a table is reached, not only the first', () => {
    // A new civilization's own editor, the settings the app writes for it, and a change to a game civilization.
    expect(rows.find((x) => x.table === 'Civilizations')!.via.sort()).toEqual(["changing the game's own (civilization)", 'its own editor', 'written by the app from other boxes']);
    expect(rows.find((x) => x.table === 'Civilization_CityNames')!.via).toEqual(expect.arrayContaining(['its own editor', "changing the game's own (civilization)"]));
  });

  it('counts a column hidden on a change as no box', () => {
    // Hidden in the building table's fields, so neither a new building nor a change shows it, though a change may set it.
    // (The meltdown chance is hidden: a meltdown crashes the
    // game, gameLimits.ts. The model's placement comes with "Looks like".)
    expect(rows.find((x) => x.table === 'Buildings')!.notEditable).toEqual(expect.arrayContaining(['MapCentering', 'DisplayPosition', 'NukeExplosionRand']));
    expect(rows.find((x) => x.table === 'Buildings')!.notEditable).not.toContain('WonderSplashAudio');
    // A wonder's picture and its corner are set (a picture, a pick) on a new building and a change.
    expect(rows.find((x) => x.table === 'Buildings')!.notEditable).not.toEqual(expect.arrayContaining(['WonderSplashImage']));
    expect(rows.find((x) => x.table === 'Buildings')!.notEditable).not.toEqual(expect.arrayContaining(['WonderSplashAnchor']));
    expect(rows.find((x) => x.table === 'UnitPromotions')!.notEditable).toEqual(expect.arrayContaining(['Sound', 'PediaEntry']));
    // A promotion's keys are boxes since keyboard shortcuts became one feature.
    expect(rows.find((x) => x.table === 'UnitPromotions')!.notEditable).not.toContain('HotKey');
    // A box a change offers stays a box.
    expect(rows.find((x) => x.table === 'Buildings')!.notEditable).not.toContain('Cost');
  });

  it('docs/db-coverage.md matches (run with UPDATE_DOCS=1 to refresh)', () => {
    const expected = render(rows);
    if (process.env.UPDATE_DOCS) {
      writeFileSync(DOC_PATH, expected);
      return;
    }
    expect(readFileSync(DOC_PATH, 'utf8')).toBe(expected);
  });
});
