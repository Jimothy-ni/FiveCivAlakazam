/**
 * The plan for a project's "Maps and media" files (ModProject.pack): which files go into the mod and where, the SQL
 * that links each to what uses it (a building's art, a unit model, a leader scene, a text icon, music), the map entry
 * points, and the errors and warnings that stop or qualify the export. Browser-safe; build.ts writes the files.
 */

import type { CivilizationComponent, ModComponent, ModProject } from './types';
import { isTweak, isNew } from './types';
import { componentTypeName, fragmentAmong, leaderTypeName, modMark, normalizeTypePrefix, ownFileName, toTypeFragment } from './ids';
import { BUILDING_ART_WHY, RENAME_FILE, mapPath, extension, isProjectPack, purposes, readFromSource, supportsPurpose, type PackFile } from './packFiles';
import { mapIntoVfs, mapEntryPoint, mapSql, mapProblems } from './mapPacks';
import { sqlQuote as q } from './emit/ops';
import { FIVE_CAM_STAMP, renderSqlScript } from './emit/sql';
import { modelSql, unitVariations } from './modelArt';
import { columnLabel } from './schema/tableFields';
import { BASE_CIVILIZATIONS, ERAS } from './schema/civ5data';
import type { GeneratedTextFile } from './generate/shared';
import { soundIdForScript } from './art/audio';
import { isGameSound3d, isSound3dName } from './schema/gameSounds3d';
import { followedMusicTag, gameMusicTag } from './civilizationMusic';
import { freeSoundtrackNumbers, gameSoundtrack, isGameSound2d, isSound2dName, musicSounds, soundWords } from './schema/gameSounds2d';
import type { GameSoundtrackMood } from './schema/gameSounds2d.generated';
import { mapScriptWarnings, openEndWords, scriptIsWhole } from './mapScriptInfo';
import { readText } from './fileText';
import { quotedName } from './format';

/**
 * A recording's file as the mod writes it, with the mod's mark (ids.ts `ownFileName`): the game finds a sound by its file
 * name alone (Audio_Sounds.FileName). `all`: the mod's recordings, so two named in another alphabet get names of their own.
 */
export function soundFileStem(guid: string, name: string, all: readonly string[] = [name]): string {
  const words = (file: string) => file.slice(0, file.lastIndexOf('.'));
  return ownFileName(guid, fragmentAmong(words(name), all.map(words)));
}

/**
 * The music tag a civilization music recording sets (Civilizations.SoundtrackTag). The program builds the names it
 * plays from it: SONG_<tag>_PEACE_n and SONG_<tag>_WAR_n (exe 0x5a3ee8 "SONG_%s_%s_%d"), comparing in any case
 * (Polynesia's tag "Aztec" plays SONG_AZTEC_…). Three kinds of tag (art-sounds-map-scripts.md, "A civilization music tag"):
 * - none given: the civilization's own Type without CIVILIZATION_, as the program itself uses for a civilization with no
 *   tag (exe 0x5a3eac), with the mod's mark in front, so it never takes a game set's names or another mod's;
 * - a game music set's tag (an older file's "Aztec", or "Plays with the game's … music"): kept as the game writes it,
 *   and the recordings take the numbers the game's set leaves free, the ones it skips first (`gameSet`,
 *   freeSoundtrackNumbers); several civilizations of the mod may add to one game set, numbered on across them;
 * - other words (an older file's own music name): the mod's mark in front.
 */
export function musicTag(mark: string, tag: string | undefined, civType?: string): { tag: string; gameSet?: { peace: GameSoundtrackMood; war: GameSoundtrackMood } } {
  const given = tag?.trim();
  const game = gameSoundtrack(given);
  if (game) return { tag: game.tag, gameSet: { peace: game.peace, war: game.war } };
  if (given) return { tag: toTypeFragment(`${mark}_${given}`) };
  return { tag: `${mark}_${toTypeFragment((civType ?? 'MUSIC').replace(/^CIVILIZATION_/, ''))}` };
}

