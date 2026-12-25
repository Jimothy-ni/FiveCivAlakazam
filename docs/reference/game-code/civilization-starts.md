# How unmodified BNW game code reads the civ start tables, the remaining Civilizations columns, wonder splash columns and Resources.IconString

## Source used (read this first)

- The game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer.
- `BASE/` stands for its folder `CvGameCoreDLL_Expansion2/`. Line numbers are of that version. `CvString.h` is `CvGameCoreDLLUtil/include/CvString.h` of the same code (its `operator=(const char*)` at line 37 turns NULL into an empty string, so every text column below is NULL-safe in the DLL).
- Base rows: `docs/reference/civ5db/` (`Civilizations.csv`, `Civilization_FreeBuildingClasses.csv`, `Civilization_FreeTechs.csv`, `Civilization_FreeUnits.csv`, `Eras.csv`, `HandicapInfos.csv`, `HandicapInfo_*FreeTechs.csv`, `Buildings.csv`, `BuildingClasses.csv`, `Resources.csv`, `IconFontMapping.csv`, `ArtStyleTypes.csv`, `PostDefines.csv`).
- **Scope:** DLL only. The exe (renderer, sound, setup screen, multiplayer/DLC checks) and the Lua UI and map scripts are not in this source. Where a column only reaches them it says **not in the game code read**. "Handed to the exe" means the DLL stores the value and exposes it through a `CvDll*Info` getter and does nothing else with it.

---

# Part 1. Civilization_FreeBuildingClasses, Civilization_FreeTechs, Civilization_FreeUnits

## When the game grants them (all three)

- **Loading.** `CvCivilizationInfo::CacheResults` (`BASE/CvInfos.cpp` 2251-2460):
  - FreeUnits 2416-2442: `select UnitClasses.ID, UnitAIInfos.ID, Count from Civilization_FreeUnits inner join UnitClasses … inner join UnitAIInfos on UnitAIType = UnitAIInfos.Type`. One slot per unit class: `m_piCivilizationFreeUnitsClass[class] = Count` and the AI type beside it.
  - FreeBuildingClasses 2444-2446 and FreeTechs 2449-2451: `PopulateArrayByExistence`, a yes/no per building class / per tech.
- **Game creation only.** `CvGame::init2` (`BASE/CvGame.cpp` 382-406) calls `setInitialItems` (693-711), which calls `initFreeState` (techs, 1299-1376) and then `initFreeUnits` (units, 1379-1395). The only other caller is the Lua hook `CvGame::regenerateMap` (815-860), which wipes units and cities and runs `setInitialItems` again.
- **Free buildings are different:** they are given in `CvCity::init` (`BASE/CvCity.cpp` 518-546) whenever a city is created for a player whose city count is then 1, and only once the game is `isFinalInitialized` (set at the end of `init2`, `CvGame.cpp` 404).
- **A civ added mid-game:** the DLL has **no path that brings a new player into a running game**, so there is no "late" grant of techs or units. A mod enabled on a saved game does not re-grant anything: the save already holds the units and techs. (Free buildings would still be checked for a player who founds or captures its first city later.)
- **Map scripts can switch the grants off.** `CvMapGenerator::pGetGameInitialItemsOverrides` (`BASE/CvMapGenerator.cpp` 150-270) reads a Lua table `GetGameInitialItemsOverrides()` with `GrantInitialFreeTechsPerTeam`, `GrantInitialGoldPerPlayer`, …, `GrantInitialUnitsPerPlayer`. Default is true for everyone (`CvGame.cpp` 79-83). Scenario maps use this; normal map scripts do not (not in the game code read).
- **WorldBuilder scenario maps:** cities placed by the map file (`CvWorldBuilderMapLoader.cpp` 619-660) are created before `setFinalInitialized(true)`, so they do **not** get the civ's free buildings; they get only the buildings saved in the map.
- **Advanced Start:** the DLL still has Civ IV's advanced-start code (`CvPlayer::doAdvancedStartAction`, `CvPlayer.cpp` 19504 on). `CvGame::initFreeUnits` does not check for it, so free units are granted either way; a city bought with points is founded through `CvPlayer::found` → `initCity` → `CvCity::init`, so the free buildings go into the first such city. Whether BNW's setup screen offers Advanced Start at all is **not in the game code read**.

---

## FB. Civilization_FreeBuildingClasses (CivilizationType, BuildingClassType)

