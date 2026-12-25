/**
 * docs/reference/game-code/religions-great-works-routes.md,
 * Parts 8 and 9: the road and railroad as a change area (state 2) and the city
 * focus as a new kind of item with a change area on Wealth and Research
 * (state 1). What is offered and what is never, tiles per move as the box's
 * units, the game's traps refused or warned, the words of the preview, and the
 * SQL as the game's database takes it.
 */
import { describe, expect, it } from 'vitest';
import { newProcess, newProject, newTechnology, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { COMPONENT_DEFS } from '../src/core/registry';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { areaSpec } from '../src/core/schema/areas';
import { childTableSpec } from '../src/core/schema/childTables';
import { columnWords, shownNumber, storedNumber, type ColumnNumberSpec } from '../src/core/schema/tableFields';
import { componentTypeName } from '../src/core/ids';
import { freshRealDb, applyUpdateFiles, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import type { ModComponent, ModProject, ProcessComponent, TweakComponent, ValidationIssue } from '../src/core/types';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('Routes', 'T', { typePrefix: '' });
  p.components.push(...components);
  return p;
}
const issuesOf = (c: ModComponent, ...others: ModComponent[]): ValidationIssue[] => validateProject(project(...others, c)).filter((i) => i.componentId === c.id);
function change(area: TweakComponent['area'], existing: string, fill: (t: TweakComponent) => void = () => {}): TweakComponent {
  const t = newTweak(`${existing} changes`);
  t.area = area;
  t.row = { existing };
  fill(t);
  return t;
}
const explainOf = (c: ModComponent, ...others: ModComponent[]) => generateMod(project(...others, c)).explain.filter((e) => e.componentId === c.id).flatMap((e) => e.details);

/** Run the mod's files on the real game database and read rows back. */
function inGame(p: ModProject, sql: string): Record<string, unknown>[] {
  const files = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(files));
  try {
    expect(applyUpdateFiles(db, files)).toEqual([]);
    return db.prepare(sql).all() as Record<string, unknown>[];
  } finally {
    db.close();
  }
}

