# How unmodified BNW reads MinorCivilizations, MinorCivilization_CityNames, MinorCivilization_Flavors, MinorCivTraits and MinorCivTraits_Status

## Sources used (read this first)

- **DLL:** the game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer.
  `BASE/` stands for its folder `CvGameCoreDLL_Expansion2/`. Line numbers are of that version. Two headers come from `CvGameCoreDLLUtil/include/` of the same code: `CvEnums.h` (the `MinorCivTraitTypes` enum) and `CvDLLUtilDefines.h` (player-slot limits).
- **Game UI and map scripts** (read only, from the installed game; the Brave New World copy under `Assets/DLC/Expansion2/` wins over `Assets/`): `UI/InGame/Popups/CityStateDiploPopup.lua`, `CityStateGreetingPopup.lua`, `DiploRelationships.lua`, `UI/InGame/CityStateStatusHelper.lua`, `DiploList.lua`, `CityBannerManager.lua`, `UI/Civilopedia/CivilopediaScreen.lua`, `Gameplay/Lua/AssignStartingPlots.lua`, `Gameplay/XML/Civilizations/CIV5MinorCivilizations.xml`, `Gameplay/XML/GameInfo/CIV5Worlds.xml`. BNW ships no front-end setup screens of its own (`DLC/Expansion2/UI/FrontEnd/` has only `LoadScreen.xml`), so the setup screens read are the base `Assets/UI/FrontEnd/GameSetup/AdvancedSetup.lua`, `SelectMapType.lua` and `Assets/UI/FrontEnd/Multiplayer/GameSetup/MPGameOptions.lua`.
- **Base rows:** `docs/reference/civ5db/` (`MinorCivilizations.csv`, `MinorCivilization_CityNames.csv`, `MinorCivilization_Flavors.csv`, `MinorCivTraits.csv`, `MinorCivTraits_Status.csv`, `PlayerColors.csv`, `Resources.csv`, `Worlds.csv`, `Defines.csv`, `PostDefines.csv`).
- **Scope:** "Read" = traced in the code; nothing here was run in a game. Some decisions are made by the **game executable**, which is not in any source: above all, *which* city-states are picked for a game. Where an answer lies there it says **exe, not in the sources read**.

## The base rows (BNW, all DLC)

**MinorCivilizations: 58 rows, IDs 1 to 58. There is no ID 0.** The vanilla XML gave Warsaw `<ID>0</ID>`; the BNW file (`DLC/Expansion2/Gameplay/XML/Civilizations/CIV5MinorCivilizations.xml`) redefines the table with no explicit IDs, so the autoincrement starts at 1. The DLL's info vector therefore has a NULL at index 0 (`PrefetchCollection` orders by ID and leaves gaps empty).

| Column | Base values |
|---|---|
| `Type` | `MINOR_CIV_<NAME>` (Bratislava … Wellington) |
| `Description`, `ShortDescription` | the same key on every row, `TXT_KEY_CITYSTATE_<NAME>` |
| `Adjective` | `TXT_KEY_CITYSTATE_<NAME>_ADJ` |
| `Civilopedia` | `TXT_KEY_CIV5_<NAME>_TEXT` |
| `ArtDefineTag` | `ART_DEF_CIVILIZATION_MINOR` on **every** row |
| `DefaultPlayerColor` | one of 16 `PLAYERCOLOR_MINOR_*` rows, **shared** (e.g. 5 rows use `_CYAN`). `PLAYERCOLOR_MINOR_GOLDENROD` and `_DARK_LEMON` exist in `PlayerColors` but no base row uses them. Every `PLAYERCOLOR_MINOR_*` has primary colour `COLOR_PLAYER_MINOR_ICON`; only the secondary differs. |
| `ArtStyleType` / `ArtStyleSuffix` / `ArtStylePrefix` | sets: `EUROPEAN/_EURO/EUROPEAN`, `GRECO_ROMAN/_MED/MEDITERRANEAN`, `ASIAN/_ASIA/ASIAN`, `SOUTH_AMERICA/_AMER/AMERICAN`, `MIDDLE_EAST/_AFRI/AFRICAN`, plus mixed ones (`MIDDLE_EAST/_ASIA/ASIAN` for Ormus, Jerusalem, Yerevan; `GRECO_ROMAN/_EURO/EUROPEAN` for Vatican City; `ASIAN/_AFRI/AFRICAN` for Zanzibar). In the game XML the prefix has a **trailing space** (`EUROPEAN `); the CSV export trimmed it. |
| `MinorCivTrait` | Cultured 14, Maritime 14, Mercantile 14, Militaristic 8, Religious 8 |