### FB1. What it does
1. **Read:** `CvInfos.cpp` 2444-2446 → `isCivilizationFreeBuildingClass`.
2. **Effect:** `CvCity::init` (`BASE/CvCity.cpp` 518-546): if the game is final-initialized and `owningPlayer.getNumCities() == 1`, for every listed class the city gets the **civ's own building for that class** (`getCivilizationBuildings`, so a unique building replaces the default) with `SetNumRealBuilding(eBuilding, true)`. That calls `processBuilding(…, bFirst = true)` (`CvBuildingClasses.cpp` 2505-2545, `CvCity.cpp` 5709 on), so all one-shot effects happen: a building with `Capital = 1` makes the city the capital (`CvCity.cpp` 5730-5731 → `CvPlayer::setCapitalCity` 14439-14462, which also records the **original capital** position), free units, free techs, great work slots, and so on. AI players also get `INITIAL_AI_CITY_PRODUCTION` overflow here (541-544).
3. **Kind:** list of building classes; listing a class twice is the same as once.
4. **Traps:**
   - It is **not a construction**: no `canConstruct` check, so tech, prerequisite buildings, `MaxStartEra`, terrain and max-instance limits are all skipped. A free **world wonder** is counted as built (`incrementBuildingClassCreatedCount`, `CvBuildingClasses.cpp` 2723), so nobody else can build it, and if two civs list it both get it. A free world wonder also fires the wonder-completed popup for the human (2642-2667).
   - "First city" means "the city that makes the count 1", so it also applies to the **first city a player captures** (`acquireCity` → `initCity`, `CvPlayer.cpp` 2118) and to a player who lost every city but stayed alive (a units-only player, or Complete Kills on) and founds again.
   - A class whose civ building is overridden to NULL gives nothing.
   - If the free building is already obsolete for the team, `processBuilding` skips its effects (`CvCity.cpp` 5723) but the building is still placed.
   - Base: **every civ (44 rows, CIVILIZATION_MINOR included, BARBARIAN not) lists exactly `BUILDINGCLASS_PALACE`** and nothing else.

### FB2. The Palace requirement
- The capital is **whichever city holds a building with `Capital = 1`**; nothing else makes a capital. The Palace is the only base building with `Capital = 1`. `CAPITAL_BUILDINGCLASS` = `BUILDINGCLASS_PALACE` (`PostDefines.csv`; `CvGlobals.cpp` 5509).
- **No free Palace** (row left out): the first city is founded with **no capital**, and the DLL never fixes it. `findNewCapital` (`CvPlayer.cpp` 5217-5267) only runs when a capital is lost (`CvCity.cpp` 1343-1347, `CvPlayer.cpp` 2109-2112). `CvPlayer::canConstruct` (6965-7080) has no rule that hides the Palace (Cost 0, no tech, `MaxPlayerInstances` 1 only counts existing ones), so whether the city screen then offers a 0-cost Palace is **not settled by this read; needs a game test**. What is lost while there is no capital (the code null-checks the capital in the places read, so no crash was found; it is the same state as before the first city):
  - the Palace itself: +3 production/science/gold, +1 culture (Building_YieldChanges), `Defense` 250, an artifact great-work slot;
  - city-connection gold (`CvTreasury::GetCityConnectionRouteGoldTimes100`, `CvTreasury.cpp` 223-229, returns 0) and every "connected to capital" check (`CvPlayer::IsCapitalConnectedToCity` 5205-5213);
  - no **original capital** is recorded (`setCapitalCity` 14450-14454), so for **Domination** this civ has no capital that must be taken (`CvGame::DoTestConquestVictory` 10325-10380, `CvCity::IsOriginalCapital` 6483-6494). If no major civ had an original capital, the counts would both be 0 and the first team checked would win on the first city capture (read, not tested);
  - capital-only bonuses from policies, beliefs, traits and buildings (`CvCity::isCapital` 6475-6479);
  - a civ with the Venice trait (`NoAnnexing`) is stopped from founding more cities only "if it has a capital" (`CvPlayer::canFound` 6533-6537): **without a Palace it can found any number of cities**;
  - Goody huts that reveal resources refuse (5640-5645).
- **"Two Palaces":** impossible through this table (one row per class; a duplicate row is the same class). Two different classes that both have `Capital = 1` would both land in the first city; `setCapitalCity` is called twice for the same city, harmless. Only the `CAPITAL_BUILDINGCLASS` one moves when the capital falls (`findNewCapital` 5227, 5258-5264); the other stays behind in the old city.
- **Palace replaced by a unique building** (`Civilization_BuildingClassOverrides` on `BUILDINGCLASS_PALACE`): the free grant and capital moves use the unique one. Overriding the Palace class to NULL means no capital ever (`findNewCapital` returns early at 5229-5232).

