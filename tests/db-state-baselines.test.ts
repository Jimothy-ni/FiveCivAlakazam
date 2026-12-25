/**
 * Database-state baselines.
 *
 * The contract for a change to the code is "the same database state on
 * the real database, not the same SQL text": for every example and test
 * project, the rows its mod leaves in the game's gameplay database (added,
 * removed, changed against the unmodded all-DLC export) must not change. How
 * the mod is applied and what the state holds: tests/support/civ5dbState.ts.
 *
 * Projects: every builder and every committed project folder (tests/support/fixtureProjects.ts)
 * loaded through loadProject (both against the one baseline `example-<slug>`,
 * so the saved file and the builder must agree on the game's database too),
 * the two golden-output projects, tests/support/sampleProject, and the three
 * coverage projects of tests/support/coverageProjects.ts: `every-change-area`
 * (one change per change area, with lists, texts, add-ons, game texts
 * replaced, and a chain of changes to one item), `every-kind` (one new item of
 * every kind) and `every-typed-field` (every typed field of every kind set; a
 * walk over the factories' fields below fails for a field no project sets).
 *
 * Defaults hidden in typed fields (a leader's flavours written as 5, …) are
 * in these states as plain rows: every project with a new civilization
 * (`golden-full-civ`, `sample-project`, `example-atlantis`,
 * `example-frontier-folk`, `every-kind`, `every-typed-field`) pins its
 * Leaders personality columns, Leader_Flavors (38 rows),
 * Leader_MajorCivApproachBiases, Leader_MinorCivApproachBiases and the rest;
 * and a column a row leaves out holds the game's default (from the game's
 * schema), so a default the generator starts writing, or stops writing, shows.
 * `every-change-area` replaces game texts (a city-state's name, a policy
 * branch's screen title and tooltip: <Delete Tag> then a row in GameText.xml).
 *
 * A missing baseline fails. After an intended change to what the game gets:
 *   UPDATE_BASELINES=1 npx vitest run tests/db-state-baselines.test.ts
 * (refused when CI is set: a baseline is rewritten on purpose, and its diff read).
 */

import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_PROJECTS, projectFolders } from './support/fixtureProjects';
import { loadProject } from '../src/core/migrate';
import { areaAssets, areaSpec, areaTexts } from '../src/core/schema/areas';
import { areaWritesWords } from './support/writesWords';
import type { NewKind } from '../src/core/types';
import type { ModProject } from '../src/core/types';
import { ApplierUnsupported, GAME_SCHEMA, GAME_TEXT, RENUMBERED, SQL_TYPE, applyUpdateFiles, databaseState, freshRealDb, projectDatabaseState } from './support/civ5dbState';
import { fullProject, tweakProject } from './support/goldenProjects';
import { everyChangeAreaProject, everyKindProject, everyTypedFieldProject, greatWorksProject, sharedListsProject, soundAndMapsProject, typedEdgeCasesProject } from './support/coverageProjects';
import { COMPONENT_DEFS } from '../src/core/registry';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { componentFieldPaths } from './support/componentFields';
import { sampleProject } from './support/sampleProject';
import { isTweak, kindOf } from '../src/core/types';
import { PLURAL_NAME_FIELD, takesPluralName } from '../src/core/pluralName';

const BASELINES = join(__dirname, 'baselines/db-state');
const UPDATE = process.env.UPDATE_BASELINES === '1';

interface Case {
  /** Test title. */
  title: string;
  /** Baseline file name (without .json). */
  baseline: string;
  build(): ModProject;
}