- **MinorCivilization_CityNames:** exactly **one row per city-state**, and it is the city-state's own `Description` key.
- **MinorCivilization_Flavors:** 271 rows, a fixed set per trait. Every row has `FLAVOR_EXPANSION 0`, `FLAVOR_NUKE 0`, `FLAVOR_WONDER 0`; then Cultured `CULTURE 10`; Militaristic `OFFENSE 7, DEFENSE 7, CITY_DEFENSE 7, MILITARY_TRAINING 7`; Maritime `NAVAL 8, GROWTH 8`; Mercantile `GOLD 10`; Religious `RELIGION 10`. One exception: Bratislava (Cultured) also has `CITY_DEFENSE 5`.
- **MinorCivTraits:** 5 rows, **IDs 0-4 in enum order**: 0 `MINOR_TRAIT_CULTURED`, 1 `_MILITARISTIC`, 2 `_MARITIME`, 3 `_MERCANTILE`, 4 `_RELIGIOUS`; each with `Description` `TXT_KEY_MINOR_TRAIT_<X>`, `TraitIcon` `CityState<X>.dds`, `TraitTitleIcon` `CityStatePopupTop<n>00.dds`, `BackgroundImage` `citystatebackground<x>.dds`.
- **MinorCivTraits_Status:** 6 rows, **no ID column**: `MINOR_FRIENDSHIP_STATUS_ALLIES / FRIENDS / NEUTRAL / AFRAID / ANGRY / WAR`, each with a `StatusIcon`, either a `PositiveStatusMeter` (allies, friends, neutral) or a `NegativeStatusMeter` (afraid, angry, war), and a `StatusMeterIconAtlasIndex`.
- **No other table names a specific city-state.** `grep MINOR_CIV_<name>` over all civ5db CSVs hits only these tables; `MINOR_TRAIT_*` appears only in `MinorCivilizations` and `MinorCivTraits`. Related but out of scope here: `MinorCivApproachTypes` and `Leader_MinorCivApproachBiases` (how **major** AIs treat city-states), `PostDefines` `MINOR_CIVILIZATION` → `CIVILIZATION_MINOR`, `MINOR_CIV_HANDICAP` → `HANDICAP_PRINCE`.

---

# Part 0. How a city-state gets into a game

## Loading
- `PrefetchCollection(GC.getMinorCivInfo(), "MinorCivilizations")` (`CvDllDatabaseUtility.cpp` 361; rows `ID > -1 ORDER BY ID`, 119). `CvMinorCivInfo::CacheResults` (`CvMinorCivAI.cpp` 9915-9974) reads `ShortDescription`, `Adjective`, `ArtDefineTag`, `DefaultPlayerColor`, `ArtStyleType`, `ArtStylePrefix`, `ArtStyleSuffix`, `MinorCivTrait`, then the flavors (9950) and the city names (9953-9971). `CvBaseInfo` reads `Type`, `Description`, `Civilopedia` (`CvInfos.cpp` 47-76).
- **`MinorCivTraits` and `MinorCivTraits_Status` are never loaded by the DLL.** The DLL only learns trait *IDs*: before any table is cached, every table that has both an `ID` and a `Type` column has its Type→ID pairs put in the global type map (`CvDllDatabaseUtility.cpp` 128-160). `MinorCivTrait` is turned into a number with that map (`GC.getInfoTypeForString`, 9945-9946), and the number is compared with the **hard-coded enum** `MinorCivTraitTypes` (`CvEnums.h` 2561-2572: `CULTURED 0, MILITARISTIC 1, MARITIME 2, MERCANTILE 3, RELIGIOUS 4`). `MinorCivTraits_Status` has no ID column, so the DLL does not even see its types; it is read only by the UI Lua.
- **No row count is fixed in the DLL.** `GetNumPlayableMinorCivs` (`CvGlobals.cpp` 2600-2614) counts every non-NULL row. The class declares `m_bPlayable`, `m_bAIPlayable` and `m_iNumLeaders` (`CvMinorCivAI.h`, class `CvMinorCivInfo`) but **nothing reads or sets them, and the table has no such columns**: every row is a candidate.
- Saves store each slot's city-state **by type name** (`CvPreGame.cpp` 1827, 3203; `ReadTypeArrayDBLookup`), so adding rows does not shift saved games. (Mods are fixed per save anyway.)

## How many
- `Worlds.DefaultMinorCivs` (BNW `CIV5Worlds.xml`): Duel 4, Tiny 8, Small 12, Standard 16, Large 20, Huge 24. The setup screens set it when the map size changes (`SelectMapType.lua` 63, 75, 109; `AdvancedSetup.lua` 672, 932); a map script's `DefaultCityStates` or a WorldBuilder map's own count overrides it (`AdvancedSetup.lua` 928-954).
- Advanced Setup has **one slider and no list**: `maxMinorCivs = math.min(41, #GameInfo.MinorCivilizations)` (`AdvancedSetup.lua` 1085-1100). The player cannot choose *which* city-states, only how many. (The multiplayer slider uses the row count without the 41 cap, `MPGameOptions.lua` 298, 828; the DLL ignores slots above 41.)
- Hard limit **41 per game**: city-states occupy player slots 22 to 62 (`MAX_MAJOR_CIVS` 22, `MAX_CIV_PLAYERS` 63, `MAX_MINOR_CIVS` = 41, `CvDLLUtilDefines.h` 19-30). `CvGame::InitPlayers` fills slots `MAX_MAJOR_CIVS` … `MAX_MAJOR_CIVS + numMinorCivs - 1` (`CvGame.cpp` 621-678). `AssignStartingPlots.lua` sizes its city-state tables to 41 (229-240).

