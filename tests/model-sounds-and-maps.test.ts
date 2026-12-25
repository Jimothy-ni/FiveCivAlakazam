/**
 * docs/reference/game-code/art-sounds-map-scripts.md: the sound tables a modder writes, the map
 * scripts' declaration, and the names and files of sounds and maps.
 *
 * Every new write is checked row by row on the real database (the all-DLC export, with the game program's own sound
 * tables from tests/fixtures/civ5-schema.json).
 */

import { packErrors, packWarnings } from './support/pack';
import { describe, expect, it } from 'vitest';
import { audioPlaces } from '../src/core/art/audio';
import { encodeClip } from '../src/core/art/soundEdit';
import { buildMod } from '../src/core/build';
import { newImprovement, newTweak, newBuilding } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { checkMapBytes, newMapPack } from '../src/core/mapPacks';
import { mapScriptLines, mapScriptWarnings, readMapScriptInfo } from '../src/core/mapScriptInfo';
import { isProjectPack, triggerSounds, type PackFile } from '../src/core/packFiles';
import { planPack, soundFileStem } from '../src/core/packPlan';
import { areaSpec } from '../src/core/schema/areas';
import { gameSounds3d, isGameSound3d } from '../src/core/schema/gameSounds3d';
import { GAME_SOUNDS_3D_COUNT } from '../src/core/schema/gameSounds3d.generated';
import { allSettings } from '../src/core/settings';
import type { ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { realDb, rows } from './support/civ5dbReal';
import { applyUpdateFiles, freshRealDb } from './support/civ5dbState';
import { markedProject } from './support/ownFiles';

const clip = Buffer.from(encodeClip([new Float32Array([0.5, -0.5])], { start: 0, end: 2, fadeIn: 0, fadeOut: 0, normalize: false }));

function packProject(files: PackFile[]): ModProject {
  const p = markedProject('Sounds', 'A');
  p.properties.typePrefix = 'SND';
  p.pack = { files };
  p.assets = files.map(({ sourceAssetId: id, name }) => ({ id, fileName: id + '.pack', originalName: name, width: 0, height: 0 }));
  return p;
}

/** The mod's database files of a generated project, applied to a fresh real database. */
function applied(p: ModProject) {
  const db = freshRealDb();
  const mod = generateMod(p);
  const errors = applyUpdateFiles(db, mod.files.filter((f) => f.updateDatabase).map((f) => ({ path: f.path, content: f.content })));
  return { db, errors, mod };
}

function withRecordings(p: ModProject, c: ModProject['components'][number], places: string[]) {
  for (const place of places) {
    const id = `${c.id}-${place}`;
    c.assets[place] = id;
    p.assets.push({ id, fileName: `${id}.wav`, originalName: `${place}.wav`, width: 0, height: 0, duration: 2 / 44100 });
  }
}

describe('a unit model’s own sounds (Audio_3DSounds)', () => {
  // The shape of a model's trigger file, written here.
  const trigger = [
    '<trigger_system type="FGrannyTimedTriggerSystem">',
    '  <event_tracks><event_track ec="1100"><track id="1" name="Sound" /></event_track></event_tracks>',
    '  <triggers>',
    '    <trigger type="FTimedTriggerSound" id="1" time="0.1" duration="0" repeat="0" ec="1100" track="1" tier="0" event="AS3D_UNIT_WOLF_ATTACK_VOX" bone="" />',
    '    <trigger type="FTimedTriggerSound" id="2" time="0.2" duration="0" repeat="0" ec="1400" track="1" tier="0" event="AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)" bone="" />',
    '    <trigger type="FTimedTriggerEffect" id="3" time="0.3" ec="1100" track="2" event="AS3D_NOT_A_SOUND" />',
    '    <trigger type="FTimedTriggerSound" id="4" time="0.4" duration="0" repeat="0" ec="1200" track="1" tier="-1" event="AS3D_UNIT_WOLF_DEATH_VOX" bone="" />',
    '    <trigger type="FTimedTriggerSound" id="5" time="0.5" duration="0" repeat="0" ec="1180" track="1" tier="0" event="AS3D_UNIT_WOLF_ATTACK_VOX" bone="" />',
    '    <trigger type="FTimedTriggerSound" id="6" time="0.6" duration="0" repeat="0" ec="1500" track="1" tier="-1" event="AS3D_UNIT_WARRIOR_FORTIFY" bone="" />',
    '  </triggers>',
    '</trigger_system>',
  ].join('\n');

  it('reads the sounds a trigger file plays, and tells the game’s own from the model’s', () => {
    const sounds = triggerSounds(trigger);
    expect(sounds).toEqual(['AS3D_UNIT_WOLF_ATTACK_VOX', 'AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)', 'AS3D_UNIT_WOLF_DEATH_VOX', 'AS3D_UNIT_WARRIOR_FORTIFY']);
    expect(sounds.filter((s) => !isGameSound3d(s))).toEqual(['AS3D_UNIT_WOLF_ATTACK_VOX', 'AS3D_UNIT_WOLF_DEATH_VOX']);
    expect(gameSounds3d().size).toBe(GAME_SOUNDS_3D_COUNT);
    expect(gameSounds3d().has('AS3D_UNIT_MAORI_WARRIOR_ATTACK_VOX_H')).toBe(true);
  });

  it('writes one Audio_Sounds and one Audio_3DSounds row per recording, as the game’s unit voices, and warns about a sound with none', () => {
    const p = packProject([
      { purpose: 'support', name: 'fx_triggers_wolf.ftsxml', target: '', sourceAssetId: 'trig', sounds: triggerSounds(trigger) },
      { purpose: 'unitSound', name: 'Wolf attack.wav', target: '', tag: 'AS3D_UNIT_WOLF_ATTACK_VOX', sourceAssetId: 'atk' },
    ]);
    const plan = planPack(p);
    expect(packErrors(plan)).toEqual([]);
    expect(packWarnings(plan)).toEqual([expect.stringContaining('plays “Wolf death voice” (AS3D_UNIT_WOLF_DEATH_VOX), which the game does not have')]);
    expect(plan.jobs.find((j) => j.file.purpose === 'unitSound')!.path).toBe('Audio/FC_AB12CD34_WOLF_ATTACK.wav');
    const db = realDb(/^(Audio_Sounds|Audio_3DSounds)$/);
    try {
      for (const f of plan.text) db.exec(f.content);
      expect(rows(db, 'SELECT SoundID, FileName, LoadType FROM Audio_Sounds')).toEqual([{ SoundID: 'SND_AB12CD34_AS3D_UNIT_WOLF_ATTACK_VOX', FileName: 'FC_AB12CD34_WOLF_ATTACK', LoadType: 'DynamicResident' }]);
      // A voice (VOX), at the game's unit voices' level.
      expect(rows(db, 'SELECT ScriptID, SoundID, SoundType, MinVolume, MaxVolume FROM Audio_3DSounds')).toEqual([
        { ScriptID: 'AS3D_UNIT_WOLF_ATTACK_VOX', SoundID: 'SND_AB12CD34_AS3D_UNIT_WOLF_ATTACK_VOX', SoundType: 'GAME_SFX', MinVolume: 35, MaxVolume: 60 },
      ]);
    } finally {
      db.close();
    }
    // The .modinfo reloads the sound system and imports the recording under its own name.
    const built = buildMod(p, (id) => (id === 'atk' ? clip : Buffer.from(trigger)));
    const info = String(built.files.find((f) => f.path === built.modinfoFileName)!.content);
    expect(info).toContain('<ReloadAudioSystem>1');
    expect(info).toMatch(/import="1">Audio\/FC_AB12CD34_WOLF_ATTACK\.wav/);
  });

  it('refuses a game sound, a malformed name and a second recording for one name', () => {
    const base = (tag: string, name = 'A.wav', id = 'a'): PackFile => ({ purpose: 'unitSound', name, target: '', tag, sourceAssetId: id });
    expect(packErrors(planPack(packProject([base('AS3D_UNIT_WARRIOR_FORTIFY')]))).join(' ')).toContain('the game’s own sound');
    expect(packErrors(planPack(packProject([base('wolf howl')])))).toEqual(['A.wav: Choose the name the model’s trigger file gives this sound, such as AS3D_UNIT_WOLF_ATTACK.']);
    // Two recordings for one name: said once.
    expect(packErrors(planPack(packProject([base('AS3D_UNIT_WOLF_HOWL'), base('AS3D_UNIT_WOLF_HOWL', 'B.wav', 'b')])))).toEqual(['AS3D_UNIT_WOLF_HOWL has two recordings. Keep one.']);
    // No trigger file plays it: a warning, not an error.
    expect(packWarnings(planPack(packProject([base('AS3D_UNIT_WOLF_HOWL')]))).join(' ')).toContain('No trigger file of this mod plays “Wolf howl” (AS3D_UNIT_WOLF_HOWL)');
  });

  it('keeps the new fields valid in a saved project', () => {
    const p = packProject([{ purpose: 'support', name: 'x.ftsxml', target: '', sourceAssetId: 'x', sounds: ['AS3D_X'] }]);
    expect(isProjectPack(p.pack)).toBe(true);
    expect(isProjectPack({ files: [{ ...p.pack!.files[0]!, sounds: [3] }] })).toBe(false);
    expect(isProjectPack({ files: [{ ...p.pack!.files[0]!, purpose: 'track', mood: 'calm' }] })).toBe(false);
  });
});

describe('a background sound on the map (Audio_SoundScapes and its two lists)', () => {
  it('is offered on a new improvement and a change to a game terrain, feature or improvement, nowhere else', () => {
    expect(areaSpec('improvement', 'new').recordings.map((r) => r.place)).toEqual(['ambience', 'ambienceSound']);
    for (const area of ['terrain', 'feature', 'improvement'] as const) expect(areaSpec(area, 'existing').recordings.map((r) => r.place)).toEqual(['ambience', 'ambienceSound']);
    for (const area of ['building', 'resource', 'civilization'] as const) expect(areaSpec(area, 'existing').recordings).toEqual([]);
    // A game unit's and leader's own recordings are their selection sounds and diplomacy sound.
    expect(areaSpec('unit', 'existing').recordings.map((r) => r.place)).toEqual(['selectSound', 'firstSelectSound']);
    expect(areaSpec('leader', 'existing').recordings.map((r) => r.place)).toEqual(['leaderAmbience']);
    expect(audioPlaces('building').map((r) => r.place)).toEqual(['wonderAudio']);
    const ids = allSettings().filter((s) => s.column === 'WorldSoundscapeAudioScript').map((s) => s.id).sort();
    expect(ids).toEqual([
      'improvement/Improvements.WorldSoundscapeAudioScript#ambience', 'improvement/Improvements.WorldSoundscapeAudioScript#ambienceSound',
      'tweak:feature/Features.WorldSoundscapeAudioScript#ambience', 'tweak:feature/Features.WorldSoundscapeAudioScript#ambienceSound',
      'tweak:improvement/Improvements.WorldSoundscapeAudioScript#ambience', 'tweak:improvement/Improvements.WorldSoundscapeAudioScript#ambienceSound',
      'tweak:terrain/Terrains.WorldSoundscapeAudioScript#ambience', 'tweak:terrain/Terrains.WorldSoundscapeAudioScript#ambienceSound',
    ]);
  });

  it('writes a game terrain’s soundscape row by row, with the mod’s mark, the game’s volume and the bed the program reads', () => {
    const p = markedProject('Grass sounds', 'A', { typePrefix: 'GS' });
    const grass = newTweak('Grassland');
    grass.area = 'terrain';
    grass.row = { existing: 'TERRAIN_GRASS' };
    p.components.push(grass);
    withRecordings(p, grass, ['ambience', 'ambienceSound']);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const { db, errors, mod } = applied(p);
    try {
      expect(errors).toEqual([]);
      expect(rows(db, "SELECT WorldSoundscapeAudioScript FROM Terrains WHERE Type='TERRAIN_GRASS'")).toEqual([{ WorldSoundscapeAudioScript: 'ASSS_5CAM_AB12CD34_TERRAIN_GRASS' }]);
      // The game's grassland soundscape's volume and distance (AudioSoundscapeScripts.xml ASSS_AMBIENCE_GRASSLANDS: 30, 3-5).
      expect(rows(db, 'SELECT ScriptID, MinVolume, MaxVolume, MinGridDistance, MaxGridDistance, Priority FROM Audio_SoundScapes')).toEqual([
        { ScriptID: 'ASSS_5CAM_AB12CD34_TERRAIN_GRASS', MinVolume: 30, MaxVolume: 30, MinGridDistance: 3, MaxGridDistance: 5, Priority: 1 },
      ]);
      // Both kinds are the mod's own: none of the game's elements is kept. The bed is marked in IsBed, the column the
      // program reads (exe 0x5a2130), added by a file of its own, and in IsSoundBed, the schema's.
      expect(rows(db, 'SELECT ScriptID, SoundScapeIndex, ScriptType, MinTimeMustNotPlayAgain, MaxTimeMustNotPlayAgain, IsSoundBed, IsBed FROM Audio_SoundScapeElements ORDER BY SoundScapeIndex')).toEqual([
        { ScriptID: 'ASSS_5CAM_AB12CD34_TERRAIN_GRASS', SoundScapeIndex: 0, ScriptType: '2D', MinTimeMustNotPlayAgain: 0, MaxTimeMustNotPlayAgain: 0, IsSoundBed: 1, IsBed: 1 },
        { ScriptID: 'ASSS_5CAM_AB12CD34_TERRAIN_GRASS', SoundScapeIndex: 1, ScriptType: '2D', MinTimeMustNotPlayAgain: 4000, MaxTimeMustNotPlayAgain: 10000, IsSoundBed: null, IsBed: 0 },
      ]);
      expect(rows(db, 'SELECT SoundScapeScriptID, SoundScapeIndex, ScriptIndex, ScriptID FROM Audio_SoundScapeElementScripts ORDER BY SoundScapeIndex')).toEqual([
        { SoundScapeScriptID: 'ASSS_5CAM_AB12CD34_TERRAIN_GRASS', SoundScapeIndex: 0, ScriptIndex: 0, ScriptID: 'AS2D_5CAM_AMBIENCE_AB12CD34_TERRAIN_GRASS' },
        { SoundScapeScriptID: 'ASSS_5CAM_AB12CD34_TERRAIN_GRASS', SoundScapeIndex: 1, ScriptIndex: 0, ScriptID: 'AS2D_5CAM_AMBIENCE_SOUND_AB12CD34_TERRAIN_GRASS' },
      ]);
      expect(rows(db, 'SELECT ScriptID, SoundID, SoundType, MinVolume, MaxVolume, Looping, IsMusic FROM Audio_2DSounds ORDER BY ScriptID')).toEqual([
        { ScriptID: 'AS2D_5CAM_AMBIENCE_AB12CD34_TERRAIN_GRASS', SoundID: 'SND_5CAM_AMBIENCE_AB12CD34_TERRAIN_GRASS', SoundType: 'GAME_AMBIENCE', MinVolume: 65, MaxVolume: 65, Looping: 1, IsMusic: 0 },
        { ScriptID: 'AS2D_5CAM_AMBIENCE_SOUND_AB12CD34_TERRAIN_GRASS', SoundID: 'SND_5CAM_AMBIENCE_SOUND_AB12CD34_TERRAIN_GRASS', SoundType: 'GAME_AMBIENCE', MinVolume: 40, MaxVolume: 50, Looping: 0, IsMusic: 0 },
      ]);
      // The bed loads Resident, as the game's ten beds (AudioDefines.xml); the file names carry the mark.
      expect(rows(db, 'SELECT SoundID, FileName, LoadType FROM Audio_Sounds ORDER BY SoundID')).toEqual([
        { SoundID: 'SND_5CAM_AMBIENCE_AB12CD34_TERRAIN_GRASS', FileName: 'FC_AB12CD34_AMBIENCE_AB12CD34_TERRAIN_GRASS', LoadType: 'Resident' },
        { SoundID: 'SND_5CAM_AMBIENCE_SOUND_AB12CD34_TERRAIN_GRASS', FileName: 'FC_AB12CD34_AMBIENCE_SOUND_AB12CD34_TERRAIN_GRASS', LoadType: 'DynamicResident' },
      ]);
      expect(mod.audioJobs.map((j) => j.path)).toEqual(['Audio/FC_AB12CD34_AMBIENCE_AB12CD34_TERRAIN_GRASS.wav', 'Audio/FC_AB12CD34_AMBIENCE_SOUND_AB12CD34_TERRAIN_GRASS.wav']);
      // The bed's files run after the rows, each alone (a failure in one loses nothing else).
      const order = mod.files.filter((f) => f.updateDatabase).map((f) => f.path);
      expect(order.indexOf('XML/Audio.xml')).toBeLessThan(order.indexOf('SQL/SoundscapeBedColumn.sql'));
      expect(order.indexOf('SQL/SoundscapeBedColumn.sql') + 1).toBe(order.indexOf('SQL/SoundscapeBeds.sql'));
      // "What this mod does" names both recordings.
      const words = mod.explain.flatMap((e) => e.details).join(' ');
      expect(words).toContain('Background sound on the map: ambience.wav.');
      expect(words).toContain('Now-and-then sound on the map: ambienceSound.wav.');
    } finally {
      db.close();
    }
  });

  it('keeps the game’s background under a now-and-then sound alone (a forest), and its birds under a background alone', () => {
    const p = markedProject('Orchard sounds', 'A');
    p.properties.typePrefix = 'OR';
    const orchard = newImprovement('Orchard');
    const forest = newTweak('Forest');
    forest.area = 'feature';
    forest.row = { existing: 'FEATURE_FOREST' };
    const jungle = newTweak('Jungle');
    jungle.area = 'feature';
    jungle.row = { existing: 'FEATURE_JUNGLE' };
    p.components.push(orchard, forest, jungle);
    withRecordings(p, orchard, ['ambience']);
    withRecordings(p, forest, ['ambienceSound']);
    withRecordings(p, jungle, ['ambience']);
    const { db, errors } = applied(p);
    try {
      expect(errors).toEqual([]);
      expect(rows(db, "SELECT WorldSoundscapeAudioScript FROM Improvements WHERE Type='IMPROVEMENT_OR_ORCHARD'")).toEqual([{ WorldSoundscapeAudioScript: 'ASSS_5CAM_IMPROVEMENT_OR_ORCHARD' }]);
      expect(rows(db, "SELECT WorldSoundscapeAudioScript FROM Features WHERE Type='FEATURE_FOREST'")).toEqual([{ WorldSoundscapeAudioScript: 'ASSS_5CAM_AB12CD34_FEATURE_FOREST' }]);
      expect(rows(db, 'SELECT ScriptID, MinVolume, Priority FROM Audio_SoundScapes ORDER BY ScriptID')).toEqual([
        { ScriptID: 'ASSS_5CAM_AB12CD34_FEATURE_FOREST', MinVolume: 40, Priority: 6 },
        { ScriptID: 'ASSS_5CAM_AB12CD34_FEATURE_JUNGLE', MinVolume: 40, Priority: 6 },
        { ScriptID: 'ASSS_5CAM_IMPROVEMENT_OR_ORCHARD', MinVolume: 40, Priority: 6 },
      ]);
      // The forest: its own sound now and then, then the game's bed (ASSS_AMBIENCE_FOREST 58-80), marked as a bed.
      expect(rows(db, "SELECT SoundScapeIndex, MinTimeMustNotPlayAgain, IsSoundBed, IsBed FROM Audio_SoundScapeElements WHERE ScriptID='ASSS_5CAM_AB12CD34_FEATURE_FOREST' ORDER BY SoundScapeIndex")).toEqual([
        { SoundScapeIndex: 0, MinTimeMustNotPlayAgain: 4000, IsSoundBed: null, IsBed: 0 },
        { SoundScapeIndex: 1, MinTimeMustNotPlayAgain: 0, IsSoundBed: 1, IsBed: 1 },
      ]);
      expect(rows(db, "SELECT SoundScapeIndex, ScriptIndex, ScriptID FROM Audio_SoundScapeElementScripts WHERE SoundScapeScriptID='ASSS_5CAM_AB12CD34_FEATURE_FOREST' ORDER BY SoundScapeIndex, ScriptIndex")).toEqual([
        { SoundScapeIndex: 0, ScriptIndex: 0, ScriptID: 'AS2D_5CAM_AMBIENCE_SOUND_AB12CD34_FEATURE_FOREST' },
        { SoundScapeIndex: 1, ScriptIndex: 0, ScriptID: 'AS2D_AMBIENCE_FOREST_BED' },
      ]);
      // The jungle: its own bed, then the game's seven sounds now and then, every 5 to 10 seconds (ASSS_AMBIENCE_JUNGLE).
      expect(rows(db, "SELECT SoundScapeIndex, MinTimeMustNotPlayAgain, MaxTimeMustNotPlayAgain, IsBed FROM Audio_SoundScapeElements WHERE ScriptID='ASSS_5CAM_AB12CD34_FEATURE_JUNGLE' ORDER BY SoundScapeIndex")).toEqual([
        { SoundScapeIndex: 0, MinTimeMustNotPlayAgain: 0, MaxTimeMustNotPlayAgain: 0, IsBed: 1 },
        { SoundScapeIndex: 1, MinTimeMustNotPlayAgain: 5000, MaxTimeMustNotPlayAgain: 10000, IsBed: 0 },
      ]);
      expect(rows(db, "SELECT ScriptIndex, ScriptID FROM Audio_SoundScapeElementScripts WHERE SoundScapeScriptID='ASSS_5CAM_AB12CD34_FEATURE_JUNGLE' AND SoundScapeIndex = 1 ORDER BY ScriptIndex").map((r) => r.ScriptID)).toEqual([
        'AS2D_AMBIENCE_JUNGLE_BIRD', 'AS2D_AMBIENCE_JUNGLE_BIRD2', 'AS2D_AMBIENCE_BIRD_JUNGLE_CHIRP', 'AS2D_AMBIENCE_JUNGLE_ANIMAL_SING', 'AS2D_AMBIENCE_MONKEY_JUNGLE', 'AS2D_AMBIENCE_JUNGLE_FROG', 'AS2D_AMBIENCE_JUNGLE_BIRD_SQUAWK',
      ]);
    } finally {
      db.close();
    }
  });

  it('says a missing recording on a change, as on a new item', () => {
    const p = markedProject('Missing', 'A');
    const grass = newTweak('Grassland');
    grass.area = 'terrain';
    grass.row = { existing: 'TERRAIN_GRASS' };
    grass.assets.ambience = 'gone';
    p.components.push(grass);
    expect(validateProject(p)).toContainEqual(expect.objectContaining({ severity: 'error', field: 'assets.ambience', message: expect.stringContaining('Background sound on the map is missing') }));
  });
});

describe('names of music and wonder quotes', () => {
  it('stops the music for a wonder quote, as all 29 of the game’s wonder quotes do', () => {
    const p = markedProject('Quote', 'A');
    const wonder = newBuilding('Sun altar');
    wonder.row = { new: 'BUILDING_COLOSSUS' };
    wonder.ext.availability = { mode: 'wonder' };
    p.components.push(wonder);
    withRecordings(p, wonder, ['wonderAudio']);
    const { db, errors } = applied(p);
    try {
      expect(errors).toEqual([]);
      expect(rows(db, 'SELECT SoundType, TaperSoundtrackVolume FROM Audio_2DSounds')).toEqual([{ SoundType: 'GAME_MUSIC_STINGS', TaperSoundtrackVolume: 0 }]);
    } finally {
      db.close();
    }
  });

  it('registers civilization music as the game names its own: SONG_<tag>_PEACE_n and _WAR_n, with the tag on the civilization', () => {
    const p = packProject([
      { purpose: 'track', name: 'Calm.ogg', target: 'civ', tag: 'Atlantis', sourceAssetId: 'a' },
      { purpose: 'track', name: 'Storm.ogg', target: 'civ', tag: 'Atlantis', mood: 'war', sourceAssetId: 'b' },
      { purpose: 'track', name: 'Calm two.ogg', target: 'civ', tag: 'Atlantis', mood: 'peace', sourceAssetId: 'c' },
    ]);
    const civ = newTweak('England');
    civ.area = 'civilization';
    civ.row = { existing: 'CIVILIZATION_ENGLAND' };
    civ.id = 'civ';
    p.components.push(civ);
    const plan = planPack(p);
    expect(packErrors(plan)).toEqual([]);
    const db = realDb(/^(Civilizations|Audio_Sounds|Audio_2DSounds)$/);
    try {
      for (const f of plan.text) db.exec(f.content);
      expect(rows(db, "SELECT SoundtrackTag FROM Civilizations WHERE Type='CIVILIZATION_ENGLAND'")).toEqual([{ SoundtrackTag: 'AB12CD34_ATLANTIS' }]);
      expect(rows(db, 'SELECT ScriptID, SoundID, SoundType, MinVolume, MaxVolume, IsMusic, Priority FROM Audio_2DSounds ORDER BY ScriptID')).toEqual([
        { ScriptID: 'SONG_AB12CD34_ATLANTIS_PEACE_1', SoundID: 'SND_AB12CD34_ATLANTIS_PEACE_1', SoundType: 'GAME_MUSIC', MinVolume: 40, MaxVolume: 40, IsMusic: 1, Priority: 1 },
        { ScriptID: 'SONG_AB12CD34_ATLANTIS_PEACE_2', SoundID: 'SND_AB12CD34_ATLANTIS_PEACE_2', SoundType: 'GAME_MUSIC', MinVolume: 40, MaxVolume: 40, IsMusic: 1, Priority: 1 },
        { ScriptID: 'SONG_AB12CD34_ATLANTIS_WAR_1', SoundID: 'SND_AB12CD34_ATLANTIS_WAR_1', SoundType: 'GAME_MUSIC', MinVolume: 40, MaxVolume: 40, IsMusic: 1, Priority: 1 },
      ]);
      expect(rows(db, 'SELECT FileName, LoadType FROM Audio_Sounds ORDER BY FileName')).toEqual([
        { FileName: 'FC_AB12CD34_CALM', LoadType: 'Streamed' }, { FileName: 'FC_AB12CD34_CALM_TWO', LoadType: 'Streamed' }, { FileName: 'FC_AB12CD34_STORM', LoadType: 'Streamed' },
      ]);
    } finally {
      db.close();
    }
    // Two names for one civilization are refused.
    p.pack!.files[1]!.tag = 'Other';
    expect(packErrors(planPack(p)).join(' ')).toContain('the same “Plays with” choice');
  });

  it('names an era track’s file with the mod’s mark, so it cannot meet a game or another mod’s file', () => {
    const p = packProject([{ purpose: 'music', name: 'Flow.wav', target: 'ERA_ANCIENT', sourceAssetId: 'f' }]);
    const plan = planPack(p);
    expect(plan.jobs[0]!.path).toBe('Audio/FC_AB12CD34_FLOW.wav');
    expect(plan.text[0]!.content).toContain("'SND_FC_AB12CD34_FLOW','FC_AB12CD34_FLOW','Streamed'");
    expect(soundFileStem('AB12CD34-0000-4000-8000-000000000000', 'Song (live).mp3')).toBe('FC_AB12CD34_SONG_LIVE');
  });
});

describe('maps, and what a script declares', () => {
  it('writes a map with the mod’s mark, so it is never taken for the game’s or another mod’s map of that name', () => {
    const plan = (guid: string, size: string) => {
      const p = packProject([{ purpose: 'map', name: 'Earth_Duel.Civ5Map', target: '', sourceAssetId: 'm', map: { ...newMapPack('Maps/Earth_Duel.Civ5Map'), size } }]);
      p.properties.guid = guid;
      return planPack(p);
    };
    const sized = plan('AB12CD34-0000-4000-8000-000000000000', 'WORLDSIZE_DUEL');
    expect(packErrors(sized)).toEqual([]);
    expect(sized.jobs[0]!.path).toBe('Maps/FC_AB12CD34_Earth_Duel.Civ5Map');
    expect(sized.text[0]!.content).toContain("'Maps\\FC_AB12CD34_Earth_Duel.Civ5Map'");
    expect(plan('EF56AB78-0000-4000-8000-000000000000', '').entries[0]!.file).toBe('Maps/FC_EF56AB78_Earth_Duel.Civ5Map');
  });

  it('puts a supporting script with the mod’s scripts, not its art', () => {
    const plan = planPack(packProject([{ purpose: 'support', name: 'Helpers.lua', target: '', sourceAssetId: 'h' }]));
    expect(plan.jobs[0]!.path).toBe('Lua/Helpers.lua');
  });

  it('reads what a script tells setup without running it, and warns about what the game ignores', () => {
    const script = `
      include("MapGenerator")
      function GetMapScriptInfo()
        local world_age, temperature, rainfall, sea_level, resources = GetCoreMapOptions()
        return {
          Name = "Twin Lakes",
          Description = [[Two lakes.]],
          SupportsMultiplayer = false,
          SortIndex = 1, -- not read by the game
          RequiredDLC = { "6DA07636-4123-4018-B643-6575B4EC336B", "00000000-0000-0000-0000-000000000000" },
          CustomOptions = { world_age,
            { Name = "Lake size", Values = { "Small", {"Large", "Big lakes"} }, DefaultValue = 3, SortPriority = 1 },
            { Values = { "A" } },
            MakeOption(),
          },
        }
      end`;
    const info = readMapScriptInfo(script);
    expect(info).toMatchObject({ readable: true, name: 'Twin Lakes', description: 'Two lakes.', multiplayer: false, computedOptions: 1, unknownKeys: ['SortIndex'] });
    expect(info.options.map((o) => [o.name, o.values.length, o.defaultValue])).toEqual([['World age', 4, undefined], ['Lake size', 2, 3], ['', 1, undefined]]);
    // In plain words, without the script's code names; SortIndex, which 14 of the game's own scripts set, is harmless.
    expect(mapScriptWarnings(info)).toEqual([
      'The option “Lake size” starts on value 3, but it has 2 values: use a number from 1 to 2.',
      'This option has no name: setup calls it “Option 3”.',
      'The option “Option 3” does not say which value it starts on. Give it the number of that value.',
      'The script asks for a download that is not one of the game’s expansions or packs (00000000-0000-0000-0000-000000000000). Check the id in the script.',
    ]);
    // What the program does with a script's downloads is not known (the exe's requiredDLCAvailable is the lobby's).
    expect(mapScriptLines(info).map((l) => l.text)).toContain('Needs Brave New World. Whether setup offers the map to a player without it is not known.');
    // Each warning sits beside its line.
    const lines = mapScriptLines(info);
    expect(lines.find((l) => l.text.startsWith('Option: Lake size'))!.warnings).toEqual(['The option “Lake size” starts on value 3, but it has 2 values: use a number from 1 to 2.']);
    expect(lines.find((l) => l.text.startsWith('Option: (no name)'))!.warnings).toHaveLength(2);
    expect(mapScriptLines(info).map((l) => l.text)).toContain('Offered for single player');
    // Worked out when the game runs: nothing to check.
    expect(readMapScriptInfo('function GetMapScriptInfo() return BuildInfo() end').readable).toBe(false);
    expect(mapScriptWarnings(readMapScriptInfo('function GetMapScriptInfo() return { Name = "TXT_KEY_MAP_NOWHERE_5CAM" } end'))[0]).toContain('setup shows the key itself');
    expect(mapScriptWarnings(readMapScriptInfo('function GetMapScriptInfo() return { Description = "x" } end'))).toEqual(['The script gives the map no name: setup lists it without one. Give it a name in the script.']);
    // The game's own form: the five core options by their local names (Continents.lua 21-26).
    const core = 'function GetMapScriptInfo()\n local world_age, temperature, rainfall, sea_level, resources = GetCoreMapOptions()\n return { Name = "TXT_KEY_MAP_CONTINENTS", CustomOptions = {world_age, temperature, rainfall, sea_level, resources} }\nend';
    expect(readMapScriptInfo(core).options.map((o) => o.name)).toEqual(['World age', 'Temperature', 'Rainfall', 'Sea level', 'Resources']);
    expect(mapScriptWarnings(readMapScriptInfo(core))).toEqual([]);
  });

  it('carries the declaration through planning into the media page’s warnings', () => {
    const map = newMapPack('Maps/Twin.lua');
    const mapInfo = readMapScriptInfo('function GetMapScriptInfo() return { Name = "Twin", Hidden = 0, Folder = "X", Bogus = 1 } end');
    const plan = planPack(packProject([{ purpose: 'map', name: 'Twin.lua', target: '', sourceAssetId: 't', map, mapInfo }]));
    expect(packWarnings(plan)).toEqual(['Twin.lua: The script tells setup “Bogus”, which setup does not read: it does nothing.']);
    // Its "Go to" opens the file's row under Maps and media.
    expect(plan.issues).toEqual([{ severity: 'warning', message: packWarnings(plan)[0], file: 'Twin.lua' }]);
    expect(validateProject(packProject([{ purpose: 'map', name: 'Twin.lua', target: '', sourceAssetId: 't', map, mapInfo }]))).toContainEqual(
      expect.objectContaining({ page: 'page:media', field: 'file:Twin.lua', message: packWarnings(plan)[0] }));
  });

  it('still checks a WorldBuilder map’s header and tiles (the rest is the game’s own scenario data, with no published layout)', () => {
    expect(checkMapBytes(new Uint8Array(10))).toContain('incomplete');
  });
});
