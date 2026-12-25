import { expect, it } from 'vitest';
import { newProject, newCivilization, newBuilding } from '../src/core/factory';
import { RULE_INPUTS, isGameplayRule, newRule, withInput, type GameplayRule } from '../src/core/gameplay';
import { gameplayIssues } from './support/gameplayIssues';
import { gameplayOutput } from '../src/core/generate/gameplay';
import { loadProject } from '../src/core/migrate';

const legacy = { id: 'old', kind: 'trade', target: '', scope: 'city', cap: 5 } as const;
const income = { id: 'income', kind: 'connection', target: '', connectionMode: 'income', incomePercent: 10, cap: 20 } as const;

function project(...rules: GameplayRule[]) {
  const p = newProject('Trading', 'Test');
  const civ = newCivilization('Atlantis');
  p.components.push(civ);
  civ.ext.gameplayRules = rules.map(r => {
    const b = newBuilding(r.id);
    b.ext.availability = { mode: 'freeOnly' };
    p.components.push(b);
    return { ...r, target: b.id };
  });
  return p;
}

function exported(...rules: GameplayRule[]) {
  const p = loadProject(JSON.parse(JSON.stringify(project(...rules))));
  expect(gameplayIssues(p)).toEqual([]);
  return String(gameplayOutput(p).files[0]!.content);
}

it('keeps legacy outgoing distinct cities per origin and compiles independent route scopes', () => {
  const old = exported(legacy);
  expect(old).not.toContain('GetTradeRoutesToYou');
  expect(old).toContain('local key = home:GetID()');
  expect(old).toContain('away:Plot():GetPlotIndex()');
  const code = exported(legacy,
    { ...legacy, id: 'friends', partner: 'friendlyOrMinor', scope: 'empire', direction: 'both' },
    { ...legacy, id: 'routes', direction: 'both', measure: 'routes', partner: 'otherTeam' },
    { ...legacy, id: 'gold', direction: 'incoming', measure: 'gold', goldPerCopy: 2 });
  expect(code.match(/p:GetTradeRoutesToYou\(\)/g)).toHaveLength(1);
  expect(code.match(/local seen =/g)).toHaveLength(2);
  expect(code).toContain('partnerID == id');
  expect(code).toContain('partner:IsMinorCiv() or p:IsDoF(partnerID)');
  expect(code).toContain('c:IsCapital() and math.min(5, (tradeTotals1[0] or 0)) or 0');
  expect(code).toContain('partner:GetTeam() ~= p:GetTeam()');
  expect(code).toContain('tradeTotals2[key] = (tradeTotals2[key] or 0) + 1');
  expect(code).toContain('addRoute(route.ToCity, route.FromCity, route.FromID, route.ToGPT)');
  expect(code).toContain('tradeTotals3[key] = (tradeTotals3[key] or 0) + gold');
  expect(code).toContain('math.floor((tradeTotals3[c:GetID()] or 0) / 200)');
});

it('recomputes domestic bonuses separately from international routes', () => {
  const code = exported({ id: 'city', target: '', kind: 'connection', connectionMode: 'city', excludeBlockaded: true }, income);
  expect(code).not.toContain('GetTradeRoutes');
  expect(code).toContain('not c:IsCapital() and p:IsCapitalConnectedToCity(c) and not c:IsBlockaded() and 1 or 0');
  expect(code).toContain('c:IsCapital() and math.min(20, math.floor(math.max(0, p:GetCityConnectionGoldTimes100()) * 10 / 10000)) or 0');
});

it('rejects unknown options and invalid numeric settings before script generation', () => {
  for (const bad of [{ direction: 'outside' }, { partner: 'constructor' }, { measure: 'toString' }, { goldPerCopy: '1' }]) {
    expect(isGameplayRule({ ...legacy, ...bad })).toBe(false);
  }
  expect(isGameplayRule({ ...income, connectionMode: 'city' })).toBe(false);
  for (const p of [project({ ...legacy, measure: 'gold', goldPerCopy: 0 }), project({ ...income, incomePercent: 100.5 })]) {
    expect(gameplayIssues(p).some(i => i.severity === 'error')).toBe(true);
    expect(gameplayOutput(p).files).toEqual([]);
  }
});

it('a choice that changes what a rule needs resets what goes with it, as the editor writes it', () => {
  const input = (kind: 'trade' | 'connection', key: string) => RULE_INPUTS[kind].find(i => i.key === key)!;
  const city = newRule('connection');
  const income = withInput(city, input('connection', 'connectionMode'), 'income');
  expect(income).toEqual({ id: city.id, kind: 'connection', target: '', connectionMode: 'income', incomePercent: 10, cap: 100 });
  expect(withInput(income, input('connection', 'connectionMode'), 'city')).toEqual(city);
  const gold = withInput(withInput(newRule('trade'), input('trade', 'measure'), 'gold'), input('trade', 'goldPerCopy'), 3);
  expect(gold).toMatchObject({ measure: 'gold', goldPerCopy: 3 });
  expect(withInput(gold, input('trade', 'measure'), 'routes')).not.toHaveProperty('goldPerCopy');
});
