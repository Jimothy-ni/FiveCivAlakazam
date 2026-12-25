import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { groupGeneration } from '../src/core/preview';
import { newProject, newCivilization, newBuilding, newTweak } from '../src/core/factory';
import { keyedYieldEdit, namesEdit } from './support/lists';

function sample() {
  const project = newProject('Preview Mod', 'T');
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
  const building = newBuilding('Grand Aquarium');
  building.ext.availability = { mode: 'wonder' };
  building.lists = { ...building.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
  const tweak = newTweak('Stronger Warriors');
  project.components.push(civ, building, tweak);
  return { project, civ, building, tweak };
}

describe('preview grouping', () => {
  it('groups generated output by component, with files attributed to their owner', () => {
    const { project, civ, building, tweak } = sample();
    const groups = groupGeneration(project, generateMod(project));

    expect(groups.components.map((g) => g.id)).toEqual([civ.id, building.id, tweak.id]);

    const civGroup = groups.components.find((g) => g.id === civ.id)!;
    expect(civGroup.title).toContain('Atlantis');
    expect(civGroup.details.length).toBeGreaterThan(0);
    // The civ's own XML and art SQL are attributed to it; shared text is not.
    expect(civGroup.files.map((f) => f.path)).toContain('XML/Civ_Atlantis.xml');
    expect(civGroup.files.map((f) => f.path)).toContain('SQL/Civ_Atlantis_Art.sql');
    expect(civGroup.files.map((f) => f.path)).not.toContain('XML/GameText.xml');

    const buildingGroup = groups.components.find((g) => g.id === building.id)!;
    expect(buildingGroup.files.map((f) => f.path)).toEqual(['SQL/Building_Grand_Aquarium.sql']);
  });

  it('surfaces the registry methods a component uses, with row count', () => {
    const { project, building, civ } = sample();
    const groups = groupGeneration(project, generateMod(project));

    const buildingGroup = groups.components.find((g) => g.id === building.id)!;
    const method = buildingGroup.methods.find((m) => m.label === 'Yield from each worked resource');
    expect(method).toEqual({ label: 'Yield from each worked resource', script: false, rows: 1 });

    // The whole catalogue is surfaced now, so a civilization shows its authoring
    // methods (not just the three keyed-yield ones it never had).
    const civMethods = groups.components.find((g) => g.id === civ.id)!.methods.map((m) => m.label);
    expect(civMethods).toContain('A new civilization');
    // Always-on infrastructure (localisation) is filtered out of the chips.
    expect(civMethods).not.toContain('Names and text (every language)');
  });

  it('collects shared, unattributed files separately', () => {
    const { project } = sample();
    const groups = groupGeneration(project, generateMod(project));
    const shared = groups.sharedFiles.map((f) => f.path);
    expect(shared).toContain('XML/GameText.xml');
    expect(shared.every((p) => !p.startsWith('SQL/Building_'))).toBe(true);
  });
});
