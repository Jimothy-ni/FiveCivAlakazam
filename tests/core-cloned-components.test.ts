import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { validateProject, hasErrors } from '../src/core/validate';
import { newProject, newCivilization, newUnit, newPromotion, newPolicy, newBelief, newGameSpeed, newHandicap } from '../src/core/factory';
import { namesEdit, pickEdit } from './support/lists';
import { helpTextColumn, withText } from '../src/core/types';

describe('cloned-row component creators (promotion/policy/belief/game speed/difficulty)', () => {
  it('creates a new promotion by cloning an existing one and retuning a column', () => {
    const project = newProject('Mod', 'A');
    const promo = newPromotion('Sky Strike');
    promo.columns = { CombatPercent: 15 };
    project.components.push(promo);
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Promotion_Sky_Strike.sql')!.content;
    expect(sql).toContain(`SELECT * FROM UnitPromotions WHERE Type = '${promo.row.new}'`);
    expect(sql).toContain("'PROMOTION_SKY_STRIKE'");
    expect(sql).toContain('CombatPercent = 15');
    // Its localized name is authored as in-game text under the new type's key.
    const text = generated.files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(text).toContain('TXT_KEY_PROMOTION_SKY_STRIKE');
  });

  it('clones the essential child rows: a new game speed keeps its turn schedule', () => {
    const project = newProject('Mod', 'A');
    project.components.push(newGameSpeed('Blitzkrieg'));
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/GameSpeed_Blitzkrieg.sql')!.content;
    expect(sql).toContain('FROM GameSpeed_Turns WHERE GameSpeedType =');
    expect(sql).toContain("UPDATE GameSpeed_Turns_5CAM_Clone SET GameSpeedType = 'GAMESPEED_BLITZKRIEG';");
  });

  it("clones a policy's effect child rows but not its prerequisites", () => {
    const project = newProject('Mod', 'A');
    project.components.push(newPolicy('Star Decree'));
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Policy_Star_Decree.sql')!.content;
    expect(sql).toContain('FROM Policy_FreePromotions WHERE PolicyType =');
    expect(sql).not.toContain('Policy_PrereqPolicies');
    expect(sql).not.toContain('Policy_PrereqORPolicies');
  });

  it('puts a belief name in ShortDescription and its effect text in Description', () => {
    const project = newProject('Mod', 'A');
    const belief = newBelief('Star Faith');
    belief.texts = withText(belief.texts, helpTextColumn(belief.area), 'Each city gives +1 faith.');
    project.components.push(belief);
    const generated = generateMod(project);
    const sql = generated.files.find((f) => f.path === 'SQL/Belief_Star_Faith.sql')!.content;
    expect(sql).toContain("ShortDescription = 'TXT_KEY_BELIEF_STAR_FAITH'");
    expect(sql).toContain("Description = 'TXT_KEY_BELIEF_STAR_FAITH_HELP'");
    const text = generated.files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(text).toContain('<Text>Star Faith</Text>');
    expect(text).toContain('<Text>Each city gives +1 faith.</Text>');
  });

  it('rejects a blank advanced (extraColumns) override on a component creator', () => {
    const project = newProject('Mod', 'A');
    const unit = newUnit('Sky Knight');
    unit.row = { ...unit.row, new: 'UNIT_WARRIOR' };
    unit.columns = { ...unit.columns, WorkRate: '' };
    project.components.push(unit);
    const issues = validateProject(project);
    expect(issues.some((i) => i.componentId === unit.id && i.message.includes('WorkRate') && i.message.includes('no value'))).toBe(true);
  });

  it('accepts the default new promotion/policy/belief/game speed/difficulty', () => {
    const project = newProject('Mod', 'A');
    project.components.push(newPromotion(), newPolicy(), newBelief(), newGameSpeed(), newHandicap());
    expect(hasErrors(validateProject(project))).toBe(false);
  });

  it('lets a unit and a civ grant a promotion this project created', () => {
    const project = newProject('Mod', 'A');
    const promoType = 'PROMOTION_SKY_STRIKE';
    const unit = newUnit('Sky Knight');
    unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', [promoType]) };
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    civ.lists = { ...civ.lists, Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: promoType }] } };
    project.components.push(newPromotion('Sky Strike'), unit, civ);
    const issues = validateProject(project);
    expect(issues.some((i) => i.message.includes(promoType) && i.message.includes('not a promotion'))).toBe(false);
    // An unknown promotion is still rejected.
    unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_FAKE']) };
    expect(validateProject(project).some((i) => i.componentId === unit.id && i.message.includes('PROMOTION_FAKE'))).toBe(true);
  });

  it('clones one component from another in the same project, generating the source first', () => {
    const project = newProject('Mod', 'A');
    const base = newPromotion('Base Strike');
    const variant = newPromotion('Sky Strike');
    variant.row = { ...variant.row, new: 'PROMOTION_BASE_STRIKE' };
    // Add the dependent before its source: generation must still order source first.
    project.components.push(variant, base);
    const generated = generateMod(project);
    expect(hasErrors(validateProject(project))).toBe(false);
    const paths = generated.files.map((f) => f.path);
    expect(paths.indexOf('SQL/Promotion_Base_Strike.sql')).toBeLessThan(paths.indexOf('SQL/Promotion_Sky_Strike.sql'));
    const sql = generated.files.find((f) => f.path === 'SQL/Promotion_Sky_Strike.sql')!.content;
    expect(sql).toContain("FROM UnitPromotions WHERE Type = 'PROMOTION_BASE_STRIKE'");
  });

  it('rejects a clone-loop between two of this mod\'s rows', () => {
    const project = newProject('Mod', 'A');
    const a = newPolicy('Alpha');
    const b = newPolicy('Beta');
    a.row = { ...a.row, new: 'POLICY_BETA' };
    b.row = { ...b.row, new: 'POLICY_ALPHA' };
    project.components.push(a, b);
    const issues = validateProject(project);
    expect(issues.some((i) => i.componentId === a.id && i.message.includes('leads back to this'))).toBe(true);
  });

  it('rejects an unknown clone source, an unknown column, and a blank-valued change', () => {
    const project = newProject('Mod', 'A');
    const promo = newPromotion('Sky Strike');
    promo.row = { ...promo.row, new: 'PROMOTION_NOPE' };
    const policy = newPolicy('Star Decree');
    policy.columns = { NotAColumn: 3, CultureCost: '' };
    project.components.push(promo, policy);
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.componentId === promo.id && i.message.includes('PROMOTION_NOPE'))).toBe(true);
    expect(issues.some((i) => i.componentId === policy.id && i.message.includes('NotAColumn'))).toBe(true);
    expect(issues.some((i) => i.componentId === policy.id && i.message.includes('CultureCost') && i.message.includes('no value'))).toBe(true);
  });
});
