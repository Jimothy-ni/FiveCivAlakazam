/**
 * Brave New World sound registrations. The game looks up diplomacy music by leader type, other
 * scripts by a column.
 */
import { type AudioPlace, audioPlaces, soundIdForScript } from '../art/audio';
import { renderGameDataXml } from '../emit/xml';
import { sqlQuote } from '../emit/ops';
import { baseRow } from '../schema/baseRows';
import { gameSoundscape, leaderThemeSound } from '../schema/gameSounds2d';
import type { GameSoundscape } from '../schema/gameSounds2d.generated';
import { MUSIC, PAINTING } from '../schema/greatWorks';
import { tweakTargetInfo } from '../schema/tweaks';
import { modMark, ownFileName } from '../ids';
import { isTweak, type ModComponent, type TweakTarget } from '../types';
import type { Ctx, GeneratedTextFile } from './shared';

/** A soundscape a recording is an element of (an item's background sound on the map). */
interface SoundscapeElement {
  /** The soundscape's ScriptID (ASSS_5CAM_<the item's Type>, the mod's mark in front of a game item's). */
  id: string;
  /** Its place among the soundscape's elements, from 0. */
  index: number;
  /** The looping background (IsSoundBed), else a sound played now and then. */
  bed: boolean;
  /** Its priority over another soundscape in view (the game's: features 6, terrains 1). */
  priority: number;
  /**
   * The game soundscape this one stands in for, on a change to a game terrain or feature: its volume and distance,
   * and its elements this item gives no recording for, written beside the item's own (`addAmbience`).
   */
  game?: GameSoundscape | undefined;
}

export interface AudioJob {
  componentId: string;
  assetId: string;
  label: string;
  path: string;
  script: string;
  /** Audio_Sounds.FileName: the file without .wav, which the game finds by this name alone. */
  file: string;
  /** Audio_Sounds.SoundID, when not the script's own (soundIdForScript). */
  sound?: string | undefined;
  soundType: 'GAME_MUSIC' | 'GAME_SPEECH' | 'GAME_MUSIC_STINGS' | 'GAME_AMBIENCE' | 'GAME_SFX';
  volume: number;
  /** The highest volume, when it differs (a now-and-then sound, 40 to 50 as the game's birds). */
  maxVolume?: number | undefined;
  looping?: boolean | undefined;
  /** How far the music is turned down while it plays (Audio_2DSounds.TaperSoundtrackVolume): a wonder quote's 0.0. */
  taper?: number | undefined;
  /**
   * Its script is a name the game owns (a game leader's diplomacy sound, found by the leader's Type): written apart, with
   * INSERT OR REPLACE (`gameNamedSoundsFile`), so another mod's row of the same name never rolls back the rest.
   */
  shared?: boolean | undefined;
  /** Audio_Sounds.LoadType: music Streamed, a soundscape's bed Resident (as the game's ten beds), the rest DynamicResident. */
  load?: 'Resident' | undefined;
  soundscape?: SoundscapeElement | undefined;
}

type Owner = ModComponent;

