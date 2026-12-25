/**
 * A building's free units, prerequisite buildings and free building, a
 * civilization ability's free unit and free building, and an improvement's
 * builder units may name this project's own units and buildings, not only base
 * game ones. The generator writes them without depending on file order
 * (generate/projectRefs.ts); validation must accept them, and still refuse a
 * Type that exists nowhere.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newUnit } from '../src/core/factory';
import { freezeDatabaseIds } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { componentTypeName } from '../src/core/ids';
import { freeUnitsEdit, namesEdit, neededEdit } from './support/lists';
import { isNew } from '../src/core/types';

function setUp() {
  const project = newProject('Refs', 'Tester');
  const scout = newUnit('Reef Scout');
  const hall = newBuilding('Tide Hall');
  const shrine = newBuilding('Kelp Shrine');
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', Array.from({ length: 12 }, (_, i) => `City ${i + 1}`)) };
  const imp = newImprovement('Kelp Bed');
  project.components.push(scout, hall, shrine, civ, imp);
  const frozen = freezeDatabaseIds(project);
  const type = (kind: 'unit' | 'building', name: string) =>
    componentTypeName(kind, frozen.components.find((c) => c.name === name)! as never, frozen.properties.typePrefix);
  return { frozen, scoutType: type('unit', 'Reef Scout'), hallType: type('building', 'Tide Hall') };
}

const errorsAbout = (project: ReturnType<typeof setUp>['frozen'], pattern: RegExp) =>
  validateProject(project).filter((i) => i.severity === 'error' && pattern.test(i.message)).map((i) => i.message);

describe("references to this project's own units and buildings", () => {
  it('accepts them everywhere the generator supports them', () => {
    const { frozen, scoutType, hallType } = setUp();
    for (const c of frozen.components) {
      if (isNew(c, 'building') && c.name === 'Kelp Shrine') {
        c.lists = { ...c.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: scoutType, count: 1 }]) };
        c.lists = { ...c.lists, Building_ClassesNeededInCity: neededEdit([hallType.replace(/^BUILDING_/, 'BUILDINGCLASS_')]) };
        c.columns = { ...c.columns, FreeBuilding: hallType.replace(/^BUILDING_/, 'BUILDINGCLASS_') };
      }
      if (isNew(c, 'civilization')) {
        c.ext.ability = { ...c.ext.ability, columns: { ...c.ext.ability.columns, FreeUnit: scoutType.replace(/^UNIT_/, 'UNITCLASS_'), FreeUnitPrereqTech: 'TECH_SAILING', FreeBuilding: hallType } };
      }
      if (isNew(c, 'improvement')) c.ext.builderUnits = [scoutType];
    }
    expect(errorsAbout(frozen, /neither a base-game|not in the game|not a unit in the game/)).toEqual([]);
  });

  it('still refuses a Type that is neither in the game nor in the project', () => {
    const { frozen } = setUp();
    for (const c of frozen.components) {
      if (isNew(c, 'building') && c.name === 'Kelp Shrine') {
        c.lists = { ...c.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_NOWHERE', count: 1 }]) };
        c.lists = { ...c.lists, Building_ClassesNeededInCity: neededEdit(['BUILDING_NOWHERE']) };
      }
      if (isNew(c, 'improvement')) c.ext.builderUnits = ['UNIT_NOWHERE'];
    }
    expect(errorsAbout(frozen, /UNIT_NOWHERE|BUILDING_NOWHERE/)).toHaveLength(3);
  });
});
