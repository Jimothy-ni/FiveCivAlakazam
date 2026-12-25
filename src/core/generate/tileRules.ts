import { deposits, workedTypes, type PlacementRule, type WorkedRule } from '../tileRules';

export function workedLua(r: WorkedRule, typeId: (ref: string) => string, apply: (count: string) => string) {
  const match = workedTypes(r).map(t => 'kind == ' + typeId(t)).join(' or ');
  const activity = r.assigned
    ? 'local assigned = tile:GetWorkingCity()\n          local counts = assigned and assigned:GetOwner() == id and assigned:GetID() == c:GetID()'
    : 'local counts = c:IsWorkingPlot(tile)';
  return `local n = 0
      for i = 0, c:GetNumCityPlots() - 1 do
        local tile = c:GetCityIndexPlot(i)
        if tile and tile:GetOwner() == id${r.includePillaged ? '' : ' and not tile:IsImprovementPillaged()'} then
          ${activity}
          local kind = tile:GetImprovementType()
          if counts and kind >= 0 and (${match}) then n = n + 1 end
        end
      end
      ${apply(`math.min(${r.cap}, math.floor(n / ${r.tilesPerCopy ?? 1}))`)}`;
}

export function placementLua(r: PlacementRule & {id: string}, quote: (s: string) => string) {
  const d = deposits.find(x => x.value === r.deposit)!;
  const build = r.triggerTile === 'completion';
  const check = build
    ? 'if tile:GetImprovementType() ~= required or tile:IsImprovementPillaged() then return end'
    : 'if tile:GetImprovementType() ~= -1 then return end';
  // CvPlot::setResourceType updates the map but not the owner's connected total.
  // Only cycle the stock improvement immediately after its own successful build.
  return `do
  local resource = GameInfoTypes[${quote(d.value)}]
  ${build ? 'local required = GameInfoTypes[' + quote('IMPROVEMENT_' + d.improvement.toUpperCase()) + ']' : ''}
  local function tryDeposit(id, tile)
    if not tile or tile:GetOwner() ~= id or tile:IsCity() or tile:GetResourceType() ~= -1 then return end
    ${check}
    if not resource or resource < 0 or not GameInfo.Resources[resource] or not tile:CanHaveResource(resource, false) then return end
    if not first(${quote(r.id)}, id, tile:GetPlotIndex()) then return end
    if Game.Rand(100, "5CAM resource placement") >= ${r.chancePercent} then return end
    ${build ? 'tile:SetImprovementType(-1, id)' : ''}
    tile:SetResourceType(resource, ${r.quantity})
    ${build ? 'tile:SetImprovementType(required, id)' : ''}
  end
  ${build ? `GameEvents.BuildFinished.Add(function(id, x, y, built)
    if eligible(id) and required and required >= 0 and built == required then
      tryDeposit(id, Map.GetPlot(x, y))
    end` : `GameEvents.PlayerCityFounded.Add(function(id, x, y)
    if not eligible(id) then return end
    local center = Map.GetPlot(x, y)
    local city = center and center:GetPlotCity()
    if not city or city:GetOwner() ~= id then return end
    for direction = 0, 5 do tryDeposit(id, Map.PlotDirection(x, y, direction)) end`}
  end)
end`;
}
