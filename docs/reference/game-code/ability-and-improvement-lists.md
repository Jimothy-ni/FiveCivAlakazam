# How unmodified BNW game code reads 29 tables

## Source used (read this first)

- The game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer.
- The installed game is newer than this source, and differs from it in a few places (installed-dll.md). It reads the same columns and lists as the source, in as many places; the steps below were not followed in it.
- Below, `BASE/` stands for its folder `CvGameCoreDLL_Expansion2/` (Lua bindings are under `BASE/Lua/`). Line numbers are of that version.
- Base rows checked against `docs/reference/civ5db/<Table>.csv`.
- Scope limit: this covers the **DLL** only. Lua UI files (tech tree, Civilopedia, tooltips) and the exe are not DLL source. Where UI display may differ from game effect, that is said and left open.

## Shared loader facts (apply to many tables below)

From `BASE/CvDatabaseUtility.cpp`:

- `SetYields(array, Table, FilterCol, value)` = `PopulateArrayByValue(array, "Yields", Table, "YieldType", FilterCol, value, "Yield")` (line 266). The SQL it builds is `select Yields.ID, Yield from <Table> inner join Yields on YieldType = Yields.Type where <FilterCol> = ?` (lines 210-250). So the columns read are **YieldType** (text → Yields.Type) and **Yield** (int).
- `SetFlavors` is the same with `"Flavors"`, `"FlavorType"`, `"Flavor"` (line 256).
- `PopulateArrayByValue` **assigns** `pArray[idx] = value` (line 242). It does not add. **Trap: two rows with the same key (for example the same trait and yield) do not stack; the last row returned wins.** The default for missing rows is 0.
- `PopulateArrayByExistence(bool*)` sets `true` for each row found (lines 145-180).
- Every loader uses an **inner join** on the type table. **Trap: a row whose YieldType, TerrainType or other type does not match an existing Type is silently dropped, with no error.**

## Shared trait-aggregation trap (all `Trait_*` yield tables)

`CvPlayerTraits::InitPlayerTraits` (`BASE/CvTraitClasses.cpp` line 1312) loops over every trait the leader has (`HasTrait`, line 1741). `HasTrait` requires `Leader_Traits`, plus not obsolete by tech (`ObsoleteTech`), plus enabled by tech (`PrereqTech`). For these tables it then does (lines 1464-1475):

```
if(trait->GetExtraYieldThreshold(iYield) > m_iExtraYieldThreshold[iYield]) m_iExtraYieldThreshold[iYield] = ...;   // max
m_iFreeCityYield[iYield]                 = trait->GetYieldChange(iYield);                 // Trait_YieldChanges
m_iYieldChangeStrategicResources[iYield] = trait->GetYieldChangeStrategicResources(iYield);
m_iYieldChangeNaturalWonder[iYield]      = trait->GetYieldChangeNaturalWonder(iYield);
m_iYieldChangeIncomingTradeRoute[iYield] = trait->GetYieldChangeIncomingTradeRoute(iYield);
m_iYieldRateModifier[iYield]             = trait->GetYieldModifier(iYield);
```

**Trap: these are plain assignments, not `+=`.** If a leader has more than one active trait, only the highest-ID active trait's values count for Trait_YieldChanges, Trait_YieldChangesStrategicResources, Trait_YieldChangesNaturalWonder, Trait_YieldChangesIncomingTradeRoute and Trait_YieldModifiers. Its zeros overwrite the other trait's values. Trait_ExtraYieldThresholds takes the maximum across traits. Trait_FreeResourceFirstXCities is assigned per resource only when the quantity is above 0 (line 1545-1549). A mod that gives a leader one trait is unaffected.

InitPlayerTraits is re-run whenever the team gets a tech (`BASE/CvTeam.cpp` ~6140, `Reset(); InitPlayerTraits();`).

---

## Trait_ExtraYieldThresholds

1. **Read:** yes. `CvTraitEntry::CacheResults`, `BASE/CvTraitClasses.cpp` line 986: `kUtility.SetYields(m_paiExtraYieldThreshold, "Trait_ExtraYieldThresholds", "TraitType", szTraitType);`. It is aggregated as the max across traits (line 1466). It reaches the player through `CvPlayer::updateExtraYieldThreshold` (`BASE/CvPlayer.cpp` 16549-16565), which `CvPlayer::init` calls (line 603).
2. **Effect:** `CvPlot::calculateYield` (`BASE/CvPlot.cpp` 7474-7482):
   `if(threshold > 0 && iYield >= threshold) iYield += GC.getEXTRA_YIELD();`. The same logic is in `getYieldWithBuild` (10189-10194) for the AI and UI preview. This applies to **every plot owned by the player** (ePlayer = plot owner), including city centres. It is checked per yield type against the plot's whole computed yield (terrain, feature, improvement, route, city bonuses), before the golden-age bonus. `EXTRA_YIELD` is a define, = **1** in `Defines.csv`. So it is "+1 of this yield on any tile already producing at least N of it". The Yield column is a **threshold**, not an amount.
3. **Columns:** TraitType (Traits.Type), YieldType (Yields.Type), Yield (int: the threshold N; it must be above 0 to do anything).
4. **Traps:** the bonus is always +1, whatever value you put in, and is not configurable per row. The threshold is computed only when CvPlayer::init and updateExtraYieldThreshold run. updateExtraYieldThreshold is called only from init in this DLL (grep shows no other caller), so a threshold from a trait enabled later by tech is not picked up. Base data: one row, `TRAIT_FINANCIAL`, a trait no leader has in `Leader_Traits.csv` (an unused leftover).

