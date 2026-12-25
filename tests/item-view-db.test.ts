/**
 * The item view is what the game gets: every example, golden,
 * sample and coverage project is built and run on the real database
 * (tests/support/civ5dbState.ts), and for every component the view's value of
 * every column its game row has, and its rows of every list it writes, are
 * compared with that database.
 *
 * Not compared, by rule (each with why):
 * - a column the base data leaves out (text keys and art: BASE_MAIN holds
 *   "every column a box shows, text keys and art left out");
 * - a column holding the item's own identity, text key or art: on a new item
 *   those of MANAGED_COLUMNS (TEXT_AND_IDENTITY below; its class, colours and
 *   city look are compared), on a change its area's name, description and
 *   other text columns (TweakTargetInfo);
 * - on an item written fresh (a technology, a civilization, its ability), a
 *   column it does not write: the table's default, which the app does not hold
 *   (the game's schema is test data, tests/fixtures/civ5-schema.json);
 * - a list column of words (`words`, written as a text key) and PediaType;
 * - a list keyed by another row of the item (a build's lists, for an improvement).
 *
 * Lists compared: those the item's kind writes (its specs, or a change's
 * area), and those its hooks write (itemView `hookListTables`).
 *
 * Anything else that differs must be in EXCLUDED with why. The list may only
 * shrink: an entry nothing needs any more fails the test.
 */
import { ONE_VALUE_PER_KEY } from '../src/core/schema/baseRows';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ALL_PROJECTS, projectFolders } from './support/fixtureProjects';
import { freezeDatabaseIds, loadProject } from '../src/core/migrate';
import { itemView, hookListTables, viewContext } from '../src/core/itemView';
import { mintedTypes, normalizeTypePrefix } from '../src/core/ids';
import { BASE_MAIN } from '../src/core/schema/baseRows.generated';
import { allChildTableSpecs } from '../src/core/schema/childTables';
import { rowKeyWhere, tweakTargetInfo } from '../src/core/schema/tweaks';
import { MANAGED_COLUMNS } from '../src/core/schema/managedColumns';
import { DB_CIVILIZATIONS } from '../src/core/schema/civ5db.generated';
import type { ChildRow, ModProject } from '../src/core/types';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { fullProject, tweakProject } from './support/goldenProjects';
import { everyChangeAreaProject, everyKindProject, everyTypedFieldProject, typedEdgeCasesProject } from './support/coverageProjects';
import { sampleProject } from './support/sampleProject';
import { isNew, isTweak, kindOf } from '../src/core/types';


const cases: { name: string; build: () => ModProject }[] = [
  ...ALL_PROJECTS.map((e) => ({ name: e.slug, build: () => e.build() })),
  ...projectFolders().map((f) => ({ name: f.name, build: () => loadProject(JSON.parse(readFileSync(f.file, 'utf8'))) })),
  { name: 'golden-full', build: fullProject },
  { name: 'golden-tweak', build: tweakProject },
  { name: 'sample', build: () => sampleProject().project },
  { name: 'every-change-area', build: everyChangeAreaProject },
  { name: 'every-kind', build: everyKindProject },
  { name: 'every-typed-field', build: everyTypedFieldProject },
  { name: 'typed-edge-cases', build: typedEdgeCasesProject },
];

/**
 * Differences known and why they stay, by "<kind or area> <Table>.<Column>" or
 * "<kind or area> LIST <Table>". Shrink-only.
 */
const EXCLUDED: Record<string, string> = {
  'cityState LIST MinorCivilization_CityNames':
    'its first city name is written as its own name ({its own name} in the list), and every name as a text key, so the rows compare only by count (checked below)',
  'unit LIST Unit_UniqueNames': 'a Great Person\'s names are written as text keys; the view holds the words',
};

type Value = string | number | null;
function norm(v: unknown): Value {
  if (v === undefined || v === null) return null;
  if (v === true) return 1;
  if (v === false) return 0;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return v as Value;
}

/** The columns the app writes itself that hold identity, a text key or art: not values the view models. */
const TEXT_AND_IDENTITY = new Set([
  'ID', 'Type', 'Description', 'ShortDescription', 'Help', 'Strategy', 'Civilopedia', 'CivilopediaTag', 'IconAtlas', 'PortraitIndex',
  'UnitFlagAtlas', 'UnitFlagIconOffset', 'Quote', 'PediaEntry', 'IconAtlasAchieved', 'Abbreviation', 'Adjective', 'AlphaIconAtlas',
  'MapImage', 'DawnOfManQuote', 'DawnOfManImage', 'ArtDefineTag',
]);

