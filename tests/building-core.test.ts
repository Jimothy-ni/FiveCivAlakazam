/**
 * The building engine: the national wonder's class,
 * the wonder quote, the child tables the building editor writes, all run on the
 * real game database (tests/support/civ5dbReal.ts), and the specialist warning,
 * which the Pyramids' pattern does not get. The editor itself is tested in
 * tests/building-editor.test.tsx.
 */
import { describe, it, expect } from 'vitest';
import { newBuilding, newCivilization, newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { validateProject } from '../src/core/validate';
import type { BuildingComponent, ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { withText } from '../src/core/types';

const building = (name: string, base: string): BuildingComponent => {
  const b = newBuilding(name);
  b.row = { ...b.row, new: base };
  return b;
};
const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Buildings', 'T');
  p.components.push(...components);
  return p;
};
const typeOf = (b: BuildingComponent) => componentTypeName('building', b, '');
const BUILDING_TABLES = /^(Buildings|BuildingClasses|Building_.*)$/;

describe('availability after a move', () => {
  it('uses the destination civilization and shares the default building and all three limits', () => {
    const old = newCivilization('Mora');
    const next = newCivilization('Mora Reed');
    const cases = [
      ['Otter Dam', 'BUILDING_WATERMILL', -1, -1, 'no separate wonder limit'],
      ['Tombs', 'BUILDING_PYRAMID', 1, -1, 'one worldwide'],
      ['Epic', 'BUILDING_HEROIC_EPIC', -1, 1, 'one per civilization'],
    ] as const;
    const items = cases.map(([name, base]) => {
      const b = building(name, base);
      b.ext.availability = { mode: 'unique', civilizationComponentId: next.id };
      return b;
    });
    const p = projectOf(old, next, ...items);
    const db = runOnRealDb(p, /^(Buildings|BuildingClasses|Building_.*|Civilization_BuildingClassOverrides)$/);
    const preview = generateMod(p).explain;
    cases.forEach(([name, base, world, player, words], i) => {
      const details = preview.find((e) => e.title === 'Building: ' + name)!.details.join(' ');
      expect(details).toContain('Unique to Mora Reed');
      expect(details).toContain(words);
      expect(rows(db, `SELECT o.CivilizationType, c.DefaultBuilding, c.MaxGlobalInstances, c.MaxTeamInstances, c.MaxPlayerInstances
        FROM Civilization_BuildingClassOverrides o JOIN Buildings b ON b.Type = o.BuildingType AND b.BuildingClass = o.BuildingClassType
        JOIN BuildingClasses c ON c.Type = b.BuildingClass WHERE b.Type = ?`, typeOf(items[i]!))).toEqual([{
        CivilizationType: componentTypeName('civilization', next, ''), DefaultBuilding: base,
        MaxGlobalInstances: world, MaxTeamInstances: -1, MaxPlayerInstances: player,
      }]);
    });
    db.close();
  });

  it('detects competing replacements by civilization and class, including different bases', () => {
    const a = newCivilization('Mora');
    const b = newCivilization('Mora Reed');
    const library = building('Stacks', 'BUILDING_LIBRARY');
    const royal = building('Reading Room', 'BUILDING_ROYAL_LIBRARY');
    const unit = newUnit('Guard');
    const other = newUnit('Watch');
    for (const item of [library, royal, unit, other]) item.ext.availability = { mode: 'unique', civilizationComponentId: a.id };
    const p = projectOf(a, b, library, royal, unit, other);
    const conflicts = () => validateProject(p).filter((issue) => issue.field === 'ext.availability' && issue.message.includes('already replaces'));
    expect(conflicts()).toHaveLength(4);
    for (const item of [royal, other]) item.ext.availability = { mode: 'unique', civilizationComponentId: b.id };
    expect(conflicts()).toEqual([]);
  });
});

describe('national wonder', () => {
  it('caps the new class at one per civilization', () => {
    const b = building('Hall of Heroes', 'BUILDING_BARRACKS');
    b.ext.availability = { mode: 'national' };
    const p = projectOf(b);
    expect(generateMod(p).explain.find((e) => e.title.includes('Hall of Heroes'))!.details).toContain('National wonder: each civilization can build one.');
    const db = runOnRealDb(p, BUILDING_TABLES);
    expect(rows(db, 'SELECT MaxGlobalInstances, MaxTeamInstances, MaxPlayerInstances FROM BuildingClasses WHERE DefaultBuilding = ?', typeOf(b))).toEqual([
      { MaxGlobalInstances: -1, MaxTeamInstances: -1, MaxPlayerInstances: 1 },
    ]);
    db.close();
  });

  it('a mode the app does not know is an error on "Who can build it"', () => {
    const b = building('Odd', 'BUILDING_MONUMENT');
    (b.ext as unknown as { availability: { mode: string } }).availability = { mode: 'galactic' };
    expect(validateProject(projectOf(b)).some((i) => i.field === 'ext.availability' && /National wonder/.test(i.message))).toBe(true);
  });
});

describe('the child tables the building editor writes', () => {
  it('Market: removing +25% Gold deletes only the new building’s row', () => {
    const b = building('Grand Bazaar', 'BUILDING_MARKET');
    b.lists = { Building_YieldModifiers: { removed: [{ YieldType: 'YIELD_GOLD' }] } };
    const db = runOnRealDb(projectOf(b), BUILDING_TABLES);
    expect(rows(db, 'SELECT * FROM Building_YieldModifiers WHERE BuildingType = ?', typeOf(b))).toEqual([]);
    expect(rows(db, "SELECT Yield FROM Building_YieldModifiers WHERE BuildingType = 'BUILDING_MARKET'")).toEqual([{ Yield: 25 }]);
    db.close();
  });

  it('Barracks: Land 20 replaces 15, Sea removed, Air kept', () => {
    const b = building('Drill Yard', 'BUILDING_BARRACKS');
    b.lists = { Building_DomainFreeExperiences: { added: [{ DomainType: 'DOMAIN_LAND', Experience: 20 }], removed: [{ DomainType: 'DOMAIN_SEA' }] } };
    const db = runOnRealDb(projectOf(b), BUILDING_TABLES);
    expect(rows(db, 'SELECT DomainType, Experience FROM Building_DomainFreeExperiences WHERE BuildingType = ? ORDER BY DomainType', typeOf(b))).toEqual([
      { DomainType: 'DOMAIN_AIR', Experience: 15 },
      { DomainType: 'DOMAIN_LAND', Experience: 20 },
    ]);
    db.close();
  });

  it('Factory: 2 Coal replaces 1', () => {
    const b = building('Steam Mill', 'BUILDING_FACTORY');
    b.lists = { Building_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_COAL', Cost: 2 }] } };
    const db = runOnRealDb(projectOf(b), BUILDING_TABLES);
    expect(rows(db, 'SELECT ResourceType, Cost FROM Building_ResourceQuantityRequirements WHERE BuildingType = ?', typeOf(b))).toEqual([{ ResourceType: 'RESOURCE_COAL', Cost: 2 }]);
    db.close();
  });

  it('a building with every new box set, a national wonder with a quote, validates and runs cleanly', () => {
    const b = building('Everything Hall', 'BUILDING_MARKET');
    b.lists = {
      Building_YieldModifiers: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 10 }] },
      Building_YieldChangesPerPop: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 25 }] },
      Building_FeatureYieldChanges: { added: [{ FeatureType: 'FEATURE_FOREST', YieldType: 'YIELD_PRODUCTION', Yield: 1 }] },
      Building_SeaResourceYieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] },
      Building_DomainFreeExperiences: { added: [{ DomainType: 'DOMAIN_AIR', Experience: 10 }] },
      Building_DomainProductionModifiers: { added: [{ DomainType: 'DOMAIN_SEA', Modifier: 20 }] },
      Building_UnitCombatProductionModifiers: { added: [{ UnitCombatType: 'UNITCOMBAT_ARCHER', Modifier: 15 }] },
      Building_PrereqBuildingClasses: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET', NumBuildingNeeded: -1 }] },
      Building_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 1 }] },
    };
    b.ext.availability = { mode: 'national' };
    b.texts = withText(b.texts, 'Quote', 'A quote.');
    const p = projectOf(b);
    expect(validateProject(p).filter((i) => i.componentId === b.id && i.severity === 'error')).toEqual([]);
    const mod = generateMod(p);
    expect(mod.explain.find((e) => e.title.includes('Everything Hall'))!.details).toContain('Its words: Wonder quote “A quote.”');
    expect(mod.files.some((f) => typeof f.content === 'string' && f.content.includes('A quote.'))).toBe(true);
    const db = runOnRealDb(p, BUILDING_TABLES);
    const count = (t: string) => Number(rows(db, `SELECT COUNT(*) AS n FROM ${t} WHERE BuildingType = ?`, typeOf(b))[0]!.n);
    for (const t of Object.keys(b.lists)) expect(count(t), t).toBeGreaterThan(0);
    expect(String(rows(db, 'SELECT Quote FROM Buildings WHERE Type = ?', typeOf(b))[0]!.Quote)).toMatch(/^TXT_KEY_.*_QUOTE$/);
    db.close();
  });

  it('a blank quote keeps the quote of the wonder it is based on', () => {
    const b = building('Stones Two', 'BUILDING_STONEHENGE');
    const db = runOnRealDb(projectOf(b), BUILDING_TABLES);
    expect(rows(db, 'SELECT Quote FROM Buildings WHERE Type = ?', typeOf(b))).toEqual(rows(db, "SELECT Quote FROM Buildings WHERE Type = 'BUILDING_STONEHENGE'"));
    db.close();
  });
});