/** Whether a use reads the file's name in `tag`: a building's art name, a set of music, the sound a model plays. */
export const takesTag = (purpose: PackFile['purpose']) => purpose === 'building' || purpose === 'track' || purpose === 'unitSound';

/**
 * The name a file keeps when its use changes. A use that reads no name leaves it as it is (a supporting file still
 * holds the name of its old use); a model's sound takes only a model's sound name, and music never takes one.
 */
export function tagForPurpose(purpose: PackFile['purpose'], tag: string | undefined): string | undefined {
  const ofModel = !!tag && (isSound3dName(tag) || isSound2dName(tag));
  return (purpose === 'unitSound' && !ofModel) || (purpose === 'track' && ofModel) ? undefined : tag;
}

/** A model sound's level: a voice or an effect, as set, else from its name (the game's voices are named VOX or SPEECH). */
export function soundLevel(file: Pick<PackFile, 'level' | 'tag'>): 'voice' | 'effect' {
  return file.level ?? (/(?:^|_)(?:VOX|SPEECH|VOICE)(?:_|$)/.test(file.tag ?? '') ? 'voice' : 'effect');
}

/**
 * The rows of a model's sound, as the game's own of its kind. A unit model's 3D sound: GAME_SFX, a voice at 35-60
 * (MaoriWarrior3DScripts.xml 387-394, 124 of the game's VOX sounds), a weapon or other effect at 65-90 (426 of its weapon
 * sounds). A leader scene's 2D sound: its speech GAME_SPEECH at 95 (172 of the game's AS2D_LEADER_SPEECH_ sounds), its
 * other sounds GAME_SFX at 50 (the commonest of its AS2D_LEADER_SFX_ volumes after 30 and 40). INSERT OR REPLACE: two mods may ship the same model and its names; a
 * plain INSERT would then fail and lose every row after it in the file.
 */
function modelSoundSql(sound: string, id: string, fileStem: string, level: 'voice' | 'effect'): string[] {
  const threeD = sound.startsWith('AS3D_');
  const [type, min, max] = threeD ? ['GAME_SFX', ...(level === 'voice' ? [35, 60] : [65, 90])] : level === 'voice' ? ['GAME_SPEECH', 95, 95] : ['GAME_SFX', 50, 50];
  return [`INSERT OR REPLACE INTO Audio_Sounds (SoundID,FileName,LoadType) VALUES (${q(id)},${q(fileStem)},'DynamicResident');`,
    `INSERT OR REPLACE INTO ${threeD ? 'Audio_3DSounds' : 'Audio_2DSounds'} (ScriptID,SoundID,SoundType,MinVolume,MaxVolume) VALUES (${q(sound)},${q(id)},${q(String(type))},${min},${max});`];
}

/**
 * The Audio_Sounds id of a model's sound: the mod's mark and the whole name the model gives it. With only what
 * follows AS2D_ or AS3D_, a 2D and a 3D sound of one name, or a game sound of the other kind, would share one row, and
 * the last file written would play for both.
 */
const modelSoundId = (mark: string, sound: string) => `SND_${mark}_${sound}`;

/** A problem with a file under Maps and media: its message, and the file it is about (its "Go to" opens that file). */
interface PackIssue { severity: 'error' | 'warning'; message: string; file?: string }

export function packTargets(project: ModProject, purpose: PackFile['purpose']) {
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const result = project.components.flatMap(c => {
    if (!supportsPurpose(c, purpose)) return [];
    const type = isTweak(c) ? c.row.existing : purpose === 'scene' && isNew(c, 'civilization')
      ? leaderTypeName(c, prefix) : componentTypeName(c.area, c, prefix);
    return [{ value: c.id, label: c.name, area: String(c.area), type }];
  });
  if (purpose === 'music') for (const era of ERAS) result.push({ value: era.type, label: era.label, type: era.type, area: 'era' });
  return result;
}

function sceneChoice(civ: CivilizationComponent) {
  if (civ.ext.leader.assets.scene) return 'clear “Leader picture”';
  const { borrowSceneFromLeader, borrowArtFromCiv } = civ.ext;
  if (borrowSceneFromLeader && borrowSceneFromLeader !== BASE_CIVILIZATIONS.find(b => b.civ === borrowArtFromCiv)?.leader) {
    return 'set “Use a different leader scene” to “Follows Looks like”';
  }
}

