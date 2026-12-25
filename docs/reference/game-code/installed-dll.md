# The installed game's DLL against the 2014 source

The notes here read the Brave New World game code Firaxis released in June 2014. The game Steam installs now runs a newer
DLL. This page says what differs, how that was found, and what the comparison cannot show.

**It was read out of the DLL's machine code, by hand and with scripts. A reading can be wrong or miss something, and
nothing here was tried in a game.**

## The files

| File (in the game's folder) | Linked | File version | Rules of |
|---|---|---|---|
| `Assets/DLC/Expansion2/CvGameCore_Expansion2.dll`, 4,077,336 bytes | 2026-11-10 20:35:45 UTC | 3.0.3.0 | Brave New World: the one these notes are about |
| `Assets/DLC/Expansion/CvGameCore_Expansion1.dll`, 3,511,064 bytes | 2026-11-10 20:34:18 UTC | 3.0.3.0 | Gods & Kings |
| `CvGameCoreDLLFinal Release.dll`, 3,024,672 bytes | 2026-11-10 20:34:56 UTC | 3.0.3.0 | the base game |

The dates are in the files' headers. The three are of one build; a mod made with 5CAM runs with the first. No older copy was
at hand, so the first was compared with the source alone. Its SHA-256 starts `ee97e23b0b950245`; the addresses below are
for that file, as it asks to be loaded (from 0x10000000).

## What differs

### Warmonger points: the current era and city-states

The DLL reads one rule and one column the source does not name:

- `Defines.WARMONGER_ON_CITY_STATE_MULTIPLIER` (50), loaded at 0x100ef009, read at 0x10095fc6.
- `Eras.WarmongerPercent` (Ancient 50, Classical 60, Medieval 70, Renaissance 80, Industrial 90, later 100), loaded at
  0x1011904a, returned by 0x1003c3a0.

What it does with them:

1. **What a city costs** (`CvDiplomacyAIHelpers::GetWarmongerOffset`, 0x10095f70): 1000 × the cities the map is sized for /
   (the cities in the game × the cities its owner has), as in the source (CvDiplomacyAI.cpp 26210-26216). New: it is also
   told whether the owner is a city-state, and then takes `WARMONGER_ON_CITY_STATE_MULTIPLIER` percent of it. All four
   places that ask it pass this: the warning before a capture (0x1009606b), the one before a liberation (0x100961b4), the
   capture (0x10096375) and the points a liberation takes off (0x10178721).
2. **Every change of a leader's tally** (`CvDiplomacyAI::ChangeOtherPlayerWarmongerAmount`, 0x10091d10) is multiplied by
   `WarmongerPercent` / 100, cut to a whole number, of the game's current era; the tally still never goes below 0. The
   source adds the change as it is (10025-10030). So the era also cuts the points for declaring war (0x100996ae, 0x100a0ced)
   and what is forgotten each turn (0x1009f5ed): in an Ancient game the usual -5 is -2.
3. **The two warnings** (0x10095ff0, 0x10096150) take the same share of the era before they pick their words.

The current era is `CvGame::getCurrentEra` (0x100cd540; CvGame.cpp 4143-4167): the average of all teams still alive,
city-states and barbarians included, rounded down. It is not the era of the one who conquers.

### Hooks for Lua

38 `GameEvents` the source has no call for. Found by every call to the four routines hooks go through, with the name
handed to it; the 51 of the source are all still there.

- **Sent** (0x102baa70): `CircumnavigatedGlobe`, `CityBoughtPlot`, `CityConstructed`, `CityCreated`, `CitySoldBuilding`,
  `CityTrained`, `DeclareWar`, `GoodyHutTechResearched`, `GreatPersonExpended` (0x101462b9, the end of
  `CvPlayer::DoGreatPersonExpended`), `MakePeace`, `MinorAlliesChanged`, `MinorFriendsChanged`, `NaturalWonderDiscovered`,
  `NuclearDetonation`, `PantheonFounded`, `ParadropAt`, `RebaseTo`, `ReligionEnhanced`, `ReligionFounded`, `TeamSetEra`,
  `UiDiploEvent`, `UnitPrekill`, `UnitPromoted`, `UnitUpgraded`.
- **Asked, and every listener must agree** (0x102baad0): `CanHaveAnyUpgrade`, `CanHavePromotion`, `CanHaveUpgrade`,
  `CannotParadropFrom`, `CityCanAcquirePlot`, `GoodyHutCanResearch`, `IsAbleToMakePeace`, `PlayerCanFoundPantheon`,
  `PlayerCanFoundReligion`.
- **Asked, and one listener is enough** (0x102bab30): `CanLoadAt`, `CanParadropFrom`, `CanRebaseInCity`, `CanRebaseTo`.
- **Asked for a number** (0x102bab90): `GetReligionToFound`, which religion a computer player founds.

No function was added to those Lua can call.

### Two opinion rules nothing reads any more

`OPINION_WEIGHT_GAVE_ASSISTANCE` and `OPINION_WEIGHT_PAID_TRIBUTE` are loaded, and no instruction reads them. The source reads
them behind a test that always says no (CvDiplomacyAI.cpp 7804-7812), and the compiler left both out. The effect is the same.

## What is the same

- **Names.** Every table, column and rule of the game's database (3,701 names) that the source quotes is quoted by the DLL, in
  as many places; where the DLL has more, it is a function for Lua of the same name. The two above are the only new ones.
  Every query the DLL holds is in the source, word for word.
- **Rules.** Of the 1,703 rows of `Defines`, 1,480 are read by the source. The DLL has readings of 1,474 of them; the other 6
  are the two above and four that only functions nothing calls would read. None of the 199 the source only loads is read,
  nor any that only a screen or a map script reads. `tools/shipped-dll.mjs` does this part, so
  `node tools/define-readers.mjs --check` sees when a new DLL changes it.
- **Columns.** The DLL loads some 1,200 of them into its records as numbers, switches, names and texts. 91 have no reader in the
  source; none was seen being read. The same search did find a reading for two thirds of those the source does read (all or nearly
  all for abilities, promotions, difficulties, resolutions and features; about half for buildings, units and policies; none
  for beliefs and policy trees, whose records the DLL reaches another way).
- **Lists nothing uses.** `Unit_Buildings`, `Unit_NotAITypes`, `Unit_GreatPersons`, `Policy_ValidSpecialists` and
  `SpecialUnit_CarrierUnitAI` are loaded, and no function that would hand them out is left in the file.

### Places followed step by step

Faults of the source that a hint, a warning or a hidden setting rests on. All are still there.

| What 5CAM says | Source | In the DLL |
|---|---|---|
| A meltdown crashes the game | CvUnitCombat.cpp 1893-1935 | 0x1003fed8 gives no attacker, 0x1023bf29 asks who it belongs to |
| A puppet's gold change also changes its science | CvCity.cpp 9273-9283 | 0x10043ace runs on into 0x10043af4 |
| "Needs resources" refuses land with a resource for a unit that is not a ship | CvPlot.cpp 10249 | 0x10183488-0x101834a3 |
| Fortifying, healing and plunder: 1 to 99 percent do nothing | CvUnit.cpp 4874, 11303; CvPlayer.cpp 1825 | 0x10211fc6, 0x10218f96, 0x101672ac |
| A technology's free Settler never comes | CvTeam.cpp 5410-5420 | 0x101ebca5 |
| Culture and faith from resources are added again when the building goes | CvCity.cpp 5991-6004 | 0x100509e3-0x10050a81 |
| Two policy bonuses are added again when the policy goes | CvPlayer.cpp 20917, 21232 | 0x1016560a, 0x10166121 |
| "Rigging elections" looks at the city-state's policies | CvMinorCivAI.cpp 8527 | 0x10133d19 |
| City roles: the number of turns works backwards | CvCitySpecializationAI.cpp 346 | 0x10065070-0x10065085 |
| A second key passes on the first key's priority | CvGame.cpp 10112 | 0x100cca07 |
| A share of the cities to annex above 1 reads past the list | CvPlayerAI.cpp 587 | 0x1017b499-0x1017b53e |
| "Religion in all cities" is never met | CvCity.cpp 9065; CvGame.cpp 8611-8651 | 0x100d2781; nothing writes the city's field |
| A project finished by a team whose leader has no capital probably crashes | CvTeam.cpp 4365-4388 | 0x101ef84c-0x101ef8e9 |
| A computer player with no preferred religion may found none | CvReligionClasses.cpp 616-628 | 0x101afe0d-0x101afe13, 0x100e8770 |
| Advice longer than 511 bytes does not fit | CvAdvisorCounsel.h 32 | the same 512 places (0x10013dd2 and on) |
| A friendly city-state's three fighting goals jump to 10 | CvRandom.cpp 115-121 | 0x101aaa30 takes the number as 0 to 65535 |

## How it was found

- The DLL lists every place in it that holds an address (its relocation table), so each use of a text, or of a fixed place in
  memory, can be found without guessing.
- **A name** in the file is a text; the instructions that hold its address are its uses.
- **A rule** is loaded by name and stored at a fixed place; an instruction that uses it holds that place's address.
- **A column** is loaded by name and stored at a fixed distance into its record. A reading of it is an instruction, or a
  call to a small function, that takes that distance from a record known to be of that table (it came from the function
  that hands out that table's records).
- **A function** of the source was matched to one of the DLL by the names and rules both use.

## What this does and does not show

- A name in the file shows only that something may ask for it. A name that is absent, or loaded and never read, most
  likely means that the DLL does nothing with it.
- "No reading found" for a column is weaker than for a rule: where many records keep something at the same distance, a
  reading can be missed.
- A calculation changed with no new name, rule or column would not show, except in the places followed above. Notes that rest
  on the steps of the source hold for the source, and very likely for the installed game.
- The game's own program (`CivilizationV.exe`) was read only where [art-sounds-map-scripts.md](art-sounds-map-scripts.md) says so,
  for music. Whether it reads any other setting is known only by its texts.
