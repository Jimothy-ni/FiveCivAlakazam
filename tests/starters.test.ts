import { civilizationStarter } from './support/starter';
import { describe, expect, it } from 'vitest';
import { newWonder, newProject } from '../src/core/factory';
import { validateProject, hasErrors } from '../src/core/validate';
import { uniquesForCivilization } from '../src/core/relationships';
import { generateMod } from '../src/core/generate';
import { runSqlDryRun } from './support/sqlFixture';
import { kindOf } from '../src/core/types';

describe('quick-start scaffolds', () => {
  it('civilizationStarter links a unique unit and building to the civ and exports clean', () => {
    const [civ, unit, building] = civilizationStarter('Atlantis');
    expect(kindOf(civ)).toBe('civilization');
    expect(unit.ext.availability).toEqual({ mode: 'unique', civilizationComponentId: civ.id });
    expect(building.ext.availability).toEqual({ mode: 'unique', civilizationComponentId: civ.id });

    const project = newProject('M', 'A');
    project.components.push(civ, unit, building);
    // The civ's uniques are derived from the children's availability, not stored.
    expect(uniquesForCivilization(project, civ.id).map((c) => c.id)).toEqual([unit.id, building.id]);
    expect(hasErrors(validateProject(project))).toBe(false);
  });

  it('newWonder is a building capped at one in the world', () => {
    const w = newWonder('Sky Garden');
    expect(kindOf(w)).toBe('building');
    expect(w.ext.availability).toEqual({ mode: 'wonder' });

    // The cap is the generated class row's MaxGlobalInstances = 1, and it runs.
    const project = newProject('M', 'A');
    project.components.push(w);
    const sql = generateMod(project).files.filter((f) => f.path.endsWith('.sql'));
    // The new class is copied from the source building's class row, so seed that too.
    const db = runSqlDryRun(sql, {
      Buildings: [{ ID: 1, Type: w.row.new, BuildingClass: 'BUILDINGCLASS_BASE' }],
      BuildingClasses: [{ ID: 1, Type: 'BUILDINGCLASS_BASE', DefaultBuilding: w.row.new, MaxGlobalInstances: -1 }],
    });
    const row = db.prepare('SELECT MaxGlobalInstances AS n FROM BuildingClasses WHERE Type = ?').get('BUILDINGCLASS_SKY_GARDEN') as { n: number } | undefined;
    expect(row?.n).toBe(1);
    db.close();
  });
});
