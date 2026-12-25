# How unmodified BNW game code reads Terrains, Features and Specialists

## Source used (read this first)

- The game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer; no change after it was found that matters here.
- `BASE/` stands for its folder `CvGameCoreDLL_Expansion2/`. Line numbers are of that version. The enums are in `CvGameCoreDLLUtil/include/CvEnums.h` of the same code (called `ENUMS` below).
- Base rows: `docs/reference/civ5db/Terrains.csv`, `Features.csv`, `Specialists.csv`; defines from `Defines.csv` / `PostDefines.csv` there.
- **Scope:** DLL only. The exe (renderer, sound, WorldBuilder) and the Lua UI and map scripts are not in this source. The Lua UI and map scripts can read any database column through `GameInfo`, so "no DLL consumer" means "does nothing in the game rules this DLL runs"; it does not mean that no screen or map script reads it. Where that is the case it says **not in the game code read**.

## Shared facts for these three tables

- **Common columns** (`CvBaseInfo::CacheResults`, `BASE/CvInfos.cpp` 47-77): `ID`, `Type`, `Civilopedia`, `Strategy`, `Help`, `Description` (text key, localised at load). `Description` is the name shown in notifications (e.g. the "found a natural wonder" message, `CvPlot.cpp` 8074-8077). Specialists also go through `CvHotKeyInfo::CacheResults` (491-525), which reads `Help` again and hot-key columns these tables do not have.
- **Not read by the DLL at all** for these three tables: `Button`, `PortraitIndex`, `IconAtlas` (all three), Terrains `GraphicalOnly`, Specialists `GreatPeopleTitle`. Grep of the whole source finds no read of these names for these classes. They are for the exe or Lua UI.
- **Fixed IDs in the code.** `ENUMS` 1022-1037 hard-codes `TERRAIN_GRASS`=0 … `TERRAIN_COAST`=5, `TERRAIN_OCEAN`=6, `TERRAIN_MOUNTAIN`=7, `TERRAIN_HILL`=8, and 1168-1182 hard-codes `FEATURE_ICE`=0, `FEATURE_JUNGLE`=1, `FEATURE_MARSH`=2, `FEATURE_OASIS`=3, `FEATURE_FLOOD_PLAINS`=4, `FEATURE_FOREST`=5, `FEATURE_FALLOUT`=6. The DLL uses these numbers directly (examples: ocean-impassable checks `CvEconomicAI.cpp` 2822, `CvArmyAI.cpp` 488; hill promotion bonuses `CvUnit.cpp` 10214 and 10372; forest/jungle in movement 91, AI and site evaluation; ice in `CvGame.cpp` 11048). Some code also compares Type strings (`"FEATURE_FOREST"` in `CvUnitMission.cpp` 129-159, the natural-wonder names in `CvMap.cpp` 1583-1607, `"FEATURE_FOUNTAIN_YOUTH"`/`"FEATURE_EL_DORADO"` achievements in `CvPlot.cpp` 8233-8235). Defines also name rows: `LAND_TERRAIN`=grass, `DEEP_WATER_TERRAIN`=ocean, `SHALLOW_WATER_TERRAIN`=coast, `NUKE_FEATURE`=fallout, `DEFAULT_SPECIALIST`=citizen (`PostDefines.csv`). **So the Type and ID of a base row must never change, and base rows must not be deleted.** New rows get new IDs after the base ones and are safe.

---

# Terrains

How a tile is built: a plot has a **plot type** (land, hills, mountain, ocean) and a **terrain**. A hill is grassland/plains/… with plot type HILLS; a mountain is plot type MOUNTAIN. `TERRAIN_HILL` and `TERRAIN_MOUNTAIN` rows are never a plot's terrain in normal play: they exist as keys (e.g. `UnitPromotions_Terrains` rows on `TERRAIN_HILL` are applied to any hills plot, `CvUnit.cpp` 10214, 10372) and for art. Base Movement is 1 for every terrain.

## Gameplay a mod maker would change

### T1. Movement
1. **Read:** `CvInfos.cpp` 5310 → `getMovementCost`.
2. **Effect:** `CvUnitMovement::GetCostsForMove` (`BASE/CvUnitMovement.cpp` 32): the move cost to **enter** a tile with **no feature** is the terrain's Movement; on a tile with a feature, the feature's Movement is used instead. Then +1 for hills (`HILLS_EXTRA_MOVEMENT`, not in a city), minus the unit's `ExtraMoveDiscount` (minimum 1), +1 for a river crossing, halved for double-move promotions, and capped at the unit's full move allowance (line 70), so a unit with full moves can always enter. Roads override it. Also used for AI road-building weights (`CvAStar.cpp` 2518). Applies to land and naval units alike.
3. **Kind:** int, movement points (1 = one move).
4. **Traps:** **ignored on any tile with a feature** (forest, jungle, marsh, flood plains …). 0 makes entering free (iRegularCost 0 skips the "minimum 1" step). Example: all base terrains 1.