**Safe to change:** add more free classes (they act as described, for the first city only). **Never drop `BUILDINGCLASS_PALACE`** from a playable civ; 5CAM always writes it.

---

## FT. Civilization_FreeTechs (CivilizationType, TechType)

### FT1. What it does
1. **Read:** `CvInfos.cpp` 2449-2451 → `isCivilizationFreeTechs`.
2. **Effect:** `CvGame::initFreeState` (`BASE/CvGame.cpp` 1299-1376). For each tech and each alive team (if `GrantInitialFreeTechsPerTeam`): the team gets the tech if **any** of: the game handicap lists it in `HandicapInfo_FreeTechs`; the team is not human and the game handicap lists it in `HandicapInfo_AIFreeTechs`; the tech's era is **before the start era** (1327-1329); or **any player on the team** has it in Civilization_FreeTechs (1335-1351). Granted with `setHasTech(eTech, true, NO_PLAYER, false, false)` (1354): no announcement; a tech with `MapVisible` reveals the map (1355-1359). Also counted in the score baseline for every **Playable** civ (`CvGame.cpp` 4878-4908).
3. **Kind:** list of techs.
4. **Traps:**
   - **Team-wide:** in a team game, one member's free tech goes to the whole team.
   - **No prerequisites checked:** any tech can be given, in any era. A tech from a **later era moves the team into that era at once** (`CvTeam::setHasTech` era change, `CvTeam.cpp` 5320-5333), with everything era-based that follows.
   - Granted **only at game creation**; never later.
   - Base: every civ (incl. MINOR) gets `TECH_AGRICULTURE`; the Huns also `TECH_ANIMAL_HUSBANDRY`. Agriculture is the root tech: a playable civ without it cannot research anything that needs it until it researches Agriculture itself (that part follows from normal tech rules, not traced further).

### FT2. Interaction with handicap and era
- Handicap and era grants are **added to** the civ's list (logical OR; a tech already held is skipped, 1320-1323). The handicap used is the **game** handicap (`CvGame::getHandicapInfo`), i.e. the human's chosen difficulty. Base: `HandicapInfo_FreeTechs` is empty; `HandicapInfo_AIFreeTechs` gives AI teams Pottery from King, + Animal Husbandry and Mining at Emperor, + Archery at Immortal, + The Wheel at Deity.
- Later-era start: every tech of earlier eras is given to everyone; civ free techs of the start era or later still come on top.

---

## FU. Civilization_FreeUnits (CivilizationType, UnitClassType, UnitAIType, Count)

### FU1. Count
1. **Read:** `CvInfos.cpp` 2416-2442.
2. **Effect:** `CvPlayer::initFreeUnits` (`BASE/CvPlayer.cpp` 1316-1410), per unit class: unit = the civ's unit for that class (unique unit if overridden; **skipped if the class is overridden to NULL**, 1335). `iFreeCount = Count × (Eras.StartingUnitMultiplier of the start era + (AI only) game handicap AIStartingUnitMultiplier)` (1341). City-states get at most 1 of each (1343-1345). Then `addFreeUnit` that many times (1347-1350).
3. **Kind:** int, number of units **before** the multiplier.
4. **Traps:**
   - **The multiplier applies to every row, not only settlers.** A row "2 warriors" gives 2 at Ancient, 4 at Medieval/Renaissance, 6 from Industrial on; the AI on Deity (multiplier 1 + 1) gets 4 at Ancient and 8 at Industrial. Base multipliers: Eras.StartingUnitMultiplier 1,1,2,2,3,3,3,3 (Ancient … Future); HandicapInfos.AIStartingUnitMultiplier 0 on every level except **Deity = 1** (which is why the Deity AI starts with two Settlers).
   - **Two rows for the same unit class: the last one read wins** (the slot is overwritten, 2436-2437); counts do not add.
   - **A row whose UnitAIType is NULL or not in UnitAIInfos is silently dropped** (inner join, 2421); so is one whose UnitClassType is wrong.
   - Count 0 or negative gives nothing.
   - Base: every civ including MINOR has exactly `UNITCLASS_SETTLER, UNITAI_SETTLE, 1`.

