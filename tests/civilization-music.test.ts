/**
 * The music while playing as a civilization (Civilizations.SoundtrackTag). The program plays SONG_<tag>_PEACE_n and
 * SONG_<tag>_WAR_n and, with no tag, looks for a set named after the civilization's Type: a new civilization has none, so
 * it was silent until it had recordings of its own (docs/reference/game-code/art-sounds-map-scripts.md).
 */
import { describe, expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { ownMusicMoods } from '../src/core/civilizationMusic';
import { northPole } from '../src/core/exampleNorthPole';
import { newCivilization, newProject, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { catalogMethodsUsed } from '../src/core/methodCatalog';
import type { PackFile } from '../src/core/packFiles';
import { BASE_CIVILIZATIONS } from '../src/core/schema/civ5data';
import { leaderThemeSound, MUSIC_CHOICES, musicChoice, musicTagOf, NO_MUSIC } from '../src/core/schema/gameSounds2d';
import { GAME_SOUNDTRACKS_ALIKE } from '../src/core/schema/gameSounds2d.generated';
import type { CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { rows } from './support/civ5dbReal';
import { applyUpdateFiles, freshRealDb } from './support/civ5dbState';
import { markedProject } from './support/ownFiles';

const project = (...components: ModComponent[]): ModProject => {
  const p = markedProject('Music', 'A', { typePrefix: 'RV' });
  p.components = components;
  return p;
};
function civ(like: string, tag?: string): CivilizationComponent {
  const c = newCivilization('Atlantis');
  c.ext.leader.name = 'Atlas';
  c.lists = { ...c.lists, Civilization_CityNames: { added: [{ CityName: 'Atlantis' }] } };
  c.ext.borrowArtFromCiv = like;
  if (tag !== undefined) c.columns = { ...c.columns, SoundtrackTag: tag };
  return c;
}
function england(tag: string) {
  const c = newTweak('England changes');
  c.area = 'civilization';
  c.row = { existing: 'CIVILIZATION_ENGLAND' };
  c.columns = { SoundtrackTag: tag };
  return c;
}
function track(p: ModProject, target: string, moods: ('peace' | 'war')[] = ['peace', 'war'], tag?: string) {
  p.pack = { files: moods.map((mood): PackFile => ({ purpose: 'track', name: `${mood}.ogg`, mood, target, sourceAssetId: mood, ...(tag ? { tag } : {}) })) };
  for (const mood of moods) p.assets.push({ id: mood, fileName: `${mood}.pack`, originalName: `${mood}.ogg`, width: 0, height: 0 });
}
/** The tag the mod leaves on a civilization in the real database, and what the mod says of its music. */
function played(p: ModProject, type = 'CIVILIZATION_RV_ATLANTIS') {
  const db = freshRealDb();
  try {
    const mod = generateMod(p);
    expect(applyUpdateFiles(db, mod.files.filter((f) => f.updateDatabase))).toEqual([]);
    const said = mod.explain.flatMap((e) => e.details).filter((d) => /music during play/i.test(d));
    return { tag: rows(db, `SELECT SoundtrackTag FROM Civilizations WHERE Type='${type}'`)[0]!.SoundtrackTag, said };
  } finally {
    db.close();
  }
}
const issues = (p: ModProject) => validateProject(p).filter((i) => i.field === 'SoundtrackTag').map((i) => `${i.severity}: ${i.message}`);

describe('the game’s music sets', () => {
  it('are four, each offered once by a name every player has', () => {
    const sets = GAME_SOUNDTRACKS_ALIKE.filter((a) => !a.tags.includes('MINORS'));
    expect(sets).toHaveLength(4);
    for (const s of sets) expect(MUSIC_CHOICES.filter((c) => s.base.includes(c.value.toUpperCase())), s.tags[0]).toHaveLength(1);
  });

  it('every civilization to look like has one, by a name of the base game’s', () => {
    const base = new Set(GAME_SOUNDTRACKS_ALIKE.flatMap((a) => a.base));
    for (const { civ: type } of BASE_CIVILIZATIONS) {
      const tag = musicTagOf(type, type === 'CIVILIZATION_POLYNESIA' ? 'Aztec' : undefined);
      expect(base.has(String(tag).toUpperCase()), type).toBe(true);
      expect(musicChoice(tag), type).toBeDefined();
    }
  });
});

describe('a new civilization', () => {
  it('has the music of the one it looks like, and the mod says so', () => {
    expect(played(project(civ('CIVILIZATION_RUSSIA')))).toEqual({ tag: 'RUSSIA', said: ['Music during play: European (as England, Russia and America), following Looks like.'] });
    expect(played(project(civ(''))).tag).toBe('GREECE');
    expect(played(project(civ('CIVILIZATION_POLYNESIA'))).tag).toBe('Aztec');
  });

  it('takes a pack’s civilization’s recordings by the base game’s name, so nobody needs the pack for them', () => {
    expect(played(project(civ('CIVILIZATION_BABYLON'))).tag).toBe('ARABIA');
    expect(played(project(civ('CIVILIZATION_KOREA'))).tag).toBe('CHINA');
  });

  it('can have another, or none', () => {
    expect(played(project(civ('CIVILIZATION_RUSSIA', 'CHINA')))).toEqual({ tag: 'CHINA', said: ['Music during play: Asian (as China, Japan and India).'] });
    expect(played(project(civ('CIVILIZATION_RUSSIA', 'NONE')))).toEqual({ tag: 'NONE', said: ['Music during play: None.'] });
  });

  it('keeps recordings of its own, and a choice beside them is said to do nothing', () => {
    const c = civ('CIVILIZATION_RUSSIA');
    const p = project(c);
    track(p, c.id);
    expect(ownMusicMoods(p, c.id)).toEqual({ peace: true, war: true });
    const { tag, said } = played(p);
    expect(tag).toMatch(/_RV_ATLANTIS$/);
    expect(said).toContain('Music during play: its own recordings.');
    expect(issues(p)).toEqual([]);
    c.columns = { ...c.columns, SoundtrackTag: 'CHINA' };
    expect(played(p).tag).toMatch(/_RV_ATLANTIS$/);
    expect(issues(p)).toEqual([expect.stringMatching(/^warning: .*its own recordings under Maps and media play instead/)]);
  });

  it('with music the game does not have is warned about; a game set in any capitals is not', () => {
    expect(issues(project(civ('CIVILIZATION_RUSSIA', 'Lemuria')))).toEqual([expect.stringMatching(/^warning: .*music the game does not have/)]);
    expect(issues(project(civ('CIVILIZATION_RUSSIA', 'Russia')))).toEqual([]);
  });
});

/** The sounds a mod leaves under names starting so, in the real database, after `before` (a player without a pack). */
function sounds(p: ModProject, like: string, before = '') {
  const db = freshRealDb();
  try {
    if (before) db.exec(before);
    expect(applyUpdateFiles(db, generateMod(p).files.filter((f) => f.updateDatabase))).toEqual([]);
    return Object.fromEntries(rows(db, `SELECT ScriptID, SoundID, MaxVolume FROM Audio_2DSounds WHERE ScriptID LIKE '${like}' ORDER BY rowid`).map((r) => [String(r.ScriptID), `${String(r.SoundID)} ${String(r.MaxVolume)}`]));
  } finally {
    db.close();
  }
}

describe('recordings for one mood only', () => {
  it('leave the other to the game’s own sounds, by the music choice', () => {
    const c = civ('CIVILIZATION_RUSSIA');
    const p = project(c);
    track(p, c.id, ['peace']);
    const war = () => Object.values(sounds(p, 'SONG_%_WAR_%'));
    expect(war()).toHaveLength(50);
    expect(war()).toContain('SND_EUROPE_WAR_37 40');
    expect(Object.keys(sounds(p, 'SONG_%_PEACE_%'))).toHaveLength(1);
    expect(Object.keys(sounds(p, 'SONG_%_WAR_%'))[49]).toMatch(/_RV_ATLANTIS_WAR_50$/);
    expect(played(p).said).toEqual(['Music during play: its own recordings at peace; at war: European (as England, Russia and America), following Looks like.']);
    c.columns = { ...c.columns, SoundtrackTag: 'CHINA' };
    expect(war()[0]).toBe('SND_ASIA_EITHER_1 40');
    expect(issues(p)).toEqual([]);
    c.columns = { ...c.columns, SoundtrackTag: 'NONE' };
    expect(war()).toEqual([]);
  });

  it('the same on a change to a game civilization; one of the game’s sets has both already', () => {
    const c = england('');
    c.columns = {};
    const p = project(c);
    track(p, c.id, ['war']);
    expect(Object.values(sounds(p, 'SONG_%_PEACE_%'))).toHaveLength(40);
    track(p, c.id, ['war'], 'AZTEC');
    expect(sounds(p, 'SONG_%_PEACE_%')).toEqual({});
  });
});

describe('a new leader’s theme in diplomacy', () => {
  const THEME = 'AS2D_LEADER_MUSIC_%';
  const names = (peace: string, war: string) => ({ AS2D_LEADER_MUSIC_RV_ATLAS_PEACE: peace, AS2D_LEADER_MUSIC_RV_ATLAS_WAR: war });
  const said = (p: ModProject) => generateMod(p).explain.flatMap((e) => e.details).filter((d) => d.startsWith('Leader music:'));

  it('every leader of the game has one for both moods', () => {
    for (const { leader } of BASE_CIVILIZATIONS) for (const mood of ['peace', 'war'] as const) expect(leaderThemeSound(leader, mood), leader).toBeDefined();
    expect(leaderThemeSound('LEADER_HARALD', 'war')).toEqual({ sound: 'SND_LEADER_MUSIC_BLUETOOTH_WAR', volume: 55 });
  });

  it('is that of the leader whose scene it has, by the game’s own sound, and the sounds are read again', () => {
    const c = civ('CIVILIZATION_RUSSIA');
    const p = project(c);
    expect(sounds(p, THEME)).toEqual(names('SND_LEADER_MUSIC_CATHERINE_PEACE 40', 'SND_LEADER_MUSIC_CATHERINE_WAR 40'));
    expect(said(p)).toEqual(['Leader music: Russia (Catherine).']);
    const built = buildMod(p, () => Buffer.alloc(0), { includeArt: false });
    expect(built.files.find((f) => f.path.endsWith('.modinfo'))!.content.toString()).toContain('<ReloadAudioSystem>1</ReloadAudioSystem>');
    expect(built.files.filter((f) => /\.(wav|ogg|mp3)$/.test(f.path))).toEqual([]);
    c.ext.borrowSceneFromLeader = 'LEADER_ELIZABETH';
    expect(sounds(p, THEME)).toEqual(names('SND_LEADER_MUSIC_ELIZABETH_PEACE 40', 'SND_LEADER_MUSIC_ELIZABETH_WAR 40'));
  });

  it('can be another’s, or none', () => {
    const c = civ('CIVILIZATION_RUSSIA');
    c.ext.leaderMusic = 'LEADER_AUGUSTUS';
    expect(sounds(project(c), THEME)).toEqual(names('SND_LEADER_MUSIC_CEASAR_PEACE 45', 'SND_LEADER_MUSIC_CEASAR_WAR 45'));
    c.ext.leaderMusic = 'NONE';
    expect(sounds(project(c), THEME)).toEqual({});
    expect(said(project(c))).toEqual(['Leader music: None.']);
    c.ext.leaderMusic = 'LEADER_GONE';
    expect(validateProject(project(c)).find((i) => i.field === 'ext.leaderMusic')).toMatchObject({ severity: 'error' });
  });

  it('of a pack’s leader is a base game leader’s for a player without the pack', () => {
    const c = civ('CIVILIZATION_RUSSIA');
    c.ext.leaderMusic = 'LEADER_SEJONG';
    const p = project(c);
    expect(sounds(p, THEME)).toEqual(names('SND_LEADER_MUSIC_SEJONG_PEACE 45', 'SND_LEADER_MUSIC_SEJONG_WAR 45'));
    expect(sounds(p, THEME, "DELETE FROM Leaders WHERE Type='LEADER_SEJONG'")).toEqual(names('SND_LEADER_MUSIC_WU_ZETIAN_PEACE 50', 'SND_LEADER_MUSIC_WU_ZETIAN_WAR 50'));
    expect(said(p)).toEqual(['Leader music: Korea (Sejong); players without the Korea DLC hear China (Wu Zetian).']);
    // The pack by its name in Mod properties, though the game's files have “&”.
    c.ext.leaderMusic = 'LEADER_PACHACUTI';
    expect(said(project(c))[0]).toMatch(/^Leader music: .+; players without the Spain and Inca DLC hear /);
    c.ext.leaderMusic = 'LEADER_BOUDICCA';
    expect(said(project(c))[0]).toMatch(/; players without the Gods and Kings expansion hear /);
  });

  it('gives way to its own recording, mood by mood', () => {
    const c = civ('CIVILIZATION_RUSSIA');
    const p = project(c);
    c.assets = { ...c.assets, peaceMusic: 'own' };
    p.assets.push({ id: 'own', fileName: 'own.wav', originalName: 'own.wav', width: 0, height: 0, duration: 1 });
    const now = sounds(p, THEME);
    expect(Object.keys(now)).toHaveLength(2);
    expect(now.AS2D_LEADER_MUSIC_RV_ATLAS_PEACE).toMatch(/^SND_LEADER_MUSIC_RV_ATLAS_PEACE /);
    expect(now.AS2D_LEADER_MUSIC_RV_ATLAS_WAR).toBe('SND_LEADER_MUSIC_CATHERINE_WAR 40');
    expect(said(p)).toEqual(['Leader music: its own recordings at peace; at war: Russia (Catherine).']);
  });

  it('of Santa Claus is Casimir’s, a Christmas carol', () => {
    const santa = Object.values(sounds(northPole.build(), THEME));
    expect(santa).toEqual(['SND_LEADER_MUSIC_CASIMIR_PEACE 65', 'SND_LEADER_MUSIC_CASIMIR_WAR 65']);
  });
});

describe('a change to a game civilization', () => {
  it('can give it another set', () => {
    const p = project(england('CHINA'));
    expect(played(p, 'CIVILIZATION_ENGLAND')).toEqual({ tag: 'CHINA', said: [expect.stringContaining('Asian (as China, Japan and India)')] });
    expect(issues(p)).toEqual([]);
    expect(issues(project(england('Lemuria')))).toHaveLength(1);
  });
});

it('the audit file names the music and the leader’s theme among what the mod uses', () => {
  const civ = newCivilization('Atlantis');
  const p = newProject('Music', 'Test');
  p.components.push(civ);
  const used = () => Object.fromEntries(catalogMethodsUsed(p).map((m) => [m.id, m.rows]));
  expect(used()).toMatchObject({ 'civ.soundtrack': 1, 'civ.leader_theme': 2 });
  civ.columns.SoundtrackTag = 'ENGLAND';
  expect(used()).toMatchObject({ 'civ.soundtrack': 1 });
  civ.ext.leaderMusic = NO_MUSIC;
  expect(used()).not.toHaveProperty('civ.leader_theme');
});
