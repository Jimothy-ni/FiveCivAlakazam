import { placementLua, workedLua } from './tileRules';
import { prepareTrade, tradeCount, connectionCount } from './trade';
import { policyEvent } from './policyEvent';
import { captureEvent } from './capture';
import { componentTypeName, normalizeTypePrefix, ownFileName } from '../ids';
import { civilizationsWithRules, describeRule, ruleLabel, ruleType, scriptEffectProblems, settingsWords, type GameplayRule } from '../gameplay';
import { viewContext } from '../itemView';
import { SCRIPT_WORDS } from '../schema/ruleWords';
import type { ModProject } from '../types';
import { unitGrantScript } from './unitGrant';
import type { GeneratedMod } from './shared';

// Only validated bounded numbers, known API literals and quoted identifiers enter the script.
// Lua 5.1 has no JSON-style Unicode escapes. Encode unusual bytes as decimal escapes.
export function quote(value: string) {
  return '"' + Array.from(new TextEncoder().encode(value), b =>
    b >= 32 && b < 127 && b !== 34 && b !== 92 ? String.fromCharCode(b) : '\\' + String(b).padStart(3, '0')).join('') + '"';
}

/**
 * Every guard, amount and event of the scripts is held by a test that fails without it (tests/gameplay-scripts.test.ts,
 * tests/resource-scatter.test.ts), but for these, which change nothing in a game and are kept as plain care:
 * - a number or type looked at before it is compared (`resource >= 0`, `kind >= 0`, `promotion >= 0`, `civ and`): no row of
 *   the game has a negative number, and none equals a missing one;
 * - `Players[…]` or a tile of the map looked at before use: the game has one for every number the loops reach;
 * - one of two guards that say the same: a deposit's own look for a resource (CanHaveResource refuses such a tile), a city
 *   state's place in the list and `IsMinorCiv`, the two ends of a conquest's time as a city changes hands, a refresh asked
 *   for a player that `refresh` itself turns away;
 * - the scatter's first distance and its look for no fitting tile: starting farther apart, or looping over none, ends the same.
 */
