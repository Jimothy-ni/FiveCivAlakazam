/**
 * Recordings and the music they make, checked on the real database
 * where it writes rows (the all-DLC export, with the program's own sound tables from tests/fixtures/civ5-schema.json).
 * Here too: a leader's background sound in diplomacy and a unit's selection sounds.
 * docs/reference/game-code/art-sounds-map-scripts.md has the evidence for each.
 */

import { packErrors, packWarnings } from './support/pack';
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audioPlaces } from '../src/core/art/audio';
import { checkWav } from '../src/core/art/wav';
import { newCivilization, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { loadProject, NewerProjectError } from '../src/core/migrate';
import { isProjectPack, type PackFile } from '../src/core/packFiles';
import { musicTag, planPack } from '../src/core/packPlan';
import { areaLayout } from '../src/core/schema/editorLayout';
import { freeSoundtrackNumbers, gameSoundtrack, isGameSound2d, soundWords } from '../src/core/schema/gameSounds2d';
import { GAME_SOUNDS_2D_COUNT } from '../src/core/schema/gameSounds2d.generated';
import { allSettings } from '../src/core/settings';
import type { ModComponent, ModProject } from '../src/core/types';
import { CURRENT_FORMAT_VERSION } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { fillMapInfo } from '../src/main/projectFiles';
import { rows } from './support/civ5dbReal';
import { applyUpdateFiles, freshRealDb, minimalWav } from './support/civ5dbState';
import { searchAdd } from '../src/renderer/src/addChoices';
import { markedProject } from './support/ownFiles';

function project(files: PackFile[] = [], prefix = 'RV'): ModProject {
  const p = markedProject('Review', 'A', { typePrefix: prefix });
  p.pack = { files };
  p.assets = files.map(({ sourceAssetId: id, name }) => ({ id, fileName: id + '.pack', originalName: name, width: 0, height: 0 }));
  return p;
}

/** The mod's database files applied to a fresh real database, after `before` (another mod's rows). */
function applied(p: ModProject, before = '') {
  const db = freshRealDb();
  if (before) db.exec(before);
  const mod = generateMod(p);
  const errors = applyUpdateFiles(db, mod.files.filter((f) => f.updateDatabase).map((f) => ({ path: f.path, content: f.content })));
  return { db, errors, mod };
}

function withRecordings(p: ModProject, c: ModComponent, places: string[]) {
  for (const place of places) {
    const id = `${c.id}-${place}`;
    c.assets[place] = id;
    p.assets.push({ id, fileName: `${id}.wav`, originalName: `${place}.wav`, width: 0, height: 0, duration: 1 });
  }
}

function civ(name: string, leader: string): ModComponent {
  const c = newCivilization(name);
  c.ext.leader.name = leader;
  c.lists = { ...c.lists, Civilization_CityNames: { added: [{ CityName: name }] } };
  return c;
}

describe('civilization music', () => {
  it('gives two civilizations with no music name a tag each, from their Types, and both load on the real database', () => {
    const atlantis = civ('Atlantis', 'Poseidon');
    const lemuria = civ('Lemuria', 'Mu');
    const p = project([
      { purpose: 'track', name: 'A calm.ogg', target: atlantis.id, sourceAssetId: 'a' },
      { purpose: 'track', name: 'A storm.ogg', target: atlantis.id, mood: 'war', sourceAssetId: 'b' },
      { purpose: 'track', name: 'L calm.ogg', target: lemuria.id, sourceAssetId: 'c' },
      { purpose: 'track', name: 'L storm.ogg', target: lemuria.id, mood: 'war', sourceAssetId: 'd' },
    ]);
    p.components.push(atlantis, lemuria);
    expect(packErrors(planPack(p))).toEqual([]);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const { db, errors } = applied(p);
    try {
      expect(errors).toEqual([]);
      expect(rows(db, "SELECT Type, SoundtrackTag FROM Civilizations WHERE Type LIKE 'CIVILIZATION_RV_%' ORDER BY Type")).toEqual([
        { Type: 'CIVILIZATION_RV_ATLANTIS', SoundtrackTag: 'AB12CD34_RV_ATLANTIS' }, { Type: 'CIVILIZATION_RV_LEMURIA', SoundtrackTag: 'AB12CD34_RV_LEMURIA' },
      ]);
      expect(rows(db, "SELECT ScriptID, SoundID FROM Audio_2DSounds WHERE ScriptID LIKE 'SONG_%' ORDER BY ScriptID")).toEqual([
        { ScriptID: 'SONG_AB12CD34_RV_ATLANTIS_PEACE_1', SoundID: 'SND_AB12CD34_RV_ATLANTIS_PEACE_1' }, { ScriptID: 'SONG_AB12CD34_RV_ATLANTIS_WAR_1', SoundID: 'SND_AB12CD34_RV_ATLANTIS_WAR_1' },
        { ScriptID: 'SONG_AB12CD34_RV_LEMURIA_PEACE_1', SoundID: 'SND_AB12CD34_RV_LEMURIA_PEACE_1' }, { ScriptID: 'SONG_AB12CD34_RV_LEMURIA_WAR_1', SoundID: 'SND_AB12CD34_RV_LEMURIA_WAR_1' },
      ]);
      expect(rows(db, 'SELECT SoundID, FileName FROM Audio_Sounds ORDER BY SoundID').map((r) => r.FileName)).toEqual(['FC_AB12CD34_A_CALM', 'FC_AB12CD34_A_STORM', 'FC_AB12CD34_L_CALM', 'FC_AB12CD34_L_STORM']);
    } finally {
      db.close();
    }
  });

  it('gives a change to a game civilization a tag with the mod’s mark, never the game’s own set (the program’s fallback)', () => {
    expect(musicTag('AB12CD34', undefined, 'CIVILIZATION_ENGLAND')).toEqual({ tag: 'AB12CD34_ENGLAND' });
    expect(musicTag('AB12CD34', '', 'CIVILIZATION_RV_ATLANTIS')).toEqual({ tag: 'AB12CD34_RV_ATLANTIS' });
  });

  it('refuses one tag on two civilizations, naming both, instead of losing the rest of the file', () => {
    const atlantis = civ('Atlantis', 'Poseidon');
    const lemuria = civ('Lemuria', 'Mu');
    // An older file's own music name, the same on both.
    const p = project([
      { purpose: 'track', name: 'A.ogg', target: atlantis.id, tag: 'Sea', sourceAssetId: 'a' },
      { purpose: 'track', name: 'B.ogg', target: lemuria.id, tag: 'Sea', sourceAssetId: 'b' },
    ]);
    p.components.push(atlantis, lemuria);
    expect(packErrors(planPack(p))).toEqual(['“Atlantis” and “Lemuria” would play the same music (Modders: AB12CD34_SEA). Give each civilization its own music: choose a different “Plays with” on one of them.']);
  });

  it('keeps a game music set’s tag as the game writes it, fills the number the game skips first, and shares the set across civilizations', () => {
    // The Aztecs' peace music has no 8 (46 recordings numbered to 47); their war music none missing.
    expect(gameSoundtrack('Aztec')).toEqual({ tag: 'AZTEC', peace: { max: 47, missing: [8] }, war: { max: 47, missing: [] } });
    expect(freeSoundtrackNumbers({ max: 47, missing: [8] }, 3)).toEqual([8, 48, 49]);
    const england = newTweak('England');
    england.area = 'civilization';
    england.row = { existing: 'CIVILIZATION_ENGLAND' };
    const france = newTweak('France');
    france.area = 'civilization';
    france.row = { existing: 'CIVILIZATION_FRANCE' };
    const p = project([
      { purpose: 'track', name: 'Drums.ogg', target: england.id, tag: 'Aztec', sourceAssetId: 'a' },
      { purpose: 'track', name: 'Drums war.ogg', target: england.id, tag: 'AZTEC', mood: 'war', sourceAssetId: 'b' },
      // A second civilization of this mod adding to the same game set: numbered on, not refused.
      { purpose: 'track', name: 'Flutes.ogg', target: france.id, tag: 'AZTEC', sourceAssetId: 'c' },
    ]);
    p.components.push(england, france);
    const plan = planPack(p);
    expect(packErrors(plan)).toEqual([]);
    const db = freshRealDb();
    try {
      // Another mod adding to the Aztec set first: its row is replaced, and the rest of this file still runs.
      db.exec("INSERT INTO Audio_Sounds (SoundID,FileName) VALUES ('SND_OTHER','Other'); INSERT INTO Audio_2DSounds (ScriptID,SoundID) VALUES ('SONG_AZTEC_PEACE_8','SND_OTHER');");
      for (const f of plan.text) db.exec(f.content);
      expect(rows(db, "SELECT Type, SoundtrackTag FROM Civilizations WHERE Type IN ('CIVILIZATION_ENGLAND', 'CIVILIZATION_FRANCE') ORDER BY Type")).toEqual([
        { Type: 'CIVILIZATION_ENGLAND', SoundtrackTag: 'AZTEC' }, { Type: 'CIVILIZATION_FRANCE', SoundtrackTag: 'AZTEC' },
      ]);
      expect(rows(db, 'SELECT ScriptID, SoundID FROM Audio_2DSounds ORDER BY ScriptID')).toEqual([
        { ScriptID: 'SONG_AZTEC_PEACE_48', SoundID: 'SND_AB12CD34_AZTEC_PEACE_48' },
        { ScriptID: 'SONG_AZTEC_PEACE_8', SoundID: 'SND_AB12CD34_AZTEC_PEACE_8' },
        { ScriptID: 'SONG_AZTEC_WAR_48', SoundID: 'SND_AB12CD34_AZTEC_WAR_48' },
      ]);
      expect(rows(db, "SELECT FileName FROM Audio_Sounds WHERE SoundID='SND_AB12CD34_AZTEC_PEACE_8'")).toEqual([{ FileName: 'FC_AB12CD34_DRUMS' }]);
    } finally {
      db.close();
    }
  });
});

describe('every recording under Maps and media', () => {
  it('refuses two recordings of one name before the extension, once, naming the files', () => {
    const p = project([
      { purpose: 'unitSound', name: 'Roar.ogg', target: '', tag: 'AS3D_UNIT_RV_ROAR', sourceAssetId: 'a' },
      { purpose: 'unitSound', name: 'Roar.wav', target: '', tag: 'AS3D_UNIT_RV_HOWL', sourceAssetId: 'b' },
      { purpose: 'music', name: 'Roar.mp3', target: 'ERA_ANCIENT', sourceAssetId: 'c' },
    ]);
    expect(packErrors(planPack(p))).toEqual(['Roar.ogg and Roar.wav and Roar.mp3 would be one file in the mod (Modders: FC_AB12CD34_ROAR): the game finds a sound by its name without the ending. Remove one in Maps and media, rename that file on your computer, then add it again.']);
  });

  it('writes a model’s sounds with INSERT OR REPLACE, so another mod’s row of the same name loses nothing after it', () => {
    const trigger: PackFile = { purpose: 'support', name: 'fx_dragon.ftsxml', target: '', sourceAssetId: 't', sounds: ['AS3D_UNIT_DRAGON_ROAR', 'AS2D_LEADER_SPEECH_RV_DRAGON_HELLO'] };
    const p = project([
      trigger,
      { purpose: 'unitSound', name: 'Roar.wav', target: '', tag: 'AS3D_UNIT_DRAGON_ROAR', level: 'effect', sourceAssetId: 'r' },
      { purpose: 'unitSound', name: 'Hello.wav', target: '', tag: 'AS2D_LEADER_SPEECH_RV_DRAGON_HELLO', sourceAssetId: 'h' },
      { purpose: 'music', name: 'After.wav', target: 'ERA_ANCIENT', sourceAssetId: 'e' },
    ]);
    const plan = planPack(p);
    expect(packErrors(plan)).toEqual([]);
    expect(packWarnings(plan)).toEqual([]);
    // Another dragon mod loaded first, with the same model's names.
    const db = freshRealDb();
    try {
      db.exec("INSERT INTO Audio_Sounds (SoundID,FileName) VALUES ('SND_UNIT_DRAGON_ROAR','OtherDragon'); INSERT INTO Audio_3DSounds (ScriptID,SoundID) VALUES ('AS3D_UNIT_DRAGON_ROAR','SND_UNIT_DRAGON_ROAR');");
      for (const f of plan.text) db.exec(f.content);
      // A weapon or effect at the game's 65-90; a leader scene's speech as the game's, GAME_SPEECH at 95.
      expect(rows(db, 'SELECT ScriptID, SoundID, SoundType, MinVolume, MaxVolume FROM Audio_3DSounds')).toEqual([
        { ScriptID: 'AS3D_UNIT_DRAGON_ROAR', SoundID: 'SND_AB12CD34_AS3D_UNIT_DRAGON_ROAR', SoundType: 'GAME_SFX', MinVolume: 65, MaxVolume: 90 },
      ]);
      expect(rows(db, "SELECT ScriptID, SoundID, SoundType, MinVolume, MaxVolume FROM Audio_2DSounds WHERE ScriptID LIKE 'AS2D_LEADER_%'")).toEqual([
        { ScriptID: 'AS2D_LEADER_SPEECH_RV_DRAGON_HELLO', SoundID: 'SND_AB12CD34_AS2D_LEADER_SPEECH_RV_DRAGON_HELLO', SoundType: 'GAME_SPEECH', MinVolume: 95, MaxVolume: 95 },
      ]);
      expect(rows(db, "SELECT FileName FROM Audio_Sounds WHERE SoundID='SND_AB12CD34_AS3D_UNIT_DRAGON_ROAR'")).toEqual([{ FileName: 'FC_AB12CD34_ROAR' }]);
      // The rest of the file still ran.
      expect(rows(db, "SELECT EraType FROM Era_Soundtracks WHERE SoundTrack='AS2D_FC_AB12CD34_AFTER'")).toEqual([{ EraType: 'ERA_ANCIENT' }]);
    } finally {
      db.close();
    }
  });

  it('offers a 2D sound a trigger file names (a leader scene’s voice) only when the game lacks it', () => {
    expect(GAME_SOUNDS_2D_COUNT).toBeGreaterThan(2700);
    expect(isGameSound2d('AS2D_LEADER_SPEECH_ALEXANDER_GREETING') || isGameSound2d('AS2D_AMBIENCE_LEADER_ALEXANDER_AMBIENCE')).toBe(true);
    const p = project([
      { purpose: 'support', name: 'scene.ftsxml', target: '', sourceAssetId: 't', sounds: ['AS2D_AMBIENCE_LEADER_ALEXANDER_AMBIENCE', 'AS2D_LEADER_SPEECH_RV_HI'] },
      { purpose: 'unitSound', name: 'Game.wav', target: '', tag: 'AS2D_AMBIENCE_LEADER_ALEXANDER_AMBIENCE', sourceAssetId: 'g' },
    ]);
    const plan = planPack(p);
    expect(packErrors(plan)).toEqual(['Game.wav: AS2D_AMBIENCE_LEADER_ALEXANDER_AMBIENCE is the game’s own sound: the game plays it already. Choose a name of the model’s own.']);
    expect(packWarnings(plan)).toEqual(['scene.ftsxml plays “Hi” (AS2D_LEADER_SPEECH_RV_HI), which the game does not have: add a recording for it as “Sound a model plays”, or the model is silent there.']);
    expect(soundWords('AS3D_UNIT_WOLF_ATTACK_VOX')).toBe('Wolf attack voice');
    expect(soundWords('AS3D_UNIT_RV_WOLF_HOWL_VOX', 'RV')).toBe('Wolf howl voice');
  });

  it('warns about a family of sounds the game fills in that it does not have, instead of skipping it', () => {
    const plan = planPack(project([{ purpose: 'support', name: 'x.ftsxml', target: '', sourceAssetId: 't', sounds: ['AS3D_UNIT_RV_SWING_$(WEAPON)', 'AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)'] }]));
    expect(packWarnings(plan)).toEqual([expect.stringMatching(/^x\.ftsxml plays AS3D_UNIT_RV_SWING_\$\(WEAPON\), a family of sounds the game picks/)]);
  });
});

describe('a leader’s background sound and a unit’s selection sounds', () => {
  it('a leader’s background sound in diplomacy, on a new civilization and a change to a game leader, by the name the program builds', () => {
    const atlantis = civ('Atlantis', 'Poseidon');
    const alexander = newTweak('Alexander');
    alexander.area = 'leader';
    alexander.row = { existing: 'LEADER_ALEXANDER' };
    const p = project();
    p.components.push(atlantis, alexander);
    withRecordings(p, atlantis, ['leaderAmbience']);
    withRecordings(p, alexander, ['leaderAmbience']);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const { db, errors, mod } = applied(p);
    try {
      expect(errors).toEqual([]);
      // GAME_SFX, looping, 25, as the game's (AlexanderAudio2DScripts.xml 241-247 and its kind).
      expect(rows(db, "SELECT ScriptID, SoundID, SoundType, MinVolume, MaxVolume, Looping FROM Audio_2DSounds WHERE ScriptID LIKE 'AS2D_AMBIENCE_%' ORDER BY ScriptID")).toEqual([
        { ScriptID: 'AS2D_AMBIENCE_LEADER_ALEXANDER_AMBIENCE', SoundID: 'SND_FC_AB12CD34_AMBIENCE_LEADER_ALEXANDER_AMBIENCE', SoundType: 'GAME_SFX', MinVolume: 25, MaxVolume: 25, Looping: 1 },
        { ScriptID: 'AS2D_AMBIENCE_LEADER_RV_POSEIDON_AMBIENCE', SoundID: 'SND_AMBIENCE_LEADER_RV_POSEIDON_AMBIENCE', SoundType: 'GAME_SFX', MinVolume: 25, MaxVolume: 25, Looping: 1 },
      ]);
      expect(rows(db, 'SELECT SoundID, FileName, LoadType FROM Audio_Sounds ORDER BY SoundID')).toEqual([
        { SoundID: 'SND_AMBIENCE_LEADER_RV_POSEIDON_AMBIENCE', FileName: 'FC_AB12CD34_AMBIENCE_LEADER_RV_POSEIDON_AMBIENCE', LoadType: 'DynamicResident' },
        { SoundID: 'SND_FC_AB12CD34_AMBIENCE_LEADER_ALEXANDER_AMBIENCE', FileName: 'FC_AB12CD34_AMBIENCE_LEADER_ALEXANDER_AMBIENCE', LoadType: 'DynamicResident' },
      ]);
      expect(mod.audioJobs.map((j) => j.path).sort()).toEqual(['Audio/FC_AB12CD34_AMBIENCE_LEADER_ALEXANDER_AMBIENCE.wav', 'Audio/FC_AB12CD34_AMBIENCE_LEADER_RV_POSEIDON_AMBIENCE.wav']);
    } finally {
      db.close();
    }
    // Where it is set, and its "Go to": a setting of each, under Sound.
    const ids = allSettings().filter((s) => s.key === 'leaderAmbience').map((s) => s.id).sort();
    expect(ids).toEqual(['civilization/Audio_2DSounds.ScriptID#leaderAmbience', 'tweak:leader/Audio_2DSounds.ScriptID#leaderAmbience']);
  });

  it('writes a game leader’s sound apart, replaceable, so another mod’s row of that name loses none of this mod’s sounds', () => {
    const oda = newTweak('Oda');
    oda.area = 'leader';
    oda.row = { existing: 'LEADER_ODA_NOBUNAGA' };
    const grass = newTweak('Grass');
    grass.area = 'terrain';
    grass.row = { existing: 'TERRAIN_GRASS' };
    const warrior = newTweak('Warrior');
    warrior.area = 'unit';
    warrior.row = { existing: 'UNIT_WARRIOR' };
    const p = project();
    p.components.push(oda, grass, warrior);
    withRecordings(p, oda, ['leaderAmbience']);
    withRecordings(p, grass, ['ambience']);
    withRecordings(p, warrior, ['selectSound']);
    // Another mod loaded first writes the game leader's name.
    const { db, errors, mod } = applied(p, "INSERT INTO Audio_Sounds (SoundID,FileName) VALUES ('SND_FRISIA','Frisia'); INSERT INTO Audio_2DSounds (ScriptID,SoundID) VALUES ('AS2D_AMBIENCE_LEADER_ODA_NOBUNAGA_AMBIENCE','SND_FRISIA');");
    try {
      expect(errors).toEqual([]);
      expect(mod.files.find((f) => f.path === 'XML/Audio.xml')!.content).not.toContain('ODA_NOBUNAGA');
      expect(mod.files.find((f) => f.path === 'SQL/GameNamedSounds.sql')!.content).toContain('INSERT OR REPLACE INTO Audio_2DSounds');
      expect(rows(db, "SELECT SoundID FROM Audio_2DSounds WHERE ScriptID='AS2D_AMBIENCE_LEADER_ODA_NOBUNAGA_AMBIENCE'")).toEqual([{ SoundID: 'SND_FC_AB12CD34_AMBIENCE_LEADER_ODA_NOBUNAGA_AMBIENCE' }]);
      // The mod's other sounds are all there: the terrain's soundscape and the unit's selection sound.
      expect(rows(db, "SELECT ScriptID FROM Audio_SoundScapes")).toEqual([{ ScriptID: 'ASSS_5CAM_AB12CD34_TERRAIN_GRASS' }]);
      expect(rows(db, "SELECT COUNT(*) AS n FROM Audio_2DSounds WHERE ScriptID='AS2D_5CAM_SELECT_AB12CD34_UNIT_WARRIOR'")).toEqual([{ n: 1 }]);
    } finally {
      db.close();
    }
    // A second 5CAM mod changing the same leader writes the same file again: no failure either.
    const db2 = freshRealDb();
    try {
      const shared = mod.files.find((f) => f.path === 'SQL/GameNamedSounds.sql')!.content;
      expect(() => { db2.exec(shared); db2.exec(shared); }).not.toThrow();
    } finally {
      db2.close();
    }
  });

  it('a unit’s selection sounds, on a new unit and a change to a game unit, named in its UnitGameplay2DScripts row', () => {
    const wolf = newUnit('Wolf');
    const warrior = newTweak('Warrior');
    warrior.area = 'unit';
    warrior.row = { existing: 'UNIT_WARRIOR' };
    const p = project();
    p.components.push(wolf, warrior);
    withRecordings(p, wolf, ['selectSound', 'firstSelectSound']);
    withRecordings(p, warrior, ['selectSound']);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const { db, errors } = applied(p);
    try {
      expect(errors).toEqual([]);
      expect(rows(db, "SELECT UnitType, SelectionSound, FirstSelectionSound FROM UnitGameplay2DScripts WHERE UnitType IN ('UNIT_RV_WOLF', 'UNIT_WARRIOR') ORDER BY UnitType")).toEqual([
        { UnitType: 'UNIT_RV_WOLF', SelectionSound: 'AS2D_5CAM_SELECT_UNIT_RV_WOLF', FirstSelectionSound: 'AS2D_5CAM_BIRTH_UNIT_RV_WOLF' },
        // The game's own first-selection sound kept (its name is the game's, misspelt).
        { UnitType: 'UNIT_WARRIOR', SelectionSound: 'AS2D_5CAM_SELECT_AB12CD34_UNIT_WARRIOR', FirstSelectionSound: 'AS2D_BIRTH_WARRIER' },
      ]);
      // GAME_SFX at the game's 75 and 50 (AS2D_SELECT_ and AS2D_BIRTH_).
      expect(rows(db, 'SELECT ScriptID, SoundType, MinVolume FROM Audio_2DSounds ORDER BY ScriptID')).toEqual([
        { ScriptID: 'AS2D_5CAM_BIRTH_UNIT_RV_WOLF', SoundType: 'GAME_SFX', MinVolume: 50 },
        { ScriptID: 'AS2D_5CAM_SELECT_AB12CD34_UNIT_WARRIOR', SoundType: 'GAME_SFX', MinVolume: 75 },
        { ScriptID: 'AS2D_5CAM_SELECT_UNIT_RV_WOLF', SoundType: 'GAME_SFX', MinVolume: 75 },
      ]);
    } finally {
      db.close();
    }
    expect(audioPlaces('unit').map((a) => a.label)).toEqual(['Sound when selected', 'Sound when first selected']);
    expect(allSettings().filter((s) => s.key === 'selectSound').map((s) => s.id).sort()).toEqual([
      'tweak:unit/UnitGameplay2DScripts.SelectionSound#selectSound', 'unit/UnitGameplay2DScripts.SelectionSound#selectSound',
    ]);
  });

  it('names a unit’s, an improvement’s and a building’s text tab for its sound too (one word source)', () => {
    for (const kind of ['unit', 'improvement', 'building'] as const) expect(areaLayout(kind, 'new')!.tabs.find((t) => t.id === 'text')?.label).toBe('Text, art and sound');
  });
});

describe('the project file (format 13 gains optional fields)', () => {
  const file = (pack: unknown) => ({ ...markedProject('Newer', 'A'), formatVersion: CURRENT_FORMAT_VERSION, pack });

  it('refuses a use or a setting only a newer 5CAM writes, in words that say so', () => {
    const base = { sourceAssetId: 'a', name: 'A.wav', target: '' };
    const newer = 'This project was made by a newer 5CAM, or changed by hand. Update 5CAM to open it';
    expect(() => loadProject(file({ files: [{ ...base, purpose: 'hologram' }] }))).toThrow(newer);
    expect(() => loadProject(file({ files: [{ ...base, purpose: 'support', echo: 3 }] }))).toThrow(newer);
    // A new word for a choice this version has (a level, a mood) is the same, not damage (the backup is not opened).
    expect(isProjectPack({ files: [{ ...base, purpose: 'unitSound', level: 'loud' }] })).toBe(false);
    expect(() => loadProject(file({ files: [{ ...base, purpose: 'unitSound', level: 'ambient' }] }))).toThrow(NewerProjectError);
    expect(() => loadProject(file({ files: [{ ...base, purpose: 'track', mood: 'calm' }] }))).toThrow(newer);
  });

  it('drops a map script’s unreadable declaration and reads it again from the script', async () => {
    const p = loadProject(file({ files: [{ sourceAssetId: 'm', name: 'Twin.lua', target: '', purpose: 'map', map: { name: 'Twin', description: '', size: '', folder: '', picture: 0 }, mapInfo: { readable: 'yes' } }] }));
    expect(p.pack!.files[0]!.mapInfo).toBeUndefined();
    const dir = mkdtempSync(join(tmpdir(), 'p19a-'));
    try {
      p.assets.push({ id: 'm', fileName: 'm.pack', originalName: 'Twin.lua', width: 0, height: 0 });
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'assets', 'm.pack'), 'function GetMapScriptInfo() return { Name = "Twin lakes" } end');
      await fillMapInfo(dir, p);
      expect(p.pack!.files[0]!.mapInfo).toMatchObject({ readable: true, name: 'Twin lakes' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('words, stand-ins and search', () => {
  it('says a stray recording as a recording, by its words', () => {
    const p = markedProject('Stray', 'A');
    const grass = newTweak('Grass');
    grass.area = 'resource';
    grass.row = { existing: 'RESOURCE_WHEAT' };
    grass.assets.ambience = 'x';
    p.components.push(grass);
    expect(validateProject(p)).toContainEqual(expect.objectContaining({ field: 'assets.ambience', message: expect.stringContaining('it holds a recording for “Background sound on the map”, which') }));
  });

  it('the database-state stand-in recording is a valid 16-bit stereo 44.1 kHz WAV', () => {
    expect(() => checkWav(minimalWav())).not.toThrow();
  });

  it('“Add to your mod” finds the sounds, music and map scripts', () => {
    const keys = (q: string) => searchAdd(q, [], false).map((r) => r.key);
    expect(keys('sound')).toEqual(expect.arrayContaining(['media:unitSound', 'recording:improvement:ambience', 'recording:unit:selectSound', 'recording:civilization:leaderAmbience']));
    expect(keys('music')).toEqual(expect.arrayContaining(['media:track', 'recording:civilization:peaceMusic']));
    expect(keys('map script')[0]).toBe('media:map');
    expect(keys('soundtrack')).toContain('media:track');
    expect(keys('ambient')).toContain('recording:improvement:ambience');
  });
});