const cases: Case[] = [
  ...ALL_PROJECTS.map((e) => ({ title: `example builder ${e.slug}`, baseline: `example-${e.slug}`, build: () => e.build() })),
  ...projectFolders().map((f) => ({ title: `${f.name}/project.5cam.json`, baseline: `example-${f.slug}`, build: () => loadProject(JSON.parse(readFileSync(f.file, 'utf8'))) })),
  { title: 'golden full-civ', baseline: 'golden-full-civ', build: fullProject },
  { title: 'golden tweak-only', baseline: 'golden-tweak-only', build: tweakProject },
  { title: 'sampleProject', baseline: 'sample-project', build: () => sampleProject().project },
  { title: 'coverage: every change area', baseline: 'every-change-area', build: everyChangeAreaProject },
  { title: 'coverage: every kind', baseline: 'every-kind', build: everyKindProject },
  { title: 'coverage: every typed field', baseline: 'every-typed-field', build: everyTypedFieldProject },
  { title: 'coverage: typed edge cases', baseline: 'typed-edge-cases', build: typedEdgeCasesProject },
  { title: 'coverage: Great Works', baseline: 'great-works', build: greatWorksProject },
  // The two lists of one game table, from both sides, and bases this mod changes.
  { title: 'coverage: shared lists', baseline: 'shared-lists', build: sharedListsProject },
  // Every recording route and a map script, with stand-in bytes (civ5dbState stubAsset).
  { title: 'coverage: sounds and maps', baseline: 'sounds-and-maps', build: soundAndMapsProject },
];

if (UPDATE && process.env.CI) throw new Error('UPDATE_BASELINES is refused under CI: baselines are rewritten on purpose, by hand, and reviewed.');

