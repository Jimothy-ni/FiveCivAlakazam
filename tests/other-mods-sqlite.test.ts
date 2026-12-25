/**
 * Other mods' settings checked against SQLite itself: each test runs the SQL 5CAM
 * writes against an in-memory table shaped like the other mod's, and checks the rows that result and their types,
 * never only the text. Omission, blank, explicit null, zero and false are kept apart.
 */

import { learnFromSql, learnFromXml } from './support/learn';
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { learnOtherMod, type OtherModSchema } from '../src/core/otherMods';
import { notOffered, otherModListColumnsOf, otherModSettingsOf, rowsFoundAgain, whyNotOffered, withListExtra } from '../src/core/otherModItems';
import { newBuilding, newGameSpeed, newOtherModList, newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { otherModUses } from '../src/core/validate/otherMods';
import { loadProject } from '../src/core/migrate';
import { allChildTableSpecs, childTableSpec } from '../src/core/schema/childTables';
import { baseChildRows } from '../src/core/schema/baseRows';
import { gameTableOf } from '../src/core/schema/listTables';
import { gameTables } from '../src/core/gameTables.generated';
import { METHOD_CATALOG } from '../src/core/methodCatalog';
import { gameTestsFor } from '../src/core/gameTests';
import { renderOp } from '../src/core/emit/ops';
import { planBulkRows } from '../src/renderer/src/editors/shared/bulkRows';
import type { ChildRow, ChildRowsEdit, ModComponent, ModProject, ModRelation, ModRelationship } from '../src/core/types';

type Row = Record<string, unknown>;

const provider = (text: string, n = 1, relation: ModRelation = 'dependency', path = 'A.sql'): ModRelationship & { learned: OtherModSchema } => ({
  id: `f1f1f1f1-2222-4333-8444-55555555555${n}`,
  minVersion: 1,
  relation,
  target: 'mod',
  title: `Example ${n}`,
  learned: learnOtherMod(1, [{ path, text }]),
});
const projectOf = (mods: ModRelationship[], ...components: ModComponent[]): ModProject => {
  const p = { ...newProject('Demo', 'Tester'), components };
  p.properties.modRelationships = mods;
  return p;
};
const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
const warnings = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'warning').map((i) => i.message);
const otherFiles = (p: ModProject) => generateMod(p).files.filter((f) => /^SQL\/OtherMod(s|List)_/.test(f.path));
/** Every row of a table, with SQLite's typeof of each column, as big integers so no value is rounded. */
const rowsOf = (db: DatabaseSync, table: string, columns: string[]): Row[] => {
  const st = db.prepare(`SELECT ${columns.map((c) => `${c}, typeof(${c}) AS ${c}_type`).join(', ')} FROM ${table} ORDER BY rowid`);
  st.setReadBigInts(true);
  return st.all() as Row[];
};

/** A "Rows of another mod's list" item over `ddl`, its rows written into a database with that table. */
function standalone(ddl: string, edit: ChildRowsEdit, opts: { relation?: ModRelation; seed?: string; columns?: string[] } = {}) {
  const mod = provider(ddl, 1, opts.relation ?? 'dependency');
  const c = { ...newOtherModList('Test'), ext: { mod: mod.id, table: 'ExtraThings' }, lists: { ExtraThings: edit } };
  const p = projectOf([mod], c);
  const run = (withTable = true) => {
    const db = new DatabaseSync(':memory:');
    if (withTable) db.exec(ddl);
    if (opts.seed) db.exec(opts.seed);
    for (const f of otherFiles(p)) db.exec(String(f.content));
    return db;
  };
  return { mod, c, p, run };
}

