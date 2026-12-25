/**
 * Settings another mod adds (src/core/otherMods.ts): 5CAM reads a mod's database
 * files and learns the columns and tables it adds, keeps that in the project, offers them on the items they belong
 * to, writes them after the item in a file of their own, and makes the mod depend on the other (its `<Dependencies>`
 * entry, with its id and the version read). The fixture mod tests/fixtures/other-mod adds three game speed columns, a
 * unique ability column, a list of its own on each game speed and a table that belongs to no item.
 *
 * The SQLite checks run the fixture's own SQL and then 5CAM's in one database, as the game runs a dependency's files
 * before the mod's (game test G515), and without the fixture's, as with the dependency missing: the statement fails
 * at "no such column", which is why the rule must be "Needs it" (game test G516: the Mods screen refuses the mod).
 */

import { learnFromSql, learnFromXml } from './support/learn';
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { editedRule, learnOtherMod, lowestVersionOf, OTHER_MOD_PARSE_LIMIT, otherModName, readableName, withStored, type OtherModSchema } from '../src/core/otherMods';
import { notOffered, otherModSettingsOf } from '../src/core/otherModItems';
import { withFolderCase } from '../src/main/folderNames';
import { learnModAt } from '../src/main/otherModFiles';
import { newBuilding, newCivilization, newGameSpeed, newOtherModList, newProject, newUnit } from '../src/core/factory';
import { childTableSpec } from '../src/core/schema/childTables';
import { editFromGrid } from '../src/core/schema/childTables/present';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { renderModinfo } from '../src/core/modinfo';
import { loadProject, NewerProjectError } from '../src/core/migrate';
import type { ColumnValue, ModProject, ModRelationship, TweakComponent } from '../src/core/types';
import { assertSavePayload } from '../src/main/projectFiles';
import { newLocalId } from '../src/core/ids';
import { civ5dbColumns } from './support/sqlFixture';

const FIXTURE = join(__dirname, 'fixtures/other-mod/Fixture Speeds (v 3)');
const MODINFO = join(FIXTURE, 'Fixture Speeds.modinfo');
// As the fixture's .modinfo spells it: 5CAM keeps the other mod's own spelling of its id (game test G516 asks about case).
const FIXTURE_ID = 'f1f1f1f1-2222-4333-8444-555555555555';

async function fixtureRule(relation: ModRelationship['relation'] = 'dependency'): Promise<ModRelationship> {
  const read = await learnModAt(MODINFO);
  return { relation, target: 'mod', id: read.id!, title: read.name, minVersion: read.learned.version!, learned: read.learned };
}

function speedChange(columns: TweakComponent['columns'], lists?: TweakComponent['lists']): TweakComponent {
  return { id: newLocalId(), area: 'gameSpeed', row: { existing: 'GAMESPEED_STANDARD' }, name: 'Standard speed changes', columns, texts: {}, assets: {}, ext: {}, ...(lists ? { lists } : {}) };
}

async function projectWith(rule: ModRelationship, ...components: ModProject['components']): Promise<ModProject> {
  const p = newProject('Saga', 'T');
  p.properties.modRelationships = [rule];
  p.components.push(...components);
  return p;
}

const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error');

