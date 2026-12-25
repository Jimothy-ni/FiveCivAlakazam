// @vitest-environment jsdom
/**
 * The list editors: a problem names a list as
 * the screen does, Go to lands on the box of the yield or goal it is about, a row no presentation can draw can still be
 * removed, focus never drops to the page when a row goes, every box has a name of its own, and a change to a game
 * civilization calls its lists by the words its rows editor shows.
 */

import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModComponent } from '../src/core/types';
import { accessibleName } from './support/accessibleName';
import { editorTabs, field, mountOn, pickOption, savedComponent, tab } from './support/clonedEditor';
import { chooseOption, click, typeInto, unmountAll, wait } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

async function openAll(c: HTMLElement) {
  for (let i = 0; i < 3; i++) {
    for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details'))) {
      if (!d.open) await act(async () => {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      });
    }
  }
}

/** The tab and fold that show `key`, opened; the element keyed by it. */
async function find(c: HTMLElement, key: string): Promise<HTMLElement | null> {
  for (let ti = 0; ti < editorTabs(c).length; ti++) {
    await click(editorTabs(c)[ti]!);
    await openAll(c);
    const f = field(c, key);
    if (f) return f;
  }
  return null;
}

/** A bad row for each list, which validation refuses. */
const BAD: Record<string, Record<string, string | number>> = {
  Unit_FreePromotions: { PromotionType: 'PROMOTION_NOPE' },
  Unit_YieldFromKills: { YieldType: 'YIELD_GOLD', Yield: 1.5 },
  Unit_Flavors: { FlavorType: 'FLAVOR_OFFENSE', Flavor: -1 },
  Building_YieldChanges: { YieldType: 'YIELD_GOLD', Yield: 1.5 },
  Building_LocalResourceOrs: { ResourceType: 'RESOURCE_NOPE' },
  Building_ClassesNeededInCity: { BuildingClassType: 'BUILDINGCLASS_NOPE' },
  Building_FreeUnits: { UnitType: 'UNIT_NOPE', NumUnits: 1 },
  Building_Flavors: { FlavorType: 'FLAVOR_GOLD', Flavor: -1 },
  Building_ResourceYieldChanges: { ResourceType: 'RESOURCE_NOPE', YieldType: 'YIELD_GOLD', Yield: 1 },
  Technology_PrereqTechs: { PrereqTech: 'TECH_NOPE' },
  Improvement_ValidTerrains: { TerrainType: 'TERRAIN_NOPE' },
  Improvement_ValidFeatures: { FeatureType: 'FEATURE_NOPE' },
  Improvement_Yields: { YieldType: 'YIELD_GOLD', Yield: 1.5 },
  Resource_YieldChanges: { YieldType: 'YIELD_GOLD', Yield: 1.5 },
  Civilization_Religions: { ReligionType: 'RELIGION_NOPE' },
  Trait_FreePromotionUnitCombats: { UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_NOPE' },
  Trait_SpecialistYieldChanges: { SpecialistType: 'SPECIALIST_NOPE', YieldType: 'YIELD_GOLD', Yield: 1 },
  Leader_Flavors: { FlavorType: 'FLAVOR_OFFENSE', Flavor: -1 },
  Leader_MajorCivApproachBiases: { MajorCivApproachType: 'MAJOR_CIV_APPROACH_WAR', Bias: 30 },
};
const KINDS: [string, () => ModComponent, RegExp][] = [
  ['Atlantis', () => newCivilization('Atlantis'), /^(Civ|Trait|Leader)/],
  ['Raider', () => newUnit('Raider'), /^Unit_/],
  ['Qq Hall', () => newBuilding('Qq Hall'), /^Building_/],
  ['Amber', () => newResource('Amber'), /^Resource_/],
  ['Sky Lore', () => newTechnology('Sky Lore'), /^Technology_/],
  ['Terrace', () => newImprovement('Terrace'), /^Improvement_/],
];

describe('a problem names a list as the screen shows it', () => {
  for (const [name, make, tables] of KINDS) {
    it(name, async () => {
      const comp = make();
      const lists = Object.keys(BAD).filter((t) => tables.test(t));
      comp.lists = { ...comp.lists, ...Object.fromEntries(lists.map((t) => [t, { added: [BAD[t]!] }])) };
      const p = newProject('P', 'T');
      p.components.push(comp);
      const issues = validateProject(p).filter((i) => lists.includes(String(i.field ?? '').split('.')[0]!));
      const { c } = await mountOn([comp], name);
      for (const t of lists) {
        const f = await find(c, t);
        expect(f, t).toBeTruthy();
        // The list's name: its field's name, or the fold that holds a list drawn as boxes of the tab's own.
        const shown = (f!.closest('.rj-field')?.querySelector('.rj-name') ?? f!.closest('details')?.querySelector('summary') ?? f!.querySelector('summary'))?.textContent?.trim();
        const about = issues.filter((i) => String(i.field).split('.')[0] === t);
        expect(about.length, t).toBeGreaterThan(0);
        for (const i of about) expect(i.message, t).toMatch(new RegExp(`^“${name}”: ${shown!.replace(/[.*+?^${'$'}{}()|[\]\\]/g, '\\$&')}(?: \\(.+\\))?: `));
      }
    });
  }
});

describe('Go to lands on the box of the yield or goal a problem is about', () => {
  const goTo = async (c: HTMLElement, about: RegExp) => {
    const b = Array.from(c.querySelectorAll<HTMLButtonElement>('button')).find((x) => /^Go to/.test(accessibleName(x)) && about.test(accessibleName(x)));
    expect(b, String(about)).toBeTruthy();
    await click(b!);
    await wait(80);
    return (document.activeElement as HTMLElement).closest('[data-field]')?.getAttribute('data-field');
  };

  it('a building: its gold goal and its gold yield, not the first box of each', async () => {
    const b = newBuilding('Qq Hall');
    b.lists = { Building_Flavors: { added: [{ FlavorType: 'FLAVOR_SCIENCE', Flavor: 5 }, { FlavorType: 'FLAVOR_GOLD', Flavor: -2 }] }, Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1.5 }] } };
    const { c } = await mountOn([b], 'Qq Hall');
    expect(await goTo(c, /\(Gold\)/)).toBe('Building_Flavors.FLAVOR_GOLD');
    expect(await goTo(c, /city \(Gold\)/)).toBe('Building_YieldChanges.YIELD_GOLD');
  });

  it("a civilization: its leader’s goal and attitude", async () => {
    const civ = newCivilization('Atlantis');
    civ.lists = {
      Civilization_CityNames: { added: [{ CityName: 'Atlantis' }] },
      Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: -3 }] },
      Leader_MajorCivApproachBiases: { added: [{ MajorCivApproachType: 'MAJOR_CIV_APPROACH_FRIENDLY', Bias: 30 }] },
      Leader_MinorCivApproachBiases: { added: [{ MinorCivApproachType: 'MINOR_CIV_APPROACH_FRIENDLY', Bias: 30 }] },
    };
    const { c } = await mountOn([civ], 'Atlantis');
    expect(await goTo(c, /\(Gold\)/)).toBe('Leader_Flavors.FLAVOR_GOLD');
    expect(await goTo(c, /other civilizations \(Friendly\)/)).toBe('Leader_MajorCivApproachBiases.MAJOR_CIV_APPROACH_FRIENDLY');
    expect(await goTo(c, /city-states \(Friendly\)/)).toBe('Leader_MinorCivApproachBiases.MINOR_CIV_APPROACH_FRIENDLY');
  });
});