describe('a file the game stops reading half way', () => {
  const learn = (text: string) => learnOtherMod(1, [{ path: 'A.sql', text }]);
  const add = "ALTER TABLE Units ADD COLUMN Extra INTEGER DEFAULT 0;";

  it('a statement that begins like none is said, the first of a file, and what it adds is still read', () => {
    for (const bad of ["INSRT INTO Units (Type) VALUES ('A')", 'ALTRE TABLE Units ADD COLUMN B', '=====', "('TXT_A', 'left over from a semicolon too many')", 'CREATE TABEL T (A)', 'WITH X AS (SELECT 1) DELETE FROM Units']) {
      expect(() => new DatabaseSync(':memory:').exec(bad.startsWith('WITH') ? '=' : bad), bad).toThrow(/syntax error/);
      const l = learn(`${bad};\n${add}\nMORE OF IT;`);
      expect(l.unclear, bad).toEqual([`A.sql: ${bad} (the game may stop reading the file here)`]);
      expect(l.columns.map((c) => c.column), bad).toEqual(['Extra']);
    }
  });

  it('a quote that is never closed takes the rest of the file into it: said, once', () => {
    for (const open of ["UPDATE Units SET Help = 'It's here' WHERE Type = 'UNIT_A';", 'INSERT INTO [Units (Type) VALUES (1);']) {
      const l = learn(`UPDATE Units SET Cost = 5;\n${open}\n${add}`);
      expect(l.unclear, open).toEqual([expect.stringMatching(/^A\.sql: .+ \(a quote in it is never closed\)$/)]);
      expect(l.columns, open).toEqual([]);
    }
    expect(learn('garbage \'here').unclear).toHaveLength(1);
  });

  it('every way a statement can begin, a trigger, comments and doubled quotes are nothing to say', () => {
    const fine = [
      "\uFEFF-- it's a comment", '/* and one: "never closed */', add, 'create table if not exists T (A text);', 'CREATE TEMP TABLE S AS SELECT * FROM Units;', 'DROP TABLE S;',
      'CREATE TRIGGER G AFTER INSERT ON Units BEGIN UPDATE Units SET Cost = 1; DELETE FROM T; INSERT INTO T VALUES (1); SELECT 1; END;', 'CREATE UNIQUE INDEX I ON T (A);', 'CREATE INDEX J ON T(A);', 'CREATE VIEW V AS SELECT 1;',
      "INSERT INTO T(A) VALUES ('It''s \"fine\"; [so is this');", 'INSERT OR REPLACE INTO T VALUES (1);', 'REPLACE INTO T VALUES (2);', 'INSERT INTO"T"VALUES(3);', 'UPDATE[Units]SET Cost = 2;', 'DELETE FROM T;', 'SELECT * FROM T;', 'PRAGMA foreign_keys = 0;', 'BEGIN;', 'COMMIT;', ';;', '-- the end',
    ];
    expect(learn(fine.join('\n')).unclear).toBeUndefined();
  });

  it('is said where the mod is named, for the file and the place', () => {
    const p = projectOf([provider(`INSRT INTO Units (Type) VALUES ('A'); ${add}`)]);
    expect(validateProject(p).map((i) => i.message).join('\n')).toMatch(/could not follow everything Example 1 changes .*\(Modders: A\.sql: INSRT INTO Units/);
  });
});

describe('one optional mod missing stops only its own settings', () => {
  const rules = () => [
    provider('ALTER TABLE Units ADD COLUMN RequiredBonus INTEGER;', 1, 'dependency'),
    provider('ALTER TABLE Units ADD COLUMN ExtraA INTEGER;', 2, 'reference'),
    provider('ALTER TABLE Units ADD COLUMN ExtraB INTEGER;', 3, 'reference'),
  ];
  for (const [hasA, hasB] of [[true, true], [true, false], [false, true], [false, false]] as const) {
    it(`a needed mod's setting, A ${hasA ? 'present' : 'missing'}, B ${hasB ? 'present' : 'missing'}`, () => {
      const u = newUnit('Tiger');
      Object.assign(u.columns, { RequiredBonus: 5, ExtraA: 10, ExtraB: 20 });
      const p = projectOf(rules(), u);
      expect(errors(p)).toEqual([]);
      const files = otherFiles(p);
      // The needed mod's settings first, then one file per mod it only loads after.
      expect(files.map((f) => f.path)).toEqual(['SQL/OtherMods_unit_Tiger.sql', 'SQL/OtherMods_unit_Tiger_After2.sql', 'SQL/OtherMods_unit_Tiger_After3.sql']);
      const db = new DatabaseSync(':memory:');
      db.exec(`CREATE TABLE Units (Type TEXT, RequiredBonus INTEGER${hasA ? ', ExtraA INTEGER' : ''}${hasB ? ', ExtraB INTEGER' : ''}); INSERT INTO Units (Type) VALUES ('UNIT_TIGER');`);
      // The game stops at the first failing statement of a file and goes on with the next file.
      for (const f of files) {
        try {
          db.exec(String(f.content));
        } catch (e) {
          expect(String(e)).toMatch(/no such column: Extra[AB]/);
        }
      }
      const row = db.prepare('SELECT * FROM Units').get() as Row;
      expect(row.RequiredBonus).toBe(5);
      expect(row.ExtraA).toBe(hasA ? 10 : undefined);
      expect(row.ExtraB).toBe(hasB ? 20 : undefined);
    });
  }
});

describe('rows of starting values, and a table with no column to write', () => {
  it('a row giving no value is written with DEFAULT VALUES and takes the starting value', () => {
    const t = standalone('CREATE TABLE ExtraThings (X INTEGER DEFAULT 2)', { added: [{}] });
    expect(errors(t.p)).toEqual([]);
    const db = t.run();
    expect(rowsOf(db, 'ExtraThings', ['X'])).toEqual([{ X: 2n, X_type: 'integer' }]);
    expect(renderOp({ kind: 'insertRow', table: 'T', values: {} })).toEqual(['INSERT INTO T DEFAULT VALUES;']);
  });

  it('a table whose only column is its row number offers no row, writes no empty stand-in, and refuses a line', () => {
    const ddl = 'CREATE TABLE ExtraThings (ID INTEGER PRIMARY KEY)';
    expect(learnFromSql(ddl).tables[0]!.columns).toEqual([]);
    const t = standalone(ddl, { added: [{}] }, { relation: 'reference' });
    expect(errors(t.p).join('\n')).toMatch(/found no setting in this list that it can fill in/);
    for (const f of otherFiles(t.p)) expect(String(f.content)).not.toMatch(/\(\s*\)/);
  });
});

describe('a column that must have a value', () => {
  it('explicit null is refused in a NOT NULL column, with or without a starting value', () => {
    expect(errors(standalone('CREATE TABLE ExtraThings (X TEXT NOT NULL)', { added: [{ X: null as never }] }).p).join('\n')).toMatch(/“X” must be filled in/);
    expect(errors(standalone("CREATE TABLE ExtraThings (X TEXT NOT NULL DEFAULT 'd')", { added: [{ X: null as never }] }).p).join('\n')).toMatch(/“X” is set to nothing/);
    // SQLite agrees: NULL given is not the starting value.
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE ExtraThings (X TEXT NOT NULL DEFAULT 'd')");
    expect(() => db.exec('INSERT INTO ExtraThings (X) VALUES (NULL)')).toThrow(/NOT NULL/);
  });

  it('omitted, blank, null, zero and false stay apart', () => {
    const ddl = "CREATE TABLE ExtraThings (X TEXT NOT NULL DEFAULT 'd', Y TEXT DEFAULT 'y', N INTEGER DEFAULT 7, F BOOLEAN DEFAULT 1)";
    const t = standalone(ddl, { added: [{}, { X: '', Y: '' }, { Y: null as never }, { N: 0 }, { F: false as never }] });
    expect(errors(t.p)).toEqual([]);
    const rows = rowsOf(t.run(), 'ExtraThings', ['X', 'Y', 'N', 'F']);
    expect(rows.map((r) => [r.X, r.Y, r.Y_type, r.N, r.F])).toEqual([
      ['d', 'y', 'text', 7n, 1n],
      ['d', 'y', 'text', 7n, 1n],
      ['d', null, 'null', 7n, 1n],
      ['d', 'y', 'text', 0n, 1n],
      ['d', 'y', 'text', 7n, 0n],
    ]);
  });

  it('a saved list row holding null is refused when the project loads', () => {
    const t = standalone('CREATE TABLE ExtraThings (X TEXT)', { added: [{ X: null as never }] });
    expect(() => loadProject(JSON.parse(JSON.stringify(t.p)))).toThrow();
  });

  it('DEFAULT NULL is no starting value, in SQL and XML; a real starting value is', () => {
    for (const ddl of ['CREATE TABLE ExtraThings (X TEXT NOT NULL DEFAULT NULL, Y TEXT)', 'CREATE TABLE ExtraThings (X TEXT NOT NULL DEFAULT (NULL), Y TEXT)']) {
      expect(learnFromSql(ddl).tables[0]!.columns[0]).toMatchObject({ column: 'X', required: true, notNull: true });
      expect(errors(standalone(ddl, { added: [{ Y: 'A' }] }).p).join('\n')).toMatch(/“X” must be filled in/);
    }
    expect(learnFromXml('<GameData><Table name="T"><Column name="X" type="text" notnull="true" default="NULL"/></Table></GameData>').tables[0]!.columns[0]).toMatchObject({ required: true, notNull: true });
    expect(learnFromXml('<GameData><Table name="T"><Column name="X" type="integer" notnull="true" default="5"/></Table></GameData>').tables[0]!.columns[0]).toEqual({ column: 'X', kind: 'whole', default: 5, notNull: true });
    const t = standalone('CREATE TABLE ExtraThings (X INTEGER NOT NULL DEFAULT 5, Y TEXT)', { added: [{ Y: 'A' }] });
    expect(errors(t.p)).toEqual([]);
    expect(rowsOf(t.run(), 'ExtraThings', ['X', 'Y'])).toEqual([{ X: 5n, X_type: 'integer', Y: 'A', Y_type: 'text' }]);
  });
});

describe('removing rows by a value of nothing', () => {
  it('matches NULL with IS NULL, in a list of no item', () => {
    const t = standalone('CREATE TABLE ExtraThings (X TEXT)', { removed: [{ X: null as never }] }, { seed: "INSERT INTO ExtraThings VALUES (NULL), ('A')" });
    expect(rowsOf(t.run(), 'ExtraThings', ['X'])).toEqual([{ X: 'A', X_type: 'text' }]);
  });

  it('and on an item’s list, leaving other items’ rows', () => {
    const mod = provider('CREATE TABLE Things (UnitType TEXT REFERENCES Units(Type), X TEXT);');
    const u = newUnit('Tiger');
    u.lists = { Things: { removed: [{ X: null as never }] } };
    const p = projectOf([mod], u);
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE Things (UnitType TEXT, X TEXT); INSERT INTO Things VALUES ('UNIT_TIGER', NULL), ('UNIT_TIGER', 'A'), ('UNIT_OTHER', NULL);");
    for (const f of otherFiles(p)) db.exec(String(f.content));
    expect(db.prepare('SELECT UnitType, X FROM Things ORDER BY rowid').all()).toEqual([{ UnitType: 'UNIT_TIGER', X: 'A' }, { UnitType: 'UNIT_OTHER', X: null }]);
  });
});

describe('values a list takes once, and rules 5CAM does not check', () => {
  it('two lines with one UNIQUE value are refused; different ones are written', () => {
    expect(errors(standalone('CREATE TABLE ExtraThings (X TEXT UNIQUE)', { added: [{ X: 'A' }, { X: 'A' }] }).p).join('\n')).toMatch(/entry 2: it has the same “X” as entry 1/);
    const ok = standalone('CREATE TABLE ExtraThings (X TEXT UNIQUE)', { added: [{ X: 'A' }, { X: 'B' }] });
    expect(errors(ok.p)).toEqual([]);
    expect(rowsOf(ok.run(), 'ExtraThings', ['X']).map((r) => r.X)).toEqual(['A', 'B']);
    // A starting value counts: two blank lines both take it.
    expect(errors(standalone('CREATE TABLE ExtraThings (X INTEGER UNIQUE DEFAULT 2, Y TEXT)', { added: [{ Y: 'a' }, { Y: 'b' }] }).p).join('\n')).toMatch(/same “X”/);
  });

  it('a composite key and a text PRIMARY KEY', () => {
    const ddl = 'CREATE TABLE ExtraThings (A TEXT, B INTEGER, C TEXT PRIMARY KEY, UNIQUE (A, B))';
    expect(learnFromSql(ddl).tables[0]).toMatchObject({ keys: [['A', 'B']] });
    expect(learnFromSql(ddl).tables[0]!.columns.find((c) => c.column === 'C')!.unique).toBe(true);
    expect(errors(standalone(ddl, { added: [{ A: 'x', B: 1, C: '1' }, { A: 'x', B: '1', C: '2' }] }).p).join('\n')).toMatch(/same “A” and “B”/);
    const ok = standalone(ddl, { added: [{ A: 'x', B: 1, C: '1' }, { A: 'x', B: 2, C: '2' }] });
    expect(errors(ok.p)).toEqual([]);
    expect(rowsOf(ok.run(), 'ExtraThings', ['A', 'B']).length).toBe(2);
  });

  it('a list keyed by the item alone takes one line per item', () => {
    const mod = provider('CREATE TABLE PerUnit (UnitType TEXT PRIMARY KEY REFERENCES Units(Type), X INTEGER);');
    const u = newUnit('Tiger');
    u.lists = { PerUnit: { added: [{ X: 1 }, { X: 2 }] } };
    expect(errors(projectOf([mod], u)).join('\n')).toMatch(/takes one entry per item in this list/);
    u.lists = { PerUnit: { added: [{ X: 1 }] } };
    expect(errors(projectOf([mod], u))).toEqual([]);
  });

  it('Yes and 1 are one value, and so are 1 and "1" in a column of words', () => {
    expect(errors(standalone('CREATE TABLE ExtraThings (X BOOLEAN UNIQUE)', { added: [{ X: true as never }, { X: 1 }] }).p).join('\n')).toMatch(/entry 2: it has the same “X” as entry 1/);
    expect(errors(standalone('CREATE TABLE ExtraThings (X TEXT UNIQUE)', { added: [{ X: 1 }, { X: '1' }] }).p).join('\n')).toMatch(/same “X”/);
    // SQLite agrees on both.
    for (const [ddl, rows] of [['X BOOLEAN UNIQUE', 'true), (1'], ['X TEXT UNIQUE', "1), ('1'"]] as const) {
      const db = new DatabaseSync(':memory:');
      db.exec(`CREATE TABLE T (${ddl})`);
      expect(() => db.exec(`INSERT INTO T VALUES (${rows})`)).toThrow(/UNIQUE/);
    }
  });

  it('a unique index is a key of its list; one of some rows, or of worked-out values, is said as not checked', () => {
    const table = 'CREATE TABLE ExtraThings (A TEXT, B INTEGER);';
    const one = `${table} CREATE UNIQUE INDEX I ON extrathings (A DESC);`;
    expect(errors(standalone(one, { added: [{ A: 'x' }, { A: 'x' }] }).p).join('\n')).toMatch(/same “A”/);
    expect(errors(standalone(one, { added: [{ A: 'x' }, { A: 'y' }] }).p)).toEqual([]);
    const two = `${table} CREATE UNIQUE INDEX IF NOT EXISTS "I" ON "ExtraThings" ("A", "B")`;
    expect(errors(standalone(two, { added: [{ A: 'x', B: 1 }, { A: 'x', B: 1 }] }).p).join('\n')).toMatch(/same “A” and “B”/);
    expect(errors(standalone(two, { added: [{ A: 'x', B: 1 }, { A: 'x', B: 2 }] }).p)).toEqual([]);
    for (const index of ['(A) WHERE B > 0', '(lower(A))', '(A COLLATE NOCASE)']) {
      expect(warnings(standalone(`${table} CREATE UNIQUE INDEX I ON ExtraThings ${index}`, { added: [{ A: 'x' }] }).p).join('\n'), index).toMatch(/not checked: a rule that no two entries may have the same value/);
    }
    // An index that is not unique refuses nothing.
    expect(learnOtherMod(1, [{ path: 'A.sql', text: `${table} CREATE INDEX I ON ExtraThings (A)` }]).unclear).toBeUndefined();
  });

  it('a key that ignores capitals is said as not checked', () => {
    for (const ddl of ['A TEXT COLLATE NOCASE UNIQUE', 'A TEXT COLLATE NOCASE, UNIQUE (A)', 'A TEXT, B TEXT, UNIQUE (A COLLATE NOCASE, B)']) {
      expect(warnings(standalone(`CREATE TABLE ExtraThings (${ddl})`, { added: [{ A: 'a' }, { A: 'A' }] }).p).join('\n'), ddl).toMatch(/not checked: .*whatever its capitals/);
    }
    expect(warnings(standalone('CREATE TABLE ExtraThings (A TEXT COLLATE NOCASE)', { added: [{ A: 'a' }] }).p).join('\n')).not.toMatch(/capitals/);
  });

  it('a CHECK rule is said as not checked, on the rule and on the list', () => {
    const ddl = 'CREATE TABLE ExtraThings (X INTEGER CHECK (X > 0), Y TEXT, CHECK (Y <> \'no\'))';
    const t = standalone(ddl, { added: [{ X: 1 }] });
    expect(t.mod.learned.unclear?.join('\n')).toMatch(/CHECK rule/);
    expect(t.mod.learned.tables[0]!.unsupported).toHaveLength(2);
    expect(warnings(t.p).join('\n')).toMatch(/read only part of this list[^]*not checked: X: a CHECK rule/);
    expect(warnings(t.p).join('\n')).toMatch(/could not follow everything/);
  });
});

describe('a column under a name 5CAM does not write', () => {
  it('is said, and one that must be filled in stops the lines', () => {
    const l = learnOtherMod(1, [{ path: 'A.sql', text: 'CREATE TABLE ExtraThings ("Required Value" TEXT NOT NULL, Y TEXT)' }]);
    expect(l.unclear?.join('\n')).toMatch(/Required Value/);
    expect(l.tables[0]).toMatchObject({ columns: [{ column: 'Y' }], unwritable: ['"Required Value"'] });
    expect(errors(standalone('CREATE TABLE ExtraThings ("Required Value" TEXT NOT NULL, Y TEXT)', { added: [{ Y: 'a' }] }).p).join('\n')).toMatch(/every entry of this list needs “Required Value”, which 5CAM cannot fill in/);
    // One that need not be filled in: the lines are written, with a warning.
    const t = standalone('CREATE TABLE ExtraThings ("Optional Value" TEXT, Y TEXT)', { added: [{ Y: 'a' }] });
    expect(errors(t.p)).toEqual([]);
    expect(warnings(t.p).join('\n')).toMatch(/Optional Value/);
    expect(rowsOf(t.run(), 'ExtraThings', ['Y'])).toEqual([{ Y: 'a', Y_type: 'text' }]);
  });
});

describe('names in any case are one name, as SQLite reads them', () => {
  it('a column added to `units` is a unit’s box, and is written', () => {
    const mod = provider('ALTER TABLE units ADD COLUMN MyBonus INTEGER;');
    expect(mod.learned.columns).toEqual([{ table: 'Units', column: 'MyBonus', kind: 'whole' }]);
    const u = newUnit('Tiger');
    u.columns.MyBonus = 3;
    const p = projectOf([mod], u);
    expect(otherModSettingsOf(p, u).boxes).toHaveLength(1);
    expect(errors(p)).toEqual([]);
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE Units (Type TEXT, MyBonus INTEGER); INSERT INTO Units (Type) VALUES ('UNIT_TIGER');");
    for (const f of otherFiles(p)) db.exec(String(f.content));
    expect(db.prepare('SELECT MyBonus FROM Units').get()).toEqual({ MyBonus: 3 });
  });

  it('create, alter, reference, rename and drop in other cases', () => {
    const l = learnFromSql('CREATE TABLE ExtraThings (UnitType TEXT REFERENCES units(type), X TEXT); ALTER TABLE extrathings ADD COLUMN Z INTEGER; ALTER TABLE EXTRATHINGS RENAME COLUMN x TO W;');
    expect(l.tables).toEqual([{ table: 'ExtraThings', columns: [{ column: 'UnitType', kind: 'text', reference: 'Units', referenceColumn: 'Type' }, { column: 'W', kind: 'text' }, { column: 'Z', kind: 'whole' }] }]);
    expect(learnFromSql('CREATE TABLE ExtraThings (X TEXT); ALTER TABLE extrathings RENAME TO Other;').tables.map((t) => t.table)).toEqual(['Other']);
    expect(learnFromSql('CREATE TABLE ExtraThings (X TEXT); DROP TABLE EXTRATHINGS;').tables).toEqual([]);
    expect(learnFromSql('ALTER TABLE units ADD COLUMN combat INTEGER;').columns).toEqual([]);
    expect(learnFromSql('ALTER TABLE Units ADD COLUMN Extra INTEGER; ALTER TABLE UNITS DROP COLUMN extra;').columns).toEqual([]);
  });
});

describe('comments in XML', () => {
  it('a Column commented out inside a Table, or in CDATA, is no column', () => {
    const xml = '<GameData><Table name="Things"><!-- <Column name="Unused" type="integer"/> --><![CDATA[<Column name="Data"/>]]><Columns/><Column name="Active" type="text"/></Table><!-- <Table name="Old"><Column name="A"/></Table> --></GameData>';
    expect(learnFromXml(xml).tables).toEqual([{ table: 'Things', columns: [{ column: 'Active', kind: 'text' }] }]);
  });
});

describe('starting values as SQLite reads them', () => {
  it('constraint words inside a quoted starting value are words', () => {
    const c = learnFromSql("CREATE TABLE ExtraThings (X TEXT DEFAULT 'REFERENCES Buildings', Y TEXT DEFAULT 'PRIMARY KEY NOT NULL UNIQUE')").tables[0]!.columns;
    expect(c).toEqual([{ column: 'X', kind: 'text', default: 'REFERENCES Buildings' }, { column: 'Y', kind: 'text', default: 'PRIMARY KEY NOT NULL UNIQUE' }]);
  });

  it('each learned starting value, and each stand-in, gives the row SQLite gives', () => {
    const ddl = `CREATE TABLE ExtraThings (A TEXT DEFAULT 'a""b', B TEXT DEFAULT 'it''s', C INTEGER DEFAULT 1e3, D REAL DEFAULT -2.5e-1, E DEFAULT '5', F INTEGER DEFAULT 0x10, G INTEGER DEFAULT '7')`;
    const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const learned = learnFromSql(ddl).tables[0]!;
    const real = new DatabaseSync(':memory:');
    real.exec(ddl);
    real.exec('INSERT INTO ExtraThings DEFAULT VALUES');
    const truth = real.prepare(`SELECT ${cols.join(', ')} FROM ExtraThings`).get() as Row;
    expect(Object.fromEntries(learned.columns.map((c) => [c.column, c.default]))).toEqual({ ...truth });
    // The stand-in made for a mod only loaded after gives the same row.
    const t = standalone(ddl, { added: [{}] }, { relation: 'reference' });
    const db = t.run(false);
    expect(db.prepare(`SELECT ${cols.join(', ')} FROM ExtraThings`).get()).toEqual(truth);
  });

  it('a starting value 5CAM cannot read is said, not taken for none', () => {
    for (const d of ["(lower('A'))", 'CURRENT_TIMESTAMP', '(1 + 2)']) {
      const table = learnFromSql(`CREATE TABLE ExtraThings (X TEXT DEFAULT ${d}, Y TEXT)`).tables[0]!;
      expect(table.unsupported, d).toEqual(['X: a starting value 5CAM does not read']);
      expect(table.columns[0]!.required, d).toBeUndefined();
    }
    for (const d of ['NULL', '(NULL)', '5', "''", 'abc']) expect(learnFromSql(`CREATE TABLE ExtraThings (X TEXT DEFAULT ${d})`).tables[0]!.unsupported, d).toBeUndefined();
    expect(learnFromSql('CREATE TABLE ExtraThings (X TEXT DEFAULT 5)').tables[0]!.columns[0]!.default).toBe('5');
  });
});

describe('numbers and words as SQLite stores them', () => {
  it('an untyped column keeps "001" as words; a plain number stays a number', () => {
    const t = standalone('CREATE TABLE ExtraThings (X)', { added: [{ X: '001' }, { X: '5' }, { X: 'abc' }] });
    expect(errors(t.p)).toEqual([]);
    expect(rowsOf(t.run(), 'ExtraThings', ['X']).map((r) => [r.X, r.X_type])).toEqual([['001', 'text'], [5n, 'integer'], ['abc', 'text']]);
  });

  it('a whole number past what 5CAM holds exactly is refused; the bounds are written exactly', () => {
    for (const big of ['9007199254740993', '-9007199254740992', 9007199254740992]) {
      expect(errors(standalone('CREATE TABLE ExtraThings (X INTEGER)', { added: [{ X: big }] }).p).join('\n')).toMatch(/takes a whole number from -9007199254740991 to 9007199254740991/);
    }
    const t = standalone('CREATE TABLE ExtraThings (X INTEGER)', { added: [{ X: '9007199254740991' }, { X: -9007199254740991 }] });
    expect(errors(t.p)).toEqual([]);
    expect(rowsOf(t.run(), 'ExtraThings', ['X'])).toEqual([{ X: 9007199254740991n, X_type: 'integer' }, { X: -9007199254740991n, X_type: 'integer' }]);
  });

  it('a number column refuses hexadecimal and binary words, as SQLite keeps them as words', () => {
    for (const bad of ['0x10', '0b1', '0o7', 'Infinity']) expect(errors(standalone('CREATE TABLE ExtraThings (X INTEGER)', { added: [{ X: bad }] }).p).join('\n')).toMatch(/takes a whole number/);
  });

  for (const [value, ok, stored] of [
    ['0x10', false, undefined],
    ['0b1', false, undefined],
    ['1e1', true, 10n],
    [' 7 ', true, 7n],
    ['16', true, 16n],
  ] as const) {
    it(`a unit's Combat saved as “${value}” is ${ok ? 'stored as a number' : 'refused'}`, () => {
      const u = newUnit('Tiger');
      u.columns.Combat = value;
      const p = loadProject(JSON.parse(JSON.stringify(projectOf([], u))));
      const combat = errors(p).filter((m) => /Combat|Strength|number/i.test(m));
      if (!ok) {
        expect(combat.length).toBeGreaterThan(0);
        return;
      }
      expect(combat).toEqual([]);
      const term = generateMod(p).files.map((f) => /\bCombat = ([^,;\n]+)/.exec(String(f.content))?.[1]).find(Boolean)!;
      const db = new DatabaseSync(':memory:');
      db.exec(`CREATE TABLE Units (Combat INTEGER); INSERT INTO Units VALUES (${term});`);
      expect(rowsOf(db, 'Units', ['Combat'])).toEqual([{ Combat: stored, Combat_type: 'integer' }]);
    });
  }
});

describe('what needs the other mod counts removals and lists of no item', () => {
  it('a removal-only list, “remove every entry”, and rows of a list of no item each count, linked to their box', () => {
    const mod = provider('CREATE TABLE Things (UnitType TEXT REFERENCES Units(Type), Bonus INTEGER); CREATE TABLE Free (Name TEXT);');
    const removing = newUnit('Tiger');
    removing.lists = { Things: { removed: [{ Bonus: 2 }] } };
    const all = newUnit('Lion');
    all.lists = { Things: { removedAll: true } };
    const rows = { ...newOtherModList('Free rows'), ext: { mod: mod.id, table: 'Free' }, lists: { Free: { added: [{ Name: 'a' }] } } };
    const p = projectOf([mod], removing, all, rows);
    expect(errors(p)).toEqual([]);
    const uses = otherModUses(p)[0]!.uses;
    expect(uses.map((u) => [u.componentId, u.field])).toEqual([[removing.id, 'Things'], [all.id, 'Things'], [rows.id, 'Free']]);
    const sql = otherFiles(p).map((f) => String(f.content)).join('\n');
    expect(sql).toContain("DELETE FROM Things WHERE UnitType = 'UNIT_TIGER' AND Bonus = 2;");
    // The method is detected, so its game checks are listed.
    const method = METHOD_CATALOG.find((m) => m.id === 'modinfo.other_mod_settings')!;
    expect(method.detectProject!(p, () => [])).toBe(3);
    const only = projectOf([mod], removing);
    expect(gameTestsFor(only).map((t) => t.id)).toEqual(expect.arrayContaining(['G515', 'G516', 'G517']));
  });
});

describe('settings on rows told apart by their place are withheld', () => {
  it('no offered list keys a row by a column the game’s table lacks', () => {
    for (const spec of allChildTableSpecs().filter(rowsFoundAgain)) {
      const columns = gameTables[gameTableOf(spec.table)];
      if (!columns) continue;
      for (const k of [spec.parent, ...spec.key]) expect(columns, `${spec.table}.${k}`).toContain(k);
    }
    for (const table of ['GameSpeed_Turns', 'VictoryPointAwards', 'MultiUnitFormation_SlotEntries']) {
      expect(rowsFoundAgain(childTableSpec(table)!)).toBe(false);
      expect(whyNotOffered(table)).toMatch(/numbers the entries/);
    }
  });

  it('a mod adding Bonus to the calendar offers no box, and says why', () => {
    const mod = provider('ALTER TABLE GameSpeed_Turns ADD COLUMN Bonus INTEGER;');
    const speed = newGameSpeed('Spring');
    const p = projectOf([mod], speed);
    expect(otherModListColumnsOf(p, speed).map((l) => l.table)).not.toContain('GameSpeed_Turns');
    expect(notOffered(mod.learned)).toEqual([{ what: '1 setting on GameSpeed_Turns', why: expect.stringMatching(/numbers the entries/) }]);
    // A value kept on a step is not written as an update naming Place.
    speed.lists = { GameSpeed_Turns: { added: [{ Place: 1, MonthIncrement: 12, TurnsPerIncrement: 300, Bonus: 5 }] } };
    for (const f of otherFiles(p)) expect(String(f.content)).not.toContain('Place');
  });
});

describe('settings of its own kind no box writes', () => {
  it('are refused with no mod read, and for a unique unit', () => {
    const u = newUnit('Tiger');
    u.ext.classColumns = { Special: 7 };
    expect(errors(loadProject(JSON.parse(JSON.stringify(projectOf([], u))))).join('\n')).toMatch(/UnitClasses\.Special\), so it is not written/);
    const mod = provider('ALTER TABLE UnitClasses ADD COLUMN Special INTEGER;');
    const unique = newUnit('Lion');
    unique.ext = { availability: { mode: 'unique', civilizationComponentId: 'x' } as never, classColumns: { Special: 7 } };
    expect(errors(projectOf([mod], unique)).join('\n')).toMatch(/an item for one civilization cannot/);
    // With the mod read and a kind of its own: written.
    const own = newUnit('Puma');
    own.ext.classColumns = { Special: 7 };
    const p = projectOf([mod], own);
    expect(errors(p)).toEqual([]);
    expect(otherFiles(p).map((f) => String(f.content)).join('\n')).toMatch(/UPDATE UnitClasses SET Special = 7 WHERE Type = 'UNITCLASS_PUMA';/);
  });
});