### FU2. UnitAIType
1. **Read:** as above, the `UnitAIInfos.ID`.
2. **Effect:** passed to `addFreeUnit` → `initUnit(eUnit, x, y, eUnitAI)` (`CvPlayer.cpp` 1608, 3242). It sets the unit's **AI role** (`CvUnit::initWithNameOffset`, `CvUnit.cpp` 669), stored **without checking** that the unit lists that role in `Unit_AITypes`. The AI's homeland, military and operation code sorts units by this role. It also gates two special cases in `addFreeUnit`: with One-City Challenge a human gets at most one unit whose AI or default AI is `UNITAI_SETTLE` (1497-1506); a civ with the Venice trait (`NoAnnexing`) that already has a settler gets a Merchant of Venice (the civ's `CanBuyCityState` unit) instead of each extra settler (1510-1537). At the end of `initFreeUnits`, if the player has no `UNITAI_EXPLORE` unit, the first `UNITAI_DEFENSE` unit is turned into an explorer (1397-1409).
3. **Kind:** a `UnitAIInfos` type (43 base rows, e.g. `UNITAI_SETTLE`, `UNITAI_WORKER`, `UNITAI_DEFENSE`, `UNITAI_EXPLORE`, `UNITAI_ATTACK`, `UNITAI_WORKER_SEA`).
4. **Traps:** use the unit's own `DefaultUnitAI`. A mismatch (a warrior with `UNITAI_SETTLE`) makes the AI misuse the unit and miscounts settlers in AI planning (`GetNumUnitsWithUnitAI(UNITAI_SETTLE)`, e.g. `CvEconomicAI.cpp` 3094, 3158). For the human it changes little. The AI founds its first city with **any unit that can found** (`CvHomelandAI::PlotFirstTurnSettlerMoves`, `CvHomelandAI.cpp` 858-891), not by AI role. New UnitAI types cannot be added: the DLL uses fixed enum values.

### FU3. Placement
`addFreeUnit` (`CvPlayer.cpp` 1486-1626): placed at the capital if there is one, else the starting plot; **no starting plot, no unit**. For a human, units that cannot found are put on a random passable adjacent tile of the same landmass (1559-1599). If the tile then holds more than one unit, the new unit jumps to the nearest valid tile, and is **deleted** if none is found (1613-1621).

### FU4. No Settler
`CvGame::initFreeUnits` (1379-1395) runs `initFreeUnits` only for a player with no settler-role unit and no city. A civ with no Found unit in its list starts with only the era/handicap units (Ancient: one defensive unit, which becomes an explorer by FU2). It **never founds a city** unless it later gets a unit that can found. It is **not eliminated** while it has any unit and has never founded (`CvPlayer::verifyAlive` 15641-15650: killed when it has no cities and no units, or no cities after having founded one, unless Complete Kills), so it wanders as a city-less player; if its last unit dies it is out. If it captures a city, that city becomes its "first city" and gets the free buildings (FB1). No crash found in this path.

### FU5. Era and handicap units on top
After the civ rows (`initFreeUnits` 1355-1395):
- **Trait free units** (traits whose free unit needs no tech) are added once each, with the unit's default AI.
- **Defense units** = era `StartingDefenseUnits` + player handicap `StartingDefenseUnits` + (AI only) game handicap `AIStartingDefenseUnits`; likewise **Worker** and **Explore** units. Not for city-states. Each is the **best unit the player can currently train** for that role that needs no strategic resource (`addFreeUnitAI` 1415-1482: value = production cost × 2 if it is the default role, × 1 if only allowed). So a later-era start gives that era's units, chosen from the civ's own unit list (unique units included).
- Base Eras defense/worker/explore (StartingDefenseUnits, StartingWorkerUnits, StartingExploreUnits): Ancient 1/0/0; Classical 1/1/1; Medieval 2/1/1; Renaissance 2/1/1; Industrial 3/2/2; Modern 3/2/2; Postmodern 3/2/2; Future 3/3/2. Player-handicap Starting*Units are 0 on every base row. AI extras from the game handicap (AIStartingDefense/Worker/ExploreUnits): King 1/0/0; Emperor 1/0/1; Immortal 2/1/1; Deity 2/2/1.
- Other later-era start items (not from these tables): starting gold and culture = handicap + era (`CvPlayer::initFreeState` 1272-1290); extra population in every new city (`Eras.FreePopulation`, `CvCity.cpp` 408); every city founded gets buildings whose `Buildings.FreeStartEra` ≤ start era and that it could construct (`CvPlayer::found` 6577-6600). These come **in addition** to the civ's free buildings.

**Safe to change:** Count (with the multiplier in mind), extra rows for other classes with the matching default AI. **Risky:** removing the Settler row (FU4); a wrong UnitAIType (silently dropped if not in UnitAIInfos; AI misuse if not matching).

---

# Part 2. The other Civilizations columns

Base table: 45 rows (43 playable civs, `CIVILIZATION_MINOR` and `CIVILIZATION_BARBARIAN`). All loaded by `CvCivilizationBaseInfo::CacheResults` (`CvInfos.cpp` 1948-1967) and `CvCivilizationInfo::CacheResults` (2251-2287).

### C1. Playable
1. **Read:** 1956 → `isPlayable`. Also re-read straight from the database during setup: `bindCivilizationKeys` / `setCivilizationKey` (`CvPreGame.cpp` 369-381, 3375-3386) store it as the slot's playable flag, returned by `CvPreGame::isPlayable` (1179-1199) to the exe (`CvDllPreGame.cpp` 340-343).
2. **Effect:** counted into `getNumPlayableCivilizationInfos` for the exe (`CvDllDatabaseUtility.cpp` 696-712; `CvDllContext.cpp` 255). In the DLL itself: the score baseline (`CvGame.cpp` 4898), and **espionage: a player whose civ is not Playable gets no spy-name list and no per-player steal tables** (`CvPlayerEspionage::Init`, `CvEspionageClasses.cpp` 118-121 returns before 123-148). The setup screen's civ list is **not in the game code read** (exe/Lua).
3. **Kind:** bool. Base: 1 on all 43 real civs, 0 on MINOR and BARBARIAN.
4. **Traps:** **never ship a major civ with Playable = 0.** If such a civ is in a game as a major (e.g. Playable 0, AIPlayable 1 for an "AI-only" civ), its spies get name −1 and the first time one finishes surveying a major civ's city `ProcessSpy` indexes the empty steal-table vector (`CvEspionageClasses.cpp` 315-319; `BuildStealableTechList` guards itself at 2160-2164, line 319 does not): out-of-range read, **likely a crash** (read, not tested). Keep 1/1.

### C2. AIPlayable
1. **Read:** 1957 → `isAIPlayable`; counted (`CvDllDatabaseUtility.cpp` 707-712) and handed to the exe (`CvDllCivilizationInfo.cpp` 90-93, `CvDllContext.cpp` 258-261).
2. **Effect:** no use in the DLL's rules. Presumably the exe's random pick of AI civs. **Not in the game code read.**
3. **Kind:** bool. Base: as Playable.
4. **Traps:** with Playable = 1 and AIPlayable = 0 the civ is presumably human-only (untested). See C1 for the opposite.

### C3. ArtStyleType
1. **Read:** 2272-2273, `getInfoTypeForString(…, true)`: an unknown or empty value becomes `NO_ARTSTYLE` (−1) silently.
2. **Effect:** `CvPlayer::getArtStyleType` (`CvPlayer.cpp` 4025-4035) returns it unless the setup set a per-player art style (`CvPreGame::artStyle`); `CvCity::getArtStyleType` (`CvCity.cpp` 6435-6439) is simply the **current owner's** style. Both only go to the exe (`CvDllPlayer.cpp` 134-137, `CvDllCivilizationInfo.cpp` 110-113). **No gameplay effect.** What it draws (city buildings' look) is **not in the game code read**.
3. **Kind:** an `ArtStyleTypes` row. Valid values (`ArtStyleTypes.csv`): `ARTSTYLE_SOUTH_AMERICA`, `ARTSTYLE_ASIAN`, `ARTSTYLE_MIDDLE_EAST`, `ARTSTYLE_EUROPEAN`, `ARTSTYLE_GRECO_ROMAN`, `ARTSTYLE_POLYNESIAN`, `ARTSTYLE_BARBARIAN`.
4. **Traps:** a new art style row is useless without exe art. Never leave it empty (−1 to the renderer is untested).

