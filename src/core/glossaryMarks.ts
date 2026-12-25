/**
 * Finds the words of the glossary (./glossary.ts) in a text, so a hint can mark them: whole words with their plurals,
 * each entry once per text, and only where the word means what the entry explains. Never inside quotation marks (the
 * label of a box or button, or a name someone typed), the game's names for its items ("Faith Healers"), the names the
 * open project uses, or a code name. Answers are kept, so a hint drawn again costs a look-up. Browser-safe, no React.
 */

import { GLOSSARY, type GlossaryEntry } from './glossary';
import type { ModProject } from './types';
import { DB_BELIEFS, DB_BUILDINGS, DB_FEATURES, DB_FLAVORS, DB_IMPROVEMENTS, DB_LEAGUE_PROJECTS, DB_POLICIES, DB_PROMOTIONS, DB_RESOLUTIONS, DB_RESOURCES, DB_TRAITS, DB_UNITS } from './schema/civ5db.generated';

/** A stretch of a text: plain, or the words that lead to an entry. */
interface Marked {
  text: string;
  id?: string;
}

/** The most words marked in one hint: more would leave nothing standing out. */
export const MOST_MARKS = 3;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EDGE_BEFORE = '(?<![\\p{L}\\p{N}_-])';
const EDGE_AFTER = '(?![\\p{L}\\p{N}_-])';

/** Names in the game that hold a glossary word and are not in the tables below: its screens, and a technology. */
const SCREEN_NAMES = ['Culture Overview', 'Economic Overview', 'Religion Overview', 'Military Overview', 'Diplomacy Overview', 'Military Science'];

/** Everything made from the glossary once, on first use. */
interface Finder {
  words: RegExp;
  entryOf: (found: string) => GlossaryEntry | undefined;
  gameNames: RegExp | null;
}
let finder: Finder | null = null;

function makeFinder(): Finder {
  const byForm = new Map<string, GlossaryEntry>();
  for (const e of GLOSSARY) for (const f of e.forms) byForm.set(f, e);
  const patterns = GLOSSARY.filter((e) => e.pattern).map((e) => ({ e, whole: new RegExp(`^${e.pattern}$`, 'iu') }));
  // The longest first, so "great person points" is not found as "great person".
  const forms = [...byForm.keys()].sort((a, b) => b.length - a.length).map(escape);
  const words = new RegExp(`${GLOSSARY.flatMap((e) => (e.pattern ? [e.pattern] : [])).join('|')}|${EDGE_BEFORE}(?:${forms.join('|')})s?${EDGE_AFTER}`, 'giu');
  const entryOf = (found: string) => {
    const w = found.toLowerCase().replace(/'/g, '’');
    return byForm.get(w) ?? (w.endsWith('s') ? byForm.get(w.slice(0, -1)) : undefined) ?? patterns.find((p) => p.whole.test(found))?.e;
  };
  const labels = [DB_BELIEFS, DB_BUILDINGS, DB_FEATURES, DB_FLAVORS, DB_IMPROVEMENTS, DB_LEAGUE_PROJECTS, DB_POLICIES, DB_PROMOTIONS, DB_RESOLUTIONS, DB_RESOURCES, DB_TRAITS, DB_UNITS]
    .flatMap((rows) => (rows as readonly { label: string }[]).map((r) => r.label));
  const names = [...new Set([...SCREEN_NAMES, ...labels])].filter((n) => / /.test(n) && !entryOf(n) && n.search(words) >= 0);
  words.lastIndex = 0;
  return { words, entryOf, gameNames: names.length ? new RegExp(names.sort((a, b) => b.length - a.length).map(escape).join('|'), 'g') : null };
}

/** Quoted words, "(Modders: …)" asides, and code names: BUILDING_MARKET, Building_FreeUnits, a file or a path. */
const NEVER = /“[^“”]*”|"[^"]*"|\(Modders: [^()]*\)|[\p{L}\p{N}]+(?:[_/\\][\p{L}\p{N}]+)+|\[[A-Z_]+\]|[\p{L}\p{N}_-]+\.(?:png|dds|xml|sql|lua|modinfo|civ5proj|civ5map|mp3|zip|json|log)\b/gu;

