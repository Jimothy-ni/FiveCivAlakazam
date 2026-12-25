import { grantPromotions, type UnitGrant } from '../unitGrant';
import type { ModProject } from '../types';

// Conversion can overwrite promotions after UnitSetXY. Reconcile on the owner's
// next turn as well. Never strip promotions another source may have supplied.
export function unitGrantScript(project: ModProject, grants: UnitGrant[], quote: (id: string) => string) {
  const promotions = grantPromotions(project);
  const blocks = grants.map(rule => {
    const promotion = promotions.find(p => p.value === rule.promotionId)!;
    const matches = rule.grantUnits.map(type => `unitType == GameInfoTypes[${quote(type)}]`);
    if (rule.allGreatPeople) matches.push('u:IsGreatPerson()');
    return `do
    local promotion = GameInfoTypes[${quote(promotion.type)}]
    if promotion and promotion >= 0 and (${matches.join(' or ')}) and not u:IsHasPromotion(promotion) then
      u:SetHasPromotion(promotion, true)
    end
  end`;
  });
  return `local function grantCivilianPromotions(id, u)
  if not u or u:GetOwner() ~= id or u:IsDelayedDeath() or not u:GetPlot() then return end
  if u:IsCombatUnit() or u:IsRanged() or u:IsTrade() then return end
  local unitType = u:GetUnitType()
  ${blocks.join('\n  ')}
end
local function refreshCivilianPromotions(id)
  local p = eligible(id)
  if p then
    for u in p:Units() do grantCivilianPromotions(id, u) end
  end
end
Events.SequenceGameInitComplete.Add(function()
  for id = 0, GameDefines.MAX_MAJOR_CIVS - 1 do refreshCivilianPromotions(id) end
end)
GameEvents.PlayerDoTurn.Add(refreshCivilianPromotions)
GameEvents.UnitSetXY.Add(function(id, unit)
  local p = eligible(id)
  if p then grantCivilianPromotions(id, p:GetUnitByID(unit)) end
end)`;
}
