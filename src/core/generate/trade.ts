import type { ConnectionRule, TradeRule } from '../tradeRules';

const filters = {
  foreign: 'true',
  major: 'not partner:IsMinorCiv()',
  minor: 'partner:IsMinorCiv()',
  friend: 'not partner:IsMinorCiv() and p:IsDoF(partnerID)',
  friendlyOrMinor: 'partner:IsMinorCiv() or p:IsDoF(partnerID)',
  otherTeam: 'partner:GetTeam() ~= p:GetTeam()',
};

// One pass per rule, with the engine's route tables shared for this refresh.
// Use a plot index for the foreign city because city IDs are local to each owner.
export function prepareTrade(rules: TradeRule[]) {
  if (!rules.length) return '';
  const lines: string[] = [];
  if (rules.some(r => r.direction !== 'incoming')) lines.push('local outbound = p:GetTradeRoutes()');
  if (rules.some(r => r.direction === 'incoming' || r.direction === 'both')) lines.push('local inbound = p:GetTradeRoutesToYou()');
  rules.forEach((r, index) => {
    const distinct = !r.measure || r.measure === 'cities';
    const calls = [];
    if (r.direction !== 'incoming') calls.push('for _, route in ipairs(outbound) do addRoute(route.FromCity, route.ToCity, route.ToID, route.FromGPT) end');
    if (r.direction === 'incoming' || r.direction === 'both') calls.push('for _, route in ipairs(inbound) do addRoute(route.ToCity, route.FromCity, route.FromID, route.ToGPT) end');
    lines.push(`local tradeTotals${index} = {}
  do
    ${distinct ? 'local seen = {}' : ''}
    local function addRoute(home, away, partnerID, gold)
      if not home or not away or partnerID == id then return end
      local partner = Players[partnerID]
      if not partner or not (${filters[r.partner ?? 'foreign']}) then return end
      local key = ${r.scope === 'city' ? 'home:GetID()' : '0'}
      ${distinct ? `local pair = key .. "/" .. away:Plot():GetPlotIndex()
      if seen[pair] then return end
      seen[pair] = true` : ''}
      tradeTotals${index}[key] = (tradeTotals${index}[key] or 0) + ${r.measure === 'gold' ? 'gold' : '1'}
    end
    ${calls.join('\n    ')}
  end`);
  });
  return lines.join('\n  ');
}

export function tradeCount(r: TradeRule, index: number) {
  const total = `(tradeTotals${index}[${r.scope === 'city' ? 'c:GetID()' : '0'}] or 0)`;
  const count = r.measure === 'gold' ? `math.max(0, math.floor(${total} / ${100 * (r.goldPerCopy ?? 1)}))` : total;
  return `${r.scope === 'empire' ? 'c:IsCapital() and ' : ''}math.min(${r.cap}, ${count})${r.scope === 'empire' ? ' or 0' : ''}`;
}

export function connectionCount(r: ConnectionRule) {
  if (r.connectionMode === 'city') {
    return `not c:IsCapital() and p:IsCapitalConnectedToCity(c)${r.excludeBlockaded ? ' and not c:IsBlockaded()' : ''} and 1 or 0`;
  }
  return `c:IsCapital() and math.min(${r.cap}, math.floor(math.max(0, p:GetCityConnectionGoldTimes100()) * ${r.incomePercent} / 10000)) or 0`;
}
