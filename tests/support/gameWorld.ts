/**
 * A stand-in for the part of the game that effects during play call, written in Lua, so a generated script can be run
 * (runLua.ts) and what it does read back. Tests of behaviour only: nothing here is the game.
 *
 * It follows the game's own Lua functions (names, argument order, results; CvGameCoreDLL_Expansion2/Lua) and the calls
 * the game makes to scripts (argument order: CvPlayer.cpp 2700-2715, 6642-6651, 12036-12046 and 4107-4114,
 * CvPolicyClasses.cpp 3041-3051, CvTeam.cpp 6215-6224, CvCity.cpp 7204-7214, CvPlot.cpp 8800-8810, CvUnit.cpp
 * 13411-13421). A function or a global the stand-in does not have stops the test, as does a building, policy, resource
 * or promotion that is not a number, so a script that misspells one cannot pass.
 *
 * What a test writes: PLAYER, CITY and UNIT make things; FOUND, CAPTURE, ADOPT, OPEN, GROW, RESEARCH, FINISH, MOVE, RAZE and
 * TURN do what the game does and then send its event; SEND sends an event alone, however odd; STATE is everything the
 * scripts can change, as one line; LOAD starts every script afresh, as opening a saved game does (the
 * world and the save data stay).
 */

/** Text as a Lua string that holds it exactly. */
const long = (s: string) => `[=====[\n${s}]=====]`;

