# How unmodified BNW reads unit types, ancient ruins, natural wonders, hurrying, victories and the World Congress

Tables: `UnitCombatInfos`, `GoodyHuts`, `Natural_Wonder_Placement`, `HurryInfos`.
And `Victories`, `VictoryPointAwards`, `BuildingClass_VictoryThresholds`, `Project_VictoryThresholds`, `SmallAwards`, `Votes`, `VoteSources`, `Vote_DiploVotes`, `Resolutions`, `ResolutionDecisions`, `LeagueSpecialSessions`, `LeagueNames`, `LeagueProjects`, `LeagueProjectRewards`.

## Sources used (read this first)

- **DLL:** the game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer. Files are in `CvGameCoreDLL_Expansion2/`; line numbers are of that version. Headers `CvEnums.h` and `CvDLLUtilDefines.h` are from `CvGameCoreDLLUtil/include/` of the same code, `Database.h` from `CvGameDatabase/include/`.
- **Game UI and map scripts** (read only, from the installed game; the Brave New World copy under `Assets/DLC/Expansion2/` wins over `Assets/`): `Gameplay/Lua/AssignStartingPlots.lua`, `Gameplay/Lua/NaturalWondersCustomMethods.lua`, `UI/InGame/Popups/GoodyHutPopup.lua`, `ChooseGoodyHutReward.lua`, `VictoryProgress.lua`/`.xml`, `LeagueOverview.lua`, `LeagueProjectPopup.lua`, `LeagueSplash.lua`, `UI/InGame/TopPanel.lua`, `UI/InGame/WorldView/EnemyUnitPanel.lua`, `UnitPanel.lua`, `UI/Civilopedia/CivilopediaScreen.lua`, `Gameplay/XML/Text/en_US/CIV5GameTextInfos_Leagues_Expansion2.xml`. From the base `Assets/`: `UI/InGame/Popups/EndGameMenu.lua`, `Leaderboard.lua`, `HallOfFame.lua`, `UI/InGame/Menus/GameMenu.lua`, `UI/FrontEnd/GameSetup/AdvancedSetup.lua`, `UI/FrontEnd/Multiplayer/GameSetup/MPGameOptions.lua`, and every `Maps/*.lua` header (which script calls the shared natural-wonder placer).
- **Base rows:** `docs/reference/civ5db/` (`UnitCombatInfos.csv`, `UnitPromotions_UnitCombats.csv`, `Units.csv`, `GoodyHuts.csv`, `HandicapInfo_Goodies.csv`, `Natural_Wonder_Placement.csv`, `Features.csv`, `HurryInfos.csv`, `Policy_HurryModifiers.csv`, `Building_HurryModifiers.csv`, `Victories.csv`, `VictoryPointAwards.csv`, `BuildingClass_VictoryThresholds.csv`, `Project_VictoryThresholds.csv`, `SmallAwards.csv`, `Votes.csv`, `VoteSources.csv`, `Vote_DiploVotes.csv`, `Resolutions.csv`, `ResolutionDecisions.csv`, `LeagueSpecialSessions.csv`, `LeagueNames.csv`, `LeagueProjects.csv`, `LeagueProjectRewards.csv`, `Processes.csv`, `Technologies.csv`, `Buildings.csv`, `SpecialUnits.csv`, `Defines.csv`, `PostDefines.csv`).
- **Scope:** "Read" = traced in the code; nothing here was run in a game. Where an answer lies in the game executable the note says **exe, not in the sources read**. Lua behaviour (for example what `table.insert(t, nil)` does) is from the Lua 5.1 rules, not from running the script; such points are marked "read, not tested".

---

# Part A. UnitCombatInfos (ID, Type, Description)

## Base rows
14 rows, IDs 0-13 in this order: `RECON`, `ARCHER`, `MOUNTED`, `MELEE`, `SIEGE`, `GUN`, `ARMOR`, `HELICOPTER`, `NAVALRANGED`, `FIGHTER`, `BOMBER`, `NAVALMELEE`, `SUBMARINE`, `CARRIER` (all `UNITCOMBAT_<X>`, `Description` `TXT_KEY_UNITCOMBAT_<X>`). `Units.CombatClass` uses all 14; 26 units have none (civilians). `UnitPromotions_UnitCombats` has 290 rows (Melee 32 … Carrier 12): this table, not the combat row, decides which promotions a unit can ever get.

## How it is loaded and read
- `PrefetchCollection(GC.getUnitCombatClassInfo(), "UnitCombatInfos")` (`CvDllDatabaseUtility.cpp` 297) into plain `CvBaseInfo` rows: **only `Type` and `Description` exist** (`CvGlobals.cpp` 2716-2733). `Units.CombatClass` is turned into an ID with the type map (`CvUnitClasses.cpp` 236-237).
- **No count is fixed and no name is hard-coded in the DLL.** `grep "UNITCOMBAT_"` over the DLL finds nothing. Every per-type array is sized from the table: units (`CvUnit.cpp` 963-966), cities (`CvCity.cpp` 886), players (`CvPlayer.cpp` 1078-1081), traits (`CvTraitClasses.cpp` 1720), policy and building arrays through `PopulateArrayByValue(…, "UnitCombatInfos", …)` (`CvPolicyClasses.cpp` 410-411); combat-type loops run to `getNumUnitCombatClassInfos()` (`CvUnit.cpp` 17241, 20712-20745; `CvTreasury.cpp` 540; `CvCity.cpp` 6139; `CvUnitClasses.cpp` 1308).
- **What the type does:** it is a key. A unit's type decides (1) which promotions it can take: `IsPromotionValidForUnitCombatType` refuses a promotion whose `UnitPromotions_UnitCombats` rows do not list the unit's type (`CvGameCoreUtils.cpp` 224-245; `isPromotionValid` 263-300), and a unit with no type gets no promotions at all; (2) which "+X% against" bonuses apply to it (`UnitPromotions_UnitCombatMods`, `CvUnit::unitCombatModifier` 12437-12444); (3) which building, policy and trait bonuses reach it (production, free XP, moves, maintenance, free promotions). The AI's promotion choice weighs "own kind" against "other kinds" generically (`CvUnit.cpp` 20705-20745).
- Free promotions from policies, techs and buildings are only given if the promotion lists the unit's type (`CvUnit.cpp` 503-515).
- **The exe** gets `Type` and `Description` through `ICvUnitCombatClassInfo1` (`CvDllContext.cpp` 520-524); what it does with them is exe, not in the sources read.

## Columns
| Column | Read by | Effect | In 5CAM |
|---|---|---|---|
| `ID` | index | position in every per-type array | let the database assign; never renumber base rows |
| `Type` | type map; named by `Units.CombatClass` and nine child tables | identity | never rename or delete a base row: scenario Lua names `UNITCOMBAT_GUN/MELEE/MOUNTED` (CivilWar and Conquest of the New World `TurnsRemaining.lua`) |
| `Description` | `CvBaseInfo`; UI | the unit's "type" line in the Civilopedia (`CivilopediaScreen.lua` 2621) and the "bonus against X" line in the combat preview (`EnemyUnitPanel.lua` 1086, 1463) | text; a missing Language row shows the raw key |

## Can a mod add a unit type?
- **The DLL takes it** (no fixed count, no names). A unit with the new type: has every per-type bonus aimed at that type and nothing aimed at the old ones; **can take no promotion at all** until rows are added to `UnitPromotions_UnitCombats` for every promotion it should be able to take. With no valid promotion, `canAcquirePromotionAny` is false, so it also refuses ancient-ruin XP (`CvPlayer.cpp` 5542-5548) and gets no free XP from difficulty (`CvUnit.cpp` 565-575). **Read, not tested.**
- `Description` is read without a nil check by the two screens above: a new row must have one (Lua `Locale.ConvertTextKey(nil)` would fail; read, not tested).
- Nothing else in the UI lists the types. What the exe does with a new row (unit flags, sounds) is exe, not in the sources read.
- **Sensible use:** a new group of units that bonuses can target ("+25% against Mercenaries"), built by copying the promotion rows of a base type.

---

# Part B. GoodyHuts (ancient ruin rewards)

## Base rows
20 rows, IDs 0-19. The nine rewards on every difficulty's `HandicapInfo_Goodies` list are `POPULATION` (+1), `CULTURE` (20), `PANTHEON_FAITH`, `PROPHET_FAITH` (33%), `GOLD` (50 + 5 rolls of 0-10), `MAP` (offset 4, range 4, 80%), `TECH`, `REVEAL_NEARBY_BARBS` (range 10), `UPGRADE_UNIT`; Settler difficulty adds `WORKER` and `SETTLER`. **On no difficulty list:** `WARRIOR`, `BARBARIANS_WEAK` (Bad, 1 Warrior), `BARBARIANS_STRONG` (Bad, 2), `LOW_GOLD`, `HIGH_GOLD` (100 + 10×0-10), `SCOUT`, `EXPERIENCE` (9 XP), `HEALING` (100 HP if damaged 60%+), `REVEAL_RESOURCE`. Base `Faith` is 0 everywhere; `BarbarianUnitProb` 0 everywhere.