function settings(c: Owner, place: AudioPlace, type: string): Pick<AudioJob, 'script' | 'soundType' | 'volume' | 'maxVolume' | 'looping' | 'taper' | 'load'> {
  switch (place) {
    case 'peaceMusic':
    case 'warMusic':
      return { script: leaderMusicScript(type, place === 'peaceMusic' ? 'peace' : 'war'), soundType: 'GAME_MUSIC', volume: 50 };
    case 'narration':
      return { script: `AS2D_5CAM_DOM_${type}`, soundType: 'GAME_SPEECH', volume: 80 };
    case 'wonderAudio':
      // The music stops for the quote: all 29 of the game's wonder quotes set 0.0 (Wonder_SpeechAudio2DScripts.xml 102 …).
      return { script: `AS2D_5CAM_WONDER_${type}`, soundType: 'GAME_MUSIC_STINGS', volume: 85, taper: 0 };
    // A background sound on the map (AudioSoundscapeScripts.xml, Audio2DScripts.xml 405-432): the bed loops at 65 and is
    // loaded Resident, as the game's ten beds (AudioDefines.xml, SND_AMBIENCE_FOREST_BED 1151-1155); the birds play at 30-50.
    case 'ambience':
      return { script: `AS2D_5CAM_AMBIENCE_${type}`, soundType: 'GAME_AMBIENCE', volume: 65, looping: true, load: 'Resident' };
    case 'ambienceSound':
      return { script: `AS2D_5CAM_AMBIENCE_SOUND_${type}`, soundType: 'GAME_AMBIENCE', volume: 40, maxVolume: 50 };
    // A leader's background sound in diplomacy, by the name the program builds from the leader's Type (art/audio.ts):
    // GAME_SFX, looping, 25 (5 of the game's 11 such sounds read here; its others 20-60).
    case 'leaderAmbience':
      return { script: `AS2D_AMBIENCE_${type}_AMBIENCE`, soundType: 'GAME_SFX', volume: 25, looping: true };
    // A unit's selection sounds (art/audio.ts): GAME_SFX at 75 and 50, as the game's AS2D_SELECT_ and AS2D_BIRTH_.
    case 'selectSound':
      return { script: `AS2D_5CAM_SELECT_${type}`, soundType: 'GAME_SFX', volume: 75 };
    case 'firstSelectSound':
      return { script: `AS2D_5CAM_BIRTH_${type}`, soundType: 'GAME_SFX', volume: 50 };
    case 'workAudio': {
      const kind = c.columns.GreatWorkClassType;
      const soundType = kind === MUSIC ? 'GAME_MUSIC' : kind === PAINTING ? 'GAME_MUSIC_STINGS' : 'GAME_SPEECH';
      return { script: `AS2D_5CAM_WORK_${type}`, soundType, volume: kind === MUSIC ? 50 : 80 };
    }
  }
}

/**
 * The name a recording's ids are built from: the item's Type, with the mod's mark in front for a game item (a change),
 * so a change's sound never takes a name the game or another mod uses.
 */
function idToken(ctx: Ctx, c: Owner, type: string): string {
  return isTweak(c) ? `${modMark(ctx.project.properties.guid)}_${type}` : type;
}

/** Use the same stable, prefix-aware type as the item's generator, never a picked file name. */
export function addAudio(ctx: Ctx, c: Owner, place: AudioPlace, type: string, soundscape?: SoundscapeElement): string | null {
  const assetId = c.assets[place];
  if (!assetId) return null;
  const { label } = audioPlaces(c.area, isTweak(c) ? 'existing' : 'new').find((slot) => slot.place === place)!;
  // A leader's diplomacy sound is found by the program by the leader's own Type: its script keeps the Type as it is,
  // and only its sound and file take the mod's mark (a game leader's script is the game's own name).
  const fixed = place === 'leaderAmbience';
  const config = settings(c, place, fixed ? type : idToken(ctx, c, type));
  // The game finds a sound's file by its name alone, so every one carries the mod's mark.
  const guid = ctx.project.properties.guid;
  const file = ownFileName(guid, config.script.replace(/^AS2D_(?:5CAM_)?/, ''));
  const shared = fixed && isTweak(c);
  ctx.audioJobs.push({ componentId: c.id, assetId, label, path: `Audio/${file}.wav`, file, ...config, ...(shared ? { sound: `SND_${file}`, shared: true } : {}), ...(soundscape ? { soundscape } : {}) });
  return config.script;
}

/**
 * An item's own background sound on the map (a terrain, a feature or natural wonder, an improvement): a soundscape of
 * its recordings, the looping one first. Its id, for the item's WorldSoundscapeAudioScript, or null with none.
 * docs/reference/game-code/art-sounds-map-scripts.md "Audio_SoundScapes".
 *
 * On a change to a game item with a soundscape of its own (a forest's ASSS_AMBIENCE_FOREST: its bed and its birds),
 * the new soundscape keeps the game's volume and distance and every game element of a kind the change gives no
 * recording for: a now-and-then sound alone keeps the game's background, a background alone keeps the game's birds.
 */
