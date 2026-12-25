/**
 * What the effects during play do (docs/gameplay-rules.md): the generated script of each kind, run in Lua 5.1 on a stand-in for
 * the game (tests/support/gameWorld.ts, which says what of the game it follows). Each kind does what its words say, for its
 * own civilization only, and goes on after a saved game is opened.
 */

import { describe, expect, it } from 'vitest';
import { newCivilization, newFreeBonusBuilding, newProject, newPromotion } from '../src/core/factory';
import { KEPT_KINDS, SCRIPT_KINDS, newRule, scriptEffectProblems, type GameplayRule, type Recipe } from '../src/core/gameplay';
import { generateMod } from '../src/core/generate';
import { viewContext } from '../src/core/itemView';
import { inWorld } from './support/gameWorld';
import { HAS_LUA, runLua } from './support/runLua';

const CIV = 'CIVILIZATION_X_RIVERS';
type Settings = Record<string, unknown>;
type Wanted = [kind: Recipe, settings?: Settings];

/** The script of a civilization "Rivers" (prefix X) with these effects; their bonuses are BUILDING_X_BONUS_1, _2, … (a promotion for a kept one). */
function scriptOf(wanted: readonly Wanted[], prefix = 'X'): string {
  const p = newProject('Rules', 'Test');
  p.properties.typePrefix = prefix;
  const civ = newCivilization('Rivers');
  p.components.push(civ);
  civ.ext.gameplayRules = wanted.map(([kind, settings], i) => {
    const kept: Partial<Record<Recipe, Settings>> = {
      technology: { tech: 'TECH_POTTERY' },
      worked: { improvement: 'IMPROVEMENT_FARM', cap: 3 },
      territory: {},
    };
    const base = kept[kind] ? { kind, target: '', ...kept[kind] } : newRule(kind as (typeof SCRIPT_KINDS)[number]);
    const rule = { ...base, id: `rule${i + 1}`, ...settings } as GameplayRule;
    if ('target' in rule) {
      const bonus = kind === 'territory' ? newPromotion(`Bonus ${i + 1}`) : newFreeBonusBuilding(`Bonus ${i + 1}`);
      p.components.push(bonus);
      rule.target = bonus.id;
    }
    return rule;
  });
  expect(scriptEffectProblems(p, civ, viewContext(p, prefix)).filter((i) => i.severity === 'error')).toEqual([]);
  const scripts = generateMod(p).files.filter((f) => f.path.endsWith('.lua'));
  expect(scripts).toHaveLength(1);
  return String(scripts[0]!.content);
}

/** The usual world: player 0 is the civilization, 1 another; `B` a city's bonus count, `R` a player's holdings. */
const START = `
PLAYER(0, "${CIV}"); PLAYER(1, "CIVILIZATION_ROME"); PLAYER(22, "CIVILIZATION_MINOR"); PLAYER(23, "CIVILIZATION_MINOR")
B1, B2 = T.BUILDING_X_BONUS_1, T.BUILDING_X_BONUS_2
function B(c, b) return c:GetNumRealBuilding(b or B1) end
function R(p) return Players[p].raw end
`;
const play = (wanted: readonly Wanted[] | readonly string[], lua: string): string[] => {
  const scripts = wanted.every((w): w is string => typeof w === 'string') ? wanted : [scriptOf(wanted as readonly Wanted[])];
  return runLua(inWorld(scripts, `${START}\n${lua}`)).map((l) => l.replace(/\t/g, ' '));
};

