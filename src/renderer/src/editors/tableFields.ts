/**
 * Rendering of the friendly, grouped column fields every table-backed editor
 * shows. The data (labels, hints, groups, goal tabs) lives in core, one file per
 * table: src/core/schema/tableFields/. This file turns it into tabs:
 * {@link withGoalTabs} merges an editor's own tabs with its table's goal tabs.
 */

import { createElement, type ReactNode } from 'react';
import type { ColumnGroup, ExtraColumns, TableFields } from '../../../core/schema/tableFields';
import { TABLE_FIELDS, columnGroupColumns, columnLabel, ownBoxColumns } from '../../../core/schema/tableFields';
import { MANAGED_COLUMNS } from '../../../core/schema/managedColumns';
import { TAB_NAMES } from '../../../core/vocabulary';
import { ChangeListEditor, ColumnGroupSection } from './shared';
import { LazyDisclosure } from '../ui';
import type { TabSpec } from '../ui';
import type { BaseValues } from '../../../core/schema/baseRows';

export { TABLE_FIELDS };

/** The id of the last tab, which holds every group with no goal tab. */
export const MORE_TAB_ID = 'more-settings';

interface GoalTabOptions {
  /** Columns shown elsewhere in the editor, so never offered twice. */
  exclude?: Iterable<string> | undefined;
  /**
   * Offer the columns the app writes itself for a new row (MANAGED_COLUMNS).
   * Only a tweak, which edits a game row in place, sets those.
   */
  keepManaged?: boolean | undefined;
  /**
   * The editor of a new item whose own row's columns have boxes of its own: those columns (the one
   * list, ownBoxColumns) are its controls wherever it places them, never "a setting with no box".
   */
  ownBoxes?: boolean | undefined;
  /** Groups added in front of the table's own (a tweak's featured columns), placed by their `tab` like the table's. */
  extra?: ColumnGroup[] | undefined;
  /** The label of the last tab; "More settings" when not given. */
  moreLabel?: string | undefined;
  /** The row the item is based on (see useBaseRow): every blank box says "Keep (N)" from it. Undefined on a row based on nothing (a technology). */
  base?: BaseValues | undefined;
  /**
   * Goal tabs whose groups go to "More settings" instead, and which are not
   * shown. A change to the game (the tweak editor) passes the table's "Text
   * and art" tab: it has no text or icon boxes of its own there (its name and
   * description are on Basics), so the art columns left are rare.
   */
  intoMore?: Iterable<string> | undefined;
  /**
   * Groups (by id) shown before the hand-written content of the tab they are
   * merged into, not after it: the promotion's Strength boxes above its
   * child-row folds on the Combat tab.
   */
  groupsFirst?: Iterable<string> | undefined;
  /**
   * More content inside a group's fold, after its boxes, by group id: the lists the placement puts in that fold
   * (an era's music lists in "Music and look"), with the keys "Go to" finds them by.
   */
  inGroups?: Record<string, { fields: string[]; render: () => ReactNode }> | undefined;
  /**
   * The game row a change edits: a group not offered on it (`ColumnGroup.notForRows`) is drawn as its reason (with Remove
   * for a value set by hand), without the content `inGroups` adds to it; with `hiddenWhenEmpty`, only while it holds one.
   */
  row?: string | undefined;
}

/**
 * The goal tab a group sits in: the tab it names when the table lists it, or
 * when the editor has a hand-written tab of that id (a change to a terrain or a
 * build action, whose tables list no tabs); else "More settings".
 */
function tabOf(fields: TableFields | undefined, group: ColumnGroup, ownTabs?: ReadonlySet<string>): string {
  if (!group.tab || group.tab === 'more') return MORE_TAB_ID;
  return fields?.tabs?.some((t) => t.id === group.tab) || ownTabs?.has(group.tab) ? group.tab : MORE_TAB_ID;
}

/**
 * The table's fields with the tabs in `intoMore` taken out, and a function
 * moving a group of one of them to "More settings": the table's own tab of
 * that name when it lists one (technologies and eras do), else the last tab.
 */
