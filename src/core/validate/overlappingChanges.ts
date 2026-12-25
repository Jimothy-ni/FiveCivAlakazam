/** Detect overwritten settings while validating the project. The list model keeps
 * unrelated rows, so two changes to a list are only in conflict on a shared key
 * (or if they both choose an order). A replacement also removes the old key. */
import { quotedName } from '../format';
import { areaAssets, areaTexts } from '../schema/areas';
import { childKeyParts, childTableSpec } from '../schema/childTables';
import { changeTextWords } from '../schema/editorLayout';
import { fieldLabel } from '../schema/fieldLabels';
import { listWords } from '../schema/listWords';
import { prereqOrClears } from '../schema/promotionPrereqOr';
import { tweakColumnLabel } from '../schema/tweakLabels';
import { AREA_KIND, tweakTargetInfo } from '../schema/tweaks';
import { ruleTitleByName } from '../schema/ruleTopics';
import { assetKey, isTweak, textKey, textOf, type ModProject, type TweakComponent, type ValidationIssue } from '../types';
import { otherModColumnLabel } from '../otherMods';
import { otherModSettingsOf } from '../otherModItems';
import { drawnRowPlace } from './childRows';

interface Location {
  field: string;
  label: string;
  row?: number;
}

/** The last writer of a column within one change determines its actual control,
 * e.g. an imported icon overrides a selection of the game's own icon. */
function targets(c: TweakComponent, project: ModProject): Map<string, Location> {
  const out = new Map<string, Location>();
  const info = tweakTargetInfo(c.area);
  for (const [column, value] of Object.entries(c.columns)) {
    if (value === '') continue;
    if (c.area === 'defines') {
      if (value !== null) out.set(column, { field: column, label: ruleTitleByName(column) });
    } else if (info.columns.includes(column)) {
      const set = info.columnSets?.find((s) => s.columns.includes(column));
      const words = set && (fieldLabel('tweak', set.field) ?? fieldLabel(AREA_KIND[c.area] ?? 'tweak', set.field));
      out.set(column, { field: set?.field ?? column, label: words?.label ?? tweakColumnLabel(info, column) });
    }
  }
  if (c.area === 'defines') return out;
  // Settings another mod adds, written after the game's own in the same order (generate/otherMods.ts).
  for (const { col, field } of otherModSettingsOf(project, c).boxes) {
    if (c.columns[field] !== undefined && c.columns[field] !== '') out.set(field, { field, label: otherModColumnLabel(col.column) });
  }
  if (c.area === 'promotion') {
    for (const col of prereqOrClears(c.columns, c.ext.noPrereqOr)) {
      out.set(col, { field: 'PromotionPrereqOr1', label: 'Required promotions' });
    }
  }
  for (const { column } of areaTexts(c.area, 'existing')) {
    if (textOf(c, column).trim()) out.set(column, { field: textKey(column), label: changeTextWords(c.area, column) });
  }
  // A change's own icons are not targets here: two changes giving one row an icon are said once, by validateTweak, on
  // the later change at its picker (an icon writes an atlas and an index, and a symbol made white from it shares that
  // index, so counting them here as well gave a second warning, on the earlier change).
  for (const { column, place, icon } of areaAssets(c.area, 'existing')) {
    if (!icon && c.assets[place]) out.set(column, { field: assetKey(place), label: fieldLabel('tweak', assetKey(place))?.label ?? 'Picture' });
  }
  for (const [field, edit] of Object.entries(c.lists ?? {})) {
    if (!edit || !info.childTables.some((t) => t.table === field)) continue;
    const spec = childTableSpec(field);
    if (!spec) continue;
    const label = listWords(c, spec).label;
    if (spec.ordered && edit.order?.length) out.set(`${field}:order`, { field, label: `${label} (order)` });
    for (const row of [...(edit.removed ?? []), ...(edit.added ?? [])]) {
      const key = childKeyParts(spec, row);
      if (key.includes('')) continue;
      const at = drawnRowPlace(spec, c, edit.added, row);
      out.set(`${field}:${JSON.stringify(key)}`, { field, label, ...(at !== undefined ? { row: at } : {}) });
    }
  }
  return out;
}

export function overlappingChanges(project: ModProject): ValidationIssue[] {
  const groups = new Map<string, TweakComponent[]>();
  for (const c of project.components) {
    if (!isTweak(c) || (c.area !== 'defines' && !c.row.existing)) continue;
    const key = c.area === 'defines' ? c.area : `${c.area}\0${c.row.existing}`;
    const group = groups.get(key);
    if (group) group.push(c);
    else groups.set(key, [c]);
  }
  const issues: ValidationIssue[] = [];
  // generate/order.ts keeps changes to one game row in project order. Walk
  // backwards so every warning identifies the final winner, even for three edits.
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const last = new Map<string, TweakComponent>();
    for (const c of group.reverse()) {
      const seen = new Set<string>();
      for (const [target, { field, label, row }] of targets(c, project)) {
        const winner = last.get(target)?.name;
        if (winner === undefined) {
          last.set(target, c);
          continue;
        }
        // One icon can write both the atlas and index, and one picker can set several columns.
        const key = JSON.stringify([field, row, winner]);
        if (seen.has(key)) continue;
        seen.add(key);
        const entry = row === undefined ? '' : ` (row ${row + 1})`;
        issues.push({
          severity: 'warning', componentId: c.id, field, ...(row !== undefined ? { row } : {}),
          message: `${quotedName(c.name)} and ${quotedName(winner)} both change “${label}”${entry} on the same game item. ${quotedName(winner)} is written last and wins. Keep that setting in just one change.`,
        });
      }
    }
  }
  return issues;
}
