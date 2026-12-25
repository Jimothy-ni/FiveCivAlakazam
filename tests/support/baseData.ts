/**
 * Builds src/core/schema/baseData.generated.ts from the game database dump in
 * docs/reference/civ5db. tests/base-data.test.ts checks the committed file is
 * what this produces, and rewrites it with UPDATE_BASE_DATA=1.
 *
 * The file carries what validation needs and the bigger civ5db.generated.ts
 * does not: every base-game Type a new component could collide with (leaders,
 * classes, builds, colours …), what kind of value each editable column holds
 * (number, text, or a Type from another table), and a few per-row facts.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../../src/core/vendor/modules/csv';

const DB_DIR = join(__dirname, '..', '..', 'docs', 'reference', 'civ5db');
/** The game's own schema (column types), extracted by tools/extract-civ5-schema.mjs. */
const SCHEMA_FILE = join(__dirname, '..', 'fixtures', 'civ5-schema.json');


function readTable(name: string): { header: string[]; rows: Record<string, string>[] } {
  const [header = [], ...rows] = parseCsv(readFileSync(join(DB_DIR, `${name}.csv`), 'utf8'), ',', { strict: true });
  return {
    header,
    rows: rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? '']))),
  };
}

/** Tables whose rows a component mints a new Type in (validation checks these for collisions). */
const MINTED_TABLES = [
  'Civilizations',
  'Leaders',
  'Traits',
  'Units',
  'UnitClasses',
  'Buildings',
  'BuildingClasses',
  'Improvements',
  'Builds',
  'Resources',
  'Technologies',
  'Eras',
  'UnitPromotions',
  'Policies',
  'Beliefs',
  'GameSpeeds',
  'HandicapInfos',
  'Projects',
  'MinorCivilizations',
  // A new Great Work and a new religion.
  'GreatWorks',
  'Religions',
  // A new city focus.
  'Processes',
  // A new encyclopedia page.
  'Concepts',
  // A new combat type and a new ancient ruin reward.
  'UnitCombatInfos',
  'GoodyHuts',
  // A victory, an award, and the World Congress's rows.
  'Victories',
  'SmallAwards',
  'Resolutions',
  'LeagueSpecialSessions',
  'LeagueNames',
  'LeagueProjects',
  'LeagueProjectRewards',
  'PlayerColors',
  'Colors',
];

/**
 * Tables a component, tweak or advanced column can write columns of: every table a new item's boxes or a change
 * area's boxes write (tests/base-data.test.ts fails when a change area or a TABLE_FIELDS table is missing here).
 */
const EDITABLE_TABLES = [
  'Units',
  'Buildings',
  'Technologies',
  'UnitPromotions',
  'Policies',
  'Beliefs',
  'Resources',
  'Improvements',
  'Traits',
  'Leaders',
  'Eras',
  'GameSpeeds',
  'HandicapInfos',
  'Projects',
  'PolicyBranchTypes',
  'MinorCivilizations',
  'Civilizations',
  // A new Great Work and a new religion (no change area).
  'GreatWorks',
  'Religions',
  // An encyclopedia page, new or the game's; the end-of-game ranks.
  'Concepts',
  'HistoricRankings',
  'Commands',
  'InterfaceModes',
  'Controls',
  'ReplayDataSets',
  // Change areas with no new item.
  'Features',
  'Terrains',
  'Builds',
  'Specialists',
  // The road and railroad (a change only), and the city focuses (new or changed).
  'Routes',
  'Processes',
  // A combat type and an ancient ruin reward (new or the game's), and where a new map places a
  // natural wonder (a change only).
  'UnitCombatInfos',
  'GoodyHuts',
  'Natural_Wonder_Placement',
  // The game's fixed lists and setup tables a change edits (never new rows).
  'Yields',
  'Missions',
  'Automates',
  'Worlds',
  'GameOptions',
  'TurnTimers',
  'Months',
  'FakeFeatures',
  // Victories and the World Congress (new or changed), and a victory-points award (new only).
  'Victories',
  'SmallAwards',
  'Resolutions',
  'LeagueSpecialSessions',
  'LeagueNames',
  'LeagueProjects',
  'LeagueProjectRewards',
  // The rules the game sets after loading (a change only, keyed by name).
  'PostDefines',
  // How the computer players behave (changes to the game's rows; a leaning of this mod's own is a
  // strategy row of the economic or military table).
  'AIEconomicStrategies',
  'AIMilitaryStrategies',
  'AICityStrategies',
  'AIGrandStrategies',
  'CitySpecializations',
  'MovementRates',
  'TacticalMoves',
  'MultiUnitFormations',
  'SpecialUnits',
  // A Great Work slot's, a kind of city-state's and an influence level's pictures and words
  // (changes only), and a new flavor (its name only).
  'GreatWorkSlots',
  'MinorCivTraits',
  'MinorCivTraits_Status',
  'Flavors',
];

/** Column types of the game's schema that hold numbers (a Yes/No is stored as 0 or 1). */
const NUMBER_TYPES = new Set(['integer', 'int', 'boolean', 'bool', 'float']);