const WORLD = `
local function strict(name, t)
  return setmetatable(t, { __index = function(_, k) error(name .. " has no " .. tostring(k), 2) end })
end
local function class(name)
  local methods = strict(name, {})
  return methods, function(fields) return setmetatable({ raw = fields }, { __index = methods }) end
end
local function whole(v, what)
  if type(v) ~= "number" or v ~= math.floor(v) then error(what .. " is " .. tostring(v) .. ", not a whole number", 3) end
  return v
end
local function id(v, what) if whole(v, what) < 0 then error(what .. " is none", 3) end return v end

-- Every name has a number, given when it is first asked for, from 0 for each kind (as each table of the game counts from
-- 0, and its first row is as good as any); one in MISSING has none, as in a game without it.
MISSING = {}
local ids, names = {}, setmetatable({}, { __index = function(t, k) t[k] = {}; return t[k] end })
local nextId = setmetatable({}, { __index = function() return 0 end })
GameInfoTypes = setmetatable({}, { __index = function(_, k)
  if type(k) ~= "string" or k == "" or MISSING[k] then return nil end
  if not ids[k] then
    local kind = k:match("^POLICY_BRANCH_") or k:match("^%u+_") or error("no kind of row: " .. k, 2)
    ids[k] = nextId[kind]; names[kind][ids[k]] = k; nextId[kind] = ids[k] + 1
  end
  return ids[k]
end })
T = GameInfoTypes
GameDefines = strict("GameDefines", { MAX_MAJOR_CIVS = 22, MAX_CIV_PLAYERS = 63 })
BRANCH_OF = {}
GameInfo = strict("GameInfo", {
  Policies = setmetatable({}, { __index = function(_, i) local n = names.POLICY_[i]; return n and { ID = i, Type = n, PolicyBranchType = BRANCH_OF[n] } end }),
  Resources = setmetatable({}, { __index = function(_, i) local n = names.RESOURCE_[i]; return n and { ID = i, Type = n } end }),
})

TURN_NOW, ELAPSED, ROLL = 0, 0, 0
Game = strict("Game", {
  GetGameTurn = function() return TURN_NOW end,
  GetElapsedGameTurns = function() return ELAPSED end,
  Rand = function(n, why) whole(n, "Rand"); assert(type(why) == "string"); ROLLS, SIDES = (ROLLS or 0) + 1, n; return ROLL end,
})
SAVED = {}
Modding = strict("Modding", { OpenSaveData = function() return strict("save data", {
  GetValue = function(_, k) assert(type(k) == "string"); return SAVED[k] end,
  SetValue = function(_, k, v) assert(type(k) == "string"); SAVED[k] = v end,
}) end })

local function bus(name, events)
  local t = {}
  for _, e in ipairs(events) do
    local list = {}
    t[e] = { list = list, Add = function(f) assert(type(f) == "function"); list[#list + 1] = f end }
  end
  return strict(name, t)
end
local function send(event, ...) for _, f in ipairs(event.list) do f(...) end end

-- The map: rows of 20; the six directions of a tile, in the game’s order.
local W, H, tiles = 20, 10, {}
local Plot, newPlot = class("Plot")
local City, newCity = class("City")
local Player, newPlayer = class("Player")
local Unit, newUnit = class("Unit")
local Team, newTeam = class("Team")
function Plot:GetX() return self.raw.x end
function Plot:GetY() return self.raw.y end
function Plot:GetPlotIndex() return self.raw.y * W + self.raw.x end
function Plot:GetOwner() return self.raw.owner end
function Plot:GetTeam() return self.raw.owner < 0 and -1 or Players[self.raw.owner]:GetTeam() end
function Plot:GetPlotCity() return self.raw.city end
function Plot:IsCity() return self.raw.city ~= nil end
function Plot:GetWorkingCity() return self.raw.assigned end
function Plot:GetImprovementType() return self.raw.improvement end
function Plot:SetImprovementType(i, builder) whole(i, "improvement"); whole(builder, "builder"); self.raw.improvement = i; self.raw.pillaged = false end
function Plot:IsImprovementPillaged() return self.raw.pillaged end
function Plot:GetRouteType() return self.raw.route end
function Plot:IsRoutePillaged() return self.raw.routePillaged end
-- A team that cannot see the resource yet is told there is none; asked for no team, the game tells what is there.
function Plot:GetResourceType(team) if team and self.raw.hidden then return -1 end return self.raw.resource end
function Plot:SetResourceType(r, n) self.raw.resource = id(r, "resource"); self.raw.amount = whole(n, "amount") end
function Plot:CanHaveResource(r, ignoreLatitude) id(r, "resource"); assert(ignoreLatitude == false); return self.raw.resource == -1 and self.raw.fits end
for y = 0, H - 1 do for x = 0, W - 1 do
  tiles[y * W + x] = newPlot({ x = x, y = y, owner = -1, improvement = -1, route = -1, resource = -1, pillaged = false, routePillaged = false, fits = true })
end end
function AT(x, y) if x < 0 or y < 0 or x >= W or y >= H then return nil end return tiles[y * W + x] end
function BESIDE(x, y, d)
  local odd = y % 2
  local step = ({ [0] = { odd, 1 }, { 1, 0 }, { odd, -1 }, { odd - 1, -1 }, { -1, 0 }, { odd - 1, 1 } })[d]
  return AT(x + step[1], y + step[2])
end
Map = strict("Map", { GetPlot = AT, PlotDirection = BESIDE })

Players, Teams = {}, {}
local function list(t) return function() local i = 0; return function() i = i + 1; return t[i] end end end
function Player:IsAlive() return self.raw.alive end
function Player:IsMinorCiv() return self.raw.id >= 22 and self.raw.id < 63 end
function Player:GetCivilizationType() return self.raw.civ end
function Player:GetTeam() return self.raw.team end
function Player:Cities() return list(self.raw.cities)() end
function Player:GetNumCities() return #self.raw.cities end
function Player:Units() return list(self.raw.units)() end
function Player:GetUnitByID(i) for _, u in ipairs(self.raw.units) do if u.raw.id == i then return u end end end
function Player:IsGoldenAge() return self.raw.golden end
function Player:GetGold() return self.raw.gold end
function Player:ChangeGold(n) self.raw.gold = self.raw.gold + whole(n, "Gold") end
function Player:ChangeFaith(n) self.raw.faith = self.raw.faith + whole(n, "Faith") end
function Player:ChangeJONSCulture(n) self.raw.culture = self.raw.culture + whole(n, "Culture") end
function Player:ChangeCombatExperience(n) self.raw.general = self.raw.general + whole(n, "points") end
function Player:GetTotalJONSCulturePerTurn() return self.raw.perTurn end
-- Setting what is so already changes nothing in the game; a script that does is counted (WRITES), for it should look first.
WRITES = 0
function Player:HasPolicy(p) return self.raw.policies[id(p, "policy")] or false end
function Player:SetHasPolicy(p, has) self.raw.policies[id(p, "policy")] = has; WRITES = WRITES + 1 end
function Player:IsPolicyBranchUnlocked(b) return self.raw.opened[id(b, "branch")] or false end
function Player:IsPolicyBranchFinished(b) return self.raw.finished[id(b, "branch")] or false end
function Player:IsCapitalConnectedToCity(c) return c.raw.connected end
function Player:GetCityConnectionGoldTimes100() return self.raw.connection end
function Player:IsDoF(other) return self.raw.friends[whole(other, "player")] or false end
function Player:GetTradeRoutes() return self.raw.out end
function Player:GetTradeRoutesToYou() return self.raw.into end
function Player:ChangeMinorCivFriendshipWithMajor(major, n)
  assert(self:IsMinorCiv()); self.raw.influence[major] = (self.raw.influence[major] or 0) + whole(n, "Influence")
end
function Team:IsHasTech(t) return self.raw.techs[id(t, "technology")] or false end
function Team:IsHasMet(t) return self.raw.met[whole(t, "team")] or false end
function Team:IsAtWar(t) return self.raw.war[whole(t, "team")] or false end

local unitIds = 0
function City:GetID() return self.raw.id end
function City:GetOwner() return self.raw.owner end
function City:GetX() return self.raw.x end
function City:GetY() return self.raw.y end
function City:Plot() return AT(self.raw.x, self.raw.y) end
function City:IsCapital() return Players[self.raw.owner].raw.cities[1] == self end
function City:GetPopulation() return self.raw.population end
function City:GetGameTurnFounded() return self.raw.founded end
function City:GetNumRealBuilding(b) return self.raw.real[id(b, "building")] or 0 end
function City:GetNumBuilding(b) return math.max(self:GetNumRealBuilding(b), self.raw.free[id(b, "building")] or 0) end
function City:SetNumRealBuilding(b, n) assert(whole(n, "count") >= 0); self.raw.real[id(b, "building")] = n; WRITES = WRITES + 1 end
function City:IsProduction() return self.raw.building ~= nil end
function City:IsProductionProcess() return self.raw.building == "process" end
function City:ChangeProduction(n) assert(self.raw.building and self.raw.building ~= "process"); self.raw.made = self.raw.made + whole(n, "Production") end
function City:GetResistanceTurns() return self.raw.resistance end
function City:ChangeResistanceTurns(n) self.raw.resistance = self.raw.resistance + whole(n, "turns") end
function City:IsBlockaded() return self.raw.blockaded end
-- The city's tile, the six beside it, then the rings of 12 and 18 (their order here is not the game's).
local function around(x, y)
  local found, seen, from = { AT(x, y) }, { [AT(x, y)] = true }, 1
  for _ = 1, 3 do
    local to = #found
    for i = from, to do for d = 0, 5 do
      local p = BESIDE(found[i].raw.x, found[i].raw.y, d)
      if p and not seen[p] then seen[p] = true; found[#found + 1] = p end
    end end
    from = to + 1
  end
  return found
end
function City:GetNumCityPlots() return 37 end
function City:GetCityIndexPlot(i) return around(self.raw.x, self.raw.y)[i + 1] end
function City:IsWorkingPlot(p) return self.raw.working[p] or false end

function Unit:GetOwner() return self.raw.owner end
function Unit:GetPlot() return self.raw.plot end
function Unit:GetUnitType() return self.raw.type end
function Unit:IsCombatUnit() return self.raw.combat or false end
function Unit:IsRanged() return self.raw.ranged or false end
function Unit:IsTrade() return self.raw.trade or false end
function Unit:IsGreatPerson() return self.raw.great or false end
function Unit:IsDelayedDeath() return self.raw.dead or false end
function Unit:IsHasPromotion(p) return self.raw.promotions[id(p, "promotion")] or false end
function Unit:SetHasPromotion(p, has) assert(type(has) == "boolean"); self.raw.promotions[id(p, "promotion")] = has; WRITES = WRITES + 1 end

function PLAYER(i, civ, team)
  team = team or i
  Players[i] = newPlayer({ id = i, civ = T[civ], team = team, alive = true, cities = {}, units = {}, golden = false, gold = 0, faith = 0, culture = 0,
    general = 0, perTurn = 0, policies = {}, opened = {}, finished = {}, connection = 0, friends = {}, out = {}, into = {}, influence = {} })
  Teams[team] = rawget(Teams, team) or newTeam({ techs = {}, met = {}, war = {} })
  return Players[i]
end
for i = 0, 63 do PLAYER(i, "CIVILIZATION_NOBODY").raw.alive = false end
local function own(c)
  c:Plot().raw.owner = c.raw.owner
  for d = 0, 5 do local p = BESIDE(c.raw.x, c.raw.y, d); if p then p.raw.owner = c.raw.owner end end
end
function CITY(owner, x, y)
  -- A city's number is its owner's own: two players' cities may have the same.
  local r = Players[owner].raw; r.cityIds = (r.cityIds or 0) + 1
  local c = newCity({ id = r.cityIds, owner = owner, x = x, y = y, population = 1, founded = TURN_NOW, real = {}, free = {}, made = 0, resistance = 0, connected = false, blockaded = false, working = {} })
  table.insert(Players[owner].raw.cities, c)
  AT(x, y).raw.city = c
  own(c)
  return c
end
function UNIT(owner, type, plot, more)
  unitIds = unitIds + 1
  local u = newUnit({ id = unitIds, owner = owner, type = T[type], plot = plot, promotions = {} })
  for k, v in pairs(more or {}) do u.raw[k] = v end
  table.insert(Players[owner].raw.units, u)
  return u
end

function FOUND(owner, x, y) local c = CITY(owner, x, y); send(GameEvents.PlayerCityFounded, owner, x, y); return c end
-- The new owner's city is another one, with its own number; the founding turn stays. Nothing built is kept, as with a bonus
-- building made here (never captured), but with KEEPS, as with a building of the mod's that can be.
KEEPS = false
function CAPTURE(c, by, peaceful)
  local old, x, y = c.raw.owner, c.raw.x, c.raw.y
  local capital = c:IsCapital()
  for i, o in ipairs(Players[old].raw.cities) do if o == c then table.remove(Players[old].raw.cities, i) break end end
  if #Players[old].raw.cities == 0 then Players[old].raw.alive = false end
  local n = CITY(by, x, y)
  n.raw.population, n.raw.founded = c.raw.population, c.raw.founded
  if KEEPS then n.raw.real = c.raw.real end
  send(GameEvents.CityCaptureComplete, old, capital, x, y, by, c.raw.population, not peaceful, 0, 0)
  return n
end
-- A city burnt to the ground: its tile is free for another (the game sends no event of its own).
function RAZE(c)
  for i, o in ipairs(Players[c.raw.owner].raw.cities) do if o == c then table.remove(Players[c.raw.owner].raw.cities, i) break end end
  c:Plot().raw.city = nil
end
function ADOPT(p, policy, finishes)
  Players[p].raw.policies[T[policy]] = true
  if finishes then Players[p].raw.finished[T[BRANCH_OF[policy]]] = true end
  send(GameEvents.PlayerAdoptPolicy, p, T[policy])
end
function OPEN(p, branch) Players[p].raw.opened[T[branch]] = true; send(GameEvents.PlayerAdoptPolicyBranch, p, T[branch]) end
function GROW(c, n) local was = c.raw.population; c.raw.population = n; send(GameEvents.SetPopulation, c.raw.x, c.raw.y, was, n) end
function RESEARCH(team, tech) Teams[team].raw.techs[T[tech]] = true; send(GameEvents.TeamTechResearched, team, T[tech], 1) end
-- What a build finishes: an improvement, or a route (then the event names no improvement).
function FINISH(p, plot, improvement, route)
  if improvement then plot.raw.improvement = T[improvement]; plot.raw.pillaged = false end
  if route then plot.raw.route = T[route]; plot.raw.routePillaged = false end
  send(GameEvents.BuildFinished, p, plot.raw.x, plot.raw.y, improvement and T[improvement] or -1)
end
function SEND(event, ...) send(GameEvents[event], ...) end
function STATE()
  local out = {}
  local function add(...) out[#out + 1] = table.concat({ ... }, ":") end
  local function counts(name, t) for k, v in pairs(t) do if v and v ~= 0 then add(name, k, tostring(v)) end end end
  for i = 0, 63 do
    local r = Players[i].raw
    add(i, r.gold, r.faith, r.culture, r.general); counts(i .. " policy", r.policies); counts(i .. " influence", r.influence)
    for n, c in ipairs(r.cities) do add(i, "city", n, c.raw.made, c.raw.resistance); counts(i .. " city " .. n, c.raw.real) end
    for n, u in ipairs(r.units) do counts(i .. " unit " .. n, u.raw.promotions) end
  end
  for i, p in pairs(tiles) do if p.raw.resource ~= -1 or p.raw.improvement ~= -1 then add("tile", i, p.raw.resource, p.raw.improvement) end end
  for k, v in pairs(SAVED) do if v ~= -1 then add("saved", k, v) end end
  table.sort(out); return table.concat(out, " ")
end
function MOVE(u, plot) u.raw.plot = plot; send(GameEvents.UnitSetXY, u.raw.owner, u.raw.id, plot and plot.raw.x or -1, plot and plot.raw.y or -1) end
-- A turn: every player alive, in order.
function TURN()
  TURN_NOW, ELAPSED = TURN_NOW + 1, ELAPSED + 1
  for i = 0, 63 do if Players[i].raw.alive then send(GameEvents.PlayerDoTurn, i) end end
end
function LOAD()
  GameEvents = bus("GameEvents", { "PlayerCityFounded", "CityCaptureComplete", "PlayerAdoptPolicy", "PlayerAdoptPolicyBranch", "TeamTechResearched", "SetPopulation", "BuildFinished", "PlayerDoTurn", "UnitSetXY" })
  Events = bus("Events", { "SequenceGameInitComplete" })
  for i, s in ipairs(SCRIPTS) do
    local f = assert(LOADER.loadstring(s, "script " .. i))
    -- Each script has its own globals, as each add-in of the game does; one it sets itself is a mistake.
    LOADER.setfenv(f, setmetatable({}, { __index = function(_, k)
      local v = _G[k]; if v == nil then error("no global " .. tostring(k), 2) end return v
    end, __newindex = function(_, k) error("sets the global " .. tostring(k), 2) end }))
    f()
  end
  send(Events.SequenceGameInitComplete)
end
`;

/** The Lua that makes the stand-in, with these scripts to start (LOAD starts them), then `play`, which prints what it finds. */
export const inWorld = (scripts: readonly string[], play: string): string =>
  `${WORLD}\nSCRIPTS = { ${scripts.map(long).join(', ')} }\n${play}\n`;