describe('reading another mod', () => {
  it('learns ALTER TABLE columns, CREATE TABLE and XML tables, with types and starting values', async () => {
    const read = await learnModAt(MODINFO);
    expect(read.id).toBe(FIXTURE_ID);
    expect(read.name).toBe('Fixture Speeds');
    const l = read.learned;
    expect(l.version).toBe(3);
    expect(l.columns).toEqual([
      { table: 'GameSpeeds', column: 'FixtureTradeDuration', kind: 'whole', default: 30 },
      { table: 'GameSpeeds', column: 'FixtureScale', kind: 'number', default: 1.5 },
      { table: 'GameSpeeds', column: 'FixtureSeasonal', kind: 'flag', default: 0 },
      // DEFAULT NULL gives no value to show.
      { table: 'Traits', column: 'FixtureBonusName', kind: 'text' },
    ]);
    expect(l.tables).toEqual([
      { table: 'GameSpeed_FixtureEvents', columns: [
        { column: 'GameSpeedType', kind: 'text', reference: 'GameSpeeds', referenceColumn: 'Type' },
        { column: 'EventName', kind: 'text', notNull: true, required: true },
        { column: 'Turns', kind: 'whole', default: 10 },
      ] },
      // Made only if no mod loaded earlier made it: shared.
      { table: 'Fixture_Options', columns: [{ column: 'Type', kind: 'text' }, { column: 'Value', kind: 'whole', default: 0 }], ifNotExists: true },
      // The ID the database numbers itself is left out.
      { table: 'Fixture_Standalone', columns: [{ column: 'Type', kind: 'text', unique: true }, { column: 'Weight', kind: 'whole', default: 5 }] },
    ]);
    // A file it runs that is not there is said, never guessed.
    expect(l.unread).toEqual(['SQL/Missing.sql']);
  });

  it('reads them written in several ways (quoted names, no COLUMN word, untyped tables)', () => {
    expect(learnFromSql("ALTER TABLE Leaders ADD COLUMN 'ABC_LeaderSceneOverride' TEXT DEFAULT null;").columns).toEqual([{ table: 'Leaders', column: 'ABC_LeaderSceneOverride', kind: 'text' }]);
    const untyped = learnFromSql('CREATE TABLE IF NOT EXISTS Civilization_ABC_Governments(CivilizationType, GovernmentType, Weight);').tables[0]!;
    expect(untyped.columns.map((c) => [c.column, c.kind])).toEqual([['CivilizationType', 'any'], ['GovernmentType', 'any'], ['Weight', 'any']]);
    const xml = learnFromXml('<GameData><Table name="Building_ClassesNeededInCity_DUMMY"><Column name="BuildingType" type="text" reference="Buildings(Type)"/></Table></GameData>');
    expect(xml.tables[0]!.columns[0]).toEqual({ column: 'BuildingType', kind: 'text', reference: 'Buildings', referenceColumn: 'Type' });
    // Comments and words holding a semicolon do not split a statement.
    expect(learnFromSql("-- ALTER TABLE Units ADD COLUMN Fake INTEGER;\nINSERT INTO X VALUES ('a; ALTER TABLE Units ADD COLUMN Fake2 INTEGER');").columns).toEqual([]);
  });

  it('a column the game already has is not one the mod adds', () => {
    expect(learnOtherMod(1, [{ path: 'a.sql', text: 'ALTER TABLE GameSpeeds ADD COLUMN GoldPercent INTEGER DEFAULT 100;' }]).columns).toEqual([]);
  });

  it('keeps a column added to a table the mod makes on that table', () => {
    const l = learnOtherMod(1, [{ path: 'a.sql', text: 'CREATE TABLE Mine (UnitType TEXT); ALTER TABLE Mine ADD COLUMN Extra INTEGER DEFAULT 2;' }]);
    expect(l.columns).toEqual([]);
    expect(l.tables[0]!.columns.map((c) => c.column)).toEqual(['UnitType', 'Extra']);
  });
});

