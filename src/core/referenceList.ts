/**
 * Which boxes of other components
 * name an item (what the Delete dialog
 * lists). Apart from references.ts, which the app's state loads first, so
 * the table schemas it needs load in their usual order.
 * Browser-safe and pure.
 */

import type { ModComponent, ModProject } from './types';
import { mintedTypes } from './ids';
import { humanizeColumn } from './format';
import { fieldLabel } from './schema/fieldLabels';
import { childTableSpec } from './schema/childTables';
import { columnLabel } from './schema/tableFields';
import { holdsType, tableOf } from './referenceFields';
import { isNew, kindOf } from './types';

/** A box of another component, or a file under Maps and media, that names an item. */
export interface Reference {
  /** Null for a file under Maps and media. */
  componentId: string | null;
  /** The component's name, as the side list shows it, or the file's. */
  componentName: string;
  /** The box, in the editor's words ("Free building in every city"). */
  where: string;
}

/**
 * The words of the box at `path` of a component (its records `columns`, `lists`, `texts`, `assets`, `row`,
 * `ext`). A box is keyed by the path of what it edits (`row`, `texts.Help`, `ext.availability`, `ext.leader.name`), so
 * its words are found by the path itself, its longest keyed part first.
 */
function boxWords(c: ModComponent, path: string[]): string {
  const [first, second, third, fourth] = path;
  // A civilization's ability's settings and its leader's boxes: columns of their rows.
  if (first === 'ext' && (second === 'ability' || second === 'leader') && third === 'columns' && fourth) return columnLabel(second === 'ability' ? 'Traits' : 'Leaders', fourth);
  if (first === 'lists' && second) return childTableSpec(second)?.label ?? humanizeColumn(second);
  if (first === 'columns' && second) {
    const table = tableOf(c);
    return table ? columnLabel(table, second) : humanizeColumn(second);
  }
  for (let n = path.length; n > 0; n--) {
    const words = fieldLabel(kindOf(c), path.slice(0, n).join('.'));
    if (words) return words.label;
  }
  if (first === 'ext' && second === 'availability') return 'Who can build it?';
  return humanizeColumn(path.at(-1) ?? '');
}

/**
 * The boxes of other components that
 * name
 * `target`. A box names it when it holds one of the Types it adds, or,
 * for a civilization, when a unique unit, building or improvement is unique to it.
 * One entry per component and box, and one per file under Maps and media that is for it. `counts` leaves out boxes by
 * their path (a column, a list).
 */
export function referencesTo(project: ModProject, target: ModComponent, counts: (path: readonly string[]) => boolean = () => true): Reference[] {
  const prefix = project.properties.typePrefix ?? '';
  const types = new Set(mintedTypes(target as Parameters<typeof mintedTypes>[0], prefix).map((m) => m.type));
  const out: Reference[] = [];
  const seen = new Set<string>();
  const add = (c: ModComponent, path: string[]) => {
    const where = boxWords(c, path);
    const key = `${c.id}\u0000${where}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ componentId: c.id, componentName: c.name.trim() || 'Unnamed', where });
  };
  const walk = (c: ModComponent, value: unknown, path: string[]) => {
    if (typeof value === 'string') {
      if (types.has(value) && holdsType(c, path) && counts(path)) add(c, path);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((v) => walk(c, v, path));
      return;
    }
    if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        // A list's rows Remove took out, kept only for Undo (ChildRowsEdit `replaced`): written nowhere, so not a use.
        if (k === 'replaced' && path[0] === 'lists' && path.length === 2) continue;
        walk(c, v, [...path, k]);
      }
    }
  };
  for (const c of project.components) {
    if (c.id === target.id) continue;
    if (
      isNew(target, 'civilization') &&
      (isNew(c, 'unit') || isNew(c, 'building') || isNew(c, 'improvement')) &&
      (c.ext.availability.mode === 'unique' || c.ext.availability.mode === 'exclusive') &&
      c.ext.availability.civilizationComponentId === target.id
    )
      add(c, ['ext', 'availability']);
    if (c.area === 'civilization' && c.ext.gameplayRules?.some(rule =>
      (rule.kind === 'unitGrant' && rule.promotionId === 'project:' + target.id) ||
      ('target' in rule && rule.target === target.id) ||
      (rule.kind === 'worked' && rule.extraImprovements?.includes('project:' + target.id)) ||
      (rule.kind === 'startPolicy' && rule.policyRef === 'project:' + target.id) ||
      ('improvement' in rule && rule.improvement === 'project:' + target.id))) {
      add(c, ['ext', 'gameplayRules']);
    }
    walk(c, c, []);
  }
  // A model, a recording or a picture under Maps and media made for it.
  for (const f of project.pack?.files ?? []) if (f.target === target.id) out.push({ componentId: null, componentName: f.name, where: 'Maps and media' });
  return out;
}

/** The parts of the project that hold each text anywhere in them, by the text. */
export function partsByText(components: readonly ModComponent[]): ReadonlyMap<string, ReadonlySet<ModComponent>> {
  const found = new Map<string, Set<ModComponent>>();
  for (const c of components) {
    const walk = (value: unknown): void => {
      if (typeof value === 'string') (found.get(value) ?? found.set(value, new Set()).get(value)!).add(c);
      else if (value && typeof value === 'object') Object.values(value).forEach(walk);
    };
    walk(c);
  }
  return found;
}

/**
 * Whether anything else in the project names `target`: {@link referencesTo}, asked only of the parts that hold one of
 * its Types or its id (`held`, {@link partsByText}). Asking it of every part for every item grows with the square of the mod.
 */
export function isNamed(project: ModProject, target: ModComponent, held: ReturnType<typeof partsByText>): boolean {
  const types = mintedTypes(target as Parameters<typeof mintedTypes>[0], project.properties.typePrefix ?? '').map((m) => m.type);
  const holders = new Set([...types, target.id, `project:${target.id}`].flatMap((text) => [...(held.get(text) ?? [])]));
  return referencesTo({ ...project, components: [...holders] }, target).length > 0;
}