## How it is loaded and read
- **Not prefetched.** There is no `getGoodyInfo` collection. Each time, the row is fetched straight from the database by ID: `DB.SelectAt(kResult, "GoodyHuts", eGoody)` then `CvGoodyInfo::CacheResult` (`CvPlayer.cpp` 5530-5534, 5878-5882; loader `CvInfos.cpp` 4078-4122). The ID comes from the difficulty list: `select GoodyHuts.ID from HandicapInfo_Goodies inner join GoodyHuts on GoodyType = GoodyHuts.Type …` (`CvInfos.cpp` 3257): a misspelled `GoodyType` is worse than dropped: the array is sized by `count(*)` of the level's rows (3245-3252) but filled by the join, so its last slots are never set and hold whatever the memory held, an uninitialised reward ID.
- **Picking** (`CvPlayer::doGoody`, 6399-6484): the ruin is removed; city-states get nothing; every reward on the player's difficulty list that passes `canReceiveGoody` goes into a list (a reward listed twice counts twice), and one is picked at random; a unit with `PROMOTION_GOODY_HUT_PICKER` (Shoshone) lets the human choose instead. Then an archaeological record is left (6481).
- **Shoshone choice screen** (`ChooseGoodyHutReward.lua` 17-80): walks **every** `GoodyHuts` row, counting the index from 0 in row order, and shows those for which `Player:CanGetGoody` is true; `CanGetGoody` is true only for rewards on the difficulty list (`Lua/CvLuaPlayer.cpp` 1427-1442). Choice text: `ChooseDescription`. Sent back with `Network.SendGoodyChoice` → `receiveGoody` (`CvDllNetMessageHandler.cpp` 753-759). The screen assumes IDs run 0, 1, 2 … in row order; let the database assign IDs.
- **"Lately" rule:** `NUM_GOODIES_REMEMBERED` is 3 and every slot is checked (`CvGoodyHuts.cpp` 47-65), but the push that makes room copies forward (24-30: slot 1 ← slot 0, then slot 2 ← slot 1, which now holds the same), so only the **last 2** distinct rewards are remembered and refused. A difficulty list needs more than 2 workable rewards or ruins can give nothing.
- **Reward popup** (`GoodyHutPopup.lua` 10-34): shows `Description`; **only the types `GOODY_GOLD`, `GOODY_CULTURE`, `GOODY_PANTHEON_FAITH`, `GOODY_PROPHET_FAITH` (by name) get the amount passed into the text.** The DLL passes gold, else culture, else faith (`CvPlayer.cpp` 6378-6395). The plot message is `Description` plus "received N gold" when gold ≠ 0 (5886-5897, 6365-6368).

## Columns (`canReceiveGoody` 5521-5855 decides if a reward is possible; `receiveGoody` 5857-6397 gives it)
| Column | Check before giving | Effect when given | Notes |
|---|---|---|---|
| `Type` | — | identity; difficulty lists and the popup name it | 4 base names hard-coded in the popup (above) |
| `Description` | — | popup and plot message text | must exist |
| `ChooseDescription` | — | Shoshone choice line | UI only |
| `Sound` | — | — | **never read** by the DLL or the UI Lua (`getSound` has no caller); exe, not in the sources read |
| `Gold`, `NumGoldRandRolls`, `GoldRandAmount` | none | gold = `Gold` + `NumGoldRandRolls` × random(0 … `GoldRandAmount`-1) (5889) | **not scaled by game speed**; a negative total takes gold |
| `Population` | needs a city; refused while the empire is unhappy (5586-5599) | + that many citizens in the nearest city (5899-5922) | |
| `Culture` | none | × game speed `CulturePercent` (5926-5934) | |
| `Faith` | **none** | × game speed `FaithPercent` (5937-5945) | base 0 everywhere; works |
| `PantheonFaith` (bool) | after turn 20, only if the player has no pantheon and no religion; **returns at once, skipping every later check** (5560-5571) | faith = next pantheon cost + 2 × `RELIGION_GAME_FAITH_DELTA_NEXT_PANTHEON`, rounded (5948-5958) | |
| `ProphetPercent` | after turn 20, only with a pantheon and no religion; **also returns at once** (5573-5584) | that % of the next Great Prophet cost in faith (5960-5968) | |
| `RevealNearbyBarbariansRange` | at least **2** barbarian camps in range (5601-5637) | reveals those camps (5971-5995) | |
| `MapOffset`, `MapRange`, `MapProb` | none | picks a far unrevealed plot within `MapOffset`, reveals each plot within `MapRange` of it with `MapProb`% chance (5998-6065) | `MapRange` 0 = no map |
| `Experience` | needs a unit that can take promotions, and turn ≥ 10 (5542-5548, hard-coded) | XP to the unit (6068-6071) | |
| `DamagePrereq`, `Healing` | unit damaged at least `DamagePrereq`% (5551-5557) | heals `Healing` HP (6074-6077) | `Healing` without `DamagePrereq` is always allowed |
| `Tech` (bool) | some `GoodyTech` technology researchable (5703-5725) | a random such technology, not tradable (6216-6244) | |
| `RevealUnknownResource` (bool) | a capital, and a non-bonus resource the team cannot see (5639-5673) | reveals the cheapest-tech such resource within 10 plots of the capital (6080-6170) | |
| `UpgradeUnit` (bool) | a unit never upgraded by a ruin whose `Units.GoodyHutUpgradeUnitClass` gives this civ a unit (5675-5701) | replaces the unit (6173-6200) | |
| `Bad` (bool) | refused with no unit or a unit with a "no bad goodies" promotion (5733-5739) | **nothing by itself**: it only gates | |
| `UnitClass` | civ has a unit of the class; combat units refused before turn 20 and always in multiplayer; workers need a build tech and the builder cap; settlers refused for Venice-type traits and one-city challenge (5741-5824) | the civ's own unit of that class at the ruin, moved if it would over-stack (6246-6318) | |
| `BarbarianUnitClass`, `BarbarianUnitProb`, `MinBarbarians` | refused with no barbarians option, no city, or a lone city within 7 plots (5826-5850) | up to 10 passes round the ruin: pass 0 places with `BarbarianUnitProb`% chance per free plot, later passes place until `MinBarbarians` (6320-6363) | **`MinBarbarians` 0 = no barbarians at all** (the loop runs only while fewer than `MinBarbarians`) |

## What a mod can do, and what breaks
- **New reward rows work in the DLL** (rows read by ID; no count fixed; the "lately" memory stores IDs, saved as plain ints, `CvGoodyHuts.cpp` 108-133). A new reward is used **only if it is put on difficulty lists** (`HandicapInfo_Goodies`); otherwise it never appears, not even on the Shoshone screen.
- **Mixing effects in one row:** a row with `PantheonFaith` or `ProphetPercent` skips the checks that follow (Bad, unit, barbarians), so a mixed row can give a unit in multiplayer or a barbarian next to a lone city. Keep one effect family per reward, or at least never mix those two with others.
- **Popup text:** a new reward's text gets no number (the popup passes it only for the four base type names). Write the amount into the text itself.
- **A difficulty list with 2 or fewer usable rewards** can leave ruins empty (the "lately" rule).
- **Hard-coded, not columns:** turn 10 for XP, turn 20 for faith and combat units, 2 camps, 10 plots for resources, 7 plots for barbarians, the 2-reward memory (3 slots, one push bug).

---

# Part C. Natural_Wonder_Placement (map-script data)