/**
 * The names the open project uses (its items, leaders, cities, the files added to it …), which are never marked. Set by the app before it
 * draws; not a reason to draw a hint again, since a text that holds a name is drawn anew when the name changes.
 */
let ownNames: RegExp | null = null;
let ownKey = '';
export function setOwnNames(project: ModProject | null): void {
  const held = [...new Set([...namesIn(project?.properties ?? {}), ...(project?.components ?? []).flatMap(namesIn), ...(project?.assets ?? []).flatMap(namesIn), ...(project?.pack ? namesIn(project.pack) : [])])].sort((a, b) => b.length - a.length);
  const key = held.join('\n');
  if (key === ownKey) return;
  ownKey = key;
  ownNames = held.length ? new RegExp(`${EDGE_BEFORE}(?:${held.map(escape).join('|')})${EDGE_AFTER}`, 'gu') : null;
  kept.clear();
}

/** What someone typed in one part of the project that is short enough for a name and holds a glossary word. An edit makes a new part, so the others' answers are kept. */
const namesOf = new WeakMap<object, readonly string[]>();
function namesIn(part: object): readonly string[] {
  const had = namesOf.get(part);
  if (had) return had;
  const { words } = (finder ??= makeFinder());
  const out: string[] = [];
  const walk = (v: unknown, key?: string): void => {
    if (typeof v === 'string') {
      const name = v.trim();
      // Longer is a sentence; all capitals with "_" is a code name, and one small word a setting of 5CAM's own (the
      // area "promotion"), unless it is typed as a name.
      if (name.length > 1 && name.length <= 60 && !/^[A-Z0-9_]+$/.test(name) && (key === 'name' || !/^[a-z][A-Za-z]*$/.test(name)) && name.search(words) >= 0) out.push(name);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(part);
  words.lastIndex = 0;
  namesOf.set(part, out);
  return out;
}

const kept = new Map<string, readonly Marked[]>();
/** Texts are few and fixed but for those with numbers or names in them, so this only guards against a very long session. */
const KEPT_MOST = 6000;

/**
 * `text` in stretches, the marked ones with their entry's id. `skip`: entries not to mark (the tips already open around
 * this text). `inTip`: a tip's own text, where the everyday words are marked too and there is no limit.
 */
export function markTerms(text: string, { skip = [], inTip = false, most = MOST_MARKS }: { skip?: readonly string[]; inTip?: boolean; most?: number } = {}): readonly Marked[] {
  if (!text) return [];
  const key = `${inTip ? 1 : 0}${most}|${skip.join(' ')}|${text}`;
  const had = kept.get(key);
  if (had) return had;
  const { words, entryOf, gameNames } = (finder ??= makeFinder());
  const quoted = ranges(text, NEVER);
  const names = [...(gameNames ? ranges(text, gameNames) : []), ...(ownNames ? ranges(text, ownNames) : [])];
  const seen = new Set(skip);
  let found: { at: number; words: string; e: GlossaryEntry }[] = [];
  for (const m of text.matchAll(words)) {
    const e = entryOf(m[0]);
    if (!e || seen.has(e.id) || (e.plain && !inTip)) continue;
    const at = m.index;
    const end = at + m[0].length;
    const inside = (r: readonly [number, number]) => at < r[1] && end > r[0];
    if (names.some(inside) || (!m[0].startsWith('“') && quoted.some(inside))) continue;
    if ((e.near && !e.near.test(text)) || e.not?.test(text)) continue;
    seen.add(e.id);
    found.push({ at, words: m[0], e });
  }
  if (!inTip && found.length > most) {
    const chosen = new Set([...found.filter((f) => !f.e.common), ...found.filter((f) => f.e.common)].slice(0, most));
    found = found.filter((f) => chosen.has(f));
  }
  const out: Marked[] = [];
  let from = 0;
  for (const f of found) {
    if (f.at > from) out.push({ text: text.slice(from, f.at) });
    out.push({ text: f.words, id: f.e.id });
    from = f.at + f.words.length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  if (kept.size > KEPT_MOST) kept.clear();
  kept.set(key, out);
  return out;
}

const ranges = (text: string, re: RegExp): [number, number][] => [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