### T2. Defense
1. **Read:** 5314 → `getDefenseModifier`.
2. **Effect:** `CvPlot::defenseModifier` (`BASE/CvPlot.cpp` 2744-2770): "Can only get Defensive Bonus from ONE thing". Hills or mountain give `HILLS_EXTRA_DEFENSE` (25); else a feature gives the feature's Defense; **else** the terrain's Defense, plus `FLAT_LAND_EXTRA_DEFENSE` (0) on land. Improvement defense (fort) is added after. Used for the defender's combat strength (`CvUnit::GetMaxDefenseStrength` 10319-10323, ranged defender 10708-10712) and AI path/tactics weights. A unit with "no defensive bonus" ignores positive values, but negative values always apply.
3. **Kind:** int, percent combat modifier for the unit standing on the tile.
4. **Traps:** used only on flat tiles **with no feature**; on hills the 25 replaces it. Applies on water tiles too (naval defenders). Example: all base terrains 0.

### T3. Impassable
1. **Read:** 5305 → `isImpassable`.
2. **Effect:** `CvPlot::updateImpassable` (`BASE/CvPlot.cpp` 10553-10575) sets the plot's impassable flag from the terrain **only if the tile has no feature**, otherwise from the feature. An impassable plot: units cannot enter unless they have a "can move impassable" promotion or move-all-terrain (`CvUnit::canEnterTerrain` 2147-2152); yields 0 unless the feature is a natural wonder (`CvPlot.cpp` 6875-6881); no improvement (1984); never fresh water (1087); a city cannot be founded on it (`CvSiteEvaluationClasses.cpp` 82); trade-route and AI pathing avoid it (`CvAStar.cpp` 1970, 3848 …); natural-wonder-style "chokepoint" score for AI sites.
3. **Kind:** bool.
4. **Traps:** **a feature replaces it either way**: an impassable terrain with a passable feature on it becomes passable. This is the plot flag, not the per-unit `UnitPromotions_Terrains.Impassable` (that is how ocean is closed to early boats). Example: all base terrains 0 (ice and natural wonders are impassable through Features).

### T4. Found / FoundCoast / FoundFreshWater
1. **Read:** 5306-5308.
2. **Effect:** `CvCitySiteEvaluator::CanFound` (`BASE/CvSiteEvaluationClasses.cpp` 103-136): a city may be founded on the tile if **any** of: `Found`; `FoundCoast` and the tile is coastal land; `FoundFreshWater` and the tile has fresh water (river, lake, or next to an AddsFreshWater feature). Water tiles are always refused (131), as are impassable and mountain tiles and features with `NoCity`. Used by human and AI settlers and start-site evaluation.
3. **Kind:** bool ×3 (OR-ed).
4. **Traps:** only the founding tile itself is checked. With all three 0, the terrain can never hold a city. Example: grass/plains/desert/tundra/snow Found=1; coast/ocean 0; FoundCoast and FoundFreshWater are 0 on every base row.

### T5. BuildModifier
1. **Read:** 5313.
2. **Effect:** `CvPlot::getBuildTime` (`BASE/CvPlot.cpp` 2456-2457): `time *= max(0, BuildModifier + 100) / 100`, after the build's base time, tech time changes and BuildFeatures time, before game-speed and start-era percents. Applies to every build (improvements, roads, chopping) on that terrain.
3. **Kind:** int, percent (+50 = 50 % slower, −50 = twice as fast).
4. **Traps:** −100 or less gives time 0 (what a 0-time build does was not checked). Hills/mountains have no own row in play, so you cannot make "hills slower" with it. Example: all base 0.

### T6. SeeFrom / SeeThrough
1. **Read:** 5311-5312.
2. **Effect:** sight heights. `CvPlot::seeFromLevel` (`BASE/CvPlot.cpp` 1283-1320) = terrain SeeFrom (or `RECON_VISIBILITY_RANGE`×2 = 12 when the plot is reconned) + 2 on a mountain, +1 on hills, +1 on water. `CvPlot::seeThroughLevel` (1325-1353) = terrain SeeThrough + feature SeeThrough + 2 mountain, +1 hills, +1 water. A tile blocks the view (and ranged attack line of sight, `CvUnit.cpp` 17787 → `CvPlot::canSeePlot` → `CvTargeting`) for an observer whose see-from level is lower than its see-through level (`CvTargeting.cpp` 183 etc., `CvPlot.cpp` 1365-1371).
3. **Kind:** int, height levels.
4. **Traps:** SeeFrom belongs to the observer's tile, SeeThrough to the tiles in between. Raising SeeThrough of a common land terrain blocks sight everywhere it is. Example: land terrains 1/1, coast and ocean 0/0 (the water +1 makes them 1/1).

