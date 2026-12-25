/**
 * The descriptive method catalogue: every generated effect is a first-class
 * record with a usage detector, the audit manifest reports all of them, and
 * docs/methods.md is generated from the catalogue (so it can't drift).
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  METHOD_CATALOG,
  METHOD_MECHANISM_LABELS,
  catalogMethodsUsed,
  componentMethodsUsed,
  renderCatalogDocs,
} from '../src/core/methodCatalog';
import { METHOD_CATEGORY_LABELS } from '../src/core/methods';
import {
  newProject,
  newCivilization,
  newUnit,
  newBuilding,
  newImprovement,
  newResource,
  newTechnology,
  newEra,
  newPromotion,
  newPolicy,
  newBelief,
  newGameSpeed,
  newHandicap,
  newGameProject,
  newCityState,
  newTweak,
} from '../src/core/factory';
import type { ComponentKind, ModComponent } from '../src/core/types';
import { keyedYieldEdit, namesEdit, yieldEdit } from './support/lists';
import { kindOf } from '../src/core/types';
import { withChangeHelp, withChangeName } from './support/changeTexts';

const DOC_PATH = join(__dirname, '../docs/methods.md');

const ALL_KINDS: ComponentKind[] = [
  'civilization', 'unit', 'building', 'improvement', 'resource', 'technology', 'era',
  'promotion', 'policy', 'belief', 'gameSpeed', 'handicap', 'project', 'cityState', 'tweak',
];

function oneOfEachKind(): ModComponent[] {
  return [
    newCivilization('Atlantis'),
    newUnit('Wave Rider'),
    newBuilding('Grand Aquarium'),
    newImprovement('Kelp Farm'),
    newResource('Orichalcum'),
    newTechnology('Hydrodynamics'),
    newEra('Mythic Era'),
    newPromotion('Sea Legs'),
    newPolicy('Thalassocracy'),
    newBelief('Tide Callers'),
    newGameSpeed('Tidal'),
    newHandicap('Abyssal'),
    newGameProject('Deep Dive'),
    newCityState('Coral Port'),
    newTweak('Cheaper Warriors'),
  ];
}

describe('method catalogue shape', () => {
  it('every method is well-formed and uniquely identified', () => {
    const ids = new Set<string>();
    for (const m of METHOD_CATALOG) {
      expect(m.id, m.id).toMatch(/^[a-z]+\.[a-z_]+$/);
      expect(ids.has(m.id), `duplicate id ${m.id}`).toBe(false);
      ids.add(m.id);
      expect(m.label.length, m.id).toBeGreaterThan(0);
      expect(m.summary.length, m.id).toBeGreaterThan(0);
      expect(m.limitations.length, m.id).toBeGreaterThan(0);
      expect(METHOD_CATEGORY_LABELS[m.category], m.id).toBeDefined();
      expect(METHOD_MECHANISM_LABELS[m.mechanism], m.id).toBeDefined();
      // A method is either component-scoped (declares kinds) or project-scoped
      // (declares detectProject) — never neither.
      expect(m.componentKinds.length > 0 || typeof m.detectProject === 'function', m.id).toBe(true);
    }
  });

  it('covers every component kind with at least one method', () => {
    for (const kind of ALL_KINDS) {
      expect(METHOD_CATALOG.some((m) => m.componentKinds.includes(kind)), kind).toBe(true);
    }
  });

  it('every detector runs without throwing for a fresh component of every kind', () => {
    const components = oneOfEachKind();
    for (const m of METHOD_CATALOG) {
      for (const c of components) {
        const n = m.detect(c);
        expect(Number.isFinite(n) && n >= 0, `${m.id} on ${kindOf(c)}`).toBe(true);
      }
    }
  });
});

describe('catalogMethodsUsed', () => {
  it('reports the methods a full civilization project actually uses', () => {
    const project = newProject('Rise of Atlantis', 'Tester');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    const unit = newUnit('Wave Rider');
    unit.row = { ...unit.row, new: 'UNIT_TRIREME' };
    unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    const building = newBuilding('Grand Aquarium');
    building.row = { ...building.row, new: 'BUILDING_HARBOR' };
    building.ext.availability = { mode: 'wonder' };
    building.lists = { ...building.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 3 }) };
    building.lists = { ...building.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_FISH', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
    const tech = newTechnology('Hydrodynamics');
    project.components.push(civ, unit, building, tech);

    const ids = catalogMethodsUsed(project).map((m) => m.id);
    // A representative spread across families:
    expect(ids).toEqual(expect.arrayContaining([
      'civ.civilization', 'civ.leader', 'civ.trait',
      'unit.clone', 'unit.unique_class',
      'building.clone', 'building.world_wonder', 'building.flat_yield', 'building.resource_yield_changes',
      'technology.new_tech',
      'common.localisation',
      'modinfo.activation', 'modinfo.expansion_dependencies', // BNW is required by default
    ]));
    // An unused effect is absent.
    expect(ids).not.toContain('building.terrain_yield_changes');

    // The keyed-yield label is preserved for the manifest.
    const resource = catalogMethodsUsed(project).find((m) => m.id === 'building.resource_yield_changes');
    expect(resource).toEqual({ id: 'building.resource_yield_changes', label: 'Yield from each worked resource', rows: 1 });
  });

  it('a tweak-only project reports the tweak method, not new-content ones', () => {
    const project = newProject('Rebalance', 'Tester');
    const tweak = newTweak('Stronger Warriors');
    tweak.area = 'unit';
    tweak.row = { existing: 'UNIT_WARRIOR' };
    tweak.columns = { Combat: 9 };
    project.components.push(tweak);

    const ids = catalogMethodsUsed(project).map((m) => m.id);
    expect(ids).toContain('tweak.update_row');
    expect(ids).not.toContain('building.clone');
    expect(ids).not.toContain('civ.civilization');
  });

  it('a change counts the columns of its row it sets, and names its real table', () => {
    const tweak = newTweak('Stronger Warriors');
    tweak.area = 'unit';
    tweak.row = { existing: 'UNIT_WARRIOR' };
    const rows = (c: ModComponent) => componentMethodsUsed(c).find((m) => m.id === 'tweak.update_row')?.rows ?? 0;
    // Nothing set: no UPDATE, so no use of the method.
    expect(rows(tweak)).toBe(0);
    tweak.columns = { Combat: 9, Moves: 3, Cost: '' };
    expect(rows(tweak)).toBe(2);
    tweak.texts = withChangeName(tweak, 'Brave');
    tweak.texts = withChangeHelp(tweak, 'Braver.');
    expect(rows(tweak)).toBe(4);
    expect(METHOD_CATALOG.find((x) => x.id === 'tweak.update_row')!.tables).toEqual(expect.arrayContaining(['Units', 'Buildings', 'Traits', 'Leaders', 'Defines']));
    expect(METHOD_CATALOG.find((x) => x.id === 'tweak.update_row')!.tables.some((t) => t.startsWith('('))).toBe(false);
    // A rule change: one Defines row per rule.
    const rules = newTweak('Rules');
    rules.area = 'defines';
    rules.row = { existing: '' };
    rules.columns = { MIN_CITY_RANGE: 2 };
    expect(rows(rules)).toBe(1);
  });

  it('a new item’s other columns name the tables they are written to', () => {
    const m = METHOD_CATALOG.find((x) => x.id === 'common.extra_columns')!;
    expect(m.tables).toEqual(['Civilizations', 'Units', 'Buildings', 'Improvements', 'Resources', 'Technologies', 'Eras']);
    // A cloned row's columns are its changes (cloned.changes); its extra columns are never written.
    expect(m.componentKinds).not.toContain('promotion');
  });

  it('omits expansion-dependency method when no expansion is required', () => {
    const project = newProject('Vanilla', 'Tester');
    // Automatic always requires Brave New World (the app writes its tables): only turned off is nothing required.
    project.properties.packages = { braveNewWorld: 'dontRequire' };
    const ids = catalogMethodsUsed(project).map((m) => m.id);
    expect(ids).not.toContain('modinfo.expansion_dependencies');
    expect(ids).toContain('modinfo.activation');
  });
});

describe('componentMethodsUsed (per-component, for the preview)', () => {
  it('returns the effects one component uses and excludes always-on infrastructure', () => {
    const building = newBuilding('Grand Aquarium');
    building.row = { ...building.row, new: 'BUILDING_HARBOR' };
    building.lists = { ...building.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 3 }) };
    const ids = componentMethodsUsed(building).map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(['building.clone', 'building.flat_yield']));
    // Localisation is infrastructure — present in the manifest, not in the chips.
    expect(ids).not.toContain('common.localisation');
    // Unused effects are absent.
    expect(ids).not.toContain('building.sea_plot_yield');
  });

  it('only offers a method to the kinds that declare it', () => {
    const civ = newCivilization('Atlantis');
    for (const m of componentMethodsUsed(civ)) {
      expect(METHOD_CATALOG.find((x) => x.id === m.id)!.componentKinds).toContain('civilization');
    }
  });
});

describe('generated method docs', () => {
  it('docs/methods.md matches the catalogue (run with UPDATE_DOCS=1 to refresh)', () => {
    const expected = renderCatalogDocs();
    if (process.env.UPDATE_DOCS) {
      writeFileSync(DOC_PATH, expected);
      return;
    }
    expect(readFileSync(DOC_PATH, 'utf8')).toBe(expected);
  });
});