describe('a row no presentation can draw can still be removed', () => {
  const cases: [string, () => ModComponent, string, string][] = [
    ['an unknown technology in Requires', () => Object.assign(newTechnology('Sky Lore'), { lists: { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_NOPE' }, { PrereqTech: 'TECH_POTTERY' }] } } }), 'Technology_PrereqTechs', 'Unknown: TECH_NOPE'],
    ['an unknown promotion', () => Object.assign(newUnit('Raider'), { lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_NOPE' }] } } }), 'Unit_FreePromotions', 'Unknown: PROMOTION_NOPE'],
    ['a blank terrain', () => Object.assign(newImprovement('Terrace'), { lists: { Improvement_ValidTerrains: { added: [{ TerrainType: '' }, { TerrainType: 'TERRAIN_GRASS' }] } } }), 'Improvement_ValidTerrains', 'An entry with no terrain chosen'],
    ['an unknown yield', () => Object.assign(newResource('Amber'), { lists: { Resource_YieldChanges: { added: [{ YieldType: 'YIELD_BANANAS', Yield: 2 }] } } }), 'Resource_YieldChanges', 'Unknown: YIELD_BANANAS'],
    ['an unknown religion', () => Object.assign(newCivilization('Atlantis'), { lists: { Civilization_Religions: { added: [{ ReligionType: 'RELIGION_NOPE' }] } } }), 'Civilization_Religions', 'Unknown: RELIGION_NOPE'],
    // (A unique ability's own promotions box, Trait_FreePromotions, is gone: the game never reads that table. The
    // promotions presentation is still covered by the unit's case above.)
    ['an attitude the game does not have', () => Object.assign(newCivilization('Atlantis'), { lists: { Leader_MajorCivApproachBiases: { added: [{ MajorCivApproachType: 'MAJOR_CIV_APPROACH_NOPE', Bias: 5 }] } } }), 'Leader_MajorCivApproachBiases', 'Unknown: MAJOR_CIV_APPROACH_NOPE'],
    ['a kind of land with none chosen', () => Object.assign(newCivilization('Atlantis'), { lists: { Civilization_Start_Region_Priority: { added: [{ RegionType: '' }] } } }), 'Civilization_Start_Region_Priority', 'An entry with no region chosen'],
  ];
  for (const [what, make, table, words] of cases) {
    it(what, async () => {
      const comp = make();
      const { c, saveProject } = await mountOn([comp], comp.name);
      const f = await find(c, table);
      expect(f, table).toBeTruthy();
      const remove = Array.from(c.querySelectorAll<HTMLButtonElement>(`.editor [data-stray="${table}"] button`)).find((b) => accessibleName(b).startsWith(`Remove ${words}`));
      expect(remove, words).toBeTruthy();
      await click(remove!);
      const saved = await savedComponent(saveProject, comp.name);
      expect(JSON.stringify(saved.lists?.[table] ?? {})).not.toContain(words.replace(/^Unknown: /, '').replace(/^A line.*/, '""'));
    });
  }
});

describe('focus never drops to the page when a row goes', () => {
  it("Remove in a pick list moves to the next row's Remove, then the adder", async () => {
    const { c } = await mountOn([newImprovement('Terrace')], 'Terrace');
    const buttons = () => Array.from(field(c, 'Improvement_ValidTerrains')!.querySelectorAll<HTMLButtonElement>('button'));
    await click(buttons().find((b) => accessibleName(b) === 'Remove Grassland from Can be built on')!);
    await wait(30);
    expect(accessibleName(document.activeElement as HTMLElement)).toBe('Remove Plains from Can be built on');
    await click(buttons().find((b) => accessibleName(b) === 'Remove Desert from Can be built on')!);
    await wait(30);
    await click(buttons().find((b) => accessibleName(b) === 'Remove Plains from Can be built on')!);
    await wait(30);
    expect(document.activeElement?.tagName).toBe('SELECT');
  });

  it('a goal box "Add a goal" made, emptied, moves focus to the adder', async () => {
    const { c } = await mountOn([newUnit('Raider')], 'Raider');
    await tab(c, 'Type and role');
    const f = field(c, 'Unit_Flavors')!;
    const adder = Array.from(f.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')).find((s) => /Add a goal/.test(accessibleName(s)))!;
    if (adder instanceof HTMLSelectElement) await chooseOption(adder, 'FLAVOR_NAVAL');
    else await pickOption(adder, 'Naval');
    const box = Array.from(field(c, 'Unit_Flavors')!.querySelectorAll<HTMLInputElement>('input[type=number]')).find((i) => /^Naval,/.test(accessibleName(i)))!;
    await act(async () => { box.focus(); box.click(); });
    await typeInto(box, '');
    await wait(30);
    expect(document.activeElement).not.toBe(document.body);
    expect(field(c, 'Unit_Flavors')!.contains(document.activeElement)).toBe(true);
  });
});

describe('every box has a name of its own', () => {
  const names = (c: HTMLElement) => Array.from(c.querySelectorAll('.editor input, .editor select, .editor textarea, .editor button:not(.rj-help)')).map((e) => accessibleName(e as HTMLElement));
  const twice = (all: string[]) => [...new Set(all.filter((n, i) => n && all.indexOf(n) !== i))];

  it("a building's What it gives tab", async () => {
    const { c } = await mountOn([newBuilding('Qq Hall')], 'Qq Hall');
    await tab(c, 'What it gives');
    await openAll(c);
    expect(twice(names(c)).filter((n) => /^(Food|Production|Gold|Science|Culture|Faith)$/.test(n))).toEqual([]);
  });

  it("a civilization's Basics and Computer player tabs", async () => {
    const { c } = await mountOn([newCivilization('Atlantis')], 'Atlantis');
    await openAll(c);
    expect(twice(names(c))).toEqual([]);
    await tab(c, 'Computer player');
    await openAll(c);
    expect(twice(names(c))).toEqual([]);
  });
});

describe('a change to a game civilization', () => {
  it("calls its city names by the words its rows editor shows, not the new civilization's box of names", async () => {
    const t = Object.assign(newTweak('Rome names'), { area: 'civilization' as const, row: { existing: 'CIVILIZATION_ROME' } });
    const { c } = await mountOn([t], 'Rome names');
    const f = await find(c, 'Civilization_CityNames');
    const removes = Array.from(f!.closest('.rj-field')!.querySelectorAll('button')).map((b) => accessibleName(b)).filter((n) => n.startsWith('Remove'));
    expect(removes[0]).toBe('Remove Rome from City names');
  });
});