## Which ones
- The DLL **does not choose**. It receives the choice through `CvDllPreGame::setMinorCivType` (`CvDllPreGame.cpp` 850-853), called by the **exe** (not in the sources read). The only DLL caller is the WorldBuilder map loader, which matches a saved map's city-state by `Type` string (`CvWorldBuilderMapLoader.cpp` 390-411).
- `InitPlayers` then, for each city-state slot, sets civilization `CIVILIZATION_MINOR`, leader `BARBARIAN_LEADER`, handicap `MINOR_CIV_HANDICAP`, and **player colour = the row's `DefaultPlayerColor`** (`CvGame.cpp` 664-675). It dereferences the row without a NULL check (667, 674).
- Not known, as the pick is in the exe: most likely it picks at random from all rows, so a mod's new rows join the pool. If so, with 58 base rows and 16 slots on a Standard map, a single new city-state appears in roughly a quarter of games; **a table mod cannot force one to appear** (except by deleting others, which 5CAM does not do).

## Placement
- **The BNW map scripts ignore which city-state is which.** `AssignStartingPlots.lua` (BNW copy) only counts city-states (`iNumCityStates`, 1481), assigns them to regions, uninhabited lands, shared-luxury and low-fertility regions (6150-6370), and **discards** the ones it cannot fit ("BYE BYE", 6761-6816). It never reads the type or trait.
- The DLL has its own placer, `CvStartPositioner`, which halves a non-coastal site's value for **Maritime** city-states (`CvStartPositioner.cpp` 636-645). It is used only when the map script does not place starts itself (`CvGame::assignStartingPlots`, `CvGame.cpp` 1400-ff, whose only caller is `setInitialItems` for WorldBuilder map scripts, 697-698). Every standard BNW map script places starts with `AssignStartingPlots.lua`, so in normal games **the trait does not affect placement**.

## Game start for each city-state
- `CvGame` calls `DoPickInitialItems` for every alive city-state (`CvGame.cpp` 750): **personality** (`DoPickPersonality`, random) and **unique unit** (`DoPickUniqueUnit`, Militaristic only). See Parts 6 and 7.
- Its first city gets its name from `MinorCivilization_CityNames` (Part 2) and, if Mercantile, a special luxury (Part 7).

---

# Part 1. MinorCivilizations columns

### C1. ID
1. **Read:** index of the info vector; saves use the Type name, not the ID.
2. **Base:** 1-58; **0 is empty** (see above).
3. **Kind:** let the database assign it (a mod row gets 59+).
4. **Trap:** never write an ID. A row at an occupied ID fails; renumbering a base row breaks nothing in saves but nothing gains from it either.

### C2. Type
1. **Read:** `CvBaseInfo`; `CvPlayer::getCivilizationTypeKey`/`getLeaderTypeKey` return it for a city-state (`CvPlayer.cpp` 3957-3975); AI logs; WorldBuilder maps match by it; saves store it.
2. **Hard-coded names:** **none.** No `MINOR_CIV_<name>` string appears in the DLL, in the BNW UI Lua, in the map scripts, or in any other table. City-states are told apart only by row.
3. **Kind:** unique text. The `MINOR_CIV_` prefix is a convention; no code depends on it.
4. **Traps:** renaming a base Type breaks WorldBuilder/scenario maps that name it and the `MinorCivilization_*` child rows; a WorldBuilder map naming a missing type leaves the slot at `NO_MINORCIV`, after which `InitPlayers` reads a NULL row (`CvGame.cpp` 667-674; read, not tested: likely a crash).

### C3. Description
1. **Read:** `CvBaseInfo` (key and localized text). It is the city-state's **player name** (`CvPlayer::getName`, `getNameKey`, `getCivilizationDescription(Key)`, `CvPlayer.cpp` 3791-3801, 3820-3830, 3851-3861, 3869-3879) and the name in advisor and quest texts (`CvAdvisorCounsel.cpp` 1390-1542). Civilopedia article title and list entry (`CivilopediaScreen.lua` 1095, 4175).
2. **Not** the city's name: that comes from `MinorCivilization_CityNames` (Part 2). Base rows use one key for both, so they agree.
3. **Trap:** a missing Language row shows the raw key. Changing the name here without changing the city-name row leaves the capital under the old name.

### C4. Civilopedia
1. **Read:** `CvBaseInfo`, unused by the DLL. UI: the "history" block of the city-state's Civilopedia article (`CivilopediaScreen.lua` 4188-4189, only if set). There is no portrait.
2. **Safe:** text only; may be empty.