## Base rows
17 rows, IDs 0-9 and 14-20 (10-13 are absent), one per `Features` row with `NaturalWonder` = 1 (Crater, Fuji, Mesa, Reef, Volcano, Gibraltar, Geyser, Fountain of Youth, Potosi, El Dorado, Sri Pada, Sinai, Kailash, Uluru, Victoria, Kilimanjaro, Solomon's Mines). 127 columns. `OccurrenceFrequency` 10 for most; Fountain of Youth 1, El Dorado 2, Solomon's Mines 4, Potosi 5. Only Reef (`EligibilityMethodNumber` 1, `TileChangesMethodNumber` 1) and Gibraltar (2/2) use custom methods; every other row has -1.

## Who reads it
- **The DLL never reads this table** (no hit for `Natural_Wonder_Placement` in the source). `CvMap::DoPlaceNaturalWonders` (`CvMap.cpp` 1558ff) is an old Lua-callable placer that does not read it and names wonders by hard-coded `FEATURE_*` strings.
- **The map scripts read it:** `AssignStartingPlots:PlaceNaturalWonders` (BNW `AssignStartingPlots.lua` 5214-6136) and `NaturalWondersCustomMethods.lua`. Of the shipped scripts, every one listed in `Maps/` and the DLC map folders calls `start_plot_database:PlaceNaturalWonders()` except `Europe.lua` and `Great_Plains_XP.lua` (`DLC/Expansion/Maps/`), which define their own natural-wonder functions and never read this table (no occurrence of its name; Europe names Sinai and Gibraltar by hand, 1109-1111). `Fractal.lua` places them too: it defines no `StartPlotSystem`, so the default one in `Gameplay/Lua/MapGenerator.lua` runs, which calls `PlaceNaturalWonders` (BNW copy line 773). **WorldBuilder maps and scenarios carry their own wonders**; this table only changes newly generated maps.

## How the placer uses it
1. **Counting** (5810-5845): `iNumNW` = number of placement rows; `wonder_list` = every `Features` row with `NaturalWonder` true, in `Features` order. For each, the placement row with that `NaturalWonderType` is looked up by type (5855-5863; the last match wins) and its `ID` used to index `GameInfo.Natural_Wonder_Placement[...]`.
2. **Eligibility** (`CanBeThisNaturalWonderType`, 5257-5672): plots taken by a start or another wonder are out (5216-5255). Then: `EligibilityMethodNumber` ≠ -1 → only the custom method decides (`NWCustomEligibility`, `NaturalWondersCustomMethods.lua` 26-135: **only 1 = Reef and 2 = Gibraltar exist**; any other number returns nothing, so the wonder is never eligible). Otherwise, in order: biggest-landmass rule (only on worlds whose biggest ocean is over a quarter of the map), fresh water, land or sea and the three coast-distance rules, core plot type / terrain / feature (any flag "CanBeAny…" skips that test), then adjacent plot types, terrains and features against the `Required…`/`MaximumAllowed…` counts (each pair only when its `AdjacentTilesCareAbout…` and `…Require…`/`…Avoid…` flag is set).
3. **Which and how many** (5880-5960, 6041-6075): wonders with no eligible plot drop out; the rest are ordered by a weighted draw where `OccurrenceFrequency` is the number of tickets (5925-5935). The first N are placed, N by map size from a **hard-coded table of the six base `Worlds` types** (Duel 2, Tiny 3, Small 4, Standard 5, Large 6, Huge 7; 6058-6065), the rest are fallbacks.
4. **Placing** (`AttemptToPlaceNaturalWonder`, 5969-6038): a random eligible plot ≥ 5 plots from other wonders; `TileChangesMethodNumber` ≠ -1 → custom placement (`NWCustomPlacement` 139-235, 1 = Reef, which also places a **second Reef tile by the hard-coded name `FEATURE_REEF`**, 2 = Gibraltar); else `ChangeCoreTileToMountain` / `ChangeCoreTileToFlatland`, `ChangeCoreTileTerrainToGrass` / `…ToPlains`, `SetAdjacentTilesToShallowWater`. Then the feature is set and resources, city-states and starts are kept away.

## Columns (in groups)
| Group | Effect | Trap |
|---|---|---|
| `ID`, `NaturalWonderType` | which wonder the row is for | one row per wonder feature; a wonder feature with **no** row shifts the rule lists of every later wonder by one (`table.insert(t, nil)` adds nothing, 5862; read, not tested): wonders get each other's rules |
| `EligibilityMethodNumber`, `TileChangesMethodNumber` | custom Lua methods | only 1 and 2 exist, written for Reef and Gibraltar; never offered |
| `OccurrenceFrequency` | chance to be among the N placed | 0 = practically never (no tickets) |
| `RequireBiggestLandmass`, `AvoidBiggestLandmass` | on ocean worlds only | require + avoid together: only the require is read (an `elseif`, 5274-5284) |
| `RequireFreshWater`, `AvoidFreshWater` | | require + avoid together: only the require is read (`elseif`, 5285-5293) |
| `LandBased`; `Require/AvoidLandAdjacentToOcean`, `…OnePlotInland`, `…TwoOrMorePlotsInland` | land and coast distance | each require/avoid pair: only the require is read (`elseif`, 5300-5329); the three pairs are read only with `LandBased` on, and `LandBased` off does not refuse land (only the plot-type rules can). Krakatoa is the one base wonder with `LandBased` 0 |
| `CoreTileCanBeAnyPlotType` + `…Flatland/Hills/Mountain/Ocean`; `CoreTileCanBeAnyTerrainType` + 7 terrains; `CoreTileCanBeAnyFeatureType` + 9 features | allowed centre plot | "Any" off with no allowed value = never placed |
| `AdjacentTilesCareAboutPlotTypes/TerrainTypes/FeatureTypes`, `AdjacentTiles(Require/Avoid)<X>`, `RequiredNumberOfAdjacent<X>`, `MaximumAllowedAdjacent<X>`, `AdjacentTilesAvoidAnyland` | neighbour counts (6 neighbours) | a required count above 6 = never; base "no limit" value is 99. **A slip in the script:** the deep-water minimum is tested under `AdjacentTilesRequireGrass` (5519-5523), so `AdjacentTilesRequireDeepWater` is never read and `RequiredNumberOfAdjacentDeepWater` counts only with the grassland switch on |
| `ChangeCoreTileToMountain/Flatland`, `ChangeCoreTileTerrainToGrass/Plains`, `SetAdjacentTilesToShallowWater` | reshape the site after choosing it | to-mountain wins over to-flatland and to-grass over to-plains (`elseif`, 5990-6006); `SetAdjacentTilesToShallowWater` turns every neighbour to coast, land included (6008-6014); art is exe |

## What a mod can do
- **Change the rules of the 17 base wonders:** works on new maps from the standard scripts. Too strict = the wonder is never placed (the map log says so; the game still runs). Too loose = it can appear in odd places (a mountain wonder in the sea is prevented only by these rows).
- **A new natural wonder** needs a new `Features` row with art, which 5CAM cannot make (`Features` is "changing the game's own", `terrain-and-specialists.md`). So no new rows here.
- **Outside this table:** a mod map size not in the six-entry table gives `target_number` nil and `math.min(nil, …)` would stop map generation (6066; read, not tested).

---

# Part D. HurryInfos (ID, Type, Description, PolicyPrereq, GoldPerProduction, ProductionPerPopulation, GoldPerBeaker, GoldPerCulture)

## Base rows
`HURRY_POPULATION` (`ProductionPerPopulation` 60) and `HURRY_GOLD` (`GoldPerProduction` 6), both with **no `PolicyPrereq`**. `Policy_HurryModifiers`: Mercantilism −25 on `HURRY_GOLD`; `Building_HurryModifiers`: Big Ben −15 on `HURRY_GOLD`.

## How it is loaded and read
- `PrefetchCollection(GC.getHurryInfo(), "HurryInfos")` (`CvDllDatabaseUtility.cpp` 309); `CvHurryInfo::CacheResults` (`CvInfos.cpp` 2761-2775).
- **Buying with gold does not use this table's numbers.** `CvCity::GetPurchaseCostFromProduction` (`CvCity.cpp` 4769-4798) uses `GOLD_PURCHASE_GOLD_PER_PRODUCTION` and `HURRY_GOLD_PRODUCTION_EXPONENT`, then looks up **`"HURRY_GOLD"` by name** only to apply the player's `getHurryModifier` (the sum of `Policy_HurryModifiers` and `Building_HurryModifiers` rows for that hurry; buildings add it **player-wide**, `CvPlayer.cpp` 8255-8259), then game-speed `HurryPercent`.
- **Access:** a hurry can be used only if `getHurryCount` > 0 (`CvPlayer::IsHasAccessToHurry`, 18331-18334). The count rises only when a policy equal to the hurry's `PolicyPrereq` is adopted (`CvPlayer.cpp` 20965-20970). **Both base rows have no prerequisite, so no player ever has access to either.**
- **Who could use one:** `CvCity::canHurry`/`hurry` (5385-5508) are called only by the AI's `CvEconomicAI::DoHurry` (1711-1784), which never gold-rushes (that branch is commented out, 1747-1752) and pop-rushes only when unhappy; and from Lua (`City:Hurry`, `Player:DoHurry`). No BNW screen calls them (the only "hurry" in the UI is the Great Engineer's `MISSION_HURRY`, `UnitPanel.lua` 1218-1230, which is a unit mission, not this table). `CvPlayer::DoHurry` (18426-18456) is the science/culture rush, reachable from Lua only.

## Columns
| Column | Read by | Effect in BNW |
|---|---|---|
| `Type` | type map; `"HURRY_GOLD"` by name | the purchase cost modifier lists |
| `PolicyPrereq` | `processPolicies` (20965-20970) | gives access; empty on both rows |
| `GoldPerProduction` | AI `DoHurry` only (1747) | none (that AI branch does nothing) |
| `ProductionPerPopulation` | pop-rush cost (`CvCity.cpp` 6844-6883), AI | only with access |
| `GoldPerBeaker`, `GoldPerCulture` | `CvPlayer::GetHurryGoldCost`/`DoHurry` (18373-18456); a city cannot use them (5404-5407) | Lua only |
| `Description` | `CvBaseInfo` | not shown by any BNW screen found |

## In 5CAM
The two rows are a leftover of the old "hurry" system. The only one that matters, `HURRY_GOLD`, matters through its **name** as the key of the purchase-cost lists, which 5CAM already offers. A new row could only be unlocked by a policy and then used only by the computer's unhappy pop-rush or by a Lua script. Changing `GoldPerProduction` changes nothing.

---

# Part E. Victories

## Base rows
| ID | Type | Condition flags | VictoryBackground / Audio |
|---|---|---|---|
| 0 | `VICTORY_TIME` | `EndScore`, `Permanent` | `Victory_Score.dds` |
| 1 | `VICTORY_SPACE_RACE` | none (the spaceship is `Project_VictoryThresholds`) | `Victory_Scientific.dds` |
| 2 | `VICTORY_DOMINATION` | `Conquest` | `Victory_Military.dds` |
| 3 | `VICTORY_CULTURAL` | `Influential` | `Victory_Cultural.dds` |
| 4 | `VICTORY_DIPLOMATIC` | `DiploVote` | `Victory_Diplomatic.dds` |
All have `WinsGame` 1; `TargetScore`, `ReligionInAllCities`, `FindAllNaturalWonders`, `PopulationPercentLead`, `LandPercent`, `MinLandPercent`, `NumCultureCities`, `TotalCultureRatio`, `VictoryDelayTurns` 0; `VictoryMovie`, `CityCulture` empty.

