/**
 * Child rows a component adds or removes: In
 * src/core/schema/childTables (specs), src/core/generate/childRows.ts (SQL and
 * the preview's lines) and src/core/validate/childRows.ts (checks).
 *
 * Round trips for one table of each shape: one key column
 * (Unit_ResourceQuantityRequirements), two key columns
 * (Policy_BuildingClassYieldChanges) and Yes/No columns
 * (UnitPromotions_Terrains), each generated, validated, and run on the real
 * all-DLC database (tests/support/civ5dbReal.ts) to see the rows the game
 * would hold.
 */
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { newBuilding, newCivilization, newEra, newImprovement, newPolicy, newProject, newPromotion, newResource, newTechnology, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { childRowStatements, explainChildRows } from '../src/core/generate/childRows';
import { validateProject } from '../src/core/validate';
import { itemView } from '../src/core/itemView';
import { componentTypeName } from '../src/core/ids';
import { allChildTableSpecs, childTableSpec, childTablesFor, describeChildRow } from '../src/core/schema/childTables';
import { CLONE_RELATIONSHIPS } from '../src/core/schema/cloneCoverage';
import { bannedIn } from '../src/core/vocabulary';
import type { ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { kindOf, type NewKind } from '../src/core/types';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Child rows', 'Test');
  p.components.push(...components);
  return p;
};
/** The component's problems, less the policy-tree place warning every policy based on another gets. */
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id && i.field !== 'changes.GridX' && i.field !== 'GridX');
const typeOf = (c: ModComponent) => componentTypeName(c.area as NewKind, c, '');

