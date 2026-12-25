/**
 * docs/reference/game-code/ruins-victories-congress.md Parts A-D: a new combat type, a new ancient
 * ruin reward, changes to the game's combat types, rewards and natural-wonder placement, and the lists hung on another
 * column of a game table (src/core/schema/listTables.ts). The SQL runs on the real all-DLC export.
 */

import { describe, expect, it } from 'vitest';
import { newGoodyHut, newHandicap, newProject, newPromotion, newTweak, newUnitCombat, newUnit } from '../src/core/factory';
import { packageNeeds, validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { childTableSpec, keptBaseRowsOf } from '../src/core/schema/childTables';
import { gameTableOf, LIST_GAME_TABLES } from '../src/core/schema/listTables';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { areaLayout } from '../src/core/schema/editorLayout';
import { UNIT_COMBATS } from '../src/core/schema/tableFields/choices';
import { GOODIES } from '../src/core/schema/childTables/handicaps';
import { ownChoiceSources } from '../src/core/schema/tableFields/types';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Ruins', 'Test');
  p.components.push(...components);
  return p;
};
const issues = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const change = (area: TweakTarget, row: string, f: (t: TweakComponent) => void = () => {}): TweakComponent => {
  const t = newTweak('Change');
  t.area = area;
  t.row = { existing: row };
  f(t);
  return t;
};
const explain = (p: ModProject, id: string) => generateMod(p).explain.filter((e) => e.componentId === id).flatMap((e) => e.details).join('\n');

describe('lists hung on another column of a game table', () => {
  it('name a game table and its other column, and write that table', () => {
    for (const [list, { table, parent }] of Object.entries(LIST_GAME_TABLES)) {
      expect(gameTableOf(list)).toBe(table);
      expect(childTableSpec(list)!.parent, list).toBe(parent);
    }
    expect(gameTableOf('Unit_Flavors')).toBe('Unit_Flavors');
  });
});