## Trait_FreeResourceFirstXCities

1. **Read:** yes. `BASE/CvTraitClasses.cpp` 1196-1225: `select Resources.ID as ResourceID, ResourceQuantity, NumCities from Trait_FreeResourceFirstXCities inner join Resources on Resources.Type = ResourceType where TraitType = ?`. It is aggregated per resource when `m_iResourceQuantity > 0` (1543-1549).
2. **Effect:** `CvCity::init`, `BASE/CvCity.cpp` 416-436. Only when `bInitialFounding` is true (a city founded by the player, not a captured one), after `ChangeNumCitiesFounded(1)`. For each resource with quantity above 0, if `owningPlayer.GetNumCitiesFounded() <= NumCities`, the code runs `plot()->setResourceType(NO_RESOURCE,0); plot()->setResourceType(eResource, ResourceQuantity);`. **The resource is placed on the city's own centre tile**, replacing whatever resource was there. The count includes the city being founded, so NumCities = 3 means the 1st, 2nd and 3rd founded cities.
3. **Columns:** TraitType, ResourceType (Resources.Type), ResourceQuantity (int: the quantity placed; it must be above 0 or the row is ignored), NumCities (int).
4. **Traps:** it **overwrites an existing resource** on the city tile. With several rows, every qualifying resource is placed in turn on the same tile and only the **last** survives, because a plot holds one resource. Cities founded before the trait became active (PrereqTech) still count toward NumCities. Captured cities never qualify. Whether a strategic or luxury resource then counts as connected follows normal rules (city centres connect resources). Base data: 0 rows.

## Trait_YieldChanges

1. **Read:** yes. `BASE/CvTraitClasses.cpp` 988 → `m_paiYieldChange`. Aggregated into `m_iFreeCityYield` (1469, an assignment). Its only consumer is `CvPlayer::init` (`BASE/CvPlayer.cpp` 595): `ChangeCityYieldChange(yield, 100 * GetPlayerTraits()->GetFreeCityYield(yield));`.
2. **Effect:** `CvPlot::calculateYield` (`BASE/CvPlot.cpp` 7448-7468): on a **city centre plot**, `iTemp = GET_PLAYER(owner).GetCityYieldChange(eYield)` (stored ×100), plus the capital bonus, then `iYield += iTemp/100`. So it is a **flat +Yield on the centre tile of every city** the player owns, of any yield type. Culture and faith on the tile also count, because city culture and faith read `GetBaseYieldRateFromTerrain`. It is added after the `MinCity` clamp. It stacks additively with policy `Policy_CityYieldChanges`, which uses the same player counter.
3. **Columns:** TraitType, YieldType, Yield (int, flat per city; ×100 internally, which the loader handles).
4. **Traps:** **applied once, in `CvPlayer::init` (game start).** A trait with `PrereqTech` that is not met at game start never gives it, and `ObsoleteTech` never removes it. Only the last active trait's row counts (aggregation trap above). Base data: one row on unused `TRAIT_FINANCIAL`.

## Trait_YieldChangesIncomingTradeRoute

1. **Read:** yes. `BASE/CvTraitClasses.cpp` 992 → aggregated at 1474. Consumer: `CvPlayerTrade::GetTradeConnectionOtherTraitValueTimes100` (`BASE/CvTradeClasses.cpp` 2156-2168):
   `if (connection is TRADE_CONNECTION_INTERNATIONAL && bAsOriginPlayer) iValue += GET_PLAYER(kTradeConnection.m_eDestOwner).GetPlayerTraits()->GetYieldChangeIncomingTradeRoute(eYield) * 100;`
2. **Effect:** the yield goes to the **other player, the owner of the route's origin city**, for each international trade route that ends in a city of the trait holder. It does **not** go to the trait holder. In `GetTradeConnectionValueTimes100` (2226-2290) it is added only in the `YIELD_GOLD` case for the origin player. It joins the route's other gold bonuses before the domain (sea) and river percent modifiers multiply, so a sea route can scale it. In the destination-side branch the call passes `false` and adds 0. So: **+N gold per turn to whoever sends an international route to you.** Morocco's vanilla "trade route owners gain +2 gold for routes to Morocco" matches this.
3. **Columns:** TraitType, YieldType, Yield (int, flat per route; ×100 internally).
4. **Traps:** **only YIELD_GOLD does anything.** The origin-side switch handles only GOLD (with this bonus) and SCIENCE (base value only), so FOOD, PRODUCTION, CULTURE and FAITH rows are ignored. It applies to international routes only: domestic food and production routes and routes to yourself get nothing. The trait holder itself gains nothing from this table. The AI also reads it in `CvVotingClasses.cpp` 8961/9020 for league proposals. Base data: `TRAIT_GATEWAY_AFRICA, YIELD_GOLD, 2`.

## Trait_YieldChangesNaturalWonder

