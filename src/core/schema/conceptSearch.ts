/**
 * The encyclopedia's search by name (encyclopedia-and-screens.md K3): it keeps one entry per name in
 * lower case (`searchableList[Locale.ToLower(name)]`, CivilopediaScreen.lua 293), filled category by category, Game
 * Concepts second, so a later category's item of the same name (a technology, 424; a unit, 455; …) replaces a page's
 * entry and the search never finds the page. Here: the names of the items the encyclopedia lists after Game Concepts,
 * the game's (in 5CAM's words for them, which follow the game's names but are not its text) and this mod's.
 * Browser-safe.
 */

import type { ModProject, TweakTarget } from '../types';
import { isTweak, textOf } from '../types';
import { TECHNOLOGIES, TERRAIN_TYPES, SPECIALIST_TYPES } from './civ5data';
import { DB_BELIEFS, DB_BUILDINGS, DB_CITY_STATES, DB_CIVILIZATIONS, DB_FEATURES, DB_IMPROVEMENTS, DB_POLICIES, DB_PROJECTS, DB_PROMOTIONS, DB_RELIGIONS, DB_RESOURCES, DB_ROUTES, DB_UNITS } from './civ5db.generated';
import { quotedName } from '../format';

/** The game's items the encyclopedia lists after Game Concepts, by what a change calls their kind, each kind in words. */
const LISTED_GAME: readonly (readonly [area: TweakTarget, what: string, rows: readonly { type: string; label: string }[]])[] = [
  ['technology', 'technology', TECHNOLOGIES],
  ['unit', 'unit', DB_UNITS],
  ['promotion', 'promotion', DB_PROMOTIONS],
  ['building', 'building', DB_BUILDINGS],
  // The projects are listed with the wonders (CivilopediaScreen.lua 850-868).
  ['project', 'project', DB_PROJECTS],
  ['policy', 'social policy', DB_POLICIES],
  ['specialist', 'specialist', SPECIALIST_TYPES],
  ['civilization', 'civilization', DB_CIVILIZATIONS],
  ['cityState', 'city-state', DB_CITY_STATES],
  ['terrain', 'terrain', TERRAIN_TYPES],
  ['feature', 'feature', DB_FEATURES],
  ['resource', 'resource', DB_RESOURCES],
  ['improvement', 'improvement', DB_IMPROVEMENTS],
  // The road and the railroad are listed with the improvements, the beliefs last (1277-1321).
  ['route', 'route', DB_ROUTES],
  ['belief', 'belief', DB_BELIEFS],
];

/** The column a change's new name of a listed item goes to, where it is not `Description` (tests compare it with areas.ts). */
const NAME_COLUMN: Readonly<Partial<Record<TweakTarget, string>>> = { civilization: 'ShortDescription', belief: 'ShortDescription' };
export const listedNameColumn = (area: TweakTarget): string => NAME_COLUMN[area] ?? 'Description';
export const LISTED_AREAS: readonly TweakTarget[] = LISTED_GAME.map(([area]) => area);

const low = (name: string) => name.trim().toLowerCase();
/** Each of those items by its name in the game, in lower case: the first of a name is the one named. */
const GAME: ReadonlyMap<string, readonly { area: TweakTarget; type: string; words: string }[]> = (() => {
  const out = new Map<string, { area: TweakTarget; type: string; words: string }[]>();
  for (const [area, what, rows] of LISTED_GAME) {
    for (const r of rows) (out.get(low(r.label)) ?? out.set(low(r.label), []).get(low(r.label))!).push({ area, type: r.type, words: `the game’s ${what} “${r.label}”` });
  }
  return out;
})();
/** The game's religions, which no change renames. */
const RELIGIONS = new Map(DB_RELIGIONS.map((r) => [low(r.label), `the game’s religion “${r.label}”`]));

/**
 * The kinds of this mod's own items the encyclopedia lists after Game Concepts, each in words. A kind it does not list
 * (an era, a game speed, a difficulty level, a Great Work, a city focus) never takes a page's name in its search.
 */
const LISTED_KINDS: Readonly<Partial<Record<string, string>>> = {
  technology: 'technology',
  unit: 'unit',
  promotion: 'promotion',
  building: 'building',
  project: 'project',
  policy: 'social policy',
  civilization: 'civilization',
  cityState: 'city-state',
  resource: 'resource',
  improvement: 'improvement',
  religion: 'religion',
  belief: 'belief',
};

/**
 * What the encyclopedia lists after Game Concepts under the name `title`, as this mod leaves the names, in words; or
 * undefined. (Another page of the same title is in Game Concepts itself: concepts.ts.)
 */
export function searchNames(project: ModProject | undefined, title: string): string | undefined {
  const name = low(title);
  if (!name) return undefined;
  /** The names this mod's changes give the game's items; the last change to rename one wins. */
  const renamed = new Map<string, string>();
  for (const c of project?.components ?? []) {
    if (isTweak(c)) {
      const to = LISTED_AREAS.includes(c.area) ? textOf(c, listedNameColumn(c.area)).trim() : '';
      if (to) renamed.set(`${c.area} ${c.row.existing}`, to);
      continue;
    }
    const what = LISTED_KINDS[c.area];
    if (what && low(c.name) === name) return `this mod’s ${what} ${quotedName(c.name)}`;
  }
  const kept = GAME.get(name)?.find((g) => low(renamed.get(`${g.area} ${g.type}`) ?? title) === name);
  if (kept) return kept.words;
  for (const [area, what, rows] of LISTED_GAME) {
    const row = rows.find((r) => low(renamed.get(`${area} ${r.type}`) ?? '') === name);
    if (row) return `the game’s ${what} “${row.label}”, which this mod calls ${quotedName(renamed.get(`${area} ${row.type}`)!)}`;
  }
  return RELIGIONS.get(name);
}