### C5. ShortDescription
1. **Read:** `setShortDescriptionKey` (9923-9924); `getCivilizationShortDescription(Key)` for city-states (`CvPlayer.cpp` 3887-3915). UI: the **title** of the city-state screens (`CityStateDiploPopup.lua` 181, `CityStateGreetingPopup.lua` 32, upper-cased).
2. **Trap:** must have a Language row; base = same key as Description.

### C6. Adjective
1. **Read:** `setAdjectiveKey` (9926-9927); `getCivilizationAdjective(Key)` for city-states (`CvPlayer.cpp` 3923-3949), used in generated texts ("Genevan …").
2. **Trap:** missing Language row shows the key. Text only otherwise.

### C7. ArtDefineTag
1. **Read:** stored (9929-9930) and handed to the exe (`getArtDefineTag`); **no gameplay use in the DLL**.
2. **Base:** `ART_DEF_CIVILIZATION_MINOR` on every row. City-states have no civilization art of their own: their icon is `CIVILIZATION_MINOR`'s (`PortraitIndex` 22 of `CIV_ALPHA_ATLAS`) or the trait icon (Part 4).
3. **Rule:** always write `ART_DEF_CIVILIZATION_MINOR`. Anything else: exe, not in the sources read.

### C8. DefaultPlayerColor
1. **Read:** type map → `PlayerColors` ID (9933-9934); `InitPlayers` makes it the slot's colour (`CvGame.cpp` 674). Unlike major civs (de-duplicated at 584-616), **city-state colours are not de-duplicated**: two city-states with the same colour look alike, as in the base game.
2. **Effect:** banner, borders and icon colour (UI: `Player:GetPlayerColors`).
3. **Traps:** a misspelled or missing colour gives `NO_PLAYERCOLOR` (-1). `Player:GetPlayerColors` then raises a Lua error ("Could not find player color at row -1", `Lua/CvLuaPlayer.cpp` 6717-6727), which stops the city banner and diplomacy screens for that city-state. Require an existing `PLAYERCOLOR_MINOR_*` row. A major civ's colour also works technically but makes the city-state look like a civilization.
4. **Safe:** any of the 18 `PLAYERCOLOR_MINOR_*` rows (two unused in base: `GOLDENROD`, `DARK_LEMON`).

### C9-C11. ArtStyleType, ArtStyleSuffix, ArtStylePrefix
1. **Read:** stored (9936-9943) and handed to the exe (`CvDllMinorCivInfo.cpp` 97-115). **No gameplay use in the DLL.** The DLL's own `CvPlayer::getArtStyleType` uses the pre-game art style if the exe set one, else the civilization's (`CIVILIZATION_MINOR` → `ARTSTYLE_BARBARIAN`) (`CvPlayer.cpp` 4025-4035). Whether city-states show regional city art was not looked up.
2. **Kind:** an `ArtStyleTypes` type and two strings that go with it. The base sets are listed above; the prefix carries a trailing space in the game XML.
3. **Trap:** mixing parts of different sets, a misspelled style, or a dropped trailing space: effect is exe-side and unknown. 5CAM has one box for the region look, which writes the three columns copied exactly from a base row.

### C12. MinorCivTrait
1. **Read:** type map → `MinorCivTraits.ID` (9945-9946), read back through `CvMinorCivAI::GetTrait` (`CvMinorCivAI.cpp` 1933-1942) and `CvMinorCivInfo::GetMinorCivTrait`.
2. **Effect:** **all** of a city-state's type-specific behaviour, compared with the five enum values (Part 4).
3. **Kind:** `MinorCivTraits` type, `notnull` in the schema.
4. **Traps:**
   - **Misspelled or empty:** value -1. The DLL gives no bonuses at all (no `==` matches). The UI does `GameInfo.MinorCivTraits[trait].TraitIcon` (`CityBannerManager.lua` 511, `CityStateDiploPopup.lua` 189-202, `CityStateGreetingPopup.lua` 39-44, `DiploList.lua` 592-594, `DiploRelationships.lua` 420-421): indexing nil is a **Lua error** in the city banner and every city-state screen. The Civilopedia lists city-states under their trait, so it would not list this one at all (1083-1106).
   - **A new trait** (row ID 5+): see Part 4. A city-state with no bonuses and blank trait text.
5. **Safe:** any of the five base traits, on a new or a base city-state.

---

# Part 2. MinorCivilization_CityNames (MinorCivType, CityName)

1. **Read:** `select CityName from MinorCivilization_CityNames where MinorCivType = ?` (9953-9971), **not ordered** (SQLite returns insertion order in practice), kept as a list of keys.
2. **Effect:** `CvPlayer::getCivilizationCityName` (`CvPlayer.cpp` 2867-2929): for a city-state it walks the list **from the first entry** (random offset 0, only barbarians get a random start, 2878-2885) and takes the first name not already used by any city in the world and not the name of a destroyed city (`isCityNameValid(…, true)`, 2931-2967). So the **first row is the capital's name**. A city-state normally has one city (it cannot train settlers in practice), so later rows matter only for cities it gains later.
3. **Fallback** (`getNewCityName`, 2738-2834): if no entry is valid, the city-state **borrows a city name** from a random living major civ, then from any civilization in the database, finally `TXT_KEY_CITY`. No crash.
4. **Kind:** a Language key (the loader stores it as given and localizes it when used). A plain string also displays; 5CAM writes keys with Language rows.
5. **Traps:**
   - **No row:** the capital is named after some major civ's city (e.g. "Boston") — works, looks wrong.
   - **Name clash:** if a major civ already has a city of that name (many major-civ lists contain real city-state names), the city-state borrows a name instead. So a new city-state's name should not equal a city name in any `Civilization_CityNames` row.
   - Renaming the city-state (Description) without its city row, or the other way round.
   - A row whose `MinorCivType` is misspelled is ignored silently.