describe('the spec registry', () => {
  it('has a spec for every table a clone copies, writable by the kinds that copy it', () => {
    for (const r of CLONE_RELATIONSHIPS) {
      for (const t of r.copied) {
        const spec = childTableSpec(t.table);
        expect(spec, t.table).toBeDefined();
        expect(spec!.kinds, t.table).toContain(r.kind);
        expect(spec!.parent, t.table).toBe(t.parentColumn);
        expect(spec!.role, t.table).toBe(t.role);
        expect(spec!.key.length, t.table).toBeGreaterThan(0);
      }
    }
    expect(childTablesFor('unit').map((s) => s.table)).toContain('Unit_ResourceQuantityRequirements');
    // A technology is based on no row: only the tables its editor writes.
    expect(childTablesFor('technology').map((s) => s.table).sort()).toEqual([
      'Technology_DomainExtraMoves',
      'Technology_Flavors',
      'Technology_FreePromotions',
      'Technology_ORPrereqTechs',
      // What it requires, a list.
      'Technology_PrereqTechs',
      'Technology_TradeRouteDomainExtraRange',
    ]);
  });

  it('reads the shapes from the CSV headers: one key, two keys, Yes/No columns', () => {
    expect(childTableSpec('Unit_ResourceQuantityRequirements')!.key).toEqual(['ResourceType']);
    expect(childTableSpec('Policy_BuildingClassYieldChanges')!.key).toEqual(['BuildingClassType', 'YieldType']);
    const terrains = childTableSpec('UnitPromotions_Terrains')!;
    expect(terrains.key).toEqual(['TerrainType']);
    expect(terrains.columns.filter((c) => c.kind === 'flag').map((c) => c.column)).toEqual(['DoubleMove', 'Impassable']);
    expect(terrains.columns.find((c) => c.column === 'PassableTech')!.kind).toBe('ref');
  });

  it('a patch can drop a generic column: the promotion tables show no Civilopedia section box', () => {
    for (const t of ['UnitPromotions_Terrains', 'UnitPromotions_Features', 'UnitPromotions_UnitCombatMods', 'UnitPromotions_Domains', 'UnitPromotions_UnitClasses']) {
      const spec = childTableSpec(t)!;
      expect(spec.columns.map((c) => c.column), t).not.toContain('PediaType');
      expect(spec.columns.some((c) => 'drop' in c), t).toBe(false);
    }
  });

  it('words every label and hint in the app’s vocabulary', () => {
    const bad = allChildTableSpecs().flatMap((s) =>
      [s.label, s.hint, ...s.columns.flatMap((c) => [c.label, c.hint])].filter((t): t is string => !!t && bannedIn(t).length > 0).map((t) => `${s.table}: ${t}`)
    );
    expect(bad).toEqual([]);
  });

  it('describes a row in words', () => {
    expect(describeChildRow(childTableSpec('Building_YieldModifiers')!, { YieldType: 'YIELD_GOLD', Yield: 25 })).toBe('+25% Gold in this city');
    expect(describeChildRow(childTableSpec('Building_DomainFreeExperiences')!, { DomainType: 'DOMAIN_LAND', Experience: 15 })).toBe('+15 experience for new land units');
    expect(describeChildRow(childTableSpec('Unit_ResourceQuantityRequirements')!, { ResourceType: 'RESOURCE_IRON', Cost: 1 })).toBe('Needs 1 Iron');
    // A generic yield table.
    expect(describeChildRow(childTableSpec('Policy_CoastalCityYieldChanges')!, { YieldType: 'YIELD_CULTURE', Yield: 2 })).toBe('+2 Culture');
    // The same shape with words of its own.
    expect(describeChildRow(childTableSpec('Policy_BuildingClassYieldChanges')!, { BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_CULTURE', YieldChange: 2 })).toBe(
      '+2 Culture from each Monument'
    );
  });
});

describe('one key column: a unit’s resources', () => {
  const make = () => {
    const u = newUnit('Horse Swordsman');
    u.row = { ...u.row, new: 'UNIT_SWORDSMAN' };
    u.lists = {
      Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_HORSE', Cost: 2 }], removed: [{ ResourceType: 'RESOURCE_IRON' }] },
    };
    return u;
  };

  it('validates clean, explains itself, and the real database ends with the added row only', () => {
    const u = make();
    const p = projectOf(u);
    expect(issuesOf(p, u.id)).toEqual([]);
    const explain = generateMod(p).explain.find((e) => e.title.includes('Horse Swordsman'))!;
    expect(explain.details).toContain('Needs a resource: 2 Horses.');
    expect(explain.details).toContain('Needs a resource, removed: 1 Iron.');
    const db = runOnRealDb(p, /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    expect(rows(db, 'SELECT ResourceType, Cost FROM Unit_ResourceQuantityRequirements WHERE UnitType = ?', typeOf(u))).toEqual([{ ResourceType: 'RESOURCE_HORSE', Cost: 2 }]);
    // The Swordsman itself is untouched.
    expect(rows(db, "SELECT ResourceType, Cost FROM Unit_ResourceQuantityRequirements WHERE UnitType = 'UNIT_SWORDSMAN'")).toEqual([{ ResourceType: 'RESOURCE_IRON', Cost: 1 }]);
    db.close();
  });

  it('an added row with the key of a base row replaces it', () => {
    const u = make();
    u.lists = { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 3 }] } };
    const p = projectOf(u);
    const db = runOnRealDb(p, /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    expect(rows(db, 'SELECT ResourceType, Cost FROM Unit_ResourceQuantityRequirements WHERE UnitType = ?', typeOf(u))).toEqual([{ ResourceType: 'RESOURCE_IRON', Cost: 3 }]);
    db.close();
  });

  it('the statements are idempotent: run twice, the same rows', () => {
    const spec = childTableSpec('Unit_ResourceQuantityRequirements')!;
    const sql = childRowStatements(spec, 'UNIT_X', { added: [{ ResourceType: 'RESOURCE_HORSE', Cost: 2 }], removed: [{ ResourceType: 'RESOURCE_IRON' }] }).join('\n');
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE Unit_ResourceQuantityRequirements (UnitType, ResourceType, Cost);');
    db.exec("INSERT INTO Unit_ResourceQuantityRequirements VALUES ('UNIT_X', 'RESOURCE_IRON', 1);");
    db.exec(sql);
    db.exec(sql);
    expect(rows(db, 'SELECT ResourceType, Cost FROM Unit_ResourceQuantityRequirements')).toEqual([{ ResourceType: 'RESOURCE_HORSE', Cost: 2 }]);
    db.close();
  });
});

describe('two key columns: a policy’s yields per building', () => {
  it('adds one row per (building, yield) and the real database holds it', () => {
    const pol = newPolicy('Stone Faith');
    pol.row = { ...pol.row, new: 'POLICY_ARISTOCRACY' };
    pol.lists = {
      Policy_BuildingClassYieldChanges: {
        added: [
          { BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_FAITH', YieldChange: 2 },
          { BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_GOLD', YieldChange: 1 },
        ],
      },
    };
    const p = projectOf(pol);
    expect(issuesOf(p, pol.id)).toEqual([]);
    const db = runOnRealDb(p, /^(Policies|Policy_.*)$/);
    expect(rows(db, 'SELECT BuildingClassType, YieldType, YieldChange FROM Policy_BuildingClassYieldChanges WHERE PolicyType = ? ORDER BY YieldType', typeOf(pol))).toEqual([
      { BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_FAITH', YieldChange: 2 },
      { BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_GOLD', YieldChange: 1 },
    ]);
    db.close();
  });

  it('two added rows with the same two keys are an error', () => {
    const pol = newPolicy('Twice');
    pol.lists = {
      Policy_BuildingClassYieldChanges: {
        added: [
          { BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_FAITH', YieldChange: 2 },
          { BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_FAITH', YieldChange: 3 },
        ],
      },
    };
    const issues = issuesOf(projectOf(pol), pol.id);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'error', field: 'Policy_BuildingClassYieldChanges' });
    expect(issues[0]!.message).toMatch(/there twice/);
  });
});

describe('Yes/No columns: a promotion’s terrain rules', () => {
  it('writes the flags as 0/1 and the real database holds them', () => {
    const pro = newPromotion('Hill Runner');
    pro.row = { ...pro.row, new: 'PROMOTION_DRILL_1' };
    pro.lists = { UnitPromotions_Terrains: { added: [{ TerrainType: 'TERRAIN_HILL', Attack: 25, Defense: 0, DoubleMove: 1, Impassable: 0 }] } };
    const p = projectOf(pro);
    expect(issuesOf(p, pro.id)).toEqual([]);
    const db = runOnRealDb(p, /^(UnitPromotions|UnitPromotions_.*)$/);
    expect(rows(db, 'SELECT TerrainType, Attack, DoubleMove, Impassable FROM UnitPromotions_Terrains WHERE PromotionType = ?', typeOf(pro))).toEqual([
      { TerrainType: 'TERRAIN_HILL', Attack: 25, DoubleMove: 1, Impassable: 0 },
    ]);
    db.close();
  });

  it('a flag other than Yes or No is an error', () => {
    const pro = newPromotion('Bad Flag');
    pro.lists = { UnitPromotions_Terrains: { added: [{ TerrainType: 'TERRAIN_HILL', DoubleMove: 2 }] } };
    // A new promotion is offered to no unit yet (its neutral base): that warning aside.
    const issues = issuesOf(projectOf(pro), pro.id).filter((i) => i.field !== 'UnitPromotions_UnitCombats');
    expect(issues.map((i) => i.message)).toEqual([expect.stringMatching(/“Moves twice as far” must be Yes or No/)]);
  });
});

describe('validation', () => {
  const unitWith = (childRows: ModComponent['lists']) => {
    const u = newUnit('Checked');
    u.row = { ...u.row, new: 'UNIT_SWORDSMAN' };
    u.lists = childRows;
    return u;
  };
  const messages = (u: ModComponent) => issuesOf(projectOf(u), u.id).map((i) => `${i.severity} ${i.field}: ${i.message}`);

  it('warns, with no field, about a table the kind cannot write, and one no spec knows: they are not written', () => {
    expect(messages(unitWith({ Building_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 5 }] } }))).toEqual([
      expect.stringMatching(/^warning undefined: .*cannot change \(Modders: Building_YieldModifiers\).*not written/),
    ]);
    expect(messages(unitWith({ Unit_Nonsense: { added: [{ A: 1 }] } }))).toEqual([expect.stringMatching(/^warning undefined: .*Unit_Nonsense/)]);
  });

  it('refuses an unknown column, a missing key, a Type the game and the mod lack, and a word in a number column', () => {
    const got = messages(
      unitWith({
        Unit_ResourceQuantityRequirements: {
          added: [{ ResourceType: 'RESOURCE_IRON', Cost: 1, Colour: 3 }, { Cost: 2 }, { ResourceType: 'RESOURCE_UNOBTAINIUM', Cost: 1 }, { ResourceType: 'RESOURCE_HORSE', Cost: 'two' }],
        },
      })
    );
    expect(got).toEqual([
      expect.stringMatching(/error Unit_ResourceQuantityRequirements: .*Needs 1 Iron has a setting the game does not have \(Modders: Colour\)/),
      expect.stringMatching(/error Unit_ResourceQuantityRequirements: .*an entry has no resource chosen\./),
      expect.stringMatching(/error Unit_ResourceQuantityRequirements: .*“Resource” is set to “RESOURCE_UNOBTAINIUM”, which neither the game nor this mod has/),
      expect.stringMatching(/error Unit_ResourceQuantityRequirements: .*“How many” must be a number/),
    ]);
  });

  it('accepts a Type this mod makes', () => {
    const b = newBuilding('Stable Yard');
    const u = newUnit('Rider');
    u.lists = { Unit_BuildingClassRequireds: { added: [{ BuildingClassType: componentTypeName('buildingClass', b, '') }] } };
    expect(issuesOf(projectOf(b, u), u.id)).toEqual([]);
  });

  it('warns when a removed row is one the base does not have', () => {
    expect(messages(unitWith({ Unit_ResourceQuantityRequirements: { removed: [{ ResourceType: 'RESOURCE_HORSE' }] } }))).toEqual([
      expect.stringMatching(/^warning Unit_ResourceQuantityRequirements: .*has no “Horses” in this list, so there is nothing to remove/),
    ]);
  });

  it('says nothing when there are no child rows (older files)', () => {
    const u = newUnit('Plain');
    expect(issuesOf(projectOf(u), u.id).filter((i) => !i.todo)).toEqual([]);
  });
});

describe('fresh rows (XML generators)', () => {
  it('a technology writes the rows it adds with its own row', () => {
    // A table it cannot write is refused, not written.
    const t = newTechnology('Steam Logic');
    t.lists = { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 1 }] } };
    const p = projectOf(t);
    const xml = generateMod(p).files.filter((f) => f.path.endsWith('.xml')).map((f) => f.content).join('\n');
    expect(xml).not.toMatch(/Unit_ResourceQuantityRequirements/);
    // No control shows such rows: a warning with no field that they are not written.
    expect(issuesOf(p, t.id).some((i) => !i.field && i.severity === 'warning' && /Unit_ResourceQuantityRequirements.*not written/.test(i.message))).toBe(true);
  });
});