describe('roads and railroads: changeable, never new (Part 8)', () => {
  it('offers the two game rows, and no new route', () => {
    const info = tweakTargetInfo('route');
    expect([...info.types]).toEqual(['ROUTE_ROAD', 'ROUTE_RAILROAD']);
    expect(Object.keys(COMPONENT_DEFS)).not.toContain('route');
    expect(info.areaLabel).toBe('Road or railroad');
  });

  it('offers tiles per move, the speed limit, upkeep and the Advanced Start price, and never the rank or the railroad bonus', () => {
    const spec = areaSpec('route', 'existing');
    expect([...spec.columns].sort()).toEqual(['AdvancedStartCost', 'FlatMovement', 'GoldMaintenance', 'IconAtlas', 'Movement', 'PortraitIndex']);
    expect(spec.lists.map((l) => l.table)).toEqual(['Route_TechMovementChanges', 'Route_Yields', 'Route_ResourceQuantityRequirements']);
    const hidden = new Map(tweakTargetInfo('route').hidden.map((h) => [h.column, h.reason]));
    expect(hidden.get('Value')).toMatch(/railroads unbuildable over roads/);
    expect(hidden.get('Industrial')).toMatch(/take the bonus from the railroad/);
    // A change that sets one anyway is refused.
    expect(issuesOf(change('route', 'ROUTE_ROAD', (t) => (t.columns = { Value: 3 }))).some((i) => i.severity === 'error' && i.field === 'Value')).toBe(true);
  });

  it('shows the cost of a tile as tiles per move, and writes the cost back', () => {
    const words = columnWords('Routes', 'Movement')!.spec as ColumnNumberSpec;
    expect(words.label).toBe('Tiles per move');
    // The road's 30 is 2 tiles, the railroad's 20 is 3; 3 tiles is 20, and 7 is rounded to 9 (6.67 tiles).
    expect([shownNumber(words, 30), shownNumber(words, 20), storedNumber(words, 3), storedNumber(words, 7), shownNumber(words, 9)]).toEqual([2, 3, 20, 9, 6.67]);
    // A cost of 0 or less is no number of tiles.
    expect(shownNumber(words, 0)).toBeUndefined();
    // The railroad's speed limit (6 per move a unit has) is 10 tiles a turn for every unit.
    expect(shownNumber(columnWords('Routes', 'FlatMovement')!.spec as ColumnNumberSpec, 6)).toBe(10);
    const road = change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 20 }));
    expect(explainOf(road).join(' ')).toMatch(/Tiles per move 2 → 3/);
  });

  it('a cost per tile the box cannot show is refused by the game’s own value; one above 30 tiles by tiles', () => {
    const zero = issuesOf(change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 0 })));
    expect(zero.find((i) => i.field === 'Movement' && i.severity === 'error')?.message).toMatch(/from 1 to 30\. The number stored for the game is 0 \(its cost per tile\), which this box cannot show/);
    // A cost of 1 is 60 tiles per move, above the box's 30.
    expect(issuesOf(change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 1 }))).find((i) => i.field === 'Movement' && i.severity === 'error')?.message).toMatch(/set to 60/);
    // A cost the game cannot keep (22.5) is named as it is stored.
    expect(issuesOf(change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 22.5 }))).find((i) => i.field === 'Movement')?.message).toMatch(/set to 2.67, which the game would have to store as 22.5 \(its cost per tile\)/);
    // The preview says a cost of 0 as the number stored, not as "→ 0".
    expect(explainOf(change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 0 }))).join(' ')).toMatch(/Tiles per move: 2 → none \(stored as 0\)/);
  });

  it('warns, in tiles, when a road reaches the game’s cap of 60 tiles per move once Machinery is known', () => {
    // 10 (6 tiles per move) less Machinery's 10 is 0, which the game charges as 1: 60 tiles per move.
    const road = change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 10 }));
    const found = issuesOf(road).find((i) => /cap of 60 tiles per move/.test(i.message))!;
    expect(found).toMatchObject({ severity: 'warning', field: 'Movement' });
    expect(found.message).toMatch(/once Machinery is known/);
    expect(found.message).toMatch(/6 tiles per move; 60 tiles per move \(the game’s cap\) with Machinery/);
    expect(found.message).not.toMatch(/sixtieths/);
    // 0 and 1 play the same: a cost of 11 less 10 is 1, the cap too.
    expect(issuesOf(change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 11 }))).some((i) => /cap of 60/.test(i.message))).toBe(true);
    // At the box's own maximum (30 tiles: a cost of 2) with no technology cutting it, nothing is said.
    const rail = change('route', 'ROUTE_RAILROAD', (t) => (t.columns = { Movement: 2 }));
    expect(issuesOf(rail).filter((i) => i.field === 'Movement' && i.severity === 'error')).toEqual([]);
    expect(issuesOf(rail).some((i) => /cap of 60/.test(i.message))).toBe(false);
  });

  it('counts every technology that cuts it, in any order, even when another adds to it', () => {
    // 30 - 10 (Machinery) - 25 (Steam Power) + 20 (Railroad): with the two cuts first it reaches -5.
    const road = change('route', 'ROUTE_ROAD', (t) => {
      t.lists = { Route_TechMovementChanges: { added: [{ TechType: 'TECH_STEAM_POWER', MovementChange: -25 }, { TechType: 'TECH_RAILROAD', MovementChange: 20 }] } };
    });
    const found = issuesOf(road).find((i) => /cap of 60 tiles per move/.test(i.message))!;
    expect(found).toMatchObject({ severity: 'warning', field: 'Route_TechMovementChanges' });
    expect(found.message).toMatch(/Machinery and Steam Power/);
  });

  it('names this mod’s own technology by its name', () => {
    const tech = newTechnology('Hover Paving');
    const type = componentTypeName('technology', tech, '');
    const road = change('route', 'ROUTE_ROAD', (t) => (t.lists = { Route_TechMovementChanges: { added: [{ TechType: type, MovementChange: -30 }] } }));
    expect(issuesOf(road, tech).find((i) => /cap of 60/.test(i.message))?.message).toMatch(/Machinery and Hover Paving/);
  });

  it('warns when a road would be as fast as a railroad for a unit with 2 moves, and never for the game’s own', () => {
    // The game's: a road tile 20 after Machinery, a railroad tile 12 (its limit, 6 × 2).
    expect(issuesOf(change('route', 'ROUTE_ROAD', (t) => (t.columns = { GoldMaintenance: 2 })))).toEqual([]);
    const fast = change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 15 }));
    expect(issuesOf(fast).find((i) => /as fast as railroads/.test(i.message))).toMatchObject({ severity: 'warning', field: 'Movement' });
    // Said on a change to the railroad too, read with this mod's change to the road.
    const slowRail = change('route', 'ROUTE_RAILROAD', (t) => (t.columns = { FlatMovement: 30 }));
    expect(issuesOf(slowRail).find((i) => /as fast as railroads/.test(i.message))).toMatchObject({ severity: 'warning', field: 'FlatMovement' });
  });

  it('the lists say what the game does and are written for the row', () => {
    expect(childTableSpec('Route_Yields')!.hint).toMatch(/every city’s own tile/);
    // The tile's yield shows it; only the worker's build preview leaves it out.
    expect(childTableSpec('Route_Yields')!.hint).toMatch(/A tile’s yield shows it, but nothing says where it comes from, and the worker’s preview of a build leaves it out/);
    expect(childTableSpec('Route_ResourceQuantityRequirements')!.hint).toMatch(/does not stop a worker who lacks/);
    const road = change('route', 'ROUTE_ROAD', (t) => {
      t.columns = { Movement: 20, GoldMaintenance: 0 };
      t.lists = { Route_Yields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] }, Route_TechMovementChanges: { removed: [{ TechType: 'TECH_MACHINERY' }] } };
    });
    expect(issuesOf(road)).toEqual([]);
    const p = project(road);
    expect(inGame(p, "SELECT Movement, GoldMaintenance, Value, Industrial FROM Routes WHERE Type = 'ROUTE_ROAD'")).toEqual([{ Movement: 20, GoldMaintenance: 0, Value: 1, Industrial: 0 }]);
    expect(inGame(p, "SELECT YieldType, Yield FROM Route_Yields WHERE RouteType = 'ROUTE_ROAD' ORDER BY YieldType")).toEqual([
      { YieldType: 'YIELD_FOOD', Yield: 0 },
      { YieldType: 'YIELD_GOLD', Yield: 1 },
    ]);
    expect(inGame(p, "SELECT COUNT(*) AS n FROM Route_TechMovementChanges WHERE RouteType = 'ROUTE_ROAD'")).toEqual([{ n: 0 }]);
    expect(explainOf(road).join(' ')).toMatch(/\+1 Gold on each tile/);
  });
});

