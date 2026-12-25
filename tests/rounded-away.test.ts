/**
 * Small numbers the game rounds down to nothing: a percentage more of a resource, and a price in faith. The game's code
 * for each is cited in src/core/validate/roundedAwayRules.ts.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { EXAMPLE_PROJECTS } from '../src/core/examples';
import { componentTypeName } from '../src/core/ids';
import { BASE_CHILD, BASE_MAIN } from '../src/core/schema/baseRows.generated';
import { faithPrice, leastPercentFor } from '../src/core/validate/roundedAwayRules';
import { validateProject } from '../src/core/validate';
import type { ModComponent, TweakComponent, TweakTarget } from '../src/core/types';

function issuesOf(...components: ModComponent[]) {
  const p = newProject('Test', 'me');
  p.properties.typePrefix = 'TST';
  p.components.push(...components);
  return validateProject(p);
}
const change = (area: TweakTarget, type: string, columns: TweakComponent['columns'], lists?: TweakComponent['lists']) =>
  Object.assign(newTweak(`${type} changes`), { area, ...(area === 'defines' ? {} : { row: { existing: type } }), columns, ...(lists ? { lists } : {}) }) as TweakComponent;

const TERRAIN = 'Trait_Terrains';
const RESOURCE = 'Trait_ResourceQuantityModifiers';
const terrainRow = (p: number) => ({ TerrainType: 'TERRAIN_GRASS', StrategicResourceQuantityModifier: p });
const resourceRow = (p: number, type = 'RESOURCE_COAL') => ({ ResourceType: type, ResourceQuantityModifier: p });
/** What is said of one row, on a new civilization and on a change to Russia's ability; the two must agree. */
function saidOf(table: string, row: Record<string, string | number>, ...others: ModComponent[]): string | undefined {
  const lists = { [table]: { added: [row] } };
  const words = [Object.assign(newCivilization('Rivers'), { lists }) as ModComponent, change('trait', 'TRAIT_STRATEGIC_RICHES', {}, lists)].map((c) =>
    issuesOf(c, ...others).filter((i) => i.componentId === c.id && i.field === table).map((i) => `${i.severity} ${i.row} ${i.message.replace(/^[^:]*: /, '')}`)
  );
  expect(words[0]).toEqual(words[1]);
  expect(words[0]!.length).toBeLessThanOrEqual(1);
  return words[0]![0];
}

describe('a percentage more of a resource', () => {
  it('the least percentage that adds one is what the game’s own sum needs', () => {
    for (let amount = 1; amount <= 10; amount++) {
      const least = leastPercentFor(amount);
      expect(Math.trunc((amount * (100 + least)) / 100), `${amount}`).toBeGreaterThan(amount);
      expect(Math.trunc((amount * (99 + least)) / 100), `${amount}`).toBe(amount);
    }
  });

  it('by terrain: nothing below 13, not on small tiles below 50, quiet from there and below 0', () => {
    for (const p of [1, 10, 12]) expect(saidOf(TERRAIN, terrainRow(p)), `${p}`).toBe(`warning 0 Strategic resources by terrain: ${p}% more strategic resources on Grassland adds nothing: a tile usually holds 2 to 8, and the game rounds down. 13 adds 1 to a tile of 8, 50 adds 1 to a tile of 2, 100 doubles it.`);
    for (const p of [13, 16, 49]) expect(saidOf(TERRAIN, terrainRow(p)), `${p}`).toBe(`warning 0 Strategic resources by terrain: ${p}% more strategic resources on Grassland adds nothing to the smaller tiles: a tile usually holds 2 to 8, and the game rounds down. 50 adds 1 to a tile of 2; 100 doubles them all.`);
    expect(saidOf(TERRAIN, terrainRow(0))).toMatch(/it is 0, so this entry does nothing/);
    for (const p of [50, 100, 1000, -50]) expect(saidOf(TERRAIN, terrainRow(p)), `${p}`).toBeUndefined();
    expect(saidOf(TERRAIN, terrainRow(1200))).toMatch(/1200% more strategic resources on Grassland is unusual/);
  });

  it('of one resource: by what its own tiles hold, and nothing at all below 0', () => {
    expect(saidOf(RESOURCE, resourceRow(10))).toMatch(/10% more Coal adds nothing: a tile usually holds 3 to 7.* 15 adds 1 to a tile of 7, 34 adds 1 to a tile of 3/);
    expect(saidOf(RESOURCE, resourceRow(20))).toMatch(/20% more Coal adds nothing to the smaller tiles/);
    for (const p of [34, 100]) expect(saidOf(RESOURCE, resourceRow(p)), `${p}`).toBeUndefined();
    expect(saidOf(RESOURCE, resourceRow(-50))).toMatch(/-50% Coal does nothing: the game takes only a number above 0 here/);
    expect(saidOf(RESOURCE, resourceRow(50, 'RESOURCE_WINE'))).toMatch(/50% more Wine adds nothing: a tile usually holds 1, and the game rounds down\. 100 doubles it\.$/);
    expect(saidOf(RESOURCE, resourceRow(100, 'RESOURCE_WINE'))).toBeUndefined();
  });

  it('of a resource of the mod: by its own “Amount per tile”', () => {
    const amber = { ...newResource('Amber'), lists: { Resource_QuantityTypes: { added: [{ Quantity: 5 }] } } } as ModComponent;
    const type = componentTypeName('resource', amber, 'TST');
    expect(saidOf(RESOURCE, resourceRow(19, type), amber)).toMatch(/19% more Amber adds nothing: a tile usually holds 5, and the game rounds down\. 20 adds 1 to a tile of 5, 100 doubles it\./);
    expect(saidOf(RESOURCE, resourceRow(20, type), amber)).toBeUndefined();
  });

  it('a change that adds one row is not told of the game’s own', () => {
    for (const [table, t] of Object.entries(BASE_CHILD)) {
      if (table !== RESOURCE) continue;
      for (const trait of Object.keys(t.rows)) expect(issuesOf(change('trait', trait, {}, { [RESOURCE]: { added: [resourceRow(100, 'RESOURCE_ALUMINUM')] } })).filter((i) => i.field === RESOURCE), trait).toEqual([]);
    }
  });
});