/** Use only scene jobs that passed the same checks as the media SQL. */
export function importedLeaderScene(pack: ReturnType<typeof planPack> | undefined, target: string) {
  return pack?.jobs.find(({file}) => file.purpose === 'scene' && file.target === target)?.file.name;
}

function artConflict(c: ModComponent, purpose: PackFile['purpose'], guidedFlags: Set<string>) {
  if (purpose === 'scene') {
    if (isNew(c, 'civilization')) return sceneChoice(c);
    if (c.assets.scene) return 'clear “Leader picture”';
  }
  const set = (key: string) => c.columns[key] !== undefined && c.columns[key] !== '';
  if (purpose === 'building' && set('ArtDefineTag')) return `clear “${columnLabel('Buildings', 'ArtDefineTag')}”`;
  if (purpose !== 'model') return;
  if (c.area === 'unit') {
    if (set('UnitArtInfo')) return `clear “${columnLabel('Units', 'UnitArtInfo')}”`;
    for (const column of unitVariations) {
      if (!set(column)) continue;
      const value = c.columns[column];
      if (value !== false && value !== 0 && value !== '0') return `set “${columnLabel('Units', column)}” to No or leave it empty because this model has no variants`;
      guidedFlags.add(column);
    }
  } else if (set('ArtDefineTag')) return 'clear the 3D model';
}

const isRecording = (name: string) => ['wav','ogg','mp3'].includes(extension(name));
/** A recording the mod registers under a name of its own (a supporting one keeps its file's name). */
const isRegisteredRecording = (f: PackFile) => isRecording(f.name) && (f.purpose === 'music' || f.purpose === 'track' || f.purpose === 'unitSound');

export type MapEntry = NonNullable<ReturnType<typeof mapEntryPoint>>;
interface PackJob { file: PackFile; path: string; vfs: boolean }
export const mapsOf = (files: PackFile[], guid: string) => files.flatMap(f =>
  f.purpose === 'map' && f.map ? [{ pack:f.map, fileName:writtenMapPath(guid, f.name) }] : []);

/**
 * A map as the mod writes it, with the mod's mark (ids.ts `ownFileName`): setup matches a map to its sizes by file name
 * only (SelectMapType.lua 193-205, SelectMapSize.lua 46 and 111), so a map named like the game's or another mod's would be
 * hidden behind it or taken for it.
 */
export function writtenMapPath(guid: string, name: string): string {
  const dot = name.lastIndexOf('.');
  return mapPath(ownFileName(guid, name.slice(0, dot)) + name.slice(dot));
}

/**
 * What is wrong with a script as the project folder holds it now, asked at export: it may have been damaged or cut short
 * since 5CAM read what it tells setup (`file.mapInfo`, at import and each time the project opens). Null for a good one.
 */
export function scriptProblem(file: PackFile, bytes: Uint8Array): string | null {
  if (extension(file.name) !== 'lua') return null;
  const { text } = readText(bytes);
  const again = 'remove it in Maps and media, then add a good copy.';
  // Known since it was added or the project opened: planPack says so already.
  if (!scriptIsWhole(text)) return file.mapInfo?.open ? null : `${openEndWords(file.name)} Check the script, or ${again} The mod was made with the file as it is.`;
  if (file.mapInfo && JSON.stringify(readFromSource(file.name, text).mapInfo) !== JSON.stringify({ ...file.mapInfo, open: undefined })) {
    return `${file.name} may not work in the game: the copy in the project folder is no longer the script 5CAM read, and tells the setup screen something else. If you changed it yourself, close the project and open it again. If not, it may be damaged: ${again} The mod was made with the file as it is.`;
  }
  return null;
}