## How it is loaded and read
- `PrefetchCollection(GC.getVictoryInfo(), "Victories")` (`CvDllDatabaseUtility.cpp` 318); `CvVictoryInfo::CacheResults` (`CvInfos.cpp` 2609-2663). The exe sees only `Type` and `Description` (`CvDllVictoryInfo.cpp` 81-89).
- **Which victories are on:** the pre-game holds one on/off per row (`CvPreGame.cpp` 1936-1942, 1222-1227). The setup screens list **every row** as a checkbox with its `Description` (`AdvancedSetup.lua` 1208-1226; `MPGameOptions.lua` 1015), so a new row shows up there.
- **The test** (`CvGame::testVictory(eVictory, eTeam)`, `CvGame.cpp` 8411-8730): nothing before turn `MIN_GAME_TURNS_ELAPSED_TO_TEST_VICTORY` (10); then every set condition must hold (AND): End Score 8441-8484, Target Score 8486-8524, Conquest 8526-8560, Diplomacy 8562-8580, Culture 8582-8606, Religion 8608-8652, Natural wonders 8654-8666, Population 8668-8678, Land 8680-8690, `BuildingClass_VictoryThresholds` 8692-8709, `Project_VictoryThresholds` 8711-8727. **A row with no condition at all passes for every team after turn 10** (ties broken at random, 8945-8949).
- **Each turn** (`CvGame::testVictory()`, 8733-8970): every row is tested for every living major team; a pass on a `WinsGame` row ends the game for that team (`setWinner`). A pass on a non-`WinsGame` row places the team in a "competition" and gives victory points (Part F).
- **Domination also has a second path:** `DoTestConquestVictory` (10325-10398, run when a city changes hands, `CvPlayer.cpp` 2497) gives the win to a team holding every original capital, for **every** row with `Conquest` = 1 that is on (the last such row wins), **without** the other conditions of the row.
- **Hard-coded names:** `VICTORY_DIPLOMATIC` (World Congress, `CvVotingClasses.cpp` 2073, 2606, 5088, 5150, 6752), `VICTORY_CULTURAL` (`CvCultureClasses.cpp` 2089), the AI grand strategies `VICTORY_DOMINATION/CULTURAL/DIPLOMATIC/SPACE_RACE` (`CvGrandStrategyAI.cpp` 392, 544, 614, 719, 1036, 1082, 1122); achievements by **IDs 1-4** (`CvGame.cpp` 5825-5828).
- **Screens:** Victory Progress shows exactly five fixed panels found by type name (`VictoryProgress.lua` 160, 254, 430, 516, 576); the top bar's culture tooltip reads `VICTORY_CULTURAL` (`TopPanel.lua` 1051); the end screen picks a background and sound by one of the five type names from an `EndGameTypes` value the exe chooses (`EndGameMenu.lua` 66-73, 150-200; how the exe maps a victory to that value is exe, not in the sources read); the game menu lists the on victories by `Description` (`GameMenu.lua` 363-370); Hall of Fame and Leaderboard show `VictoryStatement` (`HallOfFame.lua` 129, `Leaderboard.lua` 234).

## Columns
| Column | Read | Effect | Notes |
|---|---|---|---|
| `ID`, `Type` | yes | index; five names hard-coded (above) | never rename, renumber or delete base rows |
| `Description` | yes | setup checkbox, game menu, win notification (`CvGame.cpp` 5779-5795) | text |
| `VictoryStatement`, `VictoryBackground`, `Audio` | UI only | Hall of Fame line; end-screen picture and sound for the five base types | art/sound by base type name |
| `Civilopedia` | `CvBaseInfo`, unused | no BNW screen found that reads it | text only |
| `WinsGame` | yes | ends the game, or a "competition" (Part F) | competitions are dead in BNW (Part F) |
| `EndScore` | yes | pass only at max turns with the best score; also picks the Time victory at max turns (8899-8930) | one per game |
| `TargetScore` | yes | needs a target score set for the game; also the winner type when an "ends the game" tech is researched (8836-8880) | no base row has it, and no setup screen sets a target score |
| `Conquest` | yes | no other team has a city; and the capitals path | a new row with it also wins by the capitals path |
| `DiploVote` | yes | team holds the World Congress diplomatic victor (8562-8580) | that victor is set only by a resolution with `DiplomaticVictory`, which needs `VICTORY_DIPLOMATIC` by name |
| `Influential` | yes | culture influential on enough civs (8582-8606) | generic |
| `ReligionInAllCities` | yes | needs `CvCity::GetPlayersReligion` = the owner in every city (8608-8652) | **dead: `SetPlayersReligion` is never called** (`CvCity.cpp` 9065, the only setter; reset to `NO_PLAYER` at 734), so a team with a city never passes; read, not tested |
| `FindAllNaturalWonders` | yes | the team has discovered every wonder on the map (8654-8666) | generic; fails on maps with none |
| `PopulationPercentLead` | yes | population ≥ second-best share + this many points (3640-3684, 8668-8678) | generic |
| `LandPercent`, `MinLandPercent` | yes | land ≥ `LandPercent` − 2 per team ever alive (city-states included), at least `MinLandPercent` (3703-3719, 8680-8690) | generic |
| `VictoryDelayTurns` | read into `CvTeam::getVictoryDelay` (4706-4727) | only Lua calls it; no countdown is ever started | dead |
| `Permanent`, `NumCultureCities`, `TotalCultureRatio`, `CityCulture`, `VictoryMovie` | read in `CacheResults` | **never used** (no getter caller in the DLL; no UI Lua found) | dead |

## Can a mod add a victory?
- **The DLL will test and award it** like any row, and the setup screen lets players switch it on. But: Victory Progress never shows it, no computer player aims at it (strategies are hard-coded to the base names), the end screen is chosen by the exe (unknown for a new row), and the conditions available are only those columns. Offered with those limits said (game test G270).
- Usable conditions for a new row: `PopulationPercentLead`, `LandPercent`/`MinLandPercent`, `FindAllNaturalWonders`, `Influential`, `BuildingClass_VictoryThresholds` rows, and (carefully) `Project_VictoryThresholds`. `Conquest`, `DiploVote`, `EndScore`, `TargetScore` and `WinsGame` 0 each have a trap 5CAM warns about. Never `ReligionInAllCities`, which cannot be met, and never a row with no condition at all.

---

# Part F. Victory points: VictoryPointAwards (VictoryType, VictoryPoints) and SmallAwards

## Base rows
Both tables are **empty**. `Defines`: `NUM_VICTORY_POINT_AWARDS` 5, `VICTORY_POINTS_NEEDED_TO_WIN` 20, `VICTORY_POINTS_PER_ERA` 1. No base technology has `EndsGame`; no building has `VictoryPoints`.