describe('a new combat type (UnitCombatInfos)', () => {
  it('starts as Melee: the promotions Melee units can take, kept as its list', () => {
    const c = newUnitCombat('Mercenaries');
    expect(c.row).toEqual({ new: 'UNITCOMBAT_MELEE' });
    expect(keptBaseRowsOf(childTableSpec('UnitCombat_Promotions')!, 'UNITCOMBAT_MELEE')).toHaveLength(32);
  });

  it('writes its row and the promotion rows of its base by combat type, and nothing aimed at Melee units', () => {
    const c = newUnitCombat('Mercenaries');
    const p = projectOf(c);
    const db = runOnRealDb(p, /^(UnitCombatInfos|UnitPromotions_UnitCombats|UnitPromotions_UnitCombatMods|Building_UnitCombat.*)$/);
    const type = componentTypeName('unitCombat', c, '');
    expect(rows(db, 'SELECT * FROM UnitCombatInfos WHERE Type = ?', type)).toHaveLength(1);
    expect(rows(db, 'SELECT * FROM UnitPromotions_UnitCombats WHERE UnitCombatType = ?', type)).toHaveLength(32);
    expect(rows(db, 'SELECT * FROM UnitPromotions_UnitCombatMods WHERE UnitCombatType = ?', type)).toHaveLength(0);
    expect(rows(db, 'SELECT * FROM Building_UnitCombatFreeExperiences WHERE UnitCombatType = ?', type)).toHaveLength(0);
    expect(issues(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('a promotion added and one removed are rows by combat type; with none left it is warned', () => {
    const c = newUnitCombat('Mercenaries');
    c.lists = { UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_MORALE' }], removed: [{ PromotionType: 'PROMOTION_SHOCK_1' }] } };
    const db = runOnRealDb(projectOf(c), /^(UnitCombatInfos|UnitPromotions_UnitCombats)$/);
    const type = componentTypeName('unitCombat', c, '');
    const promos = rows(db, 'SELECT PromotionType FROM UnitPromotions_UnitCombats WHERE UnitCombatType = ?', type).map((r) => r.PromotionType);
    expect(promos).toContain('PROMOTION_MORALE');
    expect(promos).not.toContain('PROMOTION_SHOCK_1');

    const empty = newUnitCombat('No Promotions');
    empty.lists = { UnitCombat_Promotions: { removed: keptBaseRowsOf(childTableSpec('UnitCombat_Promotions')!, 'UNITCOMBAT_MELEE').map((r) => ({ PromotionType: r.PromotionType! })) } };
    const warned = issues(projectOf(empty), empty.id).find((i) => i.field === 'UnitCombat_Promotions');
    expect(warned?.message).toMatch(/never level up/);
    expect(explain(projectOf(empty), empty.id)).toMatch(/can take no promotion/);
  });

  it('is offered by every unit-type picker, and a unit, a promotion and a building may name it', () => {
    expect(ownChoiceSources(UNIT_COMBATS)).toContain('unitCombat');
    const c = newUnitCombat('Mercenaries');
    const type = componentTypeName('unitCombat', c, '');
    const u = newUnit('Hired Sword');
    u.columns = { CombatClass: type };
    const promo = newPromotion('Paid Well');
    promo.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: type }] } };
    const p = projectOf(c, u, promo);
    const named = validateProject(p).filter((i) => /neither the game nor this mod has|names .* which is not/.test(i.message));
    expect(named).toEqual([]);
    const db = runOnRealDb(p, /^Unit/);
    expect(rows(db, 'SELECT * FROM UnitPromotions_UnitCombats WHERE UnitCombatType = ? AND PromotionType = ?', type, componentTypeName('promotion', promo, ''))).toHaveLength(1);
  });

  it('a change to a game combat type renames it and edits its promotions, nothing else', () => {
    const info = tweakTargetInfo('unitCombat');
    expect(info.columns).toEqual(['Description']);
    const t = change('unitCombat', 'UNITCOMBAT_MOUNTED', (x) => {
      x.texts = { Description: 'Riders' };
      x.lists = { UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_MORALE' }] } };
    });
    const db = runOnRealDb(projectOf(t), /^(UnitCombatInfos|UnitPromotions_UnitCombats)$/);
    expect(rows(db, "SELECT * FROM UnitPromotions_UnitCombats WHERE UnitCombatType = 'UNITCOMBAT_MOUNTED' AND PromotionType = 'PROMOTION_MORALE'")).toHaveLength(1);
    expect(String(rows(db, "SELECT Description FROM UnitCombatInfos WHERE Type = 'UNITCOMBAT_MOUNTED'")[0]!.Description)).toMatch(/^TXT_KEY_.*5CAM_NAME$/);
  });
});

describe('a new ancient ruin reward (GoodyHuts)', () => {
  it('starts as Culture, on every difficulty level Culture is on, with its name as the Shoshone line and its own message', () => {
    const c = newGoodyHut('Forty Faith');
    c.columns = { Culture: 0, Faith: 40 };
    c.texts = { Description: 'The ruins hold 40 Faith!' };
    const p = projectOf(c);
    const db = runOnRealDb(p, /^(GoodyHuts|HandicapInfo_Goodies)$/);
    const type = componentTypeName('goodyHut', c, '');
    const [row] = rows(db, 'SELECT * FROM GoodyHuts WHERE Type = ?', type);
    expect(row!.Faith).toBe(40);
    expect(row!.Culture).toBe(0);
    expect(row!.ID).toBe(20);
    expect(String(row!.ChooseDescription)).not.toBe('TXT_KEY_GOODY_CHOOSE_CULTURE');
    expect(String(row!.Description)).not.toBe('TXT_KEY_GOODY_CULTURE');
    expect(rows(db, 'SELECT HandicapType FROM HandicapInfo_Goodies WHERE GoodyType = ?', type)).toHaveLength(9);
    expect(issues(p, c.id)).toEqual([]);
    expect(explain(p, c.id)).toMatch(/Ruins give it at: Settler, .*AI Default/);
  });

  it('on no difficulty level it is warned: no ruin gives it', () => {
    const c = newGoodyHut('Nowhere');
    c.row = { new: 'GOODY_WARRIOR' };
    const p = projectOf(c);
    expect(issues(p, c.id).find((i) => i.field === 'Goody_Handicaps')?.message).toMatch(/no ruin ever gives it/);
    expect(explain(p, c.id)).toMatch(/It is on no difficulty level/);
  });

  it('a difficulty level of this mod may list it, from either side', () => {
    const c = newGoodyHut('Forty Faith');
    const h = newHandicap('Easy Street');
    const hType = componentTypeName('handicap', h, '');
    const type = componentTypeName('goodyHut', c, '');
    c.lists = { Goody_Handicaps: { added: [{ HandicapType: hType }] } };
    h.lists = { HandicapInfo_Goodies: { added: [{ GoodyType: type }] } };
    expect(ownChoiceSources(childTableSpec('HandicapInfo_Goodies')!.columns[0]!.ref)).toContain('goodyHut');
    const p = projectOf(h, c);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(GoodyHuts|HandicapInfo.*)$/);
    expect(rows(db, 'SELECT * FROM HandicapInfo_Goodies WHERE GoodyType = ? AND HandicapType = ?', type, hType).length).toBeGreaterThanOrEqual(1);
  });

  it('refuses faith for a religion mixed with any other effect', () => {
    const c = newGoodyHut('Mixed');
    c.row = { new: 'GOODY_PANTHEON_FAITH' };
    c.columns = { UnitClass: 'UNITCLASS_WARRIOR' };
    const e = issues(projectOf(c), c.id).find((i) => i.field === 'PantheonFaith');
    expect(e?.severity).toBe('error');
    expect(e?.message).toMatch(/skips every later check/);
  });

  it('warns when its message shows no amount, a bad outcome alone, barbarians that never come and empty rolls', () => {
    const c = newGoodyHut('Gold Pile');
    c.columns = { Culture: 0, Gold: 30 };
    c.texts = { Description: 'Gold!' };
    expect(issues(projectOf(c), c.id).some((i) => i.field === 'texts.Description' && /shows no amount/.test(i.message))).toBe(true);
    c.texts = { Description: 'You find 30 Gold!' };
    expect(issues(projectOf(c), c.id).some((i) => /shows no amount/.test(i.message))).toBe(false);

    const bad = newGoodyHut('Bad');
    bad.columns = { Culture: 0, Bad: 1 };
    expect(issues(projectOf(bad), bad.id).some((i) => i.field === 'Bad' && /does nothing by itself/.test(i.message))).toBe(true);

    const barbs = newGoodyHut('Barbs');
    barbs.columns = { Culture: 0, BarbarianUnitClass: 'UNITCLASS_WARRIOR', MinBarbarians: 0, BarbarianUnitProb: 50 };
    expect(issues(projectOf(barbs), barbs.id).some((i) => i.field === 'MinBarbarians')).toBe(true);

    const rolls = newGoodyHut('Rolls');
    rolls.columns = { Culture: 0, Gold: 10, NumGoldRandRolls: 3, GoldRandAmount: 0 };
    rolls.texts = { Description: '10 gold' };
    expect(issues(projectOf(rolls), rolls.id).some((i) => i.field === 'GoldRandAmount')).toBe(true);
  });

  it('the game’s Gold reward needs no amount in words; a change to it updates the row', () => {
    const t = change('goodyHut', 'GOODY_GOLD', (x) => {
      x.columns = { Gold: 200, NumGoldRandRolls: 0 };
    });
    const p = projectOf(t);
    expect(issues(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, /^GoodyHuts$/);
    expect(rows(db, "SELECT Gold, NumGoldRandRolls FROM GoodyHuts WHERE Type = 'GOODY_GOLD'")[0]).toEqual({ Gold: 200, NumGoldRandRolls: 0 });
  });

  it('a change to a game reward puts it on a difficulty level (the High gold reward, on no level in the game)', () => {
    const t = change('goodyHut', 'GOODY_HIGH_GOLD', (x) => {
      x.lists = { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_PRINCE' }] } };
    });
    const db = runOnRealDb(projectOf(t), /^(GoodyHuts|HandicapInfo_Goodies)$/);
    expect(rows(db, "SELECT * FROM HandicapInfo_Goodies WHERE GoodyType = 'GOODY_HIGH_GOLD' AND HandicapType = 'HANDICAP_PRINCE'")).toHaveLength(1);
  });

  it('offers every game reward in the change area, grouped by where ruins give it', () => {
    const groups = tweakTargetInfo('goodyHut').groups;
    expect(groups.flatMap((g) => g.options.map((o) => o.value)).sort()).toEqual(GOODIES.map((g) => g.value).sort());
    expect(groups[0]!.options).toHaveLength(9);
  });
});

describe('a difficulty level and a reward of this mod, in either file order (HandicapInfo_Goodies from both sides)', () => {
  const RE = /^(GoodyHuts|HandicapInfo.*)$/;
  const pair = () => {
    const h = newHandicap('Gentle');
    h.row = { new: 'HANDICAP_SETTLER' };
    const r = newGoodyHut('Forty Faith');
    r.columns = { Culture: 0, Faith: 40 };
    r.texts = { Description: 'The ruins hold 40 Faith!' };
    return { h, r, hType: componentTypeName('handicap', h, ''), rType: componentTypeName('goodyHut', r, '') };
  };
  const levelRewards = (p: ModProject, hType: string) => rows(runOnRealDb(p, RE), 'SELECT GoodyType FROM HandicapInfo_Goodies WHERE HandicapType = ? ORDER BY GoodyType', hType).map((x) => x.GoodyType);
  const settler = (): string[] => rows(runOnRealDb(projectOf(), RE), "SELECT GoodyType FROM HandicapInfo_Goodies WHERE HandicapType = 'HANDICAP_SETTLER' ORDER BY GoodyType").map((x) => String(x.GoodyType));

  it('a new level starts with its base level as this mod leaves it (a reward of this mod on it too), whichever file runs first', () => {
    for (const order of ['level first', 'reward first']) {
      const { h, r, hType, rType } = pair();
      const p = order === 'level first' ? projectOf(h, r) : projectOf(r, h);
      expect(levelRewards(p, hType), order).toEqual([...settler(), rType].sort());
      // Taken off Settler, it is still on the new level: it starts from Culture as this mod leaves it, and Culture is on
      // the new level (a copy of Settler's). Taken off the new level too, it is gone.
      r.lists = { Goody_Handicaps: { removed: [{ HandicapType: 'HANDICAP_SETTLER' }] } };
      expect(levelRewards(p, hType), order).toEqual([...settler(), rType].sort());
      r.lists = { Goody_Handicaps: { removed: [{ HandicapType: 'HANDICAP_SETTLER' }, { HandicapType: hType }] } };
      expect(levelRewards(p, hType), order).toEqual(settler());
    }
  });

  it('a row either side’s list adds is there in both orders, and each side says so', () => {
    for (const order of ['level first', 'reward first']) {
      // The reward names the level.
      const a = pair();
      a.r.lists = { Goody_Handicaps: { added: [{ HandicapType: a.hType }] } };
      const pa = order === 'level first' ? projectOf(a.h, a.r) : projectOf(a.r, a.h);
      expect(levelRewards(pa, a.hType), order).toEqual([...settler(), a.rType].sort());
      expect(explain(pa, a.h.id), order).toMatch(/also give “Forty Faith”/);
      // The level names the reward, which removed every level it started with.
      const b = pair();
      b.h.lists = { HandicapInfo_Goodies: { added: [{ GoodyType: b.rType }] } };
      b.r.lists = { Goody_Handicaps: { removed: keptBaseRowsOf(childTableSpec('Goody_Handicaps')!, 'GOODY_CULTURE').map((x) => ({ HandicapType: x.HandicapType! })) } };
      const pb = order === 'level first' ? projectOf(b.h, b.r) : projectOf(b.r, b.h);
      expect(levelRewards(pb, b.hType), order).toEqual([...settler(), b.rType].sort());
      expect(explain(pb, b.r.id), order).toMatch(/at “Gentle”, whose own list/);
    }
  });

  it('a level that starts with no copied effects starts with no rewards', () => {
    const { h, hType } = pair();
    h.row = { new: 'HANDICAP_SETTLER', noCopiedEffects: true };
    expect(levelRewards(projectOf(h), hType)).toEqual([]);
  });
});

describe('the two lists of one game table see each other', () => {
  const RE = /^(UnitPromotions.*|UnitCombatInfos|GoodyHuts|HandicapInfo.*)$/;
  it('a row one side adds and the other takes out is an error on both (Mounted and Morale; Prince and Culture)', () => {
    const a = change('unitCombat', 'UNITCOMBAT_MOUNTED', (x) => (x.lists = { UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_MORALE' }] } }));
    const b = change('promotion', 'PROMOTION_MORALE', (x) => (x.lists = { UnitPromotions_UnitCombats: { removed: [{ UnitCombatType: 'UNITCOMBAT_MOUNTED' }] } }));
    const p = projectOf(a, b);
    expect(issues(p, a.id).find((i) => i.field === 'UnitCombat_Promotions' && /removes /.test(i.message))?.severity).toBe('error');
    expect(issues(p, b.id).find((i) => i.field === 'UnitPromotions_UnitCombats' && /adds/.test(i.message))?.severity).toBe('error');
    const h = change('handicap', 'HANDICAP_PRINCE', (x) => (x.lists = { HandicapInfo_Goodies: { removed: [{ GoodyType: 'GOODY_CULTURE' }] } }));
    const g = change('goodyHut', 'GOODY_CULTURE', (x) => (x.lists = { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_PRINCE' }] } }));
    expect(validateProject(projectOf(h, g)).filter((i) => i.severity === 'error' && /Only one of the two would count/.test(i.message))).toHaveLength(2);
  });

  it('a row both ways names an item of this mod by its name, and its problem goes to the row', () => {
    const paid = newPromotion('Paid Well');
    paid.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_ARCHER' }, { UnitCombatType: 'UNITCOMBAT_MELEE' }] } };
    const melee = change('unitCombat', 'UNITCOMBAT_MELEE', (x) => (x.lists = { UnitCombat_Promotions: { removed: [{ PromotionType: componentTypeName('promotion', paid, '') }] } }));
    const p = projectOf(paid, melee);
    const onChange = issues(p, melee.id).find((i) => /Only one of the two would count/.test(i.message))!;
    expect(onChange.message).toContain('Paid Well');
    expect(onChange.message).not.toMatch(/PROMOTION_/);
    // Its removal is no row it adds: the list, no row.
    expect(onChange.row).toBeUndefined();
    const onPromotion = issues(p, paid.id).find((i) => /Only one of the two would count/.test(i.message))!;
    expect([onPromotion.field, onPromotion.row]).toEqual(['UnitPromotions_UnitCombats', 1]);
  });

  it('a combat type the promotion side gives a promotion is not told it can take none (Carrier)', () => {
    const strip = change('unitCombat', 'UNITCOMBAT_CARRIER', (x) => (x.lists = { UnitCombat_Promotions: { removed: keptBaseRowsOf(childTableSpec('UnitCombat_Promotions')!, 'UNITCOMBAT_CARRIER').map((r) => ({ PromotionType: r.PromotionType! })) } }));
    const give = change('promotion', 'PROMOTION_MORALE', (x) => (x.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_CARRIER' }] } }));
    for (const p of [projectOf(strip, give), projectOf(give, strip)]) {
      expect(issues(p, strip.id).some((i) => /never level up/.test(i.message))).toBe(false);
      expect(rows(runOnRealDb(p, RE), "SELECT PromotionType FROM UnitPromotions_UnitCombats WHERE UnitCombatType = 'UNITCOMBAT_CARRIER'")).toEqual([{ PromotionType: 'PROMOTION_MORALE' }]);
    }
  });

  it('a new combat type and a new promotion: the game gets what each list says, in both orders, and each sees the other', () => {
    for (const order of [0, 1]) {
      const u = newUnitCombat('Mercs');
      const promo = newPromotion('Paid Well');
      promo.row = { new: 'PROMOTION_SHOCK_1' };
      const uType = componentTypeName('unitCombat', u, '');
      const pType = componentTypeName('promotion', promo, '');
      const p = order ? projectOf(promo, u) : projectOf(u, promo);
      // Each starts from its base as this mod leaves it: Melee units can take Paid Well (a copy of Shock I), so Mercs can.
      expect(rows(runOnRealDb(p, RE), 'SELECT * FROM UnitPromotions_UnitCombats WHERE UnitCombatType = ? AND PromotionType = ?', uType, pType), String(order)).toHaveLength(1);
      expect(explain(p, u.id)).toMatch(/can take 33 promotions/);
      // The promotion takes Mercs off its own list: that leaves only its own row unwritten; Mercs still writes it (no error).
      promo.lists = { UnitPromotions_UnitCombats: { removed: [{ UnitCombatType: uType }] } };
      expect(rows(runOnRealDb(p, RE), 'SELECT * FROM UnitPromotions_UnitCombats WHERE UnitCombatType = ? AND PromotionType = ?', uType, pType), String(order)).toHaveLength(1);
      expect(validateProject(p).filter((i) => i.severity === 'error'), String(order)).toEqual([]);
    }
  });

  it('a change to Prince sees this mod’s reward on Prince (its rows include it)', async () => {
    const { gameRowView } = await import('../src/core/itemView');
    const r = newGoodyHut('Forty Faith');
    r.lists = { Goody_Handicaps: { removed: keptBaseRowsOf(childTableSpec('Goody_Handicaps')!, 'GOODY_CULTURE').filter((x) => x.HandicapType !== 'HANDICAP_PRINCE').map((x) => ({ HandicapType: x.HandicapType! })) } };
    const p = projectOf(r);
    const prince = gameRowView('handicap', 'HANDICAP_PRINCE', { project: p, prefix: '' }).rows('HandicapInfo_Goodies').map((x) => x.GoodyType);
    expect(prince).toContain(componentTypeName('goodyHut', r, ''));
    const king = gameRowView('handicap', 'HANDICAP_KING', { project: p, prefix: '' }).rows('HandicapInfo_Goodies').map((x) => x.GoodyType);
    expect(king).not.toContain(componentTypeName('goodyHut', r, ''));
  });
});

describe('where a new map places a natural wonder (Natural_Wonder_Placement)', () => {
  it('offers the 17 natural wonders, keyed by their feature, with no new rows', () => {
    const info = tweakTargetInfo('naturalWonder');
    expect(info.types.size).toBe(17);
    expect(info.keyColumn).toBe('NaturalWonderType');
    expect(info.columns).not.toContain('NaturalWonderType');
    expect(info.hidden.map((h) => h.column).sort()).toEqual(['AdjacentTilesRequireDeepWater', 'EligibilityMethodNumber', 'TileChangesMethodNumber']);
    expect(info.note).toMatch(/5CAM cannot make a natural wonder of your own/);
    // The note is a part of the editor like any area's own (changeHooks), first on Basics.
    expect(info.changeHooks?.[0]).toEqual({ tab: 'basics', id: 'tweak.areaNote', first: true });
    const basics = areaLayout('naturalWonder', 'change')!.tabs.find((t) => t.id === 'basics')!;
    expect(basics.slots[0]).toMatchObject({ t: 'hook', id: 'tweak.areaNote' });
  });

  it('updates the wonder’s row by its feature', () => {
    const t = change('naturalWonder', 'FEATURE_FUJI', (x) => {
      x.columns = { OccurrenceFrequency: 20, CoreTileCanBeDesert: 1 };
    });
    const p = projectOf(t);
    // Fuji turns its tile to grassland once placed: allowed on desert, it is never seen on desert.
    expect(issues(p, t.id).map((i) => i.field)).toEqual(['ChangeCoreTileTerrainToGrass']);
    const db = runOnRealDb(p, /^Natural_Wonder_Placement$/);
    expect(rows(db, "SELECT OccurrenceFrequency, CoreTileCanBeDesert FROM Natural_Wonder_Placement WHERE NaturalWonderType = 'FEATURE_FUJI'")[0]).toEqual({ OccurrenceFrequency: 20, CoreTileCanBeDesert: 1 });
  });

  it('warns at rules that leave it never placed or that the map does not read', () => {
    const never = change('naturalWonder', 'FEATURE_FUJI', (x) => {
      x.columns = { OccurrenceFrequency: 0 };
    });
    expect(issues(projectOf(never), never.id).some((i) => i.field === 'OccurrenceFrequency')).toBe(true);
    const tile = change('naturalWonder', 'FEATURE_CRATER', (x) => {
      x.columns = { CoreTileCanBeAnyTerrainType: 0, CoreTileCanBeDesert: 0, CoreTileCanBeTundra: 0 };
    });
    expect(issues(projectOf(tile), tile.id).some((i) => i.field === 'CoreTileCanBeAnyTerrainType' && /never places it/.test(i.message))).toBe(true);
    const both = change('naturalWonder', 'FEATURE_FUJI', (x) => {
      x.columns = { RequireFreshWater: 1 };
    });
    expect(issues(projectOf(both), both.id).some((i) => i.field === 'AvoidFreshWater' && /reads only/.test(i.message))).toBe(true);
    const seven = change('naturalWonder', 'FEATURE_FUJI', (x) => {
      x.columns = { AdjacentTilesCareAboutPlotTypes: 1, AdjacentTilesRequireHills: 1, RequiredNumberOfAdjacentHills: 7 };
    });
    expect(issues(projectOf(seven), seven.id).some((i) => i.field === 'RequiredNumberOfAdjacentHills')).toBe(true);
  });

  it('a common feature made a natural wonder is warned (the map matches rules to wonders by order)', () => {
    const t = change('feature', 'FEATURE_FOREST', (x) => {
      x.columns = { NaturalWonder: 1 };
    });
    expect(issues(projectOf(t), t.id).some((i) => i.field === 'NaturalWonder' && /no placement rules/.test(i.message))).toBe(true);
    const wonder = change('feature', 'FEATURE_FUJI', (x) => {
      x.columns = { FirstFinderGold: 200 };
    });
    expect(issues(projectOf(wonder), wonder.id).some((i) => /no placement rules/.test(i.message))).toBe(false);
  });
});

describe('the purchase-cost lists (HurryInfos, left out)', () => {
  it('offer only Gold, and warn at a Population row', () => {
    const col = childTableSpec('Policy_HurryModifiers')!.columns.find((c) => c.column === 'HurryType')!;
    expect(col.ref?.options?.map((o) => o.value)).toEqual(['HURRY_GOLD']);
    const t = change('policy', 'POLICY_MERCANTILISM', (x) => {
      x.lists = { Policy_HurryModifiers: { added: [{ HurryType: 'HURRY_POPULATION', HurryCostModifier: -10 }] } };
    });
    const w = issues(projectOf(t), t.id).find((i) => /only gold works here/.test(i.message));
    expect(w?.severity).toBe('warning');
  });
});

describe('the game’s own quirks, said or refused', () => {
  it('the ocean’s "needs" switch is hidden; its count is read under the grassland one', () => {
    expect(tweakTargetInfo('naturalWonder').hidden.map((h) => h.column)).toContain('AdjacentTilesRequireDeepWater');
    const t = change('naturalWonder', 'FEATURE_FUJI', (x) => (x.columns = { AdjacentTilesCareAboutTerrainTypes: 1, AdjacentTilesRequireGrass: 1, RequiredNumberOfAdjacentDeepWater: 7 }));
    expect(issues(projectOf(t), t.id).some((i) => i.field === 'RequiredNumberOfAdjacentDeepWater')).toBe(true);
    const off = change('naturalWonder', 'FEATURE_FUJI', (x) => (x.columns = { AdjacentTilesCareAboutTerrainTypes: 1, RequiredNumberOfAdjacentDeepWater: 7 }));
    expect(issues(projectOf(off), off.id).some((i) => i.field === 'RequiredNumberOfAdjacentDeepWater')).toBe(false);
  });

  it('Low and High gold share only the Gold reward’s words among the game’s rewards (GOODY_SHARED_TEXT, from the CSV)', async () => {
    const { GOODY_SHARED_TEXT, GOODY_AMOUNT_SHOWN } = await import('../src/core/schema/tableFields/goodyHuts');
    const { readFileSync } = await import('node:fs');
    const lines = readFileSync('docs/reference/civ5db/GoodyHuts.csv', 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
    const desc = new Map(lines.map((l) => [l[1]!, l[2]!]));
    const shared = lines.filter((l) => !(GOODY_AMOUNT_SHOWN as readonly string[]).includes(l[1]!) && GOODY_AMOUNT_SHOWN.some((g) => desc.get(g) === l[2])).map((l) => l[1]);
    expect(shared.sort()).toEqual(Object.keys(GOODY_SHARED_TEXT).sort());
    // Put on a level from the level's side too, it is warned there.
    const prince = change('handicap', 'HANDICAP_PRINCE', (x) => (x.lists = { HandicapInfo_Goodies: { added: [{ GoodyType: 'GOODY_LOW_GOLD' }] } }));
    expect(issues(projectOf(prince), prince.id).some((i) => /gap unfilled/.test(i.message))).toBe(true);
    // New words for it end the warning.
    const words = change('goodyHut', 'GOODY_LOW_GOLD', (x) => (x.texts = { Description: 'You find 30 gold.' }));
    expect(issues(projectOf(prince, words), prince.id).some((i) => /gap unfilled/.test(i.message))).toBe(false);
  });

  it('a new reward’s message is checked as written, with no amount box set', () => {
    const r = newGoodyHut('Treasure');
    r.texts = { Description: 'Treasure!' };
    expect(issues(projectOf(r), r.id).some((i) => i.field === 'texts.Description' && /shows no amount/.test(i.message))).toBe(true);
    // The default message says the amount.
    expect(issues(projectOf(newGoodyHut('Default')), newGoodyHut('x').id)).toEqual([]);
  });

  it('faith for a pantheon with experience or healing is no error (those are checked first)', () => {
    const r = newGoodyHut('Blessing');
    r.row = { new: 'GOODY_PANTHEON_FAITH' };
    r.columns = { Experience: 5 };
    expect(issues(projectOf(r), r.id).some((i) => i.severity === 'error')).toBe(false);
  });

  it('the preview says everything a reward gives, the kept base effect included, and a change to a wonder says what it changes', () => {
    const r = newGoodyHut('Gold Pile');
    r.columns = { Gold: 100 };
    r.texts = { Description: 'You find 100 gold.' };
    expect(explain(projectOf(r), r.id)).toMatch(/Gives: 100 gold, 20 culture\./);
    expect(issues(projectOf(r), r.id).some((i) => /still culture/.test(i.message))).toBe(true);
    const t = change('goodyHut', 'GOODY_GOLD', (x) => (x.columns = { NumGoldRandRolls: 0 }));
    expect(explain(projectOf(t), t.id)).toMatch(/It gives: 50 gold\./);
    const w = change('naturalWonder', 'FEATURE_FUJI', (x) => (x.columns = { OccurrenceFrequency: 5 }));
    expect(explain(projectOf(w), w.id)).toMatch(/Changes where a new map places Mt\. Fuji/);
  });

  it('a land unit of a combat type with no Embarkation is warned', () => {
    const t = newUnitCombat('Landlocked');
    t.lists = { UnitCombat_Promotions: { removed: [{ PromotionType: 'PROMOTION_EMBARKATION' }] } };
    const u = newUnit('Pikeman Two');
    u.columns = { CombatClass: componentTypeName('unitCombat', t, '') };
    expect(issues(projectOf(t, u), u.id).find((i) => i.field === 'CombatClass')?.message).toMatch(/can never board a ship/);
  });

  it('the purchase-cost list starts a new row at Gold, its only choice', async () => {
    const { childTableSpec: spec } = await import('../src/core/schema/childTables');
    expect(spec('Building_HurryModifiers')!.columns.find((c) => c.column === 'HurryType')!.ref?.options).toEqual([{ value: 'HURRY_GOLD', label: 'Gold' }]);
  });
});

describe('loops, bases this mod changes and messages left blank', () => {
  const RE = /^(UnitCombatInfos|UnitPromotions.*|GoodyHuts|HandicapInfo.*)$/;
  it('a loop through adds from both sides drops no derived item’s row, in either order', () => {
    const U1 = newUnitCombat('Uone');
    const U2 = newUnitCombat('Utwo');
    const P = newPromotion('Pone');
    const u1 = componentTypeName('unitCombat', U1, '');
    const u2 = componentTypeName('unitCombat', U2, '');
    U2.row = { new: u1 };
    U1.lists = { UnitCombat_Promotions: { added: [{ PromotionType: componentTypeName('promotion', P, '') }] } };
    P.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: u2 }] } };
    for (const order of [[U1, U2, P], [P, U1, U2], [U2, P, U1]]) {
      const p = projectOf(...order);
      expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
      const db = runOnRealDb(p, RE);
      expect(rows(db, 'SELECT Type FROM UnitCombatInfos WHERE Type = ?', u2)).toHaveLength(1);
    }
  });

  it('a loop that still goes through a base is an error, not a lost row', () => {
    const P1 = newPromotion('Pone');
    const P2 = newPromotion('Ptwo');
    P2.row = { new: componentTypeName('promotion', P1, '') };
    P1.lists = { UnitPromotions_PostCombatRandomPromotion: { added: [{ NewPromotion: componentTypeName('promotion', P2, '') }] } };
    const errs = validateProject(projectOf(P1, P2)).filter((i) => i.severity === 'error' && i.field === 'row');
    expect(errs.map((i) => i.message).join('\n')).toMatch(/no order of the mod’s files writes both|no order of the mod's files writes both/);
  });

  it('a new item starts from its base as this mod leaves it (Drill I changed, Prince without Culture, Melee given a promotion)', () => {
    const drill = change('promotion', 'PROMOTION_DRILL_1', (x) => (x.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_ARCHER' }], removed: [{ UnitCombatType: 'UNITCOMBAT_MELEE' }] } }));
    const np = newPromotion('Drill Copy');
    np.row = { new: 'PROMOTION_DRILL_1' };
    const prince = change('handicap', 'HANDICAP_PRINCE', (x) => (x.lists = { HandicapInfo_Goodies: { removed: [{ GoodyType: 'GOODY_CULTURE' }] } }));
    const nh = newHandicap('Noble');
    nh.row = { new: 'HANDICAP_PRINCE' };
    const morale = change('promotion', 'PROMOTION_EMBARKATION', (x) => (x.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_CARRIER' }] } }));
    const giveMelee = newPromotion('Melee Gift');
    giveMelee.row = { new: 'PROMOTION_DRILL_1' };
    giveMelee.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE' }] } };
    const nu = newUnitCombat('Mercs');
    for (const order of [[drill, np, prince, nh, morale, giveMelee, nu], [nu, giveMelee, morale, nh, prince, np, drill]]) {
      const p = projectOf(...order);
      const db = runOnRealDb(p, RE);
      const npTypes = rows(db, 'SELECT UnitCombatType FROM UnitPromotions_UnitCombats WHERE PromotionType = ?', componentTypeName('promotion', np, '')).map((r) => r.UnitCombatType);
      expect(npTypes).toContain('UNITCOMBAT_ARCHER');
      expect(npTypes).not.toContain('UNITCOMBAT_MELEE');
      expect(rows(db, 'SELECT * FROM HandicapInfo_Goodies WHERE HandicapType = ? AND GoodyType = ?', componentTypeName('handicap', nh, ''), 'GOODY_CULTURE')).toEqual([]);
      expect(rows(db, 'SELECT * FROM UnitPromotions_UnitCombats WHERE UnitCombatType = ? AND PromotionType = ?', componentTypeName('unitCombat', nu, ''), componentTypeName('promotion', giveMelee, ''))).toHaveLength(1);
    }
  });

  it('a new reward’s message is written from what it gives when left blank, and words with stale numbers are warned', () => {
    const r = newGoodyHut('Forty Faith');
    r.columns = { Culture: 0, Faith: 40 };
    expect(issues(projectOf(r), r.id)).toEqual([]);
    expect(generateMod(projectOf(r)).files.find((f) => f.path.endsWith('GameText.xml'))!.content).toContain('You find 40 Faith in the ruins!');
    for (const [columns, words] of [
      [{ Healing: 100 }, 'Your unit rests in the ruins and heals 100 hit points.'],
      [{ RevealNearbyBarbariansRange: 10 }, 'The ruins show where barbarians camp nearby.'],
      [{ Gold: 20, Culture: 5, UnitClass: 'UNITCLASS_WORKER' }, 'You find 20 Gold and 5 Culture in the ruins! A Worker in the ruins joins you!'],
    ] as const) {
      const other = newGoodyHut('Other');
      other.columns = { Culture: 0, ...columns };
      expect(generateMod(projectOf(other)).files.find((f) => f.path.endsWith('GameText.xml'))!.content).toContain(words);
    }
    r.texts = { Description: 'You find 20 Culture in the ruins!' };
    expect(issues(projectOf(r), r.id).find((i) => i.field === 'texts.Description')?.message).toMatch(/says 20, but it gives 40 faith/);
  });

  it('the Great Barrier Reef and the Rock of Gibraltar: their placement rules are not checked, as the map does not read them', async () => {
    const { NATURAL_WONDERS_OWN_METHOD } = await import('../src/core/schema/tableFields/naturalWonders');
    const { readFileSync } = await import('node:fs');
    const [head, ...lines] = readFileSync('docs/reference/civ5db/Natural_Wonder_Placement.csv', 'utf8').trim().split(/\r?\n/).map((l) => l.split(','));
    const at = (c: string) => head!.indexOf(c);
    expect(lines.filter((l) => l[at('EligibilityMethodNumber')] !== '-1').map((l) => l[at('NaturalWonderType')]).sort()).toEqual([...NATURAL_WONDERS_OWN_METHOD].sort());
    const t = change('naturalWonder', 'FEATURE_REEF', (x) => (x.columns = { CoreTileCanBeAnyTerrainType: 0, CoreTileCanBeGrass: 0, CoreTileCanBeShallowWater: 0, AdjacentTilesCareAboutPlotTypes: 1, AdjacentTilesRequireHills: 1, RequiredNumberOfAdjacentHills: 9 }));
    expect(issues(projectOf(t), t.id)).toEqual([]);
  });
});


describe('what players need', () => {
  it('a combat type based on a Brave New World one, a change to a Gods & Kings reward and to a Brave New World natural wonder each need their expansion', () => {
    const carrier = newUnitCombat('Flat Tops');
    carrier.row = { new: 'UNITCOMBAT_CARRIER' };
    const faith = change('goodyHut', 'GOODY_PANTHEON_FAITH', (x) => (x.columns = { PantheonFaith: 1 }));
    const kili = change('naturalWonder', 'FEATURE_KILIMANJARO', (x) => (x.columns = { OccurrenceFrequency: 20 }));
    for (const [c, label] of [
      [carrier, /^Brave New World/],
      // Either expansion ships it: one is required, the other named as the alternative.
      [faith, /^(Gods & Kings|Brave New World)/],
      [kili, /^Brave New World/],
    ] as const) {
      const needs = packageNeeds(projectOf(c)).filter((n) => n.reasons.some((r) => r.componentId === c.id));
      expect(needs.map((n) => n.package.label), c.name).toEqual([expect.stringMatching(label)]);
    }
  });
});