1. **Read:** yes. `BASE/CvTraitClasses.cpp` 990 → aggregated at 1472. Consumer: `CvPlot::calculateNatureYield` (`BASE/CvPlot.cpp` 6962-6997).
2. **Effect:** if the plot has an owner and its feature `IsNaturalWonder`, it does `iYieldChange += owner traits ->GetYieldChangeNaturalWonder(eYield)`. Then, if the trait's `NaturalWonderYieldModifier` (Traits column) plus any religious modifier is above 0, `iYieldChange *= (100+mod)/100`. It is a flat per-tile bonus on **every natural-wonder tile the player owns**, which only produces when the tile is worked. Natural wonders are impassable but workable (6875-6881).
3. **Columns:** TraitType, YieldType, Yield (int, flat per tile).
4. **Traps:** it is multiplied by the trait's own `NaturalWonderYieldModifier`, so a combined trait gets more than the flat number. If the feature has `YieldNotAdditive`, `iYield = iYieldChange` replaces the terrain yield (6999-7003). Same last-trait-wins trap. Base data: 0 rows (Spain uses the modifier column instead).

## Trait_YieldChangesStrategicResources

1. **Read:** yes. `BASE/CvTraitClasses.cpp` 989 → aggregated at 1471. Consumers: `CvPlot::calculateYield` (`BASE/CvPlot.cpp` 7423-7442) and `getYieldWithBuild` (~10150).
2. **Effect:** for a plot whose resource (as seen by the player's team) has `ResourceUsage == RESOURCEUSAGE_STRATEGIC`, it adds `iYield += traits->GetYieldChangeStrategicResources(eYield)`. Conditions: the team has the resource's `TechReveal`, and its `PolicyReveal` if one is set. The player is the plot owner. **No improvement is needed.** It is flat, per tile.
3. **Columns:** TraitType, YieldType, Yield (int, flat per tile).
4. **Traps:** it applies to strategic resources only, never luxury or bonus. It is not tied to the resource quantity. A tile gains it as soon as the resource is revealed to you, but only produces when worked. Same last-trait-wins trap. Base data: `TRAIT_STRATEGIC_RICHES, YIELD_PRODUCTION, 1` (Russia).

## Trait_YieldModifiers

1. **Read:** yes. `BASE/CvTraitClasses.cpp` 993 → aggregated into `m_iYieldRateModifier` (1475). Consumer: `CvPlayer::init` (`BASE/CvPlayer.cpp` 596): `changeYieldRateModifier(yield, traits->GetYieldRateModifier(yield))`.
2. **Effect:** a player-wide **percent** modifier. `CvCity::getBaseYieldRateModifier` (`BASE/CvCity.cpp` 9183-9220) adds `GET_PLAYER(owner).getYieldRateModifier(eIndex)`. That is used by `getYieldRateTimes100` (9358), and so by food surplus, gold and science, and by production (5243, 5294, 5355). It applies to every city and stacks additively with building and policy yield modifiers.
3. **Columns:** TraitType, YieldType, Yield (int, **percent**: 10 = +10%).
4. **Traps:** **YIELD_CULTURE and YIELD_FAITH do nothing.** City culture (`getJONSCulturePerTurn`, 7489-7522) and faith (`GetFaithPerTurn`, 7635-7660) use their own modifiers and never call getBaseYieldRateModifier. As with Trait_YieldChanges, it is **applied once at `CvPlayer::init`**: a PrereqTech-gated trait never gets it, and an ObsoleteTech never removes it. Last-trait-wins applies. Base data: 0 rows.

## Trait_FreePromotions

1. **Read:** no. `grep -rn Trait_FreePromotion` over the whole source finds only `Trait_FreePromotionUnitCombats`, in the
   three DLLs' `CvTraitClasses.cpp` (Expansion2 1027, Expansion1 823, base game 650). No query, `PopulateArray…` call or
   Lua binding names `Trait_FreePromotions`. The table exists only because the game's XML defines it
   (`Assets/DLC/Expansion2/Gameplay/XML/Civilizations/CIV5Traits.xml` 136), and no game trait has a row.
2. **Effect:** none. A trait's promotions reach a unit only in `CvUnit::init` (`CvGameCoreDLL_Expansion2/CvUnit.cpp`
   483-495): `if(unitCombatType != NO_UNITCOMBAT)`, each promotion for which
   `GetPlayerTraits()->HasFreePromotionUnitCombat(promotion, unitCombatType)` (`CvTraitClasses.cpp` 1881), filled from
   `Trait_FreePromotionUnitCombats` (`CvTraitClasses.cpp` 1020-1042).
3. **Columns:** TraitType, PromotionType.
4. **Traps:** a mod that writes it loads without an error and does nothing. Use `Trait_FreePromotionUnitCombats`, one
   row per unit type (every `UnitCombatInfos` type for "every unit that fights"). Units with no combat type (Workers,
   Settlers, Great People, missionaries) get no trait promotion by any table. Base data: 0 rows. A project's
   rows in it become the unit-type rows on load.

---

## Improvement_AdjacentCityYields

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 286 → `m_piAdjacentCityYieldChange`. Consumer: `CvPlot::calculateImprovementYieldChange` (`BASE/CvPlot.cpp` 7106-7128).
2. **Effect:** for each of the 6 adjacent plots that is a city **owned by the improved plot's owner**, it adds `+Yield`. It stacks per adjacent city (two adjacent own cities = 2×). It is flat and applies only while the improvement is not pillaged (calculateYield 7298).
3. **Columns:** ImprovementType, YieldType, Yield (int).
4. **Traps:** the loop only runs `if(GetAdjacentCityYieldChange(eYield) > 0 || GetAdjacentMountainYieldChange(eYield) > 0)`, so **a negative value is ignored** unless the same yield also has a positive adjacent-mountain value. An unowned tile, or a city of another player, gives nothing. Base data: 0 rows.