describe.skipIf(!HAS_LUA)('effects during play, run', () => {
  it('a script that never ends fails its test instead of hanging', () => {
    expect(() => runLua(inWorld(['while true do end'], 'LOAD()'), 10_000_000)).toThrow(/endless loop/);
    expect(() => runLua(inWorld(['GameEvents.PlayerDoTurn.Add(function() repeat until false end)'], `${START} LOAD(); TURN()`), 10_000_000)).toThrow(/endless loop/);
  });

  it('a script that uses what the game’s Lua has not fails its test', () => {
    for (const call of ['io.write("a")', 'loadstring("return 1")', 'require("a")', 'getfenv()', 'os.execute("true")', 'goto_ = nil goto a ::a::']) {
      expect(() => runLua(inWorld([call], 'LOAD()')), call).toThrow(/no global|nil value|expected near/);
      expect(() => runLua(call), call).toThrow(/nil value|expected near/);
    }
    expect(runLua('print(type(os.time()))')).toEqual(['number']);
  });

  it('conquest pays its reward each time, and a city given in peace or taken by another pays nothing', () => {
    for (const [reward, field] of [['faith', 'faith'], ['gold', 'gold'], ['culture', 'culture'], ['greatGeneral', 'general']] as const) {
      expect(play([['capture', { captureReward: reward, captureValue: 30 }]], `
        local a, b = CITY(1, 5, 5), CITY(1, 12, 5); CITY(1, 9, 2); CITY(0, 2, 2); LOAD()
        a = CAPTURE(a, 0); print(R(0).${field})
        CAPTURE(b, 0, true); print(R(0).${field})
        a = CAPTURE(a, 1); print(R(0).${field}, R(1).${field})
        CAPTURE(a, 0); print(R(0).${field})`), reward).toEqual(['30', '30', '30 0', '60']);
    }
  });

  it('a conquered city keeps its building for the turns asked for, the conquest’s own included, through a saved game', () => {
    expect(play([['timedCapture', { captureTurns: 3 }]], `
      local a = CITY(1, 5, 5); CITY(1, 9, 2); local home = CITY(0, 2, 2); TURN_NOW = 40; LOAD()
      a = CAPTURE(a, 0); print(B(a), B(home))
      TURN(); print(B(a)); LOAD(); TURN(); print(B(a)); TURN(); print(B(a)); TURN(); print(B(a))
      a = CAPTURE(a, 1); print(B(a)); TURN(); a = CAPTURE(a, 0); print(B(a)); a = CAPTURE(a, 1); a = CAPTURE(a, 0, true); print(B(a))`))
      .toEqual(['1 0', '1', '1', '0', '0', '0', '1', '0']);
  });

  it('the capital’s building follows the capital and restarts without stacking', () => {
    expect(play([['timedCapture', { captureTurns: 2, captureDestination: 'capital' }]], `
      local a, b = CITY(1, 5, 5), CITY(1, 9, 2); CITY(1, 15, 5); local home, second = CITY(0, 2, 2), CITY(0, 2, 6); LOAD()
      CAPTURE(a, 0); print(B(home), B(second)); TURN(); CAPTURE(b, 0); print(B(home)); TURN(); print(B(home))
      home = CAPTURE(home, 1); print(B(home), B(second)); TURN(); print(B(second))`)).toEqual(['1 0', '1', '1', '0 1', '0']);
  });

  it('a founded city gets the building only while no other has it', () => {
    expect(play([['founding']], `
      LOAD(); local a = FOUND(0, 2, 2); local b = FOUND(0, 6, 2); local c = FOUND(0, 10, 2); local r = FOUND(1, 14, 2); local r2 = FOUND(1, 14, 6)
      print(B(a), B(b), B(c), B(r), B(r2)); CAPTURE(b, 1); local d = FOUND(0, 10, 7); print(B(d)); LOAD(); print(B(FOUND(0, 2, 7)))`))
      .toEqual(['0 1 0 0 0', '1', '0']);
  });

  it('a branch pays once when opened or completed, and ends resistance', () => {
    const lua = `
      BRANCH_OF = { POLICY_OLIGARCHY = "POLICY_BRANCH_TRADITION", POLICY_LEGALISM = "POLICY_BRANCH_TRADITION", POLICY_TENET = "POLICY_BRANCH_ORDER" }
      local c = CITY(0, 2, 2); c.raw.resistance = 5; LOAD()
      OPEN(0, "POLICY_BRANCH_TRADITION"); print(R(0).culture, c.raw.resistance); OPEN(1, "POLICY_BRANCH_TRADITION")
      ADOPT(0, "POLICY_OLIGARCHY"); print(R(0).culture, c.raw.resistance); ADOPT(0, "POLICY_LEGALISM", true); print(R(0).culture, c.raw.resistance)
      LOAD(); OPEN(0, "POLICY_BRANCH_TRADITION"); OPEN(0, "POLICY_BRANCH_ORDER"); ADOPT(0, "POLICY_TENET", true); print(R(0).culture, R(1).culture)`;
    expect(play([['branch', { branchCulture: 12 }], ['branch', { milestone: 'complete', branchReward: 'resistance' }]], lua)).toEqual(['12 5', '12 5', '12 0', '12 0']);
  });

  it('a starting policy comes in a new game only, once', () => {
    const lua = `CITY(0, 2, 2); LOAD(); print(R(0).policies[T.POLICY_ARISTOCRACY], R(1).policies[T.POLICY_ARISTOCRACY])
      R(0).policies = {}; ELAPSED = 3; LOAD(); print(R(0).policies[T.POLICY_ARISTOCRACY])`;
    expect(play([['startPolicy']], lua)).toEqual(['true nil', 'nil']);
  });

  it('an adopted policy adds Production to what is being built, not to an empty queue or a process; opening a branch adds none', () => {
    const cities = `local a, b, c, d = CITY(0, 2, 2), CITY(0, 6, 2), CITY(0, 10, 2), CITY(0, 14, 2); a.raw.building, b.raw.building, c.raw.building = "x", "y", "process"
      R(0).perTurn = 9; LOAD(); OPEN(0, "POLICY_BRANCH_LIBERTY"); ADOPT(0, "POLICY_LEGALISM"); ADOPT(1, "POLICY_LEGALISM"); print(a.raw.made, b.raw.made, c.raw.made, d.raw.made)`;
    expect(play([['policy']], cities)).toEqual(['9 9 0 0']);
    expect(play([['policy', { source: 'fixed', amount: 4, scope: 'capital' }]], cities)).toEqual(['4 0 0 0']);
  });

  it('a building by number of citizens follows the city up and down, to its cap, and is not the captor’s', () => {
    expect(play([['population', { step: 5, cap: 3 }]], `
      local a, r = CITY(0, 2, 2), CITY(1, 9, 2); r.raw.population = 12; a.raw.population = 4; CITY(0, 2, 7); LOAD(); print(B(a), B(r))
      GROW(a, 5); print(B(a)); GROW(a, 29); print(B(a)); GROW(a, 10); print(B(a)); r = CAPTURE(r, 0); print(B(r)); a.raw.real[B1] = 2; print(B(CAPTURE(a, 1)))
      local n = WRITES; TURN(); LOAD(); print(WRITES - n)`)).toEqual(['0 0', '1', '3', '2', '2', '0', '0']);
  });

  it('counts the visible resources on the city’s tile and the six beside it', () => {
    expect(play([['resources', { resources: ['RESOURCE_HORSE', 'RESOURCE_COAL'], threshold: 3 }]], `
      local c = CITY(0, 5, 5); local edge = CITY(0, 0, 0); LOAD(); print(B(c), B(edge))
      AT(5, 5).raw.resource = T.RESOURCE_HORSE; AT(7, 5).raw.resource = T.RESOURCE_HORSE; TURN(); print(B(c))
      BESIDE(5, 5, 0).raw.resource = T.RESOURCE_WHEAT; local coal, more = BESIDE(5, 5, 1).raw, BESIDE(5, 5, 4).raw
      coal.resource, coal.hidden, more.resource = T.RESOURCE_COAL, true, T.RESOURCE_HORSE; TURN(); print(B(c)); coal.hidden = false; RESEARCH(0, "TECH_INDUSTRIALIZATION"); print(B(c))`))
      .toEqual(['0 0', '1', '1', '2']);
  });

  it('places a resource beside a founded city or under a finished improvement, one roll for each tile', () => {
    expect(play([['placement', { chancePercent: 100 }]], `
      AT(6, 5).raw.fits = false; AT(4, 5).raw.improvement = 3; LOAD(); FOUND(1, 12, 5); FOUND(0, 5, 5); local n = 0
      for d = 0, 5 do if BESIDE(5, 5, d).raw.resource == T.RESOURCE_WHEAT then n = n + 1 end end print(n, BESIDE(12, 5, 0).raw.resource, AT(5, 5).raw.resource)`)).toEqual(['4 -1 -1']);
    const mine = `local c = CITY(0, 5, 5); local t = BESIDE(5, 5, 1); LOAD()`;
    const rule: Wanted = ['placement', { deposit: 'RESOURCE_URANIUM', triggerTile: 'completion', chancePercent: 50, quantity: 4 }];
    expect(play([rule], `${mine} FINISH(0, t, "IMPROVEMENT_FARM"); print(t.raw.resource); FINISH(0, t, "IMPROVEMENT_MINE")
      print(t.raw.resource == T.RESOURCE_URANIUM, t.raw.amount, t.raw.improvement == T.IMPROVEMENT_MINE); FINISH(0, AT(15, 5), "IMPROVEMENT_MINE"); print(AT(15, 5).raw.resource)`))
      .toEqual(['-1', 'true 4 true', '-1']);
    expect(play([rule], `ROLL = 50; ${mine} FINISH(0, t, "IMPROVEMENT_MINE"); ROLL = 0; LOAD(); FINISH(0, t, "IMPROVEMENT_MINE"); print(t.raw.resource, ROLLS, SIDES)`)).toEqual(['-1 1 100']);
  });

  it('counts trade routes by city, route or Gold, either way, with the partners asked for', () => {
    const routes = `local a, b = CITY(0, 2, 2), CITY(0, 6, 2); local r, r2, m = CITY(1, 12, 2), CITY(1, 16, 2), CITY(22, 12, 7)
      local function route(from, to, mine, yours) return { FromCity = from, ToCity = to, FromID = from.raw.owner, ToID = to.raw.owner, FromGPT = mine, ToGPT = yours } end
      R(0).out = { route(a, r, 350, 100), route(a, r, 350, 100), route(a, r2, 200, 0), route(b, m, 150, 0), route(a, b, 0, 0) }; R(0).into = { route(r, b, 900, 260) }
      LOAD(); print(B(a), B(b))`;
    const count = (settings: Settings) => play([['trade', settings]], routes)[0];
    expect(count({})).toBe('2 1');
    expect(count({ measure: 'routes' })).toBe('3 1');
    expect(count({ measure: 'gold' })).toBe('5 1');
    expect(count({ measure: 'gold', goldPerCopy: 4 })).toBe('2 0');
    expect(count({ direction: 'incoming', measure: 'gold' })).toBe('0 2');
    expect(count({ direction: 'both' })).toBe('2 2');
    expect(count({ scope: 'empire', cap: 2 })).toBe('2 0');
    expect(count({ partner: 'minor' })).toBe('0 1');
    expect(count({ partner: 'major' })).toBe('2 0');
    expect(count({ partner: 'friend' })).toBe('0 0');
    expect(count({ partner: 'friendlyOrMinor' })).toBe('0 1');
    expect(count({ partner: 'otherTeam' })).toBe('2 1');
  });

  it('gives a building for a connection to the capital, or for its Gold', () => {
    const lua = `local a, b, c = CITY(0, 2, 2), CITY(0, 6, 2), CITY(0, 10, 2); a.raw.connected, b.raw.connected, c.raw.connected, c.raw.blockaded = true, true, true, true; R(0).connection = 2590
      LOAD(); print(B(a), B(b), B(c)); b.raw.connected, R(0).connection = false, -200; TURN(); print(B(a), B(b), B(c))`;
    expect(play([['connection']], lua)).toEqual(['0 1 0', '0 0 0']);
    expect(play([['connection', { excludeBlockaded: false }]], lua)).toEqual(['0 1 1', '0 0 1']);
    expect(play([['connection', { connectionMode: 'income', incomePercent: 20, cap: 100 }]], lua)).toEqual(['5 0 0', '0 0 0']);
  });

  it('gives a building for Gold held, in the capital, during a Golden Age', () => {
    expect(play([['treasury', { step: 100, cap: 5 }]], `
      local a, b = CITY(0, 2, 2), CITY(0, 6, 2); R(0).gold = 250; LOAD(); print(B(a)); R(0).golden = true; TURN(); print(B(a), B(b))
      R(0).gold = 9999; TURN(); print(B(a)); R(0).gold = -40; TURN(); print(B(a)); R(0).gold, R(0).golden = 300, false; TURN(); print(B(a))`)).toEqual(['0', '2 0', '5', '0', '0']);
  });

  it('gives civilians a promotion for good, and Great People when asked', () => {
    const lua = `local home, P = CITY(0, 2, 2), T.PROMOTION_MOBILITY; LOAD()
      local function has(owner, type, more) local u = UNIT(owner, type, nil, more); MOVE(u, home:Plot()); return u:IsHasPromotion(P) end
      print(has(0, "UNIT_SETTLER"), has(1, "UNIT_SETTLER"), has(0, "UNIT_WARRIOR", { combat = true }), has(0, "UNIT_CARGO_SHIP", { trade = true }), has(0, "UNIT_ARTIST", { great = true }))
      local late = UNIT(0, "UNIT_WORKER", home:Plot()); TURN(); print(late:IsHasPromotion(P)); MOVE(late, nil); local seen = UNIT(0, "UNIT_WORKER", home:Plot()); LOAD(); print(seen:IsHasPromotion(P))`;
    expect(play([['unitGrant']], lua)).toEqual(['true false false false false', 'true', 'true']);
    expect(play([['unitGrant', { allGreatPeople: true, grantUnits: [] }]], lua)).toEqual(['false false false false true', 'false', 'false']);
  });

  it('gives Influence once for each city-state met and at peace', () => {
    expect(play([['contact']], `
      CITY(0, 2, 2); CITY(22, 6, 6); CITY(23, 12, 6); local t = Teams[0].raw; t.met[22], t.met[23], t.war[23], t.met[1] = true, true, true, true; Players[24].raw.alive = false; t.met[24] = true; PLAYER(25, "CIVILIZATION_MINOR")
      LOAD(); print(R(22).influence[0]); TURN(); print(R(22).influence[0], R(23).influence[0]); LOAD(); t.war[23] = false; TURN(); TURN(); print(R(22).influence[0], R(23).influence[0], R(22).influence[1], R(24).influence[0], R(25).influence[0])`))
      .toEqual(['nil', '10 nil', '10 10 nil nil nil']);
  });

  it('pays once for a finished improvement, with its railroad in either order', () => {
    expect(play([['plot']], `
      CITY(0, 5, 5); local a, b, away = BESIDE(5, 5, 1), BESIDE(5, 5, 4), AT(15, 5); LOAD(); FINISH(0, a, "IMPROVEMENT_FARM"); print(R(0).culture); FINISH(0, a, nil, "ROUTE_RAILROAD"); print(R(0).culture)
      FINISH(0, b, nil, "ROUTE_RAILROAD"); FINISH(0, b, "IMPROVEMENT_FARM"); print(R(0).culture); LOAD(); FINISH(0, a, "IMPROVEMENT_FARM"); away.raw.route = T.ROUTE_RAILROAD; FINISH(0, away, "IMPROVEMENT_FARM"); print(R(0).culture)`))
      .toEqual(['0', '10', '20', '20']);
    expect(play([['plot', { railroad: false, amount: 3 }]], 'CITY(0, 5, 5); LOAD(); FINISH(0, AT(6, 5), "IMPROVEMENT_FARM"); FINISH(0, AT(4, 5), "IMPROVEMENT_MINE"); print(R(0).culture)')).toEqual(['3']);
  });

  it('keeps the kinds of an earlier version: a technology, worked improvements, a promotion on your land', () => {
    expect(play([['technology']], 'local a, r = CITY(0, 2, 2), CITY(1, 9, 2); LOAD(); print(B(a)); RESEARCH(1, "TECH_POTTERY"); RESEARCH(0, "TECH_POTTERY"); print(B(a), B(r)); print(B(FOUND(0, 2, 7)))')).toEqual(['0', '1 0', '1']);
    const worked = `local c = CITY(0, 5, 5); for d = 0, 4 do local p = BESIDE(5, 5, d); p.raw.improvement, p.raw.assigned = T.IMPROVEMENT_FARM, c; c.raw.working[p] = d < 3 end; BESIDE(5, 5, 0).raw.pillaged = true; LOAD(); print(B(c))`;
    expect(play([['worked']], worked)).toEqual(['2']);
    expect(play([['worked', { assigned: true, includePillaged: true, tilesPerCopy: 2 }]], worked)).toEqual(['2']);
    expect(play([['territory']], `local P = T.PROMOTION_X_BONUS_1; CITY(0, 2, 2); LOAD(); local u, w = UNIT(0, "UNIT_WARRIOR", nil, { combat = true }), UNIT(0, "UNIT_WORKER")
      MOVE(u, AT(2, 2)); MOVE(w, AT(2, 2)); print(u:IsHasPromotion(P), w:IsHasPromotion(P)); MOVE(u, AT(15, 5)); print(u:IsHasPromotion(P)); MOVE(u, nil)`)).toEqual(['true false', 'false']);
  });

  /** Every kind at once, each with a bonus of its own. */
  const everything: Wanted[] = [...SCRIPT_KINDS, ...KEPT_KINDS].map((k): Wanted => (k === 'capture' ? [k, { captureReward: 'gold', captureValue: 7 }] : k === 'policy' ? [k, { source: 'fixed' }] : [k]));
  /** A game that sends every event the scripts wait for. */
  const EVERY_EVENT = `
    BRANCH_OF = { POLICY_LEGALISM = "POLICY_BRANCH_TRADITION" }
    local function game(p, x)
      local a = FOUND(p, x, 2); local b = FOUND(p, x, 7); a.raw.building = "x"; GROW(a, 40); a.raw.resistance = 2; OPEN(p, "POLICY_BRANCH_TRADITION"); ADOPT(p, "POLICY_LEGALISM", true)
      RESEARCH(Players[p]:GetTeam(), "TECH_POTTERY"); FINISH(p, BESIDE(x, 2, 1), "IMPROVEMENT_FARM", "ROUTE_RAILROAD"); FINISH(p, AT(19, 9), "IMPROVEMENT_FARM")
      local u = UNIT(p, "UNIT_WARRIOR", nil, { combat = true }); MOVE(u, a:Plot()); MOVE(UNIT(p, "UNIT_WORKER"), a:Plot()); MOVE(u, nil)
      R(p).golden, R(p).gold = true, 1000; Teams[Players[p]:GetTeam()].raw.met[22] = true
      return a, b
    end`;

  it('runs every kind together through every event, a dead player, no city and a saved game', () => {
    expect(play(everything, `${EVERY_EVENT} CITY(22, 9, 9); LOAD(); TURN()
      local a, b = game(0, 3); local r, r2 = game(1, 13); TURN(); LOAD(); TURN(); r = CAPTURE(r, 0); b = CAPTURE(b, 1); r2 = CAPTURE(r2, 0); print(R(1).alive, R(0).gold); a = CAPTURE(a, 1); CAPTURE(r, 1); CAPTURE(r2, 1); print(R(0).alive); LOAD(); TURN()
      R(0).alive = true; LOAD(); TURN(); FOUND(0, 8, 4); TURN(); print("end")`)).toEqual(['true 1014', 'false', 'end']);
  });

  it('gives another civilization nothing', () => {
    expect(play(everything, `${EVERY_EVENT} CITY(22, 9, 9); LOAD(); game(1, 13); TURN(); LOAD(); TURN()
      for _, c in ipairs(R(1).cities) do for b, n in pairs(c.raw.real) do assert(n == 0) end assert(c.raw.made == 0) end
      for _, u in ipairs(R(1).units) do assert(next(u.raw.promotions) == nil) end for k in pairs(SAVED) do assert(not k:find("/rule%d+/1"), k) end print(R(1).culture, R(1).faith, R(1).gold)`)).toEqual(['0 0 1000']);
  });

  it('stays quiet when the game has none of what the mod names, and does the rest when one is missing', () => {
    const none = `setmetatable(MISSING, { __index = function(_, k) return k ~= "CIVILIZATION_ROME" and k ~= "CIVILIZATION_NOBODY" and k ~= "CIVILIZATION_MINOR" and %s end })`;
    const run = `${EVERY_EVENT} LOAD(); FOUND(0, 3, 2); GROW(FOUND(0, 3, 7), 20); TURN(); local r = CITY(1, 12, 5); CITY(1, 16, 5); CAPTURE(r, 0); MOVE(UNIT(0, "UNIT_WARRIOR", nil, { combat = true }), AT(3, 2)); print(R(0).gold)`;
    expect(play(everything, `${none.replace('%s', '(k:find("_X_") or k:find("^RESOURCE_"))')}; ${run}`)).toEqual(['0']);
    expect(play(everything, `for i = 1, 30 do MISSING["BUILDING_X_BONUS_" .. i] = true; MISSING["PROMOTION_X_BONUS_" .. i] = true end MISSING.RESOURCE_WHEAT, MISSING.PROMOTION_MOBILITY, MISSING.TECH_POTTERY = true, true, true; ${run}`)).toEqual(['7']);
  });

  /** The last civilization's place: GameDefines.MAX_MAJOR_CIVS - 1. */
  const LAST = 21;

  it('works for a civilization in the first place and in the last as a game is opened, and leaves a dead one alone', () => {
    const open = (alive: boolean) => `for _, i in ipairs({ 0, ${LAST} }) do local p = PLAYER(i, "${CIV}"); p.raw.alive = ${alive}; local c = CITY(i, i == 0 and 2 or 12, 5); c.raw.population = 40; UNIT(i, "UNIT_SETTLER", c:Plot()); UNIT(i, "UNIT_WARRIOR", c:Plot(), { combat = true }) end
      CITY(1, 7, 2); LOAD(); for _, i in ipairs({ 0, ${LAST} }) do local r = R(i); MOVE(r.units[2], r.cities[1]:Plot()); print(B(r.cities[1]), r.policies[T.POLICY_ARISTOCRACY], r.units[1]:IsHasPromotion(T.PROMOTION_MOBILITY), r.units[2]:IsHasPromotion(T.PROMOTION_X_BONUS_4)) end`;
    const kinds: Wanted[] = [['population', { step: 10, cap: 9 }], ['startPolicy'], ['unitGrant'], ['territory']];
    expect(play(kinds, open(true))).toEqual(['4 true true true', '4 true true true']);
    expect(play(kinds, open(false))).toEqual(['0 nil false false', '0 nil false false']);
    // A timed building that is not as it should be is put right on opening, and the last city-state counts as one.
    expect(play([['timedCapture', { captureTurns: 5 }], ['contact']], `PLAYER(${LAST}, "${CIV}"); CITY(${LAST}, 2, 2); CITY(1, 9, 9); PLAYER(62, "CIVILIZATION_MINOR"); Teams[${LAST}].raw.met[62] = true
      CITY(0, 16, 5); local a, b = CITY(1, 5, 5), CITY(1, 9, 2); LOAD(); a = CAPTURE(a, ${LAST}); b = CAPTURE(b, 0); a.raw.real[B1], b.raw.real[B1] = 0, 0; LOAD(); print(B(a), B(b)); TURN(); print(R(62).influence[${LAST}])`)).toEqual(['1 1', '10']);
  });

  it('a bonus that travels with a captured city goes from one its captor has no right to, and stays or starts afresh with the civilization', () => {
    const cities = 'KEEPS = true; local a, home = CITY(0, 5, 5), CITY(0, 2, 2); CITY(1, 12, 5); a.raw.population = 40';
    expect(play([['population', { step: 10, cap: 9 }]], `${cities}; LOAD(); print(B(a)); a = CAPTURE(a, 1); print(B(a)); PLAYER(2, "${CIV}"); a = CAPTURE(a, 2); print(B(a))
      local n = WRITES; a = CAPTURE(a, 0); print(B(a), WRITES - n)`)).toEqual(['4', '0', '4', '4 0']);
    // One that comes with the city but was not won by it goes too, and so does one whose time is not up.
    expect(play([['timedCapture', { captureTurns: 5 }]], `${cities}; local r = CITY(1, 9, 2); r.raw.real[B1] = 1; LOAD(); r = CAPTURE(r, 0, true); print(B(r)); r = CAPTURE(r, 1); r = CAPTURE(r, 0); print(B(r)); r = CAPTURE(r, 1); print(B(r))
      for k, v in pairs(SAVED) do if k:find("/1/%d+/0$") then assert(v == -1, k) end end`)).toEqual(['0', '1', '0']);
  });

  it('a founded city’s building is the city’s own and goes with it', () => {
    expect(play([['founding'], ['population', { step: 1, cap: 9 }]], 'KEEPS = true; LOAD(); FOUND(0, 2, 2); local b = FOUND(0, 6, 2); print(B(b), B(b, B2)); b = CAPTURE(b, 1); print(B(b), B(b, B2))')).toEqual(['1 1', '1 0']);
  });

  it('a timed building is written once as it comes and once as it goes', () => {
    expect(play([['timedCapture', { captureTurns: 3 }]], `CITY(0, 2, 2); local a = CITY(1, 5, 5); CITY(1, 9, 9); LOAD(); a = CAPTURE(a, 0); print(WRITES); TURN(); LOAD(); TURN(); print(WRITES, B(a)); TURN(); TURN(); print(WRITES, B(a))`))
      .toEqual(['1', '1 1', '2 0']);
  });

  it('the capital’s time goes on when another city is lost, and ends with the empire', () => {
    const timed: Wanted = ['timedCapture', { captureTurns: 9, captureDestination: 'capital' }];
    expect(play([timed], `local home = CITY(0, 2, 2); local a = CITY(1, 5, 5); CITY(1, 9, 9); LOAD(); a = CAPTURE(a, 0); CAPTURE(a, 1); print(B(home)); TURN(); print(B(home))`)).toEqual(['1', '1']);
    expect(play([timed], `local home = CITY(0, 2, 2); local a = CITY(1, 5, 5); CITY(1, 9, 9); LOAD(); a = CAPTURE(a, 0); CAPTURE(a, 1); home = CAPTURE(home, 1); print(R(0).alive); R(0).alive = true; home = CAPTURE(home, 0, true); print(B(home))`)).toEqual(['false', '0']);
  });

  it('times are kept apart: by effect, by player, and for a new city where one was burnt', () => {
    expect(play([['timedCapture', { captureTurns: 2 }], ['timedCapture', { captureTurns: 4 }]], `CITY(0, 2, 2); local a = CITY(1, 5, 5); CITY(1, 9, 9); LOAD(); a = CAPTURE(a, 0); print(B(a), B(a, B2)); TURN(); TURN(); print(B(a), B(a, B2)); TURN(); RAZE(a); print(B(FOUND(0, 5, 5), B2)); TURN(); print(B(AT(5, 5).raw.city, B2))`))
      .toEqual(['1 1', '0 1', '0', '0']);
    expect(play([['timedCapture', { captureTurns: 9 }]], `CITY(0, 2, 2); local a = CITY(1, 5, 5); CITY(1, 9, 9); LOAD(); a = CAPTURE(a, 0); print(B(a)); TURN(); RAZE(a); local n = FOUND(0, 5, 5); TURN(); print(B(n))`)).toEqual(['1', '0']);
    const twins = `PLAYER(2, "${CIV}"); local home, twin = CITY(0, 2, 2), CITY(2, 16, 2); local a = CITY(1, 5, 5); CITY(1, 9, 9); LOAD()`;
    expect(play([['timedCapture', { captureTurns: 9, captureDestination: 'capital' }]], `${twins}; CAPTURE(a, 0); TURN(); print(B(home), B(twin))`)).toEqual(['1 0']);
    // The same civilization twice in a game: each player's branches are its own, and each branch is one.
    expect(play([['branch']], `${twins}; OPEN(0, "POLICY_BRANCH_LIBERTY"); OPEN(2, "POLICY_BRANCH_LIBERTY"); print(R(0).culture, R(2).culture); OPEN(0, "POLICY_BRANCH_HONOR"); print(R(0).culture)`)).toEqual(['25 25', '50']);
  });

  it('a lost capital’s bonus is in the new one at once', () => {
    expect(play([['treasury', { step: 1, cap: 50 }]], `local a, b = CITY(0, 2, 2), CITY(0, 6, 2); CITY(1, 12, 5); R(0).golden = true; LOAD(); print(B(a), B(b)); R(0).gold = 7; TURN(); print(B(a), B(b)); CAPTURE(a, 1); print(B(b))`)).toEqual(['0 0', '7 0', '7']);
  });

  it('the count is right at once after what changes it: an improvement, a resource this mod just placed', () => {
    expect(play([['worked', { tilesPerCopy: 1 }]], `local c = CITY(0, 5, 5); local far = c:GetCityIndexPlot(36); far.raw.owner = 0; for _, t in ipairs({ far, AT(6, 5) }) do c.raw.working[t] = true end
      LOAD(); FINISH(0, AT(6, 5), "IMPROVEMENT_MINE"); print(B(c)); FINISH(0, AT(6, 5), "IMPROVEMENT_FARM"); print(B(c)); FINISH(0, far, "IMPROVEMENT_FARM"); print(B(c))`)).toEqual(['0', '1', '2']);
    expect(play([['worked']], `local c = CITY(0, 5, 5); for d = 0, 4 do local t = BESIDE(5, 5, d); t.raw.improvement, c.raw.working[t] = T.IMPROVEMENT_FARM, true end LOAD(); print(B(c))`)).toEqual(['3']);
    // Nor does one worked for another of your own.
    expect(play([['worked', { assigned: true }]], `local c, near = CITY(0, 5, 5), CITY(0, 5, 8); BESIDE(5, 5, 1).raw.improvement, BESIDE(5, 5, 1).raw.assigned = T.IMPROVEMENT_FARM, near; LOAD(); print(B(c))`)).toEqual(['0']);
    // Land that changes hands under a unit.
    expect(play([['territory']], `CITY(0, 2, 2); local u = UNIT(0, "UNIT_WARRIOR", AT(9, 5), { combat = true }); local function on() return u:IsHasPromotion(T.PROMOTION_X_BONUS_1) end LOAD(); print(on()); AT(9, 5).raw.owner = 0; TURN(); print(on()); AT(9, 5).raw.owner = 1; TURN(); print(on())`)).toEqual(['false', 'true', 'false']);
    // A tile worked for another player's city of the same number, or lost since, counts for neither.
    expect(play([['worked', { assigned: true }]], `local c, r = CITY(0, 5, 5), CITY(1, 9, 5); assert(c:GetID() == r:GetID()); for d, x in ipairs({ c, r, c }) do local t = BESIDE(5, 5, d).raw; t.improvement, t.assigned = T.IMPROVEMENT_FARM, x end
      BESIDE(5, 5, 3).raw.owner = 1; LOAD(); print(B(c))`)).toEqual(['1']);
    const both = (trigger: Settings): Wanted[] => [['resources', { resources: ['RESOURCE_URANIUM', 'RESOURCE_WHEAT'], threshold: 7 }], ['placement', { chancePercent: 100, ...trigger }]];
    expect(play(both({ deposit: 'RESOURCE_URANIUM', triggerTile: 'completion' }), 'local c = CITY(0, 5, 5); LOAD(); print(B(c)); FINISH(0, AT(6, 5), "IMPROVEMENT_MINE"); print(B(c))')).toEqual(['0', '1']);
    expect(play(both({}), 'LOAD(); print(B(FOUND(0, 5, 5)))')).toEqual(['1']);
  });

  it('a resource goes only on the tile of the mod’s own civilization, with the improvement asked for, whole, and none for a city’s tile', () => {
    const rule = (more: Settings = {}): Wanted => ['placement', { deposit: 'RESOURCE_URANIUM', triggerTile: 'completion', chancePercent: 50, ...more }];
    const got = 'print(AT(6, 5).raw.resource, ROLLS)';
    expect(play([rule()], `CITY(0, 5, 5); LOAD(); AT(6, 5).raw.improvement = T.IMPROVEMENT_MINE; FINISH(0, AT(6, 5), nil, "ROUTE_ROAD"); ${got}; ROLL = 49; FINISH(0, AT(6, 5), "IMPROVEMENT_MINE"); ${got}`)).toEqual(['-1 nil', '0 1']);
    expect(play([rule()], `CITY(1, 5, 5); CITY(0, 12, 5); LOAD(); FINISH(1, AT(6, 5), "IMPROVEMENT_MINE"); ${got}`)).toEqual(['-1 nil']);
    // The event may tell of an improvement the tile does not have, or no longer has whole.
    expect(play([rule()], `CITY(0, 5, 5); LOAD(); local m = T.IMPROVEMENT_MINE; SEND("BuildFinished", 0, 6, 5, m); ${got}; AT(6, 5).raw.improvement, AT(6, 5).raw.pillaged = m, true; SEND("BuildFinished", 0, 6, 5, m); ${got}`)).toEqual(['-1 nil', '-1 nil']);
    // The improvement is taken off and put back by its owner, so the game counts the resource.
    expect(play([rule()], `CITY(0, 5, 5); local t, seen = AT(6, 5), {}; t.SetImprovementType = nil; local set = getmetatable(t).__index.SetImprovementType
      rawset(t, "SetImprovementType", function(self, i, by) seen[#seen + 1] = i .. "/" .. by .. "/" .. self.raw.resource; set(self, i, by) end); LOAD(); FINISH(0, t, "IMPROVEMENT_MINE"); print(T.IMPROVEMENT_MINE, unpack(seen))`)).toEqual(['0 -1/0/-1 0/0/0']);
    expect(play([['placement', { chancePercent: 100 }]], 'CITY(0, 6, 5); LOAD(); FOUND(0, 5, 5); print(AT(6, 5).raw.resource, AT(4, 5).raw.resource)')).toEqual(['-1 0']);
    // At the map's edge some of the six tiles are none.
    expect(play([['placement', { chancePercent: 100 }]], 'LOAD(); FOUND(0, 0, 0); print(AT(1, 0).raw.resource)')).toEqual(['0']);
    expect(play([rule({ chancePercent: 100 })], `MISSING.IMPROVEMENT_MINE = true; CITY(0, 5, 5); LOAD(); SEND("BuildFinished", 0, 6, 5, nil); ${got}`)).toEqual(['-1 nil']);
  });

  it('a finished railroad on a pillaged improvement, or the other way round, pays only when both are whole', () => {
    expect(play([['plot']], `CITY(0, 5, 5); local a, b = AT(6, 5), AT(4, 5); a.raw.improvement, a.raw.pillaged = T.IMPROVEMENT_FARM, true; b.raw.route, b.raw.routePillaged = T.ROUTE_RAILROAD, true; LOAD()
      FINISH(0, a, nil, "ROUTE_RAILROAD"); FINISH(0, b, "IMPROVEMENT_FARM"); print(R(0).culture); FINISH(0, a, "IMPROVEMENT_FARM"); print(R(0).culture); b.raw.routePillaged = false; FINISH(0, b); print(R(0).culture)`)).toEqual(['0', '10', '20']);
  });

  it('a starting policy is not given in a game already going, nor again to one that has it', () => {
    expect(play([['startPolicy']], 'ELAPSED = 1; CITY(0, 2, 2); LOAD(); print(R(0).policies[T.POLICY_ARISTOCRACY], WRITES)')).toEqual(['nil 0']);
    expect(play([['startPolicy']], 'CITY(0, 2, 2); LOAD(); LOAD(); print(R(0).policies[T.POLICY_ARISTOCRACY], WRITES)')).toEqual(['true 1']);
    // "Restart Game" makes a new game that may keep what a mod saved.
    expect(play([['startPolicy']], 'CITY(0, 2, 2); LOAD(); PLAYER(0, CIV_X); LOAD(); print(R(0).policies[T.POLICY_ARISTOCRACY])'.replace('CIV_X', `"${CIV}"`))).toEqual(['true']);
    expect(play([['startPolicy']], 'MISSING.POLICY_ARISTOCRACY = true; CITY(0, 2, 2); LOAD(); print(next(R(0).policies))')).toEqual(['nil']);
  });

  it('a branch pays for its own milestone only: resistance of one turn ends, none is touched, a policy of no branch is nothing', () => {
    expect(play([['branch', { branchReward: 'resistance', branchType: 'POLICY_BRANCH_LIBERTY' }]], `local a, b = CITY(0, 2, 2), CITY(0, 6, 2); a.raw.resistance = 1; local calls = 0; local m = getmetatable(a).__index; local was = m.ChangeResistanceTurns
      rawset(m, "ChangeResistanceTurns", function(c, n) calls = calls + 1; was(c, n) end); LOAD(); OPEN(0, "POLICY_BRANCH_TRADITION"); print(a.raw.resistance); OPEN(0, "POLICY_BRANCH_LIBERTY"); print(a.raw.resistance, b.raw.resistance, calls)`)).toEqual(['1', '0 0 1']);
    expect(play([['branch', { milestone: 'complete' }]], `BRANCH_OF = { POLICY_LEGALISM = "POLICY_BRANCH_TRADITION" }; LOAD(); R(0).finished[T.POLICY_BRANCH_TRADITION] = true; ADOPT(0, "POLICY_LEGALISM"); print(R(0).culture)
      MISSING.POLICY_BRANCH_COMMERCE = true; ADOPT(0, "POLICY_LONE"); OPEN(0, "POLICY_BRANCH_TRADITION"); ADOPT(0, "POLICY_LEGALISM"); print(R(0).culture)`)).toEqual(['0', '25']);
  });

  it('no Culture a turn is no Production', () => {
    expect(play([['policy']], 'local a = CITY(0, 2, 2); a.raw.building = "x"; LOAD(); ADOPT(0, "POLICY_LEGALISM"); print(a.raw.made); R(0).perTurn = -5; ADOPT(0, "POLICY_OLIGARCHY"); print(a.raw.made)')).toEqual(['0', '0']);
  });

  it('counts the Gold of routes and connections to the piece, and a route to nowhere not at all', () => {
    expect(play([['trade', { measure: 'gold', goldPerCopy: 3 }]], `local a, r = CITY(0, 2, 2), CITY(1, 12, 2); local function to(c, p, g) return { FromCity = a, ToCity = c, FromID = 0, ToID = p, FromGPT = g, ToGPT = 0 } end
      R(0).out = { to(r, 1, 600) }; LOAD(); print(B(a)); R(0).out = { to(nil, 1, 900), to(r, -1, 900), { ToCity = r, FromID = 0, ToID = 1, FromGPT = 900, ToGPT = 0 } }; TURN(); print(B(a))
      R(0).out = { to(r, 1, -400) }; TURN(); print(B(a))`)).toEqual(['2', '0', '0']);
    // Two players' cities of the same number are two cities.
    expect(play([['trade']], `PLAYER(2, "CIVILIZATION_ROME"); local a, r, s = CITY(0, 2, 2), CITY(1, 12, 2), CITY(2, 16, 2); local function to(c, p) return { FromCity = a, ToCity = c, FromID = 0, ToID = p, FromGPT = 0, ToGPT = 0 } end
      R(0).out = { to(r, 1), to(s, 2) }; LOAD(); print(B(a))`)).toEqual(['2']);
    const partner = (kind: string) => play([['trade', { partner: kind }]], `PLAYER(2, "CIVILIZATION_ROME", 0); PLAYER(3, "CIVILIZATION_ROME"); local a, out = CITY(0, 2, 2), {}; R(0).friends = { [1] = true, [2] = true, [22] = true }
      for i, p in ipairs({ 1, 2, 3, 22, 23 }) do out[i] = { FromCity = a, ToCity = CITY(p, 3 * i, 7), FromID = 0, ToID = p, FromGPT = 0, ToGPT = 0 } end R(0).out = out; LOAD(); print(B(a))`)[0];
    expect(['foreign', 'major', 'minor', 'friend', 'friendlyOrMinor', 'otherTeam'].map(partner)).toEqual(['5', '3', '2', '2', '4', '4']);
    expect(play([['connection', { connectionMode: 'income', incomePercent: 20, cap: 12 }]], 'local a = CITY(0, 2, 2); R(0).connection = 5000; LOAD(); print(B(a)); R(0).connection = 9999; TURN(); print(B(a))')).toEqual(['10', '12']);
  });

  it('a unit that fights, trades, is dying, is not there or has the promotion is left alone', () => {
    expect(play([['unitGrant']], `local home, P = CITY(0, 2, 2):Plot(), T.PROMOTION_MOBILITY; LOAD()
      local function got(more) local u = UNIT(0, "UNIT_SETTLER", nil, more); local n = WRITES; MOVE(u, home); SEND("UnitSetXY", 0, u.raw.id, 2, 2); return tostring(u:IsHasPromotion(P)) .. (WRITES - n) end
      print(got(), got({ combat = true }), got({ ranged = true }), got({ trade = true }), got({ dead = true }), got({ owner = 1 }), got({ promotions = { [P] = true } }))
      local u = UNIT(0, "UNIT_SETTLER"); MOVE(u, nil); print(u:IsHasPromotion(P))`)).toEqual(['true1 false0 false0 false0 false0 false0 true0', 'false']);
    expect(play([['unitGrant']], 'MISSING.PROMOTION_MOBILITY = true; MOVE(UNIT(0, "UNIT_SETTLER"), CITY(0, 2, 2):Plot()); LOAD(); print(next(R(0).units[1].raw.promotions))'.replace('MOVE(UNIT', 'LOAD(); MOVE(UNIT'))).toEqual(['nil']);
  });

  it('an event that names no tile, city, unit, player or policy, or another’s city, changes nothing', () => {
    const quiet: Wanted[] = [['timedCapture', { captureDestination: 'capital' }], ...[...SCRIPT_KINDS, ...KEPT_KINDS].filter((k) => k !== 'founding' && k !== 'capture').map((k): Wanted => [k])];
    const odd = (wanted: Wanted[], events: string) => play(wanted, `local mine, other = CITY(0, 2, 2), CITY(1, 9, 5); CITY(1, 12, 2); BESIDE(9, 5, 1).raw.owner = 0; mine.raw.population, other.raw.population = 40, 40; UNIT(0, "UNIT_SETTLER", AT(2, 2)); LOAD(); TURN(); local was, n = STATE(), WRITES; ${events}; print(STATE() == was or STATE() .. " WAS " .. was, WRITES - n)`);
    expect(odd(quiet, `for _, at in ipairs({ { 99, 99 }, { 15, 8 } }) do local x, y = at[1], at[2]
        SEND("CityCaptureComplete", 1, false, x, y, 0, 3, true); SEND("CityCaptureComplete", 0, false, x, y, 1, 3, true); SEND("SetPopulation", x, y, 1, 0); SEND("PlayerCityFounded", 0, x, y); SEND("BuildFinished", 0, x, y, -1); SEND("BuildFinished", 0, x, y, T.IMPROVEMENT_FARM) end
      SEND("CityCaptureComplete", 1, false, 9, 5, 0, 3, true); SEND("CityCaptureComplete", 0, false, 2, 2, 0, 3, true); SEND("CityCaptureComplete", -1, false, 2, 2, 0, 3, false); SEND("PlayerCityFounded", 0, 9, 5)
      SEND("PlayerAdoptPolicyBranch", 0, 999); SEND("SetPopulation", 9, 5, 1, 2); SEND("UnitSetXY", 0, 999, 2, 2); SEND("UnitSetXY", -1, 1, 2, 2); SEND("PlayerDoTurn", -1)`)).toEqual(['true 0']);
    expect(odd([['branch', { milestone: 'complete' }]], 'SEND("PlayerAdoptPolicy", 0, 999)')).toEqual(['true 0']);
    expect(odd([['founding']], 'SEND("PlayerCityFounded", 0, 15, 8); SEND("PlayerCityFounded", 0, 9, 5); SEND("PlayerCityFounded", 0, 12, 2)')).toEqual(['true 0']);
    expect(odd([['capture', { captureReward: 'gold' }]], 'SEND("CityCaptureComplete", 0, false, 2, 2, 0, 3, true)')).toEqual(['true 0']);
  });

  it('a founded city’s building counts one given free, or standing in any other city', () => {
    expect(play([['founding']], `local a, b = CITY(0, 2, 2), CITY(0, 2, 7); LOAD(); b.raw.free[B1] = 1; print(B(FOUND(0, 6, 2))); b.raw.free = {}; print(B(FOUND(0, 6, 7)))`)).toEqual(['0', '1']);
  });

  it('two mods at once each do their own', () => {
    const other = scriptOf([['population', { step: 2, cap: 9 }], ['capture', { captureReward: 'gold', captureValue: 5 }], ['branch']], 'Y').replaceAll('CIVILIZATION_Y_RIVERS', CIV);
    const both = [scriptOf([['population', { step: 5, cap: 3 }], ['capture', { captureReward: 'gold', captureValue: 1 }], ['branch']]), other];
    expect(play(both, `local a, r = CITY(0, 2, 2), CITY(1, 9, 2); CITY(1, 14, 2); LOAD(); GROW(a, 10); print(B(a), B(a, T.BUILDING_Y_BONUS_1)); CAPTURE(r, 0); print(R(0).gold); OPEN(0, "POLICY_BRANCH_LIBERTY"); print(R(0).culture)`))
      .toEqual(['2 5', '6', '50']);
  });
});