describe('specialist warning', () => {
  it('is not given for the Pyramids pattern: a kind, 0 slots and Great Person points', () => {
    const b = building('Pyramid Two', 'BUILDING_PYRAMID');
    b.columns = { ...b.columns, SpecialistType: 'SPECIALIST_ENGINEER' };
    b.columns = { ...b.columns, SpecialistCount: 0 };
    expect(validateProject(projectOf(b)).filter((i) => i.componentId === b.id && i.field === 'SpecialistCount')).toEqual([]);
    const own = building('Points Only', 'BUILDING_MONUMENT');
    own.columns = { ...own.columns, SpecialistType: 'SPECIALIST_SCIENTIST' };
    own.columns = { ...own.columns, GreatPeopleRateChange: 2 };
    expect(validateProject(projectOf(own)).filter((i) => i.componentId === own.id && i.field === 'SpecialistCount')).toEqual([]);
  });

  it('is still given for a kind with neither slots nor points', () => {
    const b = building('Empty Hall', 'BUILDING_MONUMENT');
    b.columns = { ...b.columns, SpecialistType: 'SPECIALIST_SCIENTIST' };
    expect(validateProject(projectOf(b)).find((i) => i.componentId === b.id && i.field === 'SpecialistCount')?.message).toMatch(/0 slots and no Great Person points/);
  });
});