describe('a fresh row naming this mod’s own item', () => {
  it('a technology’s free promotion of this mod is written in SQL, after the promotion exists', () => {
    // Put the technology first: the generation order, not the list, must put the promotion first.
    const promo = newPromotion('Sky Watch');
    const t = newTechnology('Kite Lore');
    t.lists = { Technology_FreePromotions: { added: [{ PromotionType: typeOf(promo) }, { PromotionType: 'PROMOTION_DRILL_1' }] } };
    const p = projectOf(t, promo);
    const files = generateMod(p).files;
    const xml = files.find((f) => f.path.startsWith('XML/Tech_'))!.content;
    expect(xml).not.toContain(typeOf(promo));
    expect(xml).toContain('PROMOTION_DRILL_1');
    const paths = files.map((f) => f.path);
    const techSql = paths.findIndex((x) => x.startsWith('SQL/Tech_'));
    expect(techSql).toBeGreaterThan(paths.findIndex((x) => x.startsWith('SQL/') && x.includes('Sky')));
    expect(files[techSql]!.content).toContain(typeOf(promo));
    // The whole mod, XML and SQL, in .modinfo order.
    const update = modUpdateFiles(p);
    const db = freshRealDb(replacedTexts(update));
    expect(applyUpdateFiles(db, update)).toEqual([]);
    expect(rows(db, `SELECT PromotionType FROM Technology_FreePromotions WHERE TechType = '${typeOf(t)}' ORDER BY PromotionType`).map((r) => r.PromotionType)).toEqual(['PROMOTION_DRILL_1', typeOf(promo)].sort());
    db.close();
  });
});

