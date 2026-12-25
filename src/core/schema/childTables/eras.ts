/**
 * Era child tables, worded by hand. The spoken lines have an editor; the
 * other two lists have the reasons they are not changed. A new era starts with the rows of the era it is
 * based on.
 *
 * What reads them (CvGameCoreDLL_Expansion2 and the game's files):
 * - Era_NewEraVOs: CvEraInfo::CacheResults reads them (CvInfos.cpp 6557-6575) and hands them to the game's program
 *   (CvDllEraInfo.cpp 90-97, GetNumEraVOs and GetEraVO); each names a sound the game defines
 *   (Sounds/XML/Era_SpeechAudio2DScripts.xml). When the program plays one is game test G480.
 * - Era_Soundtracks, Era_CitySoundscapes: no line of the game's code, Lua or program (CivilizationV.exe's strings) names
 *   either table, and the game's own rows name sounds no sound file defines (AS2D_ANCIENT_SOUNDTRACK_1, AS2D_BACH_…,
 *   ASSS_CITY_…: only CIV5Eras.xml has them). Era music is G418 (art-sounds-map-scripts.md, "Era music is probably silent").
 */

import { BASE_CHILD } from '../baseRows.generated';
import { baseChildRows } from '../baseRows';
import { ERAS } from '../civ5data';
import type { ColumnChoices } from '../tableFields/types';
import type { ChildTableSpecPatch } from './types';

/** The game's values of one column of an era list, grouped by the era that has them (a value in several eras, under each). */
function byEra(table: string, column: string, label: (value: string) => string): ColumnChoices {
  const eras = Object.keys(BASE_CHILD[table]?.rows ?? {});
  return {
    groups: ERAS.filter((e) => eras.includes(e.type)).map((e) => ({
      label: `${e.label} era`,
      options: [...new Set(baseChildRows(table, e.type).map((r) => String(r[column] ?? '')))].filter(Boolean).map((value) => ({ value, label: label(value) })),
    })),
  };
}

/** The era a spoken line's name gives, in words (the lines say ATOMIC and FUTURE where the Types say POSTMODERN and FUTURE). */
const ERA_WORDS: Readonly<Record<string, string>> = { ...Object.fromEntries(ERAS.map((e) => [e.type.replace(/^ERA_/, ''), e.label])), ATOMIC: 'Atomic' };

/** "Classical era speech 2" for AS2D_ERA_SPEECH_CLASSICAL_ERA02. */
const speechWords = (v: string) => {
  const m = /^AS2D_ERA_SPEECH_([A-Z]+)_ERA0*(\d+)$/.exec(v);
  return m ? `${ERA_WORDS[m[1]!] ?? m[1]!.toLowerCase()} era speech ${m[2]}` : v;
};

/** A track's name in words: "Bach allegro" for AS2D_BACH_ALLEGRO, "Ancient soundtrack 1". */
const trackWords = (v: string) => {
  const w = v.replace(/^AS2D_/, '').split('_').filter(Boolean).join(' ').toLowerCase();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : v;
};

/** "Small" for CITYSIZE_SMALL. */
const sizeWords = (v: string) => {
  const w = v.replace(/^CITYSIZE_/, '').toLowerCase();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : v;
};

/** "the ancient large-city sound" for ASSS_CITY_ANCIENT_LARGE_SELECT_AMB. */
const citySoundWords = (v: string) => {
  const m = /^ASSS_CITY_([A-Z]+)_(SMALL|MEDIUM|LARGE)_/.exec(v);
  return m ? `the ${m[1]!.toLowerCase()} ${m[2]!.toLowerCase()}-city sound` : v;
};

/** Why an era's music is shown but not changed (listPlacement.ts, tweaks.ts): the evidence, in a beginner's words. */
const MUSIC_UNREAD = 'the game’s code, its screens and its program never name this list, and the game’s own tracks here name music no sound file of the game has.';
export const ERA_MUSIC_REASON = /* game test G418 */ `Probably plays nothing: ${MUSIC_UNREAD} For music of your own, give a civilization music under Maps and media.`;

/** Why an era's city sounds are shown but not changed. */
const CITY_SOUND_UNREAD = 'the game’s own city sounds here name sounds no sound file of the game has.';
export const ERA_CITY_SOUND_REASON = `Probably plays nothing: the game’s code, its screens and its program never name this list, and ${CITY_SOUND_UNREAD}`;

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Era_Soundtracks',
    add: 'Add a track',
    label: 'Music',
    hint: `Probably plays nothing. For music of your own, use Maps and media.\nThese are the tracks of this era, by the game’s names, but ${MUSIC_UNREAD} There you give a civilization music.`,
    columns: [{ column: 'SoundTrack', label: 'Track' }],
    describe: (row) => trackWords(String(row.SoundTrack ?? '')),
  },
  {
    table: 'Era_NewEraVOs',
    add: 'Add a spoken line',
    label: 'Spoken lines for reaching it',
    hint:
      'For a player who reaches this era. When the game plays them: not tried in a game yet.\nYou pick from the lines the game has for its eras. Whether it plays one of them or all is not known either. The Ancient era has none. A new era starts with the lines of the era it is based on.',
    columns: [{ column: 'VOScript', label: 'Spoken line', kind: 'ref', ref: byEra('Era_NewEraVOs', 'VOScript', speechWords), required: true }],
  },
  {
    table: 'Era_CitySoundscapes',
    add: 'Add a city sound',
    label: 'City sounds',
    hint: `Probably plays nothing: nothing in the game reads this list.\nIt names the background sound of a small, medium and large city in this era, but ${CITY_SOUND_UNREAD}`,
    columns: [
      { column: 'CitySizeType', label: 'City size' },
      { column: 'SoundscapeScript', label: 'Sound' },
    ],
    describe: (row) => `${sizeWords(String(row.CitySizeType ?? ''))} city: ${citySoundWords(String(row.SoundscapeScript ?? ''))}`,
  },
];
