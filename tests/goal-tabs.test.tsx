// @vitest-environment jsdom
/**
 * Goal tabs: a table names its editor's tabs (TableFields.tabs) and each group
 * the tab it sits in; withGoalTabs merges them with an editor's hand-written
 * tabs, and groups with no tab go to a last "More settings" tab. Folds say how
 * many of their boxes are set and open when one is.
 */
import { afterEach, describe, it, expect } from 'vitest';
import React from 'react';
import { newBelief, newBuilding, newCivilization, newEra, newGameSpeed, newHandicap, newImprovement, newPolicy, newProject, newPromotion, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import type { ModComponent } from '../src/core/types';
import { TABLE_FIELDS, columnGroupColumns, type ColumnGroup, type TableFields } from '../src/core/schema/tableFields';
import { MORE_TAB_ID, withGoalTabs } from '../src/renderer/src/editors/tableFields';
import { LazyDisclosure } from '../src/renderer/src/ui';
import type { TabSpec } from '../src/renderer/src/ui';
import { buttonByText, click, mountApp, render } from './support/renderer';

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));

/** Give a table goal tabs for one test; restored afterwards. */
const saved = new Map<string, TableFields>();
function withTabs(table: string, tabs: TableFields['tabs'], groupTabs: Record<string, string>) {
  const fields = TABLE_FIELDS[table]!;
  if (!saved.has(table)) saved.set(table, fields);
  // Only the groups named get a tab, so a table's own layout (Units has goal tabs) does not leak in.
  TABLE_FIELDS[table] = { ...fields, tabs, groups: fields.groups.map((g): ColumnGroup => ({ ...g, tab: groupTabs[g.id] })) };
}
afterEach(() => {
  for (const [table, fields] of saved) TABLE_FIELDS[table] = fields;
  saved.clear();
});

const own = (id: string, label: string, fields: string[] = []): TabSpec => ({ id, label, fields, render: () => React.createElement('p', null, `${label} body`) });

/** Hand-written and goal tabs together: two to six, so that all fit in one row. */
const MAX_TABS = 6;
/** The columns of a table's groups in one of its goal tabs, or in none ('more'). */
const columnsInTab = (table: string, tab: string) => {
  const fields = TABLE_FIELDS[table]!;
  const listed = (g: { tab?: string | undefined }) => (fields.tabs?.some((t) => t.id === g.tab) ? g.tab : 'more');
  return columnGroupColumns(fields.groups.filter((g) => listed(g) === tab));
};

describe('the data', () => {
  it('every group names a tab its table lists (or none: "More settings")', () => {
    const bad: string[] = [];
    for (const [table, fields] of Object.entries(TABLE_FIELDS)) {
      const ids = new Set((fields.tabs ?? []).map((t) => t.id));
      for (const g of fields.groups) if (g.tab && g.tab !== 'more' && !ids.has(g.tab)) bad.push(`${table}.${g.id} → ${g.tab}`);
    }
    expect(bad).toEqual([]);
  });

  it('a table lists at most six tabs, each id once', () => {
    for (const [table, fields] of Object.entries(TABLE_FIELDS)) {
      const ids = (fields.tabs ?? []).map((t) => t.id);
      expect(ids.length, table).toBeLessThanOrEqual(MAX_TABS);
      expect(new Set(ids).size, table).toBe(ids.length);
    }
  });
});