## How they are read
- **VictoryPointAwards:** `select VictoryPoints from VictoryPointAwards where VictoryType == ? order by VictoryPoints desc` into an array of `NUM_VICTORY_POINT_AWARDS` (5) slots (`CvInfos.cpp` 2636-2660), with only a debug assert on the bound: **a sixth row for one victory writes past the array** (memory corruption; read, not tested). Used by `DoPlaceTeamInVictoryCompetition` (`CvGame.cpp` 6590-6610) when a team passes a **non-`WinsGame`** victory: first team gets the biggest award, and so on. No base victory is non-`WinsGame`.
- **SmallAwards** (`CvSmallAwardInfo`, `CvInfos.cpp` 2708-2722): `DoTestSmallAwards` (`CvTeam.cpp` 4839-4958, run at a team's turn and when a city is founded) gives `NumVictoryPoints` once per team when a player has `NumCities` cities or a city of `CityPopulation`, with the `Notification`/`TeamNotification` text. The population loop does not stop at the first city, so **several cities reaching the size in one check add the points several times** (4893-4915; read, not tested).
- **What victory points do:** they are read only when a technology with `EndsGame` is researched (`CvTeam.cpp` 6228-6231 → `CvGame.cpp` 8836-8880): the team(s) with the most points win **with the first `TargetScore` victory**. No base victory has `TargetScore`, so the winner is set with `NO_VICTORY`, which does not end the game (`setWinner` 5761-6556 changes the game state only for a real victory), and the "most points" loop runs over 63 team slots without checking that a team is alive (8857-8880). `VICTORY_POINTS_NEEDED_TO_WIN` and `VICTORY_POINTS_PER_ERA` are read but never used (the era line is commented out, `CvTeam.cpp` 5326-5327). The zero-sum "best wonders/policies/great people" points (`CvGame.cpp` 10412-10560) are never called. **All read, not tested.**
- **Save quirk:** the competition rank table is written with the **special-unit count** (4) instead of the victory count (5) (`CvGame.cpp` 9546 vs 9331), so ranks of victories with ID ≥ 4 are lost on reload (read, not tested).

## In 5CAM
Victory points are a Civ IV-era system with no visible use in BNW. Rows in these two tables change nothing a player sees unless a mod also adds a `TargetScore` victory and an "ends the game" technology, and even then the code above is fragile. 5CAM offers the whole chain and warns when a part of it is missing: `Technologies.EndsGame` alone does not end a BNW game.

---

# Part G. BuildingClass_VictoryThresholds (BuildingClassType, VictoryType, Threshold) and Project_VictoryThresholds

## BuildingClass_VictoryThresholds
- Base: empty. Read per building class with `PopulateArrayByValue(m_piVictoryThreshold, "Victories", "BuildingClass_VictoryThresholds", "VictoryType", "BuildingClassType", …, "Threshold")` (`CvInfos.cpp` 1790; inner join, so a misspelled `VictoryType` is dropped silently, `CvDatabaseUtility.cpp` 218-254).
- Used only in `testVictory` (`CvGame.cpp` 8692-8709): the team must own at least `Threshold` buildings of that class (team count). **An extra AND condition**, shown nowhere (not on Victory Progress, not in the Civilopedia), and the AI does not pursue it.
- Not checked on the capitals path of Domination (Part E), so it does not limit that win.
- **Traps:** a threshold the team cannot reach (a world wonder at 2, a building class no civ can build) makes that victory impossible; on a new no-condition victory it becomes "win by owning N of X".

## Project_VictoryThresholds (ProjectType, VictoryType, Threshold, MinThreshold)
See `projects.md` (Part PV): read by a custom query with **no check on `VictoryType`** (an unknown type writes at index -1 at load); `MinThreshold` is what `testVictory` checks (8711-8727); base = Cockpit 1, Stasis Chamber 1, Engine 1, Booster 3 for `VICTORY_SPACE_RACE`. **Victory Progress draws as many parts as are built, up to `Threshold`** (`VictoryProgress.lua` 484-500), into fixed icons `Booster1-3`, `Cockpit1`, `Chamber1`, `Engine1` (`VictoryProgress.xml`); more parts built than that, with a `Threshold` above those counts, index a missing control (Lua error on that screen; read, not tested), and a project not among the four names is not drawn at all.

---

# Part H. Votes, VoteSources, Vote_DiploVotes (Civ IV leftovers)

- Base: `Votes` one row (`VOTE_SECRETARY_GENERAL`), `VoteSources` two (`DIPLOVOTE_UN`, `DIPLOVOTE_POPE`), `Vote_DiploVotes` one.
- Loaded (`CvDllDatabaseUtility.cpp` 319-320; `CvVoteInfo::CacheResults` `CvInfos.cpp` 6166-6190 reads `Vote_DiploVotes` with `PopulateArrayByExistence`; `CvVoteSourceInfo::CacheResults` 6775-6796) and used only to **size arrays** that nothing reads except save/load (`CvGame.cpp` 1145-1207, 9314-9318, 9534-9538; `CvTeam.cpp` 2667-2685, Lua only; `CvPlayer.cpp` 1111). **None of the getters** (`getPopulationThreshold`, `isSecretaryGeneral`, `getVoteInterval`, `getFreeSpecialist`, `getPolicy`, `getPopupText`, `isVoteSourceType`, …) has a caller in the DLL. No BNW UI Lua reads these tables.
- The BNW World Congress is `CvVotingClasses.cpp` and the `League*`/`Resolution*` tables below. **State 3.**

---

# Part I. The World Congress

## Base rows
- **LeagueSpecialSessions** (4, in era order): Renaissance "Start World Congress" (interval 30, civ 1, host 1, city-state 0), Industrial "Welcome City-States" (25, 2, 1, 1), Modern "Leadership Council" (20, 3, 2, 1), Postmodern "Start United Nations" (10, 4, 2, 2, `UnitedNations` 1, recurring `RESOLUTION_DIPLOMATIC_VICTORY`). All have immediate proposal `RESOLUTION_CHANGE_LEAGUE_HOST` and a `SessionSplashImage`.
- **LeagueNames** (3): `NameKey` `TXT_KEY_LEAGUE_WORLD_CONGRESS_1-3` ("{@1_Ordinal} Congress of {@2_CityName}" and variants).
- **Resolutions** (18): 0 Diplomatic Victory and 1 Choose Host (`NoProposalByPlayer`, voted on a major civ), then 16 yes/no resolutions: embargo city-states, embargo a player, ban a luxury, standing army tax (+25% unit gold), scholars (`MemberDiscoveredTechMod` 20), World's Fair, World Games (needs Radio), ISS (needs Satellites), cultural heritage (+3 culture per world wonder), natural heritage (+5 per natural wonder), non-proliferation (needs Advanced Ballistics), World Religion (`UniqueType`, +2 votes, +50% holy-city tourism, +25% spread), World Ideology (`UniqueType`, Radio, +2 votes, +2 pressure), Arts Funding (+33/−33 great people rates), Sciences Funding (−33/+33), Historical Landmarks (Archaeology, +2 culture on great-person tiles, +4 on landmarks). `AutomaticProposal`, `QuorumPercent`, `OneTimeGold`, `OneTimeGoldPercent`, `RaiseCityStateInfluenceToNeutral`, `GoldPerTurn`, `ResourceQuantity` are 0 on every row.
- **ResolutionDecisions** (10): the names of the hard-coded enum `ResolutionDecisionTypes` in the same order, IDs 0-9 (`CvEnums.h` 1362-1376).
- **LeagueProjects** (3): ISS (850 per player, process `PROCESS_INTERNATIONAL_SPACE_STATION`), World's Fair (350), World Games (720); each names three `LeagueProjectRewards` and an icon in `INTL_PROJECT_ATLAS_EXP2`. **LeagueProjectRewards** (9): ISS: 4 turns of science, a Great Scientist, the ISS building; Fair: 500 golden-age points, 1 free policy, 20 turns of +culture; Games: 3 happiness, 3 happiness + 30 city-state influence, 1 free policy + 20 turns of +tourism. `Processes` has one row per project (no tech, icon index 0 of the same atlas).
- Related, outside these tables: `Technologies.AllowsWorldCongress` (Printing Press), the `LEAGUE_*` and `DIPLO_VICTORY_*` Defines, `Buildings.ExtraLeagueVotes`, `GameSpeeds.LeaguePercent`, `GameOptions` "no leagues".

## Loading
All five are loaded into their own entries (`CvDllDatabaseUtility.cpp` 365-369; `CvVotingClasses.cpp` 9878-10450). **No count is fixed** (enums `LeagueSpecialSessionTypes`, `LeagueNameTypes`, `LeagueProjectTypes`, `LeagueProjectRewardTypes`, `ResolutionTypes` have only `NO_… = -1`, `CvEnums.h` 1337-1360) and loops run to the table size. References between them (`ImmediateProposal`, `RecurringProposal`, `LeagueProjectEnabled`, `RewardTier1-3`, `Process`, `Building`, `FreeUnitClass`, `VoterDecision`, `ProposerDecision`, `TechPrereqAnyMember`, `EraTrigger`) are resolved with the type map, **unchecked**: a misspelling gives -1 ("none"). Saves store a resolution's type as a plain int and a copy of its effects (`CvVotingClasses.cpp` 993-1030); mods are fixed per save anyway.

## How a session works (`CvGameLeagues::DoTurn`, 6651-6758)
- **Founding** (6656-6690, 6832-6924): once some living major civ whose team has an `AllowsWorldCongress` tech has met every other living major civ. Every living player, city-states included, becomes a member; the founder hosts. The governing special session is the one whose `EraTrigger` equals the game era clamped between the earliest and latest triggers in the table; if it is a UN row the league starts as the UN.
- **Game era for triggers** (`LeagueHelpers::GetGameEraForTrigger`, 109-151): the most advanced civ's era minus one, or that era if half the civs are in it.
- **Special sessions** (6692-6745): when the game era passes the last trigger, the session with the **highest table index** whose trigger is ≤ the game era and > the last trigger fires (so rows must be in era order). It shows the splash (`LeagueSplash.lua` 30-49: `SessionSplashImage`, `Description`, `Help`), sets the UN flag if `UnitedNations` (it cannot be undone), and holds an immediate vote on `ImmediateProposal`, proposed by no one with no choice (5254-5316).
- **Regular sessions:** every `TurnsBetweenSessions` × game-speed `LeaguePercent` / 100 turns of the governing session (1976-2008). After a regular session, the governing session's `RecurringProposal` is proposed automatically if it was not voted on this time, **instead of** player proposals; otherwise the members with proposal rights propose (5486-5504). So the UN alternates "world leader" sessions with normal ones.
- **Delegates** (`CalculateStartingVotesForMember`, 3223-3360): `CivDelegates` + extra votes won by leading a failed world-leader vote (`LeadersVoteBonusOnFail`) + `HostDelegates` if host + `CityStateDelegates` per city-state ally + diplomats + `ExtraLeagueVotes` from buildings + World Religion/Ideology votes. **Votes needed for the diplomatic victory** use the delegates of the (last) `UnitedNations` row and the `DIPLO_VICTORY_*` Defines (`CvGame::DoUpdateDiploVictory`, 5038-5130).
- **Passing** (`CvEnactProposal::IsPassed`, 1110-1155): quorum = votes cast / all votes ≥ `QuorumPercent`; then **only three cases exist**: `DiplomaticVictory` (top choice, no tie, enough votes), `ChangeLeagueHost` (always passes), or a `RESOLUTION_DECISION_YES_OR_NO` voter decision passing on Yes. **Any other voter decision on an ordinary resolution can never pass** (it reaches `CvAssertMsg(false…)` and returns false).
- **Effects** (`DoEnactResolution` 5645-5676, `CvActiveResolution::DoEffects` 1222-1446): applied to every member; a resolution with no ongoing effect (`HasOngoingEffects`, 241-304) is not kept (so it cannot be repealed); a `LeagueProjectEnabled` starts the project.

## Resolutions columns
| Column | Effect | Read at | Notes / traps |
|---|---|---|---|
| `VoterDecision` | what members vote on | `IsPassed`; choices `GetChoicesForDecision` (2853-2931); vote screen (`LeagueOverview.lua` 397-398) | **must be `YES_OR_NO`** except for the two special rows |
| `ProposerDecision` | what the proposer picks: none, a member, a major civ, another major civ, a luxury on the map, a founded religion, an ideology (every `PurchaseByLevel` branch) | `CanProposeEnact` (2406-2547); choice icons by decision name (`LeagueOverview.lua` 509-546) | `RESOLUTION_DECISION_CITY` has no choices (never proposable); the effect columns below read the proposer's choice as a player / luxury / religion / ideology, so the decision must match the effect |
| `TechPrereqAnyMember` | any member has the tech | 2497-2525 | |
| `NoProposalByPlayer` | players cannot propose it (only immediate/recurring) | 2419-2428 | |
| `UniqueType` | only one active / proposed of this resolution regardless of choice | 2744, 2824 | |
| `QuorumPercent` | minimum share of votes cast | 1119, 1700 | base 0 |
| `LeadersVoteBonusOnFail` | extra delegates to the top `NUM_LEADERS_FOR_EXTRA_VOTES` when it fails; **only with a member voter decision** | 5437-5462 | world-leader row only |
| `AutomaticProposal` | — | getter only (10391) | **never read** |
| `DiplomaticVictory` | sets the diplomatic victor | 1268-1275; needs `VICTORY_DIPLOMATIC` on (2602-2621) | never on a new row |
| `ChangeLeagueHost` | sets the host | 1277-1284 | never on a new row |
| `OneTimeGold`, `OneTimeGoldPercent` | gold once to **every member** (city-states too) | 1286-1295 | AI does not weigh it |
| `RaiseCityStateInfluenceToNeutral` | each major's influence below neutral with member city-states raised to neutral | 1297-1314 | AI does not weigh it |
| `GoldPerTurn` | gold per turn to every member | 1316-1319 | AI does not weigh it; one-sided for everybody |
| `ResourceQuantity` | + that many of the chosen **luxury** to every member | 1321-1325 | needs `ANY_LUXURY_RESOURCE`; AI does not weigh it |
| `EmbargoCityStates` | no trade routes with city-states | 1326-1329, 3810-3825 | not proposable with no city-states (2624-2632) |
| `EmbargoPlayer` | no trade routes with the chosen major | 3826-3836 | needs a major-civ choice |
| `NoResourceHappiness` | the chosen luxury gives no happiness | 3843-3853; `CvPlayer.cpp` 11018 | needs a luxury choice; off with "no happiness" |
| `UnitMaintenanceGoldPercent` | % unit gold upkeep | 1339-1342 | AI weighs only its sign |
| `MemberDiscoveredTechMod` | % research toward techs any member knows | 3855-3882; `CvPlayer.cpp` 8800-8805 | off with "no science" |
| `CulturePerWonder` | + culture per world wonder in a city | 3913-3929; `CvCity.cpp` 7629 | |
| `CulturePerNaturalWonder` | + culture on worked natural-wonder tiles | 3884-3911; `CvPlot.cpp` 6945 | |
| `NoTrainingNuclearWeapons` | no nuke units can be trained | 3931-3941; `CvPlayer.cpp` 6896 | |
| `VotesForFollowingReligion`, `HolyCityTourism`, `ReligionSpreadStrengthMod` | + delegates if the chosen religion is in most of your cities; +% tourism in its holy city; +% its pressure | 3943-3996; `CvCultureClasses.cpp` 4165; `CvReligionClasses.cpp` 1753 | need a religion choice; off with "no religion" |
| `VotesForFollowingIdeology`, `OtherIdeologyRebellionMod` | + delegates for followers of the chosen ideology; + public-opinion pressure toward it | 3998-4033; `CvCultureClasses.cpp` 3145-3169 | need an ideology choice; pressure counts only for Freedom/Order/Autocracy (`policy-branches.md`); off with "no policies" |
| `ArtsyGreatPersonRateMod`, `ScienceyGreatPersonRateMod` | % rate for Writer/Artist/Musician, and for Scientist/Engineer/Merchant | 4035-4059; `CvPlayer.cpp` 12889-12902 | the six kinds are fixed in code |
| `GreatPersonTileImprovementCulture` | + culture on improvements with `CreatedByGreatPerson` | 1424-1434 | |
| `LandmarkCulture` | + culture on `IMPROVEMENT_LANDMARK` (by name) | 1436-1443 | |
| `LeagueProjectEnabled` | starts that project; not proposable while it runs or once complete | 2527-2541, 5669-5673 | one-time, cannot be repealed |
| `Description`, `Help` | name; **the only description of the effect** (`GetResolutionDetails` 4115-4127) | | base `Help` texts state the numbers ("raised by 25%"), so a changed number needs new text |

**AI:** `CvLeagueAI::AllocateProposals` (9602-9686) considers every resolution and choice; `ScoreVoteChoiceYesNo` (8759-9460) scores each effect column it knows (projects by base name, embargoes, luxury ban, maintenance by sign, tech, wonder culture, nukes, religion, ideology, great people, landmarks). **Columns it does not score** (one-time gold, gold per turn, resource quantity, city-state influence) leave the AI indifferent. The screens are generic: the proposal list is `GetInactiveResolutions` (every row, 2939-2953; `LeagueOverview.lua` 283-330).

## LeagueSpecialSessions columns
| Column | Effect | Trap |
|---|---|---|
| `EraTrigger` | game era that starts it; also the floor/ceiling for founding | rows must be in era order (the highest index wins); a misspelled era is -1 and fires at once |
| `ImmediateProposal` | the vote held at once | must have `ProposerDecision` NONE (proposed with no choice; otherwise `DoProposeEnact` refuses, 2265-2269) |
| `RecurringProposal` | auto-proposed every other session | same rule; `GetTurnsUntilVictorySession` (2071-2140) looks only for the world-leader row |
| `TurnsBetweenSessions` | session interval while it governs | × game speed |
| `CivDelegates`, `HostDelegates`, `CityStateDelegates` | delegates | the UN row's values also set the votes needed to win |
| `UnitedNations` | league becomes the UN (name `TXT_KEY_LEAGUE_UNITED_NATIONS`, `GetName` 1908-1948; diplomatic victory voting) | irreversible; keep on the last row |
| `Description`, `Help`, `SessionSplashImage` | splash and message text; splash picture | picture is art |

## LeagueNames (ID, Type, NameKey)
`UpdateName` (6234-6244) rolls a random row when the host changes (3535); `GetName` (1908-1948) fills `NameKey` with an ordinal key `TXT_KEY_LEAGUE_ORDINAL_<n>` and the host's capital. New rows simply join the pool. `NameKey` text must use the two parameters. Not loaded through `CvBaseInfo` (6008-6014).

## LeagueProjects and LeagueProjectRewards
- **Contributing:** a city "builds" the project's `Process` (`CvPlayer::canMaintain` 7445-7466 allows it only while the project is active; `CvCity::doProcess` 13081-13099 adds the city's production). Cost = `CostPerPlayer` × game-speed and start-era `ConstructPercent` × major civs ever alive (3614-3667).
- **Finishing** (6019-6071): when the total reaches the cost, rewards are given (6073-6232): tier 1 at ≥ `LEAGUE_PROJECT_REWARD_TIER_1_THRESHOLD` (0.5) × per-player cost, tier 2 at ≥ `…TIER_2…` (1.0), tier 3 to the single best contributor (3751-3808); **tiers add up** (tier 3 also gets 2 and 1).
- **Reward columns:** `Building` (built free in the capital, 6131-6143), `Happiness` (6155-6160), `FreeSocialPolicies` (6162-6167), `CultureBonusTurns` and `TourismBonusTurns` (temporary boosts whose size is a Define, 6168-6179), `GoldenAgePoints` (6181-6185), `CityStateInfluenceBoost` (with every met city-state, 6188-6199), `BaseBeakersTurnsToCount` (science of that many past turns, 6201-6214), `FreeUnitClass` (in the capital, 6216-6229). All generic.
- **Hard-coded:** the AI's extra liking for the three base projects by name (8808-8898; a new project gets only the production-strength score); an achievement for topping "every" project (5197-5222); `LeagueOverview.lua` draws project icons as index 0 of `INTL_PROJECT_ATLAS_EXP2` (626, 1538) rather than from the row; `LeagueProjectPopup.lua` shows `ProjectSplashImage` and the reward `Description`/`Help` (89-203); the Civilopedia lists every project (`CivilopediaScreen.lua` 1399-1410, 5078ff). The half-built wonder art (`CvCity.cpp` 1011-1090) and the Civilopedia (`CivilopediaScreen.lua` 3013-3030) look for the project whose tier-3 reward is that building.
- A project needs: a `Process` row (religions-great-works-routes.md), a `LeagueProjects` row, up to three reward rows, and a `Resolutions` row with `LeagueProjectEnabled` = it, `YES_OR_NO`, proposer `NONE`.

