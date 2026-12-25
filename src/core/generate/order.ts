/**
 * The order the mod's items are written in (generateMod), kept in a module of its own so a rule that depends on it
 * (an encyclopedia page's place, which follows the order its rows get their IDs) reads the same order without loading
 * the generators. Browser-safe.
 */

import type { ChildRow, ChildRowKey, CivilizationComponent, ModComponent } from '../types';
import { basedOn, isNew, isTweak } from '../types';
import { componentTypeName } from '../ids';
import { childTableSpec, sameChildKey, type ChildTableSpec } from '../schema/childTables';
import { BASE_CIVILIZATIONS } from '../schema/civ5data';

/** What a civilization looks like when "Looks like" is not chosen yet: the old factory default. */
export const DEFAULT_LOOKS_LIKE = { civ: 'CIVILIZATION_GREECE', leader: 'LEADER_ALEXANDER' } as const;

/**
 * The game civilization and leader a new civilization copies its look from: "Looks like" (Greece until chosen) and
 * its leader, or the scene chosen. Its companion SQL copies them when the mod loads, so it is written before any
 * change of this mod to those rows (orderForGeneration, below): a look-alike copies the game's own look.
 */
export function borrowedLook(civ: CivilizationComponent): { civ: string; leader: string } {
  const borrowCiv = civ.ext.borrowArtFromCiv || DEFAULT_LOOKS_LIKE.civ;
  return { civ: borrowCiv, leader: civ.ext.borrowSceneFromLeader || BASE_CIVILIZATIONS.find((b) => b.civ === borrowCiv)?.leader || DEFAULT_LOOKS_LIKE.leader };
}

/** The Type a component is cloned from, if it is a clone. */
function cloneSource(c: ModComponent): string | null {
  return basedOn(c) ?? null;
}

/** The Types (other than its own) whose row or child rows a component's SQL edits. */
export function editedTypes(c: ModComponent): string[] {
  if (isTweak(c)) return c.row.existing ? [c.row.existing] : [];
  if (isNew(c, 'improvement')) return [...(c.ext.builderUnits ?? []), ...(c.ext.resourceTypes ?? [])].filter(Boolean);
  return [];
}

/** One dependency of a component's file on another's: `base` when it copies that one's row (it is based on it, or edits its row). */
interface Dependency {
  on: number;
  base: boolean;
}

/** Every component's dependencies on the others' files, by index (see orderForGeneration). */
function dependencyGraph(components: ModComponent[], prefix: string): Dependency[][] {
  // Every component's generated Type → its index, so a reference can resolve to
  // a dependency edge. Base-game references (not in this map) add no edge.
  const indexByType = new Map<string, number>();
  components.forEach((c, i) => {
    if (isTweak(c)) return;
    const type = componentTypeName(c.area, c, prefix);
    if (!indexByType.has(type)) indexByType.set(type, i);
  });
  // Type -> indices of the components that edit its rows (see editedTypes).
  const editorsByType = new Map<string, number[]>();
  components.forEach((c, i) => {
    for (const type of editedTypes(c)) {
      const list = editorsByType.get(type) ?? [];
      list.push(i);
      editorsByType.set(type, list);
    }
  });
  const dependencyIndices = (i: number): Dependency[] => {
    const c = components[i];
    if (!c) return [];
    const deps: Dependency[] = [];
    const add = (type: string, base = false) => {
      const src = indexByType.get(type);
      if (src !== undefined && src !== i) deps.push({ on: src, base });
    };
    const addRow = (row: ChildRow) => {
      for (const value of Object.values(row)) if (typeof value === 'string') add(value);
    };
    // A new item based on another of this project's (a promotion on a promotion): its file after that one's.
    const base = basedOn(c);
    if (base) add(base, true);
    const source = cloneSource(c);
    if (source) for (const editor of editorsByType.get(source) ?? []) if (editor !== i) deps.push({ on: editor, base: true });
    // Changes to one game row are written in the project's order: a later one keeps what the earlier ones leave
    // (childTables changesBefore, which validation and the editors read the same way).
    if (isTweak(c) && c.row.existing) for (const editor of editorsByType.get(c.row.existing) ?? []) if (editor < i && isTweak(components[editor]!)) deps.push({ on: editor, base: false });
    // A change to a game civilization or leader is written after every new civilization that looks like it: a
    // look-alike copies the game's own look (its map and Dawn of Man pictures, its scene), whatever the order of items.
    // The change copies nothing of the look-alike's, so the edge is not a base.
    if (isTweak(c) && (c.area === 'civilization' || c.area === 'leader') && c.row.existing) {
      components.forEach((o, j) => {
        if (j === i || !isNew(o, 'civilization')) return;
        const look = borrowedLook(o);
        if (look.civ === c.row.existing || look.leader === c.row.existing) deps.push({ on: j, base: false });
      });
    }
    // (A civ's ability granting a project promotion, Trait_FreePromotionUnitCombats, writes that grant in the civ's
    // companion SQL, which must run after the promotion's file: a row of its lists, below.)
    // A child row this component adds that names another of this project's Types (a civ's Trait_FreePromotionUnitCombats row
    // naming a project promotion) is written in SQL after that Type's own file. A migrated project keeps the order
    // format 7 gave (the order decides the IDs of this mod's rows, which a saved game holds): rows its typed fields
    // wrote asked for none (`noOrder`), but a unit's and an ability's free promotions, which asked first (`orderFirst`).
    const lists = Object.entries(c.lists ?? {}).map(([table, edit]) => ({ spec: childTableSpec(table), edit }));
    const keyed = (spec: ChildTableSpec | undefined, keys: ChildRowKey[] | undefined, row: ChildRow) => !!spec && !!keys?.some((k) => sameChildKey(spec, row, k));
    // A list sharing its game table with another (`sharedTable`, listTables.ts) needs no order: its rows are written by
    // key, nothing copies them when the game loads, and the game does not refuse a row naming a Type not yet written.
    // (An edge here could close a loop through a base: the derived item's own row would then be lost.)
    const ordering = lists.filter(({ spec }) => !spec?.sharedTable);
    for (const { spec, edit } of ordering) for (const row of edit?.added ?? []) if (keyed(spec, edit?.orderFirst, row)) addRow(row);
    for (const { spec, edit } of ordering) for (const row of edit?.added ?? []) if (isTweak(c) || !keyed(spec, edit?.noOrder, row)) addRow(row);
    return deps;
  };
  return components.map((_, i) => dependencyIndices(i));
}

