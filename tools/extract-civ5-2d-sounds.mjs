#!/usr/bin/env node
/**
 * Extract what the game's own sound XML defines for 2D sounds into src/core/schema/gameSounds2d.generated.ts:
 * - the name of every 2D sound (each <ScriptID>AS2D_…</ScriptID> of the base game's, the expansions' and every DLC's
 *   sound XML, scenarios included), front-coded as the text keys are (tools/game-text-keys.mjs `frontCode`);
 * - every civilization music set, by its tag (SONG_<tag>_PEACE_n / SONG_<tag>_WAR_n): how many recordings each mood
 *   has, and which sets play the very same recordings (nineteen civilizations share one), with those the base game
 *   itself defines (in Assets/Sounds, so every player has them), and the sounds of each, as numbered runs;
 * - every leader's theme in diplomacy (AS2D_LEADER_MUSIC_<leader>_PEACE / _WAR): the sound's name and volumes;
 * - every soundscape of AudioSoundscapeScripts.xml (the program loads it as XML; the database's Audio_SoundScapes is
 *   empty): its volume, grid distance, priority and elements.
 *
 * Why (docs/reference/game-code/art-sounds-map-scripts.md): the all-DLC export holds no row
 * of any sound table (the game defines its sounds in XML, read by its program), so what the game has is read here.
 * A trigger file may name a 2D sound (a leader scene's voice): 5CAM offers a recording only for a name the game lacks.
 * A civilization music recording added to a game music set is numbered after the game's own. A change to a game
 * terrain's or feature's background sound keeps the game soundscape's other sounds.
 *
 *   node tools/extract-civ5-2d-sounds.mjs "<Civ V folder>/Assets"
 *   node tools/extract-civ5-2d-sounds.mjs "<Civ V folder>/Assets" --check   (fails if the file is out of date)
 *
 * Read-only on the game folder. Budget: 40,000 bytes.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { xmlFiles } from './civ5-files.mjs';
import { frontCode, sortKeys } from './game-text-keys.mjs';

export const GAME_SOUNDS_2D_FILE = 'src/core/schema/gameSounds2d.generated.ts';
export const GAME_SOUNDS_2D_BUDGET = 40000;

const assets = process.argv[2];
if (!assets || assets.startsWith('--')) {
  console.error('usage: node tools/extract-civ5-2d-sounds.mjs "<Civ V folder>/Assets" [--check]');
  process.exit(1);
}

const names = new Set();
const songs = new Map();
/** Each set's recordings, "PEACE SND_…", and the sets the base game's own files define. */
const songSounds = new Map();
const baseSongs = new Set();
/** Each leader's theme in diplomacy: { PEACE: [sound, volume], WAR: … }. */
const themes = new Map();
let soundscapeFile = '';
for (const file of xmlFiles(assets).sort()) {
  const text = readFileSync(file, 'latin1');
  if (/[\\/]AudioSoundscapeScripts\.xml$/i.test(file) && /[\\/]Sounds[\\/]XML[\\/]/i.test(file) && !soundscapeFile) soundscapeFile = text;
  for (const m of text.matchAll(/<ScriptID>\s*(AS2D_[A-Za-z0-9_]+)\s*<\/ScriptID>/g)) names.add(m[1].toUpperCase());
  for (const m of text.matchAll(/<ScriptID>\s*SONG_([A-Za-z0-9]+)_(PEACE|WAR)_(\d+)\s*<\/ScriptID>/g)) {
    const tag = m[1].toUpperCase();
    const set = songs.get(tag) ?? { peace: new Set(), war: new Set() };
    set[m[2] === 'PEACE' ? 'peace' : 'war'].add(Number(m[3]));
    songs.set(tag, set);
    if (file.startsWith(join(assets, 'Sounds'))) baseSongs.add(tag);
  }
  for (const m of text.matchAll(/<Script2DSound>([\s\S]*?)<\/Script2DSound>/g)) {
    const theme = /<ScriptID>\s*AS2D_LEADER_MUSIC_([A-Z_]+)_(PEACE|WAR)\s*<\/ScriptID>/.exec(m[1]);
    if (theme) {
      const sound = /<SoundID>\s*([^<]*?)\s*<\/SoundID>/.exec(m[1])[1];
      const volume = Number(/<iMaxVolume>\s*(\d+)/.exec(m[1])[1]);
      const name = new RegExp(`^SND_LEADER_MUSIC_([A-Z_]+)_${theme[2]}$`).exec(sound)?.[1];
      if (!name) throw new Error(`${theme[0]} names ${sound}, not a leader's theme`);
      themes.set(theme[1], { ...themes.get(theme[1]), name, [theme[2]]: volume });
    }
    const song = /<ScriptID>\s*SONG_([A-Za-z0-9]+)_(PEACE|WAR)_\d+\s*<\/ScriptID>/.exec(m[1]);
    const sound = /<SoundID>\s*([^<]*?)\s*<\/SoundID>/.exec(m[1])?.[1];
    if (!song || !sound) continue;
    const tag = song[1].toUpperCase();
    songSounds.set(tag, (songSounds.get(tag) ?? new Set()).add(`${song[2]} ${sound.toUpperCase()}`));
  }
}
if (names.size < 2000) throw new Error(`only ${names.size} 2D sound names: is ${assets} the game's Assets folder?`);
if (!soundscapeFile) throw new Error('Sounds/XML/AudioSoundscapeScripts.xml not found');

