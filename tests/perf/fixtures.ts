/**
 * Deterministic, export-clean projects for the performance benchmarks. Scaled by
 * component count so the same workload can be measured small/medium/large.
 */

import { newProject, newBuilding, newTechnology, newCivilization } from '../../src/core/factory';
import type { ModProject } from '../../src/core/types';
import { keyedYieldEdit, namesEdit } from '../support/lists';

/**
 * A project with `componentCount` components (a civilization plus an even mix of
 * buildings with worked-resource yields and technologies). Every component is
 * valid, so `buildMod` runs without throwing.
 */
export function makeBenchProject(componentCount: number): ModProject {
  const project = newProject('Benchmark', 'Bench');
  const civ = newCivilization('Benchland');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Benchopolis']) };
  project.components.push(civ);

  for (let i = 0; i < componentCount; i++) {
    if (i % 2 === 0) {
      const b = newBuilding(`Building ${i}`);
      b.lists = { ...b.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
      project.components.push(b);
    } else {
      project.components.push(newTechnology(`Tech ${i}`));
    }
  }
  return project;
}
