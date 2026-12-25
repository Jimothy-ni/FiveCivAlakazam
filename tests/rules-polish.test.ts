/**
 * Game rules and the numbers they guard: the gold price warning looks
 * past 12 cities; a resource's warning names the buildings that need a tile of it; a road speed is saved as the nearest
 * one the game can keep; a deep chain of promotions keeps what its first one adds; borrowed art falls back past a blank;
 * a unit's numbers stay within the game's whole numbers.
 */

import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { newBuilding, newProject, newPromotion, newResource, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { borrowOr } from '../src/core/emit/sql';
import { childTableSpec, keptBaseRowsOf } from '../src/core/schema/childTables';
import { shownNumber, storedNumber } from '../src/core/schema/tableFields/types';
import type { ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Rules', 'Test');
  p.components.push(...components);
  return p;
};

describe('the gold price past 12 cities', () => {
  const bazaar = (pct: number) => {
    const b = newBuilding('Bazaar');
    b.row = { new: 'BUILDING_MARKET' };
    b.lists = { Building_HurryModifiers: { added: [{ HurryType: 'HURRY_GOLD', HurryCostModifier: pct }] } };
    return b;
  };
  const priceIssues = (b: ModComponent) => validateProject(projectOf(b)).filter((i) => i.componentId === b.id && /price of buying with gold/.test(i.message));

  it('warns of a building in every city that reaches -100% beyond 12 cities, with the city counts', () => {
    const b = bazaar(-4);
    const [issue] = priceIssues(b);
    expect(issue?.severity).toBe('warning');
    // -40% from Big Ben and Mercantilism, -4% in each city: -88% with 12, -92% with 13, -100% with 15.
    expect(issue?.message).toMatch(/by 88% with 12 cities/);
    expect(issue?.message).toMatch(/by 90% from 13 cities on and by 100% from 15 cities on/);
    expect(issue?.message).toMatch(/Make the numbers smaller/);
  });

  it('still refuses what reaches -100% by 12 cities (control), and says nothing of a building that raises the price', () => {
    expect(priceIssues(bazaar(-5))[0]?.severity).toBe('error');
    expect(priceIssues(bazaar(5))).toEqual([]);
  });
});

describe('a resource no map places, and the buildings that need a tile of it', () => {
  const twilight = () => newResource('Twilight');
  const store = (lists: ModComponent['lists']) => {
    const b = newBuilding('Store');
    b.row = { new: 'BUILDING_MARKET' };
    b.lists = lists;
    return b;
  };
  const resourceWarning = (...cs: ModComponent[]) => validateProject(projectOf(...cs)).find((i) => i.componentId === cs[0]!.id && /random map scripts never place it/.test(i.message))?.message ?? '';

  it('names a building that needs a tile of it (all of, and the only one of a choice)', () => {
    for (const table of ['Building_LocalResourceAnds', 'Building_LocalResourceOrs']) {
      const msg = resourceWarning(twilight(), store({ [table]: { added: [{ ResourceType: 'RESOURCE_TWILIGHT' }] } }));
      expect(msg, table).toMatch(/“Store” needs a tile of it near the city, which nothing places, so it can never be built there/);
    }
  });

  it('does not name a building with another resource to choose, and names one needing both a supply and a tile once', () => {
    const msg = resourceWarning(twilight(), store({ Building_LocalResourceOrs: { added: [{ ResourceType: 'RESOURCE_TWILIGHT' }, { ResourceType: 'RESOURCE_IRON' }] } }));
    expect(msg).not.toMatch(/Store/);
    const both = resourceWarning(
      twilight(),
      store({ Building_LocalResourceAnds: { added: [{ ResourceType: 'RESOURCE_TWILIGHT' }] }, Building_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_TWILIGHT', Cost: 1 }] } })
    );
    expect(both.match(/“Store”/g)).toHaveLength(2);
    expect(both).toMatch(/“Store” needs a supply of it that nothing gives/);
  });
});

describe('tiles per move saved as the nearest the game can keep', () => {
  const road = { inverse: 60 };
  const saved = (typed: number) => shownNumber(road, storedNumber(road, typed));

  it('compares the speeds the game can keep, not their costs', () => {
    expect(saved(24.5)).toBe(20);
    expect(saved(24)).toBe(20);
    // Halfway between 20 and 30: the faster, as the hint says (25 is saved as 30).
    expect(saved(25)).toBe(30);
    expect(saved(7.5)).toBe(7.5);
    expect(saved(26)).toBe(30);
    expect(saved(1)).toBe(1);
    expect(saved(60)).toBe(60);
  });
});

describe('a deep chain of promotions', () => {
  it('keeps the first one’s land modifier on every one after it, as the clones in the game do', () => {
    const cs = Array.from({ length: 19 }, (_, i) => newPromotion(`Tiger${i}`));
    cs[0]!.row = { new: 'PROMOTION_DRILL_1' };
    for (let i = 1; i < cs.length; i++) cs[i]!.row = { new: `PROMOTION_TIGER${i - 1}` };
    cs[0]!.lists = { UnitPromotions_Domains: { added: [{ DomainType: 'DOMAIN_LAND', Modifier: 7 }] } };
    const p = projectOf(...cs);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const spec = childTableSpec('UnitPromotions_Domains')!;
    for (const c of cs.slice(1)) expect(keptBaseRowsOf(spec, String(c.row.new), { component: c, project: p }).some((r) => r.Modifier === 7), c.name).toBe(true);
    const db = runOnRealDb(p, /^(UnitPromotions|UnitPromotions_.*)$/);
    const last = rows(db, "SELECT Modifier FROM UnitPromotions_Domains WHERE PromotionType = 'PROMOTION_TIGER18' AND DomainType = 'DOMAIN_LAND'");
    expect(last).toEqual([{ Modifier: 7 }]);
  });

  it('still refuses a chain that leads back to itself (control)', () => {
    const a = newPromotion('Loop A');
    const b = newPromotion('Loop B');
    a.row = { new: 'PROMOTION_LOOP_B' };
    b.row = { new: 'PROMOTION_LOOP_A' };
    expect(validateProject(projectOf(a, b)).some((i) => i.severity === 'error' && /leads back to this/.test(i.message))).toBe(true);
  });
});

describe('borrowed art past a blank', () => {
  const borrowed = (value: string | number | null | undefined) => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE Civilizations(Type TEXT, ArtDefineTag)');
    db.exec("INSERT INTO Civilizations VALUES ('CIVILIZATION_GREECE', 'ART_DEF_CIVILIZATION_GREECE')");
    if (value !== undefined) db.prepare("INSERT INTO Civilizations VALUES ('CIVILIZATION_MONGOL', ?)").run(value);
    return (db.prepare(`SELECT ${borrowOr('Civilizations', 'ArtDefineTag', 'Type', 'CIVILIZATION_MONGOL', 'CIVILIZATION_GREECE').rawSql} AS v`).get() as { v: unknown }).v;
  };

  it('falls back when the row is missing, NULL or blank, and keeps a real value and a 0', () => {
    expect(borrowed(undefined)).toBe('ART_DEF_CIVILIZATION_GREECE');
    expect(borrowed(null)).toBe('ART_DEF_CIVILIZATION_GREECE');
    expect(borrowed('')).toBe('ART_DEF_CIVILIZATION_GREECE');
    expect(borrowed('ART_DEF_CIVILIZATION_MONGOL')).toBe('ART_DEF_CIVILIZATION_MONGOL');
    expect(borrowed(0)).toBe(0);
  });
});

describe('a unit’s numbers within the game’s whole numbers', () => {
  const rangeErrors = (c: ModComponent) => validateProject(projectOf(c)).filter((i) => i.severity === 'error' && /in a whole number/.test(i.message));

  it('refuses a strength above 2,147,483,647 on a new unit and on a change, and below the least', () => {
    const tiger = newUnit('Tiger');
    tiger.row = { ...tiger.row, new: 'UNIT_WARRIOR' };
    tiger.columns.Combat = 2147483648;
    const [e] = rangeErrors(tiger);
    expect(e?.message).toMatch(/Combat.*2147483648.*more than the game can keep in a whole number \(2,147,483,647 at most/);
    const change = { ...newTweak('Warrior'), area: 'unit' as const, row: { existing: 'UNIT_WARRIOR' }, columns: { Moves: 2147483648 } };
    expect(rangeErrors(change)).toHaveLength(1);
    tiger.columns.Combat = 2147483647;
    expect(rangeErrors(tiger)).toEqual([]);
    tiger.columns = { ...tiger.columns, Combat: 10, GoldenAgeTurns: -2147483649 };
    expect(rangeErrors(tiger)).toHaveLength(1);
  });
});
