/**
 * The roles older versions gave an item's texts, by which a project they saved holds its translations. Read once, when
 * the project is upgraded (migrateFormat16.ts). Browser-safe and pure.
 */

import { roleKey, wordAt } from './generate';
import { abilityIdentity, dbFragment, leaderIdentity, mintedTypes, type NamedItem } from './ids';
import { isNew, isTweak, type ModComponent } from './types';

/**
 * An item's own names as the versions after 0.5.0, up to 0.6.1, looked for them in its text keys: its game names whole, then its names alone,
 * then the prefix. A change's name was not among them, so its translations were lost with a new name.
 */
function ownNames061(c: ModComponent, prefix: string): [string, string][] {
  const whole: [string, string][] = [];
  const alone: [string, string][] = [];
  // Which of its game names hold which name: a civilization's leader and ability have Types of their own.
  const holds = (token: string, kind: string) => (token === '{LEADER}' ? kind === 'leader' : token === '{ABILITY}' ? kind === 'trait' : !['leader', 'trait', 'color'].includes(kind));
  // Keys a civilization's generator makes from a name alone (generate/civilization.ts): its Civilopedia pages, city and
  // spy names, its leader's Civilopedia page.
  const heads: Record<string, readonly string[]> = isNew(c, 'civilization') ? { '{ITEM}': ['CIV5_5CAM_', 'CITY_NAME_', 'SPY_NAME_'], '{LEADER}': ['CIVILOPEDIA_LEADERS_5CAM_'] } : {};
  const add = (token: string, named: NamedItem) => {
    for (const p of prefix ? [prefix, ''] : ['']) {
      const frag = dbFragment(named, p);
      alone.push([frag, token]);
      for (const h of heads[token] ?? []) whole.push([`${h}${frag}`, `${h}${token}`]);
      for (const m of mintedTypes(c, p)) if (holds(token, m.kind) && m.type.endsWith(`_${frag}`)) whole.push([m.type, `${m.type.slice(0, -frag.length)}${token}`]);
    }
  };
  if (!isTweak(c)) add('{ITEM}', c);
  if (isNew(c, 'civilization')) {
    add('{LEADER}', leaderIdentity(c));
    add('{ABILITY}', abilityIdentity(c));
  }
  const longest = (a: [string, string], b: [string, string]) => b[0].length - a[0].length;
  return [...whole.sort(longest), ...alone.sort(longest), ...(prefix ? [[prefix, '{PREFIX}'] as [string, string]] : [])];
}

/**
 * The same as 0.5.0 looked for them: every form of its names, longest first, each put in wherever it first matched, even
 * where another form of the same name had already been put (so a unit called Help had TXT_KEY_UNIT_{ITEM}_{ITEM} for its
 * help text, and a civilization called as its leader gave the leader's texts {ITEM}).
 */
function ownNames050(c: ModComponent, prefix: string): [string, string][] {
  const out: [string, string][] = [];
  const add = (token: string, named: NamedItem) => {
    out.push([dbFragment(named, prefix), token]);
    if (prefix) out.push([dbFragment(named), token]);
  };
  if (!isTweak(c)) add('{ITEM}', c);
  if (isNew(c, 'civilization')) {
    add('{LEADER}', leaderIdentity(c));
    add('{ABILITY}', abilityIdentity(c));
  }
  if (prefix) out.push([prefix, '{PREFIX}']);
  return out.sort((x, y) => y[0].length - x[0].length);
}
function roleKey050(tag: string, names: readonly [string, string][]): string {
  const head = tag.startsWith('TXT_KEY_') ? 'TXT_KEY_' : '';
  let rest = tag.slice(head.length);
  for (const [frag, token] of names) {
    if (!frag) continue;
    const at = wordAt(rest, frag);
    if (at >= 0) rest = rest.slice(0, at) + token + rest.slice(at + frag.length);
  }
  return head + rest;
}

/** Each of these text keys' role up to 0.6.1 (`saved061`) and in 0.5.0 (`saved050`); `tags`: all the item's, in the order written. */
export function rolesBefore(c: ModComponent, prefix: string, tags: readonly string[]): { saved061: string; saved050: string }[] {
  const [names061, names050] = [ownNames061(c, prefix), ownNames050(c, prefix)];
  const [seen061, seen050] = [new Set<string>(), new Set<string>()];
  // Two keys of one role kept their own keys as roles.
  const once = (role: string, tag: string, seen: Set<string>) => {
    const key = seen.has(role) ? tag : role;
    seen.add(key);
    return key;
  };
  return tags.map((tag) => ({ saved061: once(roleKey(tag, names061), tag, seen061), saved050: once(roleKey050(tag, names050), tag, seen050) }));
}