export function addAmbience(ctx: Ctx, c: Owner, type: string): string | null {
  const id = `ASSS_5CAM_${idToken(ctx, c, type)}`;
  const game = isTweak(c) ? gameSoundscape(baseRow(tweakTargetInfo(c.area as TweakTarget).table, c.row.existing)?.WorldSoundscapeAudioScript) : undefined;
  const priority = game?.priority ?? (c.area === 'terrain' ? 1 : 6);
  let index = 0;
  const offered = new Set(audioPlaces(c.area, isTweak(c) ? 'existing' : 'new').map((slot) => slot.place));
  for (const place of ['ambience', 'ambienceSound'] as const) {
    // A recording at a place its area does not have (a hand edit) is not written: validation says so (strayParts).
    if (!c.assets[place] || !offered.has(place)) continue;
    addAudio(ctx, c, place, type, { id, index: index++, bed: place === 'ambience', priority, game });
  }
  if (index > 0 && game) ctx.keptSoundscapes.push({ id, game, bed: !!c.assets.ambience && offered.has('ambience'), sound: !!c.assets.ambienceSound && offered.has('ambienceSound'), from: index });
  return index > 0 ? id : null;
}

/** A game soundscape a change stands in for, and which of its own recordings it gives (`addAmbience`). */
export interface KeptSoundscape { id: string; game: GameSoundscape; bed: boolean; sound: boolean; from: number }

/** The script a leader's theme in diplomacy plays by: the program builds it from the leader's Type. */
const leaderMusicScript = (type: string, mood: 'peace' | 'war') => `AS2D_LEADER_MUSIC_${type.replace(/^LEADER_/, '')}_${mood === 'peace' ? 'PEACE' : 'WAR'}`;

/**
 * A new leader's theme in diplomacy where it has no recording of its own: its script plays the very sound a game leader's
 * does, so no recording is copied. For a leader of an expansion or a pack the player lacks, the stand-in's (asked as the mod loads).
 */
export function leaderThemeSql(leaderType: string, theme: { leader: string; standIn?: string | undefined }, moods: readonly ('peace' | 'war')[]): string[] {
  return moods.flatMap((mood) => {
    const row = (leader: string, where = '') => {
      const game = leaderThemeSound(leader, mood);
      return game ? [`INSERT OR REPLACE INTO Audio_2DSounds (ScriptID, SoundID, SoundType, MinVolume, MaxVolume, IsMusic) SELECT ${sqlQuote(leaderMusicScript(leaderType, mood))}, ${sqlQuote(game.sound)}, 'GAME_MUSIC', ${game.volume}, ${game.volume}, 1${where};`] : [];
    };
    if (!theme.standIn) return row(theme.leader);
    const there = `EXISTS (SELECT 1 FROM Leaders WHERE Type = ${sqlQuote(theme.leader)})`;
    return [...row(theme.leader, ` WHERE ${there}`), ...row(theme.standIn, ` WHERE NOT ${there}`)];
  });
}

/** The Audio_Sounds and Audio_2DSounds rows of the recordings. */
function soundRows(jobs: readonly AudioJob[]) {
  const sounds = jobs.map(({ script, soundType, sound, file, load }) => ({
    SoundID: sound ?? soundIdForScript(script),
    FileName: file,
    LoadType: soundType === 'GAME_MUSIC' ? 'Streamed' : load ?? 'DynamicResident',
  }));
  const scripts = jobs.map(({ script, soundType, volume, maxVolume, looping, taper }, i) => ({
    ScriptID: script,
    SoundID: sounds[i]!.SoundID,
    SoundType: soundType,
    MinVolume: volume,
    MaxVolume: maxVolume ?? volume,
    IsMusic: soundType === 'GAME_MUSIC',
    ...(looping ? { Looping: true } : {}),
    ...(taper !== undefined ? { TaperSoundtrackVolume: taper.toFixed(1) } : {}),
  }));
  return { sounds, scripts };
}

