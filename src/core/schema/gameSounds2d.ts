/**
 * The game's own 2D sounds, music sets and soundscapes, read from ./gameSounds2d.generated.ts
 * (tools/extract-civ5-2d-sounds.mjs, from the game's sound XML: the all-DLC export holds no sound row). docs/reference/game-code/art-sounds-map-scripts.md.
 *
 * Browser-safe; the names are decoded once, on first use.
 */

import { GAME_SOUNDS_2D_PACKED, GAME_LEADER_THEMES, GAME_SOUNDSCAPES, GAME_SOUNDTRACKS, GAME_SOUNDTRACKS_ALIKE, type GameSoundscape, type GameSoundtrackMood } from './gameSounds2d.generated';
import { decodeFrontCoded } from './gameTextKeys';

let names: ReadonlySet<string> | undefined;

function gameSounds2d(): ReadonlySet<string> {
  return (names ??= new Set(decodeFrontCoded(GAME_SOUNDS_2D_PACKED, 'AS2D_')));
}

/** A 2D sound name the game defines (the program finds a sound by its name in any case, so compared in capitals). */
export const isGameSound2d = (name: string) => gameSounds2d().has(name.toUpperCase());

/** The shape of a 2D sound name a mod may give: AS2D_ and capitals, digits, underscores. */
export const isSound2dName = (name: string) => /^AS2D_[A-Z0-9_]+$/.test(name);

/**
 * A game civilization music set by its tag (Civilizations.SoundtrackTag; the program builds SONG_<tag>_PEACE_n and
 * SONG_<tag>_WAR_n, case-insensitively: Polynesia's tag is "Aztec"), with the highest number of each mood.
 */
export function gameSoundtrack(tag: string | undefined): { tag: string; peace: GameSoundtrackMood; war: GameSoundtrackMood } | undefined {
  const key = tag?.trim().toUpperCase();
  const set = key ? GAME_SOUNDTRACKS[key] : undefined;
  return set && key ? { tag: key, ...set } : undefined;
}

/**
 * The numbers a mod's recordings take in a game music set's mood, in order: first the numbers the game skips
 * (Aztec, Inca, Iroquois, Maya and Shoshone peace music has no 8), then on from its highest. The program finds a mood's highest number in steps
 * of ten and then counts back (art-sounds-map-scripts.md), so a gap stops nothing and both kinds of number play.
 */
export function freeSoundtrackNumbers(mood: GameSoundtrackMood, count: number): number[] {
  const out = mood.missing.slice(0, count);
  for (let n = mood.max + 1; out.length < count; n++) out.push(n);
  return out;
}

/**
 * "No music" in a civilization's music box: a tag no recording has, so the program finds SONG_NONE_PEACE_1 nowhere and
 * leaves the list empty. (A blank tag would name the civilization's own Type instead, which on a game civilization is
 * its own music.)
 */
export const NO_MUSIC = 'NONE';

/**
 * The music a civilization can be given: the game's civilizations share four sets of recordings, so there are four
 * choices and none. Each is valued by a tag of the base game's own, which every player has whatever they own
 * (Polynesia's own "Aztec" as the game writes it).
 */
export const MUSIC_CHOICES: readonly { value: string; label: string }[] = [
  { value: 'ENGLAND', label: 'European (as England, Russia and America)' },
  { value: 'ARABIA', label: 'Middle Eastern and African (as Arabia, Egypt and the Zulus)' },
  { value: 'CHINA', label: 'Asian (as China, Japan and India)' },
  { value: 'Aztec', label: 'Native American (as the Aztecs, the Inca and Polynesia)' },
  { value: NO_MUSIC, label: 'None' },
];

/** The music choice a tag, in any case, comes to ("Russia" is the European one), or undefined for a set the game does not have. */
export function musicChoice(tag: unknown): { value: string; label: string } | undefined {
  if (typeof tag !== 'string') return undefined;
  const key = tag.trim().toUpperCase();
  const tags = GAME_SOUNDTRACKS_ALIKE.find((a) => a.tags.includes(key))?.tags ?? [key];
  return MUSIC_CHOICES.find((c) => tags.includes(c.value.toUpperCase()));
}