const tag = (block, name) => new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`).exec(block)?.[1];
const num = (block, name, fallback) => {
  const v = tag(block, name);
  return v === undefined ? fallback : Number(v);
};
const scapes = [];
for (const m of soundscapeFile.matchAll(/<ScriptSoundscape>([\s\S]*?)<\/ScriptSoundscape>/g)) {
  const head = m[1].split('<SoundscapeElement>')[0];
  const elements = [...m[1].matchAll(/<SoundscapeElement>([\s\S]*?)<\/SoundscapeElement>/g)].map((e) => ({
    type: tag(e[1], 'ScriptType') ?? '2D',
    scripts: [...e[1].matchAll(/<ScriptID>\s*([^<]*?)\s*<\/ScriptID>/g)].map((s) => s[1]),
    minTime: num(e[1], 'iMinTimeMustNotPlayAgain', 0),
    maxTime: num(e[1], 'iMaxTimeMustNotPlayAgain', 0),
    bed: num(e[1], 'bIsSoundBed', 0) === 1,
  }));
  scapes.push({
    id: tag(head, 'ScriptID'),
    minVolume: num(head, 'iMinVolume', 100),
    maxVolume: num(head, 'iMaxVolume', 100),
    minGrid: num(head, 'fMinGridDistance', 0),
    maxGrid: num(head, 'fMaxGridDistance', 0),
    priority: num(head, 'fPriority', 1),
    elements,
  });
}
if (scapes.length < 8) throw new Error(`only ${scapes.length} soundscapes read`);

const sorted = sortKeys([...names]);
const lines = frontCode(sorted, 'AS2D_', /^AS2D_[A-Z0-9_]+$/, '2D sound name');
// Each mood: its highest number, and the numbers below it the game has no recording for (Aztec's peace music skips 8).
const mood = (used) => {
  const max = Math.max(...used);
  const missing = [];
  for (let n = 1; n < max; n++) if (!used.has(n)) missing.push(n);
  return `{ max: ${max}, missing: [${missing.join(', ')}] }`;
};
const songLines = [...songs.keys()].sort().map((t) => `  ${t}: { peace: ${mood(songs.get(t).peace)}, war: ${mood(songs.get(t).war)} },`);
const alike = new Map();
for (const t of [...songs.keys()].sort()) {
  const key = [...(songSounds.get(t) ?? [])].sort().join('|');
  if (!key) throw new Error(`SONG_${t}_… names no sound`);
  alike.set(key, [...(alike.get(key) ?? []), t]);
}
// A mood's sounds as runs of numbers: SND_EUROPE_PEACE_1 to _27, SND_EUROPE_EITHER_1 to _13.
const runs = (key, moodName) => {
  const numbers = new Map();
  for (const one of key.split('|')) {
    const m = new RegExp(`^${moodName} (SND_[A-Z_]+_)(\\d+)$`).exec(one);
    if (m) numbers.set(m[1], [...(numbers.get(m[1]) ?? []), Number(m[2])]);
    else if (one.startsWith(`${moodName} `)) throw new Error(`${one}: not a numbered sound`);
  }
  const out = [];
  for (const [prefix, all] of numbers) {
    let from;
    for (const n of all.sort((a, b) => a - b)) {
      if (from !== undefined && n === out.at(-1)[2] + 1) out.at(-1)[2] = n;
      else out.push([prefix, (from = n), n]);
    }
  }
  return JSON.stringify(out);
};
const alikeLines = [...alike].map(([key, tags]) => `  { tags: ${JSON.stringify(tags)}, base: ${JSON.stringify(tags.filter((t) => baseSongs.has(t)))},\n    peace: ${runs(key, 'PEACE')}, war: ${runs(key, 'WAR')} },`);
if (themes.size < 43) throw new Error(`only ${themes.size} leaders' themes read`);
const themeLines = [...themes.keys()].sort().map((t) => {
  const { name, PEACE, WAR } = themes.get(t);
  if (!PEACE || !WAR) throw new Error(`${t} has one theme only`);
  return `  ${t}: { ${name === t ? '' : `sound: '${name}', `}peace: ${PEACE}, war: ${WAR} },`;
});
const scapeLines = scapes.map((s) => `  ${JSON.stringify(s)},`);
const text = `// Generated by tools/extract-civ5-2d-sounds.mjs from the installed game. Do not edit by hand.
/**
 * What the game's sound XML defines for 2D sounds (the base game, both expansions and every DLC): every 2D sound name
 * (AS2D_…), front-coded (tools/game-text-keys.mjs \`frontCode\`; reader src/core/schema/gameSounds2d.ts); each
 * civilization music set by its tag, with the highest number of each mood and the numbers it skips; and every soundscape of
 * Sounds/XML/AudioSoundscapeScripts.xml.
 */

export const GAME_SOUNDS_2D_COUNT = ${sorted.length};

export const GAME_SOUNDS_2D_PACKED: readonly string[] = [
${lines.map((l) => `  '${l}',`).join('\n')}
];

/** SONG_<tag>_PEACE_n and SONG_<tag>_WAR_n, by the tag in capitals: each mood's highest n and the n below it with no recording. */
export interface GameSoundtrackMood { max: number; missing: readonly number[] }
export const GAME_SOUNDTRACKS: Readonly<Record<string, { peace: GameSoundtrackMood; war: GameSoundtrackMood }>> = {
${songLines.join('\n')}
};

/** The sets that play the very same recordings, peace and war; \`base\`: those the base game itself defines, so every player has them. \`peace\` and \`war\`: its sounds, by the start of their name and the first and last number. */
export type GameSoundRun = readonly [prefix: string, first: number, last: number];
export const GAME_SOUNDTRACKS_ALIKE: readonly { tags: readonly string[]; base: readonly string[]; peace: readonly GameSoundRun[]; war: readonly GameSoundRun[] }[] = [
${alikeLines.join('\n')}
];

/** Each leader's theme in diplomacy, by the leader's Type without LEADER_: its volumes, and the leader's name in its sound (SND_LEADER_MUSIC_<name>_PEACE and _WAR) where it differs. */
export const GAME_LEADER_THEMES: Readonly<Record<string, { sound?: string; peace: number; war: number }>> = {
${themeLines.join('\n')}
};

export interface GameSoundscapeElement { type: string; scripts: string[]; minTime: number; maxTime: number; bed: boolean }
export interface GameSoundscape { id: string; minVolume: number; maxVolume: number; minGrid: number; maxGrid: number; priority: number; elements: GameSoundscapeElement[] }

export const GAME_SOUNDSCAPES: readonly GameSoundscape[] = [
${scapeLines.join('\n')}
];
`;
const bytes = Buffer.byteLength(text);
if (bytes > GAME_SOUNDS_2D_BUDGET) {
  console.error(`${GAME_SOUNDS_2D_FILE} is ${bytes} bytes, over its budget of ${GAME_SOUNDS_2D_BUDGET}.`);
  process.exit(1);
}
const out = join(import.meta.dirname, '..', GAME_SOUNDS_2D_FILE);
if (process.argv.includes('--check')) {
  let existing = '';
  try { existing = readFileSync(out, 'utf8'); } catch { /* missing counts as out of date */ }
  if (existing !== text) {
    console.error(`${GAME_SOUNDS_2D_FILE} is out of date; run the tool again.`);
    process.exit(1);
  }
  console.log(`${GAME_SOUNDS_2D_FILE} is up to date (${sorted.length} names, ${songs.size} music sets, ${scapes.length} soundscapes, ${bytes} bytes).`);
} else {
  writeFileSync(out, text);
  console.log(`${sorted.length} names, ${songs.size} music sets, ${scapes.length} soundscapes -> ${GAME_SOUNDS_2D_FILE} (${bytes} bytes)`);
}
