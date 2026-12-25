/**
 * Child-table controls the cloned-kind editors share: a tick list over one key
 * column (a promotion's unit types, a difficulty's ancient ruin rewards), and
 * "How much the AI wants it" as rows (a policy's). Plain lists of rows are the
 * one list field (../shared/ListField.tsx).
 */

import type { ReactNode } from 'react';
import type { ModComponent } from '../../../../core/types';
import { childTableSpec } from '../../../../core/schema/childTables';
import { editPicking, keepingOtherColumns, pickedEnds } from '../../../../core/schema/childTables/present';
import { WORDS } from '../../../../core/vocabulary';
import { Checkbox, choiceKeys, Field, TickGrid } from '../../ui';
import { useChecklistSearch, FlavorsEditor, flavourRangeNote, useItemView, useOwnChoiceOptions, withChildEdit } from '../shared';

type ChildRows = NonNullable<ModComponent['lists']>;

/**
 * A tick box per option of a one-key table: ticked are the rows it keeps, less
 * removed ones, plus added ones. A tick writes only the difference from those.
 */
export function ChildChecklist({
  component,
  table,
  options,
  baseType,
  onChildRows,
  label,
  hint,
  searchWords = 'choices',
  after,
}: {
  component: ModComponent;
  table: string;
  options: { value: string; label: string }[];
  baseType: string | null | undefined;
  onChildRows: (childRows: ChildRows | undefined) => void;
  label: string;
  hint: string;
  /** What its search box looks through ("unit types"). */
  searchWords?: string | undefined;
  /** Notes under the ticks. */
  after?: ReactNode;
}) {
  const spec = childTableSpec(table);
  // The rows it keeps, as it copies them (its base with this mod's changes to it): the item's one view.
  const view = useItemView(component);
  const kept = baseType ? view.keptRows(table) : [];
  const edit = component.lists?.[table];
  const current = spec ? pickedEnds(spec, edit, kept) : [];
  const set = (value: string, on: boolean) => spec && onChildRows(withChildEdit(component.lists, table, editPicking(spec, edit, kept, value, on)));
  // This mod's own items the list's picker offers (a difficulty level's rewards offer this mod's rewards), then any value it holds that neither has (an item of this mod since deleted), so it can be taken off.
  const own = useOwnChoiceOptions(spec?.columns[0]?.ref);
  const known = [...options, ...own.filter((o) => !options.some((x) => x.value === o.value))];
  const shown = [...known, ...current.filter((v) => !known.some((o) => o.value === v)).map((v) => ({ value: v, label: `Unknown: ${v}` }))];
  const search = useChecklistSearch(shown, current, set, searchWords, label);
  if (!spec) return null;
  const keys = choiceKeys(shown.map((o) => o.value));
  return (
    <Field compound label={label} fieldKey={table} hint={`${hint} (Modders: ${table})`}>
      {search.box}
      {search.results ?? (
        <TickGrid>
          {shown.map((o, i) => (
            <Checkbox key={keys[i]} label={o.label} checked={current.includes(o.value)} onChange={(on) => set(o.value, on)} />
          ))}
        </TickGrid>
      )}
      {after}
    </Field>
  );
}

/**
 * "How much the AI wants it" as rows of a *_Flavors table (Technology_Flavors,
 * Policy_Flavors): the base's values show as Keep (N); a value set here is an
 * added row, which replaces the base's.
 */
export function FlavourRows({
  component,
  table,
  baseType,
  onChildRows,
  things,
  hint,
}: {
  component: ModComponent;
  table: string;
  baseType?: string | null | undefined;
  onChildRows: (childRows: ChildRows | undefined) => void;
  /** "technologies", "policies": for the line saying what values are usual. */
  things: string;
  hint: string;
}) {
  const edit = component.lists?.[table];
  const value: Record<string, number> = {};
  for (const r of edit?.added ?? []) value[String(r.FlavorType)] = Number(r.Flavor);
  const base: Record<string, number> = {};
  // As it copies them (its base with this mod's changes to it): the item's one view.
  const view = useItemView(component);
  for (const r of baseType ? view.keptRows(table) : []) base[String(r.FlavorType)] = Number(r.Flavor);
  const typical = flavourRangeNote(table, things);
  return (
    <Field compound label={WORDS.aiWants} fieldKey={table} hint={`${hint} (Modders: ${table})`}>
      <FlavorsEditor
        value={value}
        base={Object.keys(base).length ? base : undefined}
        typical={typical}
        onChange={(next) => {
          const rows = Object.entries(next)
            .filter((e): e is [string, number] => e[1] !== undefined)
            .map(([FlavorType, Flavor]) => ({ FlavorType, Flavor }));
          const added = keepingOtherColumns(childTableSpec(table)!, edit?.added, rows);
          onChildRows(withChildEdit(component.lists, table, { ...(added.length ? { added } : {}), ...(edit?.removed?.length ? { removed: edit.removed } : {}) }));
        }}
      />
    </Field>
  );
}

/**
 * One control that edits several columns: a `data-field` wrapper per column
 * around it, so a problem about any of them leads to this control ("Go to").
 */
export function ColumnAnchors({ columns, children }: { columns: readonly string[]; children: ReactNode }) {
  return columns.reduceRight<ReactNode>((inner, c) => <div data-field={c}>{inner}</div>, children);
}