describe('a copy made for another mod’s setting goes when it is cleared', () => {
  const spec = childTableSpec('Building_YieldChanges')!;
  const kept: ChildRow[] = [{ YieldType: 'YIELD_CULTURE', Yield: 1 }];
  it('setting then clearing leaves no override, so a later base change shows', () => {
    const set = withListExtra(spec, kept, {}, kept[0]!, 'FixtureExtra', 3);
    expect(set.added).toEqual([{ YieldType: 'YIELD_CULTURE', Yield: 1, FixtureExtra: 3 }]);
    expect(withListExtra(spec, kept, set, kept[0]!, 'FixtureExtra', undefined)).toEqual({});
    // A later base change (Yield 1 to 4) is what the item then ends with: nothing of the item's masks it.
    const b = newBuilding('Hall');
    b.lists = { Building_YieldChanges: withListExtra(spec, kept, set, kept[0]!, 'FixtureExtra', undefined) };
    expect(b.lists.Building_YieldChanges?.added).toBeUndefined();
  });

  it('a row the item changed itself stays when its setting is cleared', () => {
    const own: ChildRowsEdit = { added: [{ YieldType: 'YIELD_CULTURE', Yield: 2, FixtureExtra: 3 }] };
    expect(withListExtra(spec, kept, own, kept[0]!, 'FixtureExtra', undefined)).toEqual({ added: [{ YieldType: 'YIELD_CULTURE', Yield: 2 }] });
  });
});

