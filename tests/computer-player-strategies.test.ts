/**
 * docs/reference/game-code/setup-lists-and-strategies.md, "How the computer plays" and "What 5CAM offers: how the computer plays": a leaning of
 * every computer player, the changes to the game's strategies, victory plans, city roles, battle moves, armies and kinds
 * of carried unit. The SQL runs on the real all-DLC export.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newAiLeaning, newGameProject, newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { CITY_STRATEGY_WORDS, ECONOMIC_STRATEGY_WORDS, MILITARY_STRATEGY_WORDS, strategyNote, TACTICAL_MOVE_LABELS, FORMATION_LABELS, CITY_SPECIALIZATION_LABELS } from '../src/core/schema/aiStrategies';
import { areaNote } from '../src/core/schema/tweakNotes';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { baseChildRows } from '../src/core/schema/baseRows';
import { PERSONALITY_READ } from '../src/core/validate/computerPlayerRules';
import { columnWords } from '../src/core/schema/tableFields';
import { parseCsv } from '../src/core/vendor/modules/csv';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import type { DatabaseSync } from 'node:sqlite';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';

/** The mod's XML and SQL applied, in load order, to the real all-DLC export; no file may fail. */
function onDb(p: ModProject, check: (db: DatabaseSync) => void): void {
  const updates = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(updates));
  try {
    expect(applyUpdateFiles(db, updates)).toEqual([]);
    check(db);
  } finally {
    db.close();
  }
}
const rows = (db: DatabaseSync, sql: string) => db.prepare(sql).all() as Record<string, unknown>[];

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Strategies', 'Test');
  p.components.push(...components);
  return p;
};
const issues = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const change = (area: TweakTarget, row: string, f: (t: TweakComponent) => void = () => {}): TweakComponent => {
  const t = newTweak('Change');
  t.area = area;
  t.row = { existing: row };
  f(t);
  return t;
};
const csv = (table: string) => {
  const [header, ...body] = parseCsv(readFileSync(join(process.cwd(), 'docs/reference/civ5db', `${table}.csv`), 'utf8'));
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(header!.map((h, i) => [h, r[i] ?? ''])));
};
const files = (p: ModProject) => generateMod(p).files;
const leaning = (f: (c: ReturnType<typeof newAiLeaning>) => void) => {
  const c = newAiLeaning('Wonder fever');
  c.lists = { AIEconomicStrategy_Player_Flavors: { added: [{ FlavorType: 'FLAVOR_WONDER', Flavor: 10 }] } };
  f(c);
  return c;
};

describe('the 109 strategies in words', () => {
  const tables = [
    ['AIEconomicStrategies', ECONOMIC_STRATEGY_WORDS],
    ['AIMilitaryStrategies', MILITARY_STRATEGY_WORDS],
    ['AICityStrategies', CITY_STRATEGY_WORDS],
  ] as const;

  it('every game row has a name and a sentence for its test, and nothing else does', () => {
    let n = 0;
    for (const [table, words] of tables) {
      const types = csv(table).map((r) => r.Type!);
      expect(Object.keys(words).sort(), table).toEqual([...types].sort());
      n += types.length;
    }
    expect(n).toBe(109);
  });

  it('each sentence is plain words: it says when it is on, and names no code', () => {
    for (const [, words] of tables) {
      for (const [type, w] of Object.entries(words)) {
        expect(w.on, type).toMatch(/^(On while|On when|On, |On for |On once )/);
        for (const text of [w.label, w.on, w.trigger ?? '']) {
          expect(text, type).not.toMatch(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/);
          expect(text, type).not.toMatch(/\.cpp|\.lua|flavou?r|\bAI\b|threshold/i);
        }
        expect(w.cite, type).toMatch(/\.cpp \d+/);
      }
    }
  });

  it('a trigger number is described exactly for the 18 tests that read one (economic 11, military 2, city 5)', () => {
    const read = tables.map(([, words]) => Object.values(words).filter((w) => w.trigger).length);
    expect(read).toEqual([11, 2, 5]);
    // The personality list is read only where the trigger number is.
    for (const [, words] of tables) for (const type of Object.keys(words)) if (PERSONALITY_READ.has(type)) expect((words as Record<string, { trigger?: string }>)[type]!.trigger, type).toBeTruthy();
  });

  it('“Losing money” names the row’s own turn count, not a fixed turn, and the words have no stray article', () => {
    const on = ECONOMIC_STRATEGY_WORDS.ECONOMICAISTRATEGY_LOSING_MONEY!.on;
    expect(on).not.toMatch(/turn 5/);
    expect(on).toContain(`“${columnWords('AIEconomicStrategies', 'MinimumNumTurnsExecuted')!.spec.label}”`);
    expect(MILITARY_STRATEGY_WORDS.MILITARYAISTRATEGY_NEED_RANGED_EARLY!.on).toMatch(/^On while “Getting ready for war” is on/);
  });

  it('the note at the top of a change says the test, and that the test is the game’s', () => {
    const note = strategyNote('economicStrategy', 'ECONOMICAISTRATEGY_LOSING_MONEY')!;
    expect(note).toMatch(/gold per turn below which it is on/);
    expect(note).toMatch(/written in the game’s code/);
    expect(areaNote(change('militaryStrategy', 'MILITARYAISTRATEGY_AT_WAR'))).toMatch(/at war with at least one major civilization|at war/);
    // No row chosen yet: no note.
    expect(areaNote({ area: 'cityStrategy', row: { existing: '' } })).toBeUndefined();
  });
});

