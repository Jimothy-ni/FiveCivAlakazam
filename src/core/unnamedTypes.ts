/**
 * Projects whose items' Types were made from their names by an older version. Until 0.6.0 every name with no letter A to
 * Z or digit (Москва, 日本帝国) made the one Type UNNAMED; until 0.6.1 a letter that takes no accent off (Ø, ł, ß) and
 * the letters of another alphabet beside a digit were left out (Øresund: RESUND; Рыцарь 1 and Лучник 1: 1). Now a name
 * is spelled out, and marked with the item's id where it does not fit (ids.ts `dbFragment`). Run once, when a file of an
 * older format is upgraded (migrateFormat16.ts): what an export has fixed stays, every link follows the rest. Never on a
 * file of this version, whose links already hold these names. Browser-safe and pure.
 */

import { abilityIdentity, dbFragment, hasTypeFragment, leaderIdentity, linkedTypes, mintedTypes, normalizeTypePrefix, withNamesAsBefore, type MintedType, type NamedItem } from './ids';
import { followMovedTypes } from './references';
import { baseGameTypeExists } from './schema/catalog';
import { isNew, isTweak, type CivilizationComponent, type ModComponent, type ModProject } from './types';

const OLD = 'UNNAMED';
const blank = (s: string | undefined) => !s?.trim();
/** Typed, but with nothing a Type can hold. */
const unusable = (name: string) => name !== '' && !hasTypeFragment(name);

/**
 * A leader's or an ability's name was never refused, so an exported mod may hold LEADER_UNNAMED or TRAIT_UNNAMED, and
 * must keep it: fixed here for the first civilization that was exported with one (its own name is fixed), since the
 * game allows only one of each.
 */
function keepPublished(components: readonly ModComponent[], part: 'leader' | 'ability', identity: (civ: CivilizationComponent) => NamedItem): readonly ModComponent[] {
  const civs = components.filter((c) => isNew(c, 'civilization'));
  if (civs.some((c) => dbFragment(identity(c)) === OLD)) return components;
  const first = civs.find((c) => !blank(c.dbName) && blank(c.ext[part].dbName) && unusable(c.ext[part].name));
  if (!first) return components;
  return components.map((c) => (c === first ? { ...first, ext: { ...first.ext, [part]: { ...first.ext[part], dbName: OLD } } } : c));
}

/** The item as its Types were made until 0.6.0: each name with nothing usable read as "Unnamed". */
function allUnnamed(c: ModComponent): ModComponent {
  const was = (name: string) => (hasTypeFragment(name) ? name : 'Unnamed');
  if (!isNew(c, 'civilization')) return { ...c, name: was(c.name) };
  const { leader, ability } = c.ext;
  return { ...c, name: was(c.name), ext: { ...c.ext, leader: { ...leader, name: was(leader.name) }, ability: { ...ability, name: was(ability.name || `${c.name} Trait`) } } };
}

/** The names an item is known by (its own, a civilization's leader's and ability's), each with the item holding it fixed. */
function namesOf(c: ModComponent): { named: NamedItem; fixed: (dbName: string) => ModComponent }[] {
  const own = { named: c, fixed: (dbName: string) => ({ ...c, dbName }) as ModComponent };
  if (!isNew(c, 'civilization')) return [own];
  const part = (key: 'leader' | 'ability') => (dbName: string): ModComponent => ({ ...c, ext: { ...c.ext, [key]: { ...c.ext[key], dbName } } });
  return [own, { named: leaderIdentity(c), fixed: part('leader') }, { named: abilityIdentity(c), fixed: part('ability') }];
}

/** The Types an item makes; for one that makes none (a change, rows of another mod's list), what its files are called by. */
function madeBy(c: ModComponent, prefix: string): MintedType[] {
  const types = mintedTypes(c, prefix);
  return types.length ? types : [{ kind: 'otherModList', table: '', type: `file of ${isTweak(c) ? 'a change' : c.area}: ${dbFragment(c)}` }];
}

/**
 * Spelled out, a name may read like one it did not read like before (Øst beside Ost, or beside the game's own). Such an
 * item keeps the name it had, or a project without an error would open with one. `oldPrefix`: the prefix as saved.
 */