/**
 * Order components so anything that references another component in this project
 * is generated *after* it. Three kinds of dependency are honoured:
 *  - a clone-and-author row's clone source (the source row must already be
 *    inserted for the clone's `SELECT * FROM … WHERE Type = source` to copy it);
 *  - a unit's free promotion that this project creates (its `Unit_FreePromotions`
 *    insert references the promotion, so the promotion's file must run first),
 *    and likewise any child row a component adds (`lists`) naming a Type
 *    this project creates;
 *  - a clone of a Type whose rows another component edits: a clone copies its
 *    source's row and child rows as they stand when its file runs, so a tweak
 *    on that Type, an improvement's build action on a worker it clones
 *    (Unit_Builds) or an improvement's resource list naming a resource it
 *    clones (Improvement_ResourceTypes) must run first, or the clone's result
 *    would depend on the order of the component list.
 * A stable topological sort: components with no such dependency keep their order;
 * a dependency cycle (which validation rejects) is broken arbitrarily.
 */
export function orderForGeneration(components: ModComponent[], prefix: string): ModComponent[] {
  const graph = dependencyGraph(components, prefix);
  const ordered: ModComponent[] = [];
  const placed = new Array(components.length).fill(false);
  const place = (i: number, stack: Set<number>) => {
    if (placed[i] || stack.has(i)) return;
    stack.add(i);
    for (const dep of graph[i] ?? []) place(dep.on, stack);
    stack.delete(i);
    placed[i] = true;
    ordered.push(components[i]!);
  };
  components.forEach((_, i) => place(i, new Set()));
  return ordered;
}

/**
 * Loops of file dependencies that go through a base (an item copied from another of this mod's, or from a row this mod
 * edits): no order writes the copied row first, so in some orders the derived item's own row is never written. Each
 * loop as the components in it, the one whose base closes it first. Empty for a project that can be written in order.
 */
export function generationLoopsThroughBase(components: ModComponent[], prefix: string): ModComponent[][] {
  const graph = dependencyGraph(components, prefix);
  const loops: ModComponent[][] = [];
  const seen = new Set<string>();
  // From each base edge a → b, a path back from b to a closes a loop through it.
  graph.forEach((deps, a) => {
    for (const d of deps.filter((x) => x.base)) {
      const path = pathTo(graph, d.on, a);
      if (!path) continue;
      const members = [a, ...path.filter((x) => x !== a)];
      const key = [...members].sort((x, y) => x - y).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      loops.push(members.map((x) => components[x]!));
    }
  });
  return loops;
}

/** A path of dependencies from `from` to `to` (both included), or undefined. */
function pathTo(graph: Dependency[][], from: number, to: number): number[] | undefined {
  const back = new Map<number, number>([[from, -1]]);
  const queue = [from];
  while (queue.length) {
    const n = queue.shift()!;
    if (n === to) {
      const path = [n];
      for (let x = back.get(n)!; x >= 0; x = back.get(x)!) path.unshift(x);
      return path;
    }
    for (const d of graph[n] ?? []) {
      if (back.has(d.on)) continue;
      back.set(d.on, n);
      queue.push(d.on);
    }
  }
  return undefined;
}