## ResolutionDecisions
The DLL compares the decision with the hard-coded enum (`CvEnums.h` 1362-1376); the table only gives the type map the names and IDs, and the UI looks up IDs by name (`LeagueOverview.lua` 45-46, 305; `DeclareWarPopup.lua` 287). A new row has no code; renumbering breaks every resolution. **State 3.**

---

## Summary table

| Table | Read by | What it does in BNW | Main trap |
|---|---|---|---|
| UnitCombatInfos | DLL (key only), UI text | groups units for promotions and bonuses | a new type has no promotions until `UnitPromotions_UnitCombats` rows are added |
| GoodyHuts | DLL by ID from the database, UI | ruin rewards, only if on a difficulty list | popup amounts only for 4 base names; mixing effects skips checks; `MinBarbarians` 0 = none |
| Natural_Wonder_Placement | map-script Lua only | where the 17 base wonders can go | wonder feature without a row shifts every later rule; method numbers 1/2 are Reef/Gibraltar only |
| HurryInfos | DLL | nothing a player sees; `HURRY_GOLD` is a name key | no access without `PolicyPrereq`; columns not used for buying |
| Victories | DLL, setup, end screens | which wins exist and their conditions | no-condition row wins for all; `ReligionInAllCities` dead; screens and AI fixed to 5 names |
| VictoryPointAwards, SmallAwards | DLL | victory points, unused in BNW | >5 awards overflow; double counting; EndsGame path broken |
| BuildingClass_VictoryThresholds | DLL | extra AND condition on a victory | invisible; can make a victory impossible |
| Project_VictoryThresholds | DLL, Victory Progress | the spaceship | see projects.md; more parts built than the screen's icons → Lua error |
| Votes, VoteSources, Vote_DiploVotes | sized arrays only | nothing | — |
| Resolutions | DLL, UI, AI | World Congress proposals and effects | voter decision must be yes/no; proposer decision must match the effect; `Help` carries the numbers |
| ResolutionDecisions | enum mirror | names for the decision enum | never change |
| LeagueSpecialSessions | DLL, splash | eras, delegates, intervals, UN | must stay in era order; immediate/recurring need proposer NONE |
| LeagueNames | DLL | congress name patterns | key needs ordinal and city parameters |
| LeagueProjects, LeagueProjectRewards | DLL, UI, AI | international projects and rewards | needs a Process row and an enabling resolution |

