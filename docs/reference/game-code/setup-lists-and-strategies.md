# How unmodified BNW reads the fixed lists, the map and setup tables, and the computer players' strategy tables

## Sources used (read this first)

- **DLL:** the game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer. Line numbers are of that version; `CvGameCoreDLL_Expansion2/` is left off file names. Headers from `CvGameCoreDLLUtil/include/` are named with that folder (`CvEnums.h`, `CvDLLUtilDefines.h`, `CvStructs.h`); `FFastVector.h` is in `FirePlace/include/FireWorks/`.
- **Game UI and map scripts** (read only, from the installed game; the `DLC/Expansion2/` copy wins over `Assets/`): `UI/FrontEnd/GameSetup/AdvancedSetup.lua`, `SelectMapSize.lua`, `SelectMapType.lua`, `UI/FrontEnd/Multiplayer/GameSetup/MPGameOptions.lua`, `MPGameSetupScreen.lua`, `DLC/Expansion2/Gameplay/Lua/AssignStartingPlots.lua`, `FeatureGenerator.lua`, `MapmakerUtilities.lua`, `WorldBuilderRandomItems.lua`, `Gameplay/Lua/ContinentsWorld.lua` (and its `Pangaea`/`FourContinents` siblings), `GameCalendarUtilities.lua`, the 18 base map scripts in `Assets/Maps/*.lua`, `DLC/Expansion2/UI/InGame/WorldView/UnitPanel.lua`, `TechTree/TechButtonInclude.lua`, `CityView/CityView.lua`, `Civilopedia/CivilopediaScreen.lua`, `UI/InGame/Popups/ReplayViewer.lua`, and `DLC/Expansion2/Gameplay/XML/GameInfo/CIV5Worlds.xml`. "No Lua reads it" below means that a search of every `.lua` under `Assets/` (scenarios left out) for `GameInfo.<Table>` and for the table's column names found nothing.
- **Base rows:** `docs/reference/civ5db/<Table>.csv`, all-DLC export.
- **The list of tables** is `docs/db-coverage.md` (groups "Fixed lists the game engine relies on", "Maps and game setup", "How the computer plays"). Every table of those three groups has an answer here: 20 + 18 + 30 = 68.
- **Scope:** "Read" = traced in the code; nothing here was run in a game. Where a decision lies in the **game executable** the note says **exe, not in the sources read**. "Not traced" marks what was not followed to the end.
- **States:** **1** editable in plain words (new rows and changes), **2** changeable but not creatable (columns of the existing rows only), **3** left out, with the game's reason: a change would do nothing or only harm.

## How the game turns a table into numbers (applies to everything below)

- **Type map.** Before any table is cached, every table that has both an `ID` and a `Type` column has its Type→ID pairs registered (`CvDllDatabaseUtility.cpp` 128-160). A column that names another row (`YieldType`, `FlavorType`…) is turned into that ID.
- **Child-table arrays are sized by row count.** `CvDatabaseUtility::SetYields` / `SetFlavors` / `PopulateArrayByValue` size their arrays with `MaxRows(<type table>)` = `max(rowid)+1` (`CvDatabaseUtility.cpp` 147, 184, 220, 256-286). So a new row in a fixed list does not crash a loader: the arrays simply get one more slot.
- **Whether a new row does anything** then depends on the loops that read those arrays. Where a loop runs to a **hard-coded enum count** (`NUM_YIELD_TYPES`, `NUM_DOMAIN_TYPES`, …) or compares with **hard-coded names**, a new row is loaded and never used. That is the reason for most state-3 answers below.
- **PostDefines** rows are pointers: after the database is built, each `Name` is written into `Defines` as the row ID of `Key` in `Table` (`CvDllDatabaseUtility.cpp` 201-232), then cached into `CvGlobals` (5502-5547).

---

# The game's fixed lists

### 14.1 Yields (6 rows) — **state 2**

Base: `YIELD_FOOD 0, _PRODUCTION 1, _GOLD 2, _SCIENCE 3, _CULTURE 4, _FAITH 5`. Columns other than text: Food `LakeChange 1, MinCity 2, AIWeightPercent 100`; Production `MinCity 1, GoldenAgeYieldMod 20, AIWeightPercent 110`; Gold `GoldenAgeYield 1, GoldenAgeYieldThreshold 1, AIWeightPercent 80`; Science, Culture, Faith all zero but `AIWeightPercent 80`. `HillsChange`, `MountainChange`, `CityChange`, `PopulationChangeOffset/Divisor` are 0 on every row.

- **The list is an enum.** `enum YieldTypes { YIELD_FOOD … YIELD_FAITH, NUM_YIELD_TYPES }` (`CvGameCoreEnums.h` 11-23). About 315 `NUM_YIELD_TYPES` uses in the DLL (every city, plot and player yield array, e.g. `CvMap.cpp` 311 `pYields += NUM_YIELD_TYPES`). No DLL loop runs to the table's row count. A 7th row loads (child arrays grow, above) and is never added to anything; the city screen loops `GameInfo.Yields()` (`CityView.lua` 492, 613, 1271), so it would probably list the new yield with nothing behind it (not traced). **No new yields.**
- **Loading:** `PrefetchCollection(GC.getYieldInfo(), "Yields")` (`CvDllDatabaseUtility.cpp` 344); `CvYieldInfo::CacheResults` (`CvInfos.cpp` 5142-5160).

| Column | Read by | Real effect | In 5CAM |
|---|---|---|---|
| `ID`, `Type` | type map | must equal the enum | never change |
| `Description`, `IconString` | UI only (tech tree, Civilopedia, natural wonder popup: `TechButtonInclude.lua` 196-244, `CivilopediaScreen.lua` 2408-4754, `NaturalWonderPopup.lua` 37) | names and `[ICON_…]` in texts | text; rewrite the Language row, not this column |
| `HillsChange` | `CvPlot::calculateNatureYield` (`CvPlot.cpp` 6912-6915) | + this yield on **every hills tile**, before features | **usable** |
| `MountainChange` | same, 6917-6920 | + on mountain tiles, **but** `calculateNatureYield` returns 0 for any mountain or impassable tile unless it carries a natural wonder (6875-6882) | nothing in the unmodified game, whose natural wonders all replace the tile's yield (see "What 5CAM offers: fixed lists, map and setup"); offered, with that said |
| `LakeChange` | same, 6922-6925 | + on lake tiles (base: +1 food) | **usable** |
| `CityChange` | `CvPlot::calculateYield` (`CvPlot.cpp` 7339) and `getYieldWithBuild` (10058) | + on every **city centre tile** | **usable** |
| `PopulationChangeOffset`, `PopulationChangeDivisor` | same, 7341-7344, 10060-10062 | city centre gets `(population + Offset) / Divisor`; skipped while Divisor is 0 (base) | usable as one pair ("+1 per N citizens on the city tile") |
| `MinCity` | same, 7448, 10161; city AI 1486 (`CvCityStrategyAI.cpp`) | the city centre tile makes **at least** this much (base 2 food, 1 production) | **usable** |
| `GoldenAgeYield`, `GoldenAgeYieldThreshold` | same, 7484-7490, 10197-10203 | during a golden age, every tile already making ≥ Threshold of this yield gets + GoldenAgeYield (base: +1 gold on tiles with gold) | **usable** |
| `GoldenAgeYieldMod` | `CvCity::getBaseYieldRateModifier` (`CvCity.cpp` 9231-9242) | +% of this yield in every city during a golden age (base: +20% production). Only for Food, Production, Gold and Science: culture and faith are summed by `getJONSCulturePerTurn` (7489-7519) and `GetFaithPerTurn` (7635-7661), which never call it, so on Culture or Faith it does nothing (5CAM warns) | **usable** |
| `AIWeightPercent` | `CvInfos.cpp` 5137, 5157 only | **never read**: the getter has no caller in the DLL and no Lua names the column | never offered |

- **Traps:** `MinCity` is a floor, so lowering it does not remove yield the tile already has. `GoldenAgeYieldThreshold` 0 with `GoldenAgeYield` > 0 gives the bonus on **every** tile the player works (0 ≥ 0). Negative values are not clamped per tile but the plot total is `max(0, …)` (7494).
- These are game-wide rules (every civilization).

### 14.2 Domains (5 rows) — **state 3**

`DOMAIN_SEA 0, _AIR 1, _LAND 2, _IMMOBILE 3, _HOVER 4`. `enum DomainTypes { … NUM_DOMAIN_TYPES }` (`CvEnums.h` 1484-1495), 41 `NUM_DOMAIN_TYPES` uses; the loader even validates the names (`ValidateDomain`, `CvDllDatabaseUtility.cpp` 651). Only `ID`, `Type`, `Description`. A new domain is never iterated; the tech tree compares the ID with the enum (`TechButtonInclude.lua` 480-482). Units, promotions and buildings already pick a domain in 5CAM.

### 14.3 Flavors (38 rows) — **new rows offered**

- **Count is not fixed:** `GC.setNumFlavorTypes(MaxRows("Flavors"))` and a string array of names (`CvDllDatabaseUtility.cpp` 371-399); 111 loops run to `getNumFlavorTypes()`. Item weights are generic: e.g. a city's building wishes are `item flavor × city flavor` summed over all flavors (`CvBuildingProductionAI::AddFlavorWeights`, `CvBuildingProductionAI.cpp` 129-143).
- **But the meaning of a flavor is its name.** 167 places in the DLL look flavors up by string (`GC.getInfoTypeForString("FLAVOR_OFFENSE")` and the like, e.g. `CvFlavorManager.cpp` 386 for `FLAVOR_EXPANSION`, `CvCitySpecializationAI.cpp` 610-614): war plans, expansion, settling, grand strategy, specialisation all read named flavors.
- So a new row `FLAVOR_X` would load and act only as a **private link**: a leader with `FLAVOR_X 8` would rate items carrying `FLAVOR_X` higher, and nothing else would read it (read; not game-tested). Renaming or deleting a base flavor silently breaks every named lookup (the lookup returns -1; several callers then index with -1, not traced further).
- 5CAM already offers every flavor *value* where it matters (item lists `*_Flavors`, `Leader_Flavors`, city-state flavors). The table itself holds only `ID`, `Type`. The 38 rows are names the code looks up, so they are never changed; a new one, a private link, is offered as a kind of its own (`other-settings.md`, "Flavors").