/** Fields no baseline needs to set, each with why. */
const FIELD_WALK_EXCLUDED: Record<string, string> = {
  id: 'the project-local id; never written to the mod',
  area: 'what the component is, not a setting',
  name: 'always differs from the factory name; its rows are what the baselines hold',
  dbName: 'the frozen identity, set at export from the name',
  'concept.ext': 'none of its own: one shape for every item (types.ts)',
  'civilization.ext.leader.dbName': 'the frozen leader identity, set at export from the leader name',
  'civilization.ext.ability.dbName': 'the frozen ability identity, set at export from the ability name',
  'civilization.ext.ability.assets': 'an ability has no image of its own (an empty record kept for the one shape)',
  'civilization.ext.leader.texts': 'its page is the civilization\'s where it has no words of its own (tests/leader-page.test.tsx)',
  'resource.ext.scatterPerCivilization': 'it writes a script, no row (tests/resource-scatter.test.ts)',
  'era.ext': 'none of its own: one shape for every item (types.ts)',
  'era.texts': 'an era has no text box: its name is its only words (generate/era.ts)',
  'policy.ext': 'none of its own: one shape for every item (types.ts)',
  'belief.ext': 'none of its own: one shape for every item (types.ts)',
  'gameSpeed.ext': 'none of its own: one shape for every item (types.ts)',
  'handicap.ext': 'none of its own: one shape for every item (types.ts)',
  'project.ext': 'none of its own: one shape for every item (types.ts)',
  'cityState.ext': 'none of its own: one shape for every item (types.ts)',
  'religion.columns': 'no box of its own: every column is the app\'s, from its name, text and symbol (tableFields/religions.ts)',
  'religion.ext': 'none of its own: one shape for every item (types.ts)',
  'religion.lists': 'no list of its own: what it does comes from its founder\'s beliefs; a civilization prefers it in its own list',
  'greatWork.ext': 'none of its own: one shape for every item (types.ts)',
  'greatWork.lists': 'no list of its own: what carries it is a name in a Great Person\'s list or a building\'s Free Great Work (great-works baseline)',
  'process.ext': 'none of its own: one shape for every item (types.ts)',
  // A unit type is a name and a list; neither kind has an image or a part of its own, and
  // neither has effects to leave out ("Start with no copied effects" is not drawn: its list is what it is).
  'unitCombat.ext': 'none of its own: one shape for every item (types.ts)',
  'unitCombat.texts': 'a unit type has no text but its name (UnitCombatInfos: Type and Description)',
  'unitCombat.columns': 'a unit type has no setting but its name (UnitCombatInfos: Type and Description)',
  'unitCombat.row.noCopiedEffects': 'its one copied list is what it is (cloneCoverage: plumbing), so the switch is not drawn',
  'goodyHut.ext': 'none of its own: one shape for every item (types.ts)',
  'goodyHut.row.noCopiedEffects': 'its one copied list is where it is found (cloneCoverage: plumbing), so the switch is not drawn',
  // A new goal (flavor) is a name and nothing else (Flavors: ID and Type; generate/flavor.ts).
  'flavor.ext': 'none of its own: one shape for every item (types.ts)',
  'flavor.columns': 'a goal has no setting but its name (Flavors: ID and Type)',
  'flavor.texts': 'a goal has no words the game shows (Flavors: ID and Type)',
  'flavor.lists': 'no list of its own: what weighs it is a value in a leader\'s or an item\'s goal list (every-kind baseline: the leaning names it)',
  'tweak.assets': 'a change has no image box: it keeps the game row\'s art (one shape for every item)',
  // None of their own either; a victory-points award is written fresh, and the World Congress
  // kinds have no list (a victory's lists are walked).
  'victory.ext': 'none of its own: one shape for every item (types.ts)',
  'victoryAward.ext': 'none of its own: one shape for every item (types.ts)',
  'victoryAward.row.new': 'a victory-points award is written fresh: its row is always { new: null }',
  'victoryAward.lists': 'no list of its own (SmallAwards has none)',
  'victoryAward.assets': 'no image of its own (SmallAwards has no icon)',
  'victoryAward.texts': 'no text of its own: its name and messages are written by the app',
  'resolution.ext': 'none of its own: one shape for every item (types.ts)',
  'resolution.lists': 'no list of its own: its effects are columns',
  'resolution.assets': 'no image of its own (Resolutions has no icon)',
  'leagueSession.ext': 'none of its own: one shape for every item (types.ts)',
  'leagueSession.lists': 'no list of its own',
  'leagueName.ext': 'none of its own: one shape for every item (types.ts)',
  'leagueName.lists': 'no list of its own',
  'leagueName.assets': 'no image of its own',
  'leagueName.texts': 'no text of its own: its words are its name',
  'leagueName.row.noCopiedEffects': 'it copies no list, so the switch changes nothing',
  'leagueName.columns': 'no box of its own: its words are its name (its NameKey)',
  'resolution.row.noCopiedEffects': 'it copies no list, so the switch changes nothing',
  'leagueSession.row.noCopiedEffects': 'it copies no list, so the switch changes nothing',
  'leagueProject.row.noCopiedEffects': 'it copies no list, so the switch changes nothing (its city focus and resolution are written whole)',
  'leagueReward.row.noCopiedEffects': 'it copies no list, so the switch changes nothing',
  'leagueProject.ext': 'none of its own: one shape for every item (types.ts)',
  'leagueProject.lists': 'no list of its own: its rewards are rows it picks',
  'leagueReward.ext': 'none of its own: one shape for every item (types.ts)',
  'leagueReward.lists': 'no list of its own',
  'leagueReward.assets': 'no image of its own (LeagueProjectRewards has no icon)',
  'victory.assets': 'no image of its own (Victories has no icon; its end screen picture is never read for a new one)',
  'civilization.ext.uniqueComponentIds': 'dropped on load since format v5 and read by nothing (migrate.ts); the uniques are each child\'s availability',
  'tweak.ext.ruleFilter': 'narrows the global-rules tab in the editor; not written to the mod (types.ts)',
  // (Every kind's columns are `changes` since format 9; `extraColumns` is gone.)
};

/** Whether a factory's item is written fresh: its row is { new: null }, never based on a game row. */
const writtenFresh = (item: unknown): boolean => {
  const row = (item as { row?: unknown }).row;
  return isPlainObject(row) && 'new' in row && row.new === null;
};