## Improvement_CoastalLandYields

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 288. Consumer: `calculateImprovementYieldChange` (`BASE/CvPlot.cpp` 7096-7099): `if(isCoastalLand()) iYield += GetCoastalLandYieldChange(eYield);`.
2. **Effect:** a flat bonus when the improved land tile touches water. `CvPlot::isCoastalLand` (953-...) with the default argument needs an adjacent water body of at least `MIN_WATER_SIZE_FOR_OCEAN` = **10** tiles (Defines.csv), so small lakes do not count.
3. **Columns:** ImprovementType, YieldType, Yield (int, may be negative).
4. **Traps:** a lake under 10 tiles does not count as coastal. Base data: 0 rows.

## Improvement_FreshWaterYields — READ BUT NOT APPLIED TO REAL TILE YIELDS

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 289 → `m_piFreshWaterChange`, getter `GetFreshWaterYieldChange` (880-883).
2. **Effect:** the only DLL consumer is `calculateImprovementYieldChange` (`BASE/CvPlot.cpp` 7132-7135): `if(bOptimal) iYield += GetFreshWaterYieldChange(eYield);`. Note that it does not even check `isFreshWater()`. `bOptimal` defaults to false (`BASE/CvPlot.h` 534). Every DLL caller passes false or the default: `calculateYield` 7300, `getYieldWithBuild` 10003, `CvBuilderTaskingAI.cpp` 2037. The only way to reach `bOptimal = true` is the Lua binding `Plot:CalculateImprovementYieldChange(..., bOptimal, ...)` (`BASE/Lua/CvLuaPlot.cpp` 1370-1380), which only UI scripts call.
   **Conclusion: in vanilla BNW this table has no effect on yields actually produced.** At most a Lua UI asking for the "optimal" yield could show it (not confirmed).
3. **Columns:** ImprovementType, YieldType, Yield (int).
4. **Traps:** this is the trap. Use `Improvement_TechFreshWaterYieldChanges` (applied per team tech through `CvTeam` `changeImprovementFreshWaterYieldChange`, `BASE/CvTeam.cpp` ~6108, and read at `CvPlot.cpp` 7210-7214) for a working fresh-water bonus. Base data: 0 rows.

## Improvement_HillsYields

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 290. Consumer: `calculateImprovementYieldChange` (`BASE/CvPlot.cpp` 7101-7104): `if(isHills()) iYield += GetHillsYieldChange(eYield);`.
2. **Effect:** a flat bonus when the improved plot is `PLOT_HILLS` (`CvPlot.h` 393). Mountains are not hills.
3. **Columns:** ImprovementType, YieldType, Yield (int).
4. **Traps:** none beyond those. Base data: `IMPROVEMENT_MINE, YIELD_PRODUCTION, 0`, a zero row.

## Improvement_PrereqNatureYields

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 292. Consumer: `CvPlot::canHaveImprovement` (`BASE/CvPlot.cpp` 2141-2147): `if(calculateNatureYield(yield, eTeam) < GetPrereqNatureYield(yield)) return false;`.
2. **Effect:** a **build requirement**, not a yield. The improvement can only be built where the tile's nature yield (terrain + feature + hills/river changes + resource visible to the team + religion/trait feature bonuses) is at least the value for each yield listed.
3. **Columns:** ImprovementType, YieldType, Yield (int: a minimum).
4. **Traps:** the check includes the **current feature** (`bIgnoreFeature` defaults to false), even if the build would remove it. Religion and trait bonuses that depend on the working city or owner can change the result. It applies to the AI as well, through canBuild. Base data: 0 rows.

## Improvement_RiverSideYields

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 291. Consumer: `calculateImprovementYieldChange` (`BASE/CvPlot.cpp` 7091-7094): `if(isRiverSide()) iYield += GetRiverSideYieldChange(eYield);`.
2. **Effect:** a flat bonus when any edge of the tile has a river crossing (`isRiverSide`, 1173-1190).
3. **Columns:** ImprovementType, YieldType, Yield (int).
4. **Traps:** a lake or oasis giving fresh water does not count; only a river edge does. Base data: 0 rows.