describe('removing every row naming the item removes every mod’s', () => {
  it('two mods’ rows for one unit both go, and the words say so', () => {
    const mod = provider('CREATE TABLE IF NOT EXISTS Shared (UnitType TEXT REFERENCES Units(Type), X INTEGER);');
    const u = newUnit('Tiger');
    u.lists = { Shared: { removedAll: true } };
    const p = projectOf([mod], u);
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE Shared (UnitType TEXT, X INTEGER); INSERT INTO Shared VALUES ('UNIT_TIGER', 1), ('UNIT_TIGER', 2), ('UNIT_OTHER', 3);");
    for (const f of otherFiles(p)) db.exec(String(f.content));
    expect(db.prepare('SELECT X FROM Shared').all()).toEqual([{ X: 3 }]);
    expect(generateMod(p).explain.flatMap((e) => e.details).join('\n')).toContain('removes every entry of this list that names this item, whichever mod added it');
  });
});

describe('a column naming an item by its row number', () => {
  const lion = (ddl: string, path = 'A.sql') => {
    const mod = provider(ddl, 1, 'dependency', path);
    const u = newUnit('Lion');
    const p = projectOf([mod], u);
    const lists = otherModSettingsOf(p, u).lists;
    if (lists.length) u.lists = { [lists[0]!.table.table]: { added: [{ Bonus: 1 }] } };
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE Units (ID INTEGER PRIMARY KEY, Type TEXT); INSERT INTO Units VALUES (12, 'UNIT_LION'); CREATE TABLE ExtraThings (Owner, Bonus INTEGER);");
    for (const f of otherFiles(p)) db.exec(String(f.content));
    return { p, lists, owner: (db.prepare('SELECT Owner, typeof(Owner) AS t FROM ExtraThings').get() as Row | undefined) };
  };
  it('REFERENCES Units(ID) gets the ID', () => {
    const r = lion('CREATE TABLE ExtraThings (Owner INTEGER REFERENCES Units(ID), Bonus INTEGER)');
    expect(errors(r.p)).toEqual([]);
    expect(r.owner).toEqual({ Owner: 12, t: 'integer' });
  });
  it('REFERENCES Units(Type) gets the game name', () => {
    expect(lion('CREATE TABLE ExtraThings (Owner TEXT REFERENCES Units(Type), Bonus INTEGER)').owner).toEqual({ Owner: 'UNIT_LION', t: 'text' });
  });
  it('REFERENCES Units with no column: the ID for a whole number, the game name for words', () => {
    expect(lion('CREATE TABLE ExtraThings (Owner INTEGER REFERENCES Units, Bonus INTEGER)').owner).toEqual({ Owner: 12, t: 'integer' });
    expect(lion('CREATE TABLE ExtraThings (Owner TEXT REFERENCES Units, Bonus INTEGER)').owner).toEqual({ Owner: 'UNIT_LION', t: 'text' });
  });
  it('XML reference="Units(ID)" gets the ID', () => {
    expect(lion('<GameData><Table name="ExtraThings"><Column name="Owner" type="integer" reference="Units(ID)"/><Column name="Bonus" type="integer"/></Table></GameData>', 'A.xml').owner).toEqual({ Owner: 12, t: 'integer' });
  });
  it('another column of Units hangs no row on the unit', () => {
    expect(lion('CREATE TABLE ExtraThings (Owner TEXT REFERENCES Units(Class), Bonus INTEGER)').lists).toEqual([]);
  });
});

