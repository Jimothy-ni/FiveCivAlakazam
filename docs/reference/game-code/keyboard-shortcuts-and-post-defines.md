# Keyboard shortcuts and the rules the game sets after loading

Something is left out only where the game's code gives a reason, with the file and line it was read in. Line numbers are
of the Firaxis DLL source (`CvGameCoreDLL_Expansion2/`) and the game's Assets.

---

# Part 1. Keyboard shortcuts

## 1.1 The one list of actions

`CvDllDatabaseUtility::CacheGameDatabaseData` builds one list of actions (`CvDllDatabaseUtility.cpp` 801-977) from,
in this order: `Commands`, `InterfaceModes`, `Builds`, `UnitPromotions`, `Specialists`, `Controls`, `Automates`,
`Missions`. Each entry carries its row's `OrderPriority`, and the list is sorted by it, highest first
(`orderHotkeyInfo`, 901; the sort is `std::sort` with `>` (974-1003), so among equal `OrderPriority` the order is not
fixed). `Controls` has no `OrderPriority` column: 0.

Every row's keys are read by `CvHotKeyInfo::CacheResults` (`CvInfos.cpp` 491-528): `HotKey` and `HotKeyAlt` (a name
`GetHotKeyInt` does not know, 168-290, is no key), `HotKeyPriority` and `HotKeyPriorityAlt`, and `ShiftDown`,
`CtrlDown`, `AltDown` and their `…Alt` for the second key. A build becomes `MISSION_BUILD` (919), a promotion
`COMMAND_PROMOTION` (926) with its key in its tooltip (929).

**Specialists are left out**: the BNW database's `Specialists` table has no key columns, and no unit can join a city
as a specialist (`CvUnit::canJoin` returns false, `CvUnit.cpp` 6501-6507), so its action is never done.

## 1.2 Who wins when a key is pressed

`CvGame::GetAction` (`CvGame.cpp` 10084-10118) walks the list from the top. An action is taken when its first key with
exactly its held keys (10096-10100), or its second key with its second key's held keys (10103-10107), is the key
pressed with a priority **higher than** the best so far (which starts at -1), **and** `canHandleAction` allows it now
(10109). So:

