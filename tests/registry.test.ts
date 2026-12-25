import { describe, expect, it } from 'vitest';
import { COMPONENT_DEFS, COMPONENT_KINDS, generateComponent, validateComponent } from '../src/core/registry';
import { newProject } from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { newTextRegistry, type Ctx } from '../src/core/generate/shared';
import type { ComponentKind, ModProject } from '../src/core/types';
import { kindOf } from '../src/core/types';

// The registry's mapped type already forces an entry per kind at compile time;
// this list documents the contract (and its order) for the runtime checks.
const ALL_KINDS: ComponentKind[] = [
  'civilization',
  'unit',
  'building',
  'improvement',
  'resource',
  'technology',
  'era',
  'promotion',
  'policy',
  'belief',
  'gameSpeed',
  'handicap',
  'project',
  'cityState',
  'greatWork',
  'religion',
  'process',
  'concept',
  'unitCombat',
  'goodyHut',
  'victory',
  'victoryAward',
  'resolution',
  'leagueSession',
  'leagueName',
  'leagueProject',
  'leagueReward',
  'aiLeaning',
  'flavor',
  'otherModList',
  'tweak',
];

function emptyCtx(project: ModProject): Ctx {
  return {
    project,
    prefix: '',
    text: newTextRegistry(),
    atlasTables: { name: 'IconTextureAtlases', rows: [] },
    iconJobs: [],
    imageJobs: [],
    audioJobs: [],
    keptSoundscapes: [],
    warnings: [],
    explain: [],
  };
}

describe('component registry', () => {
  it('registers every component kind, in UI order', () => {
    expect(COMPONENT_KINDS).toEqual(ALL_KINDS);
    expect(Object.keys(COMPONENT_DEFS)).toEqual(ALL_KINDS);
  });

  it('each entry is keyed by its own kind and wired with the four pieces', () => {
    for (const kind of COMPONENT_KINDS) {
      const def = COMPONENT_DEFS[kind];
      expect(def.kind).toBe(kind);
      expect(def.label.length).toBeGreaterThan(0);
      expect(typeof def.create).toBe('function');
      expect(typeof def.validate).toBe('function');
      expect(typeof def.generate).toBe('function');
    }
  });

  it('create() produces a component of the matching kind', () => {
    for (const kind of COMPONENT_KINDS) {
      expect(kindOf(COMPONENT_DEFS[kind].create())).toBe(kind);
    }
  });

  it('every kind saves and loads: the loader knows each one, and gives back what was saved', () => {
    for (const kind of COMPONENT_KINDS) {
      const project = newProject('Coverage', 'Tester');
      project.components.push(COMPONENT_DEFS[kind].create());
      expect(loadProject(JSON.parse(JSON.stringify(project))), kind).toEqual(JSON.parse(JSON.stringify(project)));
    }
  });

  it('every default component validates and generates through the registry dispatch', () => {
    for (const kind of COMPONENT_KINDS) {
      const project = newProject('Coverage', 'Tester');
      const component = COMPONENT_DEFS[kind].create();
      project.components.push(component);

      // Dispatch helpers must run for every kind without throwing.
      expect(() => validateComponent({ issues: [], prefix: '', assetIds: new Set(), knownTech: () => true, projectItemByType: new Map(), projectEraTypes: new Set(), checkPackage: () => undefined }, component)).not.toThrow();
      expect(Array.isArray(generateComponent(emptyCtx(project), component))).toBe(true);

      // And the whole project still validates (issues, not exceptions) and builds.
      expect(Array.isArray(validateProject(project))).toBe(true);
      expect(() => generateMod(project)).not.toThrow();
    }
  });
});
