/**
 * “Scatter it over the map” on a new resource (core/resourceScatter.ts): the script it writes, what that script does on a
 * stand-in map (tests/support/runLua.ts), the mod around it, what is refused or warned about, and the file it is saved in.
 */

import { describe, expect, it } from 'vitest';
import { newProject, newResource } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { buildMod } from '../src/core/build';
import { inspectModinfo } from '../src/core/inspect';
import { loadProject } from '../src/core/migrate';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import { validateProject } from '../src/core/validate';
import { CURRENT_FORMAT_VERSION, type ModComponent, type ResourceComponent } from '../src/core/types';
import { SCATTER_FIELD } from '../src/core/resourceScatter';
import { HAS_LUA, runLua } from './support/runLua';

const resource = (name: string, base: string, each?: unknown, more: Partial<ResourceComponent> = {}): ResourceComponent => ({
  ...newResource(name),
  row: { new: base },
  ext: each === undefined ? {} : { scatterPerCivilization: each as number },
  ...more,
});
const projectOf = (...components: ModComponent[]) => {
  const p = newProject('Scatter', 'Test');
  p.components.push(...components);
  return p;
};
const scripts = (...components: ModComponent[]) => generateMod(projectOf(...components)).files.filter((f) => f.path.endsWith('.lua'));
const scriptOf = (r: ResourceComponent) => String(scripts(r)[0]!.content);
const issuesAt = (r: ResourceComponent, field = SCATTER_FIELD) => validateProject(projectOf(r)).filter((i) => i.componentId === r.id && i.field === field);

describe('the script', () => {
  it('is written only when the setting is on, once for each resource, and changes none of the rows', () => {
    expect(scripts(resource('Amber', 'RESOURCE_SILK'))).toEqual([]);
    const both = scripts(resource('Amber', 'RESOURCE_SILK', 2), resource('Jade', 'RESOURCE_GEMS', 1));
    expect(both.map((f) => /_(RESOURCE_\w+)\.lua$/.exec(f.path)?.[1])).toEqual(['RESOURCE_AMBER', 'RESOURCE_JADE']);
    const amber = resource('Amber', 'RESOURCE_SILK');
    const p = projectOf(amber);
    const rows = () => generateMod(p).files.filter((f) => /\.(xml|sql)$/.test(f.path)).map((f) => [f.path, f.content]);
    const before = rows();
    amber.ext = { scatterPerCivilization: 2 };
    expect(rows()).toEqual(before);
  });

  it('is loaded while playing, and marks the mod as single player', () => {
    const p = projectOf(resource('Amber', 'RESOURCE_SILK', 2));
    const files = generateMod(p).files;
    const lua = files.find((f) => f.path.endsWith('.lua'))!;
    expect(lua).toMatchObject({ updateDatabase: false, gameplay: true, componentId: p.components[0]!.id });
    const info = String(buildMod(p, () => Buffer.alloc(0), { includeArt: false }).files.find((f) => f.path.endsWith('.modinfo'))!.content);
    expect(inspectModinfo(info).entryPoints).toEqual([{ type: 'InGameUIAddin', file: lua.path }]);
    expect(info).toMatch(/<SupportsMultiplayer>0<\/SupportsMultiplayer>\s*<SupportsHotSeat>0</);
  });

  it('draws the amount on a tile for a strategic resource or one with amounts of its own, and puts 1 of any other', () => {
    const drawn = 'SetResourceType(resource, Map.GetRandomResourceQuantity(resource))';
    expect(scriptOf(resource('Tin', 'RESOURCE_IRON', 1))).toContain(drawn);
    expect(scriptOf(resource('Amber', 'RESOURCE_IRON', 1, { columns: { ResourceClassType: 'RESOURCECLASS_LUXURY' } }))).toContain('SetResourceType(resource, 1)');
    expect(scriptOf(resource('Amber', 'RESOURCE_SILK', 1, { lists: { Resource_QuantityTypes: { added: [{ Quantity: 3 }] } } }))).toContain(drawn);
  });

  it('is said by “What this mod does” and counted as a way of writing', () => {
    const r = resource('Amber', 'RESOURCE_SILK', 2);
    const said = generateMod(projectOf(r)).explain.filter((e) => e.componentId === r.id).flatMap((e) => e.details);
    expect(said.find((l) => l.startsWith('Scatter it over the map: about 2 tiles'))).toMatch(/single player only/);
    expect(said.join(' ')).not.toMatch(/random map scripts never place/);
    expect([...componentMethodsUsed(r)].map((m) => (typeof m === 'string' ? m : JSON.stringify(m))).join(' ')).toContain('resource.scatter');
  });
});

