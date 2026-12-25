import { childRowKey, sameChildKey, type ChildTableSpec } from '../../../../core/schema/childTables';
import { gameRowView, itemView, type ItemView } from '../../../../core/itemView';
import { DB_UNITS } from '../../../../core/schema/civ5db.generated';
import { isNew, type ChildRow, type ChildRowsEdit } from '../../../../core/types';

export interface BulkTarget {
  row: ChildRow;
  remove?: boolean;
}

/** Whether two values of a row cell are the same as written ('' and a missing value alike; 2 and '2' alike). */
const sameCell = (a: unknown, b: unknown) => String(a ?? '') === String(b ?? '');

/** Whether two rows hold the same values in every column either has (the list's and any other mod's). */
function sameRow(a: ChildRow | undefined, b: ChildRow | undefined): boolean {
  if (!a || !b) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameCell(a[k], b[k]));
}

/**
 * Compare with the list immediately before this edit. Never materialise unchanged base rows. A batch sets only its
 * own columns (the key and the amount): the row it changes keeps every other value it has, another mod's settings too,
 * and stays while any of them differs from the inherited row.
 */
export function planBulkRows(spec: ChildTableSpec, kept: readonly ChildRow[], edit: ChildRowsEdit | undefined, targets: BulkTarget[]) {
  // The list's own batch tool (ChildTableSpec.bulk): an amount column, or none for promotions by combat category.
  if (!spec.bulk) throw new Error('Unsupported list');
  const amount = spec.bulk.kind === 'amounts' ? spec.bulk.amount : undefined;
  let added = [...(edit?.added ?? [])];
  let removed = [...(edit?.removed ?? [])];
  const preview = targets.map(({ row, remove }) => {
    if (spec.key.some((k) => !row[k]) || (amount && (!Number.isSafeInteger(row[amount]) || !row[amount]))) {
      throw new Error('Incomplete batch row');
    }
    const matches = (r: ChildRow) => sameChildKey(spec, r, row);
    const base = kept.find(matches);
    const own = added.filter(matches);
    const deleted = removed.some(matches);
    const before = own[0] ?? (deleted ? undefined : base);
    // The row as the batch leaves it: what it was (its own changed row, else the inherited one), with the batch's values.
    const merged: ChildRow = { ...(own[0] ?? base ?? {}), ...row };
    const changed = remove ? !!before : !sameRow(before, merged) || own.length > 1 || deleted;
    if (changed) {
      added = added.filter((r) => !matches(r));
      removed = removed.filter((r) => !matches(r));
      if (remove && base) removed.push(childRowKey(spec, row));
      if (!remove && !sameRow(base, merged)) added.push(merged);
    }
    const action = !changed ? (base && !own.length && !deleted ? 'Kept' : 'Unchanged')
      : remove ? 'Remove' : sameRow(base, merged) ? 'Put back' : before ? 'Replace' : 'Add';
    return { row, before, action, changed };
  });
  const next: ChildRowsEdit = { ...edit };
  if (added.length) next.added = added;
  else delete next.added;
  if (removed.length) next.removed = removed;
  else delete next.removed;
  return { preview, edit: next, count: preview.filter((p) => p.changed).length };
}

/** Match combat categories after project changes. A trait tweak can serve more than one civilization. */
export function unitsByCombat(view: ItemView) {
  const groups = new Map<string, string[]>();
  const civ = view.area === 'civilization' ? view.component : undefined;
  const replaced = new Set<unknown>();
  const blocked = new Set(view.rows('Trait_NoTrain').map((r) => r.UnitClassType));
  const include = (unit: ItemView, label: string) => {
    const combat = unit.get('CombatClass');
    if (typeof combat !== 'string' || !combat || blocked.has(String(unit.get('Class')))) return;
    const names = groups.get(combat) ?? [];
    names.push(label);
    groups.set(combat, names);
  };
  for (const c of view.project?.components ?? []) {
    if (!isNew(c, 'unit')) continue;
    const availability = c.ext.availability;
    const unit = itemView(c, view.context);
    if (civ && availability.mode !== 'everyone') {
      if (availability.civilizationComponentId !== civ.id) continue;
      if (availability.mode === 'unique') replaced.add(unit.get('Class'));
    }
    include(unit, `${c.name} (this mod)`);
  }
  for (const u of DB_UNITS) {
    if (civ && u.uniqueToCiv) continue;
    const unit = gameRowView('unit', u.type, view.context);
    if (!replaced.has(unit.get('Class'))) include(unit, u.label);
  }
  return groups;
}
