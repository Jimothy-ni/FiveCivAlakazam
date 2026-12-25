/** Both XML and SQL pair each script with exactly one sound under the same suffix. */
export function soundIdForScript(script: string): string {
  return script.replace(/^AS2D_/, 'SND_');
}

/** Recordings a new item can play. Keep these separate from picture places (no fit or atlas). */
export type AudioPlace = 'narration' | 'peaceMusic' | 'warMusic' | 'wonderAudio' | 'workAudio' | 'ambience' | 'ambienceSound'
  | 'leaderAmbience' | 'selectSound' | 'firstSelectSound';
interface AudioSlot {
  place: AudioPlace;
  label: string;
  column: string;
  hint: string;
}

/**
 * A leader's background sound in diplomacy: the program plays AS2D_AMBIENCE_<leader Type>_AMBIENCE
 * behind the leader's scene (exe 0x5a27b8 "AS2D_AMBIENCE_%s_AMBIENCE"; the game's 31, AS2D_AMBIENCE_LEADER_ALEXANDER_
 * AMBIENCE in AlexanderAudio2DScripts.xml 241-247). It is found by the
 * leader's Type, so a change to a game leader writes the game's own name again (not tried in a game: G434).
 */
const leaderAmbience: AudioSlot = { place: 'leaderAmbience', column: 'ScriptID', label: 'Background sound in diplomacy', hint: 'Loops quietly while you talk to the leader. Use a recording that loops smoothly.\nThe game’s own leaders have wind or birds, for example.' };

const civilization: readonly AudioSlot[] = [
  { place: 'narration', column: 'DawnOfManAudio', hint: 'Plays when a new game starts as this civilization.', label: 'Dawn of Man narration' },
  { place: 'peaceMusic', column: 'ScriptID', hint: 'The leader’s theme during peaceful diplomacy.', label: 'Leader music at peace' },
  { place: 'warMusic', column: 'ScriptID', hint: 'The leader’s theme during diplomacy at war.', label: 'Leader music at war' },
  leaderAmbience,
];
const building: readonly AudioSlot[] = [{ place: 'wonderAudio', column: 'WonderSplashAudio', hint: 'Plays when this world wonder is finished.', label: 'Wonder quote recording' }];
const greatWork: readonly AudioSlot[] = [{ place: 'workAudio', column: 'Audio', hint: 'Plays when the Great Work opens.', label: 'Great Work recording' }];

/**
 * A background sound on the map (docs/reference/game-code/art-sounds-map-scripts.md): a soundscape of
 * the item's own, named by its WorldSoundscapeAudioScript. Whether the game finds a mod's soundscape when it loads the
 * item waits for game tests G431 and G432, so the hints say so.
 */
const ambience: readonly AudioSlot[] = [
  { place: 'ambience', column: 'WorldSoundscapeAudioScript', label: 'Background sound on the map', hint: 'Loops while the camera is over it. Use one that loops smoothly. The game may not play it: not tried in a game yet.\nIt takes the place of the game’s own sound.' },
  { place: 'ambienceSound', column: 'WorldSoundscapeAudioScript', label: 'Now-and-then sound on the map', hint: 'A short sound, every 4 to 10 seconds while the camera is over it. The game may not play it: not tried in a game yet.\nIt plays over the background sound, like the game’s birds in a forest.' },
];

/**
 * A unit's own sound when it is selected: the program reads the unit's UnitGameplay2DScripts row
 * (exe 0x5a2708 "select * from UnitGameplay2DScripts where UnitType = ? limit 1"; its SelectionSound and
 * FirstSelectionSound, 0x5a2874 and 0x5a2860) and plays the 2D sound each names. The game's: GAME_SFX, a selection at
 * 75 (44 of its 52 AS2D_SELECT_ sounds), a first selection at 50 (all 50 AS2D_BIRTH_).
 */
const unit: readonly AudioSlot[] = [
  { place: 'selectSound', column: 'SelectionSound', label: 'Sound when selected', hint: 'Plays each time you select this unit, in place of the sound it would have.' },
  { place: 'firstSelectSound', column: 'FirstSelectionSound', label: 'Sound when first selected', hint: 'Plays the first time you select a newly made unit of this kind, in place of the sound it would have.' },
];

/** Recordings an item of an area can play: a new item's (`new`) or a change's to the game's own (`existing`). */
export function audioPlaces(area: string, mode: 'new' | 'existing' = 'new'): readonly AudioSlot[] {
  if (mode === 'existing') {
    if (area === 'terrain' || area === 'feature' || area === 'improvement') return ambience;
    if (area === 'leader') return [leaderAmbience];
    return area === 'unit' ? unit : [];
  }
  switch (area) {
    case 'civilization': return civilization;
    case 'building': return building;
    case 'greatWork': return greatWork;
    case 'improvement': return ambience;
    case 'unit': return unit;
    default: return [];
  }
}

/** Every recording place's words, by place (a stray recording's, validation). */
export function audioPlaceLabel(place: string): string | undefined {
  return [...civilization, ...building, ...greatWork, ...ambience, ...unit].find((s) => s.place === place)?.label;
}
