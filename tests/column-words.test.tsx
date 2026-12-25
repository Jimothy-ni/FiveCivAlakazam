// @vitest-environment jsdom
/**
 * The one word source per column:
 * limits the game's own values pass in both modes (a cost of -1
 * is the game's "cannot be built"), a warning for a cost of 0, a column said once
 * when a typed box and an extra setting both set it, an older Yes/No text-key
 * value warned about, and a warning when a mod sets something the game never uses.
 */
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { newBuilding, newProject, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { loadProject } from '../src/core/migrate';
import { columnWords, type ColumnNumberSpec } from '../src/core/schema/tableFields';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { boxName, click, mountApp } from './support/renderer';
import { asFormat9 } from './support/format9';

function projectWith(...components: ModComponent[]): ModProject {
  const p = newProject('Words', 'T');
  p.components.push(...components);
  return p;
}
const issues = (c: ModComponent, ...others: ModComponent[]) => validateProject(projectWith(c, ...others)).filter((i) => i.componentId === c.id);
const change = (target: TweakTarget, targetType: string, changes: TweakComponent['columns']): TweakComponent => ({ ...newTweak('Change'), area: target, row: { existing: targetType }, columns: changes });
const details = (p: ModProject) => generateMod(p).explain.flatMap((e) => e.details);

describe('a cost of -1 or 0, as the game uses them', () => {
  it('-1 ("cannot be built") is allowed on a new unit or building and on a change to the game\'s', () => {
    const unit = { ...newUnit('Never built'), columns: { Cost: -1 }, row: { new: 'UNIT_WARRIOR' } };
    const building = { ...newBuilding('Never built'), columns: { Cost: -1 }, row: { new: 'BUILDING_MONUMENT' } };
    expect(issues(unit).filter((i) => i.field === 'Cost')).toEqual([]);
    expect(issues(building).filter((i) => i.field === 'Cost')).toEqual([]);
    expect(issues(change('unit', 'UNIT_WARRIOR', { Cost: -1 })).filter((i) => i.field === 'Cost')).toEqual([]);
    expect(issues(change('building', 'BUILDING_MONUMENT', { Cost: -1 })).filter((i) => i.field === 'Cost')).toEqual([]);
    expect((columnWords('Units', 'Cost')!.spec as ColumnNumberSpec).min).toBe(-1);
  });

  it('below -1 is refused in both modes, and 0 warns that it costs 1 Production', () => {
    const unit = { ...newUnit('Odd'), columns: { Cost: -2 }, row: { new: 'UNIT_WARRIOR' } };
    expect(issues(unit).find((i) => i.field === 'Cost')?.severity).toBe('error');
    expect(issues(change('unit', 'UNIT_WARRIOR', { Cost: -2 })).find((i) => i.field === 'Cost')?.severity).toBe('error');
    const free = { ...newUnit('Free'), columns: { Cost: 0 }, row: { new: 'UNIT_WARRIOR' } };
    expect(issues(free).filter((i) => i.field === 'Cost').map((i) => [i.severity, /1 Production/.test(i.message)])).toEqual([['warning', true]]);
    expect(issues(change('building', 'BUILDING_MONUMENT', { Cost: 0 })).filter((i) => i.field === 'Cost').map((i) => i.severity)).toEqual(['warning']);
  });

  it("a change's cost box keeps -1 as typed (no clamping to 1)", async () => {
    const saves: ModProject[] = [];
    const t = { ...change('unit', 'UNIT_WARRIOR', {}), name: 'Cost probe' };
    const c = await mountApp(projectWith(t), { saveProject: (_d, p) => (saves.push(structuredClone(p)), Promise.resolve()) });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Cost probe'))!);
    const names = Array.from(c.querySelectorAll('.rj-field .rj-name')).map((n) => boxName(n.closest('.rj-field')!));
    expect(names, 'the stat boxes').toContain('Production cost');
    const box = Array.from(c.querySelectorAll('.rj-field'))
      .find((f) => boxName(f) === 'Production cost')!
      .querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, '-1');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      box.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      box.dispatchEvent(new FocusEvent('blur'));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1200));
    });
    expect((saves.at(-1)!.components[0] as TweakComponent).columns.Cost).toBe(-1);
  });
});

describe('a column a format-8 typed box and an extra setting both set', () => {
  it('is one column since format 9: the value format 8 wrote (the extra setting), said once, with nothing set twice to warn about', () => {
    const v8 = { formatVersion: 8, properties: { name: 'M' }, components: [{ ...asFormat9(newUnit('Twice')), changes: undefined, cloneFromUnit: 'UNIT_WARRIOR', combat: 20, extraColumns: { Combat: 30 } }], assets: [] };
    const changed: string[] = [];
    const unit = loadProject(JSON.parse(JSON.stringify(v8)), [], changed).components[0]!;
    expect(unit.columns).toEqual({ Combat: 30 });
    expect(changed).toEqual(['“Twice”: “Combat strength” (Combat) is 30, the value the game got (its box also held 20)']);
    const lines = details(projectWith(unit)).filter((d) => d.includes('Combat strength'));
    expect(lines.join(' ')).toContain('Combat strength 8 → 30');
    expect(lines.join(' ')).not.toContain('→ 20');
    expect(issues(unit).filter((i) => i.field === 'Combat')).toEqual([]);
  });
});

describe('a text key', () => {
  it('an older Yes/No in "We love the King day" warns, and the preview shows a key as a key', () => {
    const old = change('policy', 'POLICY_LIBERTY', { WeLoveTheKing: true });
    expect(issues(old).find((i) => i.field === 'WeLoveTheKing')?.severity).toBe('warning');
    const keyed = change('policy', 'POLICY_LIBERTY', { WeLoveTheKing: 'TXT_KEY_MY_KING' });
    expect(issues(keyed).filter((i) => i.field === 'WeLoveTheKing')).toEqual([]);
    expect(details(projectWith(keyed)).join(' ')).toContain('TXT_KEY_MY_KING');
  });
});

describe('settings the game never uses', () => {
  it('a column or a list marked as doing nothing gives a warning that leads to it', () => {
    const nuke = change('building', 'BUILDING_MONUMENT', { NukeImmune: 1 });
    expect(issues(nuke).filter((i) => i.field === 'NukeImmune').map((i) => [i.severity, /does nothing in the game/.test(i.message)])).toEqual([['warning', true]]);
    const free = change('policy', 'POLICY_LIBERTY', {});
    free.lists = { Policy_FreeItems: { added: [{ ItemType: 'NONE', Count: 1 } as never] } };
    const listed = issues(free).filter((i) => i.field === 'Policy_FreeItems' && /does nothing in the game/.test(i.message));
    expect(listed.map((i) => i.severity)).toContain('warning');
  });
});

describe('a leader-promotion unit', () => {
  it('its experience is an amount, a number box from 0', () => {
    const w = columnWords('Units', 'LeaderExperience')!;
    expect([w.box, (w.spec as ColumnNumberSpec).min]).toEqual(['number', 0]);
    expect(w.spec.hint).toMatch(/only with a promotion it gives/);
  });
});
