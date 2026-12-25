/**
 * Keyboard shortcuts as one feature (docs/reference/game-code/
 * keyboard-shortcuts-and-post-defines.md, Part 1): the keys every action ends with, which of this mod's keys clash with
 * another that can be live at the same time, and who wins by the game's rule (CvGame::GetAction, CvGame.cpp
 * 10084-10118), the slip at 10112 included; one KEYS picker on every key table; a new build's keys written.
 */
import { describe, expect, it } from 'vitest';
import { newImprovement, newProject, newPromotion, newTweak } from '../src/core/factory';
import { keyboardShortcutReport, clashMessage, KEY_TABLES } from '../src/core/keyboardShortcuts';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { tweakExtraGroups, TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { columnWords, TABLE_FIELDS } from '../src/core/schema/tableFields';
import { KEYS } from '../src/core/schema/uiActions';
import { KEY_COLUMN_NAMES } from '../src/core/schema/tableFields/keyWords';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('Keys', 'T', { typePrefix: '' });
  p.components.push(...components);
  return p;
}
function change(area: TweakTarget, existing: string, columns: TweakComponent['columns']): TweakComponent {
  const t = newTweak(`${existing.replace(/^[A-Z]+_/, '').toLowerCase()} changes`);
  t.area = area;
  t.row = { existing };
  t.columns = { ...columns };
  return t;
}
const clashOf = (p: ModProject, id: string, slot?: 0 | 1) => keyboardShortcutReport(p).clashes.find((c) => c.owner.componentId === id && (slot === undefined || c.slot === slot));
const rivalNames = (p: ModProject, id: string) => clashOf(p, id)?.rivals.map((r) => r.action.name) ?? [];

describe('one KEYS picker on every key table', () => {
  it('offers both keys, their held keys and priorities on every change area of a key table', () => {
    const areas = TWEAK_TARGETS.filter((t) => (KEY_TABLES as readonly string[]).includes(t.table));
    expect(areas.map((a) => a.table).sort()).toEqual([...KEY_TABLES].sort());
    for (const a of areas) {
      const cols = new Set(a.target === 'promotion' ? TABLE_FIELDS.UnitPromotions!.groups.flatMap((g) => [...(g.texts ?? []), ...(g.flags ?? []), ...(g.numbers ?? [])].map((s) => s.column)) : tweakExtraGroups(a.target).flatMap((g) => [...(g.texts ?? []), ...(g.flags ?? []), ...(g.numbers ?? [])].map((s) => s.column)));
      for (const c of KEY_COLUMN_NAMES) expect(cols.has(c), `${a.target} ${c}`).toBe(true);
      expect(a.hidden.map((h) => h.column).filter((c) => KEY_COLUMN_NAMES.includes(c)), a.target).toEqual([]);
    }
  });

  it('gives every key box the same KEYS choices and the game’s whole rule', () => {
    for (const table of KEY_TABLES) {
      const key = columnWords(table, 'HotKey')!.spec as { choices?: { options?: unknown[] } };
      expect(key.choices?.options, table).toEqual([...KEYS]);
      expect(columnWords(table, 'HotKeyPriority')!.spec.hint, table).toMatch(/highest number is done[^]*can be done at that moment count; on equal priority, the one placed first among the buttons/);
      expect(columnWords(table, 'HotKeyPriorityAlt')!.spec.hint, table).toMatch(/slip in the game/);
    }
  });
});

describe('who wins', () => {
  it('the higher priority, among those that can be done: Upgrade on F beats Sleep, Fortify and Wake', () => {
    const c = change('command', 'COMMAND_UPGRADE', { HotKey: 'KB_F' });
    const p = project(c);
    expect(rivalNames(p, c.id)).toEqual(expect.arrayContaining(['Wake', 'Sleep', 'Fortify', 'Fishing Boats']));
    expect(clashOf(p, c.id)!.winnerWords).toBe('When all of them can be done, the unit command “Upgrade” wins.');
  });

  it('on equal priority, the higher place among the buttons', () => {
    const heal = change('unitAction', 'MISSION_HEAL', { HotKey: 'KB_X', AltDown: 1, OrderPriority: 300 });
    const sleep = change('unitAction', 'MISSION_SLEEP', { HotKey: 'KB_X', AltDown: 1 });
    const p = project(heal, sleep);
    expect(clashOf(p, sleep.id)!.winnerWords).toMatch(/the unit action “Heal” wins/);
    expect(clashOf(p, heal.id)!.winnerWords).toMatch(/the unit action “Heal” wins/);
  });

  it('says when the game does not fix which comes first', () => {
    const alert = change('unitAction', 'MISSION_ALERT', { HotKey: 'KB_X', OrderPriority: 120 });
    const sleep = change('unitAction', 'MISSION_SLEEP', { HotKey: 'KB_X', OrderPriority: 120 });
    expect(clashOf(project(alert, sleep), alert.id)!.winnerWords).toMatch(/the unit action “Alert” or the unit action “Sleep” wins: .*does not fix which comes first/);
  });

  it('the game’s slip: a second key passes on its first key’s priority (CvGame.cpp 10112)', () => {
    // Alert (placed at 175) on second key J priority 5, first key's priority 0; Fortify (99) on J priority 1.
    const alert = change('unitAction', 'MISSION_ALERT', { HotKeyAlt: 'KB_J', HotKeyPriorityAlt: 5 });
    const fortify = change('unitAction', 'MISSION_FORTIFY', { HotKey: 'KB_J', HotKeyPriority: 1 });
    const p = project(alert, fortify);
    const c = clashOf(p, alert.id, 1)!;
    expect(c.winnerWords).toMatch(/the unit action “Fortify” wins/);
    expect(c.slipWords).toMatch(/slip in the game.*the unit action “Fortify” wins where the unit action “Alert” would/);
    // Placed after Fortify, the second key's own priority decides: no slip.
    const later = change('unitAction', 'MISSION_ALERT', { HotKeyAlt: 'KB_J', HotKeyPriorityAlt: 5, OrderPriority: 10 });
    const p2 = project(later, fortify);
    expect(clashOf(p2, later.id, 1)!.winnerWords).toMatch(/the unit action “Alert” wins/);
    expect(clashOf(p2, later.id, 1)!.slipWords).toBeUndefined();
  });
});