6. **Safe:** adding more names (used only for extra cities); changing the capital's key on a base city-state together with its Description.

---

# Part 3. MinorCivilization_Flavors (MinorCivType, FlavorType, Flavor)

1. **Read:** `kUtility.SetFlavors(m_piFlavorValue, "MinorCivilization_Flavors", "MinorCivType", szType, -1)` (9950): an inner join on `Flavors`, **default -1** for flavors with no row (`CvDatabaseUtility.cpp` 216-252, 256-262). Same loader rules as other flavor tables: a misspelled `FlavorType` is dropped silently; two rows for one flavor — the last wins.
2. **Effect — yes, the AI reads it.** `CvFlavorManager::Init` (`CvFlavorManager.cpp` 160-215): a city-state (computer, not barbarian) takes its **personality flavors from this table** instead of a leader's (184); every flavor still at **-1 becomes `DEFAULT_FLAVOR_VALUE` = 5** (187-190); then `RandomizeWeights` moves every **non-zero** flavor by ±`FLAVOR_RANDOMIZATION_RANGE` (2) within 0-20 (445-462). **An explicit 0 stays 0** (not randomized). The personality roll then moves `CITY_DEFENSE`, `DEFENSE` and `OFFENSE` by −2 (Friendly) or +2 (Hostile) (`CvMinorCivAI.cpp` 1915-1928). These flavors drive the city-state's own production, military and city AI like any player's flavors.
3. **What it does not do:** it does not change the city-state's trait, bonuses, quests or how majors treat it.
4. **Kind:** `Flavors` type; integer, 0-20 meaningful.
5. **Traps:**
   - **No rows at all:** every flavor = 5±2, including `FLAVOR_WONDER`, `FLAVOR_NUKE`, `FLAVOR_EXPANSION` that the base game sets to 0 for all city-states. The city-state then weighs wonders, nukes and expansion like an average leader (what that does in play was not studied here). Not a crash.
   - A flavor left out is 5, **not 0**. To turn one off, write 0.
   - The table holds the base value before randomization; the in-game value differs by up to ±2 (±4 for the three military flavors with a Friendly/Hostile personality).
6. **Safe:** copying the trait's base set (Part 0 list) is the right default for a new city-state; tuning the trait flavor (e.g. `FLAVOR_GOLD` 10 → 6) is mild and AI-only.

---

# Part 4. MinorCivTraits (ID, Type, Description, TraitIcon, TraitTitleIcon, BackgroundImage)

## The five traits are hard-coded
- `enum MinorCivTraitTypes { NO = -1, CULTURED, MILITARISTIC, MARITIME, MERCANTILE, RELIGIOUS, NUM }` (`CvEnums.h` 2561-2572), registered to Lua (`Lua/CvLuaEnums.cpp` 800-809). The base table's IDs 0-4 are what make the rows line up with the enum.
- Every trait effect in the DLL is an `if (trait == MINOR_CIV_TRAIT_X)` (about 60 places, all in `CvMinorCivAI.cpp` plus the major AI and espionage). The main ones:
  - **Cultured:** culture to friends/allies (`GetCurrentCultureFlatBonus` 6753-6800, `…PerBuildingBonus` 6801-ff); AI culture-victory players favour it.
  - **Militaristic:** gifts units to friends (`IsUnitSpawningAllowed` 7350-ff, spawn timers 7531-7600, seeded in `DoSetBonus` 5950-5958), picks a unique unit (Part 7), −10 to being bullied (`CalculateBullyMetric` 8151-8162), the "stop gifting units" button (`CityStateDiploPopup.lua` 433).
  - **Maritime:** food in the capital / other cities (`DoSetBonus` 5960-5984, `GetCurrentCapitalFoodBonus` 7257-ff), coastal start in the DLL placer only (Part 0).
  - **Mercantile:** happiness (`GetCurrentHappinessFlatBonus` 6895-ff, `…PerLuxuryBonus` 6998-ff), a special luxury on its capital (Part 7).
  - **Religious:** faith (`GetCurrentFaithFlatBonus` 7123-ff), extra faith on first contact (8 for the first civ met, 4 after; hard-coded, `DoFirstContactWithMajor` 2132-2140). Like the contact gold, it is not given to a team the game counts as a city-state aggressor (`if(!GET_TEAM(eTeam).IsMinorCivAggressor())`, 2126).
  - Era updates (`DoMajorCivEraChange` 6503-ff), quest weights (`GetPersonalityQuestBias` 3883-ff), status-change texts (`GetStatusChangeDetails` 9433-ff), major AI gift/buyout/espionage weights (`CvDiplomacyAI.cpp` 12076-12170, `CvEspionageClasses.cpp` 5132-5170).
  - The amounts are `Defines` (`FRIENDS_CULTURE_BONUS_AMOUNT_*`, `FRIENDS_CAPITAL_FOOD_BONUS_*`, `FRIENDS_HAPPINESS_FLAT_BONUS_*`, `FRIENDS_FAITH_FLAT_BONUS_*`, `FRIENDS_BASE_TURNS_UNIT_SPAWN`, …), shared by every city-state of that trait.
