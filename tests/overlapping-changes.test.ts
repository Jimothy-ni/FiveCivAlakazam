import { describe, expect, it } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import type { TweakComponent } from '../src/core/types';
import { validateProject } from '../src/core/validate';

function change(name: string, data: Partial<TweakComponent>): TweakComponent {
  return { ...newTweak(name), area: 'unit', row: { existing: 'UNIT_WARRIOR' }, ...data };
}

function issues(...changes: TweakComponent[]) {
  const p = newProject('Test changes', 'Modder');
  p.components.push(...changes);
  return validateProject(p);
}

const conflicts = (...changes: TweakComponent[]) => issues(...changes).filter((i) => i.message.includes('is written last and wins'));

describe('changes that overwrite one another', () => {
  it('identifies the final winner, even if three changes compete, and follows the new order', () => {
    const first = change('One', { columns: { Combat: 20 } });
    const second = change('Two', { columns: { Combat: 21 } });
    const third = change('Three', { columns: { Combat: 22 } });
    const warnings = conflicts(first, second, third);
    expect(warnings).toHaveLength(2);
    expect(warnings.map((w) => w.componentId).sort()).toEqual([first.id, second.id].sort());
    for (const warning of warnings) {
      expect(warning).toMatchObject({ severity: 'warning', field: 'Combat' });
      expect(warning.message).toContain('“Three” is written last');
    }
    expect(conflicts(third, first)[0]!.message).toContain('“One” is written last');
    expect(conflicts(first, change('Other', { columns: { Moves: 1 } }), change('Elsewhere', { columns: { Combat: 22 }, row: { existing: 'UNIT_SCOUT' } }))).toEqual([]);
  });

  it('says which list row is overwritten and leaves disjoint edits alone', () => {
    const first = change('First', { lists: { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_HORSE', Cost: 1 }, { ResourceType: 'RESOURCE_IRON', Cost: 1 }] } } });
    const second = change('Second', { lists: { Unit_ResourceQuantityRequirements: { removed: [{ ResourceType: 'RESOURCE_IRON' }] } } });
    const other = change('Other', { lists: { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_COAL', Cost: 2 }] } } });
    expect(conflicts(first, other)).toEqual([]);
    expect(conflicts(first, other, second)).toMatchObject([{ componentId: first.id, field: 'Unit_ResourceQuantityRequirements', row: 1 }]);
  });

  it('reports an icon once for both atlas and index (by the icon check, on the later change), and a conflicting name', () => {
    const first = change('First', { assets: { icon: 'a' }, texts: { Description: 'Footmen' } });
    const second = change('Second', { assets: { icon: 'b' }, texts: { Description: 'Spearmen' } });
    // Own icons are the icon check's (validateTweak), so this check names only the text.
    expect(conflicts(first, second).map((i) => i.field)).toEqual(['texts.Description']);
    const icon = issues(first, second).filter((i) => i.field === 'assets.icon' && i.severity === 'warning');
    expect(icon.map((i) => [i.componentId, /earlier change “First”/.test(i.message)])).toEqual([[second.id, true]]);
  });

  it('tracks global rules by name, even though these changes have no picked item', () => {
    const rule = (name: string, n: number) => change(name, { area: 'defines', row: { existing: '' }, columns: { MIN_CITY_RANGE: n } });
    expect(conflicts(rule('One', 5), rule('Two', 4))).toMatchObject([{ field: 'MIN_CITY_RANGE' }]);
  });
});

it('a custom row warning outside victory lists uses the second row as its Go to destination', () => {
  const road = change('Road', { area: 'route', row: { existing: 'ROUTE_ROAD' }, lists: { Route_TechMovementChanges: { added: [
    { TechType: 'TECH_MACHINERY', MovementChange: -5 },
    { TechType: 'TECH_WRITING', MovementChange: 0 },
  ] } } });
  expect(issues(road).find((i) => i.message.includes('a change of 0'))).toMatchObject({ field: 'Route_TechMovementChanges', row: 1 });
});

describe('only project changes can compete for a setting', () => {
  it('names the winning Scout change', () => {
    const p = newProject('Ordered', 'Test');
    const first = change('Scout strength', { row: { existing: 'UNIT_SCOUT' }, columns: { Combat: 10 } });
    const last = change('Stronger Scout', { row: first.row, columns: { Combat: 12 } });
    p.components.push(first, last);
    const problems = validateProject(p);
    expect(problems.filter(i => i.message.includes('wins'))).toMatchObject([
      { componentId: first.id, field: 'Combat', message: expect.stringContaining('“Stronger Scout” is written last') },
    ]);
  });

  it('keeps different distances distinct for movement animations', () => {
    const animation = (name: string, key: string) => change(name, { area: 'movementRate', row: { existing: key }, columns: { TotalTime: 1 } });
    const one = animation('One tile', 'BIPED__1');
    const two = animation('Two tiles', 'BIPED__2');
    expect(conflicts(one, two)).toEqual([]);
    expect(conflicts(one, two, animation('Two again', 'BIPED__2'))).toMatchObject([{ componentId: two.id, field: 'TotalTime' }]);
  });
});
