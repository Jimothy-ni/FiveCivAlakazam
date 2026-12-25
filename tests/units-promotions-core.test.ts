/**
 * The engine half of the unit and promotion editors: the child rows a unit or
 * promotion adds or removes, run on the game's real tables; the promotion's
 * "needs one of these first" list written whole; and the warnings for a unit or
 * promotion that would be silently broken.
 */
import { noteBeside } from './support/reasonNotes';
import { describe, it, expect } from 'vitest';
import { newProject, newPromotion, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import { validateProject } from '../src/core/validate';
import type { ModComponent, ModProject, PromotionComponent, UnitComponent, ValidationIssue } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { kindOf } from '../src/core/types';
import { PROMOTIONS_FIELDS } from '../src/core/schema/tableFields/promotions';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { areaTexts } from '../src/core/schema/areas';

const UNIT_TABLES = /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts|UnitPromotions)$/;
const PROMOTION_TABLES = /^(UnitPromotions|UnitPromotions_.*)$/;

function project(...components: ModComponent[]): ModProject {
  const p = newProject('P2', 'T');
  p.components.push(...components);
  return p;
}
const typeOf = (p: ModProject, c: ModComponent) => componentTypeName(kindOf(c) as 'unit', c, normalizeTypePrefix(p.properties.typePrefix));
const unit = (name: string, base: string, edit: Partial<UnitComponent> = {}): UnitComponent => ({ ...newUnit(name), row: { new: base }, ...edit });
const promotion = (name: string, base: string, edit: Partial<PromotionComponent> = {}): PromotionComponent => ({ ...newPromotion(name), row: { new: base }, ...edit });
const issuesOf = (p: ModProject, c: ModComponent): ValidationIssue[] => validateProject(p).filter((i) => i.componentId === c.id);

describe('unit child rows on the real tables', () => {
  it('a Swordsman that needs no Iron, upgrades to the Knight, needs a University and drops a promotion', () => {
    const u = unit('Legionary', 'UNIT_SWORDSMAN', {
      lists: {
        Unit_ResourceQuantityRequirements: { removed: [{ ResourceType: 'RESOURCE_IRON' }] },
        Unit_ClassUpgrades: { added: [{ UnitClassType: 'UNITCLASS_KNIGHT' }], removed: [{ UnitClassType: 'UNITCLASS_LONGSWORDSMAN' }] },
        Unit_BuildingClassRequireds: { added: [{ BuildingClassType: 'BUILDINGCLASS_UNIVERSITY' }] },
      },
    });
    const pike = unit('Pike', 'UNIT_SPEARMAN', { lists: { Unit_FreePromotions: { removed: [{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }] } } });
    const p = project(u, pike);
    expect(issuesOf(p, u).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, UNIT_TABLES);
    const t = typeOf(p, u);
    expect(rows(db, 'SELECT * FROM Unit_ResourceQuantityRequirements WHERE UnitType = ?', t)).toEqual([]);
    expect(rows(db, 'SELECT UnitClassType FROM Unit_ClassUpgrades WHERE UnitType = ?', t)).toEqual([{ UnitClassType: 'UNITCLASS_KNIGHT' }]);
    expect(rows(db, 'SELECT BuildingClassType FROM Unit_BuildingClassRequireds WHERE UnitType = ?', t)).toEqual([{ BuildingClassType: 'BUILDINGCLASS_UNIVERSITY' }]);
    expect(rows(db, 'SELECT PromotionType FROM Unit_FreePromotions WHERE UnitType = ?', typeOf(p, pike))).toEqual([]);
    // The Spearman itself keeps its promotion.
    expect(rows(db, "SELECT PromotionType FROM Unit_FreePromotions WHERE UnitType = 'UNIT_SPEARMAN'")).toEqual([{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }]);
    db.close();
  });

  it('the new columns of the Type and role tab write game values', () => {
    const u = unit('Raider', 'UNIT_WARRIOR', { columns: { CombatClass: 'UNITCOMBAT_MOUNTED', GoodyHutUpgradeUnitClass: 'UNITCLASS_HORSEMAN', Range: 0 } });
    const p = project(u);
    expect(issuesOf(p, u)).toEqual([]);
    const db = runOnRealDb(p, UNIT_TABLES);
    expect(rows(db, 'SELECT CombatClass, GoodyHutUpgradeUnitClass FROM Units WHERE Type = ?', typeOf(p, u))).toEqual([
      { CombatClass: 'UNITCOMBAT_MOUNTED', GoodyHutUpgradeUnitClass: 'UNITCLASS_HORSEMAN' },
    ]);
    db.close();
  });
});