describe('a batch change keeps another mod’s setting on the row', () => {
  const amountSpecs = allChildTableSpecs().filter((s) => s.bulk?.kind === 'amounts');
  it('there are six amount grids', () => expect(amountSpecs).toHaveLength(6));
  for (const spec of amountSpecs) {
    it(`${spec.table}: changing and restoring the amount`, () => {
      const amount = (spec.bulk as { amount: string }).amount;
      const key = Object.fromEntries(spec.key.map((k) => [k, `X_${k}`]));
      const kept: ChildRow[] = [{ ...key, [amount]: 1 }];
      const withExtra = { added: [{ ...key, [amount]: 2, Bonus: 4 }] };
      const to = (n: number, edit: ChildRowsEdit) => planBulkRows(spec, kept, edit, [{ row: { ...key, [amount]: n } }]);
      expect(to(3, withExtra).edit.added).toEqual([{ ...key, [amount]: 3, Bonus: 4 }]);
      // Back to the inherited amount: the extra setting still differs, so the row stays.
      expect(to(1, withExtra).edit.added).toEqual([{ ...key, [amount]: 1, Bonus: 4 }]);
      // With no extra setting, back to the inherited amount restores it.
      const plain = to(1, { added: [{ ...key, [amount]: 2 }] });
      expect(plain.edit.added).toBeUndefined();
      expect(plain.preview[0]!.action).toBe('Put back');
    });
  }
});