### T7. InfluenceCost
1. **Read:** 5315.
2. **Effect:** `InfluenceCost` path cost (`BASE/CvAStar.cpp` 2118-2165), used by `CvMap::calculateInfluenceDistance` (`CvMap.cpp` 1322). Per step to a tile: river crossing +1 (`INFLUENCE_RIVER_COST`); mountain = 3 instead of everything; else hills +1, + terrain InfluenceCost + feature InfluenceCost. **Each step is clamped to 1..3**, +15 if it crosses another civ's land. The first step out of the city costs 1 regardless (`USE_FIRST_RING_INFLUENCE_TERRAIN_COST` = 0). The total is used (a) to choose which tile culture claims next (`CvCity::GetBuyablePlotList` 10741: lower is claimed first, before tie-breakers for resources, natural wonders, yield), and (b) the gold price to buy a tile (`CvCity::GetBuyPlotCost` 10927-10945: cost factor = 100 + distance×100/3 %).
3. **Kind:** int, path-cost points (may be negative).
4. **Traps:** the 1..3 clamp per step makes large values pointless: anything above 3 acts like 3 and anything giving ≤1 acts like 1. Terrain and feature values add. Example: grass/plains 1, desert/tundra/snow/coast 2, ocean 3.

## Map placement and engine-internal

### T8. Water
1. **Read:** 5304 → `isWater`; also given to the exe (`CvDllTerrainInfo.cpp` 92).
2. **Effect:** **ties the terrain to the plot type.** `CvPlot::setTerrainType` (`BASE/CvPlot.cpp` 5504-5508): if the new terrain's Water differs from the plot's current water state, the plot type is switched to OCEAN or LAND. `CvPlot::setPlotType` (5261-5280) does the reverse: a plot whose type changes is given `SHALLOW_WATER_TERRAIN`, `DEEP_WATER_TERRAIN` or `LAND_TERRAIN` when the terrain's Water disagrees. Everything "water" in play (embarking, naval movement, sea yields, no cities) then follows the plot type.
3. **Kind:** bool.
4. **Traps:** **never change it on a base row.** Coast/ocean with Water=0, or grass with Water=1, makes the map turn land into sea (or sea into land) as it is built, and the setPlotType/setTerrainType pair can fight. Note the base data has **Water=1 on TERRAIN_MOUNTAIN and TERRAIN_HILL**: harmless only because plots never get those terrains; a script that sets a plot's terrain to TERRAIN_HILL would turn it into ocean. A new land terrain must have Water=0; a new water terrain Water=1, and it will only appear if a map script places it.

### T9. Type, ID
Engine identity; see "Fixed IDs" above. New rows only.

## Art, sound, text, UI

### T10. ArtDefineTag, EffectTypeTag, WorldSoundscapeAudioScript
- **Read:** 5302, 5334, 5317-5326. ArtDefineTag and EffectTypeTag are stored and handed to the exe (`CvDllTerrainInfo.cpp` 97, 107). WorldSoundscapeAudioScript is turned into an audio id at load (`gDLL->GetAudioTagIndex`); NULL only logs a warning. **Art/sound only.** A new terrain needs a working ArtDefineTag (an `ArtDefine_*`/terrain art entry), which is exe territory, not checked here. Examples: grass `ART_DEF_TERRAIN_GRASS`, `DIRT`, `ASSS_AMBIENCE_GRASSLANDS`.

### T11. Description, Civilopedia
Text keys (CvBaseInfo). UI only.

### T12. Button, PortraitIndex, IconAtlas, GraphicalOnly
**Not read by the DLL.** Not in the game code read (exe/Lua UI; GraphicalOnly presumably tells the WorldBuilder/UI that hill and mountain are not paintable terrains). Base: GraphicalOnly=1 only on MOUNTAIN and HILL.

## Changing a base Terrain row: safe or not

- **Safe to change:** Movement, Defense, BuildModifier, InfluenceCost, SeeFrom, SeeThrough, Found/FoundCoast/FoundFreshWater, Description/Civilopedia. Each takes effect at game load (cached in CvTerrainInfo).
- **Risky:** Impassable on a land terrain (whole regions become unworkable and unpassable; AI does not plan for it).
- **Breaks the game:** Water, Type, ID; deleting a row. Art columns can break rendering.

---

# Features

Features are placed by map scripts (Lua, not in this source) and by the game itself only for fallout (nukes, `NUKE_FEATURE`). Many columns are **Civ IV leftovers that the BNW DLL loads and never uses**.

## Gameplay a mod maker would change

### F1. Movement
1. **Read:** `CvInfos.cpp` 5002.
2. **Effect:** `CvUnitMovement.cpp` 32: on a tile with a feature, the **feature's Movement replaces the terrain's** as the cost to enter (then hills +1, river +1 etc., as Terrain T1).
3. **Kind:** int, movement points.
4. **Traps:** replaces, not adds. Irrelevant on impassable features. Example: forest and jungle 2, marsh 3, others 1.