describe('city focuses: a new kind of item, and a change to Wealth or Research (Part 9)', () => {
  it('is based on Wealth or Research, never a World Congress project’s focus (which a change may edit)', () => {
    expect([...(tweakTargetInfo('process').newTypes ?? [])]).toEqual(['PROCESS_WEALTH', 'PROCESS_RESEARCH']);
    expect([...tweakTargetInfo('process').types]).toEqual(['PROCESS_WEALTH', 'PROCESS_RESEARCH', 'PROCESS_WORLD_FAIR', 'PROCESS_WORLD_GAMES', 'PROCESS_INTERNATIONAL_SPACE_STATION']);
    expect(newProcess().row).toEqual({ new: 'PROCESS_WEALTH' });
    expect(COMPONENT_DEFS.process.label).toBe('City focus');
    const spec = areaSpec('process', 'new');
    expect(spec.columns).toEqual(['TechPrereq']);
    expect(spec.copies).toEqual(['Process_ProductionYields', 'Process_Flavors']);
    expect(spec.assets).toEqual([{ place: 'icon', column: 'IconAtlas' }]);
    expect(spec.texts.map((t) => t.column)).toEqual(['Help']);
    // Strategy is never shown: written from the help text, never a box.
    expect(spec.columns).not.toContain('Strategy');
  });

  it('a new one keeps Wealth’s 25% Gold and AI wishes, and the preview says what it does', () => {
    const focus = newProcess('Harvest');
    // Unchanged, it is only told that it is still Wealth.
    expect(issuesOf(focus).filter((i) => !i.todo)).toEqual([]);
    expect(explainOf(focus).join(' ')).toMatch(/turns 25% of its production into gold/);
    expect(explainOf(focus).join(' ')).toMatch(/Computer players choose it/);
    const withFood: ProcessComponent = { ...focus, lists: { Process_ProductionYields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 20 }], removed: [{ YieldType: 'YIELD_GOLD' }] } } };
    expect(explainOf(withFood).join(' ')).toMatch(/turns 20% of its production into food/);
    const p = project(withFood);
    expect(inGame(p, "SELECT TechPrereq, IconAtlas, PortraitIndex FROM Processes WHERE Type = 'PROCESS_HARVEST'")).toEqual([{ TechPrereq: 'TECH_GUILDS', IconAtlas: 'CITIZEN_ATLAS', PortraitIndex: 8 }]);
    expect(inGame(p, "SELECT YieldType, Yield FROM Process_ProductionYields WHERE ProcessType = 'PROCESS_HARVEST'")).toEqual([{ YieldType: 'YIELD_FOOD', Yield: 20 }]);
    expect(inGame(p, "SELECT COUNT(*) AS n FROM Process_Flavors WHERE ProcessType = 'PROCESS_HARVEST'")).toEqual([{ n: 2 }]);
  });

  it('refuses Production (an endless loop), warns on Culture and Faith (they never arrive)', () => {
    const focus: ProcessComponent = {
      ...newProcess('Loop'),
      lists: { Process_ProductionYields: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 10 }, { YieldType: 'YIELD_CULTURE', Yield: 10 }, { YieldType: 'YIELD_FAITH', Yield: 10 }] } },
    };
    const issues = issuesOf(focus);
    expect(issues.find((i) => i.field === 'Process_ProductionYields.YIELD_PRODUCTION')).toMatchObject({ severity: 'error' });
    expect(issues.find((i) => i.field === 'Process_ProductionYields.YIELD_PRODUCTION')!.message).toMatch(/again and again without end/);
    for (const y of ['YIELD_CULTURE', 'YIELD_FAITH']) {
      const found = issues.filter((i) => i.field === `Process_ProductionYields.${y}`);
      expect(found.map((i) => i.severity)).toEqual(['warning']);
      expect(found[0]!.message).toMatch(/only gold, science and food arrive/);
    }
    // Taking such a row away harms nothing.
    const away = change('process', 'PROCESS_WEALTH', (t) => (t.lists = { Process_ProductionYields: { removed: [{ YieldType: 'YIELD_PRODUCTION' }] } }));
    expect(issuesOf(away).filter((i) => i.severity === 'error')).toEqual([]);
    // The picker offers the three that arrive.
    const col = childTableSpec('Process_ProductionYields')!.columns.find((c) => c.column === 'YieldType')!;
    expect(col.ref!.options!.map((o) => o.value)).toEqual(['YIELD_FOOD', 'YIELD_GOLD', 'YIELD_SCIENCE']);
  });

  it('warns when it turns production into nothing, or computer players would never choose it', () => {
    const empty: ProcessComponent = { ...newProcess('Idle'), lists: { Process_ProductionYields: { removed: [{ YieldType: 'YIELD_GOLD' }] }, Process_Flavors: { removed: [{ FlavorType: 'FLAVOR_GOLD' }, { FlavorType: 'FLAVOR_DIPLOMACY' }] } } };
    const issues = issuesOf(empty);
    expect(issues.find((i) => i.field === 'Process_ProductionYields')?.message).toMatch(/turns production into nothing/);
    expect(issues.find((i) => i.field === 'Process_Flavors')?.message).toMatch(/computer players never choose it/);
    expect(explainOf(empty).join(' ')).toMatch(/Computer players never choose it/);
    // A wish of 0 is no wish.
    const zero: ProcessComponent = { ...newProcess('Zero'), lists: { Process_Flavors: { added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: 0 }, { FlavorType: 'FLAVOR_DIPLOMACY', Flavor: 0 }] } } };
    expect(issuesOf(zero).some((i) => i.field === 'Process_Flavors' && /never choose it/.test(i.message))).toBe(true);
  });

  it('needs a technology: one set to nothing is refused, on a new one and on Wealth', () => {
    const focus: ProcessComponent = { ...newProcess('Early'), columns: { TechPrereq: null } };
    expect(issuesOf(focus).find((i) => i.field === 'TechPrereq')).toMatchObject({ severity: 'error' });
    expect(issuesOf(focus).find((i) => i.field === 'TechPrereq')!.message).toMatch(/from the first turn/);
    const wealth = change('process', 'PROCESS_WEALTH', (t) => (t.columns = { TechPrereq: null }));
    expect(issuesOf(wealth).find((i) => i.field === 'TechPrereq')).toMatchObject({ severity: 'error' });
  });

  it('a change to Research writes its share and technology on the game’s row', () => {
    const research = change('process', 'PROCESS_RESEARCH', (t) => {
      t.columns = { TechPrereq: 'TECH_PHILOSOPHY' };
      t.lists = { Process_ProductionYields: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 40 }] } };
    });
    expect(issuesOf(research)).toEqual([]);
    const p = project(research);
    expect(inGame(p, "SELECT TechPrereq FROM Processes WHERE Type = 'PROCESS_RESEARCH'")).toEqual([{ TechPrereq: 'TECH_PHILOSOPHY' }]);
    expect(inGame(p, "SELECT Yield FROM Process_ProductionYields WHERE ProcessType = 'PROCESS_RESEARCH'")).toEqual([{ Yield: 40 }]);
  });

  it('a city focus named like one of the game’s is refused (its Type would be the game’s)', () => {
    const clash = newProcess('Wealth');
    expect(issuesOf(clash).find((i) => i.field === 'name' && i.severity === 'error')?.message).toMatch(/the base game already uses \(Modders: PROCESS_WEALTH\)/);
  });

  it('a World Congress focus can be changed, never copied', () => {
    expect(issuesOf(change('process', 'PROCESS_WORLD_FAIR')).some((i) => i.severity === 'error' && i.field === 'row')).toBe(false);
    const copy: ProcessComponent = { ...newProcess('Fair'), row: { new: 'PROCESS_WORLD_FAIR' } };
    expect(issuesOf(copy).some((i) => i.severity === 'error' && i.field === 'row')).toBe(true);
  });
});