## Improvement_RouteYieldChanges

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 441-468: `select Yields.ID as YieldID, Routes.ID as RouteID, Yield from Improvement_RouteYieldChanges inner join Yields ... inner join Routes ... where ImprovementType = ?` → `m_ppiRouteYieldChanges[route][yield]`.
2. **Effect:** `calculateImprovementYieldChange` (`BASE/CvPlot.cpp` 7148-7164), non-optimal path: if the plot has a route, it adds the value for **that exact route type**. `getYieldWithBuild` (10031-10046) previews it. The bonus is flat and requires both the improvement (not pillaged) and the route on the same tile.
3. **Columns:** ImprovementType, RouteType (Routes.Type), YieldType, Yield (int).
4. **Traps:** it is per exact route: a row for ROUTE_ROAD does not apply once the road becomes ROUTE_RAILROAD, so give a row per route. The real-yield path does not check `IsRoutePillaged()` (7151-7163; only calculateYield's separate Routes.Yield addition checks pillage), so a pillaged route still gives this bonus. That is an oddity, read only and not tested. Base data: 0 rows.

## Improvement_Flavors — AI ONLY

1. **Read:** yes. `BASE/CvImprovementClasses.cpp` 294 (`SetFlavors`). The single consumer is `CvBuilderTaskingAI::GetResourceWeight` (`BASE/CvBuilderTaskingAI.cpp` 1887-1915).
2. **Effect:** **AI worker scoring only.** When the AI considers improving a tile that **has a resource**, it adds `personality flavor × improvement flavor` to the weight. There is no gameplay effect for humans.
3. **Columns:** ImprovementType, FlavorType (Flavors.Type), Flavor (int).
4. **Traps:** it is only consulted for resource tiles. When no improvement is passed, the default improvement flavor is 1, and an improvement with no rows gets 0. Base data: 0 rows.

---

## Technology_DomainExtraMoves

1. **Read:** yes. `BASE/CvTechClasses.cpp` 150: `PopulateArrayByValue(m_piDomainExtraMoves, "Domains", "Technology_DomainExtraMoves", "DomainType", "TechType", szTechType, "Moves", 0, NUM_DOMAIN_TYPES)`.
2. **Effect:** `CvTeam::processTech` (`BASE/CvTeam.cpp` 6083-6086): `changeExtraMoves(domain, GetDomainExtraMoves(domain) * iChange)`. It is a team-wide, permanent change once the tech is known. `CvUnit::baseMoves` (`BASE/CvUnit.cpp` ~9355-9391) adds `thisTeam.getExtraMoves(getDomainType())` to every unit of that domain, existing and future, in whole movement points.
3. **Columns:** TechType, DomainType (Domains.Type: DOMAIN_LAND/SEA/AIR/HOVER/IMMOBILE), Moves (int, whole MP).
4. **Traps:** the **embarked** movement formula (9367) also adds `getExtraMoves(eDomain)` for the unit's own domain, so a land bonus also speeds embarked land units. AIR units' moves are not their range, so an AIR row is effectively meaningless. It applies to all team members. A negative total trips a debug assert (`CvTeam.cpp` 3117) but is not clamped. Base data: 0 rows.

## Technology_FreePromotions

1. **Read:** yes. `BASE/CvTechClasses.cpp` 152: `PopulateArrayByExistence(m_pabFreePromotion, "UnitPromotions", "Technology_FreePromotions", "PromotionType", "TechType", szTechType)`.
2. **Effect:** `CvTeam::processTech` (`BASE/CvTeam.cpp` 6130-6136): for every player on the team, `ChangeFreePromotionCount(promotion, iChange)`. `CvPlayer::ChangeFreePromotionCount` (`BASE/CvPlayer.cpp` 18005-18035) immediately grants the promotion to all **existing** units that qualify. `CvUnit::init` (`BASE/CvUnit.cpp` 498-512) grants it to new units, and unit conversion or upgrade keeps it (1104).
3. **Columns:** TechType, PromotionType (UnitPromotions.Type).
4. **Traps:** a unit only gets it if `IsPromotionValidForUnitCombatType` is true (the unit's combat class is listed for that promotion in `UnitPromotions_UnitCombats`) or `IsPromotionValidForCivilianUnitType` is true (`UnitPromotions_CivilianUnitType`) (`BASE/CvGameCoreUtils.cpp` 225-265). **A promotion with no UnitCombats rows reaches no combat unit.** Base data: 0 rows.

## Technology_ORPrereqTechs

1. **Read:** yes. `BASE/CvTechClasses.cpp` 156-178: `select Technologies.ID from Technology_ORPrereqTechs inner join Technologies on Technologies.Type = PrereqTech where TechType = ?` fills `m_piPrereqOrTechs[0..]`.
2. **Effect:** `CvPlayerTechs::CanResearch` (`BASE/CvTechClasses.cpp` 1120-1145). If any OR prereq is listed, **at least one** must be known, together with all `Technology_PrereqTechs` (AND) prereqs. It is also used for path length (`CvPlayer.cpp` 18650-18670, 18780), the tech cost "known prereq" discount (`CvPlayer.cpp` 8784-8796), and the AI (`CvTechAI.cpp` 321).
3. **Columns:** TechType, PrereqTech (Technologies.Type).
4. **Traps:** **only the first `NUM_OR_TECH_PREREQS` = 3 rows** (Defines.csv) are checked, and the query has no ORDER BY. The tech tree UI is Lua; whether it draws OR lines is not confirmed. Base data: 0 rows.

## Policy_PrereqORPolicies

1. **Read:** yes. `BASE/CvPolicyClasses.cpp` 493-513: `select Policies.ID from Policy_PrereqORPolicies inner join Policies on Policies.Type = PrereqPolicy where PolicyType = ?`.
2. **Effect:** `CvPlayerPolicies::CanAdoptPolicy` (`BASE/CvPolicyClasses.cpp` 2897-2918). If any are listed, the player must already **have at least one** of them, in addition to all `Policy_PrereqPolicies` (AND) rows.
3. **Columns:** PolicyType, PrereqPolicy (Policies.Type).
4. **Traps:** **only the first 3 rows count** (the loop is bounded by `NUM_OR_TECH_PREREQS`). The AI's `CvPolicyAI::PropagateWeights` (`CvPolicyAI.cpp` 740-770) follows only AND prereqs, so the AI does not steer toward OR prereqs. The Social Policy screen is Lua; whether it shows OR prereqs is not confirmed. Base data: 0 rows.

## Unit_UniqueNames

1. **Read:** yes. `BASE/CvUnitClasses.cpp` 323-372: a count (`select count(*) from Unit_UniqueNames where UnitType = ?`), then `select UniqueName, GreatWorkType from Unit_UniqueNames where UnitType = ? ORDER BY rowid`. GreatWorkType is resolved with `getInfoTypeForString`; NULL → `NO_GREAT_WORK`.
2. **Effect:** `CvUnit::init` (`BASE/CvUnit.cpp` 405-426). If the **game-wide created count of this UnitType** is below the number of names, it picks a random offset and walks the list for a name not yet used by anyone in the game (`isGreatPersonBorn`, `addGreatPersonBornName`). It then calls `setName(name)` and `SetGreatWork(GreatWorkType)`. This works for **any unit type**, not only great people.
3. **Columns:** UnitType (Units.Type), UniqueName (text: a TXT_KEY, stored as the unit name), GreatWorkType (GreatWorks.Type or empty).
4. **Traps:** **Great Writers, Artists and Musicians can only create a Great Work if their name row has a GreatWorkType.** `CvUnit::canCreateGreatWork` returns false when `GetGreatWork() == NO_GREAT_WORK` (`BASE/CvUnit.cpp` ~5785). So a new or unique great-person unit with no rows, or one that has run out of names, cannot make a Great Work. Names are unique per game across all players. Once that unit type's game-wide created count reaches the number of rows, later units get no name. Base data: 462 rows.

## Civilization_DisableTechs

1. **Read:** yes. `BASE/CvInfos.cpp` 2454-2456: `PopulateArrayByExistence(m_pbCivilizationDisableTechs, "Technologies", "Civilization_DisableTechs", "TechType", "CivilizationType", szType)`.
2. **Effect:** `CvPlayerTechs::CanEverResearch` (`BASE/CvTechClasses.cpp` 1058-1075) returns false. CanResearch calls it (1168), so the civ can never research the tech. That also blocks the follow-on techs that require it. Free-tech choice, spy steals (`CvEspionageClasses.cpp` 2188/4902) and city-state tech gifts (`CvMinorCivAI.cpp` 9367) all go through CanResearch.
3. **Columns:** CivilizationType (Civilizations.Type), TechType (Technologies.Type).
4. **Traps:** techs are held per **team**, so a teammate of another civ can research it and the team then has it. Direct grants (scenario Lua `SetHasTech`, starting `Civilization_FreeTechs`) do not go through this check. Blocking an early tech stalls the whole tree behind it. Base data: 0 rows.

## Build_TechTimeChanges

1. **Read:** yes. `BASE/CvInfos.cpp` 3847: `PopulateArrayByValue(m_paiTechTimeChange, "Technologies", "Build_TechTimeChanges", "TechType", "BuildType", szBuildType, "TimeChange")`.
2. **Effect:** `CvTeam::processTech` (`BASE/CvTeam.cpp` 6075-6080) runs `changeBuildTimeChange(build, getTechTimeChange(tech) * iChange)`. `CvPlot::getBuildTime` (`BASE/CvPlot.cpp` 2410-2421) adds the team's total to the Build's base `Time`. The BuildFeatures time, terrain `BuildModifier`%, game speed and start era percentages are then applied. The value is team-wide and permanent once the tech is known, and stacks across techs.
3. **Columns:** BuildType (Builds.Type), TechType (Technologies.Type), TimeChange (int, in build-time units, the same scale as `Builds.Time`, e.g. 600; negative = faster).
4. **Traps:** it changes only the base Time part, before the percent modifiers. The DLL does not clamp the result at 0. Base data: 0 rows.

## BuildFeatures

1. **Read:** yes. `BASE/CvInfos.cpp` 3815-3842: `select * from BuildFeatures where BuildType = '%s'`. Columns read by name: FeatureType, PrereqTech, Time, Production, Cost, Remove.
2. **Effect:** per (Build, Feature):
   - **Time:** `CvPlot::getBuildTime` (2451-2454) adds it **whenever the plot has that feature, whether or not Remove is set**.
   - **Cost:** `CvPlayer::getBuildCost` (`BASE/CvPlayer.cpp` 8517-8520) adds gold cost whenever the feature is present (only builds with a gold Cost matter).
   - **Remove:** when the build completes, the feature is removed (`CvPlot.cpp` 8757-8777), and Remove also lets a build with no improvement or route be valid (chop-only builds, 2376-2396). Clearing in another player's territory is blocked unless you are at war or the improvement is an exception.
   - **Production:** on removal, the nearest city of yours gets production (`CvPlot::getFeatureProduction` 2574-2620). It is reduced by 5 per tile beyond distance 2, then multiplied by the player's feature-production modifier, the game speed `FeatureProductionPercent`, and by `DIFFERENT_TEAM_FEATURE_PRODUCTION_PERCENT` (67%) if the tile is another team's. A trait's `AllFeatureProduction` (a player value) replaces the base.
   - **PrereqTech:** `CvPlayer::IsBuildBlockedByFeature` (8454-8483) blocks the build **only if Remove is true** and the team lacks that tech.
3. **Columns:** BuildType, FeatureType (Features.Type), PrereqTech (Technologies.Type or NULL = none), Time (int, build-time units), Production (int), Cost (int, gold), Remove (bool).
4. **Traps:** a Remove=0 row still adds Time and Cost, but its PrereqTech is ignored. Base examples: BUILD_TRADING_POST and BUILD_FORT on forest, jungle and marsh have Remove=0, with only extra time. **Without a row, the feature stays and the improvement co-exists**, provided `canHaveImprovement` allows it: a feature with `NoImprovement` blocks it. Base data: 59 rows.

---

## Feature_HillsYieldChanges / Feature_RiverYieldChanges

1. **Read:** yes. `BASE/CvInfos.cpp` 5058-5059 (`SetYields(m_piRiverYieldChange, "Feature_RiverYieldChanges", ...)`, `SetYields(m_piHillsYieldChange, "Feature_HillsYieldChanges", ...)`).
2. **Effect:** `CvPlot::calculateNatureYield` (`BASE/CvPlot.cpp` 7035-7043):
   ```
   if(isRiver()) iYield += (noFeature ? Terrain.getRiverYieldChange : Feature.getRiverYieldChange);
   if(isHills()) iYield += (noFeature ? Terrain.getHillsYieldChange : Feature.getHillsYieldChange);
   ```
   So when a feature is on the tile, **the feature's river and hills values are used instead of the terrain's**. A flat bonus on the tile's base (nature) yield, so it also counts for `Improvement_PrereqNatureYields`, AI site evaluation and so on. `isRiver` = any river edge on the tile (`CvPlot.h` 406). `isHills` = `PLOT_HILLS`.
3. **Columns:** FeatureType (Features.Type), YieldType, Yield (int, may be negative).
4. **Traps:** **it replaces, it does not add.** A forest on a grassland hill uses Feature_HillsYieldChanges for FEATURE_FOREST, which has 0 base rows, and the Terrain_HillsYieldChanges row for grass is skipped. That is how vanilla stops "hill + forest" from double-counting. The result is clamped to at least 0 per yield (7045). Impassable or mountain tiles return 0 early unless the feature is a natural wonder. The `bIgnoreFeature` path (calculateBestNatureYield, used by AI evaluation) uses the terrain values. Base data: 0 rows for both.

## Feature_TerrainBooleans

1. **Read:** yes. `BASE/CvInfos.cpp` 5061: `PopulateArrayByExistence(m_pbTerrain, "Terrains", "Feature_TerrainBooleans", "TerrainType", "FeatureType", szFeatureType)`. Getter `CvFeatureInfo::isTerrain` (4967).
2. **Effect:** the only DLL consumer is `CvPlot::canHaveFeature` (`BASE/CvPlot.cpp` 3894-3965): `if(!pkFeature->isTerrain(getTerrainType())) return false;`, alongside the NoCoast, NoRiver, RequiresFlatlands, NoAdjacent and RequiresRiver checks. canHaveFeature has **no DLL caller**. It is exposed to Lua as `Plot:CanHaveFeature` (`BASE/Lua/CvLuaPlot.cpp` 292), and `IsTerrain` is exposed to the exe via `CvDllFeatureInfo::IsTerrain` (`BASE/CvDllFeatureInfo.cpp` 135-138). It is therefore a **map-generation / placement rule**, used by map scripts (copies of `FeatureGenerator.lua` call `plot:CanHaveFeature`; not followed further) and probably the WorldBuilder. It is not enforced on `setFeatureType`.
3. **Columns:** FeatureType, TerrainType (Terrains.Type).
4. **Traps:** a feature with no rows can never be placed by the standard generator. Adding rows does not by itself make the generator place a new feature: each feature has its own generator logic in Lua. It has no effect on already-placed features or on Lua `SetFeatureType`. Base data: 11 rows.

## Terrain_HillsYieldChanges / Terrain_RiverYieldChanges

1. **Read:** yes. `BASE/CvInfos.cpp` 5331-5332 (`SetYields(m_piRiverYieldChange, "Terrain_RiverYieldChanges", "TerrainType", ...)`, `SetYields(m_piHillsYieldChange, "Terrain_HillsYieldChanges", ...)`).
2. **Effect:** the same lines as the Feature tables (`CvPlot::calculateNatureYield` 7035-7043). They apply **only when the tile has no feature**, or on the bIgnoreFeature evaluation path. A hills tile in Civ V keeps its underlying terrain (grass, plains, …) with `PLOT_HILLS`. So this table gives "a hill on terrain X" its yields, added on top of the terrain's `Terrain_Yields` and `Yields.HillsChange`.
3. **Columns:** TerrainType (Terrains.Type), YieldType, Yield (int, may be negative).
4. **Traps:** it is ignored on tiles with any feature (see Feature_*). The per-yield result is clamped at 0. Sanity check with base rows: grass 2F + (−2F, +2P) = 0F 2P, plains 1F1P + (−1F, +1P) = 0F 2P, desert 0 + 2P = 2P, tundra 1F + (−1F, +2P) = 0F 2P. So every vanilla hill is 0F 2P, which matches the game. Snow hills have no row (0/0). Terrain_RiverYieldChanges base: 0 rows.

---

## Summary table

| Table | Read by vanilla DLL | Real gameplay effect | Main trap |
|---|---|---|---|
| Trait_ExtraYieldThresholds | yes | yes: +1 (EXTRA_YIELD) on owned tiles with yield ≥ N | Yield = threshold, not amount; set at init |
| Trait_FreeResourceFirstXCities | yes | yes: resource on the centre of the first N founded cities | overwrites the tile's resource; one resource survives |
| Trait_YieldChanges | yes | yes: flat on every city centre tile | applied once at game start; last trait wins |
| Trait_YieldChangesIncomingTradeRoute | yes | yes: **gold only**, to the other civ's route origin | only YIELD_GOLD works; the holder gets nothing |
| Trait_YieldChangesNaturalWonder | yes | yes: per owned NW tile | scaled by NaturalWonderYieldModifier |
| Trait_YieldChangesStrategicResources | yes | yes: per revealed strategic resource tile | strategic only, no improvement needed |
| Trait_YieldModifiers | yes | yes: % on food, production, gold, science | **culture/faith rows do nothing**; set at init |
| **Trait_FreePromotions** | **no** | **NO** (no query names it) | use Trait_FreePromotionUnitCombats |
| Improvement_AdjacentCityYields | yes | yes: per adjacent own city | negative values ignored |
| Improvement_CoastalLandYields | yes | yes | water body ≥ 10 tiles |
| **Improvement_FreshWaterYields** | yes | **NO** (only when bOptimal, which no DLL caller passes) | use Improvement_TechFreshWaterYieldChanges |
| Improvement_HillsYields | yes | yes | — |
| Improvement_PrereqNatureYields | yes | yes: build requirement | includes the current feature |
| Improvement_RiverSideYields | yes | yes | river edge only |
| Improvement_RouteYieldChanges | yes | yes: per exact route type | road ≠ railroad; pillage not checked |
| Improvement_Flavors | yes | **AI only** (worker resource weighting) | — |
| Technology_DomainExtraMoves | yes | yes: team-wide +MP | also boosts embarked moves |
| Technology_FreePromotions | yes | yes: existing and new units | needs the promotion's UnitCombats/CivilianUnitType rows |
| Technology_ORPrereqTechs | yes | yes | only 3 rows count; screen not read |
| Policy_PrereqORPolicies | yes | yes | only 3 rows count; AI ignores; screen not read |
| Unit_UniqueNames | yes | yes: naming + GreatWorkType | GW-creating great people need GreatWorkType rows |
| Civilization_DisableTechs | yes | yes: can never research | team-mates bypass |
| Build_TechTimeChanges | yes | yes: team build-time change | base-time units, no clamp |
| BuildFeatures | yes | yes | Remove=0 still adds Time/Cost; PrereqTech only with Remove |
| Feature_HillsYieldChanges | yes | yes | replaces the terrain's hills change |
| Feature_RiverYieldChanges | yes | yes | replaces the terrain's river change |
| Feature_TerrainBooleans | yes | map-gen/placement rule only (via Lua CanHaveFeature / exe) | not enforced in the DLL |
| Terrain_HillsYieldChanges | yes | yes | ignored when the tile has a feature |
| Terrain_RiverYieldChanges | yes | yes | ignored when the tile has a feature |

## Improvement_ValidImprovements and RequiresImprovement

Read in the same source.

1. **Read:** `Improvements.RequiresImprovement` and the `Improvement_ValidImprovements` rows (`GetImprovementMakesValid`), used in `CvPlot::canHaveImprovement` (`CvPlot.cpp` 2038-2085).
2. **Effect:** with `RequiresImprovement`, a tile with no improvement is refused (2040-2043). Otherwise the tile starts as not valid (`bValid = false`, 2046), and any one of these makes it valid again: `HillsMakesValid` on hills (2054), `FreshWaterMakesValid` with fresh water (2059), `RiverSideMakesValid` by a river (2064), a valid terrain (`Improvement_ValidTerrains`, 2069), the improvement already there listed in `Improvement_ValidImprovements` (2074), a valid feature (`Improvement_ValidFeatures`, 2079). If none does, it cannot be built there (2084).
3. **So:** with no `Improvement_ValidImprovements` row it goes over whatever improvement stands on a tile its other rules allow. If none of those rules is set (the Landmark has no terrains or features), it can never be built. `CvPlot::canBuild` (around 2219-2231) also refuses to replace a Permanent improvement, or one of the same type. No base improvement is Permanent.
4. **Related (mountain and city lists):** `CvPlot::calculateImprovementYieldChange` (7107-7108) runs the neighbour loop only when the city value or the mountain value for that yield is above 0. A negative value in one list therefore applies only while the other list has a positive value for the same yield. 5CAM asks for at least 1 in both.

## Faith has no percent bonus anywhere

Read in the same source (`CvGameCoreDLL_Expansion2`):

1. `CvCity::GetFaithPerTurn` (`CvCity.cpp` 7635-7661) adds the city's faith from buildings, terrain (`GetBaseYieldRateFromTerrain(YIELD_FAITH)`), policies, traits and religion, and multiplies only by `PUPPET_FAITH_MODIFIER` in a puppet city. No yield-rate modifier is applied.
2. `CvPlayer::GetTotalFaithPerTurn` (`CvPlayer.cpp` 9977-9995) sums the cities, minor civilizations and founder beliefs; no player modifier either.
3. So no table can give a percent more faith: `Trait_YieldModifiers` rows for faith do nothing (see that section), and `Buildings` and `Policies` have no faith rate column. A flat amount works (a building's `Building_YieldChanges`, a unique ability's `Trait_YieldChanges`). Culture, by contrast, has `Buildings.CultureRateModifier` (city) and `GlobalCultureRateModifier`.