/**
 * The recordings under a name the game owns (`AudioJob.shared`), in a file of their own with INSERT OR REPLACE: a game
 * leader's diplomacy sound has the game's name, which another mod or a second 5CAM mod
 * may write too. A plain row in XML/Audio.xml would then fail and roll back every sound of this mod.
 */
export function gameNamedSoundsFile(jobs: readonly AudioJob[]): GeneratedTextFile[] {
  const shared = jobs.filter((j) => j.shared);
  if (shared.length === 0) return [];
  const { sounds, scripts } = soundRows(shared);
  const value = (v: string | number | boolean) => (typeof v === 'boolean' ? (v ? '1' : '0') : typeof v === 'number' ? String(v) : sqlQuote(v));
  const insert = (table: string, row: Record<string, string | number | boolean>) =>
    `INSERT OR REPLACE INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.values(row).map(value).join(',')});`;
  return [{
    path: 'SQL/GameNamedSounds.sql',
    updateDatabase: true,
    content: `-- Sounds under names the game owns (a game leader's diplomacy sound): another mod may write the same name.\n${[...sounds.map((r) => insert('Audio_Sounds', r)), ...scripts.map((r) => insert('Audio_2DSounds', r))].join('\n')}\n`,
  }];
}

export function audioFile(allJobs: readonly AudioJob[], kept: readonly KeptSoundscape[] = []): GeneratedTextFile {
  const jobs = allJobs.filter((j) => !j.shared);
  const { sounds, scripts } = soundRows(jobs);
  // The soundscapes of the items' background sounds (Civ5EngineDatabaseSchema.sql 258-279; the game's own in
  // AudioSoundscapeScripts.xml: grid distance 3 to 5, volume 40; a sound now and then every 4 to 10 seconds). A change
  // to a game item's keeps that soundscape's volume and distance.
  const scaped = jobs.filter((j) => j.soundscape);
  const scapes = [...new Map(scaped.map((j) => [j.soundscape!.id, j.soundscape!])).values()].map((s) => ({
    ScriptID: s.id,
    MinVolume: s.game?.minVolume ?? 40,
    MaxVolume: s.game?.maxVolume ?? 40,
    MinGridDistance: s.game?.minGrid ?? 3,
    MaxGridDistance: s.game?.maxGrid ?? 5,
    Priority: s.priority,
  }));
  const elements: Record<string, string | number | boolean>[] = scaped.map(({ soundscape: s }) => ({
    ScriptID: s!.id,
    SoundScapeIndex: s!.index,
    ScriptType: '2D',
    ...(s!.bed ? { IsSoundBed: true } : { MinTimeMustNotPlayAgain: 4000, MaxTimeMustNotPlayAgain: 10000 }),
  }));
  const elementScripts: Record<string, string | number>[] = scaped.map(({ soundscape: s, script }) => ({
    SoundScapeScriptID: s!.id,
    SoundScapeIndex: s!.index,
    ScriptIndex: 0,
    ScriptID: script,
  }));
  // The game elements a change keeps (addAmbience): each of a kind it gives no recording for, after its own.
  for (const k of kept) {
    let index = k.from;
    for (const e of k.game.elements) {
      if (e.bed ? k.bed : k.sound) continue;
      elements.push({
        ScriptID: k.id, SoundScapeIndex: index, ScriptType: e.type,
        ...(e.bed ? { IsSoundBed: true } : { MinTimeMustNotPlayAgain: e.minTime, MaxTimeMustNotPlayAgain: e.maxTime }),
      });
      e.scripts.forEach((script, i) => elementScripts.push({ SoundScapeScriptID: k.id, SoundScapeIndex: index, ScriptIndex: i, ScriptID: script }));
      index++;
    }
  }
  return {
    path: 'XML/Audio.xml',
    updateDatabase: true,
    content: renderGameDataXml([
      { name: 'Audio_Sounds', rows: sounds },
      { name: 'Audio_2DSounds', rows: scripts },
      ...(scapes.length ? [
        { name: 'Audio_SoundScapes', rows: scapes },
        { name: 'Audio_SoundScapeElements', rows: elements },
        { name: 'Audio_SoundScapeElementScripts', rows: elementScripts },
      ] : []),
    ]),
  };
}

