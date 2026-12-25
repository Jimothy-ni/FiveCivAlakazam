/**
 * Whether another item of this mod picks one of its items in a picker that
 * offers this mod's items of that kind (an own source of `ColumnChoices`
 * such as `policy`, named by `own` or by an older flag like
 * `projectPolicies`). A check about an item that is only right because
 * something else uses it (a policy with no branch is right as a branch's
 * opening or finishing bonus) asks this, rather than knowing who uses it.
 */

import type { ModProject } from '../types';
import { ownChoiceSources, type ColumnChoices, type OwnChoiceSource } from '../schema/tableFields/types';
import { columnSpec } from '../schema/tableFields';
import { itemView, type ItemViewContext } from '../itemView';

export function pickedElsewhere(project: ModProject | undefined, type: string, source: OwnChoiceSource, ctx: ItemViewContext = { project, prefix: '' }): boolean {
  for (const c of project?.components ?? []) {
    // The columns of its own row each item sets, whichever family it is (src/core/itemView.ts).
    const view = itemView(c, ctx);
    const table = view.table;
    if (!table) continue;
    for (const column of view.columnsSet()) {
      if (view.get(column) !== type) continue;
      const spec = columnSpec(table, column)?.spec;
      if (spec && 'choices' in spec && ownChoiceSources(spec.choices).includes(source)) return true;
      if (spec && ownChoiceSources(spec as ColumnChoices).includes(source)) return true;
    }
  }
  return false;
}
