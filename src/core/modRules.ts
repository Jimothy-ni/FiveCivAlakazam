/**
 * Edits of the rules about other mods (Mod properties, "If this mod needs another mod"). A rule is followed by a key
 * that stays through its edits, so a slow read of an installed mod lands on the rule it was asked for, wherever that
 * is by then. Browser-safe and pure, but for the keys, which live as long as the open project.
 */

import { lowestVersionOf, type OtherModSchema } from './otherMods';
import { cleanGuid } from './schema/packages';
import type { ModRelationship } from './types';

const keys = new WeakMap<ModRelationship, number>();
let lastKey = 0;

/** What tells a rule from the others while the project is open, kept by {@link changeRule}; never saved. */
export function ruleKey(rule: ModRelationship): number {
  const known = keys.get(rule);
  if (known !== undefined) return known;
  keys.set(rule, ++lastKey);
  return lastKey;
}

/** The rules with the one of `key` changed; the same array when it is gone or its change leaves it as it is. */
export function changeRule(rules: ModRelationship[], key: number, change: (rule: ModRelationship) => ModRelationship): ModRelationship[] {
  const i = rules.findIndex((r) => ruleKey(r) === key);
  const next = i < 0 ? undefined : change(rules[i]!);
  if (!next || next === rules[i]) return rules;
  keys.set(next, key);
  return rules.map((r, j) => (j === i ? next : r));
}

/** An installed mod as read from its files; `learned` is what it adds to the game, when that was read. */
export interface PickedMod {
  id: string;
  name: string;
  learned?: OtherModSchema | undefined;
}

/**
 * The rule with an installed mod chosen for it. `asked` is the rule as it was when the read began: pointed at something
 * else since, it stays as it is, and a name or version typed since is kept. Another mod than before takes none of the
 * old one's name and versions. The same mod read again keeps the versions set by hand; the lowest that 5CAM filled in
 * follows the installed version, unless the highest is below it.
 */
export function pickedRule(rule: ModRelationship, asked: ModRelationship, mod: PickedMod): ModRelationship {
  if (rule.target !== 'mod' || cleanGuid(rule.id) !== cleanGuid(asked.id)) return rule;
  const other = cleanGuid(rule.id) !== '' && cleanGuid(rule.id) !== cleanGuid(mod.id);
  const typed = (key: 'title' | 'minVersion' | 'maxVersion') => rule[key] !== asked[key];
  const next: ModRelationship = { ...rule, id: mod.id };
  if (!typed('title')) next.title = mod.name || (other ? '' : (rule.title ?? ''));
  if (other && !typed('maxVersion')) delete next.maxVersion;
  const lowest = mod.learned && lowestVersionOf(mod.learned.version);
  const filledIn = rule.minVersion === undefined || (rule.learned !== undefined && rule.minVersion === lowestVersionOf(rule.learned.version));
  if (!typed('minVersion') && (other || filledIn)) {
    if (other) delete next.minVersion;
    if (lowest !== undefined && lowest <= (next.maxVersion ?? Infinity)) next.minVersion = lowest;
  }
  if (mod.learned) next.learned = mod.learned;
  else if (other) delete next.learned;
  return next;
}
