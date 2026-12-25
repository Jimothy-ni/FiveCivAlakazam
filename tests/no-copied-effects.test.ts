/**
 * "Start with no copied effects": with `noCopiedEffects` on, the clone
 * generators copy only the child tables that are not effects (AI wishes and
 * plumbing: flavours, sounds, AI roles), the preview says the item starts with
 * none of its base's effects, and the build audit lists the tables left out.
 * Checked on the real all-DLC database.
 */
import { describe, it, expect } from 'vitest';
import { newBuilding, newPolicy, newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { buildAuditManifest } from '../src/core/manifest';
import { componentTypeName } from '../src/core/ids';
import { copiedChildTables } from '../src/core/schema/cloneCoverage';
import type { ModComponent, ModProject } from '../src/core/types';
import { countWhere, generatedSql, rows, runOnRealDb } from './support/civ5dbReal';
import { pickEdit } from './support/lists';
import { type NewKind } from '../src/core/types';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('No effects', 'Test');
  p.components.push(...components);
  return p;
};
const typeOf = (c: ModComponent) => componentTypeName(c.area as NewKind, c, '');

describe('a policy with no copied effects', () => {
  it('based on Aristocracy: no Policy_* effect is copied, Policy_Flavors is', () => {
    const pol = newPolicy('Quiet Court');
    pol.row = { ...pol.row, new: 'POLICY_ARISTOCRACY' };
    pol.row = { ...pol.row, noCopiedEffects: true };
    const sql = generatedSql(projectOf(pol));
    const copiedTables = [...sql.matchAll(/INSERT INTO (Policy_\w+)/g)].map((m) => m[1]);
    expect(copiedTables).toEqual(['Policy_Flavors']);
    const explain = generateMod(projectOf(pol)).explain.find((e) => e.title.includes('Quiet Court'))!;
    expect(explain.details).toContain("Starts without Aristocracy’s extra effects (its yields, bonuses and other lists); its basic values are still copied.");
  });

  it('on the real database keeps the flavours and none of the effect rows (a policy with many)', () => {
    const on = newPolicy('Care Lite');
    on.row = { ...on.row, new: 'POLICY_UNIVERSAL_HEALTHCARE_F' };
    on.row = { ...on.row, noCopiedEffects: true };
    const off = newPolicy('Care Full');
    off.row = { ...off.row, new: 'POLICY_UNIVERSAL_HEALTHCARE_F' };
    const db = runOnRealDb(projectOf(on, off), /^(Policies|Policy_.*)$/);
    const effectTables = copiedChildTables('policy', true).skipped.map((t) => t.table);
    const effects = (type: string) => effectTables.reduce((n, t) => n + countWhere(db, t, 'PolicyType', type), 0);
    expect(effects('POLICY_UNIVERSAL_HEALTHCARE_F')).toBeGreaterThan(5);
    expect(effects(typeOf(off))).toBe(effects('POLICY_UNIVERSAL_HEALTHCARE_F'));
    expect(effects(typeOf(on))).toBe(0);
    expect(countWhere(db, 'Policy_Flavors', 'PolicyType', typeOf(on))).toBe(countWhere(db, 'Policy_Flavors', 'PolicyType', 'POLICY_UNIVERSAL_HEALTHCARE_F'));
    db.close();
  });
});

describe('a unit with no copied effects', () => {
  it('keeps its sounds, Roles for computer players and flavours, and loses its upgrade path', () => {
    const u = newUnit('Plain Warrior');
    u.row = { ...u.row, new: 'UNIT_WARRIOR' };
    u.row = { ...u.row, noCopiedEffects: true };
    const db = runOnRealDb(projectOf(u), /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    const t = typeOf(u);
    for (const table of ['UnitGameplay2DScripts', 'Unit_AITypes', 'Unit_Flavors']) {
      expect(countWhere(db, table, 'UnitType', t), table).toBe(countWhere(db, table, 'UnitType', 'UNIT_WARRIOR'));
      expect(countWhere(db, table, 'UnitType', t), table).toBeGreaterThan(0);
    }
    expect(countWhere(db, 'Unit_ClassUpgrades', 'UnitType', 'UNIT_WARRIOR')).toBe(1);
    expect(countWhere(db, 'Unit_ClassUpgrades', 'UnitType', t)).toBe(0);
    // Its stats (the main row) are still the Warrior's.
    expect(rows(db, 'SELECT Combat FROM Units WHERE Type = ?', t)).toEqual([{ Combat: 8 }]);
    db.close();
  });

  it('still writes what the editor sets (a free promotion) on top', () => {
    const u = newUnit('Drilled Warrior');
    u.row = { ...u.row, new: 'UNIT_WARRIOR' };
    u.row = { ...u.row, noCopiedEffects: true };
    u.lists = { ...u.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_DRILL_1']) };
    const db = runOnRealDb(projectOf(u), /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    expect(rows(db, 'SELECT PromotionType FROM Unit_FreePromotions WHERE UnitType = ?', typeOf(u))).toEqual([{ PromotionType: 'PROMOTION_DRILL_1' }]);
    db.close();
  });
});

describe('the audit file', () => {
  it('lists, per component with the switch on, the tables it leaves out; nothing when none has it', () => {
    const b = newBuilding('Bare Market');
    b.row = { ...b.row, new: 'BUILDING_MARKET' };
    b.row = { ...b.row, noCopiedEffects: true };
    const plain = newBuilding('Full Market');
    const withSwitch = buildAuditManifest(projectOf(b, plain), [], []).cloneCoverage.find((r) => r.kind === 'building')!;
    expect(withSwitch.skipped).toEqual([{ component: 'Bare Market', tables: copiedChildTables('building', true).skipped.map((t) => t.table) }]);
    expect(withSwitch.skipped![0]!.tables).toContain('Building_YieldModifiers');
    expect(withSwitch.skipped![0]!.tables).not.toContain('Building_Flavors');
    // A list some item copies is under `copied`; one that all leave out is not.
    expect(withSwitch.copied).toContain('Building_YieldModifiers');
    const alone = buildAuditManifest(projectOf(b), [], []).cloneCoverage.find((r) => r.kind === 'building')!;
    expect(alone.copied).toEqual(copiedChildTables('building', true).copied.map((t) => t.table));
    expect(alone.copied.filter((t) => alone.skipped![0]!.tables.includes(t))).toEqual([]);
    const without = buildAuditManifest(projectOf(plain), [], []).cloneCoverage.find((r) => r.kind === 'building')!;
    expect('skipped' in without).toBe(false);
  });
});