export function planPack(project: ModProject) {
  const jobs: PackJob[] = [];
  const text: GeneratedTextFile[] = [];
  const entries: MapEntry[] = [];
  const issues: PackIssue[] = [];
  /** Each registered recording: its file, the name the game plays it by, and its Audio_Sounds id. */
  const audioScripts: { name: string; script: string; sound: string }[] = [];
  const result = { jobs, text, entries, issues, audioScripts };
  const warn = (message: string, file?: string) => {
    issues.push({ severity: 'warning', message, ...(file ? { file } : {}) });
  };
  const error = (message: string, file?: string) => {
    issues.push({ severity: 'error', message, ...(file ? { file } : {}) });
  };
  const pack = project.pack;
  if (!pack) return result;
  if (!isProjectPack(pack)) {
    error('The list of maps and media in this project’s file is damaged, so none of it can go into the mod. Open an earlier copy of the project.');
    return result;
  }
  const { guid } = project.properties;
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  // In front of every name these files add to the game, for a change to a game item too: two mods may share a prefix.
  const mark = modMark(guid);
  const maps = mapsOf(pack.files, project.properties.guid);
  const included = new Set(pack.files.map(f => f.name.toLowerCase()));
  const used = new Set<string>();
  const scripts: string[] = [];
  const unique = (key: string, message: string, file?: string) => {
    if (used.has(key.toLowerCase())) error(message, file);
    used.add(key.toLowerCase());
  };
  // Every recording the mod registers is written under one file name, its stem with the mod's mark (soundFileStem): two
  // recordings of one stem (Roar.ogg and Roar.wav) would be one file to the game.
  const stems = new Map<string, string[]>();
  const recordings = pack.files.filter((f) => isRegisteredRecording(f)).map((f) => f.name);
  const stem = (name: string) => {
    const key = soundFileStem(guid, name, recordings);
    stems.set(key, [...(stems.get(key) ?? []), name]);
    return key;
  };
  // Civilization music: each civilization's one tag, and the civilizations that use each tag, by game name (two
  // changes may be about one civilization), with what the user calls each.
  const tags = new Map<string, Map<string, string>>();
  const musicTargets = new Map(packTargets(project, 'track').map((t) => [t.value, t.type]));
  /** Says, above a file's lines in MediaAndMaps.sql, what they do. */
  const note = (words: string) => scripts.push(`-- ${words.replace(/\s+/g, ' ')}`);
  for (const file of pack.files) {
    const { name, purpose, sourceAssetId } = file;
    const ext = extension(name);
    const absent = file.references?.filter(r => !included.has(r.toLowerCase()));
    if (absent?.length) warn(`${name} uses ${absent.length === 1 ? 'a file that is not in the mod' : 'files that are not in the mod'}: ${absent.join(', ')}. Add ${absent.length === 1 ? 'it' : 'each one'}, unless the game already has it.`, name);
    const fail = (message: string) => error(`${name}: ${message}`, name);
    if (!project.assets.some(a => a.id === sourceAssetId && a.fileName === sourceAssetId + '.pack')) fail('Import this file again.');
    if (file.mapInfo?.open) warn(`${openEndWords(name)} Check the script, or remove it in Maps and media and add a good copy.`, name);
    if (purpose === 'map' && file.map) {
      const path = writtenMapPath(guid, name);
      for (const issue of mapProblems(file.map,path,mark,maps)) fail(issue);
      if (file.mapInfo) for (const w of mapScriptWarnings(file.mapInfo)) warn(`${name}: ${w}`, name);
      const entry = mapEntryPoint(file.map,path);
      if (entry) entries.push(entry);
      const mapRows = mapSql(file.map,path,mark,maps);
      if (mapRows) note(`${name}: its place in the game’s list of maps.`);
      scripts.push(mapRows);
      jobs.push({file, path, vfs:mapIntoVfs(file.map,path)});
      continue;
    }
    const audio = isRecording(name);
    // A recording the mod registers is written under a name of the mod's own (soundFileStem); a supporting script goes
    // with the mod's scripts, not its art.
    const registered = isRegisteredRecording(file);
    const folder = audio ? 'Audio/' : ext === 'lua' ? 'Lua/' : 'Art/';
    if (purpose !== 'glyph' && purpose !== 'scene') jobs.push({file, path: folder + (registered ? `${stem(name)}.${ext}` : name), vfs:true});
    if (ext === 'ftsxml' && file.sounds) for (const sound of file.sounds) {
      // A family the game fills in when it plays it (AS3D_UNIT_X_FOOT_$(TERRAIN), $(WEAPON)): one recording cannot
      // stand for it, so one of the model's own is said, not offered.
      if (sound.includes('$(') && !isGameSound3d(sound)) {
        warn(`${name} plays ${sound}, a family of sounds the game picks by the ground or weapon when it plays it. 5CAM cannot record a family: give the trigger one name of its own, or use one of the game’s families (such as AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)).`, name);
        continue;
      }
      const own = (isSound3dName(sound) && !isGameSound3d(sound)) || (isSound2dName(sound) && !isGameSound2d(sound));
      if (!own) continue;
      if (!pack.files.some((f) => f.purpose === 'unitSound' && f.tag === sound)) warn(`${name} plays “${soundWords(sound, prefix)}” (${sound}), which the game does not have: add a recording for it as “${purposes.unitSound}”, or the model is silent there.`, name);
    }
    if (purpose === 'unitSound') {
      if (!audio) { fail('Choose a WAV, MP3 or Ogg recording.'); continue; }
      const sound = file.tag?.trim() ?? '';
      if (!isSound3dName(sound) && !isSound2dName(sound)) { fail('Choose the name the model’s trigger file gives this sound, such as AS3D_UNIT_WOLF_ATTACK.'); continue; }
      if (isGameSound3d(sound) || isGameSound2d(sound)) { fail(`${sound} is the game’s own sound: the game plays it already. Choose a name of the model’s own.`); continue; }
      unique('model:' + sound, `${sound} has two recordings. Keep one.`, name);
      if (!pack.files.some((f) => f.sounds?.includes(sound))) warn(`No trigger file of this mod plays “${soundWords(sound, prefix)}” (${sound}): add the model’s .ftsxml, or nothing plays ${name}.`, name);
      // As the game's own (modelSoundSql).
      const id = modelSoundId(mark, sound);
      note(`${name}: a sound of a model, by the name its trigger file gives it.`);
      scripts.push(...modelSoundSql(sound, id, soundFileStem(guid, name, recordings), soundLevel(file)));
      audioScripts.push({ name, script: sound, sound: id });
      continue;
    }

    if (purpose === 'support') continue;
    const target = packTargets(project,purpose).find(o => o.value === file.target);
    if (!target?.type) { fail('Choose the item that uses this file, under “Use for”.'); continue; }
    const { area, type } = target;
    const key = q(type);
    if (purpose !== 'music' && purpose !== 'track') unique(purpose + ':' + type, `Choose one ${purpose} for ${target.label}.`, name);
    // A pack link names one component, but another change may edit the same game row.
    const guidedFlags = new Set<string>();
    if (purpose === 'glyph') {
      // The font icon sets the item's IconString in MediaAndMaps.sql, which runs last, so the file wins over a value the
      // item holds. Not an error to clear: the editors hide that setting for a resource and a religion (tableFields
      // resources.ts, religions.ts: their reason points here, to this file), so a beginner could not clear
      // it; only an older or hand-made file holds one. Said, with what is replaced. Not named by a label: the setting
      // has none (columnLabel gives the humanized "Icon string"), since no box shows it.
      for (const c of project.components) {
        if (c.id !== file.target && !(isTweak(c) && c.area === area && c.row.existing === type)) continue;
        const held = c.columns.IconString;
        if (held === undefined || held === '' || held === null) continue;
        warn(`${name}: ${quotedName(c.name)} also has a small icon in text of its own, from an older or hand-made project file, which no box shows (Modders: IconString ${String(held)}). This file’s icon is used instead. To keep the other one, choose “Supporting file” for this file in Maps and media.`, name);
      }
    }
    if (purpose === 'building' || purpose === 'scene' || purpose === 'model') {
      let conflict = false;
      for (const c of project.components) {
        if (c.id !== file.target && !(isTweak(c) && c.area === area && c.row.existing === type)) continue;
        const fix = artConflict(c, purpose, guidedFlags);
        if (fix) {
          fail(`To use this file, open ${quotedName(c.name)} and ${fix}. To keep the item’s settings, choose “Supporting file” in Maps and media.`);
          conflict = true;
        }
      }
      if (conflict) continue;
    }
    switch (purpose) {
      case 'model':
        if (ext !== 'fxsxml') fail('Choose the model description ending in .fxsxml.');
        if (file.scale !== undefined && !(file.scale > 0)) fail('Use a scale above zero.');
        note(`${name}: the 3D model of ${target.label}. Its art definitions are copied from the ones it had.`);
        scripts.push(...modelSql(area,type,name,mark,file.scale,guidedFlags));
        break;
      case 'building':
        if (ext !== 'xml' || !file.tag?.trim()) fail('Choose a building art definition XML and enter its art name.');
        note(`${name}: the 3D model of ${target.label}.`);
        scripts.push(`UPDATE Buildings SET ArtDefineTag=${q(file.tag ?? '')} WHERE Type=${key};`);
        warn(`${name}: ${BUILDING_ART_WHY}`, name);
        break;
      case 'scene':
        if (ext !== 'xml' || file.hasLeaderScene === false) {
          fail('Choose XML with a LeaderScene element or switch this file to “Supporting file”.');
          break;
        }
        jobs.push({file, path:'Art/' + name, vfs:true});
        if (area === 'leader') {
          note(`${name}: the scene of ${target.label} in diplomacy.`);
          scripts.push(`UPDATE Leaders SET ArtDefineTag=${q(name)} WHERE Type=${key};`);
        }
        break;
      case 'glyph': {
        if (ext !== 'png') fail('Choose a PNG image.');
        // With the mod's mark, as its other files: two mods giving Iron an icon must not share one.
        const base = ownFileName(guid, 'Font_' + toTypeFragment(type));
        const texture = q('ICON_FONT_TEXTURE_' + base.toUpperCase());
        const icon = 'ICON_' + mark + '_' + toTypeFragment(type);
        jobs.push({ file, path:'Art/' + base + '.dds', vfs:true });
        text.push({path:'Art/' + base + '.ggxml', importIntoVFS:true, updateDatabase:false, content:fontIconGgxml(base + '.dds')});
        note(`${name}: the small picture of ${target.label} in lines of text. Its file, its name in texts, and the item that uses it.`);
        scripts.push(`INSERT INTO IconFontTextures (IconFontTexture,IconFontTextureFile) VALUES (${texture},${q(base)});`,
          `INSERT INTO IconFontMapping (IconName,IconMapping,IconFontTexture) VALUES (${q(icon)},1,${texture});`,
          `UPDATE ${area === 'religion' ? 'Religions' : 'Resources'} SET IconString=${q('['+icon+']')} WHERE Type=${key};`);
        break;
      }
      case 'music': {
        if (!audio) fail('Choose a WAV, MP3 or Ogg recording.');
        const fileStem = soundFileStem(guid, name, recordings);
        const id = 'AS2D_' + fileStem;
        const soundId = soundIdForScript(id);
        audioScripts.push({ name, script: id, sound: soundId });
        const script = q(id);
        const sound = q(soundId);
        // Unconfirmed: neither the game's code nor its program names Era_Soundtracks, and the game's own 120 rows name
        // scripts no sound file defines (art-sounds-map-scripts.md, "Era music"). Game test G418.
        note(`${name}: music of ${target.label}.`);
        scripts.push(`INSERT INTO Audio_Sounds (SoundID,FileName,LoadType) VALUES (${sound},${q(fileStem)},'Streamed');`,
          `INSERT INTO Audio_2DSounds (ScriptID,SoundID,SoundType,MinVolume,MaxVolume,IsMusic) VALUES (${script},${sound},'GAME_MUSIC',50,50,1);`,
          `INSERT INTO Era_Soundtracks (EraType,SoundTrack) VALUES (${key},${script});`);
        break;
      }
      case 'track': {
        // The game plays a civilization's music by its tag: SONG_<tag>_PEACE_n and SONG_<tag>_WAR_n (musicTag;
        // AztecAudio2DScripts.xml 9-16: GAME_MUSIC, volume 40, music, priority 1). Numbered from 1 per tag and mood, or
        // after the game's own when the tag is a game set's.
        if (!audio) fail('Choose a WAV, MP3 or Ogg recording.');
        const { tag, gameSet } = musicTag(mark, file.tag, type);
        const others = pack.files.filter((f) => f.purpose === 'track' && musicTargets.get(f.target) === type);
        if (others.some((f) => musicTag(mark, f.tag, type).tag !== tag)) fail(`Give every music recording of ${target.label} the same “Plays with” choice.`);
        if (others[0] === file && !gameSet) tags.set(tag, new Map([...(tags.get(tag) ?? []), [type, target.label || 'Unnamed item']]));
        const mood = file.mood === 'war' ? 'WAR' : 'PEACE';
        const sameMood = (f: PackFile) => (f.mood === 'war' ? 'WAR' : 'PEACE') === mood;
        let n: number;
        if (gameSet) {
          // Every recording of the mod added to this game set and mood, whichever civilization adds it, in file order.
          const adding = pack.files.filter((f) => f.purpose === 'track' && sameMood(f) && musicTag(mark, f.tag).tag === tag);
          const at = adding.indexOf(file);
          n = freeSoundtrackNumbers(gameSet[mood === 'WAR' ? 'war' : 'peace'], at + 1)[at]!;
        } else n = others.filter(sameMood).indexOf(file) + 1;
        const id = `SONG_${tag}_${mood}_${n}`;
        // A game set's recording gets the mark in its sound's id too, so it cannot meet one of the game's.
        const sound = gameSet ? `SND_${mark}_${tag}_${mood}_${n}` : `SND_${tag}_${mood}_${n}`;
        audioScripts.push({ name, script: id, sound });
        // A game set's SONG_ name is the game's kind of name, which another mod may add too (its own "Plays with"):
        // INSERT OR REPLACE, so that mod's row never stops this file (the last mod loaded wins the number).
        const insert = gameSet ? 'INSERT OR REPLACE' : 'INSERT';
        note(`${name}: music of ${target.label} at ${mood === 'WAR' ? 'war' : 'peace'}.`);
        scripts.push(`${insert} INTO Audio_Sounds (SoundID,FileName,LoadType) VALUES (${q(sound)},${q(soundFileStem(guid, name, recordings))},'Streamed');`,
          `${insert} INTO Audio_2DSounds (ScriptID,SoundID,SoundType,MinVolume,MaxVolume,IsMusic,Priority) VALUES (${q(id)},${q(sound)},'GAME_MUSIC',40,40,1,1);`);
        if (others[0] === file) scripts.push(`UPDATE Civilizations SET SoundtrackTag=${q(tag)} WHERE Type=${key};`);
        break;
      }
    }
  }
  // A civilization with recordings for one mood only: its own tag names no music in the other, where the game would play
  // nothing. That mood gets the game's own sounds under its tag (none copied): its music choice's, or what it follows.
  for (const type of new Set(pack.files.filter((f) => f.purpose === 'track').map((f) => musicTargets.get(f.target)))) {
    if (!type) continue;
    const own = pack.files.filter((f) => f.purpose === 'track' && musicTargets.get(f.target) === type);
    const { tag, gameSet } = musicTag(mark, own[0]!.tag, type);
    const missing = own.every((f) => f.mood === 'war') ? 'peace' : own.every((f) => f.mood !== 'war') ? 'war' : undefined;
    if (gameSet || !missing) continue;
    const civs = project.components.filter((c) => musicTargets.get(c.id) === type);
    const chosen = civs.map((c) => c.columns.SoundtrackTag).filter((t): t is string => typeof t === 'string' && t !== '').at(-1);
    const made = civs.find((c) => isNew(c, 'civilization'));
    const sounds = musicSounds(chosen ?? (made && isNew(made, 'civilization') ? followedMusicTag(made) : gameMusicTag(type)), missing);
    if (sounds.length > 0) scripts.push(`-- At ${missing} it has no recording: the game’s own sounds play, under its tag.`);
    sounds.forEach((sound, i) => scripts.push(`INSERT OR REPLACE INTO Audio_2DSounds (ScriptID,SoundID,SoundType,MinVolume,MaxVolume,IsMusic,Priority) VALUES (${q(`SONG_${tag}_${missing.toUpperCase()}_${i + 1}`)},${q(sound)},'GAME_MUSIC',40,40,1,1);`));
  }
  // Two civilizations of one own tag would write the same SONG_ names twice: the second insert fails, and every row
  // after it in the file is lost. A set of the mod's own is one civilization's; a game set may be added to by several
  // (numbered on across them, above).
  for (const [tag, civs] of tags) {
    if (civs.size > 1) error(`${[...civs.values()].map((c) => quotedName(c)).join(' and ')} would play the same music (Modders: ${tag}). Give each civilization its own music: choose a different “Plays with” on one of them.`);
  }
  for (const [fileStem, names] of stems) {
    if (names.length > 1) error(`${names.join(' and ')} would be one file in the mod (Modders: ${fileStem}): the game finds a sound by its name without the ending. ${RENAME_FILE}`, names[1]);
  }
  // Two registrations of one id would leave one file for both, or stop the file of SQL. Model sounds and civilization
  // music are named by the app, era music by its file: the file is what can be renamed. Two under one
  // name the game plays (a model's sound twice, one tag on two civilizations, one file name) are said by its own check.
  const bySound = new Map<string, (typeof audioScripts)[number]>();
  for (const one of audioScripts) {
    const { name, script, sound } = one;
    const first = bySound.get(sound);
    if (!first) { bySound.set(sound, one); continue; }
    if (first.script === script) continue;
    const era = pack.files.find((f) => f.purpose === 'music' && (f.name === first.name || f.name === name))?.name ?? name;
    error(`${first.name} and ${name} would be one sound in the game (Modders: ${sound}), so only one of them would play. Rename ${era} and add it again.`, era);
  }
  // A recording the mod registers is checked by its stem above.
  const registeredJob = (job: PackJob) => ['music', 'track', 'unitSound'].includes(job.file.purpose) && ['wav', 'ogg', 'mp3'].includes(extension(job.file.name));
  for (const job of jobs) if (!registeredJob(job)) unique('file:' + job.path.split('/').pop(), `Two files use ${job.file.name}. ${RENAME_FILE}`, job.file.name);
  if (scripts.some(Boolean)) text.push({path:'SQL/MediaAndMaps.sql', updateDatabase:true, content:renderSqlScript({ header: `${FIVE_CAM_STAMP}\nWhat the files under Maps and media need in the game’s data.`, statements: scripts.filter(Boolean) })});
  return result;
}