### F2. Defense
1. **Read:** 5004.
2. **Effect:** `CvPlot::defenseModifier` (2757-2761): used only when the tile is **not hills or mountain**. Then it replaces the terrain's value.
3. **Kind:** int, percent combat modifier for the defender on the tile.
4. **Traps:** a forest on a hill gives 25 (from the hill), not 50. Negative values hit units even when they ignore defensive bonuses. Example: forest and jungle 25, marsh and fallout −15, oasis and flood plains −10.

### F3. Impassable
1. **Read:** 5033.
2. **Effect:** as Terrain T3: on a tile with this feature the plot's impassable flag is the feature's (`CvPlot.cpp` 10571-10572). Impassable: no entering without a special promotion, yield 0 unless NaturalWonder, no improvements, no city, not fresh water itself, not nuked.
3. **Kind:** bool.
4. **Traps:** replaces the terrain's flag. Natural wonders are impassable yet workable (the yield code exempts NaturalWonder, `CvPlot.cpp` 6877-6881). Example: Ice and all 17 natural wonders 1; jungle, marsh, oasis, flood plains, forest, fallout, atoll 0.

### F4. SeeThrough
1. **Read:** 5003.
2. **Effect:** added to the terrain's see-through level (`CvPlot.cpp` 1333-1336), so it blocks sight and ranged line of sight behind it. When sight is spread, the outermost extra ring ignores the feature (`seeThroughLevel(thisRing != iRangeWithOneExtraRing)`, 1480). Also AI exploration scoring (`CvEconomicAI.cpp` 1038).
3. **Kind:** int, height levels (added).
4. **Example:** forest and jungle 1 (they block like a hill), natural wonders mostly 2 (like a mountain), marsh/oasis/reef 0.

### F5. InfluenceCost
1. **Read:** 5005. **Effect:** added to the terrain's InfluenceCost in border growth and tile-buy cost; see Terrain T7 (same clamp 1..3 per step). **Kind:** int, may be negative.
2. **Example:** ice 3, forest/jungle/marsh 1, oasis/flood plains/atoll −1, natural wonders −3 (claimed early).

### F6. YieldNotAdditive
1. **Read:** 5026.
2. **Effect:** `CvPlot::calculateNatureYield` (`BASE/CvPlot.cpp` 6999-7006): if set, the tile's yield so far (terrain `Terrain_Yields`, religion terrain bonus, hills/mountain/lake changes) is **replaced** by the feature's yield (`Feature_YieldChanges` plus trait/league/religion/natural-wonder bonuses). If not set, the feature's yield is added. Resources and river/hills changes are added after either way.
3. **Kind:** bool.
4. **Traps:** with YieldNotAdditive=1 and no `Feature_YieldChanges` rows the tile yields nothing from terrain. Example: forest and all natural wonders 1 (forest is 1F1P whatever the grass/plains under it); jungle, marsh, oasis, flood plains 0 (they add).

### F7. Rough
1. **Read:** 5038; copied to the plot when the feature is set (`CvPlot.cpp` 5555-5559).
2. **Effect:** a tile is "rough ground" if hills, mountain, or its feature is Rough (`CvPlot.h` 427-437), and "open ground" otherwise (397-401). That picks which promotion modifiers apply: rough/open attack, defense and ranged attack (`CvUnit.cpp` 10186-10197, 10345-10356, 10600-10606), and `RoughTerrainEndsTurn` units lose all moves entering it (`CvUnitMovement.cpp` 47).
3. **Kind:** bool.
4. **Example:** forest, jungle and natural wonders 1; marsh, oasis, flood plains, ice, fallout, atoll 0 (open).

### F8. NoImprovement
1. **Read:** 5035.
2. **Effect:** `CvPlot::canHaveImprovement` (`BASE/CvPlot.cpp` 1994-2000): no improvement can be built while the feature is there. Also barbarian-camp placement (`CvBarbarians.cpp` 390), AI (`CvPlayerAI.cpp` 1459) and archaeology site weighting (`CvGame.cpp` 11054).
3. **Kind:** bool.
4. **Traps:** a build that removes the feature first (scrub fallout) still works, because removal is a separate build. Example: oasis, fallout, atoll and natural wonders 1; forest, jungle, marsh, flood plains, ice 0.

### F9. NoCity
1. **Read:** 5034. **Effect:** `CanFound` (`CvSiteEvaluationClasses.cpp` 86-92): no city on a tile with this feature. **Kind:** bool. **Example:** all base 0 (impassable features are blocked by the impassable rule instead).

### F10. AddsFreshWater
1. **Read:** 5032.
2. **Effect:** `CvPlot::isFreshWater` (`BASE/CvPlot.cpp` 1083-1121): the tile and its neighbours count as fresh water if any of them (range 1) has such a feature. Fresh water then matters for `FoundFreshWater`, improvements that need or gain from fresh water, buildings with `FreshWater`, AI site value.
3. **Kind:** bool.
4. **Traps:** water, impassable and mountain tiles never count as fresh water themselves (1087), so Lake Victoria (impassable) gives fresh water only to its neighbours. Example: oasis and Lake Victoria 1.