describe('setting another mod’s columns and tables', () => {
  it('writes them after the item, in a file of their own, and the .modinfo depends on the mod with its version', async () => {
    const rule = await fixtureRule();
    const change = speedChange(
      { GoldPercent: 120, FixtureTradeDuration: 45, FixtureSeasonal: 1, FixtureScale: 2.5 },
      { GameSpeed_FixtureEvents: { added: [{ EventName: 'Saga winter', Turns: 20 }] } },
    );
    const speed = newGameSpeed('Saga');
    speed.columns = { ...speed.columns, FixtureTradeDuration: 60 };
    const civ = newCivilization('Vinland');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FixtureBonusName: 'SAGA_BONUS' };
    const p = await projectWith(rule, change, speed, civ);
    expect(errors(p).filter((i) => /Fixture|other mod|Needs it/i.test(i.message))).toEqual([]);

    const mod = generateMod(p);
    const tweakFile = mod.files.find((f) => f.path === 'SQL/Tweak_Standard_speed_changes.sql') ?? mod.files.find((f) => f.componentId === change.id && !f.path.includes('OtherMods'))!;
    // The game's own column in the change's file, never the other mod's.
    expect(tweakFile.content).toContain('GoldPercent');
    expect(tweakFile.content).not.toContain('Fixture');
    const other = mod.files.find((f) => f.componentId === change.id && f.path.startsWith('SQL/OtherMods_'))!;
    expect(other.content).toContain("UPDATE GameSpeeds SET FixtureTradeDuration = 45, FixtureSeasonal = 1, FixtureScale = 2.5 WHERE Type = 'GAMESPEED_STANDARD';");
    expect(other.content).toContain("INSERT INTO GameSpeed_FixtureEvents (GameSpeedType, EventName, Turns) VALUES ('GAMESPEED_STANDARD', 'Saga winter', 20);");
    // Right after the change's own file, in the database update order.
    const paths = mod.files.map((f) => f.path);
    expect(paths.indexOf(other.path)).toBe(paths.indexOf(tweakFile.path) + 1);
    const speedOther = mod.files.find((f) => f.componentId === speed.id && f.path.startsWith('SQL/OtherMods_'))!;
    expect(speedOther.content).toMatch(/UPDATE GameSpeeds SET FixtureTradeDuration = 60 WHERE Type = 'GAMESPEED_T?_?SAGA';/);
    const civOther = mod.files.find((f) => f.componentId === civ.id && f.path.startsWith('SQL/OtherMods_'))!;
    expect(civOther.content).toMatch(/UPDATE Traits SET FixtureBonusName = 'SAGA_BONUS' WHERE Type = 'TRAIT_\w+';/);
    // The civilization's XML never names the other mod's column (a column the table lacks drops the whole XML file).
    for (const f of mod.files.filter((x) => x.componentId === civ.id && x.path.endsWith('.xml'))) expect(String(f.content)).not.toContain('FixtureBonusName');
    // "What this mod does" names them by their words, says where from and that the mod needs it.
    const said = mod.explain.filter((e) => e.componentId === change.id).flatMap((e) => e.details).join('\n');
    expect(said).toContain('Fixture trade duration 45 (from Fixture Speeds)');
    expect(said).toContain('This mod needs Fixture Speeds');

    const modinfo = renderModinfo({ properties: p.properties, files: [], updateDatabase: [] });
    expect(modinfo).toContain(`<Mod id="${FIXTURE_ID}" minversion="3" maxversion="999" title="Fixture Speeds" />`);
    expect(modinfo.indexOf(FIXTURE_ID)).toBeGreaterThan(modinfo.indexOf('<Dependencies>'));
    expect(modinfo.indexOf(FIXTURE_ID)).toBeLessThan(modinfo.indexOf('</Dependencies>'));
  });

  it('runs after the other mod’s own SQL, and stops at "no such column" without it', async () => {
    const rule = await fixtureRule();
    const p = await projectWith(rule, speedChange({ FixtureTradeDuration: 45, FixtureSeasonal: 1 }, { GameSpeed_FixtureEvents: { added: [{ EventName: 'Saga winter', Turns: 20 }] } }));
    const sql = generateMod(p).files.filter((f) => f.path.startsWith('SQL/OtherMods_')).map((f) => String(f.content)).join('\n');
    const gameDb = () => {
      const db = new DatabaseSync(':memory:');
      for (const table of ['GameSpeeds', 'Traits']) db.exec(`CREATE TABLE ${table} (${civ5dbColumns(table).map((c) => (c === 'Type' ? '"Type" TEXT UNIQUE' : `"${c}"`)).join(', ')});`);
      db.exec("INSERT INTO GameSpeeds (Type) VALUES ('GAMESPEED_STANDARD');");
      return db;
    };
    const withIt = gameDb();
    withIt.exec(readFileSync(join(FIXTURE, 'SQL/Columns.sql'), 'utf8'));
    withIt.exec(sql);
    expect(withIt.prepare("SELECT FixtureTradeDuration, FixtureSeasonal, FixtureScale FROM GameSpeeds WHERE Type = 'GAMESPEED_STANDARD'").get()).toEqual({ FixtureTradeDuration: 45, FixtureSeasonal: 1, FixtureScale: 1.5 });
    expect(withIt.prepare('SELECT EventName, Turns FROM GameSpeed_FixtureEvents ORDER BY rowid').all()).toEqual([{ EventName: 'Harvest; feast', Turns: 12 }, { EventName: 'Saga winter', Turns: 20 }]);
    withIt.close();
    const without = gameDb();
    expect(() => without.exec(sql)).toThrow(/no such column|no such table/);
    without.close();
  });

  it('refuses a setting of a mod it does not need, a value of the wrong kind, and one the newer version dropped', async () => {
    const after = (await fixtureRule('reference'));
    const ref = await projectWith(after, speedChange({ FixtureTradeDuration: 45 }));
    // Loads after it only: allowed, with a warning saying what players without it get.
    expect(errors(ref).filter((i) => /Fixture/.test(i.message))).toEqual([]);
    expect(validateProject(ref).filter((i) => i.severity === 'warning' && i.field === 'FixtureTradeDuration').map((i) => i.message).join('\n')).toMatch(/only loads after Fixture Speeds when both are on\. For players without Fixture Speeds, the game stops reading/);
    const blocked = await projectWith(await fixtureRule('block'), speedChange({ FixtureTradeDuration: 45 }));
    expect(errors(blocked).map((i) => i.message).join('\n')).toMatch(/cannot be used with Fixture Speeds\. Choose “Needs it”/);

    const rule = await fixtureRule();
    const wrong = await projectWith(rule, speedChange({ FixtureTradeDuration: 'many', FixtureSeasonal: 3 }, { GameSpeed_FixtureEvents: { added: [{ EventName: 'x', Turns: 'soon', Nope: 1 }] } }));
    const messages = errors(wrong).map((i) => [i.field, i.message]);
    expect(messages).toContainEqual(['FixtureTradeDuration', expect.stringMatching(/“Fixture trade duration” \(Modders: GameSpeeds.FixtureTradeDuration\) takes a whole number/)]);
    expect(messages).toContainEqual(['FixtureSeasonal', expect.stringMatching(/takes Yes or No/)]);
    expect(messages).toContainEqual(['GameSpeed_FixtureEvents', expect.stringMatching(/entry 1: “Turns” takes a whole number/)]);
    expect(messages).toContainEqual(['GameSpeed_FixtureEvents', expect.stringMatching(/does not have as last read \(Modders: Nope\)/)]);

    // A line without a value its table requires (NOT NULL, no starting value); a game name the game does not have.
    const units = { ...rule, learned: { ...rule.learned!, tables: [...rule.learned!.tables, { table: 'GameSpeed_FixtureUnits', columns: [{ column: 'GameSpeedType', kind: 'text' as const, reference: 'GameSpeeds' }, { column: 'UnitType', kind: 'text' as const, reference: 'Units' }] }] } };
    const lines = await projectWith(units, speedChange({}, { GameSpeed_FixtureEvents: { added: [{ Turns: 5 }] }, GameSpeed_FixtureUnits: { added: [{ UnitType: 'UNIT_NOPE' }, { UnitType: 'UNIT_WARRIOR' }] } }));
    const lineErrors = errors(lines).map((i) => i.message);
    expect(lineErrors).toContainEqual(expect.stringMatching(/entry 1: “Event name” must be filled in/));
    expect(lineErrors).toContainEqual(expect.stringMatching(/entry 1: “Unit type” is set to something that neither the game nor this mod has \(Modders: UNIT_NOPE\)/));
    expect(lineErrors.filter((m) => /UNIT_WARRIOR/.test(m))).toEqual([]);

    // Its version 4 no longer adds FixtureScale: the change that set it is refused, in words that say why.
    const newer: OtherModSchema = { ...rule.learned!, version: 4, columns: rule.learned!.columns.filter((c) => c.column !== 'FixtureScale') };
    const dropped = await projectWith({ ...rule, minVersion: 4, learned: newer }, speedChange({ FixtureScale: 2 }));
    const msg = errors(dropped).find((i) => i.field === 'FixtureScale')!.message;
    expect(msg).toMatch(/FixtureScale/);
    expect(msg).toContain('Fixture Speeds (version 4)');
    expect(msg).toContain('its newer version no longer has it');
  });

  it('warns about files it could not read; a project with none read is unchanged', async () => {
    const rule = await fixtureRule();
    const p = await projectWith(rule);
    expect(validateProject(p).filter((i) => i.severity === 'warning' && i.field === 'modRelationships').map((i) => i.message).join('\n')).toContain('SQL/Missing.sql');
    // Without a mod read, an unknown column is refused as it always was.
    const plain = newProject('Plain', 'T');
    plain.components.push(speedChange({ FixtureTradeDuration: 45 }));
    expect(errors(plain).map((i) => i.message).join('\n')).toMatch(/a setting 5CAM cannot change for a game speed \(Modders: GameSpeeds.FixtureTradeDuration\)\. Remove it\.$/m);
  });
});