describe('withGoalTabs', () => {
  it('with no goal tabs: the editor’s own tabs, then "More settings" last', () => {
    withTabs('Units', undefined, {});
    const tabs = withGoalTabs('Units', [own('basics', 'Basics'), own('text', 'Text and art')], {}, () => {});
    expect(tabs.map((t) => t.id)).toEqual(['basics', 'text', MORE_TAB_ID]);
    expect(tabs.at(-1)!.label).toBe('More settings');
    expect(tabs.at(-1)!.fields).toEqual(columnsInTab('Units', 'more'));
  });

  it('orders by the table’s tabs, merges a hand-written twin, and adds a goal tab of its own', () => {
    withTabs('Units', [{ id: 'basics', label: 'Basics' }, { id: 'fighting', label: 'Fighting' }, { id: 'text', label: 'Text and art' }], { reach: 'basics', settling: 'fighting' });
    const tabs = withGoalTabs('Units', [own('text', 'Text and art', ['texts.Help']), own('basics', 'Basics', ['name'])], {}, () => {});
    expect(tabs.map((t) => t.id)).toEqual(['basics', 'fighting', 'text', MORE_TAB_ID]);
    const combat = columnGroupColumns(TABLE_FIELDS.Units!.groups.filter((g) => g.id === 'reach'));
    expect(tabs[0]!.fields).toEqual(['name', ...combat]);
    expect(tabs[1]!.fields).toEqual(columnsInTab('Units', 'fighting'));
    expect(columnsInTab('Units', 'basics')).toEqual(combat);
    expect(tabs.at(-1)!.fields).not.toContain('Range');
  });

  it('leaves "More settings" out when every group has a tab and nothing is left over', () => {
    const all = Object.fromEntries(TABLE_FIELDS.GameSpeeds!.groups.map((g) => [g.id, 'basics']));
    withTabs('GameSpeeds', [{ id: 'basics', label: 'Basics' }], all);
    expect(withGoalTabs('GameSpeeds', [own('basics', 'Basics')], {}, () => {}).map((t) => t.id)).toEqual(['basics']);
    // A value no box shows still opens "More settings", so its problem can be fixed there.
    expect(withGoalTabs('GameSpeeds', [own('basics', 'Basics')], { NoSuchColumn: 1 }, () => {}).map((t) => t.id)).toEqual(['basics', MORE_TAB_ID]);
  });

  it('keeps excluded columns out of every tab', () => {
    const tabs = withGoalTabs('Units', [], {}, () => {}, { exclude: ['Range'] });
    expect(tabs.flatMap((t) => t.fields ?? [])).not.toContain('Range');
  });
});

describe('folds', () => {
  it('a fold with a set box says "1 set" and starts open; one with none is closed', async () => {
    const c = await render(
      React.createElement('div', null, [
        React.createElement(LazyDisclosure, { key: 'a', summary: 'Combat', count: 1, defaultOpen: true, children: () => 'inside' }),
        React.createElement(LazyDisclosure, { key: 'b', summary: 'Cargo', count: 0, defaultOpen: false, children: () => 'hidden' }),
      ])
    );
    const [a, b] = Array.from(c.querySelectorAll('details')) as HTMLDetailsElement[];
    expect(a!.querySelector('summary')!.textContent).toBe('Combat 1 set');
    expect(a!.open).toBe(true);
    expect(a!.textContent).toContain('inside');
    expect(b!.querySelector('summary')!.textContent).toBe('Cargo');
    expect(b!.open).toBe(false);
  });

  it('in an editor: the group holding a set column shows "1 set" and is open', async () => {
    const project = newProject('Folds', 'T');
    const unit = newUnit('Raider');
    unit.columns = { ...unit.columns, AirUnitCap: 3 }; // a column of a More settings group (Range sits on Basics)
    project.components.push(unit);
    const c = await mountApp(project);
    await click(buttonByText(c.querySelector('.fc-side')!, /Raider/)!);
    await click(editorTabs(c).find((t) => t.textContent?.startsWith('More settings'))!);
    const folds = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor-tabpanel details.rj-disclosure'));
    const combat = folds.find((d) => d.closest('[data-fields]')?.getAttribute('data-fields')?.split(' ').includes('AirUnitCap'))!;
    expect(combat.querySelector('summary')!.textContent).toMatch(/ 1 set$/);
    expect(combat.open).toBe(true);
    expect(combat.querySelector<HTMLInputElement>('[data-field="AirUnitCap"] input')!.value).toBe('3');
    const others = folds.filter((d) => d !== combat);
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((d) => !d.open && !/set$/.test(d.querySelector('summary')!.textContent ?? ''))).toBe(true);
  });
});

describe('no editor has more than six tabs', () => {
  const components: [string, () => ModComponent][] = [
    ['civilization', () => newCivilization('Atlantis')],
    ['unit', () => newUnit('Raider')],
    ['building', () => newBuilding('Forge')],
    ['improvement', () => newImprovement('Terrace')],
    ['resource', () => newResource('Amber')],
    ['technology', () => newTechnology('Alchemy')],
    ['era', () => newEra('Steam Age')],
    ['promotion', () => newPromotion('Sharpshooter')],
    ['policy', () => newPolicy('Guilds')],
    ['belief', () => newBelief('Harvest Rites')],
    ['game speed', () => newGameSpeed('Brisk')],
    ['difficulty', () => newHandicap('Gentle')],
    ['tweak', () => newTweak('Stronger warriors')],
  ];
  for (const [what, make] of components) {
    it(what, async () => {
      const project = newProject('Tabs', 'T');
      const comp = make();
      project.components.push(comp);
      const c = await mountApp(project);
      await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(comp.name))!);
      const n = editorTabs(c).length;
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(MAX_TABS);
    });
  }
});