/** A stand-in for the parts of the game the script calls: a map of `width` by `height`, whose tiles `tile` may change by index. */
const world = (o: { width?: number; height?: number; players?: number; turns?: number; seed?: number; held?: number; tile?: string }) => `
math.randomseed(${o.seed ?? 1})
GameInfoTypes = setmetatable({}, { __index = function(_, k) if k ~= "RESOURCE_MISSING" then return k end end })
GameDefines = { MAX_MAJOR_CIVS = 22 }
Players = {}
for i = 0, 30 do Players[i] = { IsAlive = function() return i < ${o.players ?? 8} or i >= 22 end } end
GameInfo = { Features = function()
  local rows, i = { { ID = 0, NaturalWonder = false }, { ID = 7, NaturalWonder = true }, { ID = 8, NaturalWonder = 1 }, { ID = 9, NaturalWonder = 0 } }, 0
  return function() i = i + 1; return rows[i] end
end }
TURNS = ${o.turns ?? 0}
Game = { GetElapsedGameTurns = function() return TURNS end, Rand = function(n) return math.random(0, n - 1) end }
W, H = ${o.width ?? 40}, ${o.height ?? 25}
plots = {}
for i = 0, W * H - 1 do
  local t = { i = i, improvement = -1, feature = -1, fits = true }
  ${o.tile ?? ''}
  local p = { t = t }
  function p:GetX() return i % W end
  function p:GetY() return math.floor(i / W) end
  function p:GetImprovementType() return t.improvement end
  function p:IsOwned() return t.owned or false end
  function p:IsCity() return t.city or false end
  function p:IsStartingPlot() return t.start or false end
  function p:IsImpassable() return t.impassable or false end
  function p:GetFeatureType() return t.feature end
  function p:CanHaveResource(r, ignore) assert(r and ignore == false); return t.fits and not t.resource end
  function p:SetResourceType(r, n) assert(not t.resource); t.resource, t.amount = r, n end
  plots[i] = p
end
Map = {
  GetNumPlots = function() return W * H end,
  GetPlotByIndex = function(i) return plots[i] end,
  GetNumResources = function(r)
    assert(r, 'no resource')
    local n = ${o.held ?? 0}
    for i = 0, W * H - 1 do if plots[i].t.resource == r then n = n + 1 end end
    return n
  end,
  GetRandomResourceQuantity = function() return 4 end,
  PlotDistance = function(x, y, a, b) return math.max(math.abs(x - a), math.abs(y - b)) end,
}
HANDLERS = {}
Events = { SequenceGameInitComplete = { Add = function(f) table.insert(HANDLERS, f) end } }
function START() for _, f in ipairs(HANDLERS) do f() end end
function SHOW() for i = 0, W * H - 1 do local t = plots[i].t; if t.resource then print(i, t.resource, t.amount) end end print("end") end
`;
/** Each script is loaded on its own, as the game does. */
const load = (...lua: string[]) => lua.map((s) => `do ${s}\nend`).join('\n');
const placed = (lines: string[]) => lines.filter((l) => l !== 'end').map((l) => l.split('\t')).map(([i, type, amount]) => ({ i: Number(i), type, amount: Number(amount) }));
const play = (o: Parameters<typeof world>[0], lua: string, after = 'START() SHOW()') => placed(runLua(`${world(o)}\n${lua}\n${after}`));

