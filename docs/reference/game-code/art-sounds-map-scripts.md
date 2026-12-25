# The reference-only and map-script tables

Tables: `ArtStyleTypes`; `AnimationCategories`, `AnimationPath_Entries`, `AnimationPaths`,
`EntityEvent_AnimationPaths`, `EntityEvents`; `Audio_3DSounds`, `Audio_ScriptTypes`, `Audio_SoundLoadTypes`,
`Audio_SoundScapeElementScripts`, `Audio_SoundScapeElements`, `Audio_SoundScapes`, `Audio_SoundTypes`,
`Audio_SpeakerChannels`; `MapScripts`, `MapScriptOptions`, `MapScriptOptionPossibleValues`, `MapScriptRequiredDLC`.
For the tables 5CAM leaves out, `docs/db-coverage.md` gives the reasons found here.

A table is left out only where the game gives a reason, cited below by file and line.

## Sources used (read this first)

- **DLL:** the Firaxis DLL source (same version and caveats as the
  other notes). Paths are relative to `CvGameCoreDLL_Expansion2/` unless they start with `CvGameCoreDLLUtil/`.
- **The game's program** (`CivilizationV_DX11.exe`, the Brave New World build in the Steam install). It has no
  source; what it does is read from the text it holds (`strings -t x`). Each citation gives the string and its hex
  offset in the file. A string shows a query or a name the program uses; it does not show when the program uses it.
  Where a line names `CivilizationV.exe` and an address, that place of its machine code was read (music only).
- **Game files** (read only), under `…/Sid Meier's Civilization V/Assets/`:
  - `SQL/Civ5EngineDatabaseSchema.sql` (the program's own tables: the audio and map-script tables are made here, not
    by any game XML);
  - `Gameplay/XML/GameInfo/CIV5ArtStyleTypes.xml`, `Gameplay/XML/Units/Civ5AnimationCategories.xml`,
    `Civ5AnimationPaths.xml`, `Civ5EntityEvents.xml`;
  - `Sounds/XML/` (`AudioParams.xml`, `Audio2DScripts.xml`, `AudioDefines.xml`, `AudioSoundscapeScripts.xml`,
    `Warrior3DScripts.xml` and the other unit `*3DScripts.xml`);
  - `DLC/DLC_03/Polynesia.Civ5Pkg` and its `Buildings/Civ5ArtDefines_CityBuildings_Polynesia.xml`,
    `Sounds/XML/MaoriWarrior3DScripts.xml`, `Units/Civ5ArtDefines_Polynesia_UnitMembers.xml`;
  - the map scripts `Maps/*.lua` and the setup screens `UI/FrontEnd/GameSetup/AdvancedSetup.lua`,
    `UI/FrontEnd/Multiplayer/GameSetup/MPGameOptions.lua`.
- **Base rows:** `docs/reference/civ5db/`.
- "Read" means traced in code or data; nothing here was run in a game. Game tests are numbered G430-G435
  (`docs/game-tests.md`).

## What 5CAM offers

### Audio_3DSounds: the sounds of a mod's own unit model

