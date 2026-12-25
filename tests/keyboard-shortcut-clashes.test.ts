/**
 * Keyboard shortcuts and the rules the game sets after loading: what can
 * be live together modelled from the game's code (Sleep and Fortify never, builds of two civilizations never, a domain
 * where the code says one), "may" where 5CAM cannot tell, no warning for the game's own sharing or a key left as the
 * game has it; unknown key names refused; the slip with no first key; a Great General's promotion never pressed; a
 * large tie said as "one of these"; two actions of one name told apart; a copy of the Worker gets a new build; the
 * PostDefines words.
 */
import { describe, expect, it } from 'vitest';
import { newImprovement, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { keyboardShortcutReport, MAY } from '../src/core/keyboardShortcuts';
import { validateProject } from '../src/core/validate';
import { columnWords } from '../src/core/schema/tableFields';
import { POST_DEFINE_BY_NAME } from '../src/core/schema/postDefines';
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
const mineOf = (p: ModProject, id: string, slot: 0 | 1 = 0) => keyboardShortcutReport(p).mine.find((m) => m.owner.componentId === id && m.slot === slot);
const clashOf = (p: ModProject, id: string, slot: 0 | 1 = 0) => keyboardShortcutReport(p).clashes.find((c) => c.owner.componentId === id && c.slot === slot);
const rivals = (p: ModProject, id: string, slot: 0 | 1 = 0) => mineOf(p, id, slot)?.clash?.rivals.map((r) => `${r.action.words}: ${r.together}`) ?? [];

describe('what can be live together, from the game’s code', () => {
  it('Sleep and Fortify are never one unit’s (CvUnit.cpp 3777-3794)', () => {
    const sleep = change('unitAction', 'MISSION_SLEEP', { HotKeyPriority: 2 });
    expect(rivals(project(sleep), sleep.id).some((r) => /Fortify/.test(r))).toBe(false);
  });

  it('a key left as the game has it is not the mod’s; the game’s own sharing is listed but not warned about', () => {
    const same = change('unitAction', 'MISSION_FORTIFY', { HotKeyPriority: 0 });
    expect(keyboardShortcutReport(project(same)).mine).toEqual([]);
    expect(validateProject(project(same)).filter((i) => /also the key of/.test(i.message))).toEqual([]);
    // A new priority on Fortify's F: Wake and Garrison already share F in the game, so no warning, but the summary says it.
    const prio = change('unitAction', 'MISSION_FORTIFY', { HotKeyPriority: 1 });
    const p = project(prio);
    expect(mineOf(p, prio.id)!.clash!.rivals.every((r) => r.inGame)).toBe(true);
    expect(clashOf(p, prio.id)).toBeUndefined();
    expect(validateProject(p).filter((i) => i.componentId === prio.id && /also the key of/.test(i.message))).toEqual([]);
  });

  it('says “may” where it cannot tell, and names a unit only where both are its game’s gates', () => {
    const up = change('command', 'COMMAND_UPGRADE', { HotKey: 'KB_F' });
    const r = rivals(project(up), up.id);
    expect(r).toContain(`the worker action “Fishing Boats”: ${MAY}`);
    expect(r.join(' ')).not.toMatch(/Work Boat can do too/);
    const road = change('build', 'BUILD_ROAD', { HotKey: 'KB_I' });
    expect(rivals(project(road), road.id)).toContain('the worker action “Farm”: a Worker can do too');
  });

  it('builds for two different civilizations never meet (CvPlayer.cpp 8418-8427)', () => {
    const kasbah = change('build', 'BUILD_KASBAH', { HotKey: 'KB_Z' });
    const r = rivals(project(kasbah), kasbah.id).join(' ');
    expect(r).not.toMatch(/Chateau|Feitoria/);
  });

  it('a build of a sea unit and an air action never meet; a land unit’s embarking and a sea build neither', () => {
    const boats = change('build', 'BUILD_FISHING_BOATS', { HotKey: 'KB_I' });
    expect(rivals(project(boats), boats.id).join(' ')).not.toMatch(/Air patrol/);
    const embark = change('unitAction', 'MISSION_EMBARK', { HotKey: 'KB_O' });
    const r = rivals(project(embark), embark.id).join(' ');
    expect(r).not.toMatch(/Offshore Platform/);
    expect(r).toMatch(/the worker action “Oil Well”: a unit may also be able to do/);
  });
});

describe('key names the game does not know', () => {
  it('are refused on the key box, on a change and on a new promotion', () => {
    const c = change('command', 'COMMAND_UPGRADE', { HotKey: 'KB_FOO', HotKeyAlt: 'kb_f' });
    const issues = validateProject(project(c)).filter((i) => i.componentId === c.id && i.severity === 'error');
    expect(issues.map((i) => i.field).sort()).toEqual(['HotKey', 'HotKeyAlt']);
    expect(issues[0]!.message).toMatch(/the game does not know, so it is no key at all/);
    const pr = newPromotion('P');
    pr.row = { new: 'PROMOTION_SHOCK_1' };
    pr.columns = { HotKey: 'KB_NOPE' };
    expect(validateProject(project(pr)).find((i) => i.componentId === pr.id && i.field === 'HotKey')).toMatchObject({ severity: 'error' });
    expect(columnWords('Commands', 'HotKey')!.spec).toMatchObject({ choices: { onlyThese: true } });
  });
});

describe('the slip reads the first key’s priority column, even with no first key (CvInfos.cpp 498)', () => {
  it('a promotion with only a second key passes on its first priority', () => {
    const pr = newPromotion('Alt Only');
    pr.row = { new: 'PROMOTION_SHOCK_1' };
    pr.columns = { HotKeyAlt: 'KB_J', HotKeyPriorityAlt: 1, HotKeyPriority: 5, OrderPriority: 300 };
    const sleep = change('unitAction', 'MISSION_SLEEP', { HotKey: 'KB_J', HotKeyPriority: 3 });
    const c = clashOf(project(pr, sleep), pr.id, 1)!;
    expect(c.winnerWords).toMatch(/the promotion “Alt Only” wins/);
    expect(c.slipWords).toMatch(/the promotion “Alt Only” wins where the unit action “Sleep” would/);
  });
});

describe('the PostDefines words', () => {
  it('the coast and the ocean of every new map', () => {
    for (const n of ['SHALLOW_WATER_TERRAIN', 'DEEP_WATER_TERRAIN']) expect(POST_DEFINE_BY_NAME.get(n)!.hint, n).toMatch(/the (coast|ocean) of every new map/);
    expect(columnWords('PostDefines', 'Key')!.spec.hint).toMatch(/another mod loaded after this one .* wins/);
  });
});

describe('ties, names and copies', () => {
  it('a Great General’s promotion is never pressed (CvUnit.cpp 8694-8704)', () => {
    const lead = newPromotion('Lead');
    lead.row = { new: 'PROMOTION_SHOCK_1' };
    lead.columns = { HotKey: 'KB_F', Leader: 1 };
    expect(mineOf(project(lead), lead.id)!.clash).toBeUndefined();
  });

  it('a tie of more than five places is said as “one of these N”', () => {
    const missions = ['MISSION_ALERT', 'MISSION_HEAL', 'MISSION_GARRISON', 'MISSION_SKIP', 'MISSION_FOUND', 'MISSION_RANGE_ATTACK', 'MISSION_SET_UP_FOR_RANGED_ATTACK'];
    const cs = missions.map((m) => change('unitAction', m, { HotKey: 'KB_K', AltDown: 1, CtrlDown: 1, HotKeyPriority: 0, OrderPriority: 7 }));
    const c = clashOf(project(...cs), cs[0]!.id)!;
    expect(c.winnerWords).toMatch(/one of these 7 wins: the unit action “Alert”, .*does not fix which comes first/);
  });

  it('two actions of one name read differently, in the winner too', () => {
    const action = change('unitAction', 'MISSION_EMBARK', { HotKey: 'KB_K', HotKeyPriority: 2 });
    const c = mineOf(project(action), action.id)!.clash!;
    expect(c.rivals.map((r) => r.action.words)).toContain('the unit order “Embark”');
    expect(c.winnerWords).toMatch(/the unit action “Embark” wins/);
  });

  it('a copy of the Worker gets a new improvement the Worker builds, as the game does', () => {
    const sw = newUnit('Super Worker');
    sw.row = { new: 'UNIT_WORKER' };
    const quarry = change('build', 'BUILD_QUARRY', { HotKey: 'KB_Y' });
    const mill = newImprovement('Mill');
    mill.ext.buildKeys = { HotKey: 'KB_Y' };
    for (const p of [project(sw, mill, quarry), project(mill, sw, quarry)]) {
      expect(rivals(p, mill.id)).toContain('the worker action “Quarry”: a Worker can do too');
    }
  });
});

describe('independent projects and large ties', () => {
  it('does not carry Worker assignments from a previous project with the same build name', () => {
    const mill = newImprovement('Water Mill');
    mill.ext.buildKeys = { HotKey: 'KB_I' };
    expect(rivals(project(mill), mill.id).join(' ')).toContain('Farm');
    const sea = newImprovement('Water Mill');
    sea.ext.builderUnits = ['UNIT_WORKBOAT'];
    sea.ext.buildKeys = { HotKey: 'KB_I' };
    expect(rivals(project(sea), sea.id).join(' ')).not.toContain('Farm');
  });

  it('uses the actual civilization locks after another change opens an improvement to everyone', () => {
    const kasbah = change('build', 'BUILD_KASBAH', { HotKey: 'KB_Z' });
    const unlock = change('improvement', 'IMPROVEMENT_KASBAH', { SpecificCivRequired: 0 });
    expect(rivals(project(kasbah, unlock), kasbah.id).join(' ')).toMatch(/Chateau/);
  });

  it('considers both orders when a second key changes the priority in a tie', () => {
    const a = change('unitAction', 'MISSION_ALERT', { HotKeyAlt: 'KB_K', CtrlDownAlt: 1, HotKeyPriorityAlt: 3, HotKeyPriority: 0, OrderPriority: 300 });
    const b = change('unitAction', 'MISSION_HEAL', { HotKey: 'KB_K', CtrlDown: 1, HotKeyPriority: 1, OrderPriority: 300 });
    const clash = clashOf(project(a, b), a.id, 1)!;
    expect(clash.winnerWords).toMatch(/Alert.*Heal|Heal.*Alert/);
    expect(clash.slipWords).toMatch(/first key’s priority/);
  });

  it('honours button order even when six other buttons tie for a later place', () => {
    const missions = ['MISSION_ALERT', 'MISSION_HEAL', 'MISSION_GARRISON', 'MISSION_SKIP', 'MISSION_FOUND', 'MISSION_RANGE_ATTACK', 'MISSION_SET_UP_FOR_RANGED_ATTACK'];
    const changes = missions.map((m, i) => change('unitAction', m, { HotKey: 'KB_K', AltDown: 1, CtrlDown: 1, HotKeyPriority: 0, OrderPriority: i ? 7 : 8 }));
    const c = clashOf(project(...changes), changes[0]!.id)!;
    expect(c.winnerWords).toBe('When all of them can be done, the unit action “Alert” wins.');
  });
});