- The UI is just as fixed: the trait **name and tooltip** come from fixed keys chosen by enum (`TXT_KEY_CITY_STATE_<X>_ADJECTIVE` / `_TT`, `CityStateStatusHelper.lua` 680-740; `DiploList.lua` 563-573). The row's `Description` is used only as the Civilopedia heading.

## So a new trait is not possible
A row `MINOR_TRAIT_X` (ID 5) loads, and a city-state using it gets `GetTrait() == 5`: **no DLL array is indexed by trait** (no `NUM_MINOR_CIV_TRAIT_TYPES` or `[eTrait]` use), so nothing crashes; but **no bonus, no unit gifts, no luxury, no AI interest**, blank trait name and tooltip on every screen; only the icons and the Civilopedia heading (from the row) appear. Bonuses cannot be supplied by tables, so 5CAM offers no new trait. A "new kind of city-state" can only be one of the five.

## Columns
| Column | Read by | Effect | When changed |
|---|---|---|---|
| `ID` | type map | must equal the enum value | any shift swaps every city-state's bonuses |
| `Type` | type map; Civilopedia query (`MinorCivTrait = '<Type>'`, 1091) | names the trait | renaming it breaks what names it |
| `Description` | UI only: Civilopedia heading (5753-5765) | text | only words |
| `TraitIcon` | UI only: city banner, diplomacy list, relations, city-state screens | small icon (.dds file name) | art; needs a texture in the mod |
| `TraitTitleIcon` | UI only: title icon of the city-state screens | .dds | same |
| `BackgroundImage` | UI only: backdrop of the city-state screens | .dds | same |

The three image columns are **text/art only**; they hold texture file names, and a wrong name shows a missing texture (UI only). 5CAM offers them, and the row's `Description`, on a change to one of the five, with pictures of your own.

---

# Part 5. MinorCivTraits_Status (Type, StatusIcon, PositiveStatusMeter, NegativeStatusMeter, StatusMeterIconAtlasIndex)

1. **Read:** **UI Lua only**; the DLL never reads it (no ID column, so not even in the type map).
2. `GetCityStateStatusRow` (`CityStateStatusHelper.lua` 60-91) picks one of the **six fixed Type names** from the player's influence and war state (war → `WAR`; below `FRIENDSHIP_THRESHOLD_NEUTRAL` → `AFRAID` if the player can bully, else `ANGRY`; below friends → `NEUTRAL`; below allies or not the ally → `FRIENDS`; ally → `ALLIES`).
3. `UpdateCityStateStatusBar` / `…IconBG` (100-150): `PositiveStatusMeter` or `NegativeStatusMeter` texture on the influence bar (shown only when **not nil**), `StatusMeterIconAtlasIndex` = icon index in the fixed atlas `CITY_STATE_INFLUENCE_METER_ICON_ATLAS`, `StatusIcon` = background behind the trait icon.
4. **Traps:** deleting or renaming a row makes `GetCityStateStatusRow` return nil and `row.Type` a Lua error; an empty string instead of NULL in a meter column makes the screen try to show a texture named "" (must stay NULL). New rows are never looked up.
5. **In 5CAM:** pure art, the same for every city-state and trait: a change to one of the six levels can have pictures of its own.

---

# Part 6. Personality (Friendly / Neutral / Hostile / Irrational)

- **Not a column, not a table.** `enum MinorCivPersonalityTypes { FRIENDLY, NEUTRAL, HOSTILE, IRRATIONAL }` (`CvMinorCivAI.h` 34-44). `DoPickPersonality` rolls it **uniformly at random** for each city-state at game start (`CvMinorCivAI.cpp` 1887-1930: `getJonRandNum(NUM_MINOR_CIV_PERSONALITY_TYPES)`). No database value influences the roll.
- Effects (all hard-coded): flavors ±2 (Part 3); Hostile: influence decays faster (`MINOR_FRIENDSHIP_DROP_PER_TURN_HOSTILE`, 5277-5278), longer gaps between global quests (4329-4333), −10 to being bullied (8139-8150); Friendly: never gives the "kill a city-state" quest (3566); quest weights by personality (3883-4170). The screens show it with fixed keys (`TXT_KEY_CITY_STATE_PERSONALITY_<X>`, `CityStateDiploPopup.lua` 222-237).
- **5CAM cannot set a city-state's personality** with tables. Only the Defines it uses (e.g. `MINOR_FRIENDSHIP_DROP_PER_TURN_HOSTILE`) are table values, and they apply to every city-state.