### 14.4 Regions (9 rows) — **state 3**

- **The DLL never reads it** (no `Regions` or `REGION_` in the DLL source).
- The map script's region kinds are **hard-coded numbers**: `AssignStartingPlots:DetermineRegionTypes` (`AssignStartingPlots.lua` 1969-ff) assigns 1-8 and `MeasureSinglePlot` tests `region_type == 1 … 8` (2236-2295). The table only translates the names in `Civilization_Start_Region_Priority` / `_Avoid` to those numbers (`MapmakerUtilities.lua` 490-525). A new row is never assigned to any region, so a civilization biased to it gets no bias.
- Start bias by region is already offered (5CAM reaches both `Civilization_Start_Region_*` lists).

### 14.5 ResourceClasses (4 rows) — **state 3**

- Base: `RESOURCECLASS_BONUS 0, _LUXURY 1, _RUSH 2, _MODERN 3`, `UniqueRange` 0/0/4/4.
- **Loading:** `CvResourceClassInfo::CacheResults` (`CvInfos.cpp` 4233-4240). **`UniqueRange` is never read by the DLL** (`getUniqueRange` of the class has no caller; the resource's own `Unique` column is a different value, 4623). Its one reader is `WorldBuilderRandomItems.lua` 81-104 (keeps resources of one class apart), used when a ready-made map places its resources at random (`resource-placement.md`) and in the Scramble for Africa scenario; standard map scripts place resources with `AssignStartingPlots.lua`, which does not read it.
- The DLL tests one class by name: `RESOURCECLASS_BONUS`, so ancient-ruin "reveal resources" skips bonus resources (`CvPlayer::canReceiveGoody` 5648-5658, `receiveGoody` 6106-6109). Strategic and luxury behaviour comes from `Resources.ResourceUsage`, not the class.
- A new class would behave like `LUXURY`/`RUSH`/`MODERN` (anything not BONUS). Nothing a mod gains.

### 14.6 CitySizes (3 rows) — **state 3**

Not loaded by the DLL (no `PrefetchCollection`). `enum CitySizeTypes { SMALL, MEDIUM, LARGE }` (`CvEnums.h` 1277-1286); `CvCity::getCitySizeType` = `population / 7` clamped to the enum (`CvCity.cpp` 6443-6447), handed to the exe (`CvDllCity.cpp` 123-125) and Lua; used for the city's 3D size (exe, not in the sources read). Only `ID`, `Type`.

### 14.7 MovementRates (180 rows) — **offered**

15 move-rate kinds × 12 rows (`BIPED`, `QUADRUPED`, `BOAT`, `AIR_REBASE`, …, `NumHexes` 1-12). Read per unit through `Units.MoveRate` (`CvUnitClasses.cpp` 377-411) into `m_unitMoveRate[12]` and handed to the exe (`CvUnitEntry::GetMoveRate`, 1365-1372; `CvDllUnitInfo.cpp` 94). **No gameplay use**: total time, easing and formation offsets of the move animation. A unit's own `MoveRate` comes with "Looks like". Belongs with art and animation, not with rules.

### 14.8 InvisibleInfos (1 row) — **state 3**

`INVISIBLE_SUBMARINE` only. `#define NUM_INVISIBLE_TYPES 1` (`CvPlot.h` 43) sizes the per-plot visibility arrays (`CvPlot.h` 785; loops `CvPlot.cpp` 316, 7676, 8881-8901). A second kind would be out of range of those arrays: promotions naming it (`UnitPromotions.Invisible`/`SeeInvisible`, `CvPromotionClasses.cpp` 314-318) would be refused by the bounds check at `CvPlot.cpp` 8883 at best (not traced further). The submarine kind is reached through promotions.

### 14.9 Attitudes (5 rows), Trades (3 rows), DenialInfos (0 rows), MemoryInfos (0 rows) — **state 3, never read**

- **Attitudes** (`ATTITUDE_FURIOUS … _FRIENDLY`): no `Attitudes`, `ATTITUDE_` or `AttitudeTypes` anywhere in the DLL, and no Lua reads the table. Leftover from Civ IV.
- **Trades** (`TRADE_GOLD`, `TRADE_RESEARCH`, `TRADE_CULTURE` with `InitialPercent`, `AIWeightPercent`): never named in the DLL or any Lua. Leftover (the old tax-slider split). BNW trade deals use the hard-coded `TradeableItems` enum (`CvDealClasses.h` 15-ff).
- **DenialInfos**, **MemoryInfos**: empty, never read (diplomatic memory in BNW is per-situation counters in `CvDiplomacyAI`, timed by Defines such as `IC_MEMORY_TURN_EXPIRATION`, `CvGlobals.cpp` 4928).

### 14.10 MajorCivApproachTypes (7 rows), MinorCivApproachTypes (5 rows) — **state 3**

- Enums `MajorCivApproachTypes { WAR, HOSTILE, DECEPTIVE, GUARDED, AFRAID, FRIENDLY, NEUTRAL }` and `MinorCivApproachTypes { IGNORE, FRIENDLY, PROTECTIVE, CONQUEST, BULLY }` (`CvDiplomacyAIEnums.h` 28-54).
- The tables only size and key the leader bias lists (`CvLeaderHeadInfo`, `PopulateArrayByValue(… "MajorCivApproachTypes", "Leader_MajorCivApproachBiases" …)`, `CvInfos.cpp` 5571-5573); the diplomacy AI copies exactly `NUM_MAJOR_CIV_APPROACHES` of them (`CvDiplomacyAI.cpp` 1827-1836, from `GetMajorCivApproachBias` and `GetMinorCivApproachBias`; 1003 only clears them; saved with that count at 1438, 1710). A new approach would be loaded into the leader array and never copied.
- What a leader does with each approach is already offered: `Leader_MajorCivApproachBiases` and `Leader_MinorCivApproachBiases` are lists on the leader editor.

### 14.11 Missions (58 rows) and Automates (2 rows) — **state 2**

- **Missions:** each name the DLL needs is looked up into a static (`s_eMISSION_MOVE_TO` … , 174 lines of `CvTypes.cpp`; acquired by name 225-256, with a log warning for any missing one). What a mission *does* is code: `CvUnitMission::CanStartMission` ends in `return false` for any mission it does not recognise (`CvUnitMission.cpp` 844-1230). A new mission row shows nothing usable. The other columns are hotkeys, sounds and unit-panel icons (`UnitPanel.lua` 101).
- **Automates:** `enum AutomateTypes { BUILD 0, EXPLORE 1, AUTOMATE_TRADE = hash }`, "Do not add any more sequential enums" (`CvEnums.h` 1592-1603). The rest is hotkeys and icons (`UnitPanel.lua` 111).
- So no new rows. What the buttons say, their keys and their pictures can be changed ("Missions" and "Automates" below).

### 14.12 PostDefines (48 rows) — **state 2**

What each pointer does (cached in `CvGlobals.cpp` 5502-5547):

| Rows | Read where | Effect |
|---|---|---|
| `LAND_TERRAIN`, `DEEP_WATER_TERRAIN`, `SHALLOW_WATER_TERRAIN`, `RUINS_IMPROVEMENT`, `NUKE_FEATURE`, `ARTIFACT_RESOURCE`, `HIDDEN_ARTIFACT_RESOURCE`, `CAPITAL_BUILDINGCLASS`, `DEFAULT_SPECIALIST`, the four `SPACESHIP_*`, `SPACE_RACE_TRIGGER_PROJECT`, `MANHATTAN_PROJECT`, `BARBARIAN_CAMP_IMPROVEMENT`, `WALLS_BUILDINGCLASS`, the `PROMOTION_*` rows, `BARBARIAN_CIVILIZATION/LEADER`, `MINOR_CIVILIZATION` | throughout the DLL | **which row is "the Palace", "the citizen", "the spaceship part", "the embark promotion"…**; re-pointing one moves a hard-coded rule onto another row of the game |
| `POLICY_BRANCH_FREEDOM/AUTOCRACY/ORDER` | see `policy-branches.md` | the three ideologies; 0 counts as missing |
| `AI_HANDICAP`, `BARBARIAN_HANDICAP`, `MINOR_CIV_HANDICAP` | `CvGame::InitPlayers` (`CvGame.cpp` 640, 653, 671) | the difficulty row computer players, barbarians and city-states play at (base `HANDICAP_AI_DEFAULT`, `HANDICAP_CHIEFTAIN`, `HANDICAP_PRINCE`) |
| `INITIAL_CITY_ROUTE_TYPE` | `CvPlot::updateCityRoute` (`CvPlot.cpp` 6437-6451) | the route under a city when the owner knows none |
| `STANDARD_HANDICAP`, `MULTIPLAYER_HANDICAP`, `STANDARD_GAMESPEED`, `STANDARD_ERA` | `CvPreGame` defaults (1929-1930, 2048-2162, 3009-3019) and a few fallbacks | setup defaults |
| `STANDARD_CLIMATE`, `STANDARD_SEALEVEL`, `STANDARD_TURNTIMER`, `STANDARD_CALENDAR` | **commented out**: `CvPreGame.cpp` 1927-1932 hard-codes `0`, `1`, `4`, `0` instead | **no effect** |
| `STANDARD_WORLD_SIZE`, `STANDARD_HANDICAP_QUICK` | getters with no caller | **no effect** |
| `LAST_EMBARK_ART_ERA`, `LAST_UNIT_ART_ERA`, `LAST_BRIDGE_ART_ERA` | handed to the exe (`CvDllContext.cpp` 594-619), bridges also in `CvTeam.cpp` 2976, 6638 | art |

- **In 5CAM:** the table is the game's wiring diagram. A change re-points a rule at another row of the same table ("PostDefines" below). A re-pointed rule holds everywhere in the game: with `MINOR_CIV_HANDICAP` at a new difficulty row, for example, only city-states play at it.

### 14.13 ApplicationInfo (1 row), ScannedFiles (156 rows), DownloadableContent (14 rows) — **state 3**

Written by the exe, not by any game XML (no file under `Assets/` defines their rows; exe, not in the sources read): the build number (`1.0.3.279(130961)`), the XML files the database cache was built from with their dates, and the installed DLC packages. The DLL never names them; only `MPGameOptions.lua` 1151 lists `DownloadableContent` on the multiplayer screen. A mod writing them would at best be overwritten and at worst confuse the database cache.

---

# Map and setup tables

## 15.0 Who builds the map

A new game's map is made by a **map script** (Lua) or loaded from a **WorldBuilder map** (`.Civ5Map`). The DLL makes the grid (`CvMap::init`, `CvMap.cpp` 405-ff): width and height come from `Worlds.GridWidth/GridHeight` of the chosen size **unless** the script's `GetMapInitData` returns its own (`pInitInfo`, 413-421). **12 of the 18 base scripts override them** with their own tables keyed by the six base sizes (e.g. `Terra.lua` 33-55); only `Archipelago`, `Continents`, `Fractal`, `Pangaea`, `SmallContinents`, `TinyIslands` use the table's grid. Terrain, rivers, features, resources, natural wonders, city-states and starts are then placed by the script and `AssignStartingPlots.lua`, which keys **its own** per-size tables by the six base `WORLDSIZE_*` IDs (42 lines, e.g. natural wonders 6058-6067, city-state luxuries 7900-7908, disabled luxuries 7914-7922, luxury targets 8499-8507).

### 15.1 Worlds (6 rows) — **state 2**

`WORLDSIZE_DUEL … _HUGE`, IDs 0-5. The DLL loads the **chosen** row on demand, not as a collection: `CvPreGame::worldInfo()` (`CvPreGame.cpp` 3137-3146), `CvWorldInfo::CacheResults` (`CvInfos.cpp` 5727-5752). The row is stored in the save (3236).

**No new sizes.** A seventh row appears in the setup lists (`SelectMapSize.lua`, `AdvancedSetup.lua`, which iterate `GameInfo.Worlds`), but `AssignStartingPlots.lua` looks the size up in tables that have only the six base IDs: `local target_number = worldsizes[Map.GetWorldSize()]` then `math.min(target_number, …)` (6066-6067) raises a **Lua error with nil** during map generation, and the other tables return nil the same way. 12 map scripts index their own size tables the same way (`grid_size[1]` on nil). The DLL also tests sizes by enum (`WORLDSIZE_DUEL … HUGE` switch, `CvGame.cpp` 5843-5861; `"WORLDSIZE_HUGE"` by name, `CvTeam.cpp` 5049). So a new size breaks map generation with every base script.

What each column of an existing size really does:

| Column | Read by | Real effect | In 5CAM |
|---|---|---|---|
| `DefaultPlayers` | `CvPreGame::resetSlots` (2086); setup and multiplayer screens (`SelectMapSize.lua` 85, `AdvancedSetup.lua` 705, 967, `MPGameOptions.lua` 93-103, `MPGameSetupScreen.lua` 74-82) | how many civilizations the setup suggests | usable (setup default only) |
| `DefaultMinorCivs` | setup screens (`SelectMapSize.lua` 56, `SelectMapType.lua` 63-109, `AdvancedSetup.lua` 672, 932, 1104, 1371); `CvGame::InitPlayers` fallback (`CvGame.cpp` 623-627) | how many city-states the setup suggests (the slider can change it; max 41, `city-states.md` Part 0) | **usable** |
| `FogTilesPerBarbarianCamp` | `CvBarbarians::DoCamps` (`CvBarbarians.cpp` 302-303) | target camps = unseen valid tiles ÷ this; **0 means no new camps at all** | **usable** (smaller = more barbarians) |
| `NumNaturalWonders` | only `CvMap::DoPlaceNaturalWonders` (`CvMap.cpp` 1558-1622), reachable only through Lua `Map.DoPlaceNaturalWonders` (`Lua/CvLuaMap.cpp` 406-408), which **no base script calls**; BNW places wonders with its own 2-7 table (`AssignStartingPlots.lua` 6058-6067) | **no effect in normal games** | never offered |
| `UnitNameModifier` | getter with no caller; no Lua | **never read** | never offered |
| `TargetNumCities` | `CvStartPositioner::StartingPlotRange` (`CvStartPositioner.cpp` 756-775), the DLL's own start placer, used only for WorldBuilder map scripts (`city-states.md` Part 0) | no effect with the base scripts | offered, said as for ready-made maps only |
| `NumFreeBuildingResources` | getter with no caller; no Lua | **never read** | never offered |
| `BuildingClassPrereqModifier` | `CvPlayer::getBuildingClassPrereqBuilding` (`CvPlayer.cpp` 8043-8044) | scales a **positive** "needs N of building X" count; every base `Building_PrereqBuildingClasses` row is −1 ("in all cities", 8024-8039), which skips it | offered; no effect in the base game, only for a mod's positive counts |
| `MaxConscriptModifier` | `getWorldSizeMaxConscript` (`CvInternalGameCoreUtils.cpp` 63-70) | scales `Policies.MaxConscript`, which is 0 on every base policy | offered; no effect in the base game |
| `GridWidth`, `GridHeight` | `CvMap::init` 413-414 (overridden by 12 base scripts); closest-size match for custom maps (`CvPreGame.cpp` 2391-2410) | map size for 6 base scripts | offered; **risky**: map scripts, `AssignStartingPlots` and the AI were tuned to these sizes; a much bigger grid also costs memory and turn time (not measured) |
| `MaxActiveReligions` | `CvGameReligions` (`CvReligionClasses.cpp` 602, 1533, 5401) | how many religions can be founded in the game | **usable** |
| `TerrainGrainChange` | no reader (DLL getter has no caller; no Lua) | **never read** | never offered |
| `FeatureGrainChange` | `FeatureGenerator.lua` 77-78, `Ice_Age.lua` 385-386 | clumpiness of jungle and forest | map look; offered |
| `ResearchPercent` | `CvTeamTechs::GetResearchCost` (`CvTechClasses.cpp` 2043) | % cost of every technology on this size (base 100-130) | **usable** |
| `NumCitiesUnhappinessPercent` | `CvPlayer.cpp` 11182, 11232, 11283 | % of the unhappiness from the number of cities (base 100, 80 Large, 60 Huge) | **usable** |
| `NumCitiesPolicyCostMod` | `CvPlayerPolicies::GetNextPolicyCost` (`CvPolicyClasses.cpp` 2794); also an AI test (`CvEconomicAI.cpp` 3902) | % added to policy cost per extra city (base 10, 7.5, 5) | **usable**; read with `GetInt`, so Large's `7.5` acts as **7** (the column is `integer` in `CIV5Worlds.xml` 26; SQLite returns the whole part; read, not game-tested) |
| `NumCitiesTechCostMod` | `CvPlayerTechs::GetResearchCost` (`CvTechClasses.cpp` 1437), `SetResearchProgress` (1959) | % added to tech cost per city (base 5, 3.75, 2.5 → read as 3 and 2) | **usable**, same whole-number note |
| `AdvancedStartPointsMod` | the world getter has no caller (the handicap's does) | **never read** | never offered |
| `EstimatedNumCities` | `CvDiplomacyAIHelpers::GetWarmongerOffset` (`CvDiplomacyAI.cpp` 26210-26215) | how strongly taking a city counts as warmongering on this size | usable, but abstract; advanced |
| `Description`, `Help`, `PortraitIndex`, `IconAtlas` | setup screens | names, icon | text/art |

- **What "changing a world size" does, in plain words:** it changes, for every game played on that size, how many civilizations and city-states the setup suggests, how many barbarian camps appear, how many religions can be founded, how expensive technologies are, how much more each extra city adds to policy and technology costs and to unhappiness, and (for six of the eighteen base scripts) how big the map is. It does **not** change how many natural wonders appear or how luxuries are spread; those are the map script's own numbers.
- `CvGame::DoCacheMapScoreMod` means to read Standard's grid for the score scale but only looks it up **when `WORLDSIZE_STANDARD` is missing** (`if(eStandardWorld == NO_WORLDSIZE)`, `CvGame.cpp` 1743-1755); otherwise it uses the literal 4160 (= 80 × 52, Standard's grid). Harmless, but changing Standard's grid does not move the score scale.

### 15.2 SeaLevels (3 rows) and Climates (5 rows) — **state 3**

- **No setup screen offers them**: no front-end Lua names climate or sea level. `CvPreGame` sets climate 0 and sea level 1 at every new game, the PostDefines being commented out (`CvPreGame.cpp` 1927-1928). The base scripts have their own "Temperature", "Rainfall", "Sea level" options instead (`Continents.lua` 79-295 `Map.GetCustomOption`; `MapScriptOptions`).
- **The DLL reads only their names** (`CvMap.cpp` 333-334, a log line); every `Climates` column (`DesertPercentChange`, `JungleLatitude`, …, `RandIceLatitude`, `CvInfos.cpp` 5904-5922) has no DLL caller. In Lua, `FeatureGenerator.lua` 268 fetches the climate row and uses nothing from it; `SeaLevelChange` is read only by `ContinentsWorld.lua`, `PangaeaWorld.lua`, `FourContinentsWorld.lua` (31/17/31-52), helper files no base script includes.
- So changing a row has no effect in a normal game, and a new row could not be picked.

### 15.3 Calendars (7 rows), Seasons (4 rows) — **state 3**; Months (12 rows) — **names offered**

- **Calendars:** `enum CalendarTypes { DEFAULT, BI_YEARLY, YEARS, TURNS, SEASONS, MONTHS, WEEKS }` (`CvEnums.h` 1471-1482). The date text and year are a `switch` on the enum (`CvGameTextMgr::setDateStr` 60-182, `getTurnMonthForGame`, `CvGameCoreUtils.cpp` 894-970), whose `default:` only asserts: a new calendar shows no date. Every new game uses calendar 0 (`CvPreGame.cpp` 1932); another is set only by the exe for scenario maps (`CvDllPreGame::setCalendar`, 610-617). How fast years pass per turn is `GameSpeed_Turns`, which 5CAM already offers.
- **Months:** the **row count is the number of months in a year**: `year = month count ÷ DB.Count("Months")` (`CvGameCoreUtils.cpp` 889-892, 909-911). Adding or deleting a month changes every date shown **and the game year**, which drives the Maya calendar (`CvPlayerTraits::ComputeMayaDate`, `CvTraitClasses.cpp` 2386-2400), Great Work dates and achievements. `Description` is the month name in late-game dates ("May, 1950 AD", `CvGameTextMgr.cpp` 76-100). A month's name is a Language text; nothing else to change.
- **Seasons:** used only by the seasons calendar no normal game uses (`CvGameTextMgr.cpp` 112-127).

### 15.4 GameOptions (29 rows) — **state 2**

- **Rows are names for coded behaviour.** 22 options are an enum the DLL tests with `isOption(GAMEOPTION_…)` (`CvEnums.h` 1061-1093, with the comment "Do not use these enums to index into the GameOptionInfo table, they will not line up!"); the newer ones are tested by key (`GAMEOPTION_NO_ESPIONAGE`, `_NO_LEAGUES`, … `CvEnums.h` 1095-1102). `GAMEOPTION_DISABLE_START_BIAS` is only registered for Lua (`Lua/CvLuaEnums.cpp`), `_QUICK_MOVEMENT` and `_NO_CULTURE_OVERVIEW_UI` are not named in the DLL at all (screen/exe options). A new row would be ticked in setup and read by nothing.
- **Columns:** `Default` (pre-ticked in setup, `AdvancedSetup.lua` 171, `MPGameOptions.lua` 1040; a value the player saved earlier wins, 177-180), `Visible` (shown in setup at all, `AdvancedSetup.lua` 166, `MPGameOptions.lua` 1035), `SupportsSinglePlayer` / `SupportsMultiplayer` (which setup lists it, 183-186).
- **What a mod could usefully do:** show options the base game hides (`Visible` 0: Always war, Always peace, No changing war/peace, No science, No policies, No happiness, No religion, No leagues, …), or tick one by default. The DLL implements the hidden ones (e.g. `GAMEOPTION_NO_SCIENCE` 14 uses, `_NO_HAPPINESS` 14, `_NO_RELIGION` 15), but whether the screens cope with them is **not traced** (a game test each).

### 15.5 MultiplayerOptions (4 rows), PlayerOptions (12 rows) — **state 3**; TurnTimers (6 rows) — **state 2**

- **MultiplayerOptions:** `enum MultiplayerOptionTypes { SIMULTANEOUS_TURNS, TAKEOVER_AI, SHUFFLE_TEAMS, ANONYMOUS }` (`CvEnums.h` 1104-1114); `getNumMPOptionInfos` returns the enum count (`CvGlobals.cpp` 5842). The table's IDs start at 1 and its ID 4 (`MPOPTION_TURN_TIMER`) is outside the enum. Multiplayer lobby settings.
- **PlayerOptions:** per-player interface preferences ("wait at end of turn", "quick moves", three `PLAYEROPTION_MODDER_*` slots for Lua mods), chosen in the options menu by each player (exe, not in the sources read; DLL tests e.g. `PLAYEROPTION_QUICK_MOVES`, `CvUnitMission.cpp` 795). Not mod content.
- **TurnTimers:** seconds per turn in timed games: `BaseTime + CityResource × cities + UnitResource × units` (`CvGame.cpp` 4611-4614). Every new game starts on timer 4 (`CvPreGame.cpp` 1931). See "TurnTimers" below.

### 15.6 MapScripts (37), MapScriptOptions (136), MapScriptOptionPossibleValues (593), MapScriptRequiredDLC (0): **state 3**. Maps (23), Map_Folders (4), Map_Sizes (70): **written for a map**. FakeFeatures (2): **state 2**

- **MapScripts** and its option tables are **filled by the exe** from the map script files it finds (each row's `FileName` is a `.lua` path; no game XML writes these rows; `docs/reference/game-code/art-sounds-map-scripts.md`, "Map scripts", has the program's own INSERT statements). The setup screens read them (`AdvancedSetup.lua` 190, the `DB.Query` on `MapScriptOptions`). 5CAM takes in a map script, gives it its MapScript entry point, and reads and checks what it declares.
- **Maps**, **Map_Folders**, **Map_Sizes**: WorldBuilder maps (`.Civ5Map` files) and their setup folders, written by the SP map-pack DLC XML (`DLC/DLC_SP_Maps*/Civ5Maps_DLC_SP_Maps*.xml`), read by `SelectMapType.lua` 161, `SelectMapSize.lua` 45-131, `MapUtilities.lua` 29. 5CAM writes them for a WorldBuilder map with sizes taken in under Maps and media (`src/core/mapPacks.ts`; whether the game finds a mod's file by its `Maps\<name>.Civ5Map` path is game test G413).
- **FakeFeatures** (`FEATURE_LAKE`, `FEATURE_RIVER`): read only by the Civilopedia to show "Lake" and "River" pages (`CivilopediaScreen.lua` 1175, 4373); lakes and rivers in play are not features. Their text is Language text, offered as the change area "Encyclopedia page of lakes or rivers".

---

# How the computer plays

## 16.0 The machine in one page

1. **Personality.** Each computer player starts from its leader's `Leader_Flavors` (city-states: `MinorCivilization_Flavors`). A flavor a leader lacks is 0 (`SetFlavors`'s default, `CvDatabaseUtility.h` 84; `CvInfos.cpp` 5569), one a city-state lacks is -1 (`CvMinorCivAI.cpp` 9949), and only -1 becomes `DEFAULT_FLAVOR_VALUE` 5 (`CvFlavorManager.cpp` 187-191); each non-zero value is moved ±2 at random (`CvFlavorManager::Init` 140-222, `RandomizeWeights` 445-462). Expansion and growth are then shifted by map room (`AdjustWeightsForMap` 357-412). Humans get 5 everywhere (200-208).
2. **Active flavors.** Strategies switch on and off each turn and **add their flavor lists** to the player's active flavors (`ChangeFlavors`, 307-341, clamped to `FLAVOR_MIN_VALUE`/`MAX_VALUE` −1000/1000) and to every city's flavors.
3. **Choices.** Every chooser scores items as `item flavor × current flavor` summed over all flavors: city production (`CvBuildingProductionAI.cpp` 129-143 and its unit, project, wonder siblings), technologies (`CvPlayerTechs::FlavorUpdate`, `CvTechClasses.cpp` 853), policies (`CvPlayerPolicies::FlavorUpdate`, `CvPolicyClasses.cpp` 2218), city specialisation.
4. **Grand strategy.** Every turn each of the four victory plans gets a priority from personality and situation; the best one (held at least 10 turns) is "active" and adds its `FlavorMods` wherever the code asks for "personality and grand strategy" (`CvGrandStrategyAI.cpp` 249-372).
5. **Moves.** Unit-by-unit tactics and army formations are code with a priority list (Tactical moves, formations).

**Who runs it:** the economic and military strategies run for **every** non-barbarian player each turn, humans included (`CvPlayer::doTurnPostDiplomacy`, `CvPlayer.cpp` 4136-4144); the grand strategy for major civs only (4073-4079); city strategies in every city (`CvCity.cpp` 1475). For a human the flavors feed only the advisors (not traced further).

## 16.1 AIEconomicStrategies (40), AIMilitaryStrategies (25), AICityStrategies (44) and their lists — rows **state 3**, flavor lists **state 2 (advanced)**, a new always-on row **offered (see 16.6)**

**How a strategy switches on** (economic: `CvEconomicAI::DoTurn`, `CvEconomicAI.cpp` 538-815; military: `CvMilitaryAI.cpp` 2410-2600; city: `CvCityStrategyAI::DoTurn`, `CvCityStrategyAI.cpp` 1100-1380):

- Skipped for city-states if `NoMinorCivs`; military ones with `OnlyMinorCivs` skipped for majors (`CvMilitaryAI.cpp` 2422).
- May start only after `TechPrereq`, before `TechObsolete`, from turn `FirstTurnExecuted` (economic 572-589, military 2434-2450; city strategies have no `FirstTurnExecuted` column).
- Once active, it is re-tested every `CheckTriggerTurnCount` turns but not before `MinimumNumTurnsExecuted` (597-614). **If `CheckTriggerTurnCount` is 0 it is never re-tested, so never switched off**, even after its `TechObsolete` (that column only blocks a start and forces "off" when a test runs). City strategies with `Permanent` 1 are never re-tested (1145-1146).
- **The test itself is hard-coded by `Type` name**: a chain of `if(strStrategyName == "ECONOMICAISTRATEGY_NEED_RECON") … IsTestStrategy_NeedRecon(…)` (economic 634-713, military 2491-2540, city 1188-1274), each with its own code. Then the Lua events `EconomicStrategyCanActivate` / `MilitaryStrategyCanActivate` / `CityStrategyCanActivate` may veto (732, 2559, 1288).
- **A name the code does not know:** economic and military: **"Never found it? Assume it is scenario-specific and should be on unless disabled by Lua hook"**, so it is **on** (`CvEconomicAI.cpp` 715-718, `CvMilitaryAI.cpp` 2542-2545). City: there is no such `else`, so an unknown city strategy is **always off** (`bStrategyShouldBeActive = false`, 1173).
- **On start** the strategy adds its `…_Player_Flavors` to the player and its `…_City_Flavors` to every city; on end it subtracts them (economic 775-813; military the same; city strategies add `AICityStrategy_Flavors` to that city, 1340-1378).

**Columns:**

| Column | Real effect | In 5CAM |
|---|---|---|
| `ID`, `Type` | the name *is* the trigger | never change; a renamed base row loses its test (economic/military: then always on; city: always off) |
| `WeightThreshold` | an input to that strategy's own test, **with a different meaning per strategy**: a settler count (`IsTestStrategy_EnoughExpansion`, `CvEconomicAI.cpp` 3161), a divisor (`NeedHappiness` 3187), a happiness floor of −3 (`NeedHappinessCritical` 3214), a percentage threshold plus personality (`CitiesNeedNavalGrowth` 3250-3251), … | changeable, but only with a per-strategy explanation |
| `…_PersonalityFlavorThresholdMods` | adds `Σ personality flavor × mod` to that threshold (`GetWeightThresholdModifier`, 2721-2734); 12 base rows over three tables (e.g. Eradicate Barbarians: Offense −2, Defense +2) | same |
| `CheckTriggerTurnCount`, `MinimumNumTurnsExecuted`, `FirstTurnExecuted`, `TechPrereq`, `TechObsolete`, `NoMinorCivs`, `OnlyMinorCivs`, `Permanent` | timing and who, as above | technical; only as part of 16.6 |
| `UpdateCitySpecializations` (military) | on start and end it marks the player's city roles for a new choice (`CvMilitaryAI.cpp` 2614, 2636; `RequiresCitySpecializationUpdate`) | offered |
| `Advisor`, `AdvisorCounsel`, `AdvisorCounselImportance` | advisor tips for the human while the strategy is active (`CvAdvisorCounsel.cpp` 112-190) | advisor text only |
| `…_Player_Flavors`, `…_City_Flavors`, `AICityStrategy_Flavors` | what the computer leans toward **while** the strategy is on (e.g. "at war": player and cities Offense/Defense/Ranged/Mobile/Naval +15, Air and City defense +20, Wonder −10, Expansion −20, cities also Culture −20; "losing money": Gold +25, cities trade routes +25, Offense and Defense −10) | **the real tuning knob** |

**In 5CAM:** the rows are code: a new economic or military row has no test of its own (it is simply always on), a new city row never switches on, and the row names may not change. The flavor lists of the existing rows have a clear meaning ("while at war, computer cities lean +15 toward defense") and are offered, each strategy with a plain sentence describing its hard-coded trigger. `WeightThreshold` and the threshold mods mean something different in each, which its sentence says.

## 16.2 AIGrandStrategies (4), AIGrandStrategy_Flavors (4), AIGrandStrategy_FlavorMods (25), AIGrandStrategy_Yields (6) — rows **state 3**, lists **state 2**

- Base: `AIGRANDSTRATEGY_CULTURE 0, _UNITED_NATIONS 1, _SPACESHIP 2, _CONQUEST 3`. `_Flavors`: Conquest Offense 9, Culture Culture 10, United Nations Diplomacy 10, Spaceship Spaceship 13. `_Yields`: Conquest production 200; Culture gold 50 and science 50; United Nations gold 100; Spaceship science 100 and production 100. `_FlavorMods`: 25 rows from −5 to +3 (e.g. Culture: Culture +2, Expansion −2, Wonder +2, Spaceship −2; Spaceship: Religion −5).
- **Loading:** `CvAIGrandStrategyXMLEntry::CacheResults` (`CvGrandStrategyAI.cpp` 34-45).
- **`_Flavors`:** base priority = `Σ strategy flavor × leader's personality flavor` (`GetBaseGrandStrategyPriority`, 744-760); then a hard-coded per-name priority (`GetConquestPriority`, `GetCulturePriority`, … 269-284), a random 0-50 (286-287), +50 to stay on the current one, and a cut for plans others are guessed to pursue (300-348). Also read by name in city specialisation: a grand strategy with `FLAVOR_OFFENSE` > 0 counts as military, with `FLAVOR_SPACESHIP` > 0 as spaceship (`CvCitySpecializationAI.cpp` 608-616).
- **`_FlavorMods`:** while this plan is active, added to the personality value wherever the code asks `GetPersonalityAndGrandStrategy(flavor)`, floored at 0 (763-773): 40 calls in diplomacy, economic, military, city, site, tech, policy and espionage AI.
- **`_Yields`:** extra weight for city specialisations of that yield while the plan is active (`CvCitySpecializationAI.cpp` 488-490, 608-616; which yields count, and when, is in the last part of this page).
- **A new grand strategy** loads, can be chosen (its priority is only `_Flavors` × personality plus the random roll) and its `_FlavorMods` apply, but every part of the AI that pursues a victory tests the four names: while the new plan is active the computer pursues **no** victory. How other players guess it (`DoGuessOtherPlayersActiveGrandStrategy`) was not traced. Never offered.
- **In 5CAM:** state 2 for the three lists on the four base plans: "how strongly a leader's personality pulls toward this victory" (`_Flavors`), "what the computer leans toward while going for it" (`_FlavorMods`), "which kind of city it wants more of" (`_Yields`).

## 16.3 CitySpecializations (9), CitySpecialization_Flavors (105), CitySpecialization_TargetYields (36) — rows **state 3**, lists and two flags **state 2**

- Rows are positional: the production ones are matched to the hard-coded `ProductionSpecializationSubtypes` enum (military training, emergency units, naval, wonder, spaceship; `CvCitySpecializationAI.h` 13-21) **by their order among production rows** (`GetWonderSubtype`, `CvCitySpecializationAI.cpp` 1080-1098); `IsWonder`, `IsDefault`, `MustBeCoastal`, `IsOperationUnitProvider` are flags the code searches for (1045-1077, 846-847; `CvCityStrategyAI.cpp` 770). The `Subtype` column is loaded (`kResults.GetInt("SubType")`, 52) and **never read**.
- `CitySpecialization_Flavors` are added to a city's flavors while it holds that specialisation (`CvCityStrategyAI.cpp` 495-505); `_TargetYields` are the yield levels the city is compared against (1575). Both lists are offered on a change to a role.

## 16.4 TacticalMoves (53) — rows **state 3**, `Priority` and `OperationsCanRecruit` **state 2**

Each row is the name of a coded routine: the AI caches 53 names (`CvTacticalAI.cpp` 259-ff) and dispatches by comparing with them (`AssignTacticalMove`, 1708-ff). `Priority` orders the moves each turn (`EstablishTacticalPriorities`, 1167-1192; a negative priority drops the move: the six `TACTICAL_POSTURE_*` rows are −1, handled by posture code instead). `DominanceZoneMove` (1608) and `OperationsCanRecruit` (`CvUnit.cpp` 4480) are flags of the routine. **`OffenseFlavorWeight` and `DefenseFlavorWeight` are loaded (59-60) and never read.** Barbarians use their own hard-coded priorities (`EstablishBarbarianPriorities`, 1196-ff). A new row is never dispatched; reordering priorities changes which routine claims a unit first within one turn.

## 16.5 The rest of the group: no new rows

| Table | What the code does | Reason |
|---|---|---|
| **UnitAIInfos** (42) | `enum UnitAITypes` (`CvEnums.h` 1517-1560) | roles are code; a unit's roles are already offered (`Unit_AITypes`, `Units.DefaultUnitAI`) |
| **MultiUnitFormations** (20) | `enum MultiunitFormationTypes` "Make sure that this is in synch with" the XML (`CvEnums.h` 2207-2231); operations pick formations by enum (`CvAIOperation.cpp` 2164-2288) | a new formation is never chosen; the twenty can be changed |
| **MultiUnitFormation_SlotEntries** (132) | the unit roles that fill each army (`CvMultiUnitFormationInfo::CacheResults`, `CvInfos.cpp` 1552-1588; read by `CvArmyAI.cpp` 463, `CvTacticalAI.cpp` 4097-4203, `CvMilitaryAI.cpp` 4831-4909) | changing a slot changes army make-up and whether an operation can form at all (a required slot no unit fills stops the operation), which disables attacks silently: offered, with a warning |
| **MultiUnitPositions** (4) | positions inside a formation, compared in `CvArmyAI.cpp` 463 and `MoveWithFormation` | names for coded positions |
| **EmphasizeInfos** (5), **EmphasizeInfo_Yields** (2) | loaded (`CvEmphasisClasses.cpp` 40) and set only by the legacy `TASK_SET_EMPHASIZE` (`CvCity::doTask`, `CvCity.cpp` 1810); **nothing reads the emphasis** (its getters have no caller outside their own class) | never read; city focus in BNW is a different, coded system |
| **CivilianAttackPriorities** (4) | `CIVILIAN_ATTACK_PRIORITY_HIGH` / `_HIGH_EARLY_GAME_ONLY` compared in `CvTacticalAI.cpp` 10593-10597 | names for coded levels; the unit column is the box |
| **SpecialUnits** (4), **SpecialUnit_CarrierUnitAI** (4), **SpecialUnit_ProductionTraits** (0) | cargo kinds (fighter, people, missile, stealth). `CityLoad` lets that kind rebase into cities (`CvUnit::canLoad`, 3595-3608); `Valid` makes the kind trainable from the start (`CvGame.cpp` 358-368); **`SpecialUnit_CarrierUnitAI` is loaded (`CvInfos.cpp` CvSpecialUnitInfo) and never read**; `_ProductionTraits` is a production % by trait (`CvPlayer.cpp` 7876-7882), empty in base | the four can be changed; units pick a kind with "Looks like". A new cargo kind would load and the cargo check is generic (`CvUnit::cargoSpaceAvailable` 12500-12507), but the AI's carrier handling keys on unit AI roles, not on this table (not traced to the end) |
| **SpecialistFlavors** (0) | loaded into `CvSpecialistInfo` (`CvInfos.cpp` 817); `getFlavorValue` of a specialist has **no caller** | never read |

Diplomacy: there is no further diplomacy AI table. How a leader treats others is `Leaders` columns and the two approach-bias lists (already offered), the numbers are `Defines` (already offered as global rules), and what a leader says is `Diplomacy_Responses` (`diplomacy-lines.md`).

## 16.6 What a mod can change about how computer players play

1. **Per leader:** flavors and approach biases.
2. **"Every computer player leans more toward X".** An economic strategy whose name the code does not know is always on (16.1), so one row `ECONOMICAISTRATEGY_<MOD>_<NAME>` with `NoMinorCivs` 1 and an `AIEconomicStrategy_Player_Flavors` (+ optional `_City_Flavors`) list is a **game-wide flavor nudge** for every major civilization (humans too, where it only touches advisors). It can start with a technology (`TechPrereq`) and stop with one (`TechObsolete`), which needs `CheckTriggerTurnCount` 1 so the strategy is tested again. Values are added to the leaders' 0-20 scale, so ±3 is already strong; the total is floored only at −1000; city-states are kept out with `NoMinorCivs`.
3. **"How strongly personality pulls each computer player toward each victory"** (`AIGrandStrategy_Flavors`) and **"what they lean toward while going for a victory"** (`AIGrandStrategy_FlavorMods`): four rows (culture, diplomatic, science, domination).
4. **What a base strategy does while it is on** (`…_Player_Flavors`, `…_City_Flavors`, `AICityStrategy_Flavors` of the 109 base strategies), each with a sentence naming its trigger ("while this player is losing money", "while at war", "while a city is small").
5. **Thresholds, timing, tactics, armies and city roles** mean something different in each row; what 5CAM offers of them is in the last part of this page.

## Left out of 5CAM

One section per table: the game's reason for each one 5CAM leaves out (state 3; `LEFT_OUT` in `tests/db-coverage.test.ts` cites them), and for the others what is offered.

**Settings left out of the changes** (the changes' hidden settings cite this section):

- Yields: `AIWeightPercent` (loaded at `CvInfos.cpp` 5137, 5157 and never asked for by code or screen); `IconString` (the symbol in text: the game's own texts write `[ICON_FOOD]` and the like themselves, so a new symbol here would show only where a screen reads the column, the tech tree and encyclopedia, and a new symbol is a font icon, which a change does not take in).
- Missions and Automates (their keys and button picture are offered): Missions `Time` (read only for the surrender action, `CvUnitCombat.cpp` 2458, which has no button); Missions `Waypoint`, `Target`, `Build`, `EntityEventType` (no getter caller in the DLL; the engine's drawing of the move, art); Automates `Automate`, `Command` (which of the two coded automations the button runs, `AutomateTypes`, `CvEnums.h` 1592-1603).
- Worlds: `NumNaturalWonders` (only `CvMap::DoPlaceNaturalWonders`, which no base map script calls; BNW places 2-7 by its own table, `AssignStartingPlots.lua` 6058-6067), `UnitNameModifier`, `NumFreeBuildingResources`, `TerrainGrainChange`, `AdvancedStartPointsMod` (never read); the icon columns.
- TurnTimers: `Description` (no screen shows it; multiplayer setup has its own tick box and time, `MPGameOptions.lua` 872-885), `FirstTurnMultiplier` (getter with no caller, `CvInfos.cpp` 3576).
- FakeFeatures: every column but its name and page text (only `CivilopediaScreen.lua` 1175, 4373 reads the table; lakes and rivers in play are not features), and the icon columns.

## Domains

Never offered (state 3). The five domains are the hard-coded enum `DomainTypes` (`CvEnums.h` 1484-1495), validated by name at load (`CvDllDatabaseUtility.cpp` 651) and looped 41 times to `NUM_DOMAIN_TYPES`; a new domain is loaded and never used. The table holds only names. Units, promotions and buildings already pick a domain.

## Flavors

**Offered** as a new kind, "Goal for computer players" (`other-settings.md`, "Flavors"). The game looks flavors up by name in 167 places (war, expansion, settling, grand strategy, specialisation), so its 38 rows are never renamed or deleted. A new flavor links a leader's value to the items carrying it. Flavor values are offered on items, leaders and city-states.

## Regions

Never offered (state 3). The game's code never reads it; the map script's region kinds are the numbers 1-8 hard-coded in `AssignStartingPlots.lua` (1969-ff, 2236-2295), and the table only translates the names used by the start-bias lists (`MapmakerUtilities.lua` 490-525). A new region is never assigned to any part of the map. Start bias is offered on the civilization.

## ResourceClasses

Never offered (state 3). The game's code never reads `UniqueRange`, and tests only `RESOURCECLASS_BONUS` by name, for ancient ruins (`CvPlayer.cpp` 5648, 6106). `UniqueRange` has one reader, `WorldBuilderRandomItems.lua` 81-104, which runs when a ready-made map places its resources at random (`resource-placement.md`) and in the Scramble for Africa scenario (`DLC/Expansion2/Scenarios/ScrambleAfricaScenario/PostProcessAfrica.lua` 7). Whether a resource is strategic or a luxury comes from the resource itself. The table has no words a screen shows (`ID`, `Type`, `UniqueRange`).

## CitySizes

Never offered (state 3). The game's code does not load it: a city's size class is the hard-coded enum `CitySizeTypes` (small, medium, large) computed as population ÷ 7 (`CvCity.cpp` 6443-6447) and handed to the game engine for the city's 3D size.

## MovementRates

Offered. The game reads the selected movement style through `Units.MoveRate` and passes timing to the engine (`CvUnitClasses.cpp` 377–411, `CvUnitEntry::GetMoveRate`). Select **Unit movement animation**, then the style and distance. This changes how units move on screen. Movement points stay the same.

The 144 choices combine the twelve non-test styles with distances of one to twelve tiles. The editor uses `Type__NumHexes` as its stable key. The SQL checks both columns separately. The game export's trailing f on CurveRoll is removed for numeric editing. The visible effect of each timing value has not been tried in a game.

## InvisibleInfos

Never offered (state 3). The game sizes its visibility arrays for exactly one kind of invisibility (`#define NUM_INVISIBLE_TYPES 1`, `CvPlot.h` 43, 785); a second row is out of range of those arrays. The submarine kind is used through promotions.

## Attitudes

Never offered (state 3). Neither the game's code nor any screen script reads it (no `Attitudes`, `ATTITUDE_` or `AttitudeTypes` in the DLL; no `GameInfo.Attitudes` in the game's Lua). A leftover from Civilization IV.

## Trades

Never offered (state 3). Neither the game's code nor any screen script reads it; trade deals use the hard-coded `TradeableItems` list (`CvDealClasses.h` 15-ff). A leftover.

## DenialInfos

Never offered (state 3). Empty, and never read by the game's code or screens.

## MemoryInfos

Never offered (state 3). Empty, and never read; what computer leaders remember is coded per situation in the diplomacy AI and timed by global rules (`IC_MEMORY_TURN_EXPIRATION`).

## MajorCivApproachTypes

Never offered (state 3). The seven approaches are the hard-coded enum in `CvDiplomacyAIEnums.h` 28-41; the diplomacy AI copies exactly that many leader biases (`CvDiplomacyAI.cpp` 1827-1830). A new approach is loaded and never used. A leader's biases are offered on the leader.

## MinorCivApproachTypes

Never offered (state 3). The five approaches to city-states are the hard-coded enum in `CvDiplomacyAIEnums.h` 43-54, and the diplomacy AI copies exactly that many leader biases (`CvDiplomacyAI.cpp` 1833-1836); a new one is never used. A leader's biases are offered on the leader.

## Missions

**Offered** (change area "A unit's action button, like Fortify": the 30 buttons the unit panel draws that have words, `Visible` 1). The button's name (`Description`, the action's `TextKey`), its help (`Help`) and its "cannot now" words (`DisabledHelp`, `UnitPanel.lua` 1523-1531) are game text the unit panel shows; `Visible` (whether the panel draws it, `UnitPanel.lua` 229, `CvInfos.cpp` 1196), `OrderPriority` (button order, `CvDllDatabaseUtility.cpp` 875-950) and `Sound` (`CvUnitMission.cpp` 236) are boxes. Never new rows: each mission the game uses is looked up by name (`CvTypes.cpp` 225-256) and carried out by code; any mission the code does not know can never start (`CvUnitMission::CanStartMission` ends in `return false`, `CvUnitMission.cpp` 844-1230). Keys, drawing and icons: see the list at the top of this part.

## Automates

**Offered** (change area "A unit's automation button, like Explore"): its name, help, "cannot now" words, whether the panel draws it and its place. Never new rows: automation kinds are the hard-coded enum `AutomateTypes` ("Do not add any more", `CvEnums.h` 1592-1603).

## ApplicationInfo

Never offered (state 3). Written by the game engine (its build number); no game file or script a mod writes uses it.

## ScannedFiles

Never offered (state 3). Written by the game engine: the list of game files its database cache was built from, with their dates. A mod row would confuse the cache.

## DownloadableContent

Never offered (state 3). Written by the game engine: the installed downloads; only the multiplayer screen lists it (`MPGameOptions.lua` 1151).

## PostDefines

**Offered** (change area "Game defaults"; the trace is `keyboard-shortcuts-and-post-defines.md`, Part 2). Each row points a hard-coded rule at a row of the game, resolved after every mod has loaded (`CvDllDatabaseUtility.cpp` 192-234, `select ROWID from <Table> where Type = '<Key>'`, then `INSERT OR REPLACE INTO Defines`; called from `CvGlobals.cpp` 1977, cached at 5497-5547), so a mod re-points one with `UPDATE PostDefines SET "Key" = … WHERE Name = …`. A change is keyed by `Name`; its one box is `Key`, whose choices are the rows of the row's `Table`, the game's and this mod's new ones (a new difficulty level for `AI_HANDICAP`, `MINOR_CIV_HANDICAP` or `BARBARIAN_HANDICAP`, `CvGame.cpp` 639-673). `Table` is not offered. Seven rows are left out because nothing reads them: `STANDARD_CLIMATE`, `_SEALEVEL`, `_TURNTIMER`, `_CALENDAR` (`CvPreGame.cpp` 1927-1932 hard-codes them), `STANDARD_WORLD_SIZE`, `STANDARD_HANDICAP_QUICK` and `MANHATTAN_PROJECT` (loaded at `CvGlobals.cpp` 5524, 5520, 5516; their getters, `CvGlobals.h` 6930, 6914, 6898, have no caller, the engine is not handed them, and no Lua reads them). The global rules refuse every row and point here.

## SeaLevels

Never offered (state 3). No setup screen picks a sea level and every new game uses the middle one (`CvPreGame.cpp` 1928); `SeaLevelChange` is read only by helper scripts no base map script includes. The map scripts' own "Sea level" option decides.

## Climates

Never offered (state 3). No setup screen picks a climate, every new game uses the first (`CvPreGame.cpp` 1927), and none of its columns is read by the game's code or by a base map script (`FeatureGenerator.lua` 268 fetches the row and ignores it). The map scripts' own temperature and rainfall options decide.

## Calendars

Never offered (state 3). The calendars are the hard-coded enum `CalendarTypes` (`CvEnums.h` 1471-1482) and every new game uses the default one (`CvPreGame.cpp` 1932); a new calendar would show no date. How fast years pass is the game speed's turn list, which 5CAM offers.

## Months

**Offered** (change area "Month names in dates"): each month's name, game text the date shows once a turn is shorter than a year (`CvGameTextMgr::setDateStr`, `CvGameTextMgr.cpp` 74-100, the usual calendar). Never new or fewer rows: the number of rows is the number of months in a year (`CvGameCoreUtils.cpp` 889-911), so adding or deleting one changes every date and the game year, which the Maya calendar uses.

## Seasons

Never offered (state 3). Used only by the seasons calendar, which no normal game uses (`CvGameTextMgr.cpp` 112-127).

## MultiplayerOptions

Never offered (state 3). Multiplayer lobby settings, matched to the hard-coded enum `MultiplayerOptionTypes` (`CvEnums.h` 1104-1114); not mod content.

## PlayerOptions

Never offered (state 3), **engine use not traced**. Each player's own interface preferences: the options menu sets them from the player's saved settings through `OptionsManager` (`UI/Options/OptionsMenu.lua` 646-666), and the game's code reads their names (`CvGame.cpp` 5548, 9138). But each row, its `Default` included, is handed to the engine (`CvDllGameContext::GetPlayerOptionInfo`, `CvDllContext.cpp` 478-482), whose use of it is not in the sources read: whether a mod's `Default` sets a new player's first preference is not known (game test G315), so it is not offered.

## TurnTimers

**Offered, not tried in a game** (change area "Turn timer in multiplayer (not yet confirmed in a game)"). `CvPreGame.cpp` 1931 resets the timer to 4, `TURNTIMER_FAST`, but that sets only the type: the numbers are read through `turnTimerInfo()` (3122), which has no lazy load and is filled by `setTurnTimer` (975-982), which the engine calls (not in the sources read). So which row a game uses is not known; G311 would show it: it gives each row its own time to find it. Assuming row 4: with the turn timer ticked and no time typed at setup (`MPGameOptions.lua` 872-885, `PreGame.GetPitbossTurnTime` 0), a turn lasts `BaseTime + CityResource × the most cities + UnitResource × the most units` seconds (`CvGame::getMaxTurnLen`, `CvGame.cpp` 4575-4617). 5CAM's mods can be multiplayer mods (`SupportsMultiplayer` in the `.modinfo`), so this is mod content. `FirstTurnMultiplier` is never read (its getter, `CvInfos.cpp` 3576, has no caller), and no screen reads the table's names; the other five rows are never used (no Lua sets a timer, and the engine's `CvDllPreGame::setTurnTimer`, 975-982, was not traced to a caller).

## MapScripts

Offered. Import the main Lua script under **Maps and media** and select **Map or map script**. 5CAM registers the script as a MapScript entry point. The game engine reads it and populates the catalogue. See [Maps in game setup](../../maps.md). Game check G412.

## MapScriptOptions

The engine reads the imported script's options. The setup screen reads the resulting rows (`AdvancedSetup.lua` 190). Import never executes the script.

## MapScriptOptionPossibleValues

The possible values for each option come from the script when the engine reads it.

## MapScriptRequiredDLC

The game handles required downloads declared by the script. The all-DLC export has no rows to compare against. What setup does with such a script when the download is missing is not known (G412).

## Maps

Offered. A standalone WorldBuilder map uses a Map entry point. A map with explicit sizes gets a Maps row with its name and description (`SelectMapType.lua` 161). Game check G413.

## Map_Folders

A ready-made map with explicit sizes can have a named setup folder (`SelectMapType.lua` 161). Maps sharing the same folder use one row.

## Map_Sizes

A ready-made map with several sizes uses a separate file for each size (`SelectMapSize.lua` 45–131). A row points to an imported file. The importer leaves the map terrain unchanged.

## FakeFeatures

**Offered** (change area "Encyclopedia page of lakes or rivers"): the page's name and its text, game text the encyclopedia shows (`CivilopediaScreen.lua` 1175-1180, 4373-4440). Its other columns are shown on the page at most and never read in play (lakes and rivers in play are not features; river and lake rules are global rules): see the list at the top of this part.

## AIGrandStrategies

Never offered as rows (state 3; a change to the four, state 2). The four victory plans are tested by name throughout the computer players' code (`CvGrandStrategyAI.cpp` 269-284 and elsewhere); a new plan can be chosen but has no victory behind it, so a computer player following it pursues no victory. The three lists of the four base plans are the offered part (change area "Victory plan of computer players").

## CitySpecializations

**Offered (state 2):** a change to the nine roles offers their two lists and two flags (`MustBeCoastal`, `IsOperationUnitProvider`); new roles are never offered. The production rows are matched to a hard-coded list of production roles by their order (`CvCitySpecializationAI.h` 13-21, `CvCitySpecializationAI.cpp` 1080-1098), `IsWonder` and `IsDefault` are found by a search for the first row with them (1045-1077), and `Subtype` is never read: those four are hidden with these reasons.

## CitySpecialization_Flavors

**Offered (state 2).** Added to a city's goals while the computer has given it the role (`CvCityStrategyAI.cpp` 479-510): a plain goal ("a science city leans toward science buildings") a mod maker can state.

## CitySpecialization_TargetYields

**Offered (state 2).** For a city with the role, the yield per best tile (hundredths) it is compared against (`CvCityStrategyAI.cpp` 1571-1578); below it, workers the computer guides favour improvements that raise that yield (`CvBuilderTaskingAI.cpp` 2150-2200), automated workers of a human player included (whose city's role comes from its citizen focus, 1515-1545).

## TacticalMoves

**Offered (state 2).** Each row names a coded routine (`CvTacticalAI.cpp` 259-300, dispatched 1708-ff); a new row is never carried out, so none is offered. `Priority` orders the routines each turn, highest first, and below 0 drops the move (1167-1192): offered, with a warning for the six attack plans and `TACTICAL_UNASSIGNED`, which are made inside `TACTICAL_OFFENSIVE_POSTURE_MOVES` per zone (1644-1674) and would run outside any zone with a place of their own. `OperationsCanRecruit` lets an army take a unit busy with the move (`CvUnit::canRecruitFromTacticalAI`, `CvUnit.cpp` 4475-4483): offered. `DominanceZoneMove` is structural (only the named zone moves match, 1608-1674), and `OffenseFlavorWeight`/`DefenseFlavorWeight` are loaded and never read (59-60): hidden.

## UnitAIInfos

Never offered (state 3). Unit roles are the hard-coded enum `UnitAITypes` (`CvEnums.h` 1517-1560); a unit's roles are offered on the unit.

## MultiUnitFormations

**Offered (state 2):** a change to the twenty armies offers `RequiresNavalUnitConsistency` (once the team can embark over ocean, ships that cannot enter ocean are not taken: `CvMilitaryAI.cpp` 4831, 4909; `CvAIOperation.cpp` 1672) and its places. Army kinds are the hard-coded enum `MultiunitFormationTypes`, which "must be in synch" with this table (`CvEnums.h` 2207-2231), so no new army is offered; `Description` and `Name` are read by nothing (`getFormationName` has no caller).

## MultiUnitFormation_SlotEntries

**Offered (state 2).** The unit roles that fill each army, first come first served (`CvMilitaryAI.cpp` 4820-4890): a place is filled by a unit whose `Unit_AITypes` hold its primary or secondary role. A needed place no unit can fill keeps the army from setting out; 5CAM warns when no unit of the game or the mod has either role. The table has no key (identical rows repeat), so 5CAM tells its rows apart by their place and writes an army's places again whole, in that order.

## MultiUnitPositions

Never offered (state 3). Positions inside an army, names compared by the army code (`CvArmyAI.cpp` 463).

## EmphasizeInfos

Never offered (state 3). Loaded and set only by an old city command; nothing in the game reads a city's emphasis (`CvEmphasisClasses.cpp`, `CvCity.cpp` 1810). City focus in Brave New World is a different, coded system.

## EmphasizeInfo_Yields

Never offered (state 3). Part of EmphasizeInfos, which nothing reads.

## CivilianAttackPriorities

Never offered (state 3). Three coded levels compared by name in the battle code (`CvTacticalAI.cpp` 10593-10597); a unit's level is its own column.

## SpecialUnits

**Offered (state 2):** `CityLoad` (a kind may be based in cities, `CvUnit::canLoad` 3595-3608) and `Valid` are offered. At game start every valid kind is made trainable (`CvGame.cpp` 358-368), and `CvPlayer::canTrain` refuses a unit of a kind that is not (6904-6910) until a project with `EveryoneSpecialUnit` is finished (`CvTeam.cpp` 4316-4318); the project column is offered with it. `Description` is shown nowhere.

## SpecialUnit_CarrierUnitAI

Never offered (state 3). Loaded and never read by the game's code (`CvSpecialUnitInfo` keeps it; nothing asks).

## SpecialUnit_ProductionTraits

**Offered (state 2).** A production percentage by unique ability for every unit of the kind (`CvPlayer.cpp` 7865-7885); empty in the game, offered as a list on a change to the kind.

## SpecialistFlavors

Never offered (state 3). Empty, loaded into the specialist (`CvInfos.cpp` 817) and never read.

## Easily missed

- An economic or military strategy whose name the code does not know is **always on** ("Never found it? Assume it is scenario-specific"); an unknown city strategy is always off.
- A strategy with `CheckTriggerTurnCount` 0 is never re-tested, so its `TechObsolete` cannot switch it off once it is on.
- `Yields.AIWeightPercent`, `TacticalMoves.OffenseFlavorWeight/DefenseFlavorWeight`, `CitySpecializations.Subtype`, `SpecialUnit_CarrierUnitAI`, `SpecialistFlavors`, all of `EmphasizeInfos`, `Attitudes`, `Trades` are loaded or exported but **never read**.
- `Worlds.NumNaturalWonders`, `UnitNameModifier`, `NumFreeBuildingResources`, `TerrainGrainChange`, `AdvancedStartPointsMod` and (with the base scripts) `TargetNumCities` have **no effect**; `BuildingClassPrereqModifier` and `MaxConscriptModifier` have none on base content.
- `Worlds` fractional percentages (7.5, 3.75, 2.5) are read as whole numbers.
- 12 of the 18 base map scripts set their own grid sizes, so `GridWidth/GridHeight` matter for only six.
- The `STANDARD_CLIMATE`, `STANDARD_SEALEVEL`, `STANDARD_TURNTIMER`, `STANDARD_CALENDAR` PostDefines are commented out in `CvPreGame`; no screen offers climate or sea level, and no base script reads their columns.
- The number of `Months` rows is the length of the game year.
- `CvGame::DoCacheMapScoreMod` reads Standard's grid only when Standard is missing.

---

# What 5CAM offers: fixed lists, map and setup

Changes to the game's own rows (never new rows):

| Change area | Table | Offered | Why never new rows |
|---|---|---|---|
| Yields everywhere, like Food on lakes | Yields | name; hills, lakes, a city's own tile, its citizens (offset and divisor), the floor of a city's tile, the two golden-age bonuses, natural wonders on mountains | the six yields are an enum (`CvGameCoreEnums.h` 11-23) |
| A unit's action button, like Fortify | Missions (30 rows) | name, help, "cannot now" words, shown or not, place, sound | each is coded (`CvUnitMission.cpp` 844-1230) |
| A unit's automation button, like Explore | Automates (2) | name, help, "cannot now" words, shown or not, place | `AutomateTypes` (`CvEnums.h` 1592-1603) |
| Map size, like Standard or Huge | Worlds | name, help, every column the code reads (15) | a seventh size breaks map generation (`AssignStartingPlots.lua` 6066-6067) |
| Game option at setup, like No Barbarians | GameOptions | name, help, shown at setup, ticked at start, single-player and multiplayer lists | an option is a name the code tests (`CvEnums.h` 1061-1102) |
| Turn timer in multiplayer | TurnTimers (`TURNTIMER_FAST`) | seconds a turn, per city, per unit | the game never picks a new one ("TurnTimers" above) |
| Month names in dates | Months | each month's name | the row count is the year's length (`CvGameCoreUtils.cpp` 889-911) |
| Encyclopedia page of lakes or rivers | FakeFeatures | page name and text | only the encyclopedia reads it |

**Where the numbers are read:** the yield arithmetic (`CvPlot.cpp` 6912-6925, 7337-7344, 7446-7448, 7482-7490), `GoldenAgeYieldMod` (`CvCity.cpp` 9232-9241), `FogTilesPerBarbarianCamp` 0 = no new camps (`CvBarbarians.cpp` 302-303, guarded), `ResearchPercent` (`CvTechClasses.cpp` 2043), the per-city policy and technology costs (`CvPolicyClasses.cpp` 2794, `CvTechClasses.cpp` 1437), unhappiness (`CvPlayer.cpp` 11182), `GameOptions.Visible`/`Default` in both setup screens (`AdvancedSetup.lua` 166-186, `MPGameOptions.lua` 1035-1060).

**More about them:**

- **`MountainChange` does nothing in the unmodified game:** a mountain tile yields only when it carries a natural wonder (`CvPlot.cpp` 6875-6882), and all 17 natural wonders of the game have `YieldNotAdditive` 1, so their own yield replaces the tile's, hills and mountain bonus included (6998-7005). It counts only for a natural wonder whose yields are changed to add to the land, which the feature change offers; so it is offered, with that said in its hint. **The one tiny exception**: `calculateBestNatureYield` (7050-7053) also asks for the yield with the feature ignored, so the mountain extra enters the game's estimates of a wonder's tile (the map's food total, `CvGame.cpp` 4861; the computer's worker plans, `CvBuilderTaskingAI.cpp` 1467), never what the tile makes.
- **`GameOptions.Default` is more than a tick at setup:** when a game option was never set (a game started without choosing options), `CvPreGame` looks up `Default` in the database and uses it (`CvPreGame.cpp` 975-994), and `SyncGameOptionsWithEnumList` fills every option the code tests that way when a game starts (`CvPreGame.cpp` 899-953). So `Default` 1 can turn a hidden option on.
- **`MaxActiveReligions` 0 would stop the game:** the computer divides by it when choosing pantheon beliefs (`CvReligionClasses.cpp` 5401); the box takes at least 1. It also caps pantheons once a religion is enhanced (594-603).
- **The 48 `PostDefines` names on the Game rules page:** the game overwrites each after every mod has loaded (`CvDllDatabaseUtility.cpp` 196-234, `INSERT OR REPLACE INTO Defines`), so a value set for one as a rule does nothing. The page leaves them out and validation refuses one set by hand; the `PostDefines` change area offers these rules by name.
- **Keys and button pictures:** the unit action and automation buttons offer their keys and a button picture with the pickers of the unit commands (`KEYS`, `BUTTON_PICTURES`, the same words as the unit commands). The project-wide clash report compares these keys with other actions.
- **`Resources.Unique` and `GameOptions.Default` are SQLite keywords:** `sqlColumn` quotes such a column, since an unquoted one stops its SQL file.
- **`FeatureGrainChange`, `TargetNumCities`, `BuildingClassPrereqModifier`, `MaxConscriptModifier` and the grid are offered**, each with its limit said in its hint (the six base scripts that use the grid; ready-made maps only; a mod's building or policy only).
- **Missions' `DisabledHelp` is shown** (`UnitPanel.lua` 1523-1531), so it is offered; the unit panel builds its own explanation for a worker action (see G348).

The PostDefines area, movement animations and map files are described above.

**Game tests:** G300 to G315 (`docs/game-tests.md`).

## What 5CAM offers: how the computer plays

Nothing here was run in a game. Each strategy's test in one plain sentence, with the function it was read in, is in `src/core/schema/aiStrategies.ts` (`cite` on each of
the 109 rows): every base row has a named branch (economic 634-713, military 2491-2540, city 1186-1274).

**How they work:**
- An unknown economic or military name is on: `else { bStrategyShouldBeActive = true; }` under "Never found it? Assume it
  is scenario-specific" (`CvEconomicAI.cpp` 715-719, `CvMilitaryAI.cpp` 2542-2546); a Lua `…StrategyCanActivate`
  listener can still veto it (721-740, 2548-2567). City strategies have no such `else` (`bStrategyShouldBeActive`
  starts false, 1173), and `AICityStrategies.Type` is `unique` in the game's schema (`CIV5AICityStrategies.xml` line
  12), so a second row reusing a known city name cannot be added: **no city-strategy leaning**, cities lean through the
  leaning's city list (an economic or military strategy's city list goes to every city of the player, a city founded
  later included: `CvCityStrategyAI.cpp` 395-443).
- The trap: an active strategy is tested again only when `(turn − turn adopted) % CheckTriggerTurnCount == 0`
  (594-601; military 2457-2468), so with 0 it is never tested again and its `TechObsolete` never switches it off (that
  check, 619-623, runs only inside a test). **A leaning is written with `CheckTriggerTurnCount` 1**: tested every turn,
  the unknown name says "on", until the stop technology is known; then it goes off and stays off (a start test fails on
  the obsolete technology, 579-582). `MinimumNumTurnsExecuted` 1 and `WeightThreshold` 0 are written too.
- Player and city lists go to the same places for both tables (`ChangeFlavors`/`BroadcastFlavors`,
  `CvFlavorManager.cpp` 307-341, 482-497): player-level to technologies, policies and the wonder chooser (recipients
  hooked for human and computer slots, not barbarians, `CvPlayer.cpp` 1155-1165), city-level to each city's strategy AI
  (`CvCity.cpp` 962-966). The player total is clamped to −1000…1000.
- Who runs them: economic and military strategies for every non-barbarian player, humans included
  (`CvPlayer.cpp` 4136-4144, `CvMilitaryAI.cpp` 481); city strategies in every city of every player, puppets and
  city-states included (`CvCity.cpp` 1475). `OnlyMinorCivs` exists only in the military table (2421-2423), so **a
  leaning for city-states only is written as a military strategy**.
- A new grand strategy pursues no victory (the four names are tested in `CvGrandStrategyAI.cpp` 269-284 and in every
  victory-specific part of the AI): never offered.

**Numbers and columns:**
- The game's strategy lists run from −300 to +500 (`AICityStrategy_Flavors`
  −300…350, `AIEconomicStrategy_City_Flavors` −250…500; at war +15 Offense, a happiness crisis +250 Happiness); leaders'
  own goals run 0 to 12 (`Leader_Flavors`), each moved ±2 at random and kept in 0…20 (`CvFlavorManager.cpp` 445-462).
- `AIGrandStrategy_Yields`: only Food, Gold and Science weigh their roles directly (`CvCitySpecializationAI.cpp`
  488-490); Production goes to army cities only for a plan whose pull has an Offense goal, else to spaceship cities only
  with a Spaceship goal (608-616); Culture and Faith are never read.
- `WeightThreshold` is read by only 18 of the 109 tests (economic 11, military 2, city 5), and the personality list by
  10 (`src/core/validate/computerPlayerRules.ts` `PERSONALITY_READ`; two game rows, Need Recon and Need Recon Sea, have
  personality rows their tests never read). Three economic tests divide by it: "Needs happiness" (3187-3188) and the
  two naval-city tests (3251-3254, 3297-3300, with the personality list added): 0 divides by zero. Refused.

**Easily missed (said in the strategy sentences where it matters):** "Losing money" reads only the last turn's
income, not an average (`CvTreasury.cpp` 842); "Clearing out barbarians" tests `!GetStateAllWars() ==
STATE_ALL_WARS_WINNING` (`CvMilitaryAI.cpp` 4494), so it is off only while wars go neither well nor badly; "Started on an
island" divides revealed land by coastal tiles; the "international" trade-route city strategies count domestic food and
production routes too; Need Recon's and Need Recon Sea's personality rows are never read.

**Offered:** a new kind "What every computer player leans toward" (`aiLeaning`, `generate/aiLeaning.ts`); change
areas for economic, military and city strategies (lists, timing, trigger number, advice; the test in words at the top),
victory plans, city roles, battle moves, armies and kinds of carried unit; a project's "Lets everyone build"
(`EveryoneSpecialUnit`). Left out with reasons: `UnitAIInfos`, `MultiUnitPositions`, `EmphasizeInfos`,
`EmphasizeInfo_Yields`, `CivilianAttackPriorities`, `SpecialUnit_CarrierUnitAI`, `SpecialistFlavors`.

Game tests: G380 to G399 (`docs/game-tests.md`).
