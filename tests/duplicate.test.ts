import { describe, expect, it } from 'vitest';
import { duplicateComponent, newCivilization, newProject, newUnit } from '../src/core/factory';
import { freezeDatabaseIds } from '../src/core/migrate';
import { analyzeProject } from '../src/core/analyze';
import { componentTypeName, leaderTypeName, traitTypeName } from '../src/core/ids';

describe('duplicateComponent', () => {
  it('gives a frozen unit a new id, name and database identity', () => {
    const project = newProject('Dup', 'A');
    project.components.push(newUnit('Wave Rider'));
    const frozen = freezeDatabaseIds(project);
    const original = frozen.components[0]!;
    const copy = duplicateComponent(original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe('Wave Rider copy');
    expect('dbName' in copy).toBe(false);
    frozen.components.push(copy);
    const again = freezeDatabaseIds(frozen);
    const types = again.components.map((c) => componentTypeName('unit', c));
    expect(new Set(types).size).toBe(2); // UNIT_WAVE_RIDER and UNIT_WAVE_RIDER_COPY
  });

  it('gives a copied civilization its own civ, leader and trait Types, and changes nothing in the original', () => {
    const project = newProject('Dup', 'A');
    const civ = newCivilization('Atlantis');
    civ.ext.leader.name = 'Queen Keto';
    civ.ext.ability = { ...civ.ext.ability, name: 'Children of the Sea' };
    project.components.push(civ);
    const frozen = freezeDatabaseIds(project);
    const before = JSON.stringify(frozen.components[0]);
    const copy = duplicateComponent(frozen.components[0]!);
    expect(JSON.stringify(frozen.components[0])).toBe(before);
    frozen.components.push(copy);
    const again = freezeDatabaseIds(frozen);
    const [a, b] = again.components as [typeof civ, typeof civ];
    expect(componentTypeName('civilization', a)).not.toBe(componentTypeName('civilization', b));
    expect(leaderTypeName(a)).not.toBe(leaderTypeName(b));
    expect(traitTypeName(a)).not.toBe(traitTypeName(b));
    // And the project with both still generates.
    expect(() => analyzeProject(again)).not.toThrow();
  });
});
