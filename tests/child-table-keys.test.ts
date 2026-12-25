/**
 * Every list's key tells the game's rows apart (a Museum theming bonus).
 *
 * A list that is not placed (`place`) names a row by its key: an added row replaces the row with its key, and a
 * removed key deletes every row with it (`DELETE … WHERE` its key). Two different rows of one parent with the same key
 * would both go when either is changed or removed, with no warning: the Museum's twin theming bonuses ("…when the
 * works are your own" and "…from other civilizations") shared a Description, so changing one wrote 11 rows of 12.
 *
 * The guard reads the real all-DLC export (docs/reference/civ5db) for every child-table spec: no parent's rows may
 * share a key unless they are exact duplicates, or the game itself keeps one value per key (baseRows.ts ONE_VALUE_PER_KEY,
 * read as the last row, as the game reads it).
 */

import { describe, expect, it } from 'vitest';
import { allChildTableSpecs, childTableSpec, keptBaseRowsOf } from '../src/core/schema/childTables';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import { baseChildRows, ONE_VALUE_PER_KEY } from '../src/core/schema/baseRows';
import { gameTableOf } from '../src/core/schema/listTables';
import { exportTableRows, exportTables, rows } from './support/civ5dbReal';
import { newBuilding, newProject, newTweak, newVictory } from '../src/core/factory';
import { itemView, viewContext } from '../src/core/itemView';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { loadProject } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import type { ChildRow, ModProject } from '../src/core/types';


function twins(): string[] {
  const have = new Set(exportTables(/.*/));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const spec of allChildTableSpecs()) {
    if (spec.place || seen.has(spec.table)) continue;
    seen.add(spec.table);
    // A list drawn from another table's rows (a combat type's promotions are UnitPromotions_UnitCombats rows).
    const table = gameTableOf(spec.table);
    if (!have.has(table)) {
      out.push(`${spec.table}: ${table} is not in the export`);
      continue;
    }
    const [head, ...data] = exportTableRows(table);
    const at = [spec.parent, ...spec.key].map((k) => head!.indexOf(k));
    if (at.some((i) => i < 0)) {
      out.push(`${spec.table}: key ${[spec.parent, ...spec.key].join(', ')} not all columns`);
      continue;
    }
    const groups = new Map<string, Set<string>>();
    for (const r of data) {
      // A number key column's blank is 0, as the game reads it and as the key compares it.
      const k = at.map((i, n) => (n > 0 && spec.keyWidened?.[spec.key[n - 1]!] !== undefined ? r[i] || '0' : (r[i] ?? ''))).join('|');
      (groups.get(k) ?? groups.set(k, new Set()).get(k)!).add(JSON.stringify(r));
    }
    for (const [k, g] of groups) if (g.size > 1 && !ONE_VALUE_PER_KEY[spec.table]) out.push(`${spec.table}: ${k} (${g.size} different rows)`);
  }
  return out;
}

describe('list keys tell the game rows apart', () => {
  it('no parent has two different rows with one key, over the real export', () => {
    expect(twins()).toEqual([]);
  });

  it('a table the game reads one value per key from is read as the game ends with it: the last row', () => {
    // The Forbidden Palace's Happiness flavour is there twice, 250 then 10; the game keeps 10.
    expect(baseChildRows('Building_Flavors', 'BUILDING_FORBIDDEN_PALACE').filter((r) => r.FlavorType === 'FLAVOR_HAPPINESS')).toEqual([{ FlavorType: 'FLAVOR_HAPPINESS', Flavor: 10 }]);
    const p = museumChange(undefined);
    const t = p.components[0]!;
    t.row = { existing: 'BUILDING_FORBIDDEN_PALACE' };
    const view = itemView(t, viewContext(p, '')).rows('Building_Flavors');
    expect(view.filter((r) => r.FlavorType === 'FLAVOR_HAPPINESS').map((r) => r.Flavor)).toEqual([10]);
  });

  it('each exemption still has twins (so the list only shrinks)', () => {
    for (const table of Object.keys(ONE_VALUE_PER_KEY)) {
      const spec = childTableSpec(table)!;
      // The list's key is the game's one value per key.
      expect(spec.key, table).toEqual(ONE_VALUE_PER_KEY[table]);
      const [head, ...data] = exportTableRows(table);
      const at = [spec.parent, ...spec.key].map((k) => head!.indexOf(k));
      const keys = data.map((r) => at.map((i) => r[i]).join('|'));
      expect(new Set(keys).size, table).toBeLessThan(new Set(data.map((r) => JSON.stringify(r))).size);
    }
  });
});

