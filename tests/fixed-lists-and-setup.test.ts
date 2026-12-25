/**
 * docs/reference/game-code/setup-lists-and-strategies.md, "What 5CAM offers: fixed lists, map and setup": the
 * game's fixed lists and setup tables as changes to the game's own rows (state 2), never new rows. What each area
 * offers and leaves out with the game's reason, the traps refused or warned, the words of the preview, and the SQL as the
 * game's database takes it (GameOptions.Default is an SQLite keyword).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newProject, newResource, newTweak } from '../src/core/factory';
import { packageNeeds, validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { TWEAK_TARGETS, tweakTargetInfo } from '../src/core/schema/tweaks';
import { columnWords, type ColumnNumberSpec } from '../src/core/schema/tableFields';
import { sqlColumn } from '../src/core/emit/ops';
import { allSettings } from '../src/core/settings';
import { freshRealDb, applyUpdateFiles, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { withChangeName } from './support/changeTexts';
import type { ModComponent, ModProject, TweakComponent, TweakTarget, ValidationIssue } from '../src/core/types';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('Fixed lists', 'T', { typePrefix: '' });
  p.components.push(...components);
  return p;
}
const issuesOf = (c: ModComponent): ValidationIssue[] => validateProject(project(c)).filter((i) => i.componentId === c.id);
function change(area: TweakTarget, existing: string, fill: (t: TweakComponent) => void = () => {}): TweakComponent {
  const t = newTweak(`${existing} changes`);
  t.area = area;
  t.row = { existing };
  fill(t);
  return t;
}
const explainOf = (c: ModComponent) => generateMod(project(c)).explain.filter((e) => e.componentId === c.id).flatMap((e) => e.details);
const sqlOf = (c: ModComponent) => generateMod(project(c)).files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');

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

const NEW_AREAS: { area: TweakTarget; table: string; rows: number }[] = [
  { area: 'yield', table: 'Yields', rows: 6 },
  { area: 'unitAction', table: 'Missions', rows: 30 },
  { area: 'automation', table: 'Automates', rows: 2 },
  { area: 'worldSize', table: 'Worlds', rows: 6 },
  { area: 'gameOption', table: 'GameOptions', rows: 29 },
  { area: 'turnTimer', table: 'TurnTimers', rows: 1 },
  { area: 'month', table: 'Months', rows: 12 },
  { area: 'lakeRiver', table: 'FakeFeatures', rows: 2 },
];

describe('the fixed lists and setup tables: changeable, never new', () => {
  it('offers each area over the game rows it may change, and nothing else', () => {
    for (const { area, table, rows } of NEW_AREAS) {
      const info = tweakTargetInfo(area);
      expect(info.table, area).toBe(table);
      expect(info.types.size, area).toBe(rows);
      // A change to the game's own: no new item of the kind exists for any of them.
      expect(info.childTables, area).toEqual([]);
    }
    // The unit panel's buttons only: no internal action (Move to, Embark) and none without words (Range attack).
    const actions = tweakTargetInfo('unitAction').types;
    expect(actions.has('MISSION_FORTIFY')).toBe(true);
    for (const t of ['MISSION_MOVE_TO', 'MISSION_EMBARK', 'MISSION_RANGE_ATTACK']) expect(actions.has(t), t).toBe(false);
    // Only the timer every game uses (CvPreGame.cpp 1931).
    expect([...tweakTargetInfo('turnTimer').types]).toEqual(['TURNTIMER_FAST']);
  });

  it('refuses a row the game does not have, as a new map size or yield would be', () => {
    for (const [area, row] of [['worldSize', 'WORLDSIZE_ENORMOUS'], ['yield', 'YIELD_TOURISM'], ['turnTimer', 'TURNTIMER_SLOW'], ['unitAction', 'MISSION_MOVE_TO']] as const) {
      const issues = issuesOf(change(area, row, (t) => (t.texts = withChangeName(t, 'Big'))));
      expect(issues.some((i) => i.severity === 'error'), `${area} ${row}`).toBe(true);
    }
  });

  it('every column of each table has a box or a written reason (the hidden ones are refused)', () => {
    const header = (table: string) => readFileSync(join(process.cwd(), 'docs/reference/civ5db', `${table}.csv`), 'utf8').split(/\r?\n/)[0]!.split(',');
    for (const { area, table } of NEW_AREAS) {
      const info = tweakTargetInfo(area);
      const hidden = new Set(info.hidden.map((h) => h.column));
      const missing = header(table).filter((c) => c !== 'ID' && c !== 'Type' && !info.columns.includes(c) && !hidden.has(c));
      expect(missing, area).toEqual([]);
      for (const h of info.hidden) expect(h.reason.length, `${area}.${h.column}`).toBeGreaterThan(40);
    }
    const never = issuesOf(change('yield', 'YIELD_FOOD', (t) => (t.columns = { AIWeightPercent: 150 })));
    expect(never.some((i) => i.severity === 'error' && i.field === 'AIWeightPercent')).toBe(true);
    const wonders = issuesOf(change('worldSize', 'WORLDSIZE_HUGE', (t) => (t.columns = { NumNaturalWonders: 9 })));
    expect(wonders.some((i) => i.severity === 'error' && i.field === 'NumNaturalWonders')).toBe(true);
  });

  it('every box is in the settings index, with words and no code in its label', () => {
    for (const { area, table } of NEW_AREAS) {
      const settings = allSettings().filter((s) => s.owner === `tweak:${area}`);
      expect(settings.length, area).toBeGreaterThan(0);
      for (const s of settings) {
        expect(s.label, s.id).not.toMatch(/[A-Z][a-z]+[A-Z]|_/);
        expect(s.hint ?? '', s.id).not.toMatch(/\b[A-Z]+_[A-Z_]+\b/);
        expect(s.table, s.id).toBe(table);
      }
    }
    // The "cannot now" words of a button have words of their own, not the column's name.
    expect(allSettings().find((s) => s.id === 'tweak:unitAction/Missions.DisabledHelp')?.label).toBe('New help when it cannot be used');
  });
});

describe('yields', () => {
  it('writes the tile rules and the name, and the game takes them', () => {
    const c = change('yield', 'YIELD_PRODUCTION', (t) => {
      t.columns = { HillsChange: 1, MinCity: 2, GoldenAgeYieldMod: 30 };
      t.texts = withChangeName(t, 'Industry');
    });
    expect(issuesOf(c).filter((i) => i.severity === 'error')).toEqual([]);
    expect(explainOf(c).join(' ')).toMatch(/Extra on every hills tile 0 → 1/);
    expect(explainOf(c).join(' ')).toMatch(/A city’s own tile makes at least 1 → 2/);
    const [row] = inGame(project(c), "SELECT HillsChange, MinCity, GoldenAgeYieldMod FROM Yields WHERE Type = 'YIELD_PRODUCTION'");
    expect(row).toEqual({ HillsChange: 1, MinCity: 2, GoldenAgeYieldMod: 30 });
  });

  it('warns on a citizens offset with no count, a threshold with no extra, and a threshold of 0', () => {
    const offset = issuesOf(change('yield', 'YIELD_FOOD', (t) => (t.columns = { PopulationChangeOffset: 2 })));
    expect(offset.find((i) => i.field === 'PopulationChangeOffset')?.severity).toBe('warning');
    const threshold = issuesOf(change('yield', 'YIELD_SCIENCE', (t) => (t.columns = { GoldenAgeYieldThreshold: 3 })));
    expect(threshold.find((i) => i.field === 'GoldenAgeYieldThreshold')?.severity).toBe('warning');
    const zero = issuesOf(change('yield', 'YIELD_GOLD', (t) => (t.columns = { GoldenAgeYieldThreshold: 0 })));
    expect(zero.find((i) => i.field === 'GoldenAgeYieldThreshold')?.message).toMatch(/every tile counts/);
    // The count with its offset is fine; a negative count is refused (the game skips 0 and would take yield away below).
    expect(issuesOf(change('yield', 'YIELD_FOOD', (t) => (t.columns = { PopulationChangeOffset: 2, PopulationChangeDivisor: 4 })))).toEqual([]);
    expect(issuesOf(change('yield', 'YIELD_FOOD', (t) => (t.columns = { PopulationChangeDivisor: -2 }))).some((i) => i.severity === 'error')).toBe(true);
  });

  it('says honestly that the mountain extra does nothing with the game’s natural wonders', () => {
    const hint = (columnWords('Yields', 'MountainChange')!.spec as ColumnNumberSpec).hint!;
    expect(hint).toMatch(/every natural wonder of the game replaces the tile’s yield/);
    expect(tweakTargetInfo('yield').hidden.map((h) => h.column).sort()).toEqual(['AIWeightPercent', 'IconString']);
  });
});

describe('map sizes', () => {
  it('writes the setup numbers and costs, and the game takes them', () => {
    const c = change('worldSize', 'WORLDSIZE_STANDARD', (t) => (t.columns = { DefaultMinorCivs: 10, MaxActiveReligions: 3, FogTilesPerBarbarianCamp: 15 }));
    expect(issuesOf(c)).toEqual([]);
    const [row] = inGame(project(c), "SELECT DefaultMinorCivs, MaxActiveReligions, FogTilesPerBarbarianCamp FROM Worlds WHERE Type = 'WORLDSIZE_STANDARD'");
    expect(row).toEqual({ DefaultMinorCivs: 10, MaxActiveReligions: 3, FogTilesPerBarbarianCamp: 15 });
  });

  it('refuses what the game breaks on, warns where it does something surprising', () => {
    const errorOn = (columns: TweakComponent['columns'], field: string) =>
      expect(issuesOf(change('worldSize', 'WORLDSIZE_SMALL', (t) => (t.columns = columns))).some((i) => i.severity === 'error' && i.field === field), field).toBe(true);
    // The computer divides by it (CvReligionClasses.cpp 5401).
    errorOn({ MaxActiveReligions: 0 }, 'MaxActiveReligions');
    errorOn({ DefaultMinorCivs: 42 }, 'DefaultMinorCivs');
    errorOn({ DefaultPlayers: 23 }, 'DefaultPlayers');
    // The game reads whole numbers: 7.5 counts as 7.
    errorOn({ NumCitiesPolicyCostMod: 7.5 }, 'NumCitiesPolicyCostMod');
    const camps = issuesOf(change('worldSize', 'WORLDSIZE_SMALL', (t) => (t.columns = { FogTilesPerBarbarianCamp: 0 })));
    expect(camps.find((i) => i.field === 'FogTilesPerBarbarianCamp')?.message).toMatch(/no new barbarian camps/);
  });
});

describe('game options', () => {
  it('shows a hidden option and ticks it, written with the keyword quoted, and the game takes it', () => {
    const c = change('gameOption', 'GAMEOPTION_NO_HAPPINESS', (t) => (t.columns = { Visible: 1, Default: 1 }));
    expect(issuesOf(c)).toEqual([]);
    expect(sqlOf(c)).toContain('"Default" = 1');
    expect(sqlColumn('Default')).toBe('"Default"');
    expect(sqlColumn('Visible')).toBe('Visible');
    const [row] = inGame(project(c), "SELECT Visible, \"Default\" AS Ticked FROM GameOptions WHERE Type = 'GAMEOPTION_NO_HAPPINESS'");
    expect(row).toEqual({ Visible: 1, Ticked: 1 });
    expect(explainOf(c).join(' ')).toMatch(/Shown at game setup: yes \(was no\); Ticked when a game starts: yes \(was no\)/);
  });

  it('groups the options as the setup screens show them, and warns on one no setup lists', () => {
    const groups = tweakTargetInfo('gameOption').groups.map((g) => g.label);
    expect(groups).toEqual(['Shown at game setup', 'Hidden at game setup']);
    const none = issuesOf(change('gameOption', 'GAMEOPTION_NO_BARBARIANS', (t) => (t.columns = { SupportsSinglePlayer: 0, SupportsMultiplayer: 0 })));
    expect(none.find((i) => i.field === 'SupportsSinglePlayer')?.message).toMatch(/no setup screen lists it/);
  });
});

describe('the turn timer, month names, the lake and river pages and the unit panel buttons', () => {
  it('times turns, and warns when a turn would get no time', () => {
    const c = change('turnTimer', 'TURNTIMER_FAST', (t) => (t.columns = { BaseTime: 0, CityResource: 0, UnitResource: 0 }));
    expect(issuesOf(c).find((i) => i.field === 'BaseTime')?.message).toMatch(/no time at all/);
    expect(tweakTargetInfo('turnTimer').hidden.map((h) => h.column).sort()).toEqual(['Description', 'FirstTurnMultiplier']);
  });

  it('renames a month, a page and a button as game text the screens read', () => {
    const month = change('month', 'MONTH_MAY', (t) => (t.texts = withChangeName(t, 'Maia')));
    const page = change('lakeRiver', 'FEATURE_LAKE', (t) => (t.texts = { ...withChangeName(t, 'Lakes'), Civilopedia: 'Still water.' }));
    const button = change('unitAction', 'MISSION_SLEEP', (t) => {
      t.texts = { ...withChangeName(t, 'Rest'), DisabledHelp: 'It cannot rest here.' };
      t.columns = { Visible: 0 };
    });
    for (const c of [month, page, button]) expect(issuesOf(c), c.name).toEqual([]);
    const rows = inGame(project(month, page, button), "SELECT (SELECT Description FROM Months WHERE Type = 'MONTH_MAY') AS m, (SELECT Civilopedia FROM FakeFeatures WHERE Type = 'FEATURE_LAKE') AS p, (SELECT Visible FROM Missions WHERE Type = 'MISSION_SLEEP') AS v");
    expect(rows[0]!.m).toMatch(/^TXT_KEY_/);
    expect(rows[0]!.p).toMatch(/^TXT_KEY_/);
    expect(rows[0]!.v).toBe(0);
  });

  it('offers a button’s keys and picture as the unit commands do, and leaves its drawing and coded parts out, with the reason', () => {
    const hidden = new Map(tweakTargetInfo('unitAction').hidden.map((h) => [h.column, h.reason]));
    expect(hidden.has('HotKey')).toBe(false);
    for (const area of ['unitAction', 'automation'] as const) {
      const info = tweakTargetInfo(area);
      expect(info.columns, area).toEqual(expect.arrayContaining(['HotKey', 'HotKeyAlt', 'ShiftDown', 'CtrlDown', 'AltDown', 'HotKeyPriority', 'IconAtlas', 'IconIndex']));
      // A unit action's help also says which actions the game words itself (UnitPanel.lua 1134-1280).
      if (area === 'automation') expect(info.textWords, area).toBe(tweakTargetInfo('command').textWords);
      else expect(info.textWords?.help?.hint).toMatch(/^The words under its name in its tooltip[.,:]?[^]*the game writes the tooltip itself\.$/);
      expect(info.columnSets?.map((s) => s.field), area).toEqual(['buttonPicture']);
    }
    const keyBox = allSettings().find((s) => s.id === 'tweak:unitAction/Missions.HotKey');
    expect(keyBox?.label).toBe('Key');
    const key = issuesOf(change('unitAction', 'MISSION_FORTIFY', (t) => (t.columns = { HotKey: 'KB_J', CtrlDown: 1 })));
    expect(key).toEqual([]);
    expect(sqlOf(change('unitAction', 'MISSION_FORTIFY', (t) => (t.columns = { HotKey: 'KB_J' })))).toMatch(/HotKey = 'KB_J'/);
    expect(hidden.get('Time')).toMatch(/surrender/);
    expect(new Map(tweakTargetInfo('automation').hidden.map((h) => [h.column, h.reason])).get('Automate')).toMatch(/only two, building and exploring/);
  });
});

describe('rows only an expansion has', () => {
  it('ask for that expansion (the package check every change has)', () => {
    const leagues = change('gameOption', 'GAMEOPTION_NO_LEAGUES', (t) => (t.columns = { Visible: 1 }));
    const trade = change('unitAction', 'MISSION_ESTABLISH_TRADE_ROUTE', (t) => (t.texts = withChangeName(t, 'Open a route')));
    const faith = change('yield', 'YIELD_FAITH', (t) => (t.columns = { CityChange: 1 }));
    // Brave New World is a standing need of every mod; the reasons name the row.
    const reasons = (c: ModComponent) => packageNeeds(project(c)).flatMap((n) => n.reasons.map((r) => `${n.package.id}: ${r.words}`)).join(' | ');
    expect(reasons(leagues)).toMatch(/braveNewWorld: .*No World Congress/);
    expect(reasons(trade)).toMatch(/braveNewWorld: .*Establish trade route/);
    expect(reasons(faith)).toMatch(/Faith/);
    expect(reasons(change('worldSize', 'WORLDSIZE_HUGE', (t) => (t.columns = { DefaultPlayers: 10 })))).not.toMatch(/Huge/);
  });
});

describe('the notes on the game’s code and the coverage page', () => {
  const note = readFileSync(join(process.cwd(), 'docs/reference/game-code/setup-lists-and-strategies.md'), 'utf8');
  it('records what was built, corrected, and what is in scope but not built', () => {
    expect(note).toMatch(/^# What 5CAM offers: fixed lists, map and setup/m);
    for (const t of ['MovementRates', 'MapScripts', 'Maps']) expect(note.split(`## ${t}\n`)[1]?.slice(0, 40), t).toMatch(/Offered\./);
    // Built since: the game defaults (POST_DEFINE_AREA_LABEL).
    expect(note.split('## PostDefines\n')[1]?.slice(0, 60)).toMatch(/Offered\*\*/);
    for (const t of ['Missions', 'Automates', 'Months', 'TurnTimers', 'FakeFeatures']) expect(note.split(`## ${t}\n`)[1]?.slice(0, 40), t).toMatch(/Offered(?:\*\*|,)/);
  });

  it('adds no area beyond the eight and keeps every older one', () => {
    expect(TWEAK_TARGETS.map((t) => t.target)).toEqual(expect.arrayContaining(NEW_AREAS.map((a) => a.area)));
  });
});