**How it works.** A unit model's description (`.fxsxml`) names a trigger file (`<TimedTrigger file="….ftsxml"/>`).
That file's `FTimedTriggerSound` triggers name the 3D sounds the model plays at each moment of each animation, by
name (such as `event="AS3D_UNIT_<NAME>_ATTACK_VOX"` on the attack animations,
`AS3D_UNIT_<NAME>_DEATH_VOX` on the deaths, and the game's own `AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)` for its steps). The
program loads every 3D sound from the database (`SELECT * FROM Audio_3DSounds`, exe 0x5a1cd8) and each sound's file
from `Audio_Sounds` joined with its load type (exe 0x5a19a0). Firaxis ships its own unit sounds the same way in XML
(`DLC/DLC_03/Sounds/XML/MaoriWarrior3DScripts.xml` 387-394, `AS3D_UNIT_MAORI_WARRIOR_ATTACK_VOX_H`, `GAME_SFX`,
volume 35-60) and lists them in its package (`Polynesia.Civ5Pkg`, `<AudioScripts3D>MaoriWarrior3DScripts.xml`). A
mod writes the same rows to the database (`Audio_Sounds` and `Audio_3DSounds`, `GAME_SFX`). The DLL never reads either
table. Two mods may ship one model with the same sound names; the second one's plain `INSERT` of a name the first wrote
then fails, and SQLite stops the file there.

A trigger file may also name **2D sounds**: a leader scene's (`AS2D_LEADER_SPEECH_…`, `AS2D_LEADER_SFX_…`), whose rows are
in `Audio_Sounds` and `Audio_2DSounds`. The game's own:
its 437 `AS2D_LEADER_SPEECH_` sounds are `GAME_SPEECH` (172 at 95, 25 at 75-82, the rest with no volume of their own), its `AS2D_LEADER_SFX_`
and `AS2D_UNIT_LEADER_` sounds `GAME_SFX` at 10-100 (30, 40, 50 and 70 the commonest). The game's 2,736 2D sound names
are read from its sound XML (`tools/extract-civ5-2d-sounds.mjs`, `src/core/schema/gameSounds2d.ts`): the all-DLC export
holds no row of any sound table.

**The goal and where it is reached.** "My unit's own model plays its own attack and death sounds." A model comes in
through **Maps and media** ("3D model"). 5CAM reads each imported trigger file's sound names at
import, and a recording (WAV, MP3 or Ogg Vorbis, as the existing era-music files) added under **Maps and media** can be
"Sound a model plays", for one of those names (a 3D sound of a unit model or a 2D sound of a leader scene). The
dropdown names each sound in words ("… attack voice", the name shown muted under it) and leaves out names another
recording took. "How loud" offers the game's levels for the kind: a unit's voice 35-60 (124 of the game's VOX sounds)
or weapon and effect 65-90 (426 of its weapon sounds); a scene's speech `GAME_SPEECH` 95 or effect `GAME_SFX` 50. It
starts from the name (VOX, SPEECH: a voice). The export writes one `Audio_Sounds` row (`SND_…`, the file's prefixed
name, `DynamicResident`) and one `Audio_3DSounds` or `Audio_2DSounds` row, both `INSERT OR REPLACE`: when another mod
loaded first with the same model's names, the one model plays this mod's recording, and nothing after it in the file
is lost (a plain `INSERT` would stop the file). It imports the file and sets
`ReloadAudioSystem`. Checks: the name must look like a sound name (`AS3D_` or `AS2D_`, capitals, digits, underscores),
must be one a trigger file of the mod plays (a warning otherwise: nothing would play it), may have one recording, and
the game's own names (the `$(TERRAIN)` steps and every name Firaxis ships) are not offered. A model that names a sound
no recording gives is a warning that says which; a family the game fills in that the game does not have
(`…_$(WEAPON)`, `…_$(TERRAIN)` of the model's own) is a warning too, since one recording cannot stand for a family.
Game test **G430**.

**Not reached:** a unit that uses a game model keeps that model's sounds. Its trigger file is inside the game's packed
files and names the game's own sounds; a mod row of the same name would be a second definition of a sound the game
loads from its own XML, which nothing shows to work. The closest: import a model (even a copy of the game's) with a
trigger file that names sounds of its own.

### Audio_SoundScapes, Audio_SoundScapeElements, Audio_SoundScapeElementScripts: a background sound on the map

**How it works.** A terrain, a feature (natural wonders included) and an improvement each name a soundscape in
`WorldSoundscapeAudioScript`. The DLL turns the name into the audio system's number when it loads the row
(`CvInfos.cpp` 5044-5051 features, 5317-5324 terrains; `CvImprovementClasses.cpp` 242-249; `gDLL->GetAudioTagIndex(…,
AUDIOTAG_SOUNDSCAPE)`, `CvGameCoreDLLUtil/include/CvEnums.h` 1958-1967) and hands it to the program
(`CvDllTerrainInfo.cpp` 100-102, `CvDllFeatureInfo.cpp` 125-127, `CvDllImprovementInfo.cpp` 109-111). The program
loads soundscapes from the database: `SELECT * FROM Audio_SoundScapes` (exe 0x5a1f6c), each one's elements in order
(`… FROM Audio_SoundScapeElements WHERE ScriptID = ? ORDER BY SoundScapeIndex`, 0x5a1f90) and each element's 2D sounds
(`SELECT ScriptIndex, ScriptID FROM Audio_SoundScapeElementScripts WHERE SoundScapeScriptID = ? AND SoundScapeIndex =
? ORDER BY ScriptIndex`, 0x5a1fe8); a soundscape naming a sound it lacks is an error it logs (`ERROR: Soundscape '%s'
refers to non-existent sound: '%s'`, 0x5cf4f8). The tables' columns and defaults are in
`Civ5EngineDatabaseSchema.sql` 258-279.

**The bed column the program reads is not the schema's.** After the
element query the program names the columns it reads from each element row, in order: `ScriptID`, `SoundScapeIndex`
(0x5a20e4), `ScriptType` (0x5a20f4), `MinTimeMustNotPlayAgain` (0x5a2100), `MaxTimeMustNotPlayAgain` (0x5a2118) and
`IsBed` (0x5a2130). The schema's column is `IsSoundBed` (`Civ5EngineDatabaseSchema.sql` 271). The program's only
string of that word is `bIsSoundBed` (0x5cf56c), a tag of its sound-XML reader, among the XML soundscape tags
(`fPriority` 0x5cf4a0, `SoundscapeElement` 0x5cf4ac, `iMinTimeMustNotPlayAgain` 0x5cf534) and the XML loader's error
texts; no string names the database column `IsSoundBed`. The same happens for the 2D and 3D sounds: the program names `DontPlayThisSoundEver`
(0x5a1b78, 0x5a1dcc) where the schema has `DontPlay`. So a row in `Audio_SoundScapeElements` cannot mark a bed through
the schema's column: the element is read as not a bed (a sound played now and then, with no wait when the row gives
none). Two ways to mark one:
- **The game's own soundscapes are XML** (`Sounds/XML/AudioSoundscapeScripts.xml`, `<bIsSoundBed>`), found by the
  program by file pattern (`*SoundScapeScripts.xml` beside `*2DScripts.xml`, 0x5a4d74, under `Assets/Sounds`, 0x5a4d14)
  and, for a download, by its package's `<AudioScripts2D>` lines (`Polynesia.Civ5Pkg` 47-54). A mod has no package file,
  and nothing shows the program reading a mod's sound XML.
- **The database, with the column the program reads.** 5CAM writes the elements (with `IsSoundBed` 1 on the
  bed, for a program that reads it) and then two SQL files of their own, each run alone so a failure in one loses
  nothing else: `SQL/SoundscapeBedColumn.sql` adds `IsBed INTEGER DEFAULT 0` to `Audio_SoundScapeElements` (it fails,
  harmlessly, when another mod added it first) and `SQL/SoundscapeBeds.sql` sets `IsBed = 1` on each bed this mod
  writes. This is the way 5CAM takes: it follows the program's own column list, and it should not harm the rest of the mod.
  Whether the program then plays the bed as a loop is game test **G431**.

The game's own beds are loaded `RESIDENT` (all ten, `AudioDefines.xml`: `SND_AMBIENCE_FOREST_BED` 1151-1155), its other
ambience `DYNAMIC_RES` (102 sounds); 5CAM's bed is `Resident`, its sound now and then `DynamicResident`.

**No game improvement sets `WorldSoundscapeAudioScript`** (every `Improvements` row of the export leaves it empty): a new
improvement and a change to one have no game soundscape to keep. The terrains and features that do are listed below.

The game's own soundscapes are in XML (`Sounds/XML/AudioSoundscapeScripts.xml`, ten of them, read into
`src/core/schema/gameSounds2d.generated.ts` by `tools/extract-civ5-2d-sounds.mjs`): each has a looping "bed" element
(`bIsSoundBed`) and usually one element of several short sounds played every 4-10 or 4-12 seconds
(`ASSS_AMBIENCE_FOREST` 58-80: grid distance 3 to 5, volume 40, priority 6; its bed `AS2D_AMBIENCE_FOREST_BED`,
`GAME_AMBIENCE`, volume 65, looping, `Audio2DScripts.xml` 405-411; the birds 40-50, 30-45). Priorities: coast 2,
swamp 4, forest and jungle 6, the rest 1 (the default).

The game's Tundra and Snow both name `ASSS_AMBIENCE_TUNDRA`
(`Gameplay/XML/Terrain/CIV5Terrains.xml` 94, 107), which no file defines; `ASSS_AMBIENCE_SNOW` is defined and unused.
`Era_CitySoundscapes` names `ASSS_CITY_*_SELECT_AMB`, which no file defines either; the program builds a city's sound
name itself (`AS2D_AMBIENCE_CITY_%s_%s`, exe 0x5a279c).

**The goal and where it is reached.** "My new improvement (or a game terrain, feature or natural wonder) has its own
sound when the camera is over it." It takes the three tables, two 2D
sounds and the column. It is offered where the beginner looks, on the item: a new improvement's **Text, art and
sound** tab (under Sound, beside its icon) and a change to a game terrain, feature (natural wonders included) or
improvement, under **Sound** on Basics, with the existing recording editor (trim, fade, normalise; stored as PCM WAV).
Two recordings: **Background sound on the map** (the looping bed) and **Now-and-then sound on the map** (played every
4 to 10 seconds). The export writes, per item: `Audio_Sounds` and `Audio_2DSounds` for each recording
(`GAME_AMBIENCE`; the background looping at volume 65 and loaded `Resident`, the other not looping at 40-50), one
`Audio_SoundScapes` row `ASSS_5CAM_<its Type>` (a change's with the mod's prefix in front of the game's Type,
`ASSS_5CAM_<prefix>_TERRAIN_GRASS`, so two mods' never meet; volume 40, grid distance 3-5, priority 6 for a feature or
improvement, 1 for a terrain, as the game's), one `Audio_SoundScapeElements` row per recording (the background
`IsSoundBed` 1 and `IsBed` 1, above; the other 4000-10000 ms) and one `Audio_SoundScapeElementScripts` row per element,
and sets the item's `WorldSoundscapeAudioScript` to the soundscape. Every id and file name of a change's recordings
carries the prefix (`AS2D_5CAM_AMBIENCE_<prefix>_TERRAIN_GRASS`; with no prefix, the mod's id).

**A change keeps the game's other sounds.** Setting one of the two recordings on a game terrain or feature does not
silence the rest of its soundscape: the new soundscape takes the game's volume, distance and priority
(`ASSS_AMBIENCE_GRASSLANDS`: 30) and, after the item's own elements, every game element of the kind the change gives no
recording for. A now-and-then sound alone on a forest keeps the forest's bed (`AS2D_AMBIENCE_FOREST_BED`, marked a bed
as above); a background alone on a jungle keeps its seven sounds now and then (5-10 seconds). Game test **G431** (a
terrain change), **G432** (a new improvement). Whether the DLL's lookup at load sees a mod's soundscape is the open question: it runs
when the DLL reads the row, and the mod's sound rows reach the audio system through `ReloadAudioSystem`; if the lookup
runs first, the number is -1 and the tile is silent. The hint says so.

**Not offered:** choosing another of the game's soundscapes for a change (a pick of names); that is a setting outside
the guided editors (other-settings.md).

### A leader's background sound in diplomacy

**How it works.** Behind a leader's scene the program loops a 2D sound it names itself: `AS2D_AMBIENCE_%s_AMBIENCE`
(exe 0x5a27b8, after the city sound's `AS2D_AMBIENCE_CITY_%s_%s`, 0x5a279c). What fills `%s` is the leader's Type:
the game's 31 are `AS2D_AMBIENCE_LEADER_<leader>_AMBIENCE` for leaders of those Types (`AlexanderAudio2DScripts.xml`
241-247: `AS2D_AMBIENCE_LEADER_ALEXANDER_AMBIENCE`, `GAME_SFX`, volume 20, looping; Maria I's is
`AS2D_AMBIENCE_LEADER_MARIA_I_AMBIENCE`, her Type's own `_I`). Of the game's eleven read in its leader scripts, five are at 25, the others
20-60, all `GAME_SFX` and all but one looping.

**The goal and where it is reached.** "My leader has the wind (or a crowd, or birds) behind them in diplomacy." On a new
civilization, under Basics → Sound beside the leader's music, and on a change to a game leader, under Sound: one
recording, **Background sound in diplomacy**, through the recording editor. The export writes `Audio_Sounds` and
`Audio_2DSounds` (`AS2D_AMBIENCE_<leader Type>_AMBIENCE`, `GAME_SFX`, looping, 25). The script name is the program's,
so on a game leader it is the game's own name again: the sound and file get the mod's prefix
(`SND_<prefix>_AMBIENCE_LEADER_ALEXANDER_AMBIENCE`, `Audio/<prefix>_AMBIENCE_LEADER_ALEXANDER_AMBIENCE.wav`), and the
rows go in a file of their own, `SQL/GameNamedSounds.sql`, with `INSERT OR REPLACE`. Two mods may change one leader: a
plain row in `XML/Audio.xml` would fail on the primary key and roll back every sound of the mod, its soundscapes
included while the terrains still name them. Every other row 5CAM writes under a name it does not prefix is handled
the same way: a model's sounds (`INSERT OR REPLACE`, the model's names), a game music set's recordings (below); the rest
carry the mod's prefix or its item's own Type. Whether a
database row of a name the game also defines in its XML wins is not known: game test **G434** (both a new leader and a
game leader). Method `tweak.leaderAmbience` and, on a new civilization, `audio.recordings`.

### A unit's selection sounds

**How it works.** When a unit is selected, the program reads the unit's row of `UnitGameplay2DScripts` (`select * from
UnitGameplay2DScripts where UnitType = ? limit 1`, exe 0x5a2708) and plays the 2D sound in `SelectionSound` (0x5a2874)
or, the first time, `FirstSelectionSound` (0x5a2860). Every game unit has a row (147 in the export; `UNIT_WARRIOR`:
`AS2D_SELECT_WARRIER`, `AS2D_BIRTH_WARRIER`, the game's spelling). The game's selection sounds are `GAME_SFX` at 75 (44
of its 52 `AS2D_SELECT_`) and its first-selection sounds `GAME_SFX` at 50 (all 50 `AS2D_BIRTH_`). A new unit's row is
copied from its base (cloneCoverage), and its "Sounds when selected" list picks among the game's names.

**The goal and where it is reached.** "My unit says something of its own when I select it." On a new unit, its **Text,
art and sound** tab under Sound, and on a change to a game unit, under Sound: **Sound when selected** and **Sound when
first selected**. The export writes `Audio_Sounds` and `Audio_2DSounds` (`AS2D_5CAM_SELECT_<Type>`,
`AS2D_5CAM_BIRTH_<Type>`; a change's with the prefix, `AS2D_5CAM_SELECT_<prefix>_UNIT_WARRIOR`) and then, after the
unit's other rows, makes its `UnitGameplay2DScripts` row if it has none (`INSERT OR IGNORE`, the column is unique) and
sets the column of each recording: a recording wins over a game name the list set. Game test **G435**. Method
`audio.selection`.

## Left out (state 3), each with its reason

## ArtStyleTypes

Seven rows, `ARTSTYLE_SOUTH_AMERICA` to `ARTSTYLE_BARBARIAN` (`Gameplay/XML/GameInfo/CIV5ArtStyleTypes.xml` 13-31).
The DLL only turns a civilization's or city-state's `ArtStyleType` into the row's number (`CvInfos.cpp` 2272-2273;
`CvPlayer.cpp` 4025-4033) and hands it to the program (`CvDllPlayer.cpp` 134-136, `CvCity.cpp` 6435-6438). The program
draws a city from a culture of its own, a fixed list of seven names it holds in that order next to the city art file
(`America`, `Asia`, `Africa`, `Europe`, `Mediterranean`, `Polynesian`, `Ruins`, exe 0x557cd4-0x557d10, then
`Assets\Buildings\City\Civ5ArtDefines_CityBuildings.xml`, 0x557d18). The Polynesia download added its city art as a
`<Culture name="Polynesian">` block (`DLC/DLC_03/Buildings/Civ5ArtDefines_CityBuildings_Polynesia.xml` 5) under a name
the program already held, and its row is in the base table. A new row is an eighth number with no culture in the
program: no city art. A mod can only choose one of the seven. **Closest:** "City look" on a new civilization, a change
to a game civilization and a city-state, which sets `ArtStyleType`, `ArtStylePrefix` and `ArtStyleSuffix` together.

## AnimationCategories

Empty in the game. Its own file says so: "This table is deprecated and may be removed in a future release. It was
carried over from Civ4 and never used in Civ5." (`Gameplay/XML/Units/Civ5AnimationCategories.xml` 4-5.) No query in the
DLL names it. **Closest:** none needed; a unit's animations come from its model.

## AnimationPath_Entries

Empty in the game (`Civ5AnimationPaths.xml` 13-18 defines it, with no rows), and no query in the DLL or the program
names it (the program names only the three XML files, 0x542f50-0x542fd0). **Closest:** a unit's animations come from
its model (Maps and media, "3D model").

## AnimationPaths

The DLL's code has 38 paths, an enum from `ANIMATIONPATH_IDLE` to `ANIMATIONPATH_AIRPATROL`
(`CvGameCoreDLLUtil/include/CvEnums.h` 1777-1827, after `ANIMATIONPATH_NONE = -1`), which the program plays by number.
The database has 41 rows: the same 38 and three the enum lacks, `ANIMATIONPATH_SABOTAGE`, `_DESTROY` and
`_STEAL_PLANS`, between `_RAILROAD` and `_GREAT_EVENT`, so past `_RAILROAD` a row's ID is not the enum's number for the
same name. The DLL hands an event's paths on by row ID (`select AnimationPaths.ID from EntityEvent_AnimationPaths …`,
`CvInfos.cpp` 6215). A new row is an ID past every number the program has a path for: nothing plays it. Rows are named only by entity events and by a promotion's `LayerAnimationPath`
(`CvPromotionClasses.cpp` 308-309), which no game promotion sets. **Closest:** what a unit does on screen is its model's
animations; a mission or build plays one of the game's events.

## EntityEvent_AnimationPaths

27 rows tying an event to its paths, read only into each event (`CvInfos.cpp` 6209-6229) and handed on; nothing in
the DLL asks for them back (`getAnimationPathType` has no caller). The pairs are the program's. **Closest:** as
AnimationPaths.

## EntityEvents

34 events the program plays on a unit (`CvDllDatabaseUtility.cpp` 351 loads them; the enum has no fixed values,
`CvEnums.h` 1772-1775). A mission and a build name the one they play (`CvInfos.cpp` 883-886, 3809-3810); a new event
has no animation in any model, since a model's animation codes are fixed numbers (in its `.fxsxml`:
`ec="1000, 1020, …"`). **Closest:** a build's animation is one of the game's events (the build's `EntityEvent`, a
setting outside the guided editors, see other-settings.md); a unit's look is its model.

## Audio_ScriptTypes

The four kinds of script a soundscape element can play (`None`, `2D`, `3D`, `SoundScape`) and the number the program
uses for each, made by the program's own schema (`Civ5EngineDatabaseSchema.sql` 183, 290-293). A new row is a kind the
program has no code for. 5CAM's soundscapes use `2D`.

## Audio_SoundLoadTypes

How a sound file is loaded (`None`, `Resident`, `DynamicResident`, `Streamed`) and the program's number for each
(`Civ5EngineDatabaseSchema.sql` 182, 309-312); the program joins it to read every sound (exe 0x5a19a0). A new row is a
number the program does not know. 5CAM's sounds use `Streamed` for music and `DynamicResident` for the rest, as the
game's.

## Audio_SoundTypes

Eight kinds of sound (`Civ5EngineDatabaseSchema.sql` 181, 281-288), each tied to a volume slider of the options screen
in `Sounds/XML/AudioParams.xml` 87-105 (`GAME_MUSIC` under the music slider, `GAME_AMBIENCE` under ambience, …). A
new row has no slider, and the program refuses a kind it does not know ("Illegal soundtype %d used.", exe 0x5d2a5c).
5CAM's sounds use the game's kinds (music, speech, stings, ambience, effects).

## Audio_SpeakerChannels

The program's speaker channels and their numbers (`Civ5EngineDatabaseSchema.sql` 180, 295-307), named by a 3D sound's
`Channel` (225). A new row is a speaker the program has no number for. 5CAM's 3D sounds keep the default (`None`).

## Map scripts: filled by the game from the script

**How it works.** The program finds the map scripts of every enabled mod by their `MapScript` entry point
(`SELECT ModFiles.EvaluatedPath FROM ModEntryPoints … WHERE ModEntryPoints.Type='MapScript' and Mods.Activated = 1`,
exe 0x5a9398 and the query after it), runs each one's `GetMapScriptInfo` (0x5a95b8) and writes what it returns:
`INSERT INTO MapScripts VALUES(?,?,?,?,?,?,?,?,?,?,?)` (0x5a9538), `INSERT INTO MapScriptOptions(…)` (0x5a9678),
`INSERT INTO MapScriptOptionPossibleValues(…)` (0x5a9708), `INSERT INTO MapScriptRequiredDLC (FileName, PackageID)`
(0x5a9570). The tables are the program's own (`Civ5EngineDatabaseSchema.sql` 153-178; deleting a script's row deletes
its options, 174-178). The keys it reads from the returned table are, in order (the strings after 0x5a95b8): `Name`,
`Description`, `IsAdvancedMap`, `SupportsSinglePlayer`, `SupportsMultiplayer`, `DefaultCityStates`, `Hidden`,
`IconIndex`, `IconAtlas` (default `WORLDTYPE_ATLAS`), `Folder`, `CustomOptions`; for each option `Name` (default
`Option %i`), `Description`, `ReadOnly`, `Hidden`, `DefaultValue`, `SortPriority`, `Values`; then `RequiredDLC`.
The setup screens read the rows (`AdvancedSetup.lua` 50-62, 189; `MPGameOptions.lua` 905-917, 1067): an option with
values is a pull-down of them in `SortIndex` order, an option without is a tick box. No screen reads
`MapScriptRequiredDLC`. What the program does with a script's required downloads is **not known**: the string
`requiredDLCAvailable` (0x598c20) sits among the multiplayer lobby's (`dlc_hosted`,
`hostedDLC`, `dlc_required`, `requiredDLC`, then `hostedMods` and the staging room screen, 0x598bec-0x598c44), not with
the map-script code. 5CAM names a known download and says that whether setup offers the map without it is not known
until game test G412. Base rows: 37 scripts, 136 options, 593 values, no required download.

A mod therefore declares its options in Lua, in `GetMapScriptInfo`. A row a mod wrote to these tables would be
rewritten or duplicated by the program's own insert. So they stay outside the editors.

**What 5CAM does.** Maps and media takes in a script, checks that it has a
`GetMapScriptInfo` and holds no binary data, and writes the `MapScript` entry point (`src/core/mapPacks.ts`). It never
runs the script. At import, it reads `GetMapScriptInfo`'s returned table
as text (a reader of Lua literals: strings, numbers, true/false and tables; anything computed is reported as "worked
out when the game runs") and shows under the file what setup will show: the name, the description, single or
multiplayer, and each option with its values and default. It warns:
- a key the program does not read (the list above): it does nothing. `SortIndex` is left out of the warnings: 14 of
  the game's own scripts set it, and it does no harm;
- an option whose starting value is not one of its values (1 to the number of values), or that says none, or that
  has no name (the program then calls it "Option 1"). An option with no values is a tick box, not a problem;
- a required download that is not one of the game's (`src/core/schema/packages.ts`); a known one is named, and setup's
  handling of it is said to be not known until G412;
- a name or description given as a text key the game does not have (`TXT_KEY_…` not in the game's 24,525 keys): setup
  shows the key itself unless the mod adds the words, which a supporting file cannot.
The warnings are in plain words (no `GetMapScriptInfo`, `DefaultValue` or `RequiredDLC`), each beside its line in "What
setup will show". Setup shows the script's own name, not the Map name box (which only names the entry in the mod's
file list); the box starts with the script's name. A project whose saved declaration is unreadable opens with it
dropped, and the declaration is read again from the script's bytes (`main/projectFiles.ts fillMapInfo`).
Game tests: G412 (a script with options and a required download) and **G433** (an option's default outside
its values; a key the program does not read).

## Sounds and maps: what 5CAM writes, and why

- **A wonder quote quiets the music.** All 29 of the game's wonder quotes set `fTaperSoundtrackVolume` 0.0
  (`Sounds/XML/Wonder_SpeechAudio2DScripts.xml` 102, 110, 118, …); the program reads the column
  (`TaperSoundtrackVolume`, exe 0x5a1c20, "fTaperSoundtrackVolume must be -1.0, or [0.0 to 1.0]", 0x5d06d8). 5CAM
  writes `TaperSoundtrackVolume` 0.0 on a wonder quote. The program's schema (`Civ5EngineDatabaseSchema.sql` 228-256)
  has the column, the all-DLC export lists all 28 of `Audio_2DSounds`' columns (with no row). The tests' database makes the sound tables from that schema
  (`tools/extract-civ5-schema.mjs`, `--check` says when `tests/fixtures/civ5-schema.json` is out of date).
- **A civilization music tag.** `Civilizations.SoundtrackTag` names a set of recordings. The program builds a civilization's music names itself. Its text
  holds two patterns together, after the strings `ENGLAND` (0x5a3ea4) and `CIVILIZATION_` (0x5a3eac): `PEACE` (0x5a3ec0)
  then `SONG_%s_%s_%s_%d` (0x5a3ec8), and `PEACE` (0x5a3ee0) then `SONG_%s_%s_%d` (0x5a3ee8). Every game civilization's
  music has the three-part form, `SONG_<tag>_PEACE_n` / `SONG_<tag>_WAR_n` (`Sounds/XML/AztecAudio2DScripts.xml` 9-16:
  `SONG_AZTEC_PEACE_1`, `GAME_MUSIC`, volume 40, music, priority 1; 44 sets, 29 to 50 recordings a mood); no game
  sound has the four-part form (the 51 other `SONG_` names in the game's XML are city-name songs and scenario and diplomacy tracks such as `SONG_DIP_GR_EARLY_PEACE`, none with a number at the end), so what fills its extra part is
  not known. **The tag's fallback:** only Polynesia sets `SoundtrackTag` (`Aztec`, `Civilizations.csv`); every other
  civilization leaves it NULL and its set is named by its Type without `CIVILIZATION_` (`SONG_AMERICA_…` for
  `CIVILIZATION_AMERICA`), which is what the `CIVILIZATION_` string beside the patterns is for; `ENGLAND` is likely a
  default set. **In any case:** Polynesia's `Aztec` plays `SONG_AZTEC_…`, so the program compares names without regard
  to case. 5CAM writes, per civilization, one tag and for each recording `SONG_<tag>_PEACE_n` or `SONG_<tag>_WAR_n`
  (n from 1, in file order), as the game's (`musicTag` in `src/core/packPlan.ts`):
  - with no choice, the civilization's own Type without `CIVILIZATION_` (as the program's fallback), the prefix in
    front when the Type lacks it (a change to England gets `<prefix>_ENGLAND`, never the game's own `ENGLAND` set);
  - with "Plays with the game's music of …", that set's tag, as the game writes it, and the recordings take the
    numbers the game's set leaves free (`freeSoundtrackNumbers`): **the numbers it skips first**, then on from its
    highest. Five sets skip one: the peace music of the Aztecs, Inca, Iroquois, Maya and Shoshone has 46 recordings
    numbered 1-47 without 8 (`SONG_AZTEC_PEACE_8` exists nowhere; the generator stores each mood's highest number and
    the numbers it skips, `tools/extract-civ5-2d-sounds.mjs --check`). The program finds a mood's
    highest number by asking for 1, 11, 21, … until one is missing and then counting back (CivilizationV.exe 0x7befa0),
    so it reaches 48 past the gap, and a recording at 8 and one at 48 are both in the list (G418). Several
    civilizations of the mod may add to one game set: their recordings are numbered on across them. The rows are
    `INSERT OR REPLACE`: another mod adding to the same set takes the same numbers, and a plain insert would stop the
    rest of `SQL/MediaAndMaps.sql`, its `SoundtrackTag` update included (the last mod loaded wins the number). An older
    file's own words in the old "Music name" box that name a game set are read the same way;
  - an older file's other words: the prefix in front.
  Two civilizations of one own tag would write the same `SONG_` names twice, and the second insert would fail and stop
  the rest of the file: it is refused, naming both (a game set may be shared, above). The tag is internal: the civilization
  already names its set, and "Plays with" is the one choice. Inferred from the program's text and the
  game's rows, not seen in a game: G418.
- **A civilization with no music.** Read from CivilizationV.exe (0x7becf0 makes a name, 0x7befa0 counts a set,
  0x7bf220 fills a player's list): the name is made from the player's civilization's `SoundtrackTag`; when that is empty,
  from its Type with `CIVILIZATION_` taken out; `ENGLAND` is used only when there is no player. When number 1 does not
  exist the count is 0 and the list stays empty: there is no set to fall back on. A new civilization's Type names no
  set, so without a tag it has no music of its own. Whether changing a game civilization's tag changes its
  music is not known (G644).
  The game's 43 civilizations share **four sets** of recordings: the same `SoundID`s, peace and war, under each name
  (`GAME_SOUNDTRACKS_ALIKE`, from the sound XML by `tools/extract-civ5-2d-sounds.mjs`): European (19 civilizations),
  Middle Eastern and African (11), Asian (7), Native American (5, and Polynesia by its tag). The base game itself names
  each set, so 5CAM writes a base game name even for a civilization of a pack (Babylon: `ARABIA`), and nobody needs the
  pack to hear it. 5CAM offers the four and None (`NONE`, a name with no recording). A new civilization follows "Looks
  like" while the box is blank. A mood the maker has no recording for
  has no music either, so when a civilization's recordings are all for one mood, the other gets rows of its own tag that
  play the game's sounds (`SONG_<tag>_WAR_1` with the `SoundID` `SND_EUROPE_EITHER_1`, …).
- **A leader with no theme.** The same program (0x7bcf10 makes the name, 0x7bd040 looks it up) plays
  `AS2D_LEADER_MUSIC_<leader>_PEACE` or `_WAR` in diplomacy, with the leader's Type without `LEADER_`; `WASHINGTON` is used
  only when there is no leader. There is no tag and no second try, so a new leader without recordings has no theme. A row in
  `Audio_2DSounds` may name a `SoundID` of the game's own. 5CAM therefore writes the leader's two
  scripts with the sounds of a game leader's theme (`GAME_LEADER_THEMES`: all 43 leaders have both; Harald's are named
  `BLUETOOTH`, Augustus's `CEASAR`) and that theme's volume, and sets `ReloadAudioSystem`. No recording is copied. A
  leader of an expansion or a pack may be missing for a player: the rows ask for the leader as the mod loads and else
  take the theme of a base game leader of the same set of music (Elizabeth, Harun al-Rashid, Wu Zetian, Montezuma). A
  recording of the maker's own wins, mood by mood. Not seen in a game: G645.
- **Era music is probably silent.** Neither the DLL nor the program names `Era_Soundtracks` or a `SoundTrack` column
  (searched: `CvGameCoreDLL_Expansion2/*.cpp`, the exe's strings, every game Lua file), and the game's own 120 rows name
  scripts (`AS2D_ANCIENT_SOUNDTRACK_1` …) that no sound file defines. The route stays, marked "experimental, probably
  silent", pointing to civilization music; G418 settles it.
- **A recording's file name.** The game finds a sound by its file name alone
  (`Audio_Sounds.FileName`, no folder). A recording added under Maps and media is written as
  `Audio/<prefix>_<NAME>.<ext>` and named so.
- **Map_Sizes.FileName** is `Maps\<name>.Civ5Map` for a file imported into the game's files. The game's rows give full
  paths (`Assets\Maps\Earth_Duel.Civ5Map`), setup hands the row's name to `PreGame.SetMapScript`
  (`UI/FrontEnd/GameSetup/SelectMapType.lua` 60). No source shows which path
  form the game resolves for a mod; the route is marked as not tried in `docs/maps.md` (G413).
- **A mod map named like the game's.** Setup tells maps apart by file name only (`SelectMapType.lua` 193-205,
  `SelectMapSize.lua` 46, 111). Every map is written with the mod's mark in front of its file name
  (`src/core/packPlan.ts` `writtenMapPath`), so it is never taken for the game's or another mod's map of its name.
- **A supporting Lua file** goes under `Lua/`.
- **A truncated WorldBuilder file** passes the check after its tiles: the rest of the file is the game's
  scenario data, whose layout is in no source read (`CvWorldBuilderMap.h` declares the structures, its loader is not in
  the DLL source). Said in `docs/maps.md`; G413 includes a cut file.

## Summary

| Table | In 5CAM | Where |
|---|---|---|
| Audio_3DSounds | offered: Maps and media, "Sound a model plays" (and its 2D sounds, a leader scene's) | above |
| Audio_SoundScapes, Audio_SoundScapeElements, Audio_SoundScapeElementScripts | offered: an item's "Background sound on the map" and "Now-and-then sound on the map" | above |
| ArtStyleTypes | left out: the program's seven city cultures | ArtStyleTypes |
| AnimationCategories, AnimationPath_Entries | left out: never read | their sections |
| AnimationPaths, EntityEvent_AnimationPaths, EntityEvents | left out: the program's fixed animations | their sections |
| Audio_ScriptTypes, Audio_SoundLoadTypes, Audio_SoundTypes, Audio_SpeakerChannels | left out: the program's numbers | their sections |
| MapScripts, MapScriptOptions, MapScriptOptionPossibleValues, MapScriptRequiredDLC | filled by the program from the script; 5CAM reads and checks the script's declaration | Map scripts |

Also reached: a leader's background sound in diplomacy and a unit's selection sounds (their
sections above; `Audio_2DSounds` and `UnitGameplay2DScripts`).

Game tests: G430 (a unit model's own sounds), G431 (a game terrain's background sound, its bed in IsBed), G432 (a new
improvement's), G433 (a map script's option outside its values, a key the program does not read), G434 (a leader's
background sound in diplomacy), G435 (a unit's selection sounds); also G412, G413 and G418.