### C4. ArtStylePrefix, ArtStyleSuffix
1. **Read:** 2275-2279 (`CvString`, NULL becomes ""). Handed to the exe (`CvDllCivilizationInfo.cpp` 120-128). No DLL use.
2. **Effect:** **not in the game code read.** The base art rows suggest the suffix picks culture variants of unit and improvement art: `ART_DEF_UNIT__SETTLER` has `_ASIA`, `_AMER`, `_AFRI` variants and Settler is the only unit with `UnitArtInfoCulturalVariation = 1`; `Buildings.ArtInfoCulturalVariation = 1` on Palace, Castle, Colosseum; `ART_DEF_IMPROVEMENT_MONOLITH_EURO`. The prefix values (EUROPEAN, AFRICAN, …) appear nowhere else in the database.
3. **Kind:** text. **Combinations used by base rows** (Type / Prefix / Suffix, count):

   | ArtStyleType | ArtStylePrefix | ArtStyleSuffix | Civs |
   |---|---|---|---|
   | ARTSTYLE_EUROPEAN | EUROPEAN | _EURO | 12 (America, England, France, Germany, Russia, Denmark, Austria, Celts, Netherlands, Sweden, Poland, Portugal) |
   | ARTSTYLE_EUROPEAN | EUROPEAN | _MED | 1 (Spain) |
   | ARTSTYLE_MIDDLE_EAST | AFRICAN | _AFRI | 8 (Arabia, Egypt, Ottoman, Persia, Songhai, Ethiopia, Morocco, Zulu) |
   | ARTSTYLE_MIDDLE_EAST | MEDITERRANEAN | _MED | 2 (Babylon, Assyria) |
   | ARTSTYLE_ASIAN | ASIAN | _ASIA | 7 (China, India, Japan, Siam, Korea, Huns, Indonesia) |
   | ARTSTYLE_ASIAN | ASIAN | _MED | 1 (Mongolia) |
   | ARTSTYLE_SOUTH_AMERICA | AMERICAN | _AMER | 6 (Aztec, Iroquois, Inca, Maya, Brazil, Shoshone) |
   | ARTSTYLE_GRECO_ROMAN | MEDITERRANEAN | _MED | 5 (Greece, Rome, Byzantium, Carthage, Venice) |
   | ARTSTYLE_POLYNESIAN | ASIAN | _MED | 1 (Polynesia) |
   | ARTSTYLE_BARBARIAN | (empty) | (empty) | 2 (MINOR, BARBARIAN) |

