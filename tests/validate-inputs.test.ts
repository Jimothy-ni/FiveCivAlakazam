/**
 * Every list a new item or a change holds is checked: an unknown yield, flavour, promotion or key is named, a row there
 * twice is refused, and values the game has pass (validate/childRows.ts).
 */

import { describe, expect, it } from 'vitest';
import { validateProject } from '../src/core/validate';
import { newProject, newBuilding, newCivilization, newUnit, newImprovement, newResource, newTweak } from '../src/core/factory';
import type { ModComponent, ModProject } from '../src/core/types';
import { abilityRowsEdit, flavourEdit, namesEdit, pickEdit, yieldEdit } from './support/lists';

function errorsWith(component: ModComponent): string[] {
  const project: ModProject = { ...newProject('Inputs', 'T'), components: [component] };
  return validateProject(project).filter((i) => i.severity === 'error').map((i) => i.message);
}

describe('lists of new items', () => {
  it('still flags an unknown yield key on a unit yield-from-kills', () => {
    const u = newUnit('Doom Rider');
    u.row = { ...u.row, new: 'UNIT_TRIREME' };
    u.lists = { ...u.lists, Unit_YieldFromKills: yieldEdit({ YIELD_FAKE: 3 } as never) };
    // A list since format 8: checked as every list is.
    expect(errorsWith(u).some((m) => /is set to “YIELD_FAKE”, which neither the game nor this mod has/.test(m))).toBe(true);
  });

  it('still flags an unknown AI flavour, and an unknown free promotion + duplicate', () => {
    const u = newUnit('Doom Rider');
    u.row = { ...u.row, new: 'UNIT_TRIREME' };
    u.lists = { ...u.lists, Unit_Flavors: flavourEdit({ FLAVOR_NONSENSE: 5 } as never) };
    u.lists = { ...u.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_NOPE', 'PROMOTION_ACCURACY_1', 'PROMOTION_ACCURACY_1']) };
    const errs = errorsWith(u);
    // Lists since format 8: checked as every list is (a row there twice is refused).
    expect(errs.some((m) => /is set to “FLAVOR_NONSENSE”, which neither the game nor this mod has/.test(m))).toBe(true);
    expect(errs.some((m) => /is set to “PROMOTION_NOPE”, which neither the game nor this mod has/.test(m))).toBe(true);
    expect(errs.some((m) => /“Accuracy I” is there twice/.test(m))).toBe(true);
  });

  it('still flags an unknown key on building sea-plot and tech-enhanced yields', () => {
    const b = newBuilding('Bad Yields');
    b.row = { ...b.row, new: 'BUILDING_HARBOR' };
    b.lists = { ...b.lists, Building_SeaPlotYieldChanges: yieldEdit({ YIELD_FAKE: 1 } as never) };
    b.lists = { ...b.lists, Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_ALSO_FAKE: 1 } as never) };
    b.columns = { ...b.columns, EnhancedYieldTech: 'TECH_SAILING' };
    const errs = errorsWith(b);
    // Lists since format 8: checked as every list is.
    expect(errs.some((m) => /is set to “YIELD_FAKE”, which neither the game nor this mod has/.test(m))).toBe(true);
    expect(errs.some((m) => /is set to “YIELD_ALSO_FAKE”, which neither the game nor this mod has/.test(m))).toBe(true);
  });

  it('keeps the building-specific "enhanced yields set but no tech" rule', () => {
    const b = newBuilding('Late Bloomer');
    b.row = { ...b.row, new: 'BUILDING_HARBOR' };
    b.lists = { ...b.lists, Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_CULTURE: 2 }) };
    delete b.columns.EnhancedYieldTech;
    expect(errorsWith(b).some((m) => /no technology is chosen/.test(m))).toBe(true);
  });

  it('flags unknown keys on improvement and resource tile yields', () => {
    const imp = newImprovement('Weird Farm');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    imp.lists = { ...imp.lists, Improvement_Yields: yieldEdit({ YIELD_FAKE: 1 } as never) };
    expect(errorsWith(imp).some((m) => /is set to “YIELD_FAKE”, which neither the game nor this mod has/.test(m))).toBe(true);

    const res = newResource('Weird Ore');
    res.row = { ...res.row, new: 'RESOURCE_IRON' };
    // A list since format 8: checked as every list is.
    res.lists = { Resource_YieldChanges: yieldEdit({ YIELD_FAKE: 1 }) };
    expect(errorsWith(res).some((m) => /is set to “YIELD_FAKE”, which neither the game nor this mod has/.test(m))).toBe(true);
  });
});

describe("a building's flat yields, and a change’s", () => {
  it('validates Building_YieldChanges (the flat yields)', () => {
    const b = newBuilding('Gap Closer');
    b.row = { ...b.row, new: 'BUILDING_HARBOR' };
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_FAKE: 5 } as never) };
    expect(errorsWith(b).some((m) => /is set to “YIELD_FAKE”, which neither the game nor this mod has/.test(m))).toBe(true);
  });

  it("validates a tweak's yields, a list of its own since format 7 (every list's check)", () => {
    const t = newTweak('Buff Library');
    t.area = 'building';
    t.row = { existing: 'BUILDING_LIBRARY' };
    t.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_FAKE', Yield: 5 }] } };
    expect(errorsWith(t).some((m) => /YIELD_FAKE/.test(m))).toBe(true);
  });

  it('accepts valid yields on those same fields', () => {
    const b = newBuilding('Good Yields');
    b.row = { ...b.row, new: 'BUILDING_HARBOR' };
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 2 }) };
    expect(errorsWith(b).some((m) => /neither the game nor this mod has/.test(m))).toBe(false);
  });
});

describe("keyed yields and a civilization's lists", () => {
  it('validates a tweak\'s keyed yields (resource / terrain / specialist), lists of its own since format 7', () => {
    const t = newTweak('Buff Granary');
    t.area = 'building';
    t.row = { existing: 'BUILDING_GRANARY' };
    t.lists = {
      Building_ResourceYieldChanges: { added: [{ ResourceType: 'RESOURCE_FAKE', YieldType: 'YIELD_CULTURE', Yield: 1 }] },
      Building_TerrainYieldChanges: { added: [{ TerrainType: 'TERRAIN_FAKE', YieldType: 'YIELD_GOLD', Yield: 1 }] },
      Building_SpecialistYieldChanges: { added: [{ SpecialistType: 'SPECIALIST_FAKE', YieldType: 'YIELD_FOOD', Yield: 1 }] },
    };
    const errs = errorsWith(t);
    for (const fake of ['RESOURCE_FAKE', 'TERRAIN_FAKE', 'SPECIALIST_FAKE']) expect(errs.some((m) => m.includes(fake)), fake).toBe(true);
  });

  // A new civilization's lists since format 8: checked as every list's rows are (validate/childRows.ts).
  it('validates leader AI flavours on a civilization, as a list', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_NONSENSE: 5 } as never) };
    expect(errorsWith(civ).some((m) => /What it focuses on: “Goal” is set to “FLAVOR_NONSENSE”, which neither the game nor this mod has/.test(m))).toBe(true);
  });

  it('still validates the civ trait\'s specialist yields, as a list', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    civ.lists = { ...civ.lists, Trait_SpecialistYieldChanges: abilityRowsEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_FAKE', yieldType: 'YIELD_CULTURE', amount: 1 }] as never) };
    expect(errorsWith(civ).some((m) => /“Specialist” is set to “SPECIALIST_FAKE”, which neither the game nor this mod has/.test(m))).toBe(true);
  });
});
