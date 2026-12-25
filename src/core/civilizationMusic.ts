/**
 * A civilization's two kinds of music while it has no recordings of its own: the music on the map, at peace and at war
 * (Civilizations.SoundtrackTag), and its leader's theme in diplomacy (docs/reference/game-code/art-sounds-map-scripts.md,
 * "A civilization with no music"). The mod only names the game's own sounds. Browser-safe.
 */

import { borrowedLook } from './generate/order';
import { BASE_MAIN } from './schema/baseRows.generated';
import { BASE_CIVILIZATIONS } from './schema/civ5data';
import { DB_CIVILIZATIONS } from './schema/civ5db.generated';
import { packageWords } from './schema/packages';
import { gameSoundtrack, musicChoice, musicTagOf, NO_MUSIC } from './schema/gameSounds2d';
import type { CivilizationComponent, ModProject } from './types';

/** The tag that plays a game civilization's music (schema/gameSounds2d.ts musicTagOf). */
export const gameMusicTag = (civType: string): string | undefined => musicTagOf(civType, BASE_MAIN.Civilizations?.rows[civType]?.SoundtrackTag);

/** The music tag a new civilization has while its music box is blank: its "Looks like" civilization's. */
export const followedMusicTag = (civ: CivilizationComponent): string | undefined => gameMusicTag(borrowedLook(civ).civ);

/** Which moods an item has music of its own for. */
interface OwnMoods { peace: boolean; war: boolean }

/**
 * The moods an item's own recordings under Maps and media play in on the map. Recordings added to one of the game's sets
 * ("Plays with") bring that set's own for both. packPlan.ts writes their names, and the game's for a mood they leave out.
 */
export function ownMusicMoods(project: Pick<ModProject, 'pack'> | null | undefined, componentId: string): OwnMoods {
  const own = (project?.pack?.files ?? []).filter((f) => f.purpose === 'track' && f.target === componentId);
  const set = own.some((f) => gameSoundtrack(f.tag));
  return { peace: set || own.some((f) => f.mood !== 'war'), war: set || own.some((f) => f.mood === 'war') };
}

/** The moods a new civilization has a leader's theme of its own for. */
export const ownThemeMoods = (civ: CivilizationComponent): OwnMoods => ({ peace: !!civ.assets.peaceMusic, war: !!civ.assets.warMusic });

/** What plays, in words: a choice, its own recordings, or one of each. */
export function musicWords(choice: string, own: OwnMoods): string {
  if (own.peace && own.war) return 'its own recordings';
  if (!own.peace && !own.war) return choice;
  return own.peace ? `its own recordings at peace; at war: ${choice}` : `its own recordings at war; at peace: ${choice}`;
}

/** The note under a music box while recordings of its own play instead of its choice, in one mood or both. */
export function ownMusicNote(own: OwnMoods, where: string): string | undefined {
  if (own.peace && own.war) return `Its own recordings ${where} play instead of this choice.`;
  if (own.peace || own.war) return `This choice plays only at ${own.peace ? 'war' : 'peace'}. At ${own.peace ? 'peace' : 'war'} its own recordings ${where} play.`;
  return undefined;
}

/** A music tag in words: the game's set, or another mod's by its tag. */
export const gameSoundtrackWords = (tag: unknown): string => musicChoice(tag)?.label ?? `another mod’s, “${String(tag)}”`;

/** The music a new civilization has on the map while it has no recordings: its own choice, or that of the civilization it looks like. */
export function soundtrackOf(civ: CivilizationComponent): { tag: string | undefined; words: string; chosen: boolean } {
  const own = civ.columns.SoundtrackTag;
  const chosen = typeof own === 'string' && own !== '';
  const tag = chosen ? own : followedMusicTag(civ);
  return { tag, words: gameSoundtrackWords(tag), chosen };
}

/** The leaders whose theme a new leader can have, and none. */
export const LEADER_MUSIC_CHOICES: readonly { value: string; label: string }[] = [...BASE_CIVILIZATIONS.map((c) => ({ value: c.leader, label: c.label })), { value: NO_MUSIC, label: 'None' }];

/** A base game leader for each set of music, whose theme stands in for that of a leader of an expansion or a pack. */
const NEAREST: Readonly<Record<string, string>> = { ENGLAND: 'LEADER_ELIZABETH', ARABIA: 'LEADER_HARUN_AL_RASHID', CHINA: 'LEADER_WU_ZETIAN', Aztec: 'LEADER_MONTEZUMA' };

/**
 * The game leader whose theme a new leader has in diplomacy: the chosen one, else the one whose scene it has; undefined for
 * none. `standIn`: for a leader who comes with an expansion or a pack, the base game leader heard by a player without it.
 */
export function leaderTheme(civ: CivilizationComponent): { leader: string; standIn?: string | undefined } | undefined {
  const leader = civ.ext.leaderMusic || borrowedLook(civ).leader;
  if (leader === NO_MUSIC) return undefined;
  const from = DB_CIVILIZATIONS.find((c) => c.leader === leader);
  return { leader, standIn: from?.requiresPackage ? NEAREST[musicChoice(gameMusicTag(from.type))?.value ?? 'ENGLAND'] : undefined };
}

/** That theme in words: whose it is, and whose a player without the pack of that leader hears. */
export function leaderThemeWords(civ: CivilizationComponent): string {
  const theme = leaderTheme(civ);
  if (!theme) return 'None';
  const themeOf = (leader: string) => LEADER_MUSIC_CHOICES.find((o) => o.value === leader)?.label ?? leader;
  // Brave New World is what every mod here is made for, so its leaders' stand-ins are not worth a word.
  const pack = theme.standIn ? DB_CIVILIZATIONS.find((c) => c.leader === theme.leader)?.requiresPackage : undefined;
  return themeOf(theme.leader) + (pack && !pack.includes('Brave New World') ? `; players without the ${packageWords(pack)} hear ${themeOf(theme.standIn!)}` : '');
}