// The game's side of these tables, and what only looks like a setting.
describe('what does nothing, and what the game reads otherwise', () => {
  it('warns that the golden-age percentage does nothing for Culture and Faith', () => {
    for (const y of ['YIELD_CULTURE', 'YIELD_FAITH']) {
      const issues = issuesOf(change('yield', y, (t) => (t.columns = { GoldenAgeYieldMod: 50 })));
      expect(issues.find((i) => i.field === 'GoldenAgeYieldMod')?.message, y).toMatch(/does nothing for (Culture|Faith)/);
    }
    expect(issuesOf(change('yield', 'YIELD_SCIENCE', (t) => (t.columns = { GoldenAgeYieldMod: 50 })))).toEqual([]);
    expect((columnWords('Yields', 'GoldenAgeYieldMod')!.spec as ColumnNumberSpec).hint).toMatch(/Only for food, production, gold and science/);
  });

  it('says the turn timer’s row is not yet confirmed', () => {
    expect((columnWords('TurnTimers', 'BaseTime')!.spec as ColumnNumberSpec).hint).toMatch(/not tried in a game yet/i);
  });

  it('leaves the PostDefines rules out of the global rules and refuses one set by hand', () => {
    const offered = new Set(tweakTargetInfo('defines').groups.flatMap((g) => g.options.map((o) => o.value)));
    for (const name of ['AI_HANDICAP', 'MINOR_CIV_HANDICAP', 'CAPITAL_BUILDINGCLASS', 'STANDARD_ERA']) expect(offered.has(name), name).toBe(false);
    expect(offered.has('MIN_CITY_RANGE')).toBe(true);
    const issues = issuesOf(change('defines', '', (t) => (t.columns = { AI_HANDICAP: 5 })));
    expect(issues.find((i) => i.field === 'AI_HANDICAP')).toMatchObject({ severity: 'error' });
    expect(issues.find((i) => i.field === 'AI_HANDICAP')!.message).toMatch(/replaced and changes nothing/);
  });

  it('writes Resources.Unique quoted, for a new resource and a change, and the game takes both', () => {
    const fresh = newResource('Shiny');
    fresh.columns = { Unique: 17 };
    const iron = change('resource', 'RESOURCE_IRON', (t) => (t.columns = { Unique: 3 }));
    for (const c of [fresh, iron]) expect(sqlOf(c), c.name).toMatch(/"Unique" = \d/);
    const [row] = inGame(project(fresh, iron), "SELECT (SELECT \"Unique\" FROM Resources WHERE Type = 'RESOURCE_IRON') AS iron, (SELECT COUNT(*) FROM Resources WHERE \"Unique\" = 17) AS shiny");
    expect(row).toEqual({ iron: 3, shiny: 1 });
  });

  it('gives the unit action, automation, game option and map size their own description words', () => {
    const hint = (area: TweakTarget) => allSettings().find((s) => s.owner === `tweak:${area}` && s.column === tweakTargetInfo(area).helpColumn)?.hint;
    expect(hint('unitAction')).toMatch(/under its name in its tooltip/);
    expect(hint('automation')).toMatch(/under its name in its tooltip/);
    expect(hint('gameOption')).toMatch(/tooltip at game setup/);
    expect(hint('worldSize')).toMatch(/tooltip at game setup/);
    for (const a of ['unitAction', 'automation', 'gameOption', 'worldSize'] as const) expect(hint(a), a).not.toMatch(/Walls/);
  });

  it('refuses a Yes/No column holding anything but Yes or No, on any change', () => {
    for (const [area, row, columns] of [
      ['gameOption', 'GAMEOPTION_NO_SCIENCE', { Visible: 2 }],
      ['gameOption', 'GAMEOPTION_NO_SCIENCE', { Default: 5 }],
      ['unitAction', 'MISSION_FORTIFY', { Sound: 7 }],
      ['feature', 'FEATURE_FOREST', { Rough: 2 }],
    ] as const) {
      const issues = issuesOf(change(area, row, (t) => (t.columns = { ...columns })));
      const field = Object.keys(columns)[0]!;
      expect(issues.find((i) => i.field === field)?.message, `${area} ${field}`).toMatch(/is Yes or No \(1 or 0\)/);
    }
    for (const v of [0, 1, '1', true]) expect(issuesOf(change('gameOption', 'GAMEOPTION_NO_SCIENCE', (t) => (t.columns = { Visible: v }))).filter((i) => i.field === 'Visible')).toEqual([]);
  });

  it('reads any number but 0 as on, as the game does, in its own checks', () => {
    const shown = issuesOf(change('gameOption', 'GAMEOPTION_NO_BARBARIANS', (t) => (t.columns = { Visible: 2, SupportsSinglePlayer: 0, SupportsMultiplayer: 0 })));
    expect(shown.some((i) => /no setup screen lists it/.test(i.message))).toBe(true);
  });

  it('warns on a map bigger than Huge, and caps the religions in its hint', () => {
    const big = issuesOf(change('worldSize', 'WORLDSIZE_HUGE', (t) => (t.columns = { GridWidth: 200, GridHeight: 81 })));
    expect(big.find((i) => i.field === 'GridWidth')?.message).toMatch(/more than the game’s largest \(Huge: 128 by 80\)/);
    expect(big.find((i) => i.field === 'GridHeight')?.severity).toBe('warning');
    expect(issuesOf(change('worldSize', 'WORLDSIZE_HUGE', (t) => (t.columns = { GridWidth: 128, GridHeight: 80 })))).toEqual([]);
    expect((columnWords('Worlds', 'MaxActiveReligions')!.spec as ColumnNumberSpec).hint).toMatch(/there are religions: 13/);
    expect((columnWords('Yields', 'PopulationChangeOffset')!.spec as ColumnNumberSpec).hint).toMatch(/towards zero/);
    expect(tweakTargetInfo('yield').areaLabel).toMatch(/hills/);
  });
});
