import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../src/core/analyze';
import { newBuilding, newProject, newResource, newTechnology, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { ownItemOfClass } from '../src/core/itemView';
import type { ModComponent, ModProject } from '../src/core/types';

/**
 * What one analysis (what the window does after an edit) reads of a mod of `count` items just added. Counted rather than
 * timed, so a busy machine cannot fail it: `items`, how often an item is read out of the project's list, and `insides`,
 * how often one is looked through, box by box. A check that does either for every item with every other makes the count
 * grow with the square of the mod, which is what made typing lag in a large one.
 */
function readsOf(count: number, name: (i: number) => string): { items: number; insides: number } {
  const project: ModProject = newProject('Large', 'x', { typePrefix: 'LG' });
  const reads = { items: 0, insides: 0 };
  const items = Array.from({ length: count }, (_, i): ModComponent => {
    const c: ModComponent = [newBuilding, newUnit, newTechnology, newResource][i % 4]!(name(i));
    c.texts = new Proxy(c.texts, { ownKeys: (texts) => (reads.insides++, Reflect.ownKeys(texts)) });
    return c;
  });
  project.components = new Proxy(items, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads.items++;
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  analyzeProject(project);
  return reads;
}

describe('a large project', () => {
  // Four times the items: four times the reads when each item is read a fixed number of times, sixteen when squared.
  it('is analysed with work that grows with its items, not with their square', () => {
    const [small, large] = [readsOf(250, (i) => `Part ${i}`), readsOf(1000, (i) => `Part ${i}`)];
    expect(large.insides / small.insides).toBeLessThan(4.5);
    // (A few checks still ask the list for one item by its name, which is quick: 7.7 times.)
    expect(large.items / small.items).toBeLessThan(8.2);
  });

  it('also when its items share a name, which is said of each', () => {
    const [small, large] = [readsOf(60, () => 'Part'), readsOf(240, () => 'Part')];
    expect(large.insides / small.insides).toBeLessThan(4.5);
    // (Each problem looks up the other item by its id: 11 times.)
    expect(large.items / small.items).toBeLessThan(14);
  });

  it('finds the item of a class without asking every item each time', () => {
    const units = (n: number) => {
      const components = Array.from({ length: n }, (_, i) => newUnit(`Unit ${i}`));
      let reads = 0;
      const project = { ...newProject('Large', 'x'), components: new Proxy(components, { get: (list, key, self) => (/^\d+$/.test(String(key)) && reads++, Reflect.get(list, key, self) as unknown) }) };
      const ctx = { project, prefix: '' };
      for (const c of components) expect(ownItemOfClass('unitClass', componentTypeName('unitClass', c), ctx)).toBe(c);
      expect(ownItemOfClass('buildingClass', componentTypeName('unitClass', components[0]!), ctx)).toBeUndefined();
      return reads;
    };
    expect(units(400) / units(100)).toBeLessThan(5);
  });
});