describe('the preview’s lines', () => {
  it('name a removed row in words from the base row', () => {
    const spec = childTableSpec('Building_YieldModifiers')!;
    expect(explainChildRows(spec, { removed: [{ YieldType: 'YIELD_GOLD' }] }, 'BUILDING_MARKET')).toEqual(["Percent bonus to the city’s yields, removed: +25% Gold in this city."]);
  });
});

describe('the value an item ends with in a column of its own row', () => {
  // A cloned-row kind keeps its columns in `changes`, not `extraColumns`.
  it('reads a cloned row’s changes, not the base’s value', () => {
    const p = newPromotion('Stubborn');
    expect(itemView(p, { prefix: '' }).get('CityAttack')).toBe(0);
    p.columns = { CityAttack: 30 };
    expect(itemView(p, { prefix: '' }).get('CityAttack')).toBe(30);
    // A blank keeps the base's.
    p.columns = { CityAttack: '' };
    expect(itemView(p, { prefix: '' }).get('CityAttack')).toBe(0);
  });

  it('reads a new item’s own columns (its changes)', () => {
    const u = newUnit('Pikeman Plus');
    u.columns = { ...u.columns, WorkRate: 150 };
    expect(itemView(u, { prefix: '' }).get('WorkRate')).toBe(150);
  });
});