---

# Part 7. BNW city-state "unique things": none is tied to a row

- **Militaristic unique unit:** `DoPickUniqueUnit` (`CvMinorCivAI.cpp` 1969-1977) → `CvGame::GetRandomUniqueUnitType(false, false, false, true)` (`CvGame.cpp` 7867-ff): a **random** unique unit with combat strength, not purely defensive, not a recon unit, not belonging to any civilization in the game, not already given to another city-state, and not from the start era or earlier. Chosen per game; **no column links a unit to a city-state.** A mod's new unique units join this pool automatically.
- **Mercantile special luxury:** `DoAddStartingResources` (`CvMinorCivAI.cpp` 2374-2431), when its **first** city is founded: picks at random among **all resources with `OnlyMinorCivs` = 1** (base: `RESOURCE_JEWELRY`, `RESOURCE_PORCELAIN`) and places `MINOR_CIV_MERCANTILE_RESOURCES_QUANTITY` (1) on the city plot, replacing what was there. Removed when the city is captured or destroyed if `MINOR_CIV_MERCANTILE_RESOURCES_KEEP_ON_CAPTURE_DISABLED` = 1 (base 1; 2434-2462). Not tied to any city-state; a mod resource with `OnlyMinorCivs` joins the pool (such a resource is also never placed by normal map generation: `CvPlot::canHaveResource` refuses `OnlyMinorCivs`, `CvPlot.cpp` 1919-1922).
- **Religious faith on contact:** 8/4 faith, hard-coded (Part 4).
- **No city-state is named anywhere in code** (DLL, BNW UI Lua, map scripts), and no other table refers to one. Quests, World Congress votes, Patronage, alliances and resources shared with the ally are generic.

---

# Part 8. Can a mod add a new city-state?

## Yes, as far as the code read here goes
The DLL loads any number of rows, counts every row as playable, keys saves by name, and has no per-name code. The setup screen has no list to update. The map script does not care which city-state it places. The UI reads the trait icons through the row's trait and the colours through `PlayerColors`. What the exe does with a new row is not in the sources: whether a new city-state is ever picked has to be tried in a game.

## What a new city-state needs at minimum
| Piece | Value | Without it |
|---|---|---|
| `MinorCivilizations.Type` | unique, generated (`MINOR_CIV_<MOD>_<NAME>`) | — |
| `Description`, `ShortDescription` | one new key, with a Language row | raw key shown as its name and title |
| `Adjective` | new key + Language row | raw key in generated texts |
| `Civilopedia` | optional key + Language row | no history block (harmless) |
| `ArtDefineTag` | `ART_DEF_CIVILIZATION_MINOR` | exe-side, unknown |
| `DefaultPlayerColor` | an existing `PLAYERCOLOR_MINOR_*` | **Lua errors** in banners and city-state screens |
| `ArtStyleType/Suffix/Prefix` | one base set, copied exactly | exe-side, unknown |
| `MinorCivTrait` | one of the five | misspelled → **Lua errors**, no bonuses, absent from Civilopedia |
| `MinorCivilization_CityNames` | at least one row, its name key (first = capital) | capital borrows a major civ's city name |
| `MinorCivilization_Flavors` | the trait's base set (Part 0) | all flavors 5±2, incl. wonder/nuke/expansion (AI only) |

Nothing else: no Civilization row, no leader, no icon atlas, no unit, no quest data.

## What that means in a game
- The city-state is **added to the pool**, not guaranteed: each game picks the number set by map size (4-24, max 41) from all rows, most likely at random (exe).
- Its trait decides everything; bonuses are the trait's, the same as every city-state of that trait. Personality is random each game.
- Its name must not equal a city name of any civilization, or it will borrow another name when that civ's city exists first.

---

# Part 9. Changing the game's own city-states

| Change | Verdict | Why |
|---|---|---|
| `MinorCivTrait` of a base city-state (e.g. Geneva Religious → Mercantile) | **Safe** | Read at run time through `GetTrait`; UI and Civilopedia follow the row. Also update its `MinorCivilization_Flavors` to the new trait's set (else its AI keeps the old focus). |
| `DefaultPlayerColor` | **Safe** | Any existing `PLAYERCOLOR_MINOR_*`. |
| Name (Description/ShortDescription/Adjective text) | **Safe** | Rewrite the Language text of the existing keys, or point to new keys **and** change its `MinorCivilization_CityNames` row to match. |
| `MinorCivilization_CityNames`: add names | Safe | Only used for extra cities. |
| `MinorCivilization_Flavors` values | Safe, AI-only | Remember: missing = 5, write 0 to turn off. |
| `Civilopedia` text | Safe | UI text. |
| `ArtStyleType/Suffix/Prefix` | Only as one set | Exe-side meaning. |
| `ArtDefineTag` | **Never** | Every city-state uses the one minor art define. |
| `Type`, `ID`, deleting a base row | **Never** | WorldBuilder maps and child rows name the Type; a map naming a missing one leads to a NULL read in `InitPlayers`. 5CAM does not delete base content. |
| `MinorCivTraits` ID/Type/order, deleting a trait | **Never** | Breaks the enum mapping for every city-state. |
| A new `MinorCivTraits` row | **Never** | Loads but does nothing (Part 4). |
| `MinorCivTraits` image columns, `MinorCivTraits_Status` | Art only | Texture names; the texture has to be in the mod. |
| `MinorCivTraits.Description` | Safe | Civilopedia heading only (the in-game trait name comes from fixed keys). |