### F11. TurnDamage
1. **Read:** 5007.
2. **Effect:** `CvUnit::doTurn` (`BASE/CvUnit.cpp` 1647-1654): each turn a unit **ends its turn on** the feature it takes this much damage (`changeDamage`, which can kill: `setDamage` → `kill`). AI pathing would weight it by `PATH_DAMAGE_WEIGHT`, which is 0, so the AI does not avoid it.
3. **Kind:** int, hit points (units have 100). Negative heals (not tested).
4. **Example:** all base 0 (fallout does no turn damage in BNW data).

### F12. InBorderHappiness
1. **Read:** 5012.
2. **Effect:** `CvPlayer::GetHappinessFromNaturalWonders` (`BASE/CvPlayer.cpp` 10955-10986): for **every tile the player owns** with this feature (any feature, not only wonders) the player gets this much happiness, multiplied by the trait's `NaturalWonderYieldModifier` when that is above 0. Recomputed whenever happiness is.
3. **Kind:** int, happiness per owned tile; only values above 0 count.
4. **Traps:** on a common feature (forest) it would give happiness per forest tile owned. Example: Fountain of Youth 10, Old Faithful 3, Sri Pada and Mt. Kailash 2.

### F13. NaturalWonder
1. **Read:** 5039; given to the exe (`CvDllFeatureInfo.cpp` 117).
2. **Effect:** many: the tile is workable while impassable (`CvPlot.cpp` 6877); trait and religion natural-wonder yields apply (6963-7000, `CvReligionClasses.cpp` 5179); discovering it gives the team +1 counted wonder → `HAPPINESS_PER_NATURAL_WONDER` (1) happiness per wonder discovered by the team, notification and popup (`CvPlot.cpp` 8062-8100, `CvPlayer.cpp` 10942-10953); FirstFinderGold and AdjacentUnitFreePromotion work only with it; map/area wonder counts (5560-5577); border growth grabs it early (`CvCity.cpp` 10805); culture from worked wonder tiles counted for tourism (`CvCultureClasses.cpp` 4871); AI site scores. `CvMap::DoPlaceNaturalWonders` (`CvMap.cpp` 1558, a Lua-callable fallback placer) places every feature with this flag.
3. **Kind:** bool.
4. **Traps:** turning it on for an ordinary feature gives happiness per discovery and makes every such tile a "natural wonder" for traits and beliefs. Example: the 17 wonders 1.

### F14. FirstFinderGold
1. **Read:** 5011.
2. **Effect:** `CvPlot::setRevealed` (`BASE/CvPlot.cpp` 8113-8195): only for NaturalWonder features; the first **major civ team** to reveal it gets this gold, plus trait finder gold, scaled by `BarbCampGold` of Prince ÷ the game's handicap, split equally between team members. Later finders get only trait gold.
3. **Kind:** int, gold.
4. **Traps:** ignored unless NaturalWonder=1. Example: El Dorado 500.

### F15. AdjacentUnitFreePromotion
1. **Read:** 5016-5017 (`Promotions.Type`, a bad name gives none silently).
2. **Effect:** `CvUnit::setXY` (`BASE/CvUnit.cpp` 13180-13193): a unit that moves next to a NaturalWonder tile with this column gets the promotion **permanently**, if the unit has a combat class and the promotion is valid for its unit combat (`UnitPromotions_UnitCombats`).
3. **Kind:** Type of UnitPromotions.
4. **Traps:** ignored unless NaturalWonder=1; civilians never get it. Example: Fountain of Youth `PROMOTION_FASTER_HEAL`, Kilimanjaro `PROMOTION_ALTITUDE_TRAINING`.

### F16. NukeImmune
1. **Read:** 5037. **Effect:** `CvUnitCombat` nuke (`BASE/CvUnitCombat.cpp` 1957-1968): a nuked land tile with a feature becomes fallout (always at ground zero, 50 % `NUKE_FALLOUT_PROB` around) unless the feature is NukeImmune. Impassable tiles are skipped anyway. **Kind:** bool. **Example:** all base 0.

### F17. StartingLocationWeight
1. **Read:** 5001.
2. **Effect:** `CvCitySiteEvaluator::ComputeStrategicValue` (`BASE/CvSiteEvaluationClasses.cpp` 1031-1038): added to the strategic score of a candidate city site for each **ring-1** tile with this feature. Used by AI settlers (`SETTLER_STRATEGIC_MULTIPLIER` 1) and the DLL's start-site scorer (`START_AREA_STRATEGIC_MULTIPLIER` 1, 1185).
3. **Kind:** int, score points. **AI / start placement only.**
4. **Traps:** whether BNW map scripts use the DLL start positioner or their own Lua start placement is not in the code read. Example: jungle and marsh −10.