describe('which actions can be live together', () => {
  it('a keyboard control clashes with anything; a unit action with a control whatever is selected', () => {
    const next = change('control', 'CONTROL_NEXTCITY', { HotKey: 'KB_A', CtrlDown: 1, HotKeyPriority: 1 });
    const p = project(next);
    expect(rivalNames(p, next.id)).toEqual(expect.arrayContaining(['Attack', 'Automatic moves']));
    expect(clashOf(p, next.id)!.rivals.find((r) => r.action.name === 'Attack')!.together).toBe('a selected unit can do');
    expect(clashOf(p, next.id)!.winnerWords).toMatch(/the keyboard control “Next city” wins/);
  });

  it('a worker’s build and a combat unit’s promotion never clash; two builds of the Worker do', () => {
    const camp = change('build', 'BUILD_CAMP', { HotKey: 'KB_Z' });
    const promo = newPromotion('Snow Feet');
    promo.row = { new: 'PROMOTION_SHOCK_1' };
    promo.columns = { HotKey: 'KB_Z' };
    const p = project(camp, promo);
    // The Chateau and the Feitoria are on Z too (the game's), done by a Worker.
    expect(rivalNames(p, camp.id)).toEqual(expect.arrayContaining(['Chateau']));
    expect(rivalNames(p, camp.id)).not.toContain('Snow Feet');
    expect(rivalNames(p, promo.id)).not.toContain('Camp');
    expect(clashOf(p, camp.id)!.rivals.find((r) => r.action.name === 'Chateau')!.together).toBe('a Worker can do too');
  });

  it('a promotion only given free is never pressed', () => {
    const promo = newPromotion('Gift');
    promo.row = { new: 'PROMOTION_SHOCK_1' };
    promo.columns = { HotKey: 'KB_F', CannotBeChosen: 1 };
    expect(clashOf(project(promo), promo.id)).toBeUndefined();
  });

  it('a new improvement’s build has its keys, written into its Builds row, and clashes as the Worker’s', () => {
    const mill = newImprovement('Snow Mill');
    mill.row = { new: 'IMPROVEMENT_FARM' };
    mill.ext.buildKeys = { HotKey: 'KB_I', HotKeyPriority: 2, ShiftDownAlt: 1, HotKeyAlt: 'KB_J', OrderPriority: 120 };
    const p = project(mill);
    const sql = generateMod(p).files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');
    expect(sql).toMatch(/UPDATE Builds SET .*HotKey = 'KB_I'.*HotKeyPriority = 2.*WHERE Type = 'BUILD_SNOW_MILL'/s);
    expect(sql).toMatch(/OrderPriority = 120/);
    // The Farm's I (both done by a Worker) and Air patrol's (priority 1); the new one has the highest priority.
    const c = clashOf(p, mill.id)!;
    expect(c.owner.field).toBe('ext.buildKeys.HotKey');
    expect(c.rivals.map((r) => r.action.name)).toContain('Farm');
    expect(c.winnerWords).toMatch(/the worker action “Snow Mill” wins/);
  });
});

describe('the warnings and the summary', () => {
  it('warns on the key box, in plain words, once per clashing key of this mod', () => {
    const c = change('command', 'COMMAND_UPGRADE', { HotKey: 'KB_F' });
    const free = change('command', 'COMMAND_DELETE', { HotKey: 'KB_X', CtrlDown: 1, ShiftDown: 1, AltDown: 1 });
    const p = project(c, free);
    const issues = validateProject(p).filter((i) => /also the key of/.test(i.message));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'warning', componentId: c.id, field: 'HotKey' });
    expect(issues[0]!.message).not.toMatch(/[A-Z]{2,}_[A-Z]/);
    expect(issues[0]!.message).toMatch(/^“upgrade changes”: the key F of the unit command “Upgrade” is also the key of/);
    expect(clashMessage(clashOf(p, c.id)!, p)).toBe(issues[0]!.message);
    // The free key is listed as the mod's, with nothing sharing it.
    const mine = keyboardShortcutReport(p).mine.find((m) => m.owner.componentId === free.id)!;
    expect(mine.keyWords).toBe('Ctrl+Shift+Alt+X');
    expect(mine.clash).toBeUndefined();
  });

  it('reports nothing for a mod that sets no key, and lists the keys in use', () => {
    const r = keyboardShortcutReport(project());
    expect(r.mine).toEqual([]);
    expect(r.clashes).toEqual([]);
    expect(r.taken.find((t) => t.keyWords === 'F')!.users).toEqual(expect.arrayContaining(['the unit command “Wake”', 'the unit action “Fortify”']));
  });

  it('is worked out once per project object (performance flat)', () => {
    const p = project(change('command', 'COMMAND_UPGRADE', { HotKey: 'KB_F' }));
    expect(keyboardShortcutReport(p)).toBe(keyboardShortcutReport(p));
  });
});
