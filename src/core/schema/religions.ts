/**
 * A religion in words: what a new religion is and is not, the one source the
 * editor, the generator and validation read. From the game's code: docs/reference/game-code/religions-great-works-routes.md Part 1.
 */

import type { ModProject } from '../types';
import { isNew } from '../types';
import { componentTypeName } from '../ids';
import { DB_RELIGIONS } from './civ5db.generated';

/** The small icon in text every new religion gets: the game's general religion symbol (IconFontMapping, glyph 102). */
export const RELIGION_SMALL_ICON = '[ICON_RELIGION]';

/** What its small icon in text is, said once. */
export const RELIGION_SMALL_ICON_WORDS =
  'Its small icon inside text (tooltips, city-state requests, the World Congress) is the game’s general religion symbol, until you import a picture in Maps and media and choose “Small icon in text” for this religion.';

/**
 * How many religions a game founds is the map size's (Worlds.MaxActiveReligions: Duel 2 to Huge 7, CvReligionClasses.cpp
 * 1531-1534), not the number of rows: a new one is another to choose from, not another to found.
 */
export const RELIGION_FOUNDING_WORDS =
  'Adding a religion does not raise how many can be founded in a game: that is set by the map size (2 on a Duel map, 5 on a Standard one, 7 on a Huge one). To raise it, change that map size: “Religions that can be founded”. Players can choose yours by name. A computer player tries its civilization’s “Preferred religion” first. If that religion is taken, it looks for an available religion that no civilization in the game prefers, checking the game’s own religions before new ones.';

/**
 * The one religion a civilization's "Preferred religion" rows give it, in words: the game reads only the row of the
 * lowest religion number (CvCivilizationInfo::GetReligion, CvInfos.cpp 2148-2160), and the game's own come first (1 to 13,
 * Religions.csv), then this mod's, in the order the mod writes them (its items' order). Undefined for none.
 */
export function religionUsed(types: readonly string[], project: ModProject | undefined, prefix: string): { type: string; name: string } | undefined {
  const own = (project?.components ?? []).filter((c) => isNew(c, 'religion'));
  const rank = (t: string) => {
    const g = DB_RELIGIONS.findIndex((x) => x.type === t);
    if (g >= 0) return g;
    const o = own.findIndex((c) => componentTypeName('religion', c, prefix) === t);
    return o >= 0 ? DB_RELIGIONS.length + o : Number.MAX_SAFE_INTEGER;
  };
  const best = [...types].sort((a, b) => rank(a) - rank(b))[0];
  if (!best) return undefined;
  const name = DB_RELIGIONS.find((x) => x.type === best)?.label ?? own.find((c) => componentTypeName('religion', c, prefix) === best)?.name.trim() ?? best;
  return { type: best, name };
}

/** The English names of the game's religions, lower case (the Civilopedia also lists them by name: CivilopediaScreen.lua 1320). */
export const GAME_RELIGION_NAMES: ReadonlyMap<string, string> = new Map([...DB_RELIGIONS.map((r) => [r.label.toLowerCase(), r.label] as const), ['pantheon', 'Pantheon']]);