---

## Summary table

| Table.Column | Read by the DLL | Effect in play | Main trap |
|---|---|---|---|
| MinorCivilizations.ID | yes (index) | row position | base starts at 1 (no 0); never write |
| .Type | yes | identity; saves and WorldBuilder maps | no names hard-coded; never rename/delete base |
| .Description | yes | player name; Civilopedia title | not the city name (that is CityNames) |
| .Civilopedia | read, unused | Civilopedia history (UI) | — |
| .ShortDescription | yes | screen titles | needs Language row |
| .Adjective | yes | generated texts | needs Language row |
| .ArtDefineTag | stored for exe | exe art | always `ART_DEF_CIVILIZATION_MINOR` |
| .DefaultPlayerColor | yes | slot colour; not de-duplicated | missing → Lua errors |
| .ArtStyleType/Suffix/Prefix | stored for exe | exe art | copy a base set exactly (prefix has trailing space) |
| .MinorCivTrait | yes | **every** type-specific effect | one of five; misspelled → Lua errors + no bonuses |
| MinorCivilization_CityNames | yes | first valid = capital name | none/clash → borrowed name |
| MinorCivilization_Flavors | yes (AI) | city-state AI flavors; missing = 5, randomized ±2 | 0 ≠ missing |
| MinorCivTraits.ID/Type | type map only | must match the hard-coded enum | new trait = no effect; a changed ID swaps bonuses |
| MinorCivTraits.Description | no | Civilopedia heading | — |
| MinorCivTraits.TraitIcon/TraitTitleIcon/BackgroundImage | no | UI textures | art only |
| MinorCivTraits_Status.* | no | influence bar art, six fixed names | deleting a row → Lua error |
| Personality | — (no column) | random per game | cannot be set by tables |

---

## Easy to miss
- **MinorCivilizations has no ID 0 in BNW** (IDs 1-58): the vanilla file pinned Warsaw at ID 0, the BNW file does not.
- `MinorCivTraits` and `MinorCivTraits_Status` are **never loaded by the DLL**; trait behaviour is an enum compared with the row's ID, and even the trait *name* on screen comes from fixed keys.
- The setup screen cannot choose city-states, only their number; the DLL does not pick them either (the exe does).
- The BNW map scripts place city-states without looking at type or trait; the DLL's "Maritime prefers the coast" rule runs only for WorldBuilder map scripts.
- Missing flavor rows mean 5, not 0; an explicit 0 is the only way to keep a flavor off, and it also escapes the ±2 randomization.
- A city-state's capital name comes from `MinorCivilization_CityNames`, not from `Description`; if the name is taken it silently borrows a major civ's city name.
- City-state colours are not de-duplicated (5 base rows share `PLAYERCOLOR_MINOR_CYAN`); a bad colour breaks the UI through a Lua error, not the DLL.
- The Militaristic unique unit and the Mercantile luxury are random per game; neither is tied to a city-state. New unique units and new `OnlyMinorCivs` resources from any mod join those pools automatically.
- The multiplayer city-state slider is capped by the row count, not by 41 (the single-player one by both); the DLL ignores slots above 41.

---

# What a change can and can't do

## MinorCivTraits

Changeable, not creatable. The DLL never loads the table (Part 0, Loading): it learns only each row's Type→ID pair, and every trait effect compares that number with the hard-coded enum `MinorCivTraitTypes` (`CvEnums.h` 2561-2572; Part 4). A new row loads but gives a city-state no bonus, no unit gifts, no luxury and a blank trait name on every screen; changing a row's ID or Type, or deleting one, swaps or breaks the bonuses of every city-state. So a change has only `Description`, the Civilopedia heading (the in-game trait name comes from fixed keys), and the pictures `TraitIcon`, `TraitTitleIcon` and `BackgroundImage`. A city-state's kind is a pick of the five on `MinorCivilizations.MinorCivTrait` (C12).

## MinorCivTraits_Status

Changeable, not creatable. Read by the UI Lua only (`CityStateStatusHelper.lua` 60-150), never by the DLL (Part 5): six fixed Type names chosen from the influence and war state, each naming influence-bar textures and an icon index. It is art shared by every city-state and trait; deleting or renaming a row makes the screens raise a Lua error, and new rows are never looked up.
