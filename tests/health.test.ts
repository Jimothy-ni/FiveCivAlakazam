import { describe, expect, it } from 'vitest';
import { projectHealth } from '../src/core/health';
import { generateMod } from '../src/core/generate';
import { newProject, newCivilization, newBuilding, newTechnology, newUnit } from '../src/core/factory';
import { keyedYieldEdit, namesEdit, pickEdit } from './support/lists';

describe('project health', () => {
  it('summarises an empty project as export-ready with nothing in it', () => {
    const h = projectHealth(newProject('Empty', 'A'));
    expect(h.components).toBe(0);
    expect(h.byKind).toEqual([]);
    expect(h.errors).toBe(0);
    expect(h.exportReady).toBe(true);
  });

  it('counts components by kind, types created, and methods used', () => {
    const project = newProject('Mod', 'A');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    const b = newBuilding('Grand Aquarium');
    b.ext.availability = { mode: 'wonder' };
    b.lists = { ...b.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
    project.components.push(civ, b);

    const h = projectHealth(project);
    expect(h.components).toBe(2);
    expect(h.byKind).toEqual([
      { kind: 'civilization', label: 'Civilization', count: 1 },
      { kind: 'building', label: 'Building', count: 1 },
    ]);
    expect(h.databaseTypesCreated).toBeGreaterThanOrEqual(2);
    expect(h.methodsUsed.some((m) => m.id === 'building.resource_yield_changes' && m.rows === 1)).toBe(true);
    expect(h.exportReady).toBe(true);
  });

  it('includes generator warnings (not just validation) in the total', () => {
    const project = newProject('M', 'A');
    const tech = newTechnology('Floaty'); // no prereqs -> generator warns it floats
    tech.lists = { ...tech.lists, Technology_PrereqTechs: pickEdit('PrereqTech', []) };
    project.components.push(tech);

    const warnings = generateMod(project).warnings;
    expect(warnings.length).toBeGreaterThan(0);
    // Without the generator warnings the dashboard would under-report.
    expect(projectHealth(project).warnings).toBeLessThan(projectHealth(project, warnings).warnings);
    expect(projectHealth(project, warnings).warnings).toBeGreaterThanOrEqual(warnings.length);
  });

  it('reports errors and blocks export readiness', () => {
    const project = newProject('Mod', 'A');
    const unit = newUnit('Lonely');
    unit.ext.availability = { mode: 'unique', civilizationComponentId: null }; // error: no civ
    project.components.push(unit);

    const h = projectHealth(project);
    expect(h.errors).toBeGreaterThan(0);
    expect(h.exportReady).toBe(false);
  });
});