4. **Traps:** values are free text; one of the combinations above belongs together as a set. Note the `ArtStyleSuffix` column comes **before** `ArtStylePrefix` in the CSV.

### C5. DerivativeCiv
**Not read by the DLL** (no occurrence in the source). Empty on every base row. Not in the game code read; looks like an unused leftover.

### C6. MapImage
**Not read by the DLL.** A `.dds` file name used by the setup / loading screens (not in the game code read). Base: `Map<Name>512.dds` for older civs, `Map<Name>360x410.dds` for DLC and expansion civs (e.g. `MapAmerica512.dds`, `MapZulu360x410.dds`). A mod must ship that texture (imported into the VFS) or leave it empty; a missing file is a UI matter, untested.

### C7. DawnOfManAudio
1. **Read:** 2281-2282 → `GetDawnOfManAudio`, handed to the exe (`CvDllCivilizationInfo.cpp` 130-133). No DLL use.
2. **Effect:** the loading-screen narration (exe; not in the game code read). Base: `AS2D_DOM_SPEECH_<CIV>` (note `AS2D_DOM_SPEECH_SONGIA` for Songhai). Its sibling columns `DawnOfManQuote` and `DawnOfManImage` are **not read by the DLL** at all (Lua loading screen).
3. **Kind:** an audio script id. The audio tables (`Audio_Sounds`, `Audio_2DSounds`) are empty in the civ5db export, so the valid ids cannot be listed from it.
4. **Traps:** a mod that wants narration must add its own `Audio_Sounds`/`Audio_2DSounds` rows and file; reusing a base id plays the base civ's speech. Leaving it empty: untested (presumably silence).

### C8. SoundtrackTag
1. **Read:** 2284-2285 → `getSoundtrackKey`, handed to the exe (`CvDllCivilizationInfo.cpp` 150-153). No DLL use.
2. **Effect:** which of the game's sets of music plays on the map, at peace and at war, for whoever plays the civilization: `SONG_<tag>_PEACE_n` and `SONG_<tag>_WAR_n` (exe; art-sounds-map-scripts.md, "A civilization with no music").
3. **Values used by base rows:** empty on 44 rows, which play the set named after their Type without `CIVILIZATION_`; Polynesia has `Aztec`.
4. **Traps:** a new civilization with an empty tag has no music, since no set has its name. 5CAM writes one of the game's.

### C9. PackageID
1. **Read:** 1960-1964 (`ExtractGUID`; a bad string leaves it cleared) and again during setup (`CvPreGame.cpp` 369-376, 3375-3382) as the slot's civilization package id, which the exe reads (`CvDllPreGame.cpp` 135-137). No DLL rule uses it.
2. **Effect:** ties a civ to a DLC package (exe: DLC ownership / multiplayer checks; not in the game code read). Base: empty for the 18 original civs; a 32-hex GUID for DLC and expansion civs (e.g. Mongolia `293C1EE3…`, G&K civs `0E3751A1…`, BNW civs `6DA07636…`).
3. **Traps:** **leave empty for a mod civ.** Copying a DLC civ's GUID ties the mod civ to that DLC as far as the exe is concerned (presumably hidden or refused when the DLC is missing; untested).

