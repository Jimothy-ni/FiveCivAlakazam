import { describe, expect, it } from 'vitest';
import {
  BUILDING_KEYED_YIELD_METHODS,
  METHOD_CATEGORY_LABELS,
  methodRowCount,
} from '../src/core/methods';
import { newBuilding } from '../src/core/factory';
import { keyedYieldEdit } from './support/lists';

describe('method registry', () => {
  it('every method is well-formed and uniquely identified', () => {
    const ids = new Set<string>();
    for (const m of BUILDING_KEYED_YIELD_METHODS) {
      expect(m.id).toMatch(/^[a-z]+\.[a-z_]+$/);
      expect(ids.has(m.id)).toBe(false);
      ids.add(m.id);
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.componentKinds.length).toBeGreaterThan(0);
      // category is classified against the shared vocabulary.
      expect(METHOD_CATEGORY_LABELS[m.category]).toBeDefined();
      expect(['resources', 'terrains', 'specialists']).toContain(m.keyRef);
      expect(m.limitations.length).toBeGreaterThan(0);
    }
  });

  it('classifies its effects as yield modifiers', () => {
    for (const m of BUILDING_KEYED_YIELD_METHODS) {
      expect(m.category).toBe('yieldModifier');
      expect(METHOD_CATEGORY_LABELS[m.category]).toBe('Food, production, gold, science, culture and faith');
    }
  });

});

describe('keyed-yield methods since format 8', () => {
  // A building's rows of them are lists of its childRows, written, checked and worded as every list is
  // (tests/child-rows.test.ts); the method counts them for the catalogue.
  it('counts the rows a building adds or removes in the method\'s list', () => {
    const resourceMethod = BUILDING_KEYED_YIELD_METHODS.find((m) => m.id === 'building.resource_yield_changes')!;
    const building = newBuilding('Grand Aquarium');
    expect(methodRowCount(resourceMethod, building)).toBe(0);
    building.lists = {
      Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [
        { resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 },
        { resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_GOLD', amount: 0 },
      ]),
    };
    expect(methodRowCount(resourceMethod, building)).toBe(2);
  });
});