describe('keeping what was read in the project', () => {
  it('opens without the other mod’s files, refuses a newer 5CAM’s part and a damaged record', async () => {
    const rule = await fixtureRule();
    const p = await projectWith(rule, speedChange({ FixtureTradeDuration: 45 }));
    const saved = JSON.parse(JSON.stringify(p)) as Record<string, unknown>;
    const loaded = loadProject(saved);
    expect(loaded.properties.modRelationships![0]!.learned).toEqual(rule.learned);
    expect(generateMod(loaded).files.some((f) => f.path.startsWith('SQL/OtherMods_'))).toBe(true);

    const newer = JSON.parse(JSON.stringify(p)) as { properties: { modRelationships: { learned: Record<string, unknown> }[] } };
    newer.properties.modRelationships[0]!.learned.rows = [];
    expect(() => loadProject(newer)).toThrow(NewerProjectError);
    const newerKind = JSON.parse(JSON.stringify(p)) as { properties: { modRelationships: { learned: { columns: { kind: string }[] } }[] } };
    newerKind.properties.modRelationships[0]!.learned.columns[0]!.kind = 'colour';
    expect(() => loadProject(newerKind)).toThrow(NewerProjectError);
    const damaged = JSON.parse(JSON.stringify(p)) as { properties: { modRelationships: { learned: { columns: unknown } }[] } };
    damaged.properties.modRelationships[0]!.learned.columns = 'none';
    expect(() => loadProject(damaged)).toThrow(/what 5CAM had read of another mod .* cannot be used/);
  });
});

