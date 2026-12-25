// @vitest-environment jsdom
import { act } from 'react';
import { expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { newCivilization, newProject, newPromotion } from '../src/core/factory';
import { describeRule, newRule } from '../src/core/gameplay';
import { addEffect, gameplayIssues, openEffects } from './support/gameplayIssues';
import { gameplayOutput } from '../src/core/generate/gameplay';
import { loadProject } from '../src/core/migrate';
import { referencesTo } from '../src/core/referenceList';
import { buttonByText, click, mountApp, typeInto } from './support/renderer';

function fixture() {
  const p = newProject('Travellers', 'Test');
  const c = newCivilization('Atlantis');
  c.lists = { Civilization_CityNames: { added: [{ CityName: 'Atoll' }] } };
  const rule = newRule('unitGrant');
  if (rule.kind !== 'unitGrant') throw Error();
  c.ext.gameplayRules = [rule];
  p.components.push(c);
  return { p, c, rule };
}

it('exports exact stock units, including selected Great People, alongside ordinary combat grants', () => {
  const { p, c, rule } = fixture();
  rule.grantUnits.push('UNIT_GREAT_GENERAL', 'UNIT_PROPHET');
  c.lists!.Trait_FreePromotionUnitCombats = { added: [{ PromotionType: rule.promotionId, UnitCombatType: 'UNITCOMBAT_MELEE' }] };
  const result = buildMod(loadProject(JSON.parse(JSON.stringify(p))), () => Buffer.alloc(0), { includeArt: false });
  const script = String(result.files.find(f => f.path.endsWith('.lua'))!.content);
  for (const name of ['UNIT_WORKER','UNIT_SETTLER','UNIT_ARCHAEOLOGIST','UNIT_INQUISITOR','UNIT_MISSIONARY',
    'UNIT_GREAT_GENERAL','UNIT_PROPHET','PROMOTION_MOBILITY']) expect(script).toContain(`GameInfoTypes["${name}"]`);
  expect(script).not.toMatch(/UNIT_GREAT_ADMIRAL|IsGreatPerson|UNITCOMBAT_MELEE|UNIT_CARAVAN/);
  expect(result.files.some(f => f.updateDatabase && String(f.content).includes('UNITCOMBAT_MELEE') &&
    String(f.content).includes('PROMOTION_MOBILITY'))).toBe(true);
});

it('keeps combat grants in the database when a civilian grant of the same project promotion is removed', () => {
  const { p, c, rule } = fixture();
  const promo = newPromotion('Stride');
  promo.columns = { MovesChange: 1, CannotBeChosen: true };
  p.components.push(promo);
  rule.promotionId = 'project:' + promo.id;
  c.lists!.Trait_FreePromotionUnitCombats = { added: [{ PromotionType: 'PROMOTION_STRIDE', UnitCombatType: 'UNITCOMBAT_MELEE' }] };
  const build = () => buildMod(loadProject(JSON.parse(JSON.stringify(p))), () => Buffer.alloc(0), { includeArt: false }).files;
  const both = build();
  expect(both.some(f => f.path.endsWith('.lua') && String(f.content).includes('PROMOTION_STRIDE'))).toBe(true);
  delete c.ext.gameplayRules;
  const combatOnly = build();
  expect(combatOnly.some(f => f.path.endsWith('.lua'))).toBe(false);
  expect(combatOnly.some(f => f.updateDatabase && String(f.content).includes('UNITCOMBAT_MELEE') &&
    String(f.content).includes('PROMOTION_STRIDE'))).toBe(true);
});

it('tracks a project promotion across rename, loss and conflicting temporary rules on another civilization', () => {
  const { p, rule } = fixture();
  const promo = newPromotion('Walk');
  rule.promotionId = 'project:' + promo.id;
  rule.grantUnits = [];
  rule.allGreatPeople = true;
  p.components.push(promo);
  expect(referencesTo(p, promo).some(r => r.where === 'Effects during play')).toBe(true);
  promo.name = 'Stride';
  const out = gameplayOutput(loadProject(JSON.parse(JSON.stringify(p))));
  expect(out.files[0]!.content).toContain('GameInfoTypes["PROMOTION_STRIDE"]');
  expect(out.files[0]!.content).toContain('u:IsGreatPerson()');
  expect(out.files[0]!.content).not.toContain('UNIT_WORKER');
  expect(out.explain[0]!.details[0]).toContain('Stride (this mod)');
  const other = newCivilization('Other');
  other.ext.gameplayRules = [{ kind: 'territory', id: 'guard', target: promo.id }];
  p.components.push(other);
  expect(gameplayIssues(p).some(i => i.message.includes('takes that promotion away'))).toBe(true);
  // Atlantis's script is held back; the other civilization's kept effect still runs.
  expect(gameplayOutput(p).files.map(f => f.componentId)).toEqual([other.id]);
  p.components.splice(1, 1);
  expect(gameplayIssues(p).some(i => i.field === 'ext.gameplayRules.unitGrant.promotionId')).toBe(true);
});

it('validates recipients and promotions before generating anything', () => {
  const { p, rule } = fixture();
  for (const types of [[], ['UNIT_WARRIOR'], ['UNIT_GENERAL'], ['UNIT_CARAVAN'], ['UNIT_WORKER','UNIT_WORKER']]) {
    rule.grantUnits = types;
    expect(gameplayOutput(p).files).toHaveLength(0);
  }
  rule.grantUnits = ['UNIT_ARTIST'];
  rule.allGreatPeople = true;
  expect(gameplayOutput(p).files).toHaveLength(0);
  rule.grantUnits = [];
  rule.promotionId = 'PROMOTION_MISSING';
  expect(gameplayOutput(p).files).toHaveLength(0);
  Object.assign(rule, { allGreatPeople: 'yes' });
  expect(() => loadProject(p)).toThrow(/effects during play/);
});

it('checks existing and new units and repairs eligible upgrades without revoking transferred promotions', () => {
  const { p, c, rule } = fixture();
  c.ext.gameplayRules!.push({ ...rule, id: 'people', grantUnits: [], allGreatPeople: true, promotionId: 'PROMOTION_SCOUTING_1' });
  const script = String(gameplayOutput(p).files[0]!.content);
  expect(script.match(/UnitSetXY.Add/g)).toHaveLength(1);
  for (const check of ['SequenceGameInitComplete.Add', 'PlayerDoTurn.Add(refreshCivilianPromotions)',
    'p:Units()', 'p:GetUnitByID(unit)', 'u:GetOwner() ~= id', 'p:GetCivilizationType() == civ',
    'u:IsCombatUnit() or u:IsRanged() or u:IsTrade()', 'not u:IsHasPromotion(promotion)', 'u:IsGreatPerson()']) {
    expect(script).toContain(check);
  }
  expect(script.match(/u:SetHasPromotion\(promotion, true\)/g)).toHaveLength(2);
  expect(script).not.toContain(', false)');
  expect(describeRule(p, rule)).toMatch(/upgraded gets it again.*given away.*never takes it away/);
});

it('edits civilian and Great Person filters and removes the grant', async () => {
  const { p, c } = fixture();
  delete c.ext.gameplayRules;
  p.components.push(newPromotion('Voyage'));
  const root = await mountApp(p);
  await click(buttonByText(root.querySelector('.fc-side')!, /Atlantis/)!);
  await click(buttonByText(root, /^Unique ability/)!);
  const controls = await openEffects(root);
  await addEffect(controls, 'civilians');
  const toggle = (name: string) => click([...controls.querySelectorAll('label.rj-check')].find(l => l.textContent === name)!.querySelector('input')!);
  const summary = () => controls.querySelector('[aria-live="polite"]')!.textContent;
  await typeInto(controls.querySelector('fieldset input')!, 'Voyage');
  await act(async () => { controls.querySelector('[role="option"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  expect(summary()).toContain('Voyage (this mod)');
  await toggle('Worker');
  await toggle('Great Admiral');
  expect(summary()).toContain('Great Admiral');
  expect(summary()).not.toContain('Worker');
  await toggle('All Great People');
  expect(summary()).toContain('Great Person (unique ones included)');
  expect(summary()).not.toContain('Great Admiral');
  await click(controls.querySelector('[aria-label^="Remove the effect"]')!);
  expect(controls.querySelector('fieldset')).toBeNull();
});