### F18. AdvancedStartRemoveCost
1. **Read:** 5006. **Effect:** Advanced Start only: extra points to place an improvement whose build removes this feature (`BASE/CvPlayer.cpp` 20531-20535). **Kind:** int, advanced-start points. **Example:** all base 0.

## Map placement

### F19. NoCoast, NoRiver, NoAdjacent, RequiresFlatlands, RequiresRiver (and Feature_TerrainBooleans)
1. **Read:** 5027-5031. Also handed to the exe (`CvDllFeatureInfo.cpp` 92-112).
2. **Effect:** only `CvPlot::canHaveFeature` (`BASE/CvPlot.cpp` 3894-3965), which **no DLL code calls**; Lua map scripts reach it as `Plot:CanHaveFeature` (`Lua/CvLuaPlot.cpp` 292). NoCoast: not on coastal land; NoRiver: not on a river tile; RequiresFlatlands: not on hills; NoAdjacent: not next to the same feature; RequiresRiver: only on a river tile. canHaveFeature also refuses mountains, cities, a tile that already has a feature, and a terrain not listed in `Feature_TerrainBooleans`.
3. **Kind:** bool each. **Map generation only**; never re-checked once a feature is placed.
4. **Example:** oasis NoCoast/NoRiver/NoAdjacent/RequiresFlatlands 1; flood plains RequiresRiver 1, RequiresFlatlands 1; marsh RequiresFlatlands 1.

### F20. AppearanceProbability, DisappearanceProbability, Growth, GrowthTerrainType, OccurrenceFrequency
1. **Read:** 5008-5010, 5013, 5019-5023 into members with getters, but **no DLL code calls those getters** (grep: no consumers; no feature-growth or random-appearance code exists in this DLL; `CvMapGenerator.cpp` has no feature code).
2. **Effect:** **read but unused by the DLL** (Civ IV feature growth/spread). If a map script reads them (e.g. OccurrenceFrequency for natural-wonder counts, AppearanceProbability for oasis/flood plains), that is not in the code read.
3. **Kind:** ints; GrowthTerrainType is Type of Terrains.
4. **Example:** forest Growth 8, jungle Growth 16 with GrowthTerrainType TERRAIN_PLAINS; oasis AppearanceProbability 500; flood plains 10000; fallout DisappearanceProbability 500 (fallout does **not** vanish by itself in this DLL); natural wonders OccurrenceFrequency 10 (Fountain of Youth 1, El Dorado 2).

## Art, sound, text, UI

### F21. VisibleAlways
Read (5036), **no consumer** (getter has no caller). Not in the game code read beyond that. All base 0.

### F22. ArtDefineTag, EffectTypeTag, WorldSoundscapeAudioScript
Art and sound, handed to the exe (`CvDllFeatureInfo.cpp` 122-132); soundscape resolved at load. Example: forest `ART_DEF_FEATURE_FOREST`, `LEAVES`, `ASSS_AMBIENCE_FOREST`.

### F23. EffectType, EffectProbability
Read (5041, 5025) but **no getter caller and not given to the exe interface**; the exe may read the row itself (not in the code read). Example: forest and jungle `EFFECT_BIRDSCATTER`, 15.

### F24. Description, Civilopedia, Help, PortraitIndex, IconAtlas
Text keys (Description used in natural-wonder notifications); PortraitIndex/IconAtlas not read by the DLL. UI only.

## Engine-internal

### F25. Type, ID
See "Fixed IDs". Also `Clearable` is not a column: `CvGame` sets it at start for every feature some build can remove (`CvGame.cpp` 880-900).

## Changing a base Feature row: safe or not

- **Safe:** Movement, Defense, SeeThrough, InfluenceCost, YieldNotAdditive (with matching Feature_YieldChanges), Rough, NoImprovement, NoCity, AddsFreshWater, TurnDamage, InBorderHappiness, FirstFinderGold/AdjacentUnitFreePromotion (on wonders), NukeImmune, StartingLocationWeight, AdvancedStartRemoveCost, text.
- **Does nothing in the DLL:** AppearanceProbability, DisappearanceProbability, Growth, GrowthTerrainType, OccurrenceFrequency, VisibleAlways, EffectType, EffectProbability.
- **Map generation only** (no effect on a running game): NoCoast, NoRiver, NoAdjacent, RequiresFlatlands, RequiresRiver.
- **Risky:** Impassable (e.g. impassable forest walls off land; a passable natural wonder lets units stand on it), NaturalWonder on a common feature (happiness per discovery, wonder counts, beliefs).
- **Breaks the game:** Type, ID, deleting a row (hard-coded IDs, `NUKE_FEATURE`).

---

# Specialists

`SPECIALIST_CITIZEN` (ID 0, `DEFAULT_SPECIALIST`) is the unemployed citizen; the others fill building slots (`Buildings.SpecialistType`/`SpecialistCount`). A specialist's yields are the separate table `SpecialistYields`.

## Gameplay a mod maker would change

