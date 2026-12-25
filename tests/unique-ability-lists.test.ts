/**
 * The seven unique-ability lists the app did not offer.
 * How the game applies each one is in
 * docs/reference/game-code/ability-and-improvement-lists.md; the checks below hold the traps
 * found there:
 * - Trait_YieldModifiers ignores culture and faith; Trait_YieldChangesIncomingTradeRoute
 *   only pays gold (a limited picker, and a reason for a hand-made row);
 * - Trait_FreeResourceFirstXCities puts one resource on a city tile, so a
 *   second row replaces the first (a warning past one row);
 * - Trait_YieldChanges, Trait_YieldModifiers and Trait_ExtraYieldThresholds
 *   are given once, when a game starts (CvPlayer::init), so an ability that
 *   starts or stops at a technology never gains or loses them (a warning).
 */
import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newTechnology, newTweak } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { childTableSpec, choiceValues } from '../src/core/schema/childTables';
import { TWEAK_TABLE_NAMES } from '../src/core/schema/tweaks';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import type { CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { namesEdit } from './support/lists';

const NEW_TABLES = [
  'Trait_YieldChanges',
  'Trait_YieldModifiers',
  'Trait_YieldChangesStrategicResources',
  'Trait_YieldChangesNaturalWonder',
  'Trait_YieldChangesIncomingTradeRoute',
  'Trait_ExtraYieldThresholds',
  'Trait_FreeResourceFirstXCities',
];

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Ability lists', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);

/** A civilization using every new list once, as a beginner would fill them in. */
function fullCiv(): CivilizationComponent {
  const c = newCivilization('Atlantis');
  c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis', 'Atlas']) };
  c.lists = { ...c.lists,
    Trait_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] },
    Trait_YieldModifiers: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 10 }] },
    Trait_YieldChangesStrategicResources: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 1 }] },
    Trait_YieldChangesNaturalWonder: { added: [{ YieldType: 'YIELD_FAITH', Yield: 2 }] },
    Trait_YieldChangesIncomingTradeRoute: { added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }] },
    Trait_ExtraYieldThresholds: { added: [{ YieldType: 'YIELD_FOOD', Yield: 3 }] },
    Trait_FreeResourceFirstXCities: { added: [{ ResourceType: 'RESOURCE_IRON', ResourceQuantity: 4, NumCities: 2 }] },
  };
  return c;
}