describe('a leaning of every computer player', () => {
  it('for every computer civilization: an economic strategy, city-states left out, tested every turn', () => {
    const c = leaning(() => {});
    const p = projectOf(c);
    expect(issues(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    const type = componentTypeName('aiLeaning', c, '');
    onDb(p, (db) => {
      expect(rows(db, `SELECT Type, NoMinorCivs, CheckTriggerTurnCount, TechObsolete FROM AIEconomicStrategies WHERE Type = '${type}'`)).toEqual([
        { Type: type, NoMinorCivs: 1, CheckTriggerTurnCount: 1, TechObsolete: null },
      ]);
      expect(rows(db, `SELECT FlavorType, Flavor FROM AIEconomicStrategy_Player_Flavors WHERE AIEconomicStrategyType = '${type}'`)).toEqual([{ FlavorType: 'FLAVOR_WONDER', Flavor: 10 }]);
      // The game's own strategies are untouched.
      expect(rows(db, `SELECT COUNT(*) AS n FROM AIEconomicStrategies`)[0]!.n).toBe(41);
    });
  });

  it('for city-states only: a military strategy with OnlyMinorCivs, its lists written to the military tables', () => {
    const c = leaning((x) => {
      x.ext = { who: 'cityStates' };
      x.lists = { ...x.lists, AIEconomicStrategy_City_Flavors: { added: [{ FlavorType: 'FLAVOR_DEFENSE', Flavor: -3 }] } };
    });
    const p = projectOf(c);
    const type = componentTypeName('aiLeaning', c, '');
    onDb(p, (db) => {
      expect(rows(db, `SELECT NoMinorCivs, OnlyMinorCivs, CheckTriggerTurnCount FROM AIMilitaryStrategies WHERE Type = '${type}'`)).toEqual([{ NoMinorCivs: 0, OnlyMinorCivs: 1, CheckTriggerTurnCount: 1 }]);
      expect(rows(db, `SELECT FlavorType, Flavor FROM AIMilitaryStrategy_City_Flavors WHERE AIMilitaryStrategyType = '${type}'`)).toEqual([{ FlavorType: 'FLAVOR_DEFENSE', Flavor: -3 }]);
      expect(rows(db, `SELECT COUNT(*) AS n FROM AIEconomicStrategies WHERE Type = '${type}'`)[0]!.n).toBe(0);
    });
  });

  it('from and until a technology, with advice: the stop technology works because it is tested every turn', () => {
    const c = leaning((x) => {
      x.ext = { who: 'everyone' };
      x.columns = { TechPrereq: 'TECH_WRITING', TechObsolete: 'TECH_PRINTING_PRESS', Advisor: 'SCIENCE' };
      x.texts = { AdvisorCounsel: 'Wonders everywhere.' };
    });
    const p = projectOf(c);
    const type = componentTypeName('aiLeaning', c, '');
    onDb(p, (db) => {
      const [row] = rows(db, `SELECT NoMinorCivs, TechPrereq, TechObsolete, CheckTriggerTurnCount, Advisor, AdvisorCounsel FROM AIEconomicStrategies WHERE Type = '${type}'`);
      expect(row).toMatchObject({ NoMinorCivs: 0, TechPrereq: 'TECH_WRITING', TechObsolete: 'TECH_PRINTING_PRESS', CheckTriggerTurnCount: 1, Advisor: 'SCIENCE' });
      expect(String(row!.AdvisorCounsel)).toMatch(/^TXT_KEY_/);
    });
    const said = generateMod(p).explain.find((e) => e.componentId === c.id)!.details.join('\n');
    expect(said).toMatch(/every computer player and city-state/);
    expect(said).toMatch(/until they know the technology that ends it/);
  });

  it('warns when it leans towards nothing, refuses one start-and-stop technology, and refuses a box 5CAM writes', () => {
    const empty = newAiLeaning('Nothing');
    expect(issues(projectOf(empty), empty.id).map((i) => i.message).join('\n')).toMatch(/leans towards nothing/);
    const same = leaning((x) => (x.columns = { TechPrereq: 'TECH_WRITING', TechObsolete: 'TECH_WRITING' }));
    expect(issues(projectOf(same), same.id).filter((i) => i.severity === 'error').map((i) => i.field)).toContain('TechObsolete');
    const hand = leaning((x) => (x.columns = { CheckTriggerTurnCount: 0 }));
    expect(issues(projectOf(hand), hand.id).some((i) => i.severity === 'error' && /CheckTriggerTurnCount|app writes|itself/i.test(i.message))).toBe(true);
  });
});

describe('changes to the game’s strategies', () => {
  it('a strategy’s lists, timing and advice reach the database', () => {
    const t = change('economicStrategy', 'ECONOMICAISTRATEGY_LOSING_MONEY', (x) => {
      x.columns = { CheckTriggerTurnCount: 3, Advisor: 'ECONOMIC' };
      x.texts = { AdvisorCounsel: 'The treasury empties.' };
      x.lists = { AIEconomicStrategy_Player_Flavors: { added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: 40 }] } };
    });
    const p = projectOf(t);
    expect(issues(p, t.id).filter((i) => i.severity === 'error')).toEqual([]);
    onDb(p, (db) => {
      expect(rows(db, `SELECT CheckTriggerTurnCount, Advisor FROM AIEconomicStrategies WHERE Type = 'ECONOMICAISTRATEGY_LOSING_MONEY'`)).toEqual([{ CheckTriggerTurnCount: 3, Advisor: 'ECONOMIC' }]);
      expect(rows(db, `SELECT Flavor FROM AIEconomicStrategy_Player_Flavors WHERE AIEconomicStrategyType = 'ECONOMICAISTRATEGY_LOSING_MONEY' AND FlavorType = 'FLAVOR_GOLD'`)).toEqual([{ Flavor: 40 }]);
    });
  });

  it('a strategy’s goals may lean away (below 0), down to the game’s own floor', () => {
    const t = change('cityStrategy', 'AICITYSTRATEGY_LANDLOCKED', (x) => (x.lists = { AICityStrategy_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: -50 }] } }));
    expect(issues(projectOf(t), t.id).filter((i) => i.severity === 'error')).toEqual([]);
    const tooLow = change('cityStrategy', 'AICITYSTRATEGY_LANDLOCKED', (x) => (x.lists = { AICityStrategy_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: -1001 }] } }));
    expect(issues(projectOf(tooLow), tooLow.id).some((i) => i.severity === 'error')).toBe(true);
  });

  it('the economic timing boxes are a change’s, never a leaning’s; the military and city tables have their own', () => {
    expect(columnWords('AIEconomicStrategies', 'CheckTriggerTurnCount')?.spec.label).toMatch(/tested again every/);
    expect(tweakTargetInfo('militaryStrategy').columns).toEqual(expect.arrayContaining(['OnlyMinorCivs', 'UpdateCitySpecializations', 'FirstTurnExecuted']));
    expect(tweakTargetInfo('cityStrategy').columns).toEqual(expect.arrayContaining(['Permanent']));
    expect(tweakTargetInfo('cityStrategy').columns).not.toContain('FirstTurnExecuted');
  });

  it('a strategy from an expansion says so', () => {
    expect(tweakTargetInfo('cityStrategy').requiresPackage('AICITYSTRATEGY_NEED_TOURISM_BUILDING')).toMatch(/Brave New World/);
    expect(tweakTargetInfo('economicStrategy').requiresPackage('ECONOMICAISTRATEGY_LOSING_MONEY')).toBeNull();
  });
});

