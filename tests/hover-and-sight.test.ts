/**
 * A promotion that hovers and changes sight, on a unit from its start, crashes the game: it gives a unit its hovering
 * promotions before the unit is on the map (CvUnit.cpp 371-383), and a change of sight needs a tile. Seen in the game with
 * the North Pole's sleigh; without the sight the sleigh appears.
 */
import { expect, it } from 'vitest';
import { newPromotion, newUnit } from '../src/core/factory';
import { EXAMPLE_PROJECTS } from '../src/core/examples';
import { componentTypeName } from '../src/core/ids';
import { validateProject } from '../src/core/validate';
import { markedProject } from './support/ownFiles';

const crash = (columns: Record<string, unknown>, given = true) => {
  const p = markedProject('Sky', 'A');
  const fly = newPromotion('Fly');
  fly.columns = { ...fly.columns, ...columns } as typeof fly.columns;
  const kite = newUnit('Kite');
  if (given) kite.lists = { ...kite.lists, Unit_FreePromotions: { added: [{ PromotionType: componentTypeName('promotion', fly) }] } };
  p.components.push(fly, kite);
  return validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
};

it('is stopped when a unit starts with it, more sight or less', () => {
  for (const VisibilityChange of [1, -1]) {
    const said = crash({ HoveringUnit: true, VisibilityChange });
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/“Kite” starts with it\. The game crashes/);
  }
});

it('is fine with one of the two, or when no unit starts with it', () => {
  expect(crash({ HoveringUnit: true })).toEqual([]);
  expect(crash({ VisibilityChange: 1 })).toEqual([]);
  expect(crash({ HoveringUnit: true, VisibilityChange: 1 }, false)).toEqual([]);
});

it.each(EXAMPLE_PROJECTS.map((e) => [e.slug, e] as const))('%s has none', (_slug, e) => {
  for (const c of e.build().components) if (c.area === 'promotion') expect(Boolean(c.columns.HoveringUnit) && Boolean(c.columns.VisibilityChange), c.name).toBe(false);
});