### C10. Civilopedia, CivilopediaTag, Strategy
- `Civilopedia` and `Strategy` are read by `CvBaseInfo::CacheResults` (`CvInfos.cpp` 52-53) and **never used for civs** in the DLL. Both are **empty on every base row**.
- `CivilopediaTag` is **not read by the DLL.** Base: `TXT_KEY_CIV5_<NAME>` on all real civs. The Civilopedia screen (a UI script, not in the game code read) appends `_HEADING_1`/`_TEXT_1`, `_HEADING_2`/`_TEXT_2`, … to it, so a mod supplies those text rows.
- **UI only.** 5CAM writes CivilopediaTag with its pages, and leaves Civilopedia and Strategy empty as the base does.

---

# Part 3. Buildings.Quote, WonderSplashImage, WonderSplashAnchor, WonderSplashAudio

1. **Read:** only `WonderSplashAudio` (`BASE/CvBuildingClasses.cpp` 379-380 → `GetWonderSplashAudio` 1552-1555, handed to the exe by `CvDllBuildingInfo.cpp` 119-122). **`Quote`, `WonderSplashImage` and `WonderSplashAnchor` are not read by the DLL** (the only `"Quote"` read is the tech quote, `CvTechClasses.cpp` 139).
2. **Effect:** the DLL only decides **when** the splash appears: when a city's real count of a **world-wonder class** goes up with `bFirst`, in a final-initialized game, it opens `BUTTONPOPUP_WONDER_COMPLETED_ACTIVE_PLAYER` for the active human player in single player, or a notification in multiplayer or with reward popups off (`CvBuildingClasses.cpp` 2636-2667; `CvNotifications.cpp` 805). The popup itself, which shows the quote, image at the anchor and plays the audio, is **not in the game code read** (Lua popup / exe).
3. **Kind and base values:**
   - All 47 world wonders have all four filled; the 15 national wonders and 78 ordinary buildings have none (except the anchor, below). National wonders never get the splash.
   - `Quote`: text key, e.g. `TXT_KEY_WONDER_PYRAMIDS_QUOTE`.
   - `WonderSplashImage`: `.dds` file, e.g. `WonderConceptPyramids.dds`.
   - `WonderSplashAnchor`: `R,T` on 134 rows (it is effectively the column default, present even on ordinary buildings), `L,B` on 4 (Great Library, Himeji Castle, Forbidden Palace, Eiffel Tower), `L,T` on 2 (Machu Picchu, Brandenburg Gate). Presumably the corner where the quote box sits (UI; not in the game code read).
   - `WonderSplashAudio`: audio id, e.g. `AS2D_WONDER_SPEECH_THE_PYRAMIDS_01`.
4. **What a mod must supply:** for a **new world wonder**, a Quote text row, a splash image texture imported into the VFS, an anchor (`R,T` is safe), and either its own audio rows or an empty audio value (empty: untested, presumably silent). Reusing a base wonder's image/audio works as art but shows/plays the base wonder's. For non-wonders the columns do nothing. **No gameplay effect** for any of the four.

---

# Part 4. Resources.IconString

1. **Read:** `CvResourceInfo::CacheResults`, `BASE/CvInfos.cpp` 4648-4649 → `GetIconString` (4495-4503; `CvString`, NULL becomes ""). Handed to the exe too (`CvDllResourceInfo.cpp` 100-103).
2. **Effect:** **text only.** The DLL pastes it into tooltip and League text:
   - "cannot build: needs local resource" (`CvCity.cpp` 3033, 3058);
   - "unit / building lacks resources" (`CvPlayer.cpp` 6847, 6854, 7138);
   - World Congress resolution choice and banned-luxury summary (`CvVotingClasses.cpp` 70, 4878).
   The Lua UI uses it in many more places (city screen, top panel resource list, tooltips; not in the game code read). The `[ICON_…]` tag is turned into a picture by the exe's text renderer using `IconFontMapping` (icon name → index in a font texture, e.g. `ICON_RES_IRON,10,ICON_FONT_TEXTURE_DEFAULT`) and `IconFontTextures`; the DLL never reads those tables.
3. **Kind:** text, normally `[ICON_RES_<NAME>]`. Base: all 42 resources have one, all different, each with an `IconFontMapping` row (43 `RES_` rows).
4. **Traps:**
   - **No gameplay effect at all.** Nothing breaks if it is wrong.
   - **Kept the base's value** (a clone): texts show the **base resource's icon** next to the new resource's name: misleading, harmless.
   - **Empty / NULL:** the texts simply have no icon.
   - **A new `[ICON_…]` name** with no `IconFontMapping` row and font texture: the renderer has nothing to draw (what it shows instead is untested). A real new icon needs a font-icon texture plus `IconFontTextures`/`IconFontMapping` rows. 5CAM keeps the icon of the resource the new one is based on until it is given a picture of its own (Maps and media, “Small icon in text”; resource-placement.md, "Font icons").