describe('settings on theming bonuses with flags left blank', () => {
  it('reach the Museum row the item writes, and only that one of a pair', () => {
    const mod = provider('ALTER TABLE Building_ThemingBonuses ADD COLUMN Extra INTEGER;');
    const c = newBuilding('Gallery');
    c.row.new = 'BUILDING_MUSEUM';
    const base = baseChildRows('Building_ThemingBonuses', 'BUILDING_MUSEUM') as unknown as ChildRow[];
    // The Museum's pairs share a Description and differ in whose works they want.
    const pair = base.filter((r) => base.some((o) => o !== r && o.Description === r.Description));
    expect(pair.length).toBeGreaterThan(1);
    // A row with a flag left out, which the item's own file writes as NULL.
    const target = pair.find((r) => r.RequiresAnyButOwner === undefined || r.RequiresOwner === undefined)!;
    expect(target).toBeDefined();
    c.lists = { Building_ThemingBonuses: { added: [{ ...target, Extra: 17 }] } };
    const p = projectOf([mod], c);
    expect(errors(p)).toEqual([]);
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE Building_ThemingBonuses (${gameTables.Building_ThemingBonuses!.join(', ')}, Extra INTEGER)`);
    for (const f of generateMod(p).files) {
      for (const line of String(f.content).split('\n')) if (/^(INSERT INTO|UPDATE|DELETE FROM) Building_ThemingBonuses /.test(line) && !line.includes('_5CAM_Clone')) db.exec(line);
    }
    const hit = db.prepare('SELECT Description, RequiresOwner, RequiresAnyButOwner FROM Building_ThemingBonuses WHERE Extra = 17').all() as Row[];
    expect(hit).toHaveLength(1);
    expect(hit[0]!.Description).toBe(target.Description);
    expect(Number(hit[0]!.RequiresOwner ?? 0)).toBe(Number(target.RequiresOwner ?? 0));
    expect(Number(hit[0]!.RequiresAnyButOwner ?? 0)).toBe(Number(target.RequiresAnyButOwner ?? 0));
  });
});