/** What the numbers mean in the game, and what the words then say. */
describe('speeds, shares and what is said of them', () => {
  const words = (column: string) => (columnWords('Routes', column)!.spec as ColumnNumberSpec).hint ?? '';

  it('speeds are said in tiles per move, with each technology that changes them, in the preview and the checks', () => {
    const road = change('route', 'ROUTE_ROAD', (t) => (t.columns = { Movement: 15 }));
    expect(explainOf(road).join(' ')).toMatch(/Speed: 4 tiles per move; 12 tiles per move with Machinery\./);
    // The railroad warning in tiles (it was "1 sixtieths"): 12 tiles per move on the road, after Machinery, against the railroad's 5.
    const warn = issuesOf(road).find((i) => /as fast as railroads/.test(i.message))!;
    expect(warn.message).toMatch(/cross 12 tiles per move on a road and 5 tiles per move on a railroad/);
    expect(warn.message).not.toMatch(/sixtieths/);
  });

  it('a technology that makes it slower, or changes nothing, is warned', () => {
    const slower = change('route', 'ROUTE_ROAD', (t) => (t.lists = { Route_TechMovementChanges: { added: [{ TechType: 'TECH_STEAM_POWER', MovementChange: 100 }] } }));
    expect(issuesOf(slower).find((i) => /still shows it under the technology as “Faster movement on Road”/.test(i.message))).toMatchObject({ severity: 'warning' });
    const nothing = change('route', 'ROUTE_ROAD', (t) => (t.lists = { Route_TechMovementChanges: { added: [{ TechType: 'TECH_STEAM_POWER', MovementChange: 0 }] } }));
    expect(issuesOf(nothing).some((i) => i.severity === 'warning' && /a change of 0 does nothing/.test(i.message))).toBe(true);
  });

  it('a resource that is not strategic, used for each tile, is warned', () => {
    const wheat = change('route', 'ROUTE_RAILROAD', (t) => (t.lists = { Route_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_WHEAT', Cost: 1 }] } }));
    expect(issuesOf(wheat).find((i) => /Wheat is not a strategic resource/.test(i.message))).toMatchObject({ severity: 'warning' });
    const iron = change('route', 'ROUTE_RAILROAD', (t) => (t.lists = { Route_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 1 }] } }));
    expect(issuesOf(iron)).toEqual([]);
  });

  it('the hints say what the game does: rivers, enemy land, the slower of two, the Iroquois, upkeep elsewhere, the speed limit, Advanced Start', () => {
    expect(words('Movement')).toMatch(/until the team knows Engineering, nor in an enemy’s land; between a road and a railroad the slower counts/);
    expect(words('Movement')).toMatch(/without Machinery’s speed-up/);
    expect(words('FlatMovement')).toMatch(/at least this many tiles a turn/);
    expect(words('FlatMovement')).toMatch(/a unit with 5 moves goes 15/);
    expect(words('GoldMaintenance')).toMatch(/inside another civilization’s land is paid by that civilization/);
    expect(words('AdvancedStartCost')).toMatch(/No setup screen of Brave New World offers Advanced Start/);
    expect(childTableSpec('Process_Flavors')!.hint).toMatch(/or a city-state’s/);
  });

  it('a change to Wealth’s share writes a description from it, so its tooltip does not say 25%', () => {
    const wealth = change('process', 'PROCESS_WEALTH', (t) => (t.lists = { Process_ProductionYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 40 }] } }));
    const p = project(wealth);
    expect(inGame(p, "SELECT t.Text AS text FROM Processes p JOIN Language_en_US t ON t.Tag = p.Help WHERE p.Type = 'PROCESS_WEALTH'")).toEqual([
      { text: 'While a city works on it, the city builds nothing and turns 40% of its Production into Gold.' },
    ]);
    expect(explainOf(wealth).join(' ')).toMatch(/gives the old share/);
    // Its own description wins.
    const own = change('process', 'PROCESS_WEALTH', (t) => {
      t.lists = { Process_ProductionYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 40 }] } };
      t.texts = { Help: 'Riches.' };
    });
    expect(inGame(project(own), "SELECT t.Text AS text FROM Processes p JOIN Language_en_US t ON t.Tag = p.Help WHERE p.Type = 'PROCESS_WEALTH'")).toEqual([{ text: 'Riches.' }]);
  });

  it('a new focus with no help text gets the sentence of what it does, not its name', () => {
    const quiet = newProcess('Quiet');
    expect(inGame(project(quiet), "SELECT t.Text AS text FROM Processes p JOIN Language_en_US t ON t.Tag = p.Help WHERE p.Type = 'PROCESS_QUIET'")).toEqual([
      { text: 'While a city works on it, the city builds nothing and turns 25% of its Production into Gold.' },
    ]);
  });

  it('a negative share is warned, and the preview’s two lines agree', () => {
    const neg: ProcessComponent = { ...newProcess('Neg'), lists: { Process_ProductionYields: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: -30 }] } } };
    expect(issuesOf(neg).find((i) => i.field === 'Process_ProductionYields.YIELD_SCIENCE')).toMatchObject({ severity: 'warning' });
    const lines = explainOf(neg).join(' ');
    expect(lines).toMatch(/turns 25% of its production into gold, and loses science equal to 30% of its production/);
    expect(lines).toMatch(/Loses Science equal to 30% of production/);
  });

  it('a World Congress focus changed is not told it "turns production into nothing"; a copy gets the reason', () => {
    const games = change('process', 'PROCESS_WORLD_GAMES', (t) => (t.columns = { TechPrereq: 'TECH_AGRICULTURE' }));
    const issues = issuesOf(games);
    expect(issues.find((i) => i.field === 'row')).toBeUndefined();
    expect(issues.some((i) => /turns production into nothing|never choose it/.test(i.message))).toBe(false);
    // No code in the message (the item's own name, which the test made from the code, aside).
    expect(issues.some((i) => /PROCESS_/.test(i.message.replace(/^“[^”]*”: /, '')))).toBe(false);
    const copy: ProcessComponent = { ...newProcess('Fair'), row: { new: 'PROCESS_WORLD_FAIR' } };
    expect(issuesOf(copy).filter((i) => !i.todo).map((i) => i.field)).toEqual(['row']);
    expect(issuesOf(copy)[0]!.message).toMatch(/the World’s Fair’s city focus belongs to its World Congress project/);
    expect(issuesOf(copy).some((i) => /PROCESS_/.test(i.message.replace(/^“[^”]*”: /, '')))).toBe(false);
  });

  it('taking away Production, which it does not have, says only that there is nothing to remove', () => {
    const away = change('process', 'PROCESS_WEALTH', (t) => (t.lists = { Process_ProductionYields: { removed: [{ YieldType: 'YIELD_PRODUCTION' }] } }));
    const issues = issuesOf(away);
    expect(issues.some((i) => /only gold, science and food arrive/.test(i.message))).toBe(false);
    expect(issues.some((i) => /nothing to remove/.test(i.message))).toBe(true);
  });
});