### S1. GreatPeopleRateChange
1. **Read:** `CvInfos.cpp` 807.
2. **Effect:** `CvCityCitizens::DoSpecialists` (`BASE/CvCityCitizens.cpp` 1906-2005), each turn per city: GPP = GreatPeopleRateChange × number of these specialists, + building `GreatPeopleRateChange` for this specialist, × (100 + city + player + class-specific modifiers) %. Added to this specialist's own progress; when it reaches the threshold (`GREAT_PERSON_THRESHOLD_BASE` 100 + 50 per great person already created, writers/artists/musicians counted separately, × game speed and start era, 2389-2423) the civ's unit of `GreatPeopleUnitClass` spawns (not for city-states). It also feeds `CvCity::processSpecialist` → base GP rate (6220), which only Lua `City:GetGreatPeopleRate` shows. AI citizen value uses it ×3 (964).
3. **Kind:** int, great person points per specialist per turn.
4. **Traps:** **does nothing without GreatPeopleUnitClass** (the whole block is skipped, 1922), and building GPP for that specialist is lost too. Each specialist type has its own progress bar, even if two point to the same unit class. Example: writer/artist/musician/scientist/merchant/engineer 3, citizen 0.

### S2. GreatPeopleUnitClass
1. **Read:** 812-813, `GC.getInfoTypeForString(.., true)`: a misspelled class becomes "none" silently.
2. **Effect:** which great person the GPP above produces (the civ's unique unit for that class, `DoSpecialists` 1997-2003). The class-specific rate modifiers (scientist, writer, artist, musician, merchant, engineer, golden-age trait boosts) are matched **by class name strings** (1943-1978); any other class (e.g. UNITCLASS_PROPHET, UNITCLASS_GREAT_GENERAL) gets only the general modifiers and uses the shared great-people counter for its threshold.
3. **Kind:** Type of UnitClasses, or NULL.
4. **Traps:** a class the civ has no unit for was not checked (possible crash or nothing). Example: SPECIALIST_SCIENTIST → UNITCLASS_SCIENTIST; citizen NULL.

### S3. CulturePerTurn
1. **Read:** 808.
2. **Effect:** `CvCity::processSpecialist` (6226-6227) → `GetCultureFromSpecialist` (6385-6396): each specialist adds CulturePerTurn + the player's `SpecialistCultureChange` (from buildings' `SpecialistExtraCulture`) to the city's culture per turn (`GetBaseJONSCulturePerTurn` 7532). This is in addition to any `SpecialistYields` rows. AI: culture value and great-people focus (`CvCityCitizens.cpp` 669).
3. **Kind:** int, culture per specialist per turn.
4. **Traps:** works for the citizen too (unemployed citizens go through processSpecialist, 2251-2254), so a value there gives culture per unemployed citizen. Seen in code, not tested: `CvPlayer::ChangeSpecialistCultureChange` (9628-9670) does not reset its running total per city, so a building with SpecialistExtraCulture in several cities over-counts; no base building uses it. Example: writer/artist/musician 3; others 0.

### S4. Experience
1. **Read:** 806.
2. **Effect:** `processSpecialist` (6229) adds Experience × count to the city's specialist free XP, which every unit trained in that city receives (`CvCity::getProductionExperience` 3537-3561, line 3560; units with a combat class only).
3. **Kind:** int, XP per specialist.
4. **Example:** all base 0.

## Engine-internal / does nothing

### S5. Cost
1. **Read:** 805. Used by `CvPlayer::getProductionNeeded(SpecialistTypes)` (`BASE/CvPlayer.cpp` 7789-7815) for the city order ORDER_PREPARE ("prepare a specialist").
2. **Effect:** **none in play.** `CvPlayer::canPrepare` (7417-7439) **always returns false** (a Lua hook can only veto), so the order can never be started.
3. **Kind:** int, production. Base all 0.

### S6. Type, ID
`DEFAULT_SPECIALIST` points at SPECIALIST_CITIZEN (ID 0). New rows are safe; base Type/ID must not change.

## Art, sound, text, UI

### S7. Visible
Read (804), getter `isVisible` has **no DLL caller**. Not in the game code read (presumably the city screen). Base all 1.

### S8. Description, Help, Civilopedia, Strategy, GreatPeopleTitle, PortraitIndex, IconAtlas
Text keys and icons. Description/Help/Strategy/Civilopedia via CvBaseInfo; GreatPeopleTitle, PortraitIndex, IconAtlas **not read by the DLL**. UI only. Example: writer `TXT_KEY_SPECIALIST_WRITER_TITLE`, portrait 4 in `CITIZEN_ATLAS`.

(`Texture` is read at 810 but is not a column of the base table: always NULL.)

## Changing a base Specialist row: safe or not

- **Safe:** GreatPeopleRateChange, CulturePerTurn, Experience, GreatPeopleUnitClass (to another real class), text and icons.
- **Does nothing:** Cost, Visible (in the DLL).
- **Breaks or surprises:** Type/ID; clearing GreatPeopleUnitClass on a base specialist silently stops that great person from specialists and buildings.