describe('a building only given free', () => {
  // The city screen lists a building only when its Great Work count is 0 (CityView.lua), so -1 hides it.
  const countOf = (b: BuildingComponent) => {
    const db = runOnRealDb(projectOf(b), BUILDING_TABLES);
    const [row] = rows(db, 'SELECT GreatWorkCount, Cost FROM Buildings WHERE Type = ?', typeOf(b));
    db.close();
    return row!;
  };
  it('is hidden from the city screen list (Great Work count -1)', () => {
    const b = building('Counting Room', 'BUILDING_MONUMENT');
    b.ext.availability = { mode: 'freeOnly' };
    expect(countOf(b)).toEqual({ GreatWorkCount: -1, Cost: -1 });
  });
  it('keeps the Great Work slots it holds, its own or its base’s', () => {
    const own = building('Hidden Gallery', 'BUILDING_MONUMENT');
    own.ext.availability = { mode: 'freeOnly' };
    own.columns = { ...own.columns, GreatWorkSlotType: 'GREAT_WORK_SLOT_ART_ARTIFACT' };
    own.columns = { ...own.columns, GreatWorkCount: 2 };
    expect(countOf(own).GreatWorkCount).toBe(2);
    const based = building('Free Museum', 'BUILDING_MUSEUM');
    based.ext.availability = { mode: 'freeOnly' };
    expect(countOf(based).GreatWorkCount).toBe(2);
  });
  it('is unchanged when everyone can build it', () => {
    const b = building('Town Hall', 'BUILDING_MONUMENT');
    b.ext.availability = { mode: 'everyone' };
    expect(countOf(b).GreatWorkCount).toBe(0);
  });
});