describe('reading another mod: changes of shape', () => {
  it('follows defaults, keys, shared tables and drops and renames in file order', () => {
    const l = learnOtherMod(2, [{
      path: 'a.sql',
      text: [
        'CREATE TABLE Mine (ID INTEGER, UnitType TEXT, Amount INTEGER DEFAULT(5), Seen TEXT DEFAULT CURRENT_TIMESTAMP, Note TEXT DEFAULT NULL, PRIMARY KEY (ID));',
        'CREATE TABLE IF NOT EXISTS SHARED_OPTIONS (Type TEXT, Value INTEGER);',
        'CREATE TEMP TABLE Scratch (A INTEGER);',
        'CREATE TABLE Copy AS SELECT * FROM Units;',
        'DROP TABLE Copy;',
        'CREATE TABLE Kept AS SELECT * FROM Units;',
        'ALTER TABLE Units ADD COLUMN Old INTEGER;',
        'ALTER TABLE Units RENAME COLUMN Old TO NewName;',
        'ALTER TABLE Units ADD COLUMN Gone INTEGER;',
        'ALTER TABLE Units DROP COLUMN Gone;',
        'ALTER TABLE Mine RENAME TO Mine2;',
        'ALTER TABLE Building_YieldChanges ADD COLUMN FixtureExtra INTEGER DEFAULT 0;',
        'CREATE TABLE Dropped (A TEXT); DROP TABLE IF EXISTS Dropped;',
      ].join('\n'),
    }]);
    expect(l.tables).toEqual([
      // PRIMARY KEY (ID) as a table constraint: ID is the row number, set by no one.
      { table: 'SHARED_OPTIONS', columns: [{ column: 'Type', kind: 'text' }, { column: 'Value', kind: 'whole' }], ifNotExists: true },
      { table: 'Mine2', columns: [{ column: 'UnitType', kind: 'text' }, { column: 'Amount', kind: 'whole', default: 5 }, { column: 'Seen', kind: 'text' }, { column: 'Note', kind: 'text' }], unsupported: ['Seen: a starting value 5CAM does not read'] },
    ]);
    expect(l.columns.map((c) => `${c.table}.${c.column}`)).toEqual(['Units.NewName', 'Building_YieldChanges.FixtureExtra']);
    // A scratch copy dropped again says nothing; one kept makes the mod not fully read.
    expect(l.unclear).toEqual(['a.sql: Mine: Seen: a starting value 5CAM does not read', 'a.sql: CREATE TABLE Kept AS SELECT * FROM Units']);
    // A setting on a game list whose rows 5CAM writes from its own list boxes is said, with why.
    // A building's yields are a list of 5CAM's: offered there.
    expect(notOffered(l)).toEqual([]);
    expect(learnFromXml('<GameData><Table name="X"><Column name="A" type="text" default="NULL"/><Column name="ID" type="integer" primarykey="true"/></Table></GameData>').tables).toEqual([{ table: 'X', columns: [{ column: 'A', kind: 'text' }] }]);
  });

  it('reads a large file whose tags never close in linear time', () => {
    const t = Date.now();
    learnFromXml('<GameData><Table name="A">' + '<Column name="x" type="text" />'.repeat(400_000));
    learnFromXml('<!--' + '<Table name="A">'.repeat(500_000));
    learnFromXml('<Table name="T"><Column name="a"/></Table>\n'.repeat(200_000));
    learnFromSql("'" + 'a;'.repeat(2_000_000));
    expect(Date.now() - t).toBeLessThan(5000);
    expect(learnOtherMod(1, [{ path: 'big.xml', text: 'x'.repeat(OTHER_MOD_PARSE_LIMIT + 1) }]).unread).toEqual(['big.xml']);
  });

  it('names columns readably, keeping acronyms, and strips colour tags from mod names', () => {
    expect(readableName('IsNoWater')).toBe('No water (Yes/No)');
    expect(readableName('NumFreeGP')).toBe('Number of free GP');
    expect(readableName('ABC_TRBonus')).toBe('ABC TR bonus');
    expect(otherModName({ title: '[COLOR_POSITIVE_TEXT](1) Wider World[ENDCOLOR]' })).toBe('(1) Wider World');
    expect(otherModName({ title: "[BNW] Harvest's Date" })).toBe("[BNW] Harvest's Date");
  });

  it('finds the files of a mod written on Windows in any case', async () => {
    // A disk that finds a file in any case (as Windows) opens it by the name asked for.
    const anyCase = existsSync(join(FIXTURE, 'sql/columns.SQL'));
    expect(await withFolderCase(FIXTURE, 'sql/columns.SQL')).toBe(anyCase ? 'sql/columns.SQL' : 'SQL/Columns.sql');
  });

  it('drops what was read when a rule points at another mod, and takes a version’s whole part', () => {
    const rule: ModRelationship = { relation: 'dependency', target: 'mod', id: FIXTURE_ID, title: 'X', learned: { version: 1, columns: [], tables: [], unread: [] } };
    expect(editedRule(rule, { id: FIXTURE_ID.toUpperCase() }).learned).toBeDefined();
    expect(editedRule(rule, { title: 'Y' }).learned).toBeDefined();
    expect(editedRule(rule, { id: 'A1B2C3D4-1234-4567-89AB-1234567890AB' }).learned).toBeUndefined();
    expect(editedRule(rule, { target: 'dlc' }).learned).toBeUndefined();
    expect(lowestVersionOf(1.1)).toBe(1);
    expect(lowestVersionOf(null)).toBeUndefined();
  });
});

