/**
 * What is easily missed in a new civilization.
 * A leader's numbers against the game's own leaders (measured, DB_LEADER_RANGES), its blank and missing
 * goals, a look-alike of a game unique or belief, and a unique whose upgrade changes kind.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../src/core/vendor/modules/csv';
import { newBuilding, newCivilization, newImprovement, newProject, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { BuildingComponent, CivilizationComponent, ModComponent, ModProject, UnitComponent } from '../src/core/types';
import { DB_LEADER_RANGES } from '../src/core/schema/civ5db.generated';
import { COMMON_LEADER_FLAVORS, LEADER_FLAVOR_GUIDANCE, MAJOR_CIV_APPROACHES, MINOR_CIV_APPROACHES } from '../src/core/schema/civ5data';
import { columnWords } from '../src/core/schema/tableFields';
import { childTableSpec } from '../src/core/schema/childTables';
import { gameUniqueSignatures, LOOK_ALIKE } from '../src/core/validate/lookAlikes';
import { ONE_MODE_RULES } from '../src/core/validate/itemRules';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Look-alikes', 'Test', { typePrefix: 'LA' });
  p.components.push(...components);
  return p;
};
const warnings = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id && i.severity === 'warning');
const said = (p: ModProject, id: string, re: RegExp) => warnings(p, id).filter((i) => re.test(i.message));

const civ = (f: (c: CivilizationComponent) => void = () => {}): CivilizationComponent => {
  const c = newCivilization('Pebbleland');
  c.ext.leader.name = 'Mora Reed';
  f(c);
  return c;
};
const unique = <T extends UnitComponent | BuildingComponent>(item: T, civId: string, base: string, lists: T['lists'] = {}, columns: T['columns'] = {}): T => {
  item.row = { new: base };
  item.ext = { availability: { mode: 'unique', civilizationComponentId: civId } } as T['ext'];
  item.lists = lists;
  item.columns = columns;
  return item;
};

const dbDir = join(__dirname, '..', 'docs', 'reference', 'civ5db');
const table = (name: string) => {
  const [header, ...rows] = parseCsv(readFileSync(join(dbDir, `${name}.csv`), 'utf8'));
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(header!.map((h, i) => [h, r[i] ?? ''])));
};

describe('the base leaders’ ranges are measured from the game’s data', () => {
  const civs = new Map(table('Civilizations').map((c) => [c.Type, c]));
  const leaders = new Set(table('Civilization_Leaders').filter((l) => civs.get(l.CivilizationType!)?.Playable === '1').map((l) => l.LeaderheadType));

  it('counts the 43 leaders of the playable civilizations, no barbarian', () => {
    expect(DB_LEADER_RANGES.leaders).toBe(43);
    expect(leaders.size).toBe(43);
    expect(leaders.has('LEADER_BARBARIAN')).toBe(false);
  });

  it('matches the CSV for every personality column, attitude and goal', () => {
    const rows = table('Leaders').filter((l) => leaders.has(l.Type!));
    for (const [col, r] of Object.entries(DB_LEADER_RANGES.Leaders)) {
      const v = rows.map((l) => Number(l[col]));
      expect({ col, min: Math.min(...v), max: Math.max(...v) }).toEqual({ col, min: r.min, max: r.max });
    }
    for (const [t, key, value] of [
      ['Leader_Flavors', 'FlavorType', 'Flavor'],
      ['Leader_MajorCivApproachBiases', 'MajorCivApproachType', 'Bias'],
      ['Leader_MinorCivApproachBiases', 'MinorCivApproachType', 'Bias'],
    ] as const) {
      const all = table(t).filter((r) => leaders.has(r.LeaderType!));
      for (const [k, r] of Object.entries(DB_LEADER_RANGES[t])) {
        // One value per leader, the last row read (Harun al-Rashid has two Nuke rows, 3 then 5).
        const perLeader = new Map(all.filter((x) => x[key] === k).map((x) => [x.LeaderType, Number(x[value])]));
        const v = [...perLeader.values()];
        expect({ k, min: Math.min(...v), max: Math.max(...v), leaders: perLeader.size }).toEqual({ k, min: r.min, max: r.max, leaders: r.leaders });
      }
    }
    // Twin rows count once: no goal is set by more leaders than there are.
    for (const r of Object.values(DB_LEADER_RANGES.Leader_Flavors)) expect(r.leaders).toBeLessThanOrEqual(43);
    expect(DB_LEADER_RANGES.Leader_Flavors.FLAVOR_NUKE!.leaders).toBe(43);
  });

  it('holds the ranges of the game’s data: personality 1–9, attitudes 2–8, trade-route goals all 5', () => {
    expect(DB_LEADER_RANGES.Leaders.Boldness).toEqual({ min: 2, max: 9, leaders: 43 });
    expect(DB_LEADER_RANGES.Leaders.WarmongerHate!.min).toBe(1);
    expect(DB_LEADER_RANGES.Leader_MajorCivApproachBiases.MAJOR_CIV_APPROACH_WAR).toEqual({ min: 2, max: 8, leaders: 43 });
    for (const t of ['FLAVOR_I_LAND_TRADE_ROUTE', 'FLAVOR_I_SEA_TRADE_ROUTE', 'FLAVOR_I_TRADE_ORIGIN', 'FLAVOR_I_TRADE_DESTINATION']) {
      expect(DB_LEADER_RANGES.Leader_Flavors[t]).toEqual({ min: 5, max: 5, leaders: 43 });
    }
    // Pocatello sets 34 goals, Harun al-Rashid 37: these goals are not every leader's.
    expect(DB_LEADER_RANGES.Leader_Flavors.FLAVOR_USE_NUKE!.leaders).toBe(41);
  });
});

describe('each box says what the game’s leaders use', () => {
  it('a personality box, for a new leader and a change alike', () => {
    expect(columnWords('Leaders', 'Boldness')?.spec.hint).toMatch(/The game’s leaders use 2 to 9\.(?:\n|$)/);
    expect(columnWords('Leaders', 'Neediness')?.spec.hint).toMatch(/The game’s leaders use 3 to 7\.(?:\n|$)/);
  });

  it('a goal box and an attitude box', () => {
    expect(COMMON_LEADER_FLAVORS.find((f) => f.type === 'FLAVOR_OFFENSE')?.hint).toBe('Attacking and conquest. The game’s leaders use 3 to 9.');
    expect(MAJOR_CIV_APPROACHES.find((a) => a.type === 'MAJOR_CIV_APPROACH_NEUTRAL')?.hint).toBe('No strong feeling either way. The game’s leaders use 4 to 6.');
    expect(MINOR_CIV_APPROACHES.find((a) => a.type === 'MINOR_CIV_APPROACH_IGNORE')?.hint).toBe('Leaves them alone. The game’s leaders use 2 to 7.');
    expect(LEADER_FLAVOR_GUIDANCE).toContain('The game’s leaders use 3 to 12');
    expect(childTableSpec('Leader_MajorCivApproachBiases')?.hint).toContain('The game’s leaders use 2 to 8');
  });
});

describe('a leader’s number outside the base leaders’ range is a warning', () => {
  it('a personality number, at its box', () => {
    const c = civ((x) => (x.ext.leader.columns = { Boldness: 11, Loyalty: 8 }));
    const w = said(projectOf(c), c.id, /Boldness/);
    expect(w).toHaveLength(1);
    expect(w[0]!.field).toBe('Leaders.Boldness');
    expect(w[0]!.message).toBe('“Pebbleland”: its leader’s “Boldness” is 11, higher than any of the game’s own leaders has it (they use 2 to 9). The game takes it (and varies it by up to 2 either way, as it does every leader’s); keep it if you mean this leader to stand out.');
    expect(said(projectOf(c), c.id, /Loyalty/)).toEqual([]);
  });

  it('a value the box refuses is its error alone, not also a range warning', () => {
    const c = civ((x) => (x.ext.leader.columns = { Boldness: 0 }));
    const all = validateProject(projectOf(c)).filter((i) => i.componentId === c.id && i.field === 'Leaders.Boldness');
    expect(all.map((i) => i.severity)).toEqual(['error']);
  });

  it('a goal and an attitude, at the box of that goal or attitude', () => {
    const c = civ((x) => {
      x.lists = {
        Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 12 }, { FlavorType: 'FLAVOR_GOLD', Flavor: 6 }] },
        Leader_MajorCivApproachBiases: { added: [{ MajorCivApproachType: 'MAJOR_CIV_APPROACH_NEUTRAL', Bias: 9 }] },
      };
    });
    const p = projectOf(c);
    const goal = said(p, c.id, /12 is higher/);
    expect(goal.map((i) => i.field)).toEqual(['Leader_Flavors.FLAVOR_OFFENSE']);
    expect(goal[0]!.message).toContain('12 is higher than any of the game’s own leaders has it (they use 3 to 9)');
    expect(said(p, c.id, /9 is higher/).map((i) => i.field)).toEqual(['Leader_MajorCivApproachBiases.MAJOR_CIV_APPROACH_NEUTRAL']);
    expect(said(p, c.id, /6 is/)).toEqual([]);
  });

  it('a change to a game leader too', () => {
    const t = newTweak('Napoleon changes');
    t.area = 'leader';
    t.row = { existing: 'LEADER_NAPOLEON' };
    t.columns = { Boldness: 12 };
    t.lists = { Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: 15 }] } };
    const p = projectOf(t);
    expect(said(p, t.id, /“Boldness” is 12/).map((i) => i.field)).toEqual(['Boldness']);
    expect(said(p, t.id, /15 is higher/)).toHaveLength(1);
  });
});

describe('a leader’s goals left blank or missing', () => {
  it('a new leader that sets none: no warning (its summary says “normal in every way”)', () => {
    const c = civ();
    expect(said(projectOf(c), c.id, /goals? blank/)).toEqual([]);
  });

  it('one that sets some: the blanks the game’s leaders vary, named, and that each is written as 5', () => {
    const c = civ((x) => (x.lists = { Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 8 }] } }));
    const w = said(projectOf(c), c.id, /goals empty/);
    expect(w).toHaveLength(1);
    // Go to lands on the first blank box, in the editor's order (Offence is set, so Defence).
    expect(w[0]!.field).toBe('Leader_Flavors.FLAVOR_DEFENSE');
    expect(w[0]!.message).toMatch(/leaves 27 goals empty that the game’s own leaders each set for themselves: Defence, Military training, Expansion, Growth, Production and 22 more\./);
    expect(w[0]!.message).toContain('An empty goal is written as 5, an ordinary amount; each box shows what they use.');
    // The goals every game leader has at 5: blank is what they have, so they are only mentioned.
    expect(w[0]!.message).toMatch(/\(Airlift, Archaeology, .*Land Trade Routes.* can stay empty: every game leader has 5 there\.\)$/);
    expect(w[0]!.message.length).toBeLessThan(480);
  });

  it('a change that removes a game leader’s goal: the game counts it as 0', () => {
    const t = newTweak('Napoleon changes');
    t.area = 'leader';
    t.row = { existing: 'LEADER_NAPOLEON' };
    t.lists = { Leader_Flavors: { removed: [{ FlavorType: 'FLAVOR_I_LAND_TRADE_ROUTE' }] } };
    const w = said(projectOf(t), t.id, /no entry for/);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain('What it focuses on: there is no entry for Land Trade Routes. The game then counts it as 0 in this leader’s personality and never varies it, so only a strategy the computer player adopts can raise it');
  });
});

describe('a look-alike of a game unique or belief', () => {
  it('reads every game unique, ability and belief from the item views (no list of its own)', () => {
    const all = gameUniqueSignatures();
    expect(all.find((u) => u.type === 'UNIT_DANISH_SKI_INFANTRY')?.effects.map((e) => e.words)).toEqual(['Bonuses in Snow, Tundra, and Hills']);
    expect(all.find((u) => u.type === 'BUILDING_WAT')?.effects.map((e) => e.words)).toEqual(['+3 Culture in this city']);
    expect(all.find((u) => u.type === 'BELIEF_GOD_SEA')?.effects.map((e) => e.words)).toEqual(['+1 Production from Fishing Boats']);
    // A unit's own names are no effect; a belief's kind is what it is, not what it does.
    expect(all.find((u) => u.type === 'UNIT_MONGOLIAN_KHAN')?.effects.some((e) => e.table === 'Unit_UniqueNames')).toBe(false);
    expect(all.some((u) => u.effects.some((e) => e.column === 'Pantheon'))).toBe(false);
    expect(LOOK_ALIKE.share).toBe(0.5);
  });

  it('a unique unit with the Ski Infantry promotion, on another kind of unit', () => {
    const c = civ();
    const u = unique(newUnit('Pebble Infantry'), c.id, 'UNIT_SPEARMAN', { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SKI_INFANTRY' }] } });
    const w = said(projectOf(c, u), u.id, /is close to/);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toBe('“Pebble Infantry”: Free promotions: its unique unit is close to Denmark’s Norwegian Ski Infantry: it has what that one has (Bonuses in Snow, Tundra, and Hills). Players may see it as a copy. Change a value or add something of its own if you want it to stand apart; keep it if the likeness is meant.');
    expect(w[0]!.field).toBe('Unit_FreePromotions');
  });

  it('a University replacement with +3 Culture is Siam’s Wat; +2 and +6 are not (relative only)', () => {
    const c = civ();
    const wat = (n: number) => unique(newBuilding('Kloster'), c.id, 'BUILDING_UNIVERSITY', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: n }] } });
    const b = wat(3);
    expect(said(projectOf(c, b), b.id, /is close to Siam’s Wat/)).toHaveLength(1);
    for (const n of [2, 6]) {
      const far = wat(n);
      expect(said(projectOf(c, far), far.id, /is close to|shares what only/)).toEqual([]);
    }
  });

  it('an ability giving +1 Production from Fishing Boats is the God of the Sea pantheon', () => {
    const c = civ((x) => (x.lists = { Trait_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_FISHING_BOATS', YieldType: 'YIELD_PRODUCTION', Yield: 1 }] } }));
    const w = said(projectOf(c), c.id, /is close to/);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain('its ability is close to the pantheon God of the Sea');
    expect(w[0]!.field).toBe('Trait_ImprovementYieldChanges');
  });

  it('one game ability’s single effect among many of its own is not a copy (LOOK_ALIKE.ownShare)', () => {
    const one = civ((x) => (x.ext.ability.columns = { WonderProductionModifier: 20 }));
    expect(said(projectOf(one), one.id, /is close to Egypt’s ability/)).toHaveLength(1);
    const many = civ((x) => {
      x.ext.ability.columns = { WonderProductionModifier: 20, FightWellDamaged: 1, GreatScientistRateModifier: 10 };
      x.lists = { Trait_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_MINE', YieldType: 'YIELD_GOLD', Yield: 1 }] } };
    });
    expect(said(projectOf(many), many.id, /is close to Egypt’s ability/)).toEqual([]);
  });

  it('a copy of one game item’s own effect is said even when the item has more (the “shares” tier)', () => {
    const cases: [string, (x: CivilizationComponent) => void, RegExp][] = [
      ['Inca hills', (x) => (x.ext.ability.columns = { FasterInHills: 1 }), /its ability shares what only one of the game’s own has: Faster movement in hills, as Inca’s ability \(Great Andean Road\) has\./],
      ['Morocco', (x) => (x.lists = { Trait_YieldChangesPerTradePartner: { added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }] } }), /\+3 Gold for each trade partner, as Morocco’s ability/],
    ];
    for (const [, f, re] of cases) {
      const c = civ(f);
      expect(said(projectOf(c), c.id, re)).toHaveLength(1);
    }
    // Shoshone's extra land, alone: half of what Shoshone's ability has.
    const shoshone = civ((x) => (x.ext.ability.columns = { ExtraFoundedCityTerritoryClaimRange: 8 }));
    expect(said(projectOf(shoshone), shoshone.id, /is close to Shoshone’s ability \(Great Expanse\): it has 1 of the 2 things that one has \(Extra land for new cities 8\)/)).toHaveLength(1);
    // A Swordsman with the Pictish Warrior's faith from kills.
    const c = civ();
    const u = unique(newUnit('Zealot'), c.id, 'UNIT_SWORDSMAN', { Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_FAITH', Yield: 50 }] } });
    expect(said(projectOf(c, u), u.id, /shares what only one of the game’s own has: Faith from each kill: 50% of the enemy’s strength, as Celts’ Pictish Warrior has/)).toHaveLength(1);
  });

  it('a stat bump alone is not a copy (weak evidence); both sides of a number are given', () => {
    const c = civ();
    const spear = unique(newUnit('Spear'), c.id, 'UNIT_SPEARMAN', {}, { Combat: 12 });
    expect(said(projectOf(c, spear), spear.id, /is close to|shares what only/)).toEqual([]);
    const boats = civ((x) => (x.lists = { Trait_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_FISHING_BOATS', YieldType: 'YIELD_PRODUCTION', Yield: 2 }] } }));
    expect(said(projectOf(boats), boats.id, /God of the Sea/)).toEqual([]);
    const opera = unique(newBuilding('Hall'), c.id, 'BUILDING_OPERA_HOUSE', {}, { Happiness: 2 });
    expect(said(projectOf(c, opera), opera.id, /Ceilidh Hall/)).toEqual([]);
    // Two strength more is the Hoplite's whole difference; the message gives both values.
    const musket = unique(newUnit('Arquebusier'), c.id, 'UNIT_MUSKETMAN', {}, { Combat: 27 });
    expect(said(projectOf(c, musket), musket.id, /is close to France’s Musketeer: it has what that one has \(Combat strength 27 \(the Musketeer: 28\)\)/)).toHaveLength(1);
    const ethiopia = civ((x) => (x.ext.ability.columns = { CombatBonusVsLargerCiv: 15 }));
    expect(said(projectOf(ethiopia), ethiopia.id, /\(Combat bonus against bigger civilizations \(%\) 15 \(Ethiopia’s ability: 20\)\)/)).toHaveLength(1);
  });

  it('wonders and unique improvements are compared too', () => {
    const himeji = { ...newBuilding('Castle Copy'), row: { new: 'BUILDING_HIMEJI_CASTLE' }, ext: { availability: { mode: 'wonder' as const } } };
    expect(said(projectOf(himeji), himeji.id, /plays as a second Himeji Castle/)).toHaveLength(1);
    // A wonder built from another base with Himeji's promotion is a look-alike of Himeji Castle.
    const other = { ...newBuilding('Quiet Shrine'), row: { new: 'BUILDING_STONEHENGE' }, ext: { availability: { mode: 'wonder' as const } }, columns: { FreePromotion: 'PROMOTION_HIMEJI_CASTLE' } };
    expect(said(projectOf(other), other.id, /Himeji Castle/).map((i) => i.message).join('')).toMatch(/as the world wonder Himeji Castle has|close to the world wonder Himeji Castle/);
    // An ability giving Himeji Castle's promotion: the promotion is the effect, however it is given.
    const samurai = civ((x) => (x.lists = { Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_HIMEJI_CASTLE' }] } }));
    expect(said(projectOf(samurai), samurai.id, /as the world wonder Himeji Castle has/)).toHaveLength(1);
    const improvement = (lists: ModComponent['lists'], columns: ModComponent['columns'] = {}) => ({ ...newImprovement('Field'), lists, columns });
    const cases: [ModComponent, RegExp][] = [
      [improvement({ Improvement_Yields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] }, Improvement_AdjacentMountainYieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] } }), /close to Inca’s Terrace Farm/],
      [improvement({ Improvement_Yields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 3 }] } }), /close to Netherlands’ Polder/],
      [improvement({ Improvement_Yields: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 1 }] } }, { CultureAdjacentSameType: 1 }), /close to Polynesia’s Moai/],
      [{ ...improvement({}, { LuxuryCopiesSiphonedFromMinor: 1 }), row: { new: 'IMPROVEMENT_FORT' } }, /close to Portugal’s Feitoria/],
      [improvement({ Improvement_Yields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }, { YieldType: 'YIELD_FAITH', Yield: 1 }] } }), /^$/],
    ];
    for (const [i, re] of cases) {
      const found = said(projectOf(i), i.id, /is close to|shares what only/);
      if (re.source === '^$') expect(found).toEqual([]);
      else expect(found.map((x) => x.message).join('\n')).toMatch(re);
    }
  });

  it('names are words from the catalogues, never codes', () => {
    const c = civ();
    const keshik = unique(newUnit('Rider'), c.id, 'UNIT_MONGOLIAN_KESHIK');
    const tower = unique(newUnit('Tower'), c.id, 'UNIT_ASSYRIAN_SIEGE_TOWER');
    for (const u of [keshik, tower]) {
      const m = said(projectOf(c, u), u.id, /is close to/).map((i) => i.message).join(' ');
      expect(m).not.toMatch(/[A-Z]{3,}_|unitcombat|navalranged|unitclass/i);
    }
    for (const g of gameUniqueSignatures()) for (const e of g.effects) expect(e.words, `${g.type}`).not.toMatch(/\b[A-Z]+_[A-Z_]+\b/);
  });

  it('a clearly original design is not flagged', () => {
    const c = civ((x) => {
      x.ext.ability.columns = { GoldenAgeDurationModifier: 0 };
      x.lists = { Trait_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_MINE', YieldType: 'YIELD_GOLD', Yield: 1 }] } };
    });
    const u = unique(newUnit('Arbalest'), c.id, 'UNIT_SPEARMAN', { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }] } }, { Cost: 40 });
    const b = unique(newBuilding('Jam House'), c.id, 'BUILDING_GRANARY', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] } });
    const p = projectOf(c, u, b);
    for (const x of [c, u, b]) expect(said(p, x.id, /is close to|shares what only/)).toEqual([]);
  });

  it('a unique copied unchanged from a game unique is told once, by the “still exactly the same” warning', () => {
    const c = civ();
    const u = unique(newUnit('Shield Bearer'), c.id, 'UNIT_GREEK_HOPLITE');
    const w = warnings(projectOf(c, u), u.id).filter((i) => /Hoplite/.test(i.message)).map((i) => i.message);
    expect(w).toEqual([expect.stringMatching(/still exactly the same as the Hoplite/)]);
  });

  it('an item still close to its own base is told what it is, not a look-alike, and once', () => {
    const himeji = { ...newBuilding('Castle Copy'), row: { new: 'BUILDING_HIMEJI_CASTLE' }, ext: { availability: { mode: 'wonder' as const } } };
    const w = warnings(projectOf(himeji), himeji.id).filter((i) => /Himeji/.test(i.message));
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(/^“Castle Copy”: it still has all of Himeji Castle’s effects \(Production cost 500; .*\), so in a game it plays as a second Himeji Castle\. Change them on the .+ tabs? to make it your own\.$/);
    expect(w[0]!.message).not.toMatch(/look-alike|may see it as a copy/);
    const feitoria = { ...newImprovement('Trading Post'), row: { new: 'IMPROVEMENT_FEITORIA' } };
    expect(said(projectOf(feitoria), feitoria.id, /still has all of the Feitoria’s effects/)).toHaveLength(1);
  });
});

describe('a unique unit whose upgrade changes kind', () => {
  it('a Pikeman replacement upgrades to the Lancer, a mounted unit: said at its upgrade box', () => {
    const c = civ();
    const u = unique(newUnit('Halberdier'), c.id, 'UNIT_PIKEMAN');
    const w = said(projectOf(c, u), u.id, /different kind of unit/);
    expect(w).toHaveLength(1);
    expect(w[0]!.field).toBe('Unit_ClassUpgrades');
    expect(w[0]!.message).toBe('“Halberdier”: Upgrades to: it is a melee unit, but it upgrades, as the Pikeman does, to the Lancer, a mounted unit. So when it is upgraded it becomes a different kind of unit. If that is not what you want, choose what it upgrades to here.');
  });

  it('kinds by family over the game’s own lines: Chariot Archer to Knight warns; Cavalry to Landship and Impi to Rifleman do not', () => {
    const c = civ();
    const warns = (base: string) => {
      const u = unique(newUnit('X'), c.id, base);
      return said(projectOf(c, u), u.id, /different kind of unit/).map((i) => i.message);
    };
    expect(warns('UNIT_CHARIOT_ARCHER')).toEqual(['“X”: Upgrades to: it is an archer unit, but it upgrades, as the Chariot Archer does, to the Knight, a mounted unit. So when it is upgraded it becomes a different kind of unit. If that is not what you want, choose what it upgrades to here.']);
    expect(warns('UNIT_LANCER')[0]).toContain('to the Anti-Tank Gun, a gunpowder unit');
    // A copy of a game unique is named by what it is based on.
    expect(warns('UNIT_GERMAN_LANDSKNECHT')[0]).toContain('as the Landsknecht does, to the Lancer');
    for (const base of ['UNIT_CAVALRY', 'UNIT_ZULU_IMPI', 'UNIT_JAPANESE_SAMURAI', 'UNIT_LONGSWORDSMAN']) expect(warns(base), base).toEqual([]);
  });

  it('of several upgrade rows, the one the game uses: the first class in the game’s order', () => {
    const c = civ();
    // This mod's own Pikeman that also upgrades to the Musketman: the game takes the Musketman (class 15) before the Lancer (17).
    const base = { ...newUnit('Pike'), lists: { Unit_ClassUpgrades: { added: [{ UnitClassType: 'UNITCLASS_MUSKETMAN' }] } } };
    base.row = { new: 'UNIT_PIKEMAN' };
    const u = unique(newUnit('Halberdier'), c.id, 'UNIT_LA_PIKE');
    expect(said(projectOf(c, base, u), u.id, /different kind of unit/)).toEqual([]);
    // Without the Musketman row it keeps the Lancer, and is told so, by its base's name.
    const plainBase = { ...base, lists: {} };
    expect(said(projectOf(c, plainBase, u), u.id, /different kind of unit/).map((i) => i.message)[0]).toContain('as the Pike does, to the Lancer');
  });

  it('none for a line that keeps its kind, or once it sets its own upgrade', () => {
    const c = civ();
    const sword = unique(newUnit('Pebble Sword'), c.id, 'UNIT_SWORDSMAN');
    expect(said(projectOf(c, sword), sword.id, /different kind of unit/)).toEqual([]);
    const own = unique(newUnit('Halberdier'), c.id, 'UNIT_PIKEMAN', { Unit_ClassUpgrades: { added: [{ UnitClassType: 'UNITCLASS_MUSKETMAN' }], removed: [{ UnitClassType: 'UNITCLASS_LANCER' }] } });
    expect(said(projectOf(c, own), own.id, /different kind of unit/)).toEqual([]);
  });

  it('both new checks say why they hold for a new item only', () => {
    expect(ONE_MODE_RULES.filter((r) => /game unique|upgrade changes kind/.test(r.rule))).toHaveLength(2);
  });
});