// In the order the game reads them: by rowid, as its query (CvBuildingClasses.cpp, no ORDER BY) returns them.
const MUSEUM_ROWS = `SELECT Description, Bonus, RequiresOwner, RequiresAnyButOwner FROM Building_ThemingBonuses WHERE BuildingType = 'BUILDING_MUSEUM' ORDER BY rowid`;

function museumChange(lists: ModProject['components'][number]['lists']): ModProject {
  const t = newTweak('Museum');
  t.area = 'building';
  t.row = { existing: 'BUILDING_MUSEUM' };
  t.lists = lists;
  const p = newProject('P', 'D');
  p.components.push(t);
  return p;
}

function museumAfter(p: ModProject): Record<string, unknown>[] {
  const files = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(files));
  expect(applyUpdateFiles(db, files)).toEqual([]);
  const out = rows(db, MUSEUM_ROWS);
  db.close();
  return out;
}

const OWNER_1: ChildRow = { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_1', Bonus: 5, SameEra: 1, MustBeArt: 1, RequiresOwner: 1, AIPriority: 2 };

describe('the Museum’s twin theming bonuses', () => {
  it('changing one keeps its twin: 12 rows stay 12, on the real database', () => {
    const p = museumChange({ Building_ThemingBonuses: { added: [OWNER_1] } });
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const after = museumAfter(p);
    expect(after).toHaveLength(12);
    // In the game's order: the changed set stays first, where the game's own-civilization set was, so it is paid.
    expect(after.slice(0, 3).map((r) => [r.Description, r.Bonus, r.RequiresOwner, r.RequiresAnyButOwner])).toEqual([
      ['TXT_KEY_THEMING_BONUS_MUSEUM_1', 5, 1, null],
      ['TXT_KEY_THEMING_BONUS_MUSEUM_1', 2, null, 1],
      ['TXT_KEY_THEMING_BONUS_MUSEUM_2', 2, 1, null],
    ]);
  });

  it('a changed set keeps its place in the order the game reads (its first match is paid), on the real database', () => {
    // The game's order, and the same with the changed set in its place (CultureHelpers::GetThemingBonusIndex pays the
    // first that matches: moved after MUSEUM_3, +1 for any three, the +5 own-civilization set would never be paid).
    const base = museumAfter(museumChange(undefined));
    const p = museumChange({ Building_ThemingBonuses: { added: [{ ...OWNER_1, Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_2' }] } });
    const after = museumAfter(p);
    expect(after.map((r) => r.Description)).toEqual(base.map((r) => r.Description));
    expect(after.map((r) => r.Bonus)).toEqual(base.map((r, i) => (i === 2 ? 5 : r.Bonus)));
    // The item view and the preview's list draw it there too.
    const view = itemView(p.components[0]!, viewContext(p, '')).rows('Building_ThemingBonuses');
    expect(view[2]).toBe(p.components[0]!.lists!.Building_ThemingBonuses!.added![0]);
  });

  it('a change of the last set is written row by row (it is last either way)', () => {
    const last: ChildRow = { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_8', Bonus: 3, RequiresAnyButOwner: 1, AIPriority: 1 };
    const p = museumChange({ Building_ThemingBonuses: { added: [last] } });
    const sql = modUpdateFiles(p).map((f) => f.content).join('\n');
    expect(sql).not.toMatch(/DELETE FROM Building_ThemingBonuses WHERE BuildingType = 'BUILDING_MUSEUM';/);
    expect(museumAfter(p).at(-1)).toMatchObject({ Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_8', Bonus: 3, RequiresAnyButOwner: 1 });
  });

  it('a second change of the same set keeps the place too (changes chained)', () => {
    const p = museumChange({ Building_ThemingBonuses: { added: [OWNER_1] } });
    const second = structuredClone(p.components[0]!);
    second.id = 'second';
    second.name = 'Museum again';
    second.lists = { Building_ThemingBonuses: { added: [{ ...OWNER_1, Bonus: 7 }] } };
    p.components.push(second);
    const after = museumAfter(p);
    expect(after).toHaveLength(12);
    expect(after[0]).toMatchObject({ Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_1', Bonus: 7, RequiresOwner: 1 });
  });

  it('removing one removes only it', () => {
    const p = museumChange({ Building_ThemingBonuses: { removed: [{ Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_7', RequiresAnyButOwner: 1 }] } });
    const after = museumAfter(p);
    expect(after).toHaveLength(11);
    expect(after.filter((r) => r.Description === 'TXT_KEY_THEMING_BONUS_MUSEUM_7').map((r) => r.RequiresOwner)).toEqual([1]);
  });

  it('the item view and the words tell the twins apart', () => {
    const p = museumChange({ Building_ThemingBonuses: { added: [OWNER_1] } });
    const t = p.components[0]!;
    const view = itemView(t, viewContext(p, '')).rows('Building_ThemingBonuses');
    expect(view).toHaveLength(12);
    const spec = childTableSpec('Building_ThemingBonuses')!;
    const words = view.filter((r) => r.Description === 'TXT_KEY_THEMING_BONUS_MUSEUM_1').map((r) => spec.describe!(r, (c) => String(r[c])));
    expect(new Set(words).size).toBe(2);
    expect(words.join(' / ')).toMatch(/all from your own civilization.*none from your own civilization|none from your own civilization.*all from your own civilization/);
  });

  it('a removed key saved before the key grew still removes what it removed: both twins, or the one row', () => {
    const saved = museumChange({
      Building_ThemingBonuses: { removed: [{ Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_1' }, { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_6' }] },
    });
    const loaded = loadProject(JSON.parse(JSON.stringify(saved)));
    const both = (d: string) => [0, 1].flatMap((o) => [0, 1].map((a) => ({ Description: d, RequiresOwner: o, RequiresAnyButOwner: a })));
    expect(loaded.components[0]!.lists!.Building_ThemingBonuses!.removed).toEqual([...both('TXT_KEY_THEMING_BONUS_MUSEUM_1'), ...both('TXT_KEY_THEMING_BONUS_MUSEUM_6')]);
    const after = museumAfter(loaded);
    expect(after).toHaveLength(9);
    expect(after.some((r) => r.Description === 'TXT_KEY_THEMING_BONUS_MUSEUM_1' || r.Description === 'TXT_KEY_THEMING_BONUS_MUSEUM_6')).toBe(false);
    // Loading again changes nothing.
    expect(loadProject(JSON.parse(JSON.stringify(loaded)))).toEqual(loaded);
  });

  it('a removed key saved while the key was Description and RequiresAnyButOwner removes the same row', () => {
    const saved = museumChange({ Building_ThemingBonuses: { removed: [{ Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_7', RequiresAnyButOwner: 1 }] } });
    const loaded = loadProject(JSON.parse(JSON.stringify(saved)));
    expect(loaded.components[0]!.lists!.Building_ThemingBonuses!.removed).toEqual([
      { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_7', RequiresAnyButOwner: 1, RequiresOwner: 0 },
      { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_7', RequiresAnyButOwner: 1, RequiresOwner: 1 },
    ]);
    const after = museumAfter(loaded);
    expect(after).toHaveLength(11);
    expect(after.filter((r) => r.Description === 'TXT_KEY_THEMING_BONUS_MUSEUM_7').map((r) => r.RequiresOwner)).toEqual([1]);
  });

  it('two sets of one Description with different owner rules are two rows (RequiresOwner is in the key)', () => {
    // A new set of the mod's own, twice: once for your own civilization's works, once for anyone's.
    const mine: ChildRow = { Description: 'TXT_KEY_MY_SET', Bonus: 4, SameEra: 1, RequiresOwner: 1, RequiresAnyButOwner: 0, AIPriority: 1 };
    const anyone: ChildRow = { ...mine, Bonus: 2, RequiresOwner: 0 };
    // Two of the game's go, as it has room for 12 (CvBuildingClasses.h 15).
    const gone = [{ Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_8', RequiresOwner: 1 }, { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_8', RequiresAnyButOwner: 1 }];
    const p = museumChange({ Building_ThemingBonuses: { added: [mine, anyone], removed: gone } });
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const after = museumAfter(p);
    expect(after).toHaveLength(12);
    expect(after.filter((r) => r.Description === 'TXT_KEY_MY_SET').map((r) => [r.Bonus, r.RequiresOwner])).toEqual([
      [4, 1],
      [2, 0],
    ]);
  });

  it('an added row saved before the key grew, naming only its Description, is said once when it now keeps a twin', () => {
    // It replaced both MUSEUM_1 sets (11 rows); now it replaces the one whose rules match (blank as 0: none, the
    // own-civilization set has RequiresOwner 1), so the mod ends with both game sets and it: said, in plain words.
    const old: ChildRow = { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_1', Bonus: 5, SameEra: 1, MustBeArt: 1, AIPriority: 2 };
    const saved = museumChange({ Building_ThemingBonuses: { added: [old] } });
    const changed: string[] = [];
    const loaded = loadProject(JSON.parse(JSON.stringify(saved)), [], changed);
    expect(changed).toEqual([expect.stringMatching(/^“Museum”: in Theming bonuses, “Theming bonus of \+5 for a matching set of Great Works” replaced every entry of the game with the same name; it now replaces only the one with the same “Only Great Works from your own civilization” and “Only Great Works from other civilizations”, so the mod now also keeps “Theming bonus of \+2 for a matching set of Great Works, all from your own civilization” and “Theming bonus of \+2 for a matching set of Great Works, none from your own civilization”\. To end as before, remove them in the list\.$/)]);
    expect(loaded.components[0]!.lists!.Building_ThemingBonuses!.added).toEqual([{ ...old, RequiresOwner: 0, RequiresAnyButOwner: 0 }]);
    // 13 sets are more than the game has room for: it opens, and is told to remove one before it is exported.
    expect(itemView(loaded.components[0]!, viewContext(loaded, '')).rows('Building_ThemingBonuses')).toHaveLength(13);
    expect(validateProject(loaded).filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([expect.stringMatching(/has room for 12.*Remove 1\./)]);
    // Said once: loading the saved file again says nothing and changes nothing.
    const again: string[] = [];
    expect(loadProject(JSON.parse(JSON.stringify(loaded)), [], again)).toEqual(loaded);
    expect(again).toEqual([]);
    // One naming a rule that matches a game set keeps only the twin, and says that one.
    const owner = museumChange({ Building_ThemingBonuses: { added: [{ ...old, RequiresOwner: 1 }] } });
    const said: string[] = [];
    loadProject(JSON.parse(JSON.stringify(owner)), [], said);
    expect(said).toEqual([expect.stringContaining('so the mod now also keeps “Theming bonus of +2 for a matching set of Great Works, none from your own civilization”. To end as before, remove it in the list.')]);
  });
});

describe('other lists whose order the game reads', () => {
  it('a civilization’s city names: adding the capital’s name again keeps it first, on the real database', () => {
    // CvPlayer::getCivilizationCityName walks the list from the first: moved last, New York would be the capital.
    const t = newTweak('America');
    t.area = 'civilization';
    t.row = { existing: 'CIVILIZATION_AMERICA' };
    t.lists = { Civilization_CityNames: { added: [{ CityName: 'TXT_KEY_CITY_NAME_WASHINGTON' }] } };
    const p = newProject('P', 'D');
    p.components.push(t);
    const files = modUpdateFiles(p);
    const db = freshRealDb(replacedTexts(files));
    expect(applyUpdateFiles(db, files)).toEqual([]);
    const names = rows(db, `SELECT CityName FROM Civilization_CityNames WHERE CivilizationType = 'CIVILIZATION_AMERICA' ORDER BY rowid`).map((r) => r.CityName);
    db.close();
    expect(names.slice(0, 2)).toEqual(['TXT_KEY_CITY_NAME_WASHINGTON', 'TXT_KEY_CITY_NAME_NEW_YORK']);
    expect(names).toHaveLength(baseChildRows('Civilization_CityNames', 'CIVILIZATION_AMERICA').length);
  });
});

describe('what a copy keeps: one rule for the generator and the item view (copiesBaseList)', () => {
  it('a building with no copied effects keeps none of its base’s theming bonuses, written whole in its order', () => {
    const p = newProject('P', 'D');
    const prefix = normalizeTypePrefix(p.properties.typePrefix);
    const gallery = newBuilding('Gallery');
    gallery.row = { new: 'BUILDING_MUSEUM', noCopiedEffects: true };
    const one: ChildRow = { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_1', Bonus: 9, RequiresOwner: 0, RequiresAnyButOwner: 0, AIPriority: 1 };
    const two: ChildRow = { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_2', Bonus: 4, RequiresOwner: 0, RequiresAnyButOwner: 0, AIPriority: 1 };
    // Its second set first: an ordered list, written whole from the rows it keeps (none).
    gallery.lists = { Building_ThemingBonuses: { added: [one, two], order: [{ Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_2', RequiresOwner: 0, RequiresAnyButOwner: 0 }] } };
    p.components.push(gallery);
    const spec = childTableSpec('Building_ThemingBonuses')!;
    expect(keptBaseRowsOf(spec, 'BUILDING_MUSEUM', { component: gallery, project: p, prefix })).toEqual([]);
    expect(itemView(gallery, viewContext(p, prefix)).keptRows('Building_ThemingBonuses')).toEqual([]);
    expect(validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
    const files = modUpdateFiles(p);
    const db = freshRealDb(replacedTexts(files));
    expect(applyUpdateFiles(db, files)).toEqual([]);
    expect(rows(db, 'SELECT Description, Bonus FROM Building_ThemingBonuses WHERE BuildingType = ? ORDER BY rowid', componentTypeName('building', gallery, prefix))).toEqual([
      { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_2', Bonus: 4 },
      { Description: 'TXT_KEY_THEMING_BONUS_MUSEUM_1', Bonus: 9 },
    ]);
    db.close();
  });

  it('a copy of this mod’s own victory with no copied effects keeps that victory’s own awards only, in both', () => {
    const p = newProject('P', 'D');
    const prefix = normalizeTypePrefix(p.properties.typePrefix);
    const first = newVictory('First');
    first.row = { new: 'VICTORY_SPACE_RACE', noCopiedEffects: true };
    first.lists = { VictoryPointAwards: { added: [{ Place: 1, VictoryPoints: 7 }] } };
    const second = newVictory('Second');
    p.components.push(first, second);
    second.row = { new: componentTypeName('victory', first, prefix) };
    second.lists = { VictoryPointAwards: { added: [{ Place: 2, VictoryPoints: 3 }] } };
    const spec = childTableSpec('VictoryPointAwards')!;
    const kept = keptBaseRowsOf(spec, second.row.new, { component: second, project: p, prefix });
    expect(kept).toEqual([{ Place: 1, VictoryPoints: 7 }]);
    expect(itemView(second, viewContext(p, prefix)).keptRows('VictoryPointAwards')).toEqual(kept);
    expect(itemView(first, viewContext(p, prefix)).keptRows('VictoryPointAwards')).toEqual([]);
    const files = modUpdateFiles(p);
    const db = freshRealDb(replacedTexts(files));
    expect(applyUpdateFiles(db, files)).toEqual([]);
    expect(rows(db, 'SELECT VictoryPoints FROM VictoryPointAwards WHERE VictoryType = ? ORDER BY rowid', componentTypeName('victory', second, prefix))).toEqual([{ VictoryPoints: 7 }, { VictoryPoints: 3 }]);
    db.close();
  });
});