describe('an army’s places (a placed list)', () => {
  it('are the game’s rows numbered by place, duplicates kept', () => {
    const places = baseChildRows('MultiUnitFormation_SlotEntries', 'MUFORMATION_EARLY_RUSH');
    expect(places).toHaveLength(9);
    expect(places.map((r) => r.Place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(places.filter((r) => r.PrimaryUnitType === 'UNITAI_ATTACK')).toHaveLength(6);
  });

  it('are written whole, by place, without the place: a changed place keeps its spot', () => {
    const t = change('formation', 'MUFORMATION_EARLY_RUSH', (x) => {
      x.lists = {
        MultiUnitFormation_SlotEntries: {
          removed: [{ Place: 9 }],
          added: [{ Place: 1, PrimaryUnitType: 'UNITAI_FAST_ATTACK', SecondaryUnitType: 'UNITAI_ATTACK', MultiUnitPositionType: 'MUPOSITION_FRONT_LINE', RequiredSlot: 1 }],
        },
      };
    });
    const p = projectOf(t);
    const sql = files(p).filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');
    expect(sql).not.toMatch(/\bPlace\b/);
    onDb(p, (db) => {
      const got = rows(db, `SELECT PrimaryUnitType, MultiUnitPositionType FROM MultiUnitFormation_SlotEntries WHERE MultiUnitFormationType = 'MUFORMATION_EARLY_RUSH' ORDER BY rowid`);
      expect(got).toHaveLength(8);
      expect(got[0]).toEqual({ PrimaryUnitType: 'UNITAI_FAST_ATTACK', MultiUnitPositionType: 'MUPOSITION_FRONT_LINE' });
      expect(got.filter((r) => r.PrimaryUnitType === 'UNITAI_ATTACK')).toHaveLength(5);
      expect(got.some((r) => r.PrimaryUnitType === 'UNITAI_GENERAL')).toBe(false);
    });
  });

  it('a needed place no unit can fill is warned (the army never sets out)', () => {
    const t = change('formation', 'MUFORMATION_EARLY_RUSH', (x) => {
      x.lists = { MultiUnitFormation_SlotEntries: { added: [{ Place: 10, PrimaryUnitType: 'UNITAI_TREASURE', SecondaryUnitType: 'UNITAI_TREASURE', MultiUnitPositionType: 'MUPOSITION_FRONT_LINE', RequiredSlot: 1 }] } };
    });
    expect(issues(projectOf(t), t.id).map((i) => i.message).join('\n')).toMatch(/never sets out/);
    // Not needed: no warning.
    const optional = change('formation', 'MUFORMATION_EARLY_RUSH', (x) => {
      x.lists = { MultiUnitFormation_SlotEntries: { added: [{ Place: 10, PrimaryUnitType: 'UNITAI_TREASURE', SecondaryUnitType: 'UNITAI_TREASURE', MultiUnitPositionType: 'MUPOSITION_FRONT_LINE', RequiredSlot: 0 }] } };
    });
    expect(issues(projectOf(optional), optional.id).map((i) => i.message).join('\n')).not.toMatch(/never sets out/);
  });
});

describe('victory plans, city roles, battle moves and carried units', () => {
  it('a victory plan’s Culture or Faith yield is ignored by the game, and said so', () => {
    const t = change('grandStrategy', 'AIGRANDSTRATEGY_CULTURE', (x) => (x.lists = { AIGrandStrategy_Yields: { added: [{ YieldType: 'YIELD_FAITH', Yield: 50 }] } }));
    expect(issues(projectOf(t), t.id).map((i) => i.message).join('\n')).toMatch(/only food, production, gold and science/);
  });

  it('a city role, a battle move and an army are named in words, every game row', () => {
    for (const r of csv('TacticalMoves')) expect(TACTICAL_MOVE_LABELS[r.Type!], r.Type).toBeTruthy();
    for (const r of csv('MultiUnitFormations')) expect(FORMATION_LABELS[r.Type!], r.Type).toBeTruthy();
    for (const r of csv('CitySpecializations')) expect(CITY_SPECIALIZATION_LABELS[r.Type!], r.Type).toBeTruthy();
  });

  it('a battle move below 0 is never made; an attack plan given a place is warned', () => {
    const off = change('tacticalMove', 'TACTICAL_PILLAGE', (x) => (x.columns = { Priority: -1 }));
    expect(issues(projectOf(off), off.id).filter((i) => i.severity === 'error')).toEqual([]);
    const plan = change('tacticalMove', 'TACTICAL_POSTURE_STEAMROLL', (x) => (x.columns = { Priority: 3 }));
    expect(issues(projectOf(plan), plan.id).map((i) => i.message).join('\n')).toMatch(/takes no turn of its own/);
  });

  it('a kind of carried unit switched off is fine once a project lets everyone build it', () => {
    const kind = change('specialUnit', 'SPECIALUNIT_MISSILE', (x) => (x.columns = { Valid: 0 }));
    expect(issues(projectOf(kind), kind.id).map((i) => i.message).join('\n')).toMatch(/no player can ever train/);
    const project = newGameProject('Missile Programme');
    project.columns = { ...project.columns, EveryoneSpecialUnit: 'SPECIALUNIT_MISSILE' };
    const p = projectOf(kind, project);
    expect(issues(p, kind.id).map((i) => i.message).join('\n')).not.toMatch(/no player can ever train/);
    onDb(p, (db) => {
      expect(rows(db, `SELECT Valid FROM SpecialUnits WHERE Type = 'SPECIALUNIT_MISSILE'`)).toEqual([{ Valid: 0 }]);
      expect(rows(db, `SELECT COUNT(*) AS n FROM Projects WHERE EveryoneSpecialUnit = 'SPECIALUNIT_MISSILE'`)[0]!.n).toBe(1);
    });
  });
});