/** Each table's declared column types, from the game's schema. */
function schemaTypes(): Map<string, Map<string, string>> {
  const schema = JSON.parse(readFileSync(SCHEMA_FILE, 'utf8')) as { tables: Record<string, { columns: { name: string; type?: string }[] }> };
  return new Map(Object.entries(schema.tables).map(([table, t]) => [table, new Map(t.columns.map((c) => [c.name, (c.type ?? '').toLowerCase()]))]));
}

const NUMBER_RE = /^-?\d+(\.\d+)?$/;

export function buildBaseDataSource(): string {
  // Every ID,Type table's Types, for minted-Type checks and to resolve which
  // table a reference column points at.
  const typeTables = new Map<string, Set<string>>();
  for (const file of readdirSync(DB_DIR).sort()) {
    if (!file.endsWith('.csv')) continue;
    const name = file.slice(0, -4);
    const { header, rows } = readTable(name);
    if (header[0] !== 'ID' || header[1] !== 'Type') continue;
    typeTables.set(name, new Set(rows.map((r) => r.Type!).filter(Boolean)));
  }

  // A column's kind: the game's declared type says number or text (so a column no base row sets is still known);
  // which table a text column names a Type of is read from the values the base rows hold.
  const declared = schemaTypes();
  const columnKinds: Record<string, Record<string, string>> = {};
  const tableColumns: Record<string, string[]> = {};
  const referenced = new Set<string>();
  for (const table of EDITABLE_TABLES) {
    const { header, rows } = readTable(table);
    tableColumns[table] = header.filter((c) => c !== '');
    const types = declared.get(table);
    if (!types) throw new Error(`${table} is not in ${SCHEMA_FILE}: re-extract the schema or drop the table.`);
    const kinds: Record<string, string> = {};
    for (const col of header) {
      if (col === '') continue;
      const type = types.get(col);
      const values = rows.map((r) => r[col] ?? '').filter((v) => v !== '');
      if (type && NUMBER_TYPES.has(type)) {
        kinds[col] = 'number';
        continue;
      }
      if (values.length === 0) {
        if (type === 'text') kinds[col] = 'text'; // never set in the base game: any text, no Type to check against
        continue;
      }
      if (type !== 'text' && values.every((v) => NUMBER_RE.test(v))) {
        kinds[col] = 'number';
        continue;
      }
      let ref: string | null = null;
      for (const [name, types] of typeTables) {
        if (values.every((v) => types.has(v))) {
          ref = name;
          break;
        }
      }
      if (ref && col !== 'Type') {
        kinds[col] = `ref:${ref}`;
        referenced.add(ref);
      } else {
        kinds[col] = 'text';
      }
    }
    columnKinds[table] = kinds;
  }

  const typeLists: Record<string, string[]> = {};
  for (const name of [...new Set([...MINTED_TABLES, ...referenced])].sort()) {
    typeLists[name] = [...(typeTables.get(name) ?? [])].sort();
  }

  // Art files the base game ships under fixed names: a mod file of the same
  // name (Civ V's file system ignores folders and letter case) replaces it.
  const artFiles = [
    ...readTable('IconTextureAtlases').rows.map((r) => r.Filename ?? ''),
    ...readTable('Civilizations').rows.flatMap((r) => [r.DawnOfManImage ?? '', r.MapImage ?? '']),
  ];
  const baseArtFiles = [...new Set(artFiles.filter(Boolean))].sort();

  const json = (v: unknown) => JSON.stringify(v);
  const lines: string[] = [
    '/**',
    ' * GENERATED from docs/reference/civ5db by tests/support/baseData.ts — do not edit.',
    ' * Refresh with: UPDATE_BASE_DATA=1 npx vitest run tests/base-data.test.ts',
    ' *',
    ' * Base-game facts validation needs: every Type a new component could collide',
    ' * with, the kind of value each editable column holds, and a few per-row facts.',
    ' */',
    '',
    '/** number = numeric column; text = free text; ref:<Table> = a Type from that table. */',
    'export type BaseColumnKind = string;',
    '',
    '/** Every base-game Type, by table. */',
    'export const BASE_TYPES: Record<string, readonly string[]> = {',
    ...Object.entries(typeLists).map(([name, types]) => `  ${name}: ${json(types)},`),
    '};',
    '',
    '/** Every column of each table a mod can write columns of. */',
    'export const BASE_TABLE_COLUMNS: Record<string, readonly string[]> = {',
    ...Object.entries(tableColumns).map(([table, cols]) => `  ${table}: ${json(cols)},`),
    '};',
    '',
    '/** Column -> value kind, for each table a mod can write columns of (columns never set in the base game are absent). */',
    'export const BASE_COLUMN_KINDS: Record<string, Record<string, BaseColumnKind>> = {',
    ...Object.entries(columnKinds).map(([table, kinds]) => `  ${table}: ${json(kinds)},`),
    '};',
    '',
    '/** Art file names the base game loads (icon atlases, Dawn of Man and map images); a mod file of one of these names replaces it. */',
    `export const BASE_ART_FILES: readonly string[] = ${json(baseArtFiles)};`,
    '',
  ];
  return lines.join('\n');
}