function withoutTabs(fields: TableFields | undefined, intoMore: Iterable<string> | undefined): { fields: TableFields | undefined; retab: (g: ColumnGroup) => ColumnGroup } {
  const drop = new Set(intoMore ?? []);
  if (!fields || drop.size === 0) return { fields, retab: (g) => g };
  const moreId = fields.tabs?.find((t) => t.label === TAB_NAMES.more && !drop.has(t.id))?.id;
  return {
    fields: { ...fields, tabs: fields.tabs?.filter((t) => !drop.has(t.id)) },
    retab: (g) => (g.tab && drop.has(g.tab) ? { ...g, tab: moreId } : g),
  };
}

/** The groups of a table as an editor shows them: managed and excluded columns out, empty groups dropped. */
function shownGroups(table: string, value: ExtraColumns | undefined, opts: GoalTabOptions): ColumnGroup[] {
  const exclude = new Set(opts.exclude ?? []);
  const managed = opts.keepManaged ? undefined : MANAGED_COLUMNS[table];
  // A managed column already holding a value (an older project) stays shown, so the error about it can be fixed here.
  const shown = (column: string) => !exclude.has(column) && !(managed?.has(column) && value?.[column] === undefined);
  const keep = <T extends { column: string }>(specs: T[] | undefined, extra: boolean) => specs?.filter((s) => (extra ? !exclude.has(s.column) : shown(s.column)));
  // The caller's own groups (a change's boxes for a game row: a civilization's colours) are offered on purpose, managed or not.
  const extra = new Set(opts.extra ?? []);
  return [...(opts.extra ?? []), ...(TABLE_FIELDS[table]?.groups ?? [])]
    .map((g) => ({ ...g, numbers: keep(g.numbers, extra.has(g)), selects: keep(g.selects, extra.has(g)), texts: keep(g.texts, extra.has(g)), flags: keep(g.flags, extra.has(g)) }))
    .filter((g) => columnGroupColumns([g]).length > 0);
}

/** How many of a group's columns the record sets. */
function setCount(group: ColumnGroup, value: ExtraColumns | undefined): number {
  return columnGroupColumns([group]).filter((c) => value?.[c] !== undefined && value[c] !== '').length;
}

/** One fold per group; `data-fields` lets a problem's "Go to" find and open the group that holds a column. */
function groupFolds(
  table: string,
  groups: ColumnGroup[],
  value: ExtraColumns | undefined,
  onChange: (v: ExtraColumns) => void,
  base?: BaseValues | undefined,
  inGroups?: GoalTabOptions['inGroups'],
  row?: string
): ReactNode[] {
  return groups.flatMap((group) => {
    const count = setCount(group, value);
    const fold = group.fold ?? 'whenSet';
    // Not offered on this row: no fold at all unless a hand edit set it (then its reason and Remove only).
    const notHere = !!row && !!group.notForRows?.rows.includes(row);
    if (notHere && count === 0 && group.notForRows?.hiddenWhenEmpty) return [];
    const more = notHere ? undefined : inGroups?.[group.id];
    return createElement(
      'div',
      { key: group.id, 'data-fields': [...columnGroupColumns([group]), ...(more?.fields ?? [])].join(' ') },
      createElement(LazyDisclosure, {
        summary: group.label,
        rememberKey: `${table}:${group.id}`,
        count,
        defaultOpen: fold === 'open' || (fold === 'whenSet' && count > 0),
        children: () => (more ? createElement('div', { className: 'rj-form' }, createElement(ColumnGroupSection, { group, value, onChange, base }), more.render()) : createElement(ColumnGroupSection, { group, value, onChange, base })),
      })
    );
  });
}

/**
 * Every editor's tab list: its own tabs merged with the table's goal tabs, in
 * `TableFields.tabs` order. A hand-written tab whose id is a goal tab takes the
 * goal tab's label and gets that tab's groups appended (and their columns added to its `fields`, so problem
 * markers and "Go to" reach them); a goal tab with no hand-written twin is a
 * list of folded groups. Groups with no tab go to a last "More settings" tab,
 * which is left out when it would be empty. Columns the record holds that no box
 * shows are listed first in "More settings", so the problem about each can be
 * fixed where "Go to" lands.
 */
