/**
 * The item view (src/core/itemView.ts): the row and lists an
 * item ends with, read the same way for a new item of every family and for a
 * change to a game row, chained through this mod's other edits of the same row.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newPromotion, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { gameRowView, itemView, viewOfType, type ItemViewContext } from '../src/core/itemView';
import { componentTypeName } from '../src/core/ids';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { namesEdit } from './support/lists';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('View', 'T', { typePrefix: '' });
  p.components.push(...components);
  return p;
}
const ctx = (p: ModProject): ItemViewContext => ({ project: p, prefix: '' });
function change(target: TweakTarget, targetType: string, fill: (t: TweakComponent) => void = () => {}): TweakComponent {
  const t = newTweak(`${targetType} changes`);
  t.area = target;
  t.row = { existing: targetType };
  fill(t);
  return t;
}
const promotionsOf = (rows: { PromotionType?: unknown }[]) => rows.map((r) => r.PromotionType).sort();

describe('a hand-typed kind (unit)', () => {
  it('reads its own columns (its boxes, format 9), then its base', () => {
    const u = { ...newUnit('Bowman'), columns: { RangedCombat: 9, Range: 3 }, row: { new: 'UNIT_ARCHER' } };
    const v = itemView(u, ctx(project(u)));
    expect(v.mode).toBe('new');
    expect(v.area).toBe('unit');
    expect(v.table).toBe('Units');
    expect(v.ownType).toBe('UNIT_BOWMAN');
    expect(v.sourceType).toBe('UNIT_ARCHER');
    expect(v.get('RangedCombat')).toBe(9);
    expect(v.value('Units', 'Range')).toBe(3);
    expect(v.get('Combat')).toBe(5); // the Archer's
    expect(v.changed('RangedCombat')).toBe(true);
    expect(v.changed('Combat')).toBe(false);
    expect(v.fieldOf('RangedCombat')).toBe('RangedCombat');
    expect(v.fieldOf('Range')).toBe('Range');
  });

  it('ends with its base’s list and its list edits', () => {
    const u = {
      ...newUnit('Pike'),
      row: { new: 'UNIT_SPEARMAN' },
      lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }, { PromotionType: 'PROMOTION_SHOCK_1' }], removed: [{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }] } },
    };
    const v = itemView(u, ctx(project(u)));
    expect(promotionsOf(v.keptRows('Unit_FreePromotions'))).toEqual(['PROMOTION_ANTI_MOUNTED_I']);
    expect(promotionsOf(v.rows('Unit_FreePromotions'))).toEqual(['PROMOTION_DRILL_1', 'PROMOTION_SHOCK_1']);
    expect(v.editsList('Unit_FreePromotions')).toBe(true);
    expect(v.fieldOfList('Unit_FreePromotions')).toBe('Unit_FreePromotions');
  });

  it('keeps a row its list edit both adds and removes, as the generator does (removals are written first)', () => {
    const u = { ...newUnit('Pike'), row: { new: 'UNIT_SPEARMAN' }, lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }], removed: [{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }] } } };
    expect(promotionsOf(itemView(u, ctx(project(u))).rows('Unit_FreePromotions'))).toEqual(['PROMOTION_ANTI_MOUNTED_I']);
  });
});

describe('the other hand-typed kinds', () => {
  it('a building only given free costs -1, and its enhanced yields are a list', () => {
    const b = {
      ...newBuilding('Gift'),
      row: { new: 'BUILDING_MONUMENT' },
      ext: { availability: { mode: 'freeOnly' as const } },
      lists: { Building_TechEnhancedYieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }], removed: [{ YieldType: 'YIELD_FOOD' }] } },
    };
    const v = itemView(b, ctx(project(b)));
    expect(v.get('Cost')).toBe(-1);
    expect(v.rows('Building_TechEnhancedYieldChanges')).toEqual([{ YieldType: 'YIELD_GOLD', Yield: 2 }]);
    expect(v.fieldOf('EnhancedYieldTech')).toBe('EnhancedYieldTech');
    // Its cost is who can build it's (only given free: -1, whatever its box holds); its box is kept.
    expect(v.fieldOf('Cost')).toBe('ext.availability');
    expect(itemView({ ...b, columns: { Cost: 80 } }, ctx(project(b))).get('Cost')).toBe(-1);
  });

  it('a resource with a new class takes that class\'s happiness', () => {
    const r = { ...newResource('Salt'), columns: { ResourceClassType: 'RESOURCECLASS_BONUS' }, row: { new: 'RESOURCE_SILK' } };
    const v = itemView(r, ctx(project(r)));
    expect(v.get('ResourceClassType')).toBe('RESOURCECLASS_BONUS');
    expect(v.get('Happiness')).toBe(0);
    expect(itemView({ ...r, columns: {} }, ctx(project(r))).get('Happiness')).toBe(4); // the Silk's
  });

  it('an improvement copies no list: its typed lists, and "also on hills" adds the hills row', () => {
    const i = { ...newImprovement('Terrace'), columns: { HillsMakesValid: 1 }, row: { new: 'IMPROVEMENT_FARM' }, lists: { Improvement_ValidTerrains: { added: [{ TerrainType: 'TERRAIN_GRASS' }] } } };
    const v = itemView(i, ctx(project(i)));
    expect(v.rows('Improvement_ValidTerrains').map((r) => r.TerrainType).sort()).toEqual(['TERRAIN_GRASS', 'TERRAIN_HILL']);
    expect(v.get('HillsMakesValid')).toBe(1);
    expect(v.get('RequiresFeature')).toBe(0); // the Farm’s
  });

  it('a technology is written fresh: its typed columns and needs', () => {
    const t = { ...newTechnology('Sky Lore'), lists: { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } } };
    const v = itemView(t, ctx(project(t)));
    expect(v.sourceType).toBeUndefined();
    expect(v.get('Cost')).toBe(t.columns.Cost);
    expect(v.rows('Technology_PrereqTechs')).toEqual([{ PrereqTech: 'TECH_POTTERY' }]);
  });

  it('a civilization reads its ability as a row of its own', () => {
    const c = newCivilization('Atlantis');
    c.ext.ability.columns = { PrereqTech: 'TECH_SAILING', GreatGeneralRateModifier: 0 };
    c.ext.ability.columns = { ...c.ext.ability.columns, FreeUnit: 'UNITCLASS_SCOUT' };
    c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis', 'Poseidonis', ' ']) };
    const v = itemView(c, ctx(project(c)));
    expect(v.value('Traits', 'PrereqTech')).toBe('TECH_SAILING');
    // Not written (0 is left out): the table's default, which a fresh row does not know here.
    expect(v.value('Traits', 'GreatGeneralRateModifier')).toBeUndefined();
    // The game holds the unit's class.
    expect(v.value('Traits', 'FreeUnit')).toBe('UNITCLASS_SCOUT');
    expect(v.fieldOf('FreeUnit', 'Traits')).toBe('FreeUnit');
    expect(v.rows('Civilization_CityNames').map((r) => r.CityName)).toEqual(['Atlantis', 'Poseidonis']);
  });
});

describe('a cloned-row kind (promotion)', () => {
  it('reads its changes, then its base; "needs none" clears every slot', () => {
    const p = { ...newPromotion('Shock III'), columns: { CityAttack: 30 }, row: { new: 'PROMOTION_SHOCK_2' } };
    const v = itemView(p, ctx(project(p)));
    expect(v.table).toBe('UnitPromotions');
    expect(v.get('CityAttack')).toBe(30);
    expect(v.get('PromotionPrereqOr1')).toBe('PROMOTION_SHOCK_1');
    const none = { ...p, ext: { ...p.ext, noPrereqOr: true } };
    expect(itemView(none, ctx(project(none))).get('PromotionPrereqOr1')).toBeNull();
  });

  it('reads through a base that is this mod\'s own promotion', () => {
    const a = { ...newPromotion('Sky Sight'), columns: { CityAttack: 30 }, row: { new: 'PROMOTION_SHOCK_2' } };
    const b = { ...newPromotion('Sky Sight II'), columns: {}, row: { new: componentTypeName('promotion', a, '') } };
    const p = project(a, b);
    expect(itemView(b, ctx(p)).get('CityAttack')).toBe(30);
    expect(itemView(b, ctx(p)).get('PromotionPrereqOr1')).toBe('PROMOTION_SHOCK_1');
  });
});

describe('a change to a game row', () => {
  it('reads the row as all of this mod\'s changes leave it (the last one wins), then the game\'s', () => {
    const first = change('unit', 'UNIT_ARCHER', (t) => (t.columns = { Range: 3, Combat: 6 }));
    const second = change('unit', 'UNIT_ARCHER', (t) => (t.columns = { Combat: 7 }));
    const p = project(first, second);
    const v = itemView(second, ctx(p));
    expect(v.mode).toBe('existing');
    expect(v.ownType).toBe('UNIT_ARCHER');
    expect(v.get('Combat')).toBe(7);
    expect(v.get('Range')).toBe(3); // the earlier change's
    expect(v.before()?.get('Combat')).toBe(5); // the game's own Archer
    expect(v.get('RangedCombat')).toBe(7); // the game's
    expect(v.changed('Range')).toBe(false);
    // The earlier change sees the same end state: the later UPDATE is what the game keeps.
    expect(itemView(first, ctx(p)).get('Combat')).toBe(7);
    expect(itemView(first, ctx(p)).changed('Combat')).toBe(true);
  });

  it('ends with the game’s list after earlier changes and its edits (a change\'s free promotions are a list, format 7)', () => {
    const first = change('unit', 'UNIT_SPEARMAN', (t) => (t.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }] } }));
    const second = change('unit', 'UNIT_SPEARMAN', (t) => {
      t.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SHOCK_1' }], removed: [{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }] } };
    });
    const v = itemView(second, ctx(project(first, second)));
    expect(promotionsOf(v.keptRows('Unit_FreePromotions'))).toEqual(['PROMOTION_ANTI_MOUNTED_I', 'PROMOTION_DRILL_1']);
    // The game's own free promotion is removed: what a change could not do while they were add-ons.
    expect(promotionsOf(v.rows('Unit_FreePromotions'))).toEqual(['PROMOTION_DRILL_1', 'PROMOTION_SHOCK_1']);
    expect(v.editsList('Unit_FreePromotions')).toBe(true);
    expect(v.fieldOfList('Unit_FreePromotions')).toBe('Unit_FreePromotions');
  });

  it('a promotion change that sets fewer slots clears the rest', () => {
    const t = change('promotion', 'PROMOTION_SHOCK_2', (x) => (x.columns = { PromotionPrereqOr1: 'PROMOTION_DRILL_1' }));
    const v = itemView(t, ctx(project(t)));
    expect(v.get('PromotionPrereqOr1')).toBe('PROMOTION_DRILL_1');
    expect(v.get('PromotionPrereqOr2')).toBeNull();
  });

  it('a change to a game civilization reads its ability as this mod\'s changes leave it', () => {
    const trait = change('trait', 'TRAIT_RIVER_EXPANSION', (t) => (t.columns = { PrereqTech: 'TECH_SAILING' }));
    const civ = change('civilization', 'CIVILIZATION_AMERICA');
    const v = itemView(civ, ctx(project(trait, civ)));
    expect(v.value('Traits', 'PrereqTech')).toBe('TECH_SAILING');
    expect(v.rows('Civilization_CityNames').length).toBe(58);
  });
});

describe('other rows by game name', () => {
  it('this mod\'s own item, else the game’s row after all of this mod\'s changes (the last one wins)', () => {
    const own = { ...newUnit('Bowman'), columns: { RangedCombat: 9 }, row: { new: 'UNIT_ARCHER' } };
    const a = change('unit', 'UNIT_WARRIOR', (t) => (t.columns = { Combat: 9 }));
    const b = change('unit', 'UNIT_WARRIOR', (t) => (t.columns = { Combat: 10 }));
    const p = project(own, a, b);
    expect(viewOfType('Units', 'UNIT_BOWMAN', ctx(p))?.get('RangedCombat')).toBe(9);
    expect(viewOfType('Units', 'UNIT_WARRIOR', ctx(p))?.get('Combat')).toBe(10);
    expect(gameRowView('unit', 'UNIT_WARRIOR', ctx(p)).component).toBeUndefined();
    expect(viewOfType('Technologies', 'TECH_POTTERY', ctx(p))?.rows('Technology_PrereqTechs')).toEqual([{ PrereqTech: 'TECH_AGRICULTURE' }]);
  });
});

describe('the older per-area readers agree: the last change of this mod to a game row wins', () => {
  it('a game project and a game city-state', async () => {
    const { cityStateValue } = await import('../src/core/schema/cityStateValues');
    const a = change('project', 'PROJECT_MANHATTAN_PROJECT', (t) => (t.columns = { Cost: 900 }));
    const b = change('project', 'PROJECT_MANHATTAN_PROJECT', (t) => (t.columns = { Cost: 1000 }));
    const p = project(a, b);
    expect(viewOfType('Projects', 'PROJECT_MANHATTAN_PROJECT', ctx(p))?.get('Cost')).toBe(1000);
    const c = change('cityState', 'MINOR_CIV_GENEVA', (t) => (t.columns = { MinorCivTrait: 'MINOR_TRAIT_MARITIME' }));
    const d = change('cityState', 'MINOR_CIV_GENEVA', (t) => (t.columns = { MinorCivTrait: 'MINOR_TRAIT_MILITARISTIC' }));
    const q = project(c, d);
    expect(cityStateValue(q, 'MINOR_CIV_GENEVA', '')('MinorCivTrait')).toBe('MINOR_TRAIT_MILITARISTIC');
    expect(viewOfType('MinorCivilizations', 'MINOR_CIV_GENEVA', ctx(q))?.get('MinorCivTrait')).toBe('MINOR_TRAIT_MILITARISTIC');
  });
});