function script(project: ModProject, civ: string, rules: GameplayRule[]): string {
  const events: string[] = [];
  /** Before the counts are refreshed on the same event, so a resource just placed is counted at once. */
  const places: string[] = [];
  const city: string[] = [];
  const turn: string[] = [];
  const move: string[] = [];
  const saved = rules.some(r => ['placement', 'branch', 'contact', 'plot'].includes(r.kind));
  const trade = rules.filter(r => r.kind === 'trade');
  const namespace = '5CAM/v1/' + project.properties.guid.trim().toLowerCase() + '/';
  for (const r of rules) {
    const bonus = 'target' in r ? `GameInfoTypes[${quote(ruleType(project, r.target, r.kind === 'territory' ? 'promotion' : 'building'))}]` : '';
    const improvement = 'improvement' in r ? `GameInfoTypes[${quote(ruleType(project, r.improvement, 'improvement'))}]` : '';
    const apply = (value: string) => `setBonus(c, ${bonus}, ${value})`;
    switch (r.kind) {
      case 'capture':
      case 'timedCapture':
        events.push(captureEvent(r, bonus, quote(namespace + 'capture/timer/' + r.id + '/')));
        break;
      case 'founding':
        events.push(`GameEvents.PlayerCityFounded.Add(function(id, x, y)
  local p = eligible(id)
  local b = ${bonus}
  if not p or not b then return end
  local c = Map.GetPlot(x, y):GetPlotCity()
  if not c or c:GetOwner() ~= id or c:IsCapital() then return end
  for owned in p:Cities() do
    if owned:GetNumBuilding(b) > 0 then return end
  end
  c:SetNumRealBuilding(b, 1)
end)`);
        break;
      case 'branch': case 'startPolicy':
        events.push(policyEvent(project, r, quote));
        break;
      case 'policy':
        events.push(`GameEvents.PlayerAdoptPolicy.Add(function(id)
  local p = eligible(id)
  if not p then return end
  local amount = ${r.source === 'culture' ? 'math.max(0, p:GetTotalJONSCulturePerTurn())' : r.amount}
  for c in p:Cities() do
    if ${r.scope === 'capital' ? 'c:IsCapital() and ' : ''}c:IsProduction() and not c:IsProductionProcess() then c:ChangeProduction(amount) end
  end
end)`);
        break;
      case 'technology':
        city.push(`local tech = GameInfoTypes[${quote(r.tech)}]
      ${apply('tech and Teams[p:GetTeam()]:IsHasTech(tech) and 1 or 0')}`);
        break;
      case 'population':
        city.push(apply(`math.min(${r.cap}, math.floor(c:GetPopulation() / ${r.step}))`));
        break;
      case 'treasury':
        city.push(apply(`c:IsCapital() and p:IsGoldenAge() and math.min(${r.cap}, math.floor(math.max(0, p:GetGold()) / ${r.step})) or 0`));
        break;
      case 'resources':
        city.push(`local n = 0
      for direction = -1, 5 do
        local tile = direction == -1 and c:Plot() or Map.PlotDirection(c:GetX(), c:GetY(), direction)
        if tile then
          local resource = tile:GetResourceType(p:GetTeam())
          if resource >= 0 and (${r.resources.map(t => 'resource == GameInfoTypes[' + quote(t) + ']').join(' or ')}) then n = n + 1 end
        end
      end
      ${apply(`n >= ${r.threshold} and 2 or (n > 0 and 1 or 0)`)}`);
        break;
      case 'placement':
        places.push(placementLua(r, quote));
        break;
      case 'worked':
        city.push(workedLua(r, ref => `GameInfoTypes[${quote(ruleType(project, ref, 'improvement'))}]`, apply));
        break;
      case 'connection':
        city.push(apply(connectionCount(r)));
        break;
      case 'trade':
        city.push(apply(tradeCount(r, trade.indexOf(r))));
        break;
      case 'territory':
        move.push(`local promotion = ${bonus}
  if promotion and u:IsHasPromotion(promotion) ~= active then u:SetHasPromotion(promotion, active) end`);
        break;
      case 'contact':
        turn.push(`for minor = GameDefines.MAX_MAJOR_CIVS, GameDefines.MAX_CIV_PLAYERS - 1 do
    local other = Players[minor]
    local team = Teams[p:GetTeam()]
    if other and other:IsAlive() and other:IsMinorCiv() and team:IsHasMet(other:GetTeam()) and not team:IsAtWar(other:GetTeam())
      and first(${quote(r.id)}, id, minor) then other:ChangeMinorCivFriendshipWithMajor(id, ${r.amount}) end
  end`);
        break;
      case 'plot':
        events.push(`GameEvents.BuildFinished.Add(function(id, x, y)
  local p = eligible(id)
  local tile = Map.GetPlot(x, y)
  if not p or not tile or tile:GetOwner() ~= id or tile:IsImprovementPillaged() then return end
  if tile:GetImprovementType() ~= ${improvement} then return end
  ${r.railroad ? 'if tile:GetRouteType() ~= GameInfoTypes.ROUTE_RAILROAD or tile:IsRoutePillaged() then return end' : ''}
  if first(${quote(r.id)}, id, tile:GetPlotIndex()) then p:ChangeJONSCulture(${r.amount}) end
end)`);
        break;
    }
  }

  const sections = [`-- Generated by FiveCivAlakazam. This context handles human and AI players alike.
local civ = GameInfoTypes[${quote(civ)}]
local function eligible(id)
  local p = Players[id]
  if civ and p and p:IsAlive() and p:GetCivilizationType() == civ then return p end
end`];
  if (saved) sections.push(`local save = Modding.OpenSaveData()
local function first(rule, id, subject)
  local key = ${quote(namespace)} .. rule .. "/" .. id .. "/" .. subject
  if save:GetValue(key) ~= nil then return false end
  save:SetValue(key, 1)
  return true
end`);
  if (move.length) sections.push(`local function position(p, u)
  if not u or not u:GetPlot() then return end
  local active = p:GetCivilizationType() == civ and u:IsCombatUnit() and u:GetPlot():GetTeam() == p:GetTeam()
  ${move.join('\n  ')}
end
GameEvents.UnitSetXY.Add(function(id, unit)
  local p = Players[id]
  if p and p:IsAlive() then position(p, p:GetUnitByID(unit)) end
end)`);
  if (city.length) sections.push(`local function setBonus(c, b, count)
  if b and c:GetNumRealBuilding(b) ~= count then c:SetNumRealBuilding(b, count) end
end`);
  sections.push(...places);
  if (city.length || move.length) {
    const clear = rules.filter(r => 'target' in r && r.kind !== 'territory' && r.kind !== 'founding' && r.kind !== 'timedCapture')
      .map(r => 'target' in r ? `setBonus(c, GameInfoTypes[${quote(ruleType(project, r.target, 'building'))}], 0)` : '');
    sections.push(`local function refresh(id)
  ${move.length ? 'local owner = Players[id]\n  if owner and owner:IsAlive() then for u in owner:Units() do position(owner, u) end end' : ''}
  local p = eligible(id)
  if not p then return end
  ${prepareTrade(trade)}
  ${city.length ? `for c in p:Cities() do
    do
      ${city.join('\n    end\n    do\n      ')}
    end
  end` : ''}
end
local function refreshAll()
  for id = 0, GameDefines.MAX_MAJOR_CIVS - 1 do refresh(id) end
end
Events.SequenceGameInitComplete.Add(refreshAll)
GameEvents.PlayerCityFounded.Add(refresh)
GameEvents.CityCaptureComplete.Add(function(old, _, x, y, owner)
  ${clear.length ? `local tile = Map.GetPlot(x, y)
  local c = tile and tile:GetPlotCity()
  if c and not eligible(owner) then
    ${clear.join('\n    ')}
  end` : ''}
  refresh(old)
  refresh(owner)
end)
${rules.some(r => r.kind === 'technology' || r.kind === 'resources') ? 'GameEvents.TeamTechResearched.Add(refreshAll)' : ''}
${rules.some(r => r.kind === 'population') ? `GameEvents.SetPopulation.Add(function(x, y)
  local tile = Map.GetPlot(x, y)
  local c = tile and tile:GetPlotCity()
  if c and eligible(c:GetOwner()) then refresh(c:GetOwner()) end
end)` : ''}
${rules.some(r => r.kind === 'resources' || r.kind === 'worked') ? 'GameEvents.BuildFinished.Add(refresh)' : ''}`);
    events.push('GameEvents.PlayerDoTurn.Add(refresh)');
  }
  const grants = rules.filter(r => r.kind === 'unitGrant');
  if (grants.length) events.push(unitGrantScript(project, grants, quote));
  if (turn.length) events.push(`GameEvents.PlayerDoTurn.Add(function(id)
  local p = eligible(id)
  if not p then return end
  ${turn.join('\n  ')}
end)`);
  return [...sections, ...events].join('\n\n') + '\n';
}