---

## Easily missed
- `Victories.ReligionInAllCities` can never be met: the city's "player's religion" is never set (`CvCity.cpp` 734, 9065).
- A victory row with no condition at all is won by every team after turn 10.
- Victory points do nothing in a normal BNW game, and an "ends the game" technology appears not to end it (no `TargetScore` victory; winner `NO_VICTORY`; the "most points" loop includes dead team slots).
- `VictoryPointAwards` rows beyond 5 per victory write past an array; the victory rank table is saved with the special-unit count.
- Hurry types are never available to anyone in BNW; the `HURRY_GOLD` row matters only as the name the purchase-cost lists hang on, and its `GoldPerProduction` is unused. Building hurry discounts are empire-wide.
- Ancient ruin rewards are read from the database by ID every time, not cached; the reward popup shows an amount only for four base type names; `MinBarbarians` 0 means no barbarians even with a 100% chance.
- `Natural_Wonder_Placement` is never read by the DLL; it is map-script data, and a natural-wonder feature without a placement row shifts the rules of every wonder after it.
- `Votes`, `VoteSources` and `Vote_DiploVotes` are Civilization IV leftovers that BNW loads and never uses.
- A World Congress resolution passes only if its voter decision is yes/no (apart from the world-leader and host votes); one-time effects apply to city-states too and cannot be repealed.

---

# More on victories and the World Congress

`ReligionInAllCities` is never met (`CvCity::SetPlayersReligion`, `CvCity.cpp` 9065, has no caller; 734
resets it; `testVictory` 8632 compares it); a victory with no condition passes for every team from turn 10 (and only if
it is switched on, 8432); the five victory names and achievement IDs hard-coded; the Domination capitals path ignores
every other condition and the lists (10325-10398); Votes, VoteSources and Vote_DiploVotes: every getter has no caller,
only array sizes and save/load; ResolutionDecisions is never loaded as a table by the DLL (decisions are resolved by
type name, `CvVotingClasses.cpp` 10339-10340; Lua reads only `.ID` by name: `LeagueOverview.lua` 306, 400,
`DeclareWarPopup.lua` 287, `TradeLogic.lua` 2772, 2782); `IsPassed`'s three cases (1110-1155); every resolution effect
column and the pick each reads (1233-1258); the 18 base rows' decisions; the LeagueProjects reward columns (6118-6230);
`LeadersVoteBonusOnFail` read only on a failed vote for a civilization (5437-5462); no World Congress count is fixed by
code (the static vectors grow on the heap).

- **TargetScore** can never be met as a condition each turn: it needs `CvPreGame::targetScore()` > 0, which defaults to 0
  and which no setup screen sets (no Assets Lua mentions it; only Lua `Game.SetTargetScore`). Its one use is naming the
  winner when an `EndsGame` technology is researched, and the first `TargetScore` row is used **even when it is switched
  off** (8843-8852).
- **`Technologies.EndsGame`:** researching it only sets a game flag (`CvTeam.cpp`
  6228-6231). Each turn with no other win, the team(s) with the most victory points over **63** team slots (city-states,
  dead and empty slots included; best starts at 0, so with no points all 63 tie) are drawn at random as winner of the
  first `TargetScore` victory. With none (the unmodified game) `setWinner(team, NO_VICTORY)` does not end the game, a
  new "winner" is drawn every turn, and the Time victory at the last turn is skipped (its branch needs `!bEndGame`,
  8884); the game state then goes to over with no victory (8952-8968). With a `TargetScore` row the game ends. What the
  exe shows for a `NO_VICTORY` winner is not in the sources (game test G276).
- **Victory points are shown**, though never counted on a screen: an award's notification and a competition placement's
  (`CvTeam.cpp` 4919-4950, `CvGame.cpp` 6611-6653). `Buildings.VictoryPoints` is a third source (`CvTeam::processBuilding`
  688), and `Buildings.VictoryPrereq` keeps a building out of games without that victory (`CvPlayer.cpp` 7042-7046).
- **SmallAwards** are tested at a team's turn (`CvTeam::doTurn`, 772) and when a city is founded (`CvCity::init`, 568),
  not on research; the city-count loop can also add once per team member.
- **LandPercent** subtracts 2 per team ever alive, **city-states included** (`countCivTeamsEverAlive`, 3782-3798).
  PopulationPercentLead ranks city-state teams too and is capped at 100.
- **The end screen of a new victory** shows the Time victory's picture and sound, the text `TXT_KEY_VICTORY_BANG` and no
  Back button (`EndGameMenu.lua` 186-199); a new row's own `VictoryBackground` and `Audio` are never read. `VictoryMovie`
  and `Civilopedia` have no reader at all.
- **Project_VictoryThresholds:** Victory Progress draws min(`Threshold`, built) icons (`VictoryProgress.lua` 490), so its
  Lua error needs more parts built than the icons, which needs `Projects.MaxTeamInstances` raised too; a part with no row
  in any victory is a nil Lua error (487-489). The screen reads the first row for each part, whatever the victory.
  `Threshold` above 0 also re-tests the victory at once when a part is finished (`CvTeam.cpp` 4305-4311).
- **ImmediateProposal and RecurringProposal are generic:** any resolution whose proposer picks nothing can be held at
  once (5300-5306; the host then stays) or again and again (5344-5354, 5493-5497). One whose proposer picks something
  holds no vote (2265-2269). A recurring resolution that passes and stays in force blocks members' proposals until
  repealed.
- **New special sessions:** among rows with last trigger < era ≤ game era the highest index is held (6695-6710);
  founding takes the lowest-index row of the clamped era (6857-6893), and a gap in eras falls back to Defines. So a new
  row (appended) works only in an era after the Atomic Era's (ERA_POSTMODERN), that is the Information Era or a mod's
  later era. The UN flag is never undone (5276-5279, 6912). A session after the UN with no recurring vote stops World
  Leader votes.
- **League names** use `{@1_Ordinal}` and `{@2_CityName}` (with "@"), and ordinals exist for the 1st to the 10th only.
- **League projects:** a league process still gets `Process_ProductionYields` (`CvCity::processProcess` 6189-6203);
  `canMaintain` checks the process's `TechPrereq` first (NULL passes); two projects on one process both take its
  production. Cost = `CostPerPlayer` × 100 × game-speed and start-era `ConstructPercent` × major civs ever alive. Tier 3
  ties go to the first member. Project icons (`PortraitIndex`, `IconAtlas`) are read only by the Civilopedia; the congress screen's index-0 icon is the default
  of every resolution without a choice icon.