describe('promotion child rows and level-up rules on the real tables', () => {
  it('combat types, a bonus against a combat type and a feature bonus', () => {
    const pr = promotion('Pike Wall', 'PROMOTION_SHOCK_1', {
      columns: { CannotBeChosen: 0 },
      lists: {
        UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_ARCHER' }], removed: [{ UnitCombatType: 'UNITCOMBAT_MELEE' }] },
        UnitPromotions_UnitCombatMods: { added: [{ UnitCombatType: 'UNITCOMBAT_MOUNTED', Modifier: 50 }] },
        UnitPromotions_Features: { added: [{ FeatureType: 'FEATURE_FOREST', Attack: 25, Defense: 0, DoubleMove: 1, Impassable: 0 }] },
      },
    });
    const p = project(pr);
    expect(issuesOf(p, pr).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, PROMOTION_TABLES);
    const t = typeOf(p, pr);
    expect(rows(db, 'SELECT UnitCombatType FROM UnitPromotions_UnitCombats WHERE PromotionType = ? ORDER BY UnitCombatType', t).map((r) => r.UnitCombatType)).toEqual([
      'UNITCOMBAT_ARCHER',
      'UNITCOMBAT_ARMOR',
      'UNITCOMBAT_GUN',
      'UNITCOMBAT_MOUNTED',
    ]);
    expect(rows(db, 'SELECT UnitCombatType, Modifier FROM UnitPromotions_UnitCombatMods WHERE PromotionType = ?', t)).toEqual([{ UnitCombatType: 'UNITCOMBAT_MOUNTED', Modifier: 50 }]);
    expect(rows(db, 'SELECT FeatureType, Attack, DoubleMove FROM UnitPromotions_Features WHERE PromotionType = ?', t)).toEqual([{ FeatureType: 'FEATURE_FOREST', Attack: 25, DoubleMove: 1 }]);
    db.close();
  });

  it('a shorter "needs one of these first" list clears the base’s other slots; an emptied one clears them all', () => {
    // Sentry needs one of nine promotions.
    const shorter = promotion('Lookout', 'PROMOTION_SENTRY', { columns: { PromotionPrereqOr1: 'PROMOTION_SHOCK_1' } });
    const none = promotion('Watch', 'PROMOTION_SENTRY', { ext: { noPrereqOr: true } });
    const kept = promotion('Guard', 'PROMOTION_SENTRY');
    const p = project(shorter, none, kept);
    const db = runOnRealDb(p, PROMOTION_TABLES);
    const slots = (c: ModComponent) => {
      const [r] = rows(db, `SELECT ${Array.from({ length: 9 }, (_, i) => `PromotionPrereqOr${i + 1}`).join(', ')} FROM UnitPromotions WHERE Type = ?`, typeOf(p, c));
      return Object.values(r!).filter((v) => v !== null && v !== '');
    };
    expect(slots(shorter)).toEqual(['PROMOTION_SHOCK_1']);
    expect(slots(none)).toEqual([]);
    expect(slots(kept).length).toBe(9);
    db.close();
    const explain = generateMod(p).explain.find((e) => e.title.includes('Watch'))!;
    expect(explain.details.join(' ')).toMatch(/Needs no promotion first, unlike Sentry\./);
  });
});

