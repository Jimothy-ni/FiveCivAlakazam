/**
 * References that follow a rename.
 *
 * A box that names one of this mod's own items stores that item's Type
 * (BUILDING_FOLK_CITY_BONUS), and the Type is made from the item's name until
 * export freezes it, and from the project prefix. Renaming the item moved its
 * Type and left every box that named it pointing at nothing, an error a
 * beginner could not explain: a new building linked as the unique ability's
 * free building is the usual case, and the first thing anyone does is rename
 * the building.
 *
 * {@link settleTypes} compares a project before and after an edit and moves
 * every link whose item's Type moved. An item is followed by its id, so a name
 * typed through another item's ("Gate" on the way to "Gate House"), or through
 * one of the game's ("Library"), captures no link and loses none: the item's
 * links wait at the last Type that was its alone (`held`) until its name is its
 * own again. Only values that can be a link are rewritten (referenceFields.ts).
 * Browser-safe and pure.
 */

import type { ModComponent, ModProject } from './types';
import { isNew } from './types';
import { linkedTypes, type TypeKind } from './ids';
import { holdsType } from './referenceFields';
import { baseGameTypeExists } from './schema/catalog';

/** Per Type an item makes (its id, kind and part), the Type its links still name while its new one is not its alone. */
export type HeldTypes = Readonly<Record<string, string>>;

interface Made {
  kind: TypeKind;
  type: string;
}

/** Every Type links name the items by, by whose it is: the item's id, the kind and the part of it (a civilization makes two colours). */
function madeTypes(components: readonly ModComponent[], prefix: string): Map<string, Made> {
  const out = new Map<string, Made>();
  for (const c of components) for (const m of linkedTypes(c, prefix)) out.set(JSON.stringify([c.id, m.kind, m.what ?? '']), { kind: m.kind, type: m.type });
  return out;
}

/** Old Type → new Type for the links to move now, and the Types still held. */
function moves(before: ReadonlyMap<string, Made>, after: ReadonlyMap<string, Made>, held: HeldTypes, stillThere: (key: string) => boolean): { moved: Map<string, string>; held: HeldTypes } {
  // What links name now (`from`), and what they should; items whose links share a Type can only move as one.
  const groups = new Map<string, { kind: TypeKind; to: string; keys: string[]; split: boolean }>();
  const from = new Map<string, string>();
  for (const key of new Set([...Object.keys(held), ...before.keys()])) {
    if (!stillThere(key)) continue;
    const was = held[key] ?? before.get(key)!.type;
    const now = after.get(key);
    // A part it no longer makes keeps its links' Type until it returns.
    const to = now?.type ?? was;
    from.set(key, was);
    const group = groups.get(was);
    if (!group) groups.set(was, { kind: (now ?? before.get(key))?.kind ?? (JSON.parse(key) as [string, TypeKind])[1], to, keys: [key], split: false });
    else {
      group.keys.push(key);
      if (group.to !== to) group.split = true;
    }
  }
  const makers = new Map<string, Set<string>>();
  for (const [key, { type }] of after) (makers.get(type) ?? makers.set(type, new Set()).get(type)!).add(key);
  const moving = new Map<string, { to: string; keys: string[] }>();
  const waiting = new Map<string, string[]>();
  for (const [was, { kind, to, keys, split }] of groups) {
    // Whose links they are cannot be told (two items made one Type, or the game does): they stay, and nothing waits.
    if (was === to || split || baseGameTypeExists(kind, was)) continue;
    if (baseGameTypeExists(kind, to) || [...(makers.get(to) ?? [])].some((k) => !keys.includes(k))) waiting.set(was, keys);
    else moving.set(was, { to, keys });
  }
  // Links still waiting at a Type keep others from moving onto it, which may leave more waiting.
  for (let again = true; again; ) {
    again = false;
    for (const [was, { to, keys }] of moving) {
      if (!waiting.has(to)) continue;
      moving.delete(was);
      waiting.set(was, keys);
      again = true;
    }
  }
  const nextHeld: Record<string, string> = {};
  for (const [was, keys] of waiting) for (const key of keys) nextHeld[key] = was;
  for (const [key, was] of from) if (!after.has(key)) nextHeld[key] = was;
  return { moved: new Map([...moving].map(([was, { to }]) => [was, to])), held: nextHeld };
}