const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const blank = (v: unknown) => v === undefined || v === null || v === false || v === '' || (Array.isArray(v) && v.length === 0) || (isPlainObject(v) && Object.keys(v).length === 0);

/** The values at a field path ("freeUnits[].count": one per element of every such array). */
function valuesAt(obj: unknown, path: string): unknown[] {
  let current: unknown[] = [obj];
  for (const part of path.split('.')) {
    const many = part.endsWith('[]');
    const key = many ? part.slice(0, -2) : part;
    current = current.flatMap((o) => {
      const v = isPlainObject(o) ? o[key] : undefined;
      return many ? (Array.isArray(v) ? v : []) : [v];
    });
  }
  return current;
}

function serialise(baseline: string, project: ModProject): string {
  return JSON.stringify({ baseline, project: project.properties.name, ...projectDatabaseState(project) }, null, 1) + '\n';
}

describe('database-state baselines (UPDATE_BASELINES=1 to refresh)', () => {
  // Cases sharing a baseline (an example's builder and its saved file) write it once.
  const written = new Set<string>();
  for (const c of cases) {
    it(`${c.title} leaves the database in its baseline state`, () => {
      const file = join(BASELINES, `${c.baseline}.json`);
      const actual = serialise(c.baseline, c.build());
      if (UPDATE && !written.has(c.baseline)) {
        written.add(c.baseline);
        mkdirSync(BASELINES, { recursive: true });
        writeFileSync(file, actual);
        return;
      }
      if (!existsSync(file)) throw new Error(`No baseline ${file}: run with UPDATE_BASELINES=1 to write it, and review it before committing.`);
      expect(actual).toBe(readFileSync(file, 'utf8'));
    });
  }

  it('applies every project with no failing file', () => {
    for (const c of cases) expect({ project: c.title, errors: JSON.parse(readFileSync(join(BASELINES, `${c.baseline}.json`), 'utf8')).errors }).toEqual({ project: c.title, errors: [] });
  });

  it('covers every change area and every kind (a new one needs a place in coverageProjects.ts)', () => {
    const areas = new Set(everyChangeAreaProject().components.flatMap((c) => (isTweak(c) ? [c.area] : [])));
    expect(TWEAK_TARGETS.map((t) => t.target).filter((t) => !areas.has(t))).toEqual([]);
    const kinds = new Set(everyKindProject().components.map((c) => kindOf(c)));
    expect(Object.keys(COMPONENT_DEFS).filter((k) => !kinds.has(k as never))).toEqual([]);
  });

  it('sets every field of every kind (read from src/core/types.ts) to something other than its default, on an item of that kind, in some baseline project', () => {
    const projects = cases.map((c) => c.build());
    const fields = componentFieldPaths();
    expect(Object.keys(COMPONENT_DEFS).filter((k) => !fields.has(k))).toEqual([]);
    const unset: string[] = [];
    for (const [kind, paths] of fields) {
      const factory = COMPONENT_DEFS[kind as keyof typeof COMPONENT_DEFS].create() as unknown;
      const items = projects.flatMap((p) => p.components.filter((c) => kindOf(c) === kind));
      for (const path of paths) {
        if (FIELD_WALK_EXCLUDED[path] || FIELD_WALK_EXCLUDED[`${kind}.${path}`]) continue;
        // By rule, not by a list every new kind grows: a kind written fresh has no base row (its
        // factory's row is { new: null }), and a kind whose area has no picture has no image to set.
        if (path === 'row.new' && writtenFresh(factory)) continue;
        if (path === 'assets' && kind !== 'tweak' && areaAssets(kind as NewKind, 'new').length === 0) continue;
        // A kind that writes no words of its own (an AI goal) has nothing to translate (support/writesWords.ts).
        if (path.startsWith('translations') && kind !== 'tweak' && !areaWritesWords(kind as NewKind, 'new')) continue;
        // The game's sentences agree with four kinds' names only (core/pluralName.ts).
        if (path === PLURAL_NAME_FIELD && !takesPluralName(kind)) continue;
        // A kind with no row of its own (its rows are another mod's list) has no columns, and one with no text
        // box no texts.
        if (path === 'columns' && kind !== 'tweak' && !areaSpec(kind as NewKind, 'new').table) continue;
        if (path === 'texts' && kind !== 'tweak' && areaTexts(kind as NewKind, 'new').length === 0) continue;
        // A field inside an array's records has no default: it is set when some record holds a value in it.
        const dflt = path.includes('[]') ? undefined : valuesAt(factory, path)[0];
        const set = items.some((c) => valuesAt(c, path).some((v) => JSON.stringify(v) !== JSON.stringify(dflt) && !(blank(v) && blank(dflt))));
        if (!set) unset.push(`${kind}.${path}`);
      }
    }
    expect(unset).toEqual([]);
    // Every exclusion names a field that exists (a renamed field leaves no stale excuse behind).
    const all = [...fields].flatMap(([kind, paths]) => paths.flatMap((p) => [p, `${kind}.${p}`]));
    expect(Object.keys(FIELD_WALK_EXCLUDED).filter((k) => !all.includes(k))).toEqual([]);
  });

  it('has no baseline without a project (a renamed or removed project leaves none behind)', () => {
    const expected = new Set(cases.map((c) => `${c.baseline}.json`));
    const stray = existsSync(BASELINES) ? readdirSync(BASELINES).filter((f) => !expected.has(f)) : [];
    expect(stray).toEqual([]);
  });
});

