/**
 * Where a technology sits on the tree is one rule (otherSettingsRules.ts technology.place) for a new technology and a game
 * one a change moves or re-links: era columns, the last row, the squares
 * the mod's changes move, prerequisite-only edits, and one error,
 * not two, for a column below 0.
 */
import { describe, expect, it } from 'vitest';
import { newProject, newTechnology, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModComponent, ModProject, TweakComponent } from '../src/core/types';
import { ITEM_RULES } from '../src/core/validate/itemRules';
import { pickEdit } from './support/lists';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Tree', 'Test');
  p.components.push(...components);
  return p;
};
const issues = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const said = (p: ModProject, id: string) => issues(p, id).map((i) => `${i.severity}:${i.field}:${i.message}`);
let n = 0;
const move = (type: string, f: (t: TweakComponent) => void): TweakComponent => {
  const t = newTweak(`Move ${++n}`);
  t.area = 'technology';
  t.row = { existing: type };
  f(t);
  return t;
};
const placed = (name: string, x: number, y: number, needs: string[] = ['TECH_AGRICULTURE']) => {
  const t = newTechnology(name, 'ERA_ANCIENT');
  t.columns = { ...t.columns, GridX: x, GridY: y };
  t.lists = { ...t.lists, Technology_PrereqTechs: pickEdit('PrereqTech', needs) };
  return t;
};

describe('one technology placement rule, new and changed', () => {
  it('is one item rule, for both modes', () => {
    expect(ITEM_RULES.filter((r) => r.areas.includes('technology') && r.columns?.includes('GridX')).map((r) => r.id)).toEqual(['technology.place']);
  });

  it('a game technology moved out of its era’s columns is told so, as a new one is', () => {
    const c = move('TECH_AGRICULTURE', (t) => (t.columns = { GridX: 12, GridY: 9 }));
    expect(said(projectOf(c), c.id).join('\n')).toMatch(/in the Ancient era but column 12; that era’s technologies use columns 0 to 2/);
    const t = placed('Late', 12, 9);
    expect(said(projectOf(t), t.id).join('\n')).toMatch(/in the Ancient era but column 12/);
  });

  it('a row below the tree is a warning on the row, for a change too', () => {
    const c = move('TECH_POTTERY', (t) => (t.columns = { GridX: 1, GridY: 40 }));
    const row = issues(projectOf(c), c.id).filter((i) => /below the last row the tech tree shows/.test(i.message));
    expect(row.map((i) => [i.severity, i.field])).toEqual([['warning', 'GridY']]);
  });

  it('a column below 0 gets the box’s error only: no backwards line on top', () => {
    const c = move('TECH_POTTERY', (t) => (t.columns = { GridX: -3, GridY: 2 }));
    const out = said(projectOf(c), c.id);
    expect(out.filter((s) => s.startsWith('error:GridX'))).toHaveLength(1);
    expect(out.join('\n')).not.toMatch(/backwards/);
    const t = placed('Below', -3, 2);
    expect(said(projectOf(t), t.id).filter((s) => /GridX/.test(s))).toHaveLength(1);
  });

  it('reads the squares as the mod leaves them: a square a change empties is free, the one it fills is taken', () => {
    const away = move('TECH_POTTERY', (t) => (t.columns = { GridX: 1, GridY: 2 }));
    const onOld = placed('Old square', 1, 1);
    const onNew = placed('New square', 1, 2);
    const p = projectOf(away, onOld, onNew);
    expect(said(p, onOld.id).join('\n')).not.toMatch(/taken by/);
    expect(issues(p, onNew.id).filter((i) => /taken by Pottery/.test(i.message)).map((i) => i.field)).toEqual(['GridX']);
  });

  it('two of this mod’s technologies on one square: told once, on the later', () => {
    const a = placed('First', 1, 2);
    const b = placed('Second', 1, 2);
    const p = projectOf(a, b);
    expect(said(p, a.id).join('\n')).not.toMatch(/taken by/);
    expect(said(p, b.id).join('\n')).toMatch(/taken by “First”/);
  });

  it('a change that only edits what a game technology requires is checked too', () => {
    // Pottery (column 1) now also requires Trapping (column 2), and Sailing (column 2) requires Pottery: nothing fits.
    const c = move('TECH_POTTERY', (t) => (t.lists = { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_TRAPPING' }] } }));
    const out = issues(projectOf(c), c.id).filter((i) => /column/.test(i.message));
    expect(out.map((i) => i.field)).toEqual(['GridX']);
    expect(out[0]!.message).toMatch(/no column fits it\. It requires Trapping \(column 2\) and Sailing \(column 2\) requires it/);
  });

  it('a technology of this mod that requires a new one left of it is told on the new one', () => {
    const early = placed('Early', 3, 3);
    const p = projectOf(early);
    const later = placed('Later', 2, 3, [componentTypeName('technology', early, normalizeTypePrefix(p.properties.typePrefix))]);
    p.components.push(later);
    const onEarly = issues(p, early.id).filter((i) => /“Later” is in column 2, not to the right of this one \(column 3\), though it requires this one/.test(i.message));
    expect(onEarly.map((i) => i.field)).toEqual(['GridX']);
  });

  it('in a loop of prerequisites nothing is said of columns: the loop is the error', () => {
    // Writing now requires Philosophy, which already needs Writing.
    const c = move('TECH_WRITING', (t) => (t.lists = { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_PHILOSOPHY' }] } }));
    const all = issues(projectOf(c), c.id);
    expect(all.filter((i) => /no column fits|draws the line|draws their lines/.test(i.message))).toEqual([]);
    expect(all.some((i) => i.severity === 'error' && /closes a loop/.test(i.message))).toBe(true);
  });

  it('a move that puts several technologies that require it on the wrong side: one message naming them all', () => {
    // Pottery moved to column 2: Sailing, Calendar and Writing (column 2) require it.
    const c = move('TECH_POTTERY', (t) => (t.columns = { GridX: 2 }));
    const lines = issues(projectOf(c), c.id).filter((i) => /draws (the line|their lines) backwards/.test(i.message));
    expect(lines.map((i) => i.field)).toEqual(['GridX']);
    expect(lines[0]!.message).toMatch(/^“Move \d+”: (Sailing|Calendar|Writing), (Sailing|Calendar|Writing) and (Sailing|Calendar|Writing) require this one, but are in column 2, not to the right of this one \(column 2\), so the tree draws their lines backwards\. Move this technology to a column before 2\.$/);
  });

  it('a game technology a new one “Leads to” is told at “Leads to”', () => {
    const t = placed('Lone', 3, 7, []);
    t.ext.leadsTo = ['TECH_POTTERY'];
    expect(issues(projectOf(t), t.id).some((i) => i.field === 'ext.leadsTo' && /Pottery is in column 1, not to the right of this one \(column 3\)/.test(i.message))).toBe(true);
  });
});