/** The item with every link to a moved Type updated; the same object when it has none. */
function retarget(c: ModComponent, moved: ReadonlyMap<string, string>): ModComponent {
  const walk = (value: unknown, path: readonly string[]): unknown => {
    if (typeof value === 'string') return moved.has(value) && holdsType(c, path) ? moved.get(value) : value;
    if (Array.isArray(value)) {
      const out = value.map((v) => walk(v, path));
      return out.some((v, i) => v !== value[i]) ? out : value;
    }
    if (value && typeof value === 'object') {
      const entries = Object.entries(value).map(([k, v]) => [k, walk(v, [...path, k]), v] as const);
      return entries.some(([, next, v]) => next !== v) ? Object.fromEntries(entries.map(([k, next]) => [k, next])) : value;
    }
    return value;
  };
  return walk(c, []) as ModComponent;
}

/**
 * The project's components with every reference to a moved Type updated, the
 * component `selfId` left alone. The same array when nothing names a moved Type.
 */
export function followMovedTypes(components: readonly ModComponent[], moved: ReadonlyMap<string, string>, selfId?: string): ModComponent[] {
  if (moved.size === 0) return components as ModComponent[];
  const out = components.map((c) => (c.id === selfId ? c : retarget(c, moved)));
  return out.some((c, i) => c !== components[i]) ? out : (components as ModComponent[]);
}

/** Anything kept of an item (a list, some boxes) with every Type that moved named as it is now, wherever it stands in it. */
export function typesFollowed<T>(value: T, moved: ReadonlyMap<string, string>): T {
  if (typeof value === 'string') return (moved.get(value) ?? value) as T;
  if (!value || typeof value !== 'object') return value;
  const parts = Object.entries(value).map(([k, v]) => [k, typesFollowed(v, moved), v] as const);
  // The same object while nothing in it moved: a rule about another mod is known by it (modRules.ts).
  if (parts.every(([, next, v]) => next === v)) return value;
  return (Array.isArray(value) ? parts.map(([, next]) => next) : Object.fromEntries(parts.map(([k, next]) => [k, next]))) as T;
}

/**
 * The Types links name an item by now, held under its id. Kept with a deleted item, so when it comes back
 * ({@link settleTypes} given these) its links follow whatever its Types have become since, such as after a new prefix.
 */
export function heldByLinks(c: ModComponent, prefix: string | undefined, held: HeldTypes = {}): HeldTypes {
  const own = [...madeTypes([c], prefix ?? '')].map(([key, { type }]) => [key, type] as const);
  const waiting = Object.entries(held).filter(([key]) => (JSON.parse(key) as [string])[0] === c.id);
  return Object.fromEntries([...own, ...waiting]);
}

/** What an item's Types are made from, to tell cheaply that an edit moved none. */
function identity(c: ModComponent): unknown[] {
  const named = [c.area, 'new' in c.row, c.name, c.dbName];
  if (isNew(c, 'civilization')) named.push(c.ext.leader.name, c.ext.leader.dbName, c.ext.ability.name, c.ext.ability.dbName);
  if (isNew(c, 'unit') || isNew(c, 'building')) named.push(c.ext.availability.mode);
  return named;
}

/** After an edit: the components with every link following its item, and the Types still held; undefined when neither changes. */
export function settleTypes(before: ModProject, after: ModProject, held: HeldTypes = {}): { components: ModComponent[]; held: HeldTypes; moved: ReadonlyMap<string, string> } | undefined {
  const waiting = Object.keys(held).length > 0;
  const [oldPrefix, prefix] = [before.properties.typePrefix ?? '', after.properties.typePrefix ?? ''];
  if (oldPrefix === prefix) {
    if (before.components === after.components) return undefined;
    if (!waiting) {
      const old = new Map(before.components.map((c) => [c.id, c]));
      const same = (c: ModComponent) => {
        const was = old.get(c.id);
        if (!was || was === c) return true;
        const now = identity(c);
        return identity(was).every((v, i) => v === now[i]);
      };
      if (after.components.every(same)) return undefined;
    }
  }
  const ids = new Set(after.components.map((c) => c.id));
  const next = moves(madeTypes(before.components, oldPrefix), madeTypes(after.components, prefix), held, (key) => ids.has((JSON.parse(key) as [string])[0]));
  return { components: followMovedTypes(after.components, next.moved), held: next.held, moved: next.moved };
}