- among the actions that can be done at that moment, the highest key priority wins;
- on equal priority, the first in the list wins: the higher `OrderPriority` (the place among the buttons);
- on equal priority and place, the game does not fix which (the sort's order).

**The slip at 10112.** Whichever key matched, the best so far becomes the action's **first** key's priority
(`iPriority = thisActionInfo.getHotKeyPriority()`). An action picked by its second key therefore competes with the
actions after it in the list by its first key's priority, not its second's. `IsAction` (10124-10156) has the same line
(10150). The priority it records is the `HotKeyPriority` column, read whatever `HotKey` holds (`CvInfos.cpp` 498), so
an action with no first key still passes on that number. 5CAM works out the winner both ways and says so when the slip changes it.

At each button place, carry every possible winner forward. Ordinary ties use the highest
matching priority. For a tie where a second key changes the priority carried forward, examine the possible winners
after each subset of the buttons at that place. If more than eight buttons tie there, the report says the result
is uncertain. An ordinary tie has no size limit.

## 1.3 Which actions can be live together

`canHandleAction` (`CvGame.cpp` 2872-2946): a control is allowed whenever `canDoControl` allows it, whatever is
selected (2881-2887); every other action needs a selected unit of the active player on its turn (2894-2901) that can
start the mission (2903-2927), do the command (2929-2935) or enter the interface mode (2937-2940); none in the city
screen (2889-2892). 5CAM counts two actions as live together when:

| Pair | When | Why |
|---|---|---|
| A control and anything | always | 2881-2887 |
| A build and another build | when some unit (the game's or this mod's, as this mod leaves it, a copy of a unit included) has both in `Unit_Builds`, and they are not for two different civilizations | `CvUnit::canBuild` checks `GetBuilds` first, `CvUnit.cpp` 8407; `CvPlayer::canBuild` 8418-8427 (a build's technology is no bar: it is learnt in time, 8409) |
| A promotion and a build | when a combat unit of one of the promotion's unit types also has the build | `isPromotionValid`, `CvGameCoreUtils.cpp` 262-300 |
| A promotion only given free, or a Great General's | never | `CvGameCoreUtils.cpp` 273; `CvUnit::canPromote` 8694-8704 |
| Sleep and Fortify | never | `CvUnit::canSleep`, `CvUnit.cpp` 3777-3794: a unit that can fortify cannot sleep |
| An air action (air patrol, rebase) or a land one (embark, disembark) and a build or promotion | when a unit of that domain has the build or the unit type | `CvUnit.cpp` 3834, 6044, 3987, 4049; an interface mode is its `Mission` |
| Other unit actions | "a unit may also be able to do it": 5CAM cannot tell, as each action's own conditions are code (`CanStartMission`, `canDoCommand`, `CanDoInterfaceMode`) | |

A clash is reported only when one of the two keys is this mod's (a key, held key, priority or place it leaves other than
the game has it, or a new promotion's or new build's), and is a warning only when the other did not already share that
key with it in the game (the game's own sharing is listed in Mod properties, not warned about).

## 1.4 What 5CAM offers

One KEYS picker (the key names of `CvHotKeyInfo::GetHotKeyInt`) with Shift, Ctrl, Alt and the priority,
for both keys, on: a change to a unit command, unit order, keyboard control, unit action, automation,
build action and promotion; a new promotion; and a new improvement's build (`ext.buildKeys`, written into its `Builds`
row with its place among the buttons). The words are `src/core/schema/tableFields/keyWords.ts`; the report is
`src/core/keyboardShortcuts.ts`, worked out once per project; the warnings land on the key box; Mod properties,
Keyboard shortcuts, lists every key the mod sets, what shares it and who wins, and every key in use.

Game tests G360-G370 (`docs/game-tests.md`).

---

# Part 2. The rules the game sets after loading (PostDefines)

## 2.1 How the game reads them

`CvGlobals` calls `PerformDatabasePostProcessing` after every mod has loaded (`CvGlobals.cpp` 1977; the call in
`CacheGameDatabaseData` is commented out, `CvDllDatabaseUtility.cpp` 127). For each `PostDefines` row it runs
`select ROWID from <Table> where Type = '<Key>' LIMIT 1` and, if a row is found, `INSERT OR REPLACE INTO Defines(Name,
Value)` with that number (192-234). The rules are then cached (`CvGlobals.cpp` 5497-5547). A row of the table that
`ROWID` finds is the table's `ID` (its INTEGER PRIMARY KEY), so a new row of a mod is found by its own number. A `Key`
naming no row writes nothing.

So a mod re-points a rule with `UPDATE PostDefines SET "Key" = '<Type>' WHERE Name = '<rule>'` (`Key` is an SQLite
keyword: quoted). A value a mod writes into `Defines` for one of these names is overwritten (the global rules refuse
them and point here).

## 2.2 What 5CAM offers

A change area "Game defaults", keyed by `Name`. Its one box is `Key`; its choices are the rows of
the rule's `Table`, the game's and this mod's new rows of that table. `Table` is not offered: the game reads the
number as a row of that one kind. Each row in words, with what reads it:

| Rule | Table | Read by |
|---|---|---|
| `AI_HANDICAP`, `MINOR_CIV_HANDICAP`, `BARBARIAN_HANDICAP` | HandicapInfos | `CvGame::InitPlayers`, `CvGame.cpp` 653, 671, 639 |
| `STANDARD_HANDICAP`, `MULTIPLAYER_HANDICAP` | HandicapInfos | `CvPreGame.cpp` 2048-2050, 3016-3019; `CvTeam.cpp` 2482; the WorldBuilder map loader 2070 |
| `STANDARD_GAMESPEED`, `STANDARD_ERA` | GameSpeeds, Eras | `CvPreGame.cpp` 1929-1930; `CvDealAI.cpp` 1460 |
| `LAND_TERRAIN`, `SHALLOW_WATER_TERRAIN`, `DEEP_WATER_TERRAIN` | Terrains | `CvPlot.cpp` 5262-5303; `CvMap.cpp` 1862, 1892; `CvUnit.cpp` 2260-2291; `CvAStar.cpp` 3927, 3968 |
| `NUKE_FEATURE` | Features | `CvUnitCombat.cpp` 1967, 1979 |
| `RUINS_IMPROVEMENT`, `BARBARIAN_CAMP_IMPROVEMENT` | Improvements | `CvCity.cpp` 1350; `CvUnit.cpp` 6237; the camp in 26 places |
| `ARTIFACT_RESOURCE`, `HIDDEN_ARTIFACT_RESOURCE` | Resources | `CvGame.cpp`, `CvCity.cpp`, the AI |
| `INITIAL_CITY_ROUTE_TYPE` | Routes | `CvPlot.cpp` 6449 |
| `CAPITAL_BUILDINGCLASS`, `WALLS_BUILDINGCLASS` | BuildingClasses | `CvPlayer.cpp` 2484, 5227; walls handed to the engine, `CvDllContext.cpp` 647-649 |
| `DEFAULT_SPECIALIST` | Specialists | `CvCityCitizens.cpp` 1067, 2251 |
| `SPACE_RACE_TRIGGER_PROJECT`, `SPACESHIP_CAPSULE/_BOOSTER/_STASIS/_ENGINE` | Projects | `CvCity.cpp` 1125-1131, 12069-12070 |
| `BARBARIAN_CIVILIZATION`, `BARBARIAN_LEADER`, `MINOR_CIVILIZATION` | Civilizations, Leaders | `CvGame.cpp` 578, 639-673 |
| `PROMOTION_EMBARKATION`, `_DEFENSIVE_EMBARKATION`, `_ALLWATER_EMBARKATION` | UnitPromotions | `CvPlayer.cpp` 23855-23870; `CvTeam.cpp` 3210-3219 |
| `PROMOTION_OCEAN_IMPASSABLE`, `_UNTIL_ASTRONOMY` | UnitPromotions | `CvUnit.cpp` 545-555 |
| `PROMOTION_ONLY_DEFENSIVE`, `PROMOTION_UNWELCOME_EVANGELIST`, `PROMOTION_GOODY_HUT_PICKER` | UnitPromotions | `CvUnit.cpp` 2544; `CvAStar.cpp` 1073; `CvPlayer.cpp` 6454-6474 |
| `POLICY_BRANCH_FREEDOM/_AUTOCRACY/_ORDER` | PolicyBranchTypes | `policy-branches.md` |
| `LAST_UNIT_ART_ERA`, `LAST_EMBARK_ART_ERA`, `LAST_BRIDGE_ART_ERA` | Eras | handed to the engine, `CvDllContext.cpp` 592-619; bridges `CvTeam.cpp` 2976, 6638 |

## 2.3 Left out: nothing reads them

| Rule | Why |
|---|---|
| `STANDARD_CLIMATE` | `CvPreGame.cpp` 1927 hard-codes climate 0; the read is commented out |
| `STANDARD_SEALEVEL` | `CvPreGame.cpp` 1928 hard-codes sea level 1 |
| `STANDARD_TURNTIMER` | `CvPreGame.cpp` 1931 hard-codes timer 4 |
| `STANDARD_CALENDAR` | `CvPreGame.cpp` 1932 hard-codes calendar 0 |
| `STANDARD_WORLD_SIZE` | loaded (`CvGlobals.cpp` 5524); the getter (`CvGlobals.h` 6930) has no caller; no Lua names it |
| `STANDARD_HANDICAP_QUICK` | loaded (5520); the getter (6914) has no caller; no Lua names it |
| `MANHATTAN_PROJECT` | loaded (5516); the getter (6898) has no caller, `CvDllContext.cpp` hands it to no one, no Lua names it |

Game tests G371-G379 (`docs/game-tests.md`).