function keepApart(components: readonly ModComponent[], oldPrefix: string, prefix: string): readonly ModComponent[] {
  const makers = new Map<string, Set<number>>();
  const note = (i: number, types: readonly MintedType[]) => {
    for (const { type } of types) (makers.get(type) ?? makers.set(type, new Set()).get(type)!).add(i);
  };
  components.forEach((c, i) => {
    note(i, withNamesAsBefore(() => madeBy(c, oldPrefix)));
    note(i, madeBy(c, prefix));
  });
  const taken = (i: number, m: MintedType) => baseGameTypeExists(m.kind, m.type) || makers.get(m.type)!.size > (makers.get(m.type)!.has(i) ? 1 : 0);
  let out = components;
  components.forEach((c, i) => {
    let next = c;
    for (const at of namesOf(c).keys()) {
      const { named, fixed } = namesOf(next)[at]!;
      const was = withNamesAsBefore(() => dbFragment(named));
      if (!blank(named.dbName) || was === dbFragment(named)) continue;
      const kept = fixed(was);
      const now = madeBy(next, prefix);
      const moved = madeBy(kept, prefix).flatMap((m, k) => (m.type === now[k]!.type ? [] : [{ was: m, now: now[k]! }]));
      if (moved.some((m) => taken(i, m.now)) && !moved.some((m) => makers.has(m.was.type) && taken(i, m.was))) next = kept;
    }
    if (next !== c) out = out.map((x) => (x === c ? next : x));
  });
  return out;
}

/**
 * The project with the Types an exported mod holds kept, and every link to an item whose Type is now another following
 * it; `renamed`: each Type that is another now, with the one it was.
 */
export function settleUnnamedTypes(project: ModProject): { project: ModProject; renamed: [was: string, is: string][] } {
  const { typePrefix, frozenTypePrefix } = project.properties;
  const [oldPrefix, spelledPrefix] = [withNamesAsBefore(() => normalizeTypePrefix(typePrefix)), normalizeTypePrefix(typePrefix)];
  let [components, properties] = [project.components as readonly ModComponent[], project.properties];
  let prefix = spelledPrefix;
  if (oldPrefix !== spelledPrefix) {
    // An exported mod's prefix is in all its Types: the box then says what they hold.
    const exported = frozenTypePrefix === undefined ? components.some((c) => !blank(c.dbName)) : frozenTypePrefix === oldPrefix;
    if (exported) prefix = oldPrefix;
    properties = { ...properties, typePrefix: prefix };
  }
  components = withNamesAsBefore(() => keepPublished(keepPublished(components, 'leader', leaderIdentity), 'ability', abilityIdentity));
  const asSaved = withNamesAsBefore(() => components.map((c) => linkedTypes(c, oldPrefix)));
  const asUnnamed = withNamesAsBefore(() => components.map((c) => linkedTypes(allUnnamed(c), oldPrefix)));
  components = keepApart(components, oldPrefix, prefix);
  const now = components.map((c) => linkedTypes(c, prefix));
  // Whose link it was cannot be told when two items made one Type, or the game does: those stay, and validation says
  // what is wrong with them.
  const makers = new Map<string, Set<string>>();
  const moved = new Map<string, string>();
  for (const before of [asUnnamed, asSaved]) {
    before.forEach((types, i) =>
      types.forEach((m, k) => {
        (makers.get(m.type) ?? makers.set(m.type, new Set()).get(m.type)!).add(`${i} ${k}`);
        if (m.type !== now[i]![k]!.type && !baseGameTypeExists(m.kind, m.type)) moved.set(m.type, now[i]![k]!.type);
      }),
    );
  }
  for (const type of moved.keys()) if (makers.get(type)!.size > 1) moved.delete(type);
  components = followMovedTypes(components, moved);
  // (Only those the mod has: a class a unique item no longer makes is in no file of it.)
  const renamed = asSaved.flatMap((types, i) => types.slice(0, mintedTypes(components[i]!, prefix).length).flatMap((m, k): [string, string][] => (m.type === now[i]![k]!.type ? [] : [[m.type, now[i]![k]!.type]])));
  // Always a list of its own: names worked out for the project as it was saved are kept by its list (itemView.ts).
  return { project: { ...project, properties, components: [...components] }, renamed };
}