- **An `ANY_LUXURY_RESOURCE` resolution with no luxury effect and no `UniqueType`** can be enacted once per luxury and
  its effects stack: the proposer's pick follows the effects in 5CAM, so it cannot arise.
- **Pictures:** the special-session splash is drawn into a 924 by 560 frame (`LeagueSplash.xml`), a project's popup
  picture at its own size (`SetTextureAndResize`, the game's 939 by 614), the end-screen background into 953 by 531.

---

# What 5CAM offers: victories and the World Congress

- **Victories:** a change area on the five and a new kind (cloned; default the Science victory without its spaceship,
  with a population lead of 30). Every condition the game tests is a box, new and changed: population lead, land share
  and its floor, every natural wonder, influential culture, and also Conquest, DiploVote, EndScore and TargetScore,
  each with the warning for its trap; "Ends the game with a win" (WinsGame). Lists:
  buildings and projects also needed, victory-point awards. Hidden with reasons: ReligionInAllCities (never met), the
  dead columns, Civilopedia, and on a new victory the end-screen picture and sound (never read). A change picks the end
  screen's picture and sound among the game's five.
- **Victory points:** the awards list, a new kind "Victory points
  award", `Buildings.VictoryPoints` and `Buildings.VictoryPrereq` (no game building sets either), and the
  `EndsGame` box worded from the code, with warnings when the chain is incomplete.
- **Resolutions:** a change area on all eighteen and a new kind based on the sixteen voted Yea or Nay. Every effect
  column is offered on both (not only the base numbers); the voter decision is written Yea or Nay and the proposer's
  pick derived from the effects (one source for the new row, a change's re-derived pick and the item view); effects of
  two picks are refused; a tooltip is written from the numbers when there is no new description. `NoProposalByPlayer`
  is offered ("only put to the vote by a special session"). World Leader's `LeadersVoteBonusOnFail` on its change.
- **Special sessions:** a change area and a new kind. Era (order checked), both votes (only
  resolutions picking nothing are offered), delegates, interval, UN flag, texts, and a new session's own announcement
  picture; a change picks one of the game's two.
- **Congress names:** a new kind and a change area; the words carry [number] and [city], written as the game's blanks.
- **League projects and rewards:** change areas and new kinds; a new project writes its own city focus (a copy of its
  base project's, AI wishes included) and its starting resolution (unless one of this mod's starts it), and may import
  its picture; a change picks one of the game's three. The three World Congress city focuses join the city focus change
  area (never a base for a new focus: a copy would belong to no project).
- **Pictures of its own on a change:** a change to a game victory (its end screen, a 953 by 531 frame), special session
  (924 by 560) or project (the game's are 939 by 614) may import a picture instead of picking one of the game's. These
  are picture kinds of art/pictures.ts (`victoryBackground` written
  952 by 532, `sessionSplash` 924 by 560, `projectSplash` 940 by 616: sizes DXT can hold) at the change places of
  areas.ts `CHANGE_ASSETS`, with Fit or Fill like every picture.

---

# Left out of 5CAM

## HurryInfos

State 3 (`tests/db-coverage.test.ts` LEFT_OUT cites this section). No player has access to either hurry: access comes only from a policy named in `PolicyPrereq` (`CvPlayer.cpp` 20965-20970, 18331-18334), and both base rows have none. Buying with gold is priced from Defines, not from this table (`CvCity.cpp` 4769-4798); the `HURRY_GOLD` row is only the name the purchase-cost lists (`Policy_HurryModifiers`, `Building_HurryModifiers`, already offered) are keyed on. The other columns reach only a computer pop-rush or Lua (`CvEconomicAI.cpp` 1711-1784; `CvPlayer.cpp` 18373-18456), and no BNW screen uses them.

## VictoryPointAwards

Not left out. A victory that does not end the game places the first teams to meet it and gives them these points
(`CvGame.cpp` 6590-6653), and a technology with `EndsGame` names the team with the most points the winner of the first
`TargetScore` victory, which ends the game (8834-8880). Offered as a list on a victory, at most five rows (a sixth writes
past the array the game reads them into, `CvInfos.cpp` 2652-2656), with warnings for each missing part of the chain.

## SmallAwards

Not left out, for the same chain: a new kind "Victory points award", written fresh (the table is empty). The
population award can be counted several times in one check (`CvTeam.cpp` 4893-4915), which its hint says.

## Votes

State 3. A Civilization IV table: loaded, used only to size arrays that are saved and never read; none of its getters has a caller (`CvInfos.cpp` 6094-6190; `CvGame.cpp` 1145-1158). The BNW World Congress uses `Resolutions` instead.

## VoteSources

State 3. As `Votes` (`CvInfos.cpp` 6750-6796; `CvGame.cpp` 1153-1207; `CvTeam.cpp` 2667-2685).

## Vote_DiploVotes

State 3. Read into `CvVoteInfo` (`CvInfos.cpp` 6187) whose result nothing reads.

## ResolutionDecisions

State 3. The names of the hard-coded enum `ResolutionDecisionTypes` (`CvEnums.h` 1362-1376); the code compares numbers with the enum, and the UI finds IDs by name (`LeagueOverview.lua` 45-46, 305). A new row has no code behind it; renumbering changes every resolution's meaning.

---

# More on unit types, ruins, natural wonders and hurrying

- **Where each rule is read:**
  - UnitCombatInfos rows are plain `CvBaseInfo` (`CvGlobals.cpp` 2716-2733); `IsPromotionValidForUnitCombatType` (`CvGameCoreUtils.cpp` 224-245) refuses every promotion to a unit with no type and any promotion whose `UnitPromotions_UnitCombats` rows lack the unit's type. A new unit type copies only the promotion rows of its base (by `UnitCombatType`), nothing else.
  - `canReceiveGoody` (`CvPlayer.cpp` 5521-5855): XP refused in the first 10 turns or for a unit that can take no promotion; `PantheonFaith` and `ProphetPercent` return at once after turn 20 (5559-5584), skipping every later check; population refused with no city or an unhappy empire; at least 2 camps for the camps reward; units with `Combat` > 0 (the Scout included) refused before turn 20 and in any multiplayer game; workers need a technology whose build makes an improvement or route and the worker cap; found-city units refused to a no-annexing civilization (Venice) or a human in a one-city challenge; barbarians refused with the option off, no city, or a lone city within 8 − 1 = 7 plots.
  - `receiveGoody` (5857-6397): gold = `Gold` + `NumGoldRandRolls` × `getJonRandNum(GoldRandAmount)` (0 … `GoldRandAmount` − 1; a 0 gives 0, `CvRandom::get`), **not scaled by game speed**; culture and faith × the speed's percent, and only when above 0; the popup gets gold, else culture, else faith (6378-6395).
  - `GoodyHutPopup.lua` (BNW copy, 23-31): only `GOODY_GOLD`, `GOODY_CULTURE`, `GOODY_PANTHEON_FAITH` and `GOODY_PROPHET_FAITH` pass the number into the text.
  - `doGoody` (6399-6484) reads the player's own difficulty's list; computer players play at `AI_HANDICAP` = `HANDICAP_AI_DEFAULT` (`PostDefines`; `CvPreGame.cpp` 2113).
  - The natural-wonder rules, the weighted draw (`OccurrenceFrequency` tickets, 5915-5960; 0 = never drawn) and the six-size table (6058-6067).
  - HurryInfos: access only through a policy equal to `PolicyPrereq` (`CvPlayer.cpp` 20965-20970, 18331-18334); purchase cost looks up `HURRY_GOLD` by name (`CvCity.cpp` 4769-4798).
- **A trap:** a feature that is not one of the 17 but has `NaturalWonder` set (a change to Forest, say) joins `wonder_list` with no placement row; `table.insert(self.xml_row_numbers, nil)` adds nothing (Lua 5.1), so every per-wonder rule list is one short and every wonder after it reads the next one's rules, the last none (5850-5863, 5676ff; read, not tested: game test G195). 5CAM warns on such a change.

## What 5CAM offers of them

- **UnitCombatInfos (state 1):** a new kind "Unit type", based on a game unit type, whose list "Promotions it can take" is the game's `UnitPromotions_UnitCombats` rows by unit type (`src/core/schema/listTables.ts`); every unit-type picker offers this mod's; a change to a game unit type renames it and edits that list. Game test G190.
- **GoodyHuts (state 1):** a change area over the 20 rewards and a new kind "Ancient ruin reward", with "On these difficulty levels" (the game's `HandicapInfo_Goodies` rows by reward), required (warned when empty); a difficulty level's reward picker offers this mod's rewards. Game tests G191-G194.
- **Natural_Wonder_Placement (state 2):** a change area over the 17 wonders, every rule but the two special-method numbers; no new rows (a new wonder needs a feature with art: the area's note says so and names the closest). Game tests G195, G196.
- **HurryInfos (state 3):** left out with the section above; the purchase-cost lists offer only Gold and warn at a Population row; the building list's hint says the cut applies in every city. Game test G197.