describe('two mods, loading after one, removing its rows, and rows of a list of no item', () => {
  it('a column two mods add is one box, given to the one this mod needs', async () => {
    const needed = await fixtureRule();
    const other: ModRelationship = { relation: 'reference', target: 'mod', id: 'A1B2C3D4-1234-4567-89AB-1234567890AB', title: 'Other Speeds', learned: { ...needed.learned! } };
    const p = await projectWith(needed, speedChange({ FixtureTradeDuration: 45 }));
    p.properties.modRelationships = [other, needed];
    const { boxes } = otherModSettingsOf(p, p.components[0]!);
    expect(boxes.filter((b) => b.field === 'FixtureTradeDuration').map((b) => otherModName(b.mod))).toEqual(['Fixture Speeds']);
    const sql = String(generateMod(p).files.find((f) => f.path.startsWith('SQL/OtherMods_'))!.content);
    expect(sql).toContain('(Fixture Speeds)');
    expect(sql).not.toContain('Other Speeds');
  });

  it('removes rows the other mod adds, and quotes a table named like a keyword', async () => {
    const rule = await fixtureRule();
    const p = await projectWith(rule, speedChange({}, { GameSpeed_FixtureEvents: { removed: [{ EventName: 'Harvest; feast' }] } }));
    expect(errors(p)).toEqual([]);
    const sql = String(generateMod(p).files.find((f) => f.path.startsWith('SQL/OtherMods_'))!.content);
    expect(sql).toContain("DELETE FROM GameSpeed_FixtureEvents WHERE GameSpeedType = 'GAMESPEED_STANDARD' AND EventName = 'Harvest; feast';");
    const db = new DatabaseSync(':memory:');
    for (const table of ['GameSpeeds', 'Traits']) db.exec(`CREATE TABLE ${table} (${civ5dbColumns(table).map((c) => (c === 'Type' ? '"Type" TEXT UNIQUE' : `"${c}"`)).join(', ')});`);
    db.exec("INSERT INTO GameSpeeds (Type) VALUES ('GAMESPEED_STANDARD');");
    db.exec(readFileSync(join(FIXTURE, 'SQL/Columns.sql'), 'utf8'));
    db.exec(sql);
    expect(db.prepare('SELECT COUNT(*) AS n FROM GameSpeed_FixtureEvents').get()).toEqual({ n: 0 });
    db.close();
    // A line to remove that gives nothing would remove every entry of the item: refused.
    const all = await projectWith(rule, speedChange({}, { GameSpeed_FixtureEvents: { removed: [{}] } }));
    expect(errors(all).map((i) => i.message).join('\n')).toMatch(/gives no value, so it would remove every entry of the item \(to do that on purpose, press “Remove every entry of this list naming this item \(from any mod\)…”\)/);

    const order: ModRelationship = { ...rule, learned: { ...rule.learned!, tables: [{ table: 'Order', columns: [{ column: 'Type', kind: 'text' }] }] } };
    const q = await projectWith(order, { ...newOtherModList('Orders'), ext: { mod: FIXTURE_ID, table: 'Order' }, lists: { Order: { added: [{ Type: 'A' }] } } });
    expect(String(generateMod(q).files.find((f) => f.path.startsWith('SQL/OtherModList_'))!.content)).toContain(`INSERT INTO "Order" (Type) VALUES ('A');`);
  });

  it('loads after a mod if installed: its lists are made empty first, its columns come last and stop only their file', async () => {
    const after = await fixtureRule('reference');
    const p = await projectWith(after, speedChange({ GoldPercent: 120, FixtureTradeDuration: 45 }, { GameSpeed_FixtureEvents: { added: [{ EventName: 'Saga winter' }] } }));
    expect(errors(p)).toEqual([]);
    const mod = generateMod(p);
    const sql = String(mod.files.find((f) => f.path.startsWith('SQL/OtherMods_'))!.content);
    const stand = sql.indexOf('CREATE TABLE IF NOT EXISTS GameSpeed_FixtureEvents (GameSpeedType TEXT, EventName TEXT, Turns INTEGER DEFAULT 10);');
    expect(stand).toBeGreaterThan(-1);
    expect(stand).toBeLessThan(sql.indexOf('INSERT INTO GameSpeed_FixtureEvents'));
    expect(sql.indexOf('INSERT INTO GameSpeed_FixtureEvents')).toBeLessThan(sql.indexOf('UPDATE GameSpeeds'));
    expect(mod.explain.flatMap((e) => e.details).join('\n')).toContain('Without Fixture Speeds these settings do nothing');
    // Without the mod: the rows go into the stand-in, then the game stops at the column.
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE GameSpeeds (${civ5dbColumns('GameSpeeds').map((c) => (c === 'Type' ? '"Type" TEXT UNIQUE' : `"${c}"`)).join(', ')}); INSERT INTO GameSpeeds (Type) VALUES ('GAMESPEED_STANDARD');`);
    expect(() => db.exec(sql)).toThrow(/no such column: FixtureTradeDuration/);
    expect(db.prepare('SELECT EventName FROM GameSpeed_FixtureEvents').all()).toEqual([{ EventName: 'Saga winter' }]);
    db.close();
    // The .modinfo lists it under References.
    const modinfo = renderModinfo({ properties: p.properties, files: [], updateDatabase: [] });
    expect(modinfo.indexOf(FIXTURE_ID)).toBeGreaterThan(modinfo.indexOf('<References>'));
  });

  it('rows of a list of no item: a kind of its own, checked against the columns read', async () => {
    const rule = await fixtureRule();
    const rows = { ...newOtherModList('Weights'), ext: { mod: FIXTURE_ID.toUpperCase(), table: 'Fixture_Standalone' }, lists: { Fixture_Standalone: { added: [{ Type: 'FIXTURE_A', Weight: 7 }], removed: [{ Type: 'FIXTURE_OLD' }] } } };
    const p = await projectWith(rule, rows);
    expect(errors(p)).toEqual([]);
    const file = generateMod(p).files.find((f) => f.path.startsWith('SQL/OtherModList_'))!;
    expect(String(file.content)).toContain("DELETE FROM Fixture_Standalone WHERE Type = 'FIXTURE_OLD';");
    expect(String(file.content)).toContain("INSERT INTO Fixture_Standalone (Type, Weight) VALUES ('FIXTURE_A', 7);");
    const bad = await projectWith(rule, { ...rows, lists: { Fixture_Standalone: { added: [{ Weight: 'heavy' }] } } });
    expect(errors(bad).map((i) => i.message).join('\n')).toMatch(/entry 1: “Weight” takes a whole number/);
    const none = await projectWith(rule, { ...rows, ext: { mod: FIXTURE_ID, table: 'Nope' } });
    expect(errors(none).map((i) => i.message).join('\n')).toMatch(/the list “Nope” .* was not in the mods when 5CAM last read them/);
  });
});

describe('another mod\u2019s settings on lists, kinds and rules; removing every row of an item', () => {
  const withExtra = (rule: ModRelationship): ModRelationship => ({
    ...rule,
    learned: { ...rule.learned!, columns: [...rule.learned!.columns, { table: 'Building_YieldChanges', column: 'FixtureExtra', kind: 'whole', default: 0 }, { table: 'BuildingClasses', column: 'FixtureReward', kind: 'flag' }, { table: 'Defines', column: 'FixtureMarker', kind: 'flag' }] },
  });

  it('a column another mod adds to a list 5CAM writes is set on the item\u2019s rows, written after them by the row\u2019s key', async () => {
    const rule = withExtra(await fixtureRule());
    const b = newBuilding('Saga Hall');
    b.ext.availability = { mode: 'everyone' };
    b.lists = { ...b.lists, Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 2, FixtureExtra: 3 }] } };
    b.ext.classColumns = { FixtureReward: 1 };
    const p = await projectWith(rule, b);
    expect(errors(p)).toEqual([]);
    const all = generateMod(p).files;
    const own = all.filter((f) => f.componentId === b.id && !f.path.startsWith('SQL/OtherMods_')).map((f) => String(f.content)).join('\n');
    expect(own).not.toContain('FixtureExtra');
    const sql = String(all.find((f) => f.componentId === b.id && f.path.startsWith('SQL/OtherMods_'))!.content);
    expect(sql).toMatch(/UPDATE Building_YieldChanges SET FixtureExtra = 3 WHERE BuildingType = 'BUILDING_\w*SAGA_HALL' AND YieldType = 'YIELD_CULTURE';/);
    expect(sql).toMatch(/UPDATE BuildingClasses SET FixtureReward = 1 WHERE Type = 'BUILDINGCLASS_\w*SAGA_HALL';/);
    const bad = await projectWith(rule, { ...b, lists: { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 2, FixtureExtra: 'lots' }] } }, ext: { ...b.ext, classColumns: { Nope: 1 } } });
    const messages = errors(bad).map((i) => i.message).join('\n');
    expect(messages).toMatch(/entry 1: “Fixture extra” \(Modders: Building_YieldChanges.FixtureExtra\) takes a whole number/);
    expect(messages).toMatch(/it has a setting that neither the game nor a mod named under Mod properties has \(Modders: BuildingClasses.Nope\)/);
    // The game rules' list: said why not.
    expect(notOffered(rule.learned!)).toEqual([{ what: '1 setting on Defines', why: expect.stringContaining('holds one value for each rule') }]);
  });

  it('changing a yield in the grid keeps another mod\u2019s setting on that row', () => {
    const spec = childTableSpec('Building_YieldChanges')!;
    const next = editFromGrid(spec, { added: [{ YieldType: 'YIELD_CULTURE', Yield: 2, FixtureExtra: 3 }] }, { YIELD_CULTURE: 4 });
    expect(next.added).toEqual([{ FixtureExtra: 3, YieldType: 'YIELD_CULTURE', Yield: 4 }]);
  });

  it('removes every entry the other mod gives the item, and only that item\u2019s', async () => {
    const rule = await fixtureRule();
    const p = await projectWith(rule, speedChange({}, { GameSpeed_FixtureEvents: { removedAll: true, added: [{ EventName: 'Saga winter' }] } }));
    expect(errors(p)).toEqual([]);
    const sql = String(generateMod(p).files.find((f) => f.path.startsWith('SQL/OtherMods_'))!.content);
    expect(sql).toContain("DELETE FROM GameSpeed_FixtureEvents WHERE GameSpeedType = 'GAMESPEED_STANDARD';");
    const db = new DatabaseSync(':memory:');
    for (const table of ['GameSpeeds', 'Traits']) db.exec(`CREATE TABLE ${table} (${civ5dbColumns(table).map((c) => (c === 'Type' ? '"Type" TEXT UNIQUE' : `"${c}"`)).join(', ')});`);
    db.exec("INSERT INTO GameSpeeds (Type) VALUES ('GAMESPEED_STANDARD'), ('GAMESPEED_QUICK');");
    db.exec(readFileSync(join(FIXTURE, 'SQL/Columns.sql'), 'utf8'));
    db.exec("INSERT INTO GameSpeed_FixtureEvents (GameSpeedType, EventName) VALUES ('GAMESPEED_QUICK', 'Quick harvest');");
    db.exec(sql);
    expect(db.prepare('SELECT GameSpeedType, EventName FROM GameSpeed_FixtureEvents ORDER BY rowid').all()).toEqual([{ GameSpeedType: 'GAMESPEED_QUICK', EventName: 'Quick harvest' }, { GameSpeedType: 'GAMESPEED_STANDARD', EventName: 'Saga winter' }]);
    db.close();
    // On a list of no item it would empty the whole list: refused.
    const whole = await projectWith(rule, { ...newOtherModList('All'), ext: { mod: FIXTURE_ID, table: 'Fixture_Standalone' }, lists: { Fixture_Standalone: { removedAll: true } } });
    expect(errors(whole).map((i) => i.message).join('\n')).toMatch(/removes every entry of a list that belongs to no item/);
  });
});

describe('names, starting values and texts written another way', () => {
  const SQL = (column: string) => `ALTER TABLE Units ADD COLUMN ${column} INTEGER DEFAULT 0; ALTER TABLE Building_YieldChanges ADD COLUMN ${column} INTEGER DEFAULT 0; CREATE TABLE Unit_Perks (UnitType TEXT REFERENCES Units(Type), ${column} INTEGER NOT NULL UNIQUE);`;
  const ruleFor = (column: string): ModRelationship => ({ relation: 'dependency', target: 'mod', id: FIXTURE_ID, title: 'Ranges', minVersion: 1, learned: learnOtherMod(1, [{ path: 'a.sql', text: SQL(column) }]) });
  const written = (p: ModProject) => generateMod(p).files.map((f) => f.content).join('\n');

  it('a value set under a spelling the mod no longer uses is checked, written and shown under the one it has', async () => {
    const unit = newUnit('Ranger');
    unit.columns.ExtraRange = 3;
    unit.lists = { unit_perks: { added: [{ ExtraRange: 7 }] } };
    const tower = newBuilding('Tower');
    tower.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1, ExtraRange: 5 }] } };
    const p = await projectWith(ruleFor('extraRange'), unit, tower);
    expect(errors(p)).toEqual([]);
    const sql = written(p);
    expect(sql).toMatch(/UPDATE Units SET extraRange = 3 WHERE/);
    expect(sql).toMatch(/INSERT INTO Unit_Perks[\s\S]*?extraRange[\s\S]*?7/);
    expect(sql).toMatch(/UPDATE Building_YieldChanges SET extraRange = 5 WHERE/);
    expect(sql).not.toMatch(/ExtraRange/);
    // A wrong value is refused under either spelling.
    unit.columns.ExtraRange = 'far';
    expect(errors(p).map((i) => i.field)).toEqual(['extraRange']);
  });

  it('a value held under both spellings is written once: the one its box shows', async () => {
    const unit = newUnit('Ranger');
    unit.columns.ExtraRange = 3;
    unit.columns.extraRange = 4;
    const sql = written(await projectWith(ruleFor('extraRange'), unit));
    expect(sql).toMatch(/UPDATE Units SET extraRange = 4 WHERE/);
    expect(sql).not.toMatch(/ExtraRange/);
    // Changing it, or taking it out, leaves neither spelling behind.
    expect(withStored<ColumnValue>(unit.columns, 'extraRange', 5)).not.toHaveProperty('ExtraRange');
    expect(withStored<ColumnValue>(unit.columns, 'extraRange', undefined)).toEqual(newUnit('Ranger').columns);
  });

  it('a starting value past any number is one 5CAM does not read, and the project still saves', async () => {
    for (const value of ['9e999', '-9e999', "'9e999'", `0x${'f'.repeat(300)}`]) {
      const learned = learnFromSql(`ALTER TABLE Units ADD COLUMN MaxThing REAL DEFAULT ${value};`);
      expect(learned.columns[0], value).toEqual({ table: 'Units', column: 'MaxThing', kind: 'number' });
    }
    const p = await projectWith({ ...ruleFor('x'), learned: learnOtherMod(1, [{ path: 'a.sql', text: 'ALTER TABLE Units ADD COLUMN MaxThing REAL DEFAULT 9e999;' }]) });
    expect(() => assertSavePayload(p)).not.toThrow();
  });

  it('a letter that grows when made small does not shift what is read of an XML file', () => {
    const xml = (words: string) => `<GameData><Words Name="${words}"/><Table name="My_Table"><Column name="UnitType" type="text"/><COLUMN name="Amount" type="integer"/></Table></GameData>`;
    const plain = learnFromXml(xml('I'));
    expect(plain.tables[0]!.columns.map((c) => c.column)).toEqual(['UnitType', 'Amount']);
    expect(learnFromXml(xml('\u0130\u0130\u0130\u0130\u0130'))).toEqual(plain);
  });
});