describe('the GameData XML applier behind the baselines', () => {
  const xml = (body: string) => `<?xml version="1.0" encoding="utf-8"?>\n<!-- test -->\n<GameData>\n${body}\n</GameData>\n`;
  const run = (...files: [string, string][]) => {
    const db = freshRealDb();
    try {
      const errors = applyUpdateFiles(db, files.map(([path, content]) => ({ path, content })));
      return databaseState(db, errors);
    } finally {
      db.close();
    }
  };

  it('applies Row (attributes and child elements as columns), Update (Where/Set, attributes or elements), Delete and Replace', () => {
    const state = run([
      'a.xml',
      xml(`<Units>
  <Update><Where Type="UNIT_WARRIOR"/><Set Combat="9"/></Update>
  <Update><Where><Type>UNIT_WARRIOR</Type></Where><Set><Moves>3</Moves><Mechanized>true</Mechanized></Set></Update>
</Units>
<Unit_FreePromotions><Delete UnitType="UNIT_TRIREME" PromotionType="PROMOTION_OCEAN_IMPASSABLE"/></Unit_FreePromotions>
<Defines><Replace Name="EMBARKED_UNIT_MOVEMENT" Value="4"/></Defines>
<Language_en_US><Row Tag="TXT_KEY_X"><Text>A &amp; B &lt;ok&gt;</Text></Row></Language_en_US>`),
    ]);
    expect(state.errors).toEqual([]);
    expect(state.tables.Units).toEqual({ changed: [{ key: { Type: 'UNIT_WARRIOR' }, columns: { Combat: [8, 9], Moves: [2, 3], Mechanized: [0, 1] } }] });
    expect(state.tables.Unit_FreePromotions).toEqual({ removed: [{ UnitType: 'UNIT_TRIREME', PromotionType: 'PROMOTION_OCEAN_IMPASSABLE' }] });
    expect(state.tables.Defines?.changed).toEqual([{ key: { Name: 'EMBARKED_UNIT_MOVEMENT' }, columns: { Value: [2, 4] } }]);
    expect(state.tables.Language_en_US).toEqual({ added: [{ Text: 'A & B <ok>' }] });
    expect(state.textKeys).toEqual({ TXT_KEY_X: [] });
  });

  it('tells a column written as NULL from one left out (the game then writes its default)', () => {
    const insert = (combat: string) => run(['a.sql', `INSERT INTO Units (Type, Class${combat ? ', Combat' : ''}) VALUES ('UNIT_T'${', \'UNITCLASS_WARRIOR\''}${combat ? `, ${combat}` : ''});`]);
    const omitted = insert('');
    const asNull = insert('NULL');
    expect(omitted.tables.Units!.added![0]!.Combat).toBe(0); // CIV5Units.xml: Combat integer default 0
    expect(asNull.tables.Units!.added![0]!).not.toHaveProperty('Combat');
    expect(asNull).not.toEqual(omitted);
    const cleared = run(['a.sql', "UPDATE Units SET Combat = NULL WHERE Type = 'UNIT_WARRIOR';"]);
    expect(cleared.tables.Units).toEqual({ changed: [{ key: { Type: 'UNIT_WARRIOR' }, columns: { Combat: [8, null] } }] });
  });

  it('keeps the order of the IDs the game numbers new rows by (an era\'s place is its ID)', () => {
    const era = (t: string) => `<Row Type="${t}"/>`;
    const ab = run(['a.xml', xml(`<Eras>${era('ERA_A')}${era('ERA_B')}</Eras>`)]);
    const ba = run(['a.xml', xml(`<Eras>${era('ERA_B')}${era('ERA_A')}</Eras>`)]);
    expect(ab.tables.Eras?.idOrder).toEqual(['ERA_A', 'ERA_B']);
    expect(ba).not.toEqual(ab);
  });

  it('reads a number written as text in a column of no type (Defines.Value) as the number', () => {
    const viaXml = run(['a.xml', xml('<Defines><Update><Where Name="MIN_CITY_RANGE"/><Set Value="4"/></Update></Defines>')]);
    const viaSql = run(['a.sql', "UPDATE Defines SET Value = 4 WHERE Name = 'MIN_CITY_RANGE';"]);
    expect(viaXml).toEqual(viaSql);
    expect(viaSql.tables.Defines).toEqual({ changed: [{ key: { Name: 'MIN_CITY_RANGE' }, columns: { Value: [3, 4] } }] });
  });

  it('gives every column type of the game\'s schema a SQLite type (short names too: int, bool, string)', () => {
    const types = new Set(Object.values(GAME_SCHEMA).flatMap((t) => t.columns.map((c) => c.type)));
    expect([...types].filter((t) => SQL_TYPE[t] === undefined)).toEqual([]);
    // PolicyBranchTypes.SecondAdopterFreePolicies is "int": XML "1" and SQL 1 are the same value.
    const viaXml = run(['a.xml', xml('<PolicyBranchTypes><Update><Where Type="POLICY_BRANCH_TRADITION"/><Set SecondAdopterFreePolicies="1"/></Update></PolicyBranchTypes>')]);
    const viaSql = run(['a.sql', "UPDATE PolicyBranchTypes SET SecondAdopterFreePolicies = 1 WHERE Type = 'POLICY_BRANCH_TRADITION';"]);
    expect(viaXml).toEqual(viaSql);
    expect(viaSql.tables.PolicyBranchTypes?.changed?.[0]?.columns.SecondAdopterFreePolicies).toEqual([0, 1]);
  });

  it('keeps the order of spy names (a saved game names its spies by their index in the list)', () => {
    const names = (a: string, b: string) =>
      run(['a.sql', `INSERT INTO Civilization_SpyNames (CivilizationType, SpyName) VALUES ('CIVILIZATION_AMERICA', '${a}'), ('CIVILIZATION_AMERICA', '${b}');`]);
    expect(names('Y', 'X')).not.toEqual(names('X', 'Y'));
  });

  it('writes a game row renumbered by a delete and insert as renumbered, not by its new number', () => {
    const renumber = (first: string) =>
      run([
        'a.sql',
        `${first}CREATE TABLE T AS SELECT * FROM Eras WHERE Type = 'ERA_ANCIENT'; DELETE FROM Eras WHERE Type = 'ERA_ANCIENT'; UPDATE T SET ID = (SELECT MAX(ID) + 1 FROM Eras); INSERT INTO Eras SELECT * FROM T; DROP TABLE T;`,
      ]);
    const alone = renumber('');
    const afterAnother = renumber("INSERT INTO Eras (Type) VALUES ('ERA_X'); DELETE FROM Eras WHERE Type = 'ERA_X';");
    expect(alone.tables.Eras?.changed).toEqual([{ key: { Type: 'ERA_ANCIENT' }, columns: { ID: [0, RENUMBERED] } }]);
    expect(afterAnother.tables.Eras).toEqual(alone.tables.Eras);
  });

  it('keeps the order of a list the game reads in order (a Great Person\'s names)', () => {
    const names = (a: string, b: string) =>
      run(['a.sql', `INSERT INTO Unit_UniqueNames (UnitType, UniqueName) VALUES ('UNIT_WARRIOR', '${a}'), ('UNIT_WARRIOR', '${b}');`]);
    expect(names('X', 'Y').tables.Unit_UniqueNames?.order?.UNIT_WARRIOR).toEqual(['X', 'Y']);
    expect(names('Y', 'X')).not.toEqual(names('X', 'Y'));
  });

  it('writes a text key the mod makes as its words, and lists the key apart', () => {
    const named = (key: string) =>
      run([
        'a.xml',
        xml(`<Units><Update><Where Type="UNIT_WARRIOR"/><Set Description="${key}"/></Update></Units><Language_en_US><Row Tag="${key}"><Text>Brave</Text></Row></Language_en_US>`),
      ]);
    const a = named('TXT_KEY_A');
    const b = named('TXT_KEY_B');
    expect(a.tables).toEqual(b.tables);
    expect(a.tables.Units?.changed?.[0]?.columns.Description).toEqual(['TXT_KEY_UNIT_WARRIOR', '«Brave»']);
    expect([a.textKeys, b.textKeys]).toEqual([{ TXT_KEY_A: ['Units.Description@UNIT_WARRIOR'] }, { TXT_KEY_B: ['Units.Description@UNIT_WARRIOR'] }]);
  });

  it('shows two keys with the same words swapped between places (in textKeys)', () => {
    const set = (description: string, help: string) =>
      run([
        'a.xml',
        xml(`<Units><Update><Where Type="UNIT_WARRIOR"/><Set Description="${description}" Help="${help}"/></Update></Units>
<Language_en_US><Row Tag="TXT_KEY_W_NAME"><Text>Same</Text></Row><Row Tag="TXT_KEY_W_HELP"><Text>Same</Text></Row></Language_en_US>`),
      ]);
    const right = set('TXT_KEY_W_NAME', 'TXT_KEY_W_HELP');
    const swapped = set('TXT_KEY_W_HELP', 'TXT_KEY_W_NAME');
    expect(swapped.tables).toEqual(right.tables);
    expect(swapped).not.toEqual(right);
    expect(right.textKeys).toEqual({ TXT_KEY_W_HELP: ['Units.Help@UNIT_WARRIOR'], TXT_KEY_W_NAME: ['Units.Description@UNIT_WARRIOR'] });
  });

  it('writes a key prefix as the texts under it, so a text missing under it shows', () => {
    const civ = (texts: string) =>
      run(['a.xml', xml(`<Units><Update><Where Type="UNIT_WARRIOR"/><Set Civilopedia="TXT_KEY_W_PEDIA"/></Update></Units><Language_en_US>${texts}</Language_en_US>`)]);
    const both = civ('<Row Tag="TXT_KEY_W_PEDIA_HEADING_1"><Text>History</Text></Row><Row Tag="TXT_KEY_W_PEDIA_TEXT_1"><Text>Long ago.</Text></Row>');
    const one = civ('<Row Tag="TXT_KEY_W_PEDIA_HEADING_1"><Text>History</Text></Row>');
    expect(both.tables.Units?.changed?.[0]?.columns.Civilopedia?.[1]).toBe('«texts under a key prefix: HEADING_1=History | TEXT_1=Long ago.»');
    expect(one.tables.Units).not.toEqual(both.tables.Units);
  });

  it('shows a game text the mod replaces as changed', () => {
    const state = run(['a.xml', xml('<Language_en_US><Delete Tag="TXT_KEY_UNIT_WARRIOR"/><Row Tag="TXT_KEY_UNIT_WARRIOR"><Text>Brave</Text></Row></Language_en_US>')]);
    expect(state.tables.Language_en_US).toEqual({ changed: [{ key: { Tag: 'TXT_KEY_UNIT_WARRIOR' }, columns: { Text: [GAME_TEXT, 'Brave'] } }] });
    expect(state.textKeys).toEqual({});
    const clash = run(['b.xml', xml('<Language_en_US><Row Tag="TXT_KEY_UNIT_WARRIOR"><Text>Brave</Text></Row></Language_en_US>')]);
    expect(clash.errors).toHaveLength(1);
  });

  it('leaves an added row\'s auto-numbered ID out of the state', () => {
    const state = run(['a.xml', xml('<Colors><Row Type="COLOR_TEST" Red="0.5" Green="1" Blue="0" Alpha="1"/></Colors>')]);
    expect(state.tables.Colors).toEqual({ added: [{ Type: 'COLOR_TEST', Red: 0.5, Green: 1, Blue: 0, Alpha: 1 }] });
  });

  it('discards a whole XML file when one operation fails, and records it', () => {
    const state = run(['bad.xml', xml('<Units><Update><Where Type="UNIT_WARRIOR"/><Set Combat="9"/></Update><Row Type="UNIT_X" NoSuchColumn="1"/></Units>')]);
    expect(state.tables).toEqual({});
    expect(state.errors).toHaveLength(1);
    expect(state.errors[0]!.file).toBe('bad.xml');
  });

  it('stops a SQL file at its first failing statement, keeping the ones before it', () => {
    const state = run(['a.sql', "UPDATE Units SET Combat = 9 WHERE Type = 'UNIT_WARRIOR';\nUPDATE Units SET NoSuchColumn = 1;\nUPDATE Units SET Moves = 3 WHERE Type = 'UNIT_WARRIOR';"]);
    expect(state.tables.Units).toEqual({ changed: [{ key: { Type: 'UNIT_WARRIOR' }, columns: { Combat: [8, 9] } }] });
    expect(state.errors.map((e) => e.file)).toEqual(['a.sql']);
  });

  it('refuses XML it does not model instead of skipping it', () => {
    expect(() => run(['a.xml', xml('<Units><Frobnicate Type="UNIT_WARRIOR"/></Units>')])).toThrow(ApplierUnsupported);
    expect(() => run(['a.xml', '<Other/>'])).toThrow(ApplierUnsupported);
    expect(() => run(['a.lua', 'print(1)'])).toThrow(ApplierUnsupported);
  });

  it('shows row order and statement form do not matter, only the rows', () => {
    const asXml = run(['a.xml', xml('<Unit_FreePromotions><Row UnitType="UNIT_WARRIOR" PromotionType="PROMOTION_A"/><Row UnitType="UNIT_WARRIOR" PromotionType="PROMOTION_B"/></Unit_FreePromotions>')]);
    const asSql = run(['b.sql', "INSERT INTO Unit_FreePromotions (PromotionType, UnitType) VALUES ('PROMOTION_B', 'UNIT_WARRIOR'), ('PROMOTION_A', 'UNIT_WARRIOR');"]);
    expect(asSql).toEqual(asXml);
  });
});