---

## Summary table

| Table.Column | Read by vanilla DLL | Effect in play | Main trap |
|---|---|---|---|
| Terrains.Movement | yes | move cost to enter | ignored when a feature is on the tile |
| Terrains.Defense | yes | % defence | only flat tiles with no feature |
| Terrains.Impassable | yes | blocks units, no yield/city/improvement | feature's flag replaces it |
| Terrains.Found/FoundCoast/FoundFreshWater | yes | city founding allowed | OR-ed; water always refused |
| Terrains.BuildModifier | yes | % build time | ≤ −100 → 0 |
| Terrains.SeeFrom/SeeThrough | yes | sight and ranged line of sight | heights, hills/mountain/water add |
| Terrains.InfluenceCost | yes | border-growth order and tile price | per-step clamp 1..3 |
| **Terrains.Water** | yes | flips plot to sea/land | **never change on a base row** |
| Terrains.Art/Sound/Effect tags | yes, to exe | art/sound | — |
| Terrains.Button/PortraitIndex/IconAtlas/GraphicalOnly | **no** | UI only | — |
| Features.Movement/Defense/SeeThrough/InfluenceCost | yes | as terrain | Movement/Defense replace terrain; Defense ignored on hills |
| Features.Impassable | yes | as terrain | replaces terrain's flag |
| Features.YieldNotAdditive | yes | feature yield replaces terrain yield | needs Feature_YieldChanges |
| Features.Rough | yes | rough/open promotion bonuses | — |
| Features.NoImprovement / NoCity / AddsFreshWater | yes | as named | fresh water reaches neighbours |
| Features.TurnDamage | yes | HP lost per turn ending there | can kill; AI ignores |
| Features.InBorderHappiness | yes | happiness per owned tile | any feature, not only wonders |
| Features.NaturalWonder | yes | wonder rules (many) | gates FirstFinderGold and AdjacentUnitFreePromotion |
| Features.FirstFinderGold / AdjacentUnitFreePromotion | yes | finder gold / permanent promotion | wonders only |
| Features.NukeImmune | yes | not turned into fallout | — |
| Features.StartingLocationWeight | yes | AI/start site score | AI only |
| Features.AdvancedStartRemoveCost | yes | Advanced Start points | — |
| Features.NoCoast/NoRiver/NoAdjacent/RequiresFlatlands/RequiresRiver | yes, no DLL caller | map generation (Lua CanHaveFeature) | never re-checked |
| **Features.AppearanceProbability/DisappearanceProbability/Growth/GrowthTerrainType/OccurrenceFrequency** | read, **unused** | **nothing in the DLL** | Civ IV leftovers |
| **Features.VisibleAlways, EffectType, EffectProbability** | read, **unused** | nothing in the DLL | — |
| Specialists.GreatPeopleRateChange | yes | GPP per specialist | **needs GreatPeopleUnitClass** |
| Specialists.GreatPeopleUnitClass | yes | which great person | modifiers matched by class name |
| Specialists.CulturePerTurn | yes | culture per specialist | applies to the citizen too |
| Specialists.Experience | yes | free XP for units trained in the city | — |
| **Specialists.Cost** | read, **dead** | nothing (canPrepare always false) | — |
| Specialists.Visible | read, no DLL caller | UI | — |

## Fresh water, mountains and cities

Read in the same source:

1. **Fresh water never reads the terrain.** `CvPlot::isFreshWater` (`CvPlot.cpp` 1082-1122): false on water, impassable or mountain tiles (1087); true when the tile has a river (1090); else true when the tile itself or a neighbour (range 1, the loop includes the tile) is a lake (1103) or has a feature with `AddsFreshWater` (1108-1115). No `Terrains` column is read, so no terrain (snow, desert…) can give fresh water; only a feature on or next to the tile can.
2. **Nothing is built on a mountain or an impassable tile.** `CvPlot::canHaveImprovement` (`CvPlot.cpp` 1961-1985) returns false for `isImpassable() || isMountain()` before any improvement rule is read; then a water improvement needs a water tile and a land one a land tile (1987-1990), and a feature with `NoImprovement` refuses it (1992-1998).
3. **No city on a mountain, an impassable tile or water.** `CvCitySiteEvaluator::CanFound` (`CvSiteEvaluationClasses.cpp` 82-85) refuses impassable and mountain tiles, then a `NoCity` feature (87-93); water is refused as T4 says.
4. **Entering mountains.** `CvUnit::canEnterTerrain` (`CvUnit.cpp` 2155-2162) refuses a mountain unless the owner's `CvPlayerTraits::IsAbleToCrossMountains` (`CvTraitClasses.cpp` 2112-2115: the trait's `CrossesMountainsAfterGreatGeneral` and at least one Great General created), a hovering unit, or move-all-terrain.