/**
 * The bed of every soundscape the mod writes, as the game's program reads it. The program's loader of
 * a soundscape's elements asks for a column named IsBed (CivilizationV_DX11.exe 0x5a2130, after ScriptType,
 * MinTimeMustNotPlayAgain and MaxTimeMustNotPlayAgain), but its own schema names the column IsSoundBed
 * (Civ5EngineDatabaseSchema.sql 271): no row in the database can mark a bed. So two files of their own, each run alone,
 * so a failure in one loses nothing else: the first adds the IsBed column (it fails, harmlessly, when another mod added it
 * first), the second sets it on this mod's beds. IsSoundBed is still written, for a program that reads it. Not yet seen
 * in a game: G431.
 */
export function soundscapeBedFiles(jobs: readonly AudioJob[], kept: readonly KeptSoundscape[] = []): GeneratedTextFile[] {
  const beds = [
    ...jobs.filter((j) => j.soundscape?.bed).map((j) => [j.soundscape!.id, j.soundscape!.index] as const),
    ...kept.filter((k) => !k.bed).flatMap((k) => {
      const at = k.game.elements.filter((e) => !(e.bed ? k.bed : k.sound)).findIndex((e) => e.bed);
      return at < 0 ? [] : [[k.id, k.from + at] as const];
    }),
  ];
  if (beds.length === 0) return [];
  return [
    { path: 'SQL/SoundscapeBedColumn.sql', updateDatabase: true, content: "-- The column the game's program reads a soundscape's bed from (IsBed); its own schema names it IsSoundBed.\nALTER TABLE Audio_SoundScapeElements ADD COLUMN IsBed INTEGER DEFAULT 0;\n" },
    { path: 'SQL/SoundscapeBeds.sql', updateDatabase: true, content: beds.map(([id, index]) => `UPDATE Audio_SoundScapeElements SET IsBed = 1 WHERE ScriptID = ${sqlQuote(id)} AND SoundScapeIndex = ${index};`).join('\n') + '\n' },
  ];
}

/**
 * A unit's own selection sounds (art/audio.ts `unit`): its recordings, and its UnitGameplay2DScripts row naming them.
 * The row is the unit's (the program reads one per unit, exe 0x5a2708); a new unit's is copied from its base, so it is
 * made first only when missing (its copied lists left out), then the recordings' names are set on it. Statements, after
 * the unit's other rows.
 */
export function unitSelectionSql(ctx: Ctx, c: Owner, unitType: string): string[] {
  const sets: string[] = [];
  for (const [place, column] of [['selectSound', 'SelectionSound'], ['firstSelectSound', 'FirstSelectionSound']] as const) {
    const script = addAudio(ctx, c, place, unitType);
    if (script) sets.push(`${column} = ${sqlQuote(script)}`);
  }
  if (sets.length === 0) return [];
  return [
    `-- Its own selection sounds (Maps and media recordings; the game reads the unit's UnitGameplay2DScripts row).`,
    `INSERT OR IGNORE INTO UnitGameplay2DScripts (UnitType) VALUES (${sqlQuote(unitType)});`,
    `UPDATE UnitGameplay2DScripts SET ${sets.join(', ')} WHERE UnitType = ${sqlQuote(unitType)};`,
  ];
}