describe('warnings for a silently broken unit', () => {
  it('a ranged strength with no range', () => {
    const u = unit('Sling', 'UNIT_WARRIOR', { columns: { RangedCombat: 6 } });
    const p = project(u);
    expect(issuesOf(p, u)).toContainEqual(expect.objectContaining({ severity: 'warning', field: 'Range' }));
    // An Archer copy keeps its Range 2: no warning.
    const a = unit('Bow', 'UNIT_ARCHER', { columns: { RangedCombat: 9 } });
    expect(issuesOf(project(a), a).filter((i) => i.field === 'Range')).toEqual([]);
  });

  it('a copy moved to another domain', () => {
    const u = unit('Swimmer', 'UNIT_WARRIOR', { columns: { Domain: 'DOMAIN_SEA' } });
    const p = project(u);
    const issue = issuesOf(p, u).find((i) => i.field === 'Domain')!;
    expect(issue.severity).toBe('warning');
    expect(issue.message).toMatch(/is now a sea unit, but it is based on a land unit, so it may keep that unit’s 3D model/);
  });

  it('a free promotion that is also dropped', () => {
    // One list since format 8 (a hand edit: the picker never both gives and drops one).
    const u = unit('Pike', 'UNIT_SPEARMAN', {
      lists: { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }], removed: [{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }] } },
    });
    expect(issuesOf(project(u), u)).toContainEqual(expect.objectContaining({ severity: 'warning', field: 'Unit_FreePromotions' }));
  });
});

describe('warnings for a promotion no unit gets', () => {
  it('picked on level-up but offered to no kind of unit', () => {
    const pr = promotion('Lonely', 'PROMOTION_SHOCK_1', {
      lists: { UnitPromotions_UnitCombats: { removed: ['MELEE', 'MOUNTED', 'GUN', 'ARMOR'].map((k) => ({ UnitCombatType: `UNITCOMBAT_${k}` })) } },
    });
    expect(issuesOf(project(pr), pr)).toContainEqual(expect.objectContaining({ severity: 'warning', field: 'UnitPromotions_UnitCombats' }));
  });

  it('only given free, and nothing in this mod gives it; a unit that gives it clears the warning', () => {
    const pr = promotion('Gift', 'PROMOTION_SHOCK_1', { columns: { CannotBeChosen: 1 } });
    const p = project(pr);
    expect(issuesOf(p, pr)).toContainEqual(expect.objectContaining({ severity: 'warning', field: 'CannotBeChosen' }));
    const u = unit('Giver', 'UNIT_WARRIOR', { lists: { Unit_FreePromotions: { added: [{ PromotionType: typeOf(p, pr) }] } } });
    p.components.push(u);
    expect(issuesOf(p, pr).filter((i) => i.field === 'CannotBeChosen')).toEqual([]);
  });

  it('needing itself first is an error', () => {
    const pr = promotion('Loop', 'PROMOTION_SHOCK_2');
    const p = project(pr);
    pr.columns = { PromotionPrereqOr1: typeOf(p, pr) };
    expect(issuesOf(p, pr)).toContainEqual(expect.objectContaining({ severity: 'error', field: 'PromotionPrereqOr1' }));
  });
});

describe('a promotion’s help when it cannot be taken', () => {
  it('is offered on neither a new promotion nor a change, with the game’s reason', () => {
    const why = PROMOTIONS_FIELDS.hidden!.find((h) => h.column === 'DisabledHelp')!.reason;
    expect(why).toMatch(/^Probably never shown: /);
    expect(noteBeside(why)).toMatch(/UnitPanel\.lua 231.*CvUnit\.cpp 1917-1921/);
    expect(tweakTargetInfo('promotion').hidden.find((h) => h.column === 'DisabledHelp')?.reason).toBe(why);
    expect(tweakTargetInfo('promotion').textColumns ?? []).toEqual([]);
    expect(areaTexts('promotion', 'new').map((t) => t.column)).not.toContain('DisabledHelp');
  });
});