---

## Summary table

| Table.Column | Read by vanilla DLL | Effect in play | Main trap |
|---|---|---|---|
| Civilization_FreeBuildingClasses | yes | buildings placed in the player's first city (count reaches 1) | not a construction (no checks); also on first captured city; WB-map cities excluded |
| … with no BUILDINGCLASS_PALACE | — | **no capital ever** | lost Palace yields/defence, no city-connection gold, no original capital (domination), Venice-trait civ founds without limit |
| Civilization_FreeTechs | yes, game creation only | techs for the **whole team** | no prerequisites; a later-era tech moves the team into that era |
| Civilization_FreeUnits.Count | yes, game creation only | units at start | **× era StartingUnitMultiplier (+ AI difficulty multiplier) on every row**; duplicate class rows overwrite; city-states capped at 1 |
| Civilization_FreeUnits.UnitAIType | yes | AI role of the unit | **row silently dropped** if not in UnitAIInfos; stored unchecked |
| Civilization_FreeUnits without a Settler | — | city-less player that never founds | alive while it has units; no crash found |
| Handicap / Era start items | yes | added on top (OR for techs, sum for era units) | era units = best trainable unit for the role |
| Civilizations.Playable | yes (+ setup) | setup list (exe), espionage init | **Playable 0 on a major → espionage tables empty, likely crash** |
| Civilizations.AIPlayable | yes, to exe only | AI civ pool (exe) | — |
| Civilizations.ArtStyleType | yes, to exe only | art only | unknown value → −1 silently; 7 valid values |
| Civilizations.ArtStylePrefix/Suffix | yes, to exe only | art only (culture variants) | copy a base combination as a set |
| **Civilizations.DerivativeCiv** | **no** | **nothing found**; empty on all base rows | — |
| Civilizations.MapImage | no | setup/loading UI | needs a shipped texture |
| Civilizations.DawnOfManAudio | yes, to exe only | loading narration | needs own audio rows |
| **Civilizations.SoundtrackTag** | yes, to exe only | music on the map (exe); only Polynesia = "Aztec" in base | one of the game's four sets, or none |
| Civilizations.PackageID | yes (+ setup), no rule | DLC tie (exe) | **leave empty**; a DLC GUID ties the civ to that DLC |
| Civilizations.Civilopedia / Strategy | read, **unused**; empty in base | nothing | — |
| Civilizations.CivilopediaTag | no | Civilopedia pages (UI) | text rows `_HEADING_n`/`_TEXT_n` |
| Buildings.Quote / WonderSplashImage / WonderSplashAnchor | **no** | wonder popup (UI) | world wonders only |
| Buildings.WonderSplashAudio | yes, to exe only | wonder popup sound | needs own audio rows |
| Resources.IconString | yes, text only | icon in tooltips / League text | cloned value shows the base icon; new icon needs font art |

## The base starting technologies

`Civilization_FreeTechs.csv` (all-DLC export): all 43 major civilizations start with `TECH_AGRICULTURE`, and so does `CIVILIZATION_MINOR` (the barbarians have no row); `CIVILIZATION_HUNS` also starts with `TECH_ANIMAL_HUSBANDRY`. So "a technology everyone starts with" is Agriculture.

## Leader_Traits and Civilization_Leaders on a game civilization

Read in the vanilla DLL (`CvGameCoreDLL_Expansion2`, same source as above):

- **Leader_Traits** is loaded per leader as a yes/no per trait (`CvInfos.cpp` 5575, `CvLeaderHeadInfo::hasTrait` 5522). `CvPlayerTraits::HasTrait` (`CvTraitClasses.cpp` 1741) is true for every listed trait that is enabled and not obsolete by technology, and `CvPlayerTraits::InitPlayerTraits` (1312 on) loops over **every** trait and adds their values up. So a leader may have several abilities, their bonuses add, and an ability shared with another civilization's leader works for both. 5CAM offers the list on a change to a game leader, with a warning when none is left. Which ability the game's setup screen names (Lua) was not read.
- **Civilization_Leaders** is loaded per civilization as a yes/no per leader (`CvInfos.cpp` 2459) and only handed to the executable (`CvDllCivilizationInfo.cpp` 142, `isLeaders`); no rule of the DLL reads it. The setup screens and the executable that pick a civilization's leader are not in the code read, so a game civilization with no leader or two is untested: 5CAM does not offer it (the reason is on the coverage page).