describe('a price in faith', () => {
  const unit = (FaithCost: number, more = {}) => ({ ...newUnit('Pilgrim'), columns: { FaithCost, ...more } }) as ModComponent;
  const building = (FaithCost: number, more = {}) => ({ ...newBuilding('Chapel'), columns: { FaithCost, UnlockedByBelief: 1, ...more } }) as ModComponent;
  const said = (c: ModComponent, ...others: ModComponent[]) => issuesOf(c, ...others).filter((i) => i.componentId === c.id && /a price in faith/.test(i.message)).map((i) => `${i.severity} ${i.field} ${i.message.replace(/^[^:]*: /, '')}`);

  it('the game’s sum: each step cut off, then down to whole tens', () => {
    expect([9, 10, 14, 15, 19].map((c) => faithPrice(c, 100, 100, 10))).toEqual([0, 10, 10, 10, 10]);
    expect([14, 15].map((c) => faithPrice(c, 100, 67, 10))).toEqual([0, 10]);
    expect([9, 5].map((c) => faithPrice(c, 200, 100, 10))).toEqual([10, 10]);
  });

  it('1 to 14 is warned about with the speeds it is 0 at, 0 and 15 are not', () => {
    for (const [make, label] of [[unit, 'Faith cost'], [building, 'Faith price']] as const) {
      expect(said(make(9))).toEqual([`warning FaithCost “${label}” is 9, and the game rounds a price in faith down to a multiple of 10. In a game at Standard or Quick speed it comes to 0 until a later era, and what costs 0 cannot be bought. Type 15 or more.`]);
      expect(said(make(5))[0]).toContain('In a game at Epic, Standard or Quick speed');
      expect(said(make(10))[0]).toContain('In a game at Quick speed');
      expect(said(make(14))).toHaveLength(1);
      expect([...said(make(0)), ...said(make(15)), ...said(make(200))]).toEqual([]);
    }
  });

  it('counts from the era of its technology, where the game asks for the technology', () => {
    expect(said(unit(10, { PrereqTech: 'TECH_REPLACEABLE_PARTS', RequiresFaithPurchaseEnabled: 1 }))).toEqual([]);
    expect(said(unit(10, { PrereqTech: 'TECH_REPLACEABLE_PARTS', RequiresFaithPurchaseEnabled: 0 }))).toHaveLength(1);
    const late = { ...newTechnology('Late Science'), columns: { Era: 'ERA_MODERN', GridX: 17, GridY: 1 } } as ModComponent;
    expect(said(building(5, { PrereqTech: componentTypeName('technology', late, 'TST') }), late)).toEqual([]);
  });

  it('Great People have a price of their own', () => {
    expect(said({ ...unit(5), row: { new: 'UNIT_ARTIST' } } as ModComponent)).toEqual([]);
  });

  it('reads what the mod itself changes: the multiple, a speed, an era', () => {
    expect(said(unit(9), change('defines', '', { GOLD_PURCHASE_VISIBLE_DIVISOR: 1 }))).toEqual([]);
    expect(said(unit(60), change('defines', '', { GOLD_PURCHASE_VISIBLE_DIVISOR: 50 }))[0]).toMatch(/multiple of 50\. In a game at Quick speed .* Type 75 or more\./);
    expect(said(unit(20), change('gameSpeed', 'GAMESPEED_QUICK', { TrainPercent: 40 }))[0]).toMatch(/at Quick speed .* Type 25 or more\./);
    expect(said(building(20), change('gameSpeed', 'GAMESPEED_QUICK', { TrainPercent: 40 }))).toEqual([]);
    expect(said(unit(20, { RequiresFaithPurchaseEnabled: 0 }), change('era', 'ERA_ANCIENT', { FaithCostMultiplier: 0 }))[0]).toMatch(/until a later era, and what costs 0 cannot be bought\.$/);
  });

  it('no price of the game is under 15', () => {
    for (const table of ['Units', 'Buildings']) for (const [type, row] of Object.entries(BASE_MAIN[table]!.rows)) if (Number(row.FaithCost ?? 0) > 0) expect(Number(row.FaithCost), type).toBeGreaterThanOrEqual(15);
  });
});

it('the two examples are told neither', () => {
  expect(EXAMPLE_PROJECTS.length).toBe(2);
  for (const e of EXAMPLE_PROJECTS) expect(validateProject(e.build()).filter((i) => /the game rounds/.test(i.message))).toEqual([]);
});
