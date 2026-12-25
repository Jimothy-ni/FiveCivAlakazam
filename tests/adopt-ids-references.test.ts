/**
 * A rename while the first export runs. The rename moved Store's required resource from Twilight to
 * Moonlight; then taking the export's frozen identities fixed the resource as RESOURCE_TWILIGHT and left Store
 * naming RESOURCE_MOONLIGHT, a missing resource. Taking the identities now moves the references in the same step,
 * and keeps the names typed since.
 */

import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newResource } from '../src/core/factory';
import { freezeDatabaseIds } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { reducer, type AppState } from '../src/renderer/src/state';
import type { BuildingComponent, CivilizationComponent, ModComponent, ModProject } from '../src/core/types';

const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error');

function opened(...components: ModComponent[]) {
  const p = newProject('Demo', 'Tester');
  p.components.push(...components);
  const s = reducer({ session: 0 } as AppState, { type: 'loadProject', project: p, projectDir: 'demo' });
  return { p, s };
}

describe('identities an export froze are taken with the references that follow them', () => {
  it('a resource renamed while its first export ran keeps the building that requires it valid', () => {
    const resource = newResource('Twilight');
    const store = newBuilding('Store') as BuildingComponent;
    store.lists = { Building_LocalResourceAnds: { added: [{ ResourceType: 'RESOURCE_TWILIGHT' }] } } as BuildingComponent['lists'];
    const { p, s: start } = opened(resource, store);
    const frozen = freezeDatabaseIds(p);
    let s = reducer(start, { type: 'updateComponent', id: resource.id, patch: { name: 'Moonlight' } });
    expect(errors(s.project!)).toEqual([]);
    s = reducer(s, { type: 'adoptFrozenIds', exported: frozen, session: s.session });
    expect(errors(s.project!)).toEqual([]);
    const after = s.project!.components;
    expect(after[0]!.dbName).toBe('TWILIGHT');
    // The latest name stays on screen; the reference is the shipped Type.
    expect(after[0]!.name).toBe('Moonlight');
    expect(JSON.stringify((after[1] as BuildingComponent).lists)).toContain('RESOURCE_TWILIGHT');
  });

  it('two resources that swapped names while the export ran each keep their own building', () => {
    const [a, b] = [newResource('Twilight'), newResource('Moonlight')];
    const needs = (name: string, type: string) => ({ ...newBuilding(name), lists: { Building_LocalResourceAnds: { added: [{ ResourceType: type }] } } }) as BuildingComponent;
    const { p, s: start } = opened(a, b, needs('Dusk Hall', 'RESOURCE_TWILIGHT'), needs('Moon Hall', 'RESOURCE_MOONLIGHT'));
    const frozen = freezeDatabaseIds(p);
    let s = start;
    for (const [id, name] of [[a.id, 'Spare'], [b.id, 'Twilight'], [a.id, 'Moonlight']] as const) s = reducer(s, { type: 'updateComponent', id, patch: { name } });
    s = reducer(s, { type: 'adoptFrozenIds', exported: frozen, session: s.session });
    const c = s.project!.components;
    expect(c.slice(0, 2).map((x) => x.dbName)).toEqual(['TWILIGHT', 'MOONLIGHT']);
    expect(JSON.stringify(c[2]!.lists)).toContain('RESOURCE_TWILIGHT');
    expect(JSON.stringify(c[3]!.lists)).toContain('RESOURCE_MOONLIGHT');
  });

  it('a leader and a unique ability renamed during the export stay consistent', () => {
    const civ = newCivilization('Atlantis') as CivilizationComponent;
    const { p, s: start } = opened(civ);
    const frozen = freezeDatabaseIds(p);
    const before = frozen.components[0] as CivilizationComponent;
    let s = reducer(start, {
      type: 'updateComponent',
      id: civ.id,
      patch: { ext: { ...civ.ext, leader: { ...civ.ext.leader, name: 'Queen Renamed' }, ability: { ...civ.ext.ability, name: 'Renamed Ability' } } },
    });
    const was = errors(s.project!).map((i) => i.message);
    s = reducer(s, { type: 'adoptFrozenIds', exported: frozen, session: s.session });
    const now = s.project!.components[0] as CivilizationComponent;
    expect(now.ext.leader.dbName).toBe(before.ext.leader.dbName);
    expect(now.ext.ability.dbName).toBe(before.ext.ability.dbName);
    expect(now.ext.leader.name).toBe('Queen Renamed');
    // Taking the identities adds no problem (a new civilization still needs its city names, as before).
    expect(errors(s.project!).map((i) => i.message)).toEqual(was);
  });
});