describe('the seven lists', () => {
  it('each has a spec a civilization and a change to the game’s abilities can write', () => {
    for (const t of NEW_TABLES) {
      const spec = childTableSpec(t);
      expect(spec, t).toBeDefined();
      expect(spec!.kinds, t).toEqual(expect.arrayContaining(['civilization', 'tweak']));
      expect(spec!.parent, t).toBe('TraitType');
      expect(TWEAK_TABLE_NAMES, t).toContain(t);
    }
  });

  it('offers only the yields the game uses where it ignores the rest', () => {
    expect([...choiceValues(childTableSpec('Trait_YieldModifiers')!.columns[0]!.ref)].sort()).toEqual(['YIELD_FOOD', 'YIELD_GOLD', 'YIELD_PRODUCTION', 'YIELD_SCIENCE']);
    expect([...choiceValues(childTableSpec('Trait_YieldChangesIncomingTradeRoute')!.columns[0]!.ref)]).toEqual(['YIELD_GOLD']);
    expect(choiceValues(childTableSpec('Trait_YieldChanges')!.columns[0]!.ref).size).toBe(6);
  });

  it('a civilization using all of them validates clean and writes each row under its unique ability', () => {
    const c = fullCiv();
    const p = projectOf(c);
    expect(issuesOf(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    // Its rows are the game's own values on purpose, so the one problem at them is the look-alike warning.
    expect(issuesOf(p, c.id).filter((i) => NEW_TABLES.includes(i.field ?? '')).map((i) => i.message)).toEqual([expect.stringMatching(/^“Atlantis”: Extra yield on strategic resource tiles: its ability shares what only one of the game’s own has: .*Russia’s ability .*Morocco’s ability/)]);
    const mod = generateMod(p);
    const xml = mod.files.filter((f) => f.path.endsWith('.xml')).map((f) => f.content).join('\n');
    for (const t of NEW_TABLES) expect(xml, t).toMatch(new RegExp(`<${t}>[\\s\\S]*?<TraitType>TRAIT_[A-Z_]+</TraitType>`));
    expect(xml).toMatch(/<Trait_FreeResourceFirstXCities>[\s\S]*<ResourceType>RESOURCE_IRON<\/ResourceType>[\s\S]*<ResourceQuantity>4<\/ResourceQuantity>[\s\S]*<NumCities>2<\/NumCities>/);
    const explain = mod.explain.find((e) => e.title.includes('Atlantis'))!;
    const words = explain.details.join('\n');
    expect(words).toContain('Extra yield in every city: +1 Food.');
    expect(words).toContain('Percent more of a yield in every city: +10% Science.');
    expect(words).toContain('Extra yield on strategic resource tiles: +1 Production.');
    expect(words).toContain('Extra yield on natural wonder tiles: +2 Faith.');
    expect(words).toContain('+2 Gold for others, for each trade route they send to you');
    expect(words).toContain('+1 Food on tiles making 3 or more');
    expect(words).toContain('4 Iron in each of your first 2 cities');
  });

  it('the lists count in "how the mod is written", as every kind’s lists now do', () => {
    // Its 7 ability rows and its 2 city names (a list since format 8).
    expect(componentMethodsUsed(fullCiv()).find((m) => m.id === 'common.child_rows')).toMatchObject({ rows: 9 });
    // Rows of a list the kind may not write are not written, so they are not counted.
    const c = fullCiv();
    c.lists!.Unit_FreePromotions = { added: [{ PromotionType: 'PROMOTION_MEDIC' }] };
    expect(componentMethodsUsed(c).find((m) => m.id === 'common.child_rows')).toMatchObject({ rows: 9 });
  });
});

describe('the traps the game’s code shows', () => {
  it('a culture row in the percent list, or a food row in the trade list, warns why the game ignores it; a value that is no yield is an error', () => {
    const c = newCivilization('Atlantis');
    c.lists = {
      Trait_YieldModifiers: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 10 }, { YieldType: 'YIELD_FOO', Yield: 5 }] },
      Trait_YieldChangesIncomingTradeRoute: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] },
    };
    const mine = issuesOf(projectOf(c), c.id);
    expect(mine.find((i) => i.field === 'Trait_YieldModifiers' && i.severity === 'warning')!.message).toBe(
      '“Atlantis”: Percent more of a yield in every city (Culture): the game ignores culture and faith in this list; only food, production, gold and science work here.'
    );
    expect(mine.find((i) => i.field === 'Trait_YieldChangesIncomingTradeRoute' && i.severity === 'warning')!.message).toMatch(/ignores every yield but gold/);
    expect(mine.find((i) => i.field === 'Trait_YieldModifiers' && i.severity === 'error')!.message).toMatch(/“Yield” is set to “YIELD_FOO”, which neither the game nor this mod has\./);
  });

  it('a threshold, amount or city count below 1, or left blank, is an error: the game does nothing with the row', () => {
    const c = newCivilization('Atlantis');
    c.lists = {
      Trait_ExtraYieldThresholds: { added: [{ YieldType: 'YIELD_FOOD', Yield: 0 }] },
      Trait_FreeResourceFirstXCities: { added: [{ ResourceType: 'RESOURCE_IRON', NumCities: 0 }] },
      Trait_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD' }] },
    };
    const errors = issuesOf(projectOf(c), c.id).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors).toContain('“Atlantis”: +1 on tiles that already make plenty (Food): “Tiles making at least” must be at least 1.');
    expect(errors).toContain('“Atlantis”: A resource in your first cities (Iron): “First cities” must be at least 1.');
    // A blank is named by the row's key, never by a line that fills it with 0.
    expect(errors).toContain('“Atlantis”: A resource in your first cities (Iron): “Amount” is empty. Fill it in, or remove the entry.');
    expect(errors).toContain('“Atlantis”: Extra yield in every city (Gold): “Amount” is empty. Fill it in, or remove the entry.');
    expect(errors.join(' ')).not.toMatch(/\+0|\b0 Iron/);
  });

  it('a second free resource warns that the city tile keeps only one', () => {
    const c = newCivilization('Atlantis');
    c.lists = {
      Trait_FreeResourceFirstXCities: {
        added: [
          { ResourceType: 'RESOURCE_IRON', ResourceQuantity: 2, NumCities: 1 },
          { ResourceType: 'RESOURCE_HORSE', ResourceQuantity: 2, NumCities: 1 },
        ],
      },
    };
    const w = issuesOf(projectOf(c), c.id).filter((i) => i.field === 'Trait_FreeResourceFirstXCities' && i.severity === 'warning');
    expect(w.map((i) => i.message).join(' ')).toMatch(/every entry covers your first city, and a city tile holds one resource/);
    // One row is quiet.
    c.lists.Trait_FreeResourceFirstXCities!.added = c.lists.Trait_FreeResourceFirstXCities!.added!.slice(0, 1);
    expect(issuesOf(projectOf(c), c.id).filter((i) => i.field === 'Trait_FreeResourceFirstXCities')).toEqual([]);
  });

  it('a game-start list on an ability that starts at a technology warns; the other lists do not', () => {
    const c = fullCiv();
    c.ext.ability.columns.PrereqTech = 'TECH_THEOLOGY';
    const warned = issuesOf(projectOf(c), c.id)
      .filter((i) => i.severity === 'warning' && /once, when a game starts/.test(i.message))
      .map((i) => i.field)
      .sort();
    expect(warned).toEqual(['Trait_ExtraYieldThresholds', 'Trait_YieldChanges', 'Trait_YieldModifiers']);
    expect(issuesOf(projectOf(c), c.id).find((i) => i.field === 'Trait_YieldChanges')!.message).toContain('only starts working at Theology, so it is never given');
  });

  it('an ability that stops at a technology warns that the list is kept after it; a technology this mod makes is named by its name', () => {
    const c = fullCiv();
    c.ext.ability.columns.ObsoleteTech = 'TECH_ELECTRICITY';
    const p = projectOf(c);
    expect(issuesOf(p, c.id).find((i) => i.field === 'Trait_YieldModifiers')!.message).toContain('never takes it away, so it lasts after the unique ability stops working at Electricity');
    const tech = newTechnology('Sky Lore');
    const own = componentTypeName('technology', tech, '');
    delete c.ext.ability.columns.ObsoleteTech;
    c.ext.ability.columns.PrereqTech = own;
    expect(issuesOf(projectOf(c, tech), c.id).find((i) => i.field === 'Trait_YieldChanges')!.message).toContain('starts working at Sky Lore');
  });

  it('a change to a game ability that starts at a technology (the Maya, Theology) warns; one that does not (Russia) is quiet', () => {
    const maya = newTweak('Maya extra');
    maya.area = 'trait';
    maya.row = { existing: 'TRAIT_LONG_COUNT' };
    maya.lists = { Trait_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 5 }] } };
    const russia = newTweak('Russia extra');
    russia.area = 'trait';
    russia.row = { existing: 'TRAIT_STRATEGIC_RICHES' };
    russia.lists = { Trait_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 5 }] } };
    const p = projectOf(maya, russia);
    expect(issuesOf(p, maya.id).filter((i) => /once, when a game starts/.test(i.message))).toHaveLength(1);
    expect(issuesOf(p, russia.id).filter((i) => /once, when a game starts/.test(i.message))).toEqual([]);
    // A blank in a change keeps the game's technology (the change writes no blank), so it still warns,
    // and the advice is to move the row or set the technology to None.
    maya.columns.PrereqTech = '';
    const still = issuesOf(projectOf(maya), maya.id).filter((i) => /once, when a game starts/.test(i.message));
    expect(still).toHaveLength(1);
    expect(still[0]!.message).toMatch(/Move it to another list, or choose “None: works from the start” under “Starts working at”\.$/);
    // "None" clears the game's technology: quiet.
    maya.columns.PrereqTech = null;
    expect(issuesOf(projectOf(maya), maya.id).filter((i) => /once, when a game starts/.test(i.message))).toEqual([]);
    // Naming another technology in the change replaces the game's.
    maya.columns.PrereqTech = 'TECH_POTTERY';
    expect(issuesOf(projectOf(maya), maya.id).find((i) => /once, when a game starts/.test(i.message))!.message).toContain('Pottery');
  });

  it('a change to Russia’s ability adds the row on the real database, beside the game’s own', () => {
    const russia = newTweak('Russia extra');
    russia.area = 'trait';
    russia.row = { existing: 'TRAIT_STRATEGIC_RICHES' };
    russia.lists = { Trait_YieldChangesStrategicResources: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] } };
    const p = projectOf(russia);
    expect(issuesOf(p, russia.id).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Traits|Trait_.*)$/);
    expect(rows(db, "SELECT YieldType, Yield FROM Trait_YieldChangesStrategicResources WHERE TraitType = 'TRAIT_STRATEGIC_RICHES' ORDER BY YieldType")).toEqual([
      { YieldType: 'YIELD_GOLD', Yield: 1 },
      { YieldType: 'YIELD_PRODUCTION', Yield: 1 },
    ]);
    db.close();
  });
});