describe('words in a list, on every kind of new item', () => {
  // Every generator of a new item passes a words writer, so a list that
  // holds words never ends in "this generator writes no text for them" at export.
  const makers = [newUnit, newBuilding, newImprovement, newResource, newEra, newTechnology, newCivilization, newPromotion];
  for (const make of makers) {
    const c = make('Wordy') as ModComponent;
    it(`${kindOf(c)}: a list row’s words become game text`, () => {
      // A list of this kind keyed by names (not numbers), given a words column for the test.
      const spec = childTablesFor(c.area as NewKind).find(
        (s) => !s.startsWith && !s.twoWay && !s.ordered && s.key.every((k) => ['ref', 'text'].includes(s.columns.find((x) => x.column === k)?.kind ?? ''))
      )!;
      expect(spec, kindOf(c)).toBeDefined();
      const column = { column: 'TestWords', label: 'Words', kind: 'words' as const };
      spec.columns.push(column);
      try {
        c.lists = { [spec.table]: { added: [{ ...Object.fromEntries(spec.key.map((k) => [k, 'SOMETHING_TEST'])), TestWords: 'Hello from the list' }] } };
        const files = generateMod(projectOf(c)).files.map((f) => f.content).join('\n');
        expect(files).toMatch(/TXT_KEY_[A-Z0-9_]+_TESTWORDS__1/);
        expect(files).toContain('Hello from the list');
      } finally {
        spec.columns.splice(spec.columns.indexOf(column), 1);
      }
    });
  }
});