/**
 * The glyph file for one 22×22 font icon. Its shape is the game's own: Assets/DLC/Expansion2/UI/Fonts/Font Icons/
 * FontIcons_Expansion2.ggxml (and FontIcons_DLC_07.ggxml, a two-glyph sheet) — a `<textures>` wrapper sized to the
 * sheet, one unnamed `<style>` with one layer, and `<glyph ch= … a= b= c= originx= originy=>` with b the advance and
 * originy the glyph height. The DLC file's `<toolonly>` block is for Firaxis's font tool, and Expansion2's file has none.
 */
export function fontIconGgxml(textureFile: string): string {
  return ['<?xml version="1.0" encoding="UTF-8" ?>',
    '<glyphgen>',
    '  <textures width="22" height="22">',
    `    <texture name="" src="${textureFile}" allowcolor="1" alloweffects="1" inuse="1" />`,
    '  </textures>',
    '  <styles count="1">',
    '    <style name="">',
    '      <layers count="1">',
    '        <layer tex="" />',
    '      </layers>',
    '    </style>',
    '  </styles>',
    '  <glyphs fudgeadv="0" ascadj="-6" spacing="0" count="1" height="0" ascent="0" descent="0">',
    '    <glyph ch="1" u="0" v="0" width="22" height="22" a="0" b="22" c="0" originx="0" originy="22" />',
    '  </glyphs>',
    '</glyphgen>',
    ''].join('\r\n');
}