/**
 * The tag that plays a game civilization's music: its own (its SoundtrackTag, Polynesia's "Aztec", or its Type without
 * CIVILIZATION_, as the program reads it), or the base game's set of the same recordings for a civilization that comes
 * with an expansion or a pack, so that a player without it hears the same.
 */
export function musicTagOf(civType: string, soundtrackTag?: unknown): string | undefined {
  const tag = typeof soundtrackTag === 'string' && soundtrackTag ? soundtrackTag : civType.replace(/^CIVILIZATION_/, '');
  const alike = GAME_SOUNDTRACKS_ALIKE.find((a) => a.tags.includes(tag.toUpperCase()));
  return alike?.base.includes(tag.toUpperCase()) ? tag : musicChoice(tag)?.value;
}

/** The sounds of a game music set's mood, by any tag that plays it: SND_EUROPE_WAR_1 and so on; none for NO_MUSIC or an unknown tag. */
export function musicSounds(tag: string | undefined, mood: 'peace' | 'war'): string[] {
  const set = GAME_SOUNDTRACKS_ALIKE.find((a) => a.tags.includes(tag?.toUpperCase() ?? ''));
  return (set?.[mood] ?? []).flatMap(([prefix, first, last]) => Array.from({ length: last - first + 1 }, (_, i) => `${prefix}${first + i}`));
}

/** A game leader's theme in diplomacy: the sound the game itself plays for it and how loud, or undefined for a leader the game does not have. */
export function leaderThemeSound(leaderType: string, mood: 'peace' | 'war'): { sound: string; volume: number } | undefined {
  const key = leaderType.replace(/^LEADER_/, '');
  const theme = GAME_LEADER_THEMES[key];
  return theme && { sound: `SND_LEADER_MUSIC_${theme.sound ?? key}_${mood === 'peace' ? 'PEACE' : 'WAR'}`, volume: theme[mood] };
}

/** One of the game's soundscapes (Sounds/XML/AudioSoundscapeScripts.xml) by its ScriptID. */
export const gameSoundscape = (id: string | number | undefined): GameSoundscape | undefined =>
  typeof id === 'string' ? GAME_SOUNDSCAPES.find((s) => s.id === id) : undefined;

/**
 * The game's music sets in words, for "Plays with" on a civilization music recording: each set by its tag, named by the
 * civilization whose Type it is (America's SONG_AMERICA_…, the program's fallback for a civilization with no tag), or
 * the city-states' and barbarians'.
 */
export function gameSoundtrackChoices(civLabel: (civType: string) => string | undefined): { value: string; label: string }[] {
  return Object.keys(GAME_SOUNDTRACKS).map((tag) => {
    const who = tag === 'MINORS' ? 'city-states' : tag === 'BARBARIANS' ? 'barbarians' : civLabel(`CIVILIZATION_${tag}`) ?? tag.charAt(0) + tag.slice(1).toLowerCase();
    return { value: tag, label: `These and the game’s music of ${who}` };
  }).sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * A readable name for a model's sound: its words without the AS2D_/AS3D_, UNIT_ or LEADER_ (and SPEECH_ or SFX_) parts and
 * the mod's prefix ("Wolf attack voice" for AS3D_UNIT_RV_WOLF_ATTACK_VOX with the prefix RV).
 */
export function soundWords(name: string, prefix = ''): string {
  let rest = name.replace(/^AS[23]D_/, '').replace(/^(?:UNIT|LEADER)_/, '').replace(/^(?:SPEECH|SFX)_/, '');
  if (prefix && rest.startsWith(prefix + '_')) rest = rest.slice(prefix.length + 1);
  const words = rest.replace(/(?:^|_)VOX(?=_|$)/g, '_VOICE').split('_').filter(Boolean).join(' ').toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
}
