/**
 * The World Congress in words and rules: the editors' intros, a congress name's blanks, the
 * rows a new World Congress project writes beside its own, and the order special sessions must keep. One source for
 * the editor, the generator, the preview and the checks. What the game does with each part is read in its code
 * (docs/reference/game-code/ruins-victories-congress.md, Part I and "More on victories and the World Congress"); none of it has
 * been tried in a game yet (game tests G280-G298). Browser-safe, no React.
 */

import type { ModComponent, ModProject } from '../types';
import { isNew } from '../types';
import { componentTypeName, ownFileName, toFileFragment } from '../ids';
import { BASE_MAIN } from './baseRows.generated';
import { DB_LEAGUE_PROJECTS, DB_RESOLUTIONS } from './civ5db.generated';
import { ERAS } from './civ5data';
import { CONGRESS_PICTURES, NAME_BLANKS } from './victoryCongressWords';
import { changePictureName, pictureKindOf } from '../art/pictures';

export const RESOLUTION_INTRO =
  'A new resolution the World Congress can vote on.\nMembers vote Yea or Nay, the only vote an ordinary resolution can pass on; if one of its effects works on something the proposer picks (a civilization, a luxury, a religion or an ideology), the proposer picks it, and one resolution can ask for only one kind of pick. Its effects apply to every member, city-states included. It starts as the resolution you pick under Based on.';

export const LEAGUE_SESSION_INTRO =
  'A new special session of the World Congress, held when the world reaches its era.\nIt can hold a vote at once, and until the next session it sets the delegates and how often the Congress meets. The game holds sessions in the order of its list, and a new one comes after the game’s four, so it must be held in an era after the last of them (the Atomic Era): the Information Era, or a later era of this mod. It starts as the session you pick under Based on.';

export const LEAGUE_NAME_INTRO =
  'Another name the World Congress can take: each time its host changes, the game draws one of the names at random.\nWrite [number] where the count of sessions the host has held in a row goes (“1st”, “2nd”… up to the 10th; after that nothing is shown) and [city] where the host’s capital goes, for example “[number] Assembly of [city]”. Once it becomes the United Nations, that name is used instead.';

export const LEAGUE_PROJECT_INTRO =
  'A new World Congress project, like the World’s Fair.\nOnce a resolution starts it, every civilization can put production into it in its cities, under “Other” in the production list, and when the total reaches its cost each gets the rewards its share earned. It comes with its own city focus for that, and with a resolution that starts it, copied from those of the project it is based on (named like it, needing the same technology); make a World Congress resolution that starts it to use that one instead. Computer players like a new project less than the game’s three, which they know by name. It starts as the project you pick under Based on.';

export const LEAGUE_REWARD_INTRO =
  'A reward a World Congress project gives for a share of its cost. Pick it as one of a project’s three rewards.\nIt starts as the reward you pick under Based on.';

/** A blank as typed, in any case ([Number], [CITY]). */
const blankRe = (b: 'number' | 'city') => new RegExp(NAME_BLANKS[b].typed.replace(/[[\]]/g, '\\$&'), 'gi');

/** A congress name's blanks as typed, and the game's markup each becomes (a translation's shape, languages.ts `TextShape`). */
export const LEAGUE_NAME_BLANKS: Readonly<Record<string, string>> = { [NAME_BLANKS.number.typed]: NAME_BLANKS.number.game, [NAME_BLANKS.city.typed]: NAME_BLANKS.city.game };

/** A congress name as the game's text: [number] and [city] (any case) become the game's two blanks. */
export function leagueNameText(words: string): string {
  return words.replace(blankRe('number'), NAME_BLANKS.number.game).replace(blankRe('city'), NAME_BLANKS.city.game);
}

/** A congress name as players read it: "1st Senate of (the host’s capital)". */
export function leagueNameWords(words: string): string {
  return words.replace(blankRe('number'), '1st').replace(blankRe('city'), '(the host’s capital)');
}

/** The blanks a congress name's words lack ([city], [number]): none is required, but without [city] every congress has the same name. */
function missingBlanks(words: string): ('number' | 'city')[] {
  return (['number', 'city'] as const).filter((b) => !blankRe(b).test(words));
}

/** The warning a congress name's words get when they lack a blank (validation, for a new name and a renamed game one alike). */
export function blanksWarning(words: string): string | undefined {
  const missing = missingBlanks(words);
  if (missing.length === 0) return undefined;
  return `its words have no ${missing.map((b) => NAME_BLANKS[b].typed).join(' or ')}, so ${missing.includes('city') ? 'every congress of this name looks the same, whoever hosts it' : 'it shows no count of the host’s sessions'}.`;
}

