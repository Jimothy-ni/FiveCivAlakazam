import type { GameplayRule } from '../gameplay';

const rewardMethods = {
  faith: 'ChangeFaith', gold: 'ChangeGold', culture: 'ChangeJONSCulture', greatGeneral: 'ChangeCombatExperience',
};

export function captureEvent(rule: Extract<GameplayRule, { kind: 'capture' | 'timedCapture' }>, bonus: string, key: string) {
  if (rule.kind === 'capture') return `GameEvents.CityCaptureComplete.Add(function(old, _, x, y, owner, population, conquest)
  if not conquest or old == owner then return end
  local p = eligible(owner)
  if p then p:${rewardMethods[rule.captureReward]}(${rule.captureValue}) end
end)`;

  const capital = rule.captureDestination === 'capital';
  // One absolute deadline per empire or per city. Never advance a timer in a refresh callback.
  return `do
  local captureSave = Modding.OpenSaveData()
  local building = ${bonus}
  local function deadlineKey(id, c)
    return ${key} .. id${capital ? '' : ' .. "/" .. c:Plot():GetPlotIndex() .. "/" .. c:GetGameTurnFounded()'}
  end
  local function syncCapture(id)
    local p = eligible(id)
    if not p or not building then return end
    for c in p:Cities() do
      local deadline = captureSave:GetValue(deadlineKey(id, c)) or -1
      local count = ${capital ? 'c:IsCapital() and ' : ''}Game.GetGameTurn() < deadline and 1 or 0
      if c:GetNumRealBuilding(building) ~= count then c:SetNumRealBuilding(building, count) end
    end
  end
  GameEvents.CityCaptureComplete.Add(function(old, _, x, y, owner, population, conquest)
    if not building or old == owner then return end
    local tile = Map.GetPlot(x, y)
    local c = tile and tile:GetPlotCity()
    if not c or c:GetOwner() ~= owner then return end
    if c:GetNumRealBuilding(building) ~= 0 then c:SetNumRealBuilding(building, 0) end
    ${capital ? `if Players[old] and Players[old]:GetNumCities() == 0 then
      captureSave:SetValue(deadlineKey(old, c), -1)
    end` : `captureSave:SetValue(deadlineKey(old, c), -1)
    captureSave:SetValue(deadlineKey(owner, c), -1)`}
    if conquest and eligible(owner) then
      captureSave:SetValue(deadlineKey(owner, c), Game.GetGameTurn() + ${rule.captureTurns})
    end
    syncCapture(old)
    syncCapture(owner)
  end)
  GameEvents.PlayerDoTurn.Add(syncCapture)
  Events.SequenceGameInitComplete.Add(function()
    for id = 0, GameDefines.MAX_MAJOR_CIVS - 1 do syncCapture(id) end
  end)
end`;
}