export function withGoalTabs(
  table: string,
  own: TabSpec[],
  value: ExtraColumns | undefined,
  onChange: (v: ExtraColumns) => void,
  opts: GoalTabOptions = {}
): TabSpec[] {
  const { fields, retab } = withoutTabs(TABLE_FIELDS[table], opts.intoMore);
  const groups = shownGroups(table, value, opts).map(retab);
  const exclude = new Set(opts.exclude ?? []);
  const boxed = new Set([...columnGroupColumns(groups), ...exclude]);
  // Columns the record holds that no box here (or elsewhere in the editor) shows: a
  // column of another table, one the editor sets with its own control, one the app
  // writes itself, or a misspelt one.
  // A new item's own boxes (ownBoxColumns) are the editor's own controls, wherever it places them.
  const ownBoxes = new Set(opts.ownBoxes ? ownBoxColumns(table) : []);
  const leftovers = Object.keys(value ?? {}).filter((k) => !boxed.has(k) && !ownBoxes.has(k));
  const ownTabs = new Set(own.map((t) => t.id));
  const groupsIn = (id: string) => groups.filter((g) => tabOf(fields, g, ownTabs) === id);
  const first = new Set(opts.groupsFirst ?? []);

  const merged = (id: string, label: string, base: TabSpec | undefined): TabSpec | null => {
    const mine = groupsIn(id);
    if (!base && mine.length === 0) return null;
    const columns = [...columnGroupColumns(mine), ...mine.flatMap((g) => opts.inGroups?.[g.id]?.fields ?? [])];
    if (!base) {
      return { id, label, fields: columns, render: () => createElement('div', { className: 'fc-groups' }, groupFolds(table, mine, value, onChange, opts.base, opts.inGroups, opts.row)) };
    }
    // The table's tab list names the tab, so its words are in one place.
    if (mine.length === 0) return { ...base, label };
    const before = mine.filter((g) => first.has(g.id));
    const after = mine.filter((g) => !first.has(g.id));
    const folds = (gs: ColumnGroup[], key: string) => gs.length > 0 && createElement('div', { key, className: 'fc-groups' }, groupFolds(table, gs, value, onChange, opts.base, opts.inGroups, opts.row));
    return {
      ...base,
      label,
      fields: [...(base.fields ?? []), ...columns],
      render: () => createElement('div', { className: 'rj-form' }, folds(before, 'before'), createElement('div', { key: 'own', className: 'rj-form' }, base.render()), folds(after, 'after')),
    };
  };

  const out: TabSpec[] = [];
  const used = new Set<string>();
  for (const goal of fields?.tabs ?? []) {
    if (goal.id === MORE_TAB_ID || goal.id === 'more') continue;
    const base = own.find((t) => t.id === goal.id);
    const tab = merged(goal.id, goal.label, base);
    if (tab) out.push(tab);
    used.add(goal.id);
  }
  // Hand-written tabs the table does not list keep their own order, after the listed ones, with the groups that name them.
  for (const t of own) if (!used.has(t.id)) out.push(merged(t.id, t.label, t) ?? t);

  const more = groupsIn(MORE_TAB_ID);
  if (more.length > 0 || leftovers.length > 0) {
    out.push({
      id: MORE_TAB_ID,
      label: opts.moreLabel ?? TAB_NAMES.more,
      fields: [...leftovers, ...columnGroupColumns(more), ...more.flatMap((g) => opts.inGroups?.[g.id]?.fields ?? [])],
      render: () =>
        createElement(
          'div',
          { className: 'fc-groups' },
          leftovers.length > 0 &&
            createElement(
              'div',
              { key: 'leftovers', className: 'rj-notice rj-warn' },
              createElement(
                'p',
                { className: 'rj-words' },
                'These settings are in the project file but have no box in this editor: they belong somewhere else, are set by a box of their own, or are misspelt. Correct the value or remove the setting.'
              ),
              createElement(ChangeListEditor, {
                changes: value ?? {},
                onChange,
                exclude: new Set(Object.keys(value ?? {}).filter((k) => !leftovers.includes(k))),
                adderGroups: [],
                adderLabel: '',
                // In its words, as its problem names it.
                labelOf: (col: string) => columnLabel(table, col),
              })
            ),
          groupFolds(table, more, value, onChange, opts.base, opts.inGroups, opts.row)
        ),
    });
  }
  return out;
}