describe.skipIf(!HAS_LUA)('what the script does as a game starts', () => {
  const two = load(scriptOf(resource('Amber', 'RESOURCE_SILK', 2)));

  it('puts the number asked for each major civilization in the game', () => {
    for (const players of [1, 4, 8]) expect(play({ players }, two), `${players}`).toHaveLength(2 * players);
    expect(play({}, two).every((t) => t.type === 'RESOURCE_AMBER' && t.amount === 1)).toBe(true);
    expect(play({}, load(scriptOf(resource('Tin', 'RESOURCE_IRON', 1))))[0]!.amount).toBe(4);
  });

  it('spreads them, and moves closer only when the fitting land is short', () => {
    const gaps = (tiles: { i: number }[], width: number) =>
      Math.min(...tiles.flatMap((a, n) => tiles.slice(n + 1).map((b) => Math.max(Math.abs((a.i % width) - (b.i % width)), Math.abs(Math.floor(a.i / width) - Math.floor(b.i / width))))));
    for (const seed of [1, 2, 3, 4, 5]) expect(gaps(play({ seed }, two), 40)).toBeGreaterThanOrEqual(4);
    // Sixteen are asked for and only a block of twenty tiles fits: all sixteen are placed, side by side.
    expect(play({ tile: 't.fits = i % W < 5 and i < W * 4' }, two)).toHaveLength(16);
    // Five on the same twenty: they start two apart, which some orders leave no room for, so the last go side by side.
    const again = 'for seed = 1, 20 do math.randomseed(seed) for i = 0, W * H - 1 do plots[i].t.resource = nil end START() SHOW() end';
    expect(play({ width: 5, height: 4, players: 5 }, load(scriptOf(resource('Amber', 'RESOURCE_SILK', 1))), again)).toHaveLength(100);
  });

  it('leaves out ruins, owned land, cities, starts, impassable tiles and natural wonders', () => {
    const tile = `local bad = { { improvement = 3 }, { owned = true }, { city = true }, { start = true }, { impassable = true }, { feature = 7 }, { fits = false } }
      if i >= 10 then for k, v in pairs(bad[i % 7 + 1]) do t[k] = v end end`;
    const tiles = play({ tile }, two);
    expect(tiles).toHaveLength(10);
    expect(tiles.every((t) => t.i < 10)).toBe(true);
  });

  it('leaves out a natural wonder however the game gives its yes, and no other feature', () => {
    const on = (feature: number) => play({ tile: `t.feature = ${feature}` }, two).length;
    expect([-1, 0, 7, 8, 9].map(on)).toEqual([16, 16, 0, 0, 16]);
  });

  it('may use every fitting tile, the first and the last of the map included, and any of them first', () => {
    const one = load(scriptOf(resource('Amber', 'RESOURCE_SILK', 1)));
    expect(play({ width: 1, height: 1, players: 1 }, one)).toHaveLength(1);
    expect(play({ width: 5, height: 4, players: 20 }, one)).toHaveLength(20);
    for (const width of [2, 3, 4]) {
      const again = `for seed = 1, 40 do math.randomseed(seed) for i = 0, W * H - 1 do plots[i].t.resource = nil end START() SHOW() end`;
      const first = new Set(play({ width, height: 1, players: 1 }, one, again).map((t) => t.i));
      expect(first.size, `${width} tiles`).toBe(width);
    }
  });

  it('takes the first tiles far apart in both directions', () => {
    // Two for a strip of 30 tiles, each way: at least 3 apart (the square root of 15, rounded down).
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const [a, b] = play({ width: 30, height: 1, players: 2, seed }, load(scriptOf(resource('Amber', 'RESOURCE_SILK', 1))));
      const [c, d] = play({ width: 1, height: 30, players: 2, seed }, load(scriptOf(resource('Amber', 'RESOURCE_SILK', 1))));
      expect(Math.abs(a!.i - b!.i)).toBeGreaterThanOrEqual(3);
      expect(Math.abs(c!.i - d!.i)).toBeGreaterThanOrEqual(3);
    }
  });

  it('does nothing harmful on a map with no fitting tile, or without its resource', () => {
    expect(play({ tile: 't.fits = false' }, two)).toEqual([]);
    expect(play({ players: 0 }, two)).toEqual([]);
    expect(play({}, two.replace('GameInfoTypes["RESOURCE_AMBER"]', 'GameInfoTypes["RESOURCE_MISSING"]'))).toEqual([]);
  });

  it('runs once: not again on a save of the first turn, nor in a game already begun', () => {
    expect(play({}, two, 'START() START() SHOW()')).toHaveLength(16);
    expect(play({ turns: 30 }, two)).toEqual([]);
  });

  it('keeps no mark in the save, so a game restarted on a new map gets its own', () => {
    expect(two).not.toMatch(/OpenSaveData/);
    // The same session and turn, the map made anew with none on it.
    const restarted = 'START() for i = 0, Map.GetNumPlots() - 1 do Map.GetPlotByIndex(i).t.resource = nil end START() SHOW()';
    expect(play({}, two, restarted)).toHaveLength(16);
  });

  it('adds none to a ready-made map or scenario that already holds it', () => {
    expect(play({ held: 1 }, two)).toEqual([]);
  });

  it('shares the map with another mod doing the same', () => {
    // Two mods, each with its own id; they even call their resource the same.
    const other = load(scriptOf(resource('Jade', 'RESOURCE_GEMS', 3)));
    const tiles = play({}, `${two}\n${other}`);
    expect(tiles.filter((t) => t.type === 'RESOURCE_AMBER')).toHaveLength(16);
    expect(tiles.filter((t) => t.type === 'RESOURCE_JADE')).toHaveLength(24);
    const paths = [1, 2].map(() => scripts(resource('Amber', 'RESOURCE_SILK', 2))[0]!);
    expect(paths[0]!.path).not.toBe(paths[1]!.path);
  });

  it('places as asked on the game’s largest map without a long wait', () => {
    expect(play({ width: 128, height: 80, players: 22 }, load(scriptOf(resource('Amber', 'RESOURCE_SILK', 10))))).toHaveLength(220);
  });
});