/** The file a new special session's or project's own picture is written to, or undefined when it has none (one source for the generator and the item view). */
export function congressPictureFile(c: ModComponent, guid: string): string | undefined {
  if (!isNew(c, 'leagueSession') && !isNew(c, 'leagueProject')) return undefined;
  const pic = CONGRESS_PICTURES[c.area];
  return c.assets[pic.place] ? `${ownFileName(guid, `${pic.file}_${toFileFragment(c)}`)}.dds` : undefined;
}

/**
 * The file a change's own picture is written to for one column of its row (generate/tweak.ts): a game victory's,
 * session's or project's, and a Great Work slot's, a kind of city-state's or an influence level's
 * (art/pictures.ts `changePictureName`); undefined for a column no picture of the change writes. `places` are the
 * change's area's pictures with the column each writes for its row (areas.ts `assetColumn`).
 */
export function changePictureFile(c: ModComponent, guid: string, column: string, places: readonly { place: string; column: string }[]): string | undefined {
  if (!('existing' in c.row)) return undefined;
  for (const p of places) {
    const kind = pictureKindOf(p.place);
    if (p.column !== column || !c.assets[p.place] || !kind) continue;
    const name = changePictureName(kind, toFileFragment(c), guid);
    if (name) return name;
  }
  return undefined;
}

/** The city focus a new World Congress project writes for itself (its Type). */
export const projectProcessType = (projectType: string) => `${projectType}_CITY_FOCUS`;
/** The resolution a new World Congress project writes to start it (its Type). */
export const projectResolutionType = (projectType: string) => `RESOLUTION_${projectType}`;

/** The game's project a project of this mod comes from, through this mod's own (its base chain), or undefined. */
function gameProjectOf(project: ModProject | undefined, base: string, prefix: string, seen = new Set<string>()): string | undefined {
  if (DB_LEAGUE_PROJECTS.some((p) => p.type === base)) return base;
  if (seen.has(base)) return undefined;
  seen.add(base);
  const own = (project?.components ?? []).find((c) => isNew(c, 'leagueProject') && componentTypeName('leagueProject', c, prefix) === base);
  return own && isNew(own, 'leagueProject') ? gameProjectOf(project, own.row.new, prefix, seen) : undefined;
}

/**
 * The game's rows a new World Congress project copies for its own city focus and starting resolution: those of the
 * game's project it comes from (through this mod's projects it is based on), so neither depends on the order the
 * mod's files run in. Undefined parts when the chain reaches no game project.
 */
export function projectCompanions(project: ModProject | undefined, base: string, prefix: string): { process: string | undefined; resolution: string | undefined } {
  const game = DB_LEAGUE_PROJECTS.find((p) => p.type === gameProjectOf(project, base, prefix));
  if (!game) return { process: undefined, resolution: undefined };
  const resolution = Object.entries(BASE_MAIN.Resolutions?.rows ?? {}).find(([, r]) => r.LeagueProjectEnabled === game.type)?.[0];
  return { process: game.process, resolution };
}

/**
 * What starts a World Congress project of this mod: this mod's resolutions that name it (`own`), else the one it writes
 * for itself. A game project is started by the game's resolution naming it, and by any of this mod's.
 */
export function projectStarter(project: ModProject | undefined, projectType: string): { own: ModComponent[] } {
  const own = (project?.components ?? []).filter((c) => (isNew(c, 'resolution') || (c.area === 'resolution' && 'existing' in c.row)) && c.columns.LeagueProjectEnabled === projectType);
  return { own };
}

/** An era's place in the game's order (its index; this mod's eras come after the game's, in their order in the mod). */
export function eraRank(era: string | undefined, project: ModProject | undefined, prefix: string): number | undefined {
  if (!era) return undefined;
  const game = ERAS.findIndex((e) => e.type === era);
  if (game >= 0) return game;
  const own = (project?.components ?? []).filter((c) => isNew(c, 'era'));
  const i = own.findIndex((c) => componentTypeName('era', c, prefix) === era);
  return i >= 0 ? ERAS.length + i : undefined;
}

/** A game resolution's name ("World Leader"). */
export function resolutionName(type: string): string | undefined {
  return DB_RESOLUTIONS.find((r) => r.type === type)?.label;
}