/**
 * One script per civilization with effects during play, registered in the .modinfo (build.ts), and its lines for
 * "What this mod does": each effect, its settings in their boxes' words, and that it runs as a small script, so the mod
 * is single player only (modinfo.ts). A civilization whose effects have a problem gets its lines but no script.
 */
export function gameplayOutput(project: ModProject): Pick<GeneratedMod, 'files' | 'explain'> {
  const result: Pick<GeneratedMod, 'files' | 'explain'> = { files: [], explain: [] };
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const views = viewContext(project, prefix);
  for (const c of civilizationsWithRules(project)) {
    const type = 'existing' in c.row ? c.row.existing : componentTypeName('civilization', c, prefix);
    const path = `Lua/${ownFileName(project.properties.guid, type.replace(/[^A-Z0-9_]/gi, '_'))}.lua`;
    const rules = c.ext.gameplayRules!;
    const ready = !scriptEffectProblems(project, c, views).some(p => p.severity === 'error');
    if (ready) result.files.push({ componentId: c.id, path, content: script(project, type, rules), updateDatabase: false, gameplay: true });
    result.explain.push({
      componentId: c.id,
      title: SCRIPT_WORDS.fold,
      details: [
        ...rules.flatMap(r => {
          const words = settingsWords(project, r);
          let said: string;
          try {
            said = describeRule(project, r);
          } catch {
            said = 'Its settings are damaged.';
          }
          return [`${ruleLabel(r.kind)}: ${said}`, ...(words ? [words] : [])];
        }),
        `${SCRIPT_WORDS.runs} ${SCRIPT_WORDS.multiplayer}`,
      ],
      technical: ready ? ['InGameUIAddin — ' + path] : ['Not written until its problems are fixed.'],
    });
  }
  return result;
}