describe('what is refused or warned about', () => {
  it('refuses a number the script cannot use, and writes no script for it', () => {
    for (const each of [0, -1, 1.5, 11]) {
      const r = resource('Amber', 'RESOURCE_SILK', each);
      expect(issuesAt(r).filter((i) => i.severity === 'error').map((i) => i.message).join(), String(each)).toMatch(/whole number of tiles for each civilization, from 1 to 10/);
      expect(scripts(r)).toEqual([]);
    }
  });

  it('counts as a way into a game, for a bonus resource too', () => {
    expect(issuesAt(resource('Amber', 'RESOURCE_SILK'))[0]?.message).toMatch(/Switch on “Scatter it over the map” \(Where it appears\)/);
    expect(issuesAt(resource('Amber', 'RESOURCE_SILK', 1))).toEqual([]);
    expect(issuesAt(resource('Rye', 'RESOURCE_WHEAT', 1))).toEqual([]);
  });

  it('warns when the game would refuse it on every tile', () => {
    expect(issuesAt(resource('Mace', 'RESOURCE_NUTMEG', 1))[0]?.message).toMatch(/keeps a resource with “Belongs to a civilization’s ability” off every tile/);
    expect(issuesAt(resource('Lacquer', 'RESOURCE_PORCELAIN', 1), 'OnlyMinorCivs').some((i) => /“Scatter it over the map” would put it on a tile, but/.test(i.message))).toBe(true);
    expect(issuesAt(resource('Amber', 'RESOURCE_SILK', 1, { columns: { MinLatitude: 80, MaxLatitude: 10 } }))[0]?.message).toMatch(/latitude band starts above/);
    expect(issuesAt(resource('Tin', 'RESOURCE_IRON', 1, { columns: { Hills: 0, Flatlands: 0 } }))[0]?.message).toMatch(/puts none on the map, because both/);
    // Fish: neither is on, but water is neither.
    expect(issuesAt(resource('Kelp', 'RESOURCE_FISH', 1))).toEqual([]);
  });
});

describe('the project file', () => {
  it('keeps it (no format was made for it), and refuses words for a number', () => {
    const p = projectOf(resource('Amber', 'RESOURCE_SILK', 2));
    const file = JSON.parse(JSON.stringify(p)) as typeof p;
    expect(CURRENT_FORMAT_VERSION).toBe(16);
    expect((loadProject(file).components[0] as ResourceComponent).ext).toEqual({ scatterPerCivilization: 2 });
    (file.components[0]!.ext as Record<string, unknown>).scatterPerCivilization = 'two';
    expect(() => loadProject(file)).toThrow(/Scatter it over the map/);
  });
});
