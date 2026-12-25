/**
 * The cloned kinds, technologies and eras, core side: what the era, policy,
 * belief, game speed and difficulty editors write, run on the real game tables
 * (tests/support/civ5dbReal.ts), and the lists those editors read, checked
 * against the CSVs.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newBelief, newEra, newGameSpeed, newHandicap, newPolicy, newProject, newTweak } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { GOODIES } from '../src/core/schema/childTables/handicaps';
import { baseChildRows } from '../src/core/schema/baseRows';
import { childTableSpec } from '../src/core/schema/childTables';
import { listPlace } from '../src/core/schema/listPlacement';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { calendar, calendarSpans, itemCalendar, startYearOf, stretchSteps, yearWords } from '../src/core/schema/gameSpeedCalendar';
import { speedSteps } from './support/speedSteps';
import { placedCalendars } from '../src/core/migrate';
import { gameRowView, viewContext } from '../src/core/itemView';
import { aiBonusesOf } from '../src/core/schema/handicapPresets';
import { OVERALL_SPEED_COLUMNS } from '../src/core/schema/tableFields/gameSpeeds';
import { columnWords } from '../src/core/schema/tableFields';
import { HANDICAP_AI_COLUMNS } from '../src/core/schema/tableFields/handicaps';
import type { BasedRowComponent, ModComponent, ModProject } from '../src/core/types';
import { parseCsv } from '../src/core/vendor/modules/csv';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { type NewKind } from '../src/core/types';

const csv = (name: string) => {
  const [head = [], ...rs] = parseCsv(readFileSync(join(process.cwd(), 'docs/reference/civ5db', `${name}.csv`), 'utf8'));
  return rs.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};
const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('P5', 'T');
  p.components.push(...components);
  return p;
};
const typeOf = (c: ModComponent) => componentTypeName(c.area as NewKind, c as never, '');
const based = <T extends BasedRowComponent>(c: T, base: string): T => ({ ...c, row: { new: base } });
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);

describe('era', () => {
  it('its spoken lines are picked from the game’s; its music and city sounds are shown with why not', () => {
    const vo = childTableSpec('Era_NewEraVOs')!.columns[0]!;
    expect(vo.ref?.groups?.find((g) => g.label === 'Classical era')?.options[0]).toEqual({ value: 'AS2D_ERA_SPEECH_CLASSICAL_ERA01', label: 'Classical era speech 1' });
    expect(vo.ref?.groups?.find((g) => g.label === 'Information era')?.options[0]?.label).toBe('Information era speech 1');
    expect(listPlace('era', 'new', 'Era_NewEraVOs')!.hidden).toBeUndefined();
    expect(listPlace('era', 'new', 'Era_Soundtracks')!.hidden).toMatch(/^Probably plays nothing/);
    expect(listPlace('era', 'change', 'Era_NewEraVOs')).toBeDefined();
    expect(tweakTargetInfo('era').hiddenLists.map((h) => h.table)).toEqual(['Era_Soundtracks', 'Era_CitySoundscapes']);
    const era = newEra('Space Age');
    era.lists = { Era_NewEraVOs: { added: [{ VOScript: 'AS2D_ERA_SPEECH_CLASSICAL_ERA01' }] } };
    const p = projectOf(era);
    expect(issuesOf(p, era.id).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Eras|Era_.*)$/);
    expect(rows(db, "SELECT COUNT(*) AS n FROM Era_NewEraVOs WHERE EraType = ? AND VOScript = 'AS2D_ERA_SPEECH_CLASSICAL_ERA01'", typeOf(era))).toEqual([{ n: 1 }]);
    db.close();
  });

  it('runs on the real Eras table: a new row after the Information era, with its music', () => {
    const era = newEra('Space Age');
    era.columns = { ...era.columns, ResearchPercent: 3 };
    const db = runOnRealDb(projectOf(era), /^(Eras|Era_.*)$/);
    const type = typeOf(era);
    expect(rows(db, 'SELECT ResearchPercent, ArtPrefix FROM Eras WHERE Type = ?', type)).toEqual([{ ResearchPercent: 3, ArtPrefix: 'FUTURE' }]);
    expect((rows(db, 'SELECT Type FROM Eras ORDER BY ID').at(-1) as { Type: string }).Type).toBe(type);
    expect(rows(db, 'SELECT COUNT(*) AS n FROM Era_Soundtracks WHERE EraType = ?', type)).toEqual(rows(db, "SELECT COUNT(*) AS n FROM Era_Soundtracks WHERE EraType = 'ERA_FUTURE'"));
    db.close();
  });
});

describe('policy', () => {
  it('Branch, place, Requires and an effect row, on the real Policies tables', () => {
    const pol = based(newPolicy('Court Ritual'), 'POLICY_ARISTOCRACY');
    pol.columns = { GridX: 1, GridY: 2 };
    pol.lists = {
      Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_ARISTOCRACY' }] },
      Policy_BuildingClassHappiness: { added: [{ BuildingClassType: 'BUILDINGCLASS_MONUMENT', Happiness: 1 }] },
    };
    const p = projectOf(pol);
    expect(issuesOf(p, pol.id)).toEqual([]);
    const db = runOnRealDb(p, /^(Policies|Policy_.*)$/);
    const type = typeOf(pol);
    expect(rows(db, 'SELECT PolicyBranchType, GridX, GridY, WonderProductionModifier FROM Policies WHERE Type = ?', type)).toEqual([
      { PolicyBranchType: 'POLICY_BRANCH_TRADITION', GridX: 1, GridY: 2, WonderProductionModifier: 15 },
    ]);
    expect(rows(db, 'SELECT PrereqPolicy FROM Policy_PrereqPolicies WHERE PolicyType = ?', type)).toEqual([{ PrereqPolicy: 'POLICY_ARISTOCRACY' }]);
    expect(rows(db, 'SELECT BuildingClassType, Happiness FROM Policy_BuildingClassHappiness WHERE PolicyType = ?', type)).toEqual([
      { BuildingClassType: 'BUILDINGCLASS_MONUMENT', Happiness: 1 },
    ]);
    // Each box from its base's value to the new one; the column is the base's own, so it is no news.
    expect(generateMod(p).explain.find((e) => e.title.endsWith('Court Ritual'))!.details.join('\n')).toMatch(
      /Its own values: Row in the branch 1 → 2\./
    );
    db.close();
  });

  it('a policy based on an opener warns until it has a branch; requiring another branch warns', () => {
    const opener = based(newPolicy('Opener'), 'POLICY_LIBERTY');
    expect(issuesOf(projectOf(opener), opener.id)).toContainEqual(expect.objectContaining({ severity: 'warning', field: 'PolicyBranchType' }));
    opener.columns = { PolicyBranchType: 'POLICY_BRANCH_LIBERTY', GridX: 2, GridY: 3 };
    opener.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_ARISTOCRACY' }] } };
    const issues = issuesOf(projectOf(opener), opener.id);
    expect(issues.map((i) => i.field)).toEqual(['Policy_PrereqPolicies']);
    expect(issues[0]!.message).toMatch(/Aristocracy, which is in another branch \(Tradition\)/);
  });
});

describe('belief', () => {
  it('a kind of its own and a faith-bought building, on the real Beliefs tables', () => {
    const b = based(newBelief('Hearth Faith'), 'BELIEF_GODDESS_HUNT');
    b.columns = { Pantheon: 0, Founder: 0, Follower: 1, Enhancer: 0, Reformation: 0 };
    b.lists = { Belief_BuildingClassFaithPurchase: { added: [{ BuildingClassType: 'BUILDINGCLASS_CATHEDRAL' }] } };
    const p = projectOf(b);
    // Beliefs ship with Gods & Kings and Brave New World: the mod requires Brave New World already, so no warning.
    expect(issuesOf(p, b.id).map((i) => i.field)).toEqual([]);
    const db = runOnRealDb(p, /^(Beliefs|Belief_.*)$/);
    const type = typeOf(b);
    expect(rows(db, 'SELECT Pantheon, Founder, Follower, Enhancer, Reformation FROM Beliefs WHERE Type = ?', type)).toEqual([
      { Pantheon: 0, Founder: 0, Follower: 1, Enhancer: 0, Reformation: 0 },
    ]);
    expect(rows(db, 'SELECT BuildingClassType FROM Belief_BuildingClassFaithPurchase WHERE BeliefType = ?', type)).toEqual([{ BuildingClassType: 'BUILDINGCLASS_CATHEDRAL' }]);
    // It keeps the Goddess of the Hunt's camp food.
    expect(rows(db, 'SELECT ImprovementType, YieldType, Yield FROM Belief_ImprovementYieldChanges WHERE BeliefType = ?', type)).toEqual([
      { ImprovementType: 'IMPROVEMENT_CAMP', YieldType: 'YIELD_FOOD', Yield: 1 },
    ]);
    db.close();
  });

  it('two kinds at once is an error on "Kind of belief"', () => {
    const b = based(newBelief('Both'), 'BELIEF_GODDESS_HUNT');
    b.columns = { Founder: 1 };
    expect(issuesOf(projectOf(b), b.id).filter((i) => i.severity === 'error')).toEqual([expect.objectContaining({ field: 'beliefType' })]);
  });
});

describe('game speed', () => {
  it('Standard is 500 turns, 4000 BC to 2050 AD', () => {
    expect(calendar(speedSteps(undefined, 'GAMESPEED_STANDARD'))).toEqual({ turns: 500, endYear: 2050, words: '500 turns, 4000 BC to 2050 AD' });
  });

  it('"Overall speed" sets exactly the percents the base speeds scale together', () => {
    const speeds = csv('GameSpeeds');
    const scaled = Object.keys(speeds[0]!).filter((col) =>
      speeds.every((s) => s[col] === String({ GAMESPEED_MARATHON: 300, GAMESPEED_EPIC: 150, GAMESPEED_STANDARD: 100, GAMESPEED_QUICK: 67 }[s.Type!]))
    );
    // Less the ones the game never reads: "Overall speed" would only earn a "does nothing" warning there.
    const used = scaled.filter((col) => !columnWords('GameSpeeds', col)?.spec.noEffect);
    expect(used).not.toEqual(scaled);
    expect([...OVERALL_SPEED_COLUMNS].sort()).toEqual(used.sort());
  });

  it('a calendar of its own is written in order, on the real tables', () => {
    const s = based(newGameSpeed('Long Haul'), 'GAMESPEED_STANDARD');
    const base = csv('GameSpeed_Turns').filter((r) => r.GameSpeedType === 'GAMESPEED_STANDARD');
    const mine = base.map((r, i) => ({ MonthIncrement: Number(r.MonthIncrement), TurnsPerIncrement: Number(r.TurnsPerIncrement) * (i === 0 ? 2 : 1) }));
    s.lists = { GameSpeed_Turns: { removed: base.map((_, i) => ({ Place: i + 1 })), added: mine.map((r, i) => ({ Place: i + 1, ...r })) } };
    s.columns = Object.fromEntries(OVERALL_SPEED_COLUMNS.map((c) => [c, 200]));
    const p = projectOf(s);
    expect(issuesOf(p, s.id)).toEqual([]);
    const db = runOnRealDb(p, /^(GameSpeeds|GameSpeed_Turns)$/);
    const type = typeOf(s);
    expect(rows(db, 'SELECT MonthIncrement, TurnsPerIncrement FROM GameSpeed_Turns WHERE GameSpeedType = ? ORDER BY rowid', type)).toEqual(mine);
    expect(rows(db, 'SELECT GrowthPercent, LeaguePercent, BarbPercent FROM GameSpeeds WHERE Type = ?', type)).toEqual([{ GrowthPercent: 200, LeaguePercent: 200, BarbPercent: 100 }]);
    const said = generateMod(p).explain.find((e) => e.title.endsWith('Long Haul'))!.details.find((d) => d.startsWith('Game length'));
    expect(said).toMatch(/^Game length: about 575 turns, 4000 BC to 5050 AD, starting on turn 0: step 1, turns 1 to 150 where 1 turn is 40 years \(3960 BC to 2000 AD\); step 2, /);
    expect(said).toMatch(/Played on past turn 575, 1 turn is 6 months\.$/);
    db.close();
  });

  it('a step may repeat a length, and the calendar is written whole in its order', () => {
    const s = based(newGameSpeed('Twice'), 'GAMESPEED_QUICK');
    const mine = [
      { Place: 1, MonthIncrement: 240, TurnsPerIncrement: 50 },
      { Place: 2, MonthIncrement: 12, TurnsPerIncrement: 100 },
      { Place: 3, MonthIncrement: 240, TurnsPerIncrement: 20 },
    ];
    s.lists = { GameSpeed_Turns: { removed: baseChildRows('GameSpeed_Turns', 'GAMESPEED_QUICK').map((r) => ({ Place: r.Place! })), added: mine } };
    const p = projectOf(s);
    expect(issuesOf(p, s.id)).toEqual([]);
    const db = runOnRealDb(p, /^(GameSpeeds|GameSpeed_Turns)$/);
    expect(rows(db, 'SELECT MonthIncrement, TurnsPerIncrement FROM GameSpeed_Turns WHERE GameSpeedType = ? ORDER BY rowid', typeOf(s))).toEqual(mine.map((r) => ({ MonthIncrement: r.MonthIncrement, TurnsPerIncrement: r.TurnsPerIncrement })));
    db.close();
    const spans = calendarSpans(speedSteps(s.lists, 'GAMESPEED_QUICK'));
    // Turn 0 is 4000 BC; turns 1-50 of 20 years reach 3000 BC; 100 of a year; 20 more of 20 years.
    expect(spans.map((x) => [x.firstYear, x.lastYear, x.firstTurn, x.lastTurn])).toEqual([[-3980, -3000, 1, 50], [-2999, -2900, 51, 150], [-2880, -2500, 151, 170]]);
  });

  it('stretching hits the total exactly, keeping months per turn (the end year moves) or each step’s years (exactly)', () => {
    for (const speed of ['GAMESPEED_MARATHON', 'GAMESPEED_EPIC', 'GAMESPEED_STANDARD', 'GAMESPEED_QUICK']) {
      const steps = speedSteps(undefined, speed);
      const end = calendar(steps).endYear;
      for (const total of [steps.length, 100, 333, 500, 1000, 1500, 4000]) {
        const months = stretchSteps(steps, total, 'months')!;
        expect(months.steps.map((x) => x.months), `${speed} ${total}`).toEqual(steps.map((x) => x.months));
        expect(calendar(months.steps).turns, `${speed} ${total}`).toBe(total);
        const years = stretchSteps(steps, total, 'years')!;
        expect(calendar(years.steps).turns, `${speed} ${total}`).toBe(total);
        // Exact unless a turn would have to be shorter than a month, which drift says.
        const months0 = steps.reduce((n, x) => n + x.months * x.turns, 0);
        if (total <= months0) {
          expect(years.drift, `${speed} ${total}`).toBe(0);
          expect(calendar(years.steps).endYear, `${speed} ${total}`).toBe(end);
        } else expect(years.drift).toBeGreaterThan(0);
        expect(years.steps.every((x) => x.months >= 1)).toBe(true);
      }
    }
    // A short step: still the exact total (once 51 turns for 50).
    expect(calendar(stretchSteps([{ months: 12, turns: 100 }, { months: 6, turns: 1 }], 50, 'months')!.steps).turns).toBe(50);
    expect(stretchSteps([{ months: 12, turns: 100 }, { months: 6, turns: 1 }], 1, 'months')).toBeUndefined();
    // A step of no turns stays at none.
    expect(stretchSteps([{ months: 12, turns: 10 }, { months: 6, turns: 0 }, { months: 3, turns: 10 }], 40, 'months')!.steps.map((x) => x.turns)).toEqual([20, 0, 20]);
  });

  it('years: turn 0 is the start; year 0 reads 1 AD; this mod’s start year is used', () => {
    expect(yearWords(0)).toBe('1 AD');
    const p = newProject('Y', 'T');
    const rules = newTweak('Rules');
    rules.area = 'defines';
    rules.columns = { START_YEAR: -3000 };
    p.components.push(rules);
    expect(startYearOf(p)).toBe(-3000);
    expect(calendar(speedSteps(undefined, 'GAMESPEED_STANDARD'), startYearOf(p)).endYear).toBe(3050);
  });

  it('a calendar built on this mod’s own speed, and on two changes to one speed, agrees in the editor, the preview and the database', () => {
    const p = newProject('Chain', 'T');
    const a = newTweak('Quick A');
    a.area = 'gameSpeed';
    a.row = { existing: 'GAMESPEED_QUICK' };
    a.lists = { GameSpeed_Turns: { removed: [{ Place: 8 }] } };
    const b = newTweak('Quick B');
    b.area = 'gameSpeed';
    b.row = { existing: 'GAMESPEED_QUICK' };
    b.lists = { GameSpeed_Turns: { added: [{ Place: 1, MonthIncrement: 720, TurnsPerIncrement: 99 }] } };
    const own = based(newGameSpeed('Own'), 'GAMESPEED_QUICK');
    own.lists = { GameSpeed_Turns: { removed: [{ Place: 2 }] } };
    const kid = newGameSpeed('Kid');
    p.components.push(a, b, own, kid);
    kid.row = { new: typeOf(own) };
    kid.lists = { GameSpeed_Turns: { added: [{ Place: 3, MonthIncrement: 360, TurnsPerIncrement: 1 }] } };
    const db = runOnRealDb(p, /^(GameSpeeds|GameSpeed_Turns)$/);
    const held = (type: string) => rows(db, 'SELECT MonthIncrement, TurnsPerIncrement FROM GameSpeed_Turns WHERE GameSpeedType = ? ORDER BY rowid', type).map((r) => ({ months: Number(r.MonthIncrement), turns: Number(r.TurnsPerIncrement) }));
    expect(itemCalendar(b, p, '').steps).toEqual(held('GAMESPEED_QUICK'));
    expect(itemCalendar(kid, p, '').steps).toEqual(held(typeOf(kid)));
    // A new speed starts from Quick as this mod's changes leave it (generate/order.ts writes the changes first), down a chain.
    expect(held(typeOf(own))[0]).toEqual({ months: 720, turns: 99 });
    expect(itemCalendar(own, p, '').steps).toEqual(held(typeOf(own)));
    expect(held(typeOf(kid))[0]).toEqual({ months: 720, turns: 99 });
    expect(held(typeOf(kid))[1]).toEqual({ months: 360, turns: 1 });
    db.close();
    const said = generateMod(p).explain.find((e) => e.title.endsWith('Kid'))!.details.filter((d) => d.startsWith('Game length'));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/about \d+ turns/);
  });

  it('a calendar saved before steps had places loads as the same calendar, on this mod’s own speed and after earlier changes', () => {
    const p = newProject('Old', 'T');
    const a = newTweak('Quick A');
    a.area = 'gameSpeed';
    a.row = { existing: 'GAMESPEED_QUICK' };
    a.lists = { GameSpeed_Turns: { added: [{ MonthIncrement: 720, TurnsPerIncrement: 99 }] } };
    const b = newTweak('Quick B');
    b.area = 'gameSpeed';
    b.row = { existing: 'GAMESPEED_QUICK' };
    b.lists = { GameSpeed_Turns: { added: [{ MonthIncrement: 6, TurnsPerIncrement: 5 }], removed: [{ MonthIncrement: 12 }] } };
    const own = based(newGameSpeed('Own'), 'GAMESPEED_STANDARD');
    own.lists = { GameSpeed_Turns: { added: [{ MonthIncrement: 480, TurnsPerIncrement: 10 }, { MonthIncrement: 1, TurnsPerIncrement: 0 }, { MonthIncrement: 2, TurnsPerIncrement: 7 }] } };
    const kid = newGameSpeed('Kid');
    p.components.push(a, b, own, kid);
    kid.row = { new: typeOf(own) };
    kid.lists = { GameSpeed_Turns: { added: [{ MonthIncrement: 3, TurnsPerIncrement: 4 }] } };
    const changed: string[] = [];
    const after = placedCalendars(p, changed);
    const of = (name: string) => after.components.find((c) => c.name === name)!;
    // Quick: 720 replaced (old: removed and appended last), then B drops 12 and appends 6.
    expect(itemCalendar(of('Quick B'), after, '').steps.map((x) => `${x.months}x${x.turns}`)).toEqual(['480x30', '360x20', '240x30', '120x25', '60x40', '24x65', '720x99', '6x5']);
    // Own: Standard without its 480 step, then 480x10 and 2x7; the step of no turns before the last dropped, and said.
    const ownSteps = itemCalendar(of('Own'), after, '').steps.map((x) => `${x.months}x${x.turns}`);
    expect(ownSteps).toEqual(['300x60', '240x25', '120x50', '60x60', '24x50', '12x120', '6x60', '480x10', '2x7']);
    expect(changed.join(' ')).toMatch(/“Own”: its calendar had a step of no turns/);
    // Kid starts from Own as it ends, not from nothing.
    expect(itemCalendar(of('Kid'), after, '').steps.map((x) => `${x.months}x${x.turns}`)).toEqual([...ownSteps, '3x4']);
    // A new speed based on Quick starts from Quick as the two old changes leave it.
    const q = based(newGameSpeed('OnQuick'), 'GAMESPEED_QUICK');
    q.lists = { GameSpeed_Turns: { added: [{ MonthIncrement: 1, TurnsPerIncrement: 2 }] } };
    const after2 = placedCalendars({ ...p, components: [...p.components, q] });
    const onQuick = after2.components.find((c) => c.name === 'OnQuick')!;
    expect(itemCalendar(onQuick, after2, '').steps.map((x) => `${x.months}x${x.turns}`)).toEqual(['480x30', '360x20', '240x30', '120x25', '60x40', '24x65', '720x99', '6x5', '1x2']);
  });
});

describe('difficulty level', () => {
  it('the ancient ruin rewards are the game’s', () => {
    expect(GOODIES.map((g) => g.value).sort()).toEqual(csv('GoodyHuts').map((g) => g.Type).sort());
  });

  it('"Copy the computer players’ bonuses of" Deity, from Prince: the AI columns and technologies, on the real tables', () => {
    const h = based(newHandicap('Prince Plus'), 'HANDICAP_PRINCE');
    const level = (type: string) => gameRowView('handicap', type, viewContext(undefined, ''));
    const out = aiBonusesOf(level('HANDICAP_DEITY'), level('HANDICAP_PRINCE'), level('HANDICAP_PRINCE').rows('HandicapInfo_AIFreeTechs'), { HappinessDefault: 12 });
    expect(out.columns).toMatchObject({ HappinessDefault: 12, AIGrowthPercent: 55, AITrainPercent: 50, AIConstructPercent: 50, AIStartingDefenseUnits: 2 });
    expect(Object.keys(out.columns).every((c) => c === 'HappinessDefault' || HANDICAP_AI_COLUMNS.includes(c))).toBe(true);
    h.columns = out.columns;
    h.lists = { HandicapInfo_AIFreeTechs: out.aiTechs! };
    const p = projectOf(h);
    expect(issuesOf(p, h.id)).toEqual([]);
    const db = runOnRealDb(p, /^(HandicapInfos|HandicapInfo_.*)$/);
    const type = typeOf(h);
    const deity = rows(db, "SELECT TechType FROM HandicapInfo_AIFreeTechs WHERE HandicapType = 'HANDICAP_DEITY' ORDER BY TechType");
    expect(rows(db, 'SELECT TechType FROM HandicapInfo_AIFreeTechs WHERE HandicapType = ? ORDER BY TechType', type)).toEqual(deity);
    const cols = HANDICAP_AI_COLUMNS.join(', ');
    expect(rows(db, `SELECT ${cols} FROM HandicapInfos WHERE Type = ?`, type)).toEqual(rows(db, `SELECT ${cols} FROM HandicapInfos WHERE Type = 'HANDICAP_DEITY'`));
    expect(rows(db, 'SELECT HappinessDefault, ResearchPercent FROM HandicapInfos WHERE Type = ?', type)).toEqual([{ HappinessDefault: 12, ResearchPercent: 100 }]);
    db.close();
  });

  it('ancient ruin rewards: a removed one is deleted, an added one inserted', () => {
    const h = based(newHandicap('Odd Ruins'), 'HANDICAP_PRINCE');
    h.lists = { HandicapInfo_Goodies: { removed: [{ GoodyType: 'GOODY_MAP' }], added: [{ GoodyType: 'GOODY_SETTLER' }] } };
    const db = runOnRealDb(projectOf(h), /^(HandicapInfos|HandicapInfo_.*)$/);
    const got = rows(db, 'SELECT GoodyType FROM HandicapInfo_Goodies WHERE HandicapType = ?', typeOf(h)).map((r) => r.GoodyType);
    expect(got).toContain('GOODY_SETTLER');
    expect(got).not.toContain('GOODY_MAP');
    expect(got).toHaveLength(9);
    db.close();
  });
});

describe('what a change sets to none where the game has none', () => {
  const said = (columns: Record<string, string | number | null>) => {
    const p = newProject('P', 'A');
    const t = newTweak('Settlers');
    t.area = 'unit';
    t.row.existing = 'UNIT_SETTLER';
    t.columns = columns;
    p.components.push(t);
    return generateMod(p).explain.find((e) => e.title.endsWith('Settlers'))!.details.join('\n');
  };

  it('is left out beside a real change, and said when it is all there is', () => {
    expect(said({ ObsoleteTech: null, Moves: 5 })).toMatch(/Changes: [^;]*2 → 5\./);
    expect(said({ ObsoleteTech: null, Moves: 5 })).not.toMatch(/as before/);
    expect(said({ ObsoleteTech: null })).toMatch(/none \(as before\)/);
    // The same for any value the item already has.
    expect(said({ Cost: 106, Moves: 5 })).not.toMatch(/as before/);
    expect(said({ Moves: 2 })).toMatch(/2 \(as before\)/);
  });
});