const used = new Set<string>();
/** How much was compared, so the test cannot pass by comparing nothing. */
const compared = { columns: 0, lists: 0 };
const differences: string[] = [];

function compareProject(name: string, project: ModProject): void {
  const frozen = freezeDatabaseIds(project);
  const prefix = normalizeTypePrefix(frozen.properties.typePrefix);
  const files = modUpdateFiles(frozen);
  const db = freshRealDb(replacedTexts(files));
  try {
    applyUpdateFiles(db, files);
    const ctx = viewContext(frozen, prefix);
    const say = (key: string, what: string) => {
      if (key in EXCLUDED) used.add(key);
      else differences.push(`${name} | ${what}`);
    };
    const dbRow = (table: string, where: Record<string, string | number>) =>
      db.prepare(`SELECT * FROM "${table}" WHERE ${Object.keys(where).map((k) => `"${k}" = ?`).join(' AND ')}`).get(...Object.values(where)) as Record<string, unknown> | undefined;
    const compareRow = (who: string, area: string, table: string, row: Record<string, unknown>, value: (column: string) => unknown, fresh: boolean, texts: ReadonlySet<string>) => {
      for (const [column, raw] of Object.entries(row)) {
        if (!(column in (BASE_MAIN[table]?.usual ?? {}))) continue; // text keys and art
        if (texts.has(column)) continue; // its own text keys
        const v = value(column);
        if (v === undefined && fresh) continue; // the table's default
        compared.columns++;
        if (norm(v) !== norm(table === 'MovementRates' && column === 'CurveRoll' ? parseFloat(String(raw)) : raw)) say(`${area} ${table}.${column}`, `${who} ${table}.${column}: view=${JSON.stringify(v)} db=${JSON.stringify(raw)}`);
      }
    };
    for (const c of frozen.components) {
      const view = itemView(c, ctx);
      if (!view.table || !view.ownType) continue;
      const who = `${view.area} "${c.name}" ${view.ownType}`;
      const row = dbRow(view.table, rowKeyWhere(isTweak(c) ? tweakTargetInfo(c.area) : { keyColumn: 'Type' }, view.ownType));
      if (!row) {
        differences.push(`${name} | ${who}: no row in ${view.table}`);
        continue;
      }
      const fresh = view.mode === 'new' && !view.sourceType;
      const info = isTweak(c) ? tweakTargetInfo(c.area) : undefined;
      const texts = new Set(
        info ? [info.textColumn, info.helpColumn, ...(info.textColumns ?? []).map((t) => t.column)].filter((x): x is string => !!x) : [...(MANAGED_COLUMNS[view.table] ?? [])].filter((col) => TEXT_AND_IDENTITY.has(col))
      );
      compareRow(who, view.area, view.table, row, (col) => view.get(col), fresh, texts);
      // A civilization's ability: a new one's own row, a game one's through its leader's Leader_Traits.
      if (view.area === 'civilization') {
        const trait =
          isNew(c, 'civilization')
            ? mintedTypes(c, prefix).find((m) => m.kind === 'trait')?.type
            : ((db.prepare('SELECT TraitType FROM Leader_Traits WHERE LeaderType = ?').get(DB_CIVILIZATIONS.find((x) => x.type === view.ownType)?.leader ?? '') as { TraitType?: string } | undefined)?.TraitType ?? undefined);
        const traitRow = trait ? dbRow('Traits', { Type: trait }) : undefined;
        if (traitRow) compareRow(`${who} (ability ${trait})`, view.area, 'Traits', traitRow, (col) => view.value('Traits', col), isNew(c, 'civilization'), TEXT_AND_IDENTITY);
      }
      // Its lists: those its kind writes (a new item), or its area's (a change).
      const tables = new Set([
        ...(isTweak(c) ? tweakTargetInfo(c.area).childTables.map((t) => t.table) : allChildTableSpecs().filter((s) => s.kinds.includes(kindOf(c))).map((s) => s.table)),
        ...hookListTables(c),
      ]);
      for (const spec of allChildTableSpecs()) {
        if (!tables.has(spec.table) || spec.baseParent) continue;
        const viewRows = view.rows(spec.table);
        // A list keyed by the other side (Improvement_ResourceTypes is the resources'; an improvement's rows name each
        // resource): its rows are those whose column naming the item's table holds the item.
        const otherSide = viewRows.some((r) => spec.parent in r) ? spec.columns.find((col) => col.refTable === view.table)?.column : undefined;
        let dbRows: Record<string, unknown>[];
        try {
          // A new civilization's leader's and ability's lists are keyed by their own types.
          const minted = isNew(c, 'civilization') ? mintedTypes(c, prefix) : [];
          const parentType = spec.parent === 'LeaderType' ? minted.find((m) => m.kind === 'leader')?.type : spec.parent === 'TraitType' ? minted.find((m) => m.kind === 'trait')?.type : undefined;
          dbRows = db.prepare(`SELECT * FROM "${spec.table}" WHERE "${otherSide ?? spec.parent}" = ? ORDER BY rowid`).all(parentType ?? view.ownType) as Record<string, unknown>[];
        } catch {
          continue; // a table the export does not have
        }
        // A table the game reads one value per key from keeps the last row of a key, as the game ends with it.
        const one = ONE_VALUE_PER_KEY[spec.table];
        if (one) dbRows = dbRows.filter((r, i) => !dbRows.slice(i + 1).some((later) => one.every((k) => norm(later[k]) === norm(r[k]))));
        // A new civilization with no spy names is written one stand-in (generate/civilization.ts): no row of the item's.
        if (spec.table === 'Civilization_SpyNames' && viewRows.length === 0 && isNew(c, 'civilization')) {
          expect(dbRows).toHaveLength(1);
          continue;
        }
        const show = (r: Record<string, unknown>, cols: string[]) => cols.map((col) => `${col}=${String(norm(r[col]))}`).join(',');
        const key = `${view.area} LIST ${spec.table}`;
        // A placed list's place is no column of the game's table: its rows are compared in order instead (below).
        const columns = [...(otherSide ? [spec.parent] : []), ...spec.columns.filter((col) => col.kind !== 'words' && col.column !== 'PediaType' && col.column !== otherSide && col.column !== spec.place).map((col) => col.column)];
        if (spec.place) {
          const inView = (viewRows as ChildRow[]).map((r) => show(r, columns.filter((col) => r[col] !== undefined && r[col] !== ''))).join(' | ');
          const inDb = dbRows.map((d) => show(d, columns.filter((col) => d[col] !== null && d[col] !== undefined))).join(' | ');
          if (inView !== inDb) say(key, `${who} LIST ${spec.table}: in the view, by place: [${inView}]; in the database, in order: [${inDb}]`);
          compared.lists++;
          continue;
        }
        if (key in EXCLUDED) {
          if (viewRows.length !== dbRows.length) differences.push(`${name} | ${who} LIST ${spec.table}: ${viewRows.length} rows in the view, ${dbRows.length} in the database`);
          used.add(key);
          continue;
        }
        compared.lists++;
        // Each view row against the database's rows: its key, and every column it sets.
        const remaining = [...dbRows];
        const unmatched: string[] = [];
        for (const r of viewRows as ChildRow[]) {
          const cols = columns.filter((col) => r[col] !== undefined && r[col] !== '');
          const at = remaining.findIndex((d) => cols.every((col) => norm(d[col]) === norm(r[col])));
          if (at < 0) unmatched.push(show(r, cols));
          else remaining.splice(at, 1);
        }
        if (unmatched.length > 0 || remaining.length > 0) {
          say(key, `${who} LIST ${spec.table}: view-only=[${unmatched.join(' | ')}] db-only=[${remaining.map((d) => show(d, columns)).join(' | ')}]`);
        }
      }
    }
  } finally {
    db.close();
  }
}

describe('the item view is what the game gets', () => {
  for (const c of cases) {
    it(`${c.name}: every component's row and lists`, () => {
      compareProject(c.name, c.build());
    });
  }

  it('no differences beyond the reasoned exclusions, and no unused exclusion', () => {
    expect(differences).toEqual([]);
    expect(compared.columns).toBeGreaterThan(3000);
    expect(compared.lists).toBeGreaterThan(300);
    expect(Object.keys(EXCLUDED).filter((k) => !used.has(k))).toEqual([]);
  });
});
