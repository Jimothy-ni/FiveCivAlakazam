# How unmodified BNW game code reads Projects and its four lists (Project_Flavors, Project_Prereqs, Project_ResourceQuantityRequirements, Project_VictoryThresholds)

## Source used (read this first)

- The game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer.
- `BASE/` stands for its folder `CvGameCoreDLL_Expansion2/`. Line numbers are of that version.
- Base rows: `docs/reference/civ5db/` (`Projects.csv`, `Project_Flavors.csv`, `Project_Prereqs.csv`, `Project_ResourceQuantityRequirements.csv`, `Project_VictoryThresholds.csv`, `Victories.csv`, `Units.csv`, `SpecialUnits.csv`, `GameSpeeds.csv`, `Eras.csv`, `HandicapInfos.csv`, `Defines.csv`, `PostDefines.csv`).
- **Scope:** DLL only. The exe (renderer, sound, movies, spaceship model) and the Lua UI (city production list, Civilopedia, tooltips) are not in this source. Where a column only reaches them it says **not in the game code read**.
- "Read" = traced in the code. Nothing here was run in a game.

## The base rows (BNW, all DLC)

| ID | Type | MaxGlobal | MaxTeam | Cost | Spaceship | AllowsNukes | VictoryPrereq | TechPrereq |
|---|---|---|---|---|---|---|---|---|
| 0 | PROJECT_MANHATTAN_PROJECT | -1 | 1 | 750 | 0 | 1 | — | TECH_ATOMIC_THEORY |
| 1 | PROJECT_APOLLO_PROGRAM | -1 | 1 | 750 | 0 | 0 | VICTORY_SPACE_RACE | TECH_ROCKETRY |
| 2-5 | PROJECT_SS_COCKPIT / _STASIS_CHAMBER / _ENGINE / _BOOSTER | -1 | 1 (booster 3) | **-1** | 1 | 0 | VICTORY_SPACE_RACE | — |

Every base row has `Requirements`, `MovieDefineTag`, `EveryoneSpecialUnit`, `CreateSound`, `AnyonePrereqProject` empty and `NukeInterception`, `CultureBranchesRequired`, `TechShare`, `VictoryDelayPercent`, `Religious` = 0. Icons are all in `BW_ATLAS_2`. `Project_ResourceQuantityRequirements` is **empty**. BNW has no Utopia Project (G&K's culture victory project is gone).

---

# Part 0. What a project is and what building one does

## Life of a project
1. **Loading.** `CvProjectEntry::CacheResults` (`BASE/CvProjectClasses.cpp` 33-100), called by `PrefetchCollection(GC.getProjectInfo(), "Projects")` (`CvDllDatabaseUtility.cpp` 315; template `CvDllDatabaseUtility.h` 101-136, rows `ORDER BY ID`, a gap in IDs leaves a NULL entry).
2. **Can it be started?** `CvCity::canCreate` (`CvCity.cpp` 2640-2670) = `CvPlayer::canCreate` (`CvPlayer.cpp` 7256-7414) + Lua `CityCanCreate`. In order: not barbarian (7268), **not a city-state** (7274), `Cost != -1` (7280), team has `TechPrereq` (7286), `CultureBranchesRequired` (7293), `VictoryPrereq` (7302-7317), world/team limit (7320-7328). Only when not just testing visibility: resources (7332-7346), limits counting projects already in production on the team (7349-7357), nukes-disabled (7359-7373, dead, see P16), `AnyonePrereqProject` (7375-7381), `Project_Prereqs` (7383-7389). Then Lua `PlayerCanCreate` (7402) may veto.
   - So **tech, policy branches, victory, limits hide the project**; missing resources and missing prerequisite projects leave it **visible but not buildable** (how the UI shows that is not in the game code read).
3. **Production.** `pushOrder` `ORDER_CREATE` (`CvCity.cpp` 11344-11351) adds 1 to team and player "making" counts. Cost: see P10. Modifiers: `CvCity::getProductionModifier(ProjectTypes)` (5179-5195) = general city modifiers + player modifiers + **space modifiers only if `Spaceship = 1`**. **Wonder production bonuses do not apply to projects.** A Great Engineer cannot hurry a project (`CvUnit::canHurry` needs `isProductionBuilding`, `CvUnit.cpp` 7419). **Gold purchase is off** (`PROJECT_PURCHASING_DISABLED = 1`, `CvCity.cpp` 12273); the faith branch of `IsCanPurchase` has no project case, so no faith purchase either.
4. **Completion.** `popOrder` `ORDER_CREATE` (`CvCity.cpp` 11591-11619) → `CvCity::CreateProject` (12061-12151) → `CvTeam::changeProjectCount(eProject, +1)` (`CvTeam.cpp` 4259-4413). Overflow carries on; overflow above the cap becomes gold at `MAXED_PROJECT_GOLD_PERCENT` 300% (11614-11618).
5. **Lost race.** Each turn, production stored in a project the player can no longer build because it is maxed out is turned into gold at 300% and cleared (`CvCity.cpp` 12868-12899, message `TXT_KEY_MISC_LOST_WONDER_PROD_CONVERTED`).
6. The spaceship parts (Cost -1) are never built in a city: a unit with `Units.SpaceshipProject` is moved to the capital and `CvUnit::DoBuildSpaceship` (`CvUnit.cpp` 7833-7857) calls `CreateProject` for it.

## What `CvTeam::changeProjectCount` does (the whole effect of a project), `CvTeam.cpp` 4259-4413
1. Game-wide created count +1 (`incrementProjectCreatedCount`) and **team** count +1. The count belongs to the **team**, not the player: in a team game every member "has" it.
2. Project art bookkeeping (a Civ IV leftover; only Lua reads it, 4216-4256).
3. `NukeInterception` added to the team's counter (4298) → **nothing reads it** (P11).
4. `TechShare` → tech sharing switched on (4300-4303) → **works** (P13).
5. If the project has a `Project_VictoryThresholds` row: recompute "can launch" and run the full victory test now (4305-4312) → **can win the game** (PV).
6. If added (not removed): `EveryoneSpecialUnit` made valid for the whole game (4316-4319), `AllowsNukes` turns nukes on for the whole game (4321-4324).
7. If the game is past setup: replay message, and **every living major civ** gets a city message (active player) and a `NOTIFICATION_PROJECT_COMPLETED` (4362-4395): with the team's name if met, "unknown civ" if not. This happens for **every** project, limited or not.
8. `Project_ResourceQuantityRequirements`: each player on the team has the resources **marked as used, permanently** (4398-4413).

**Nothing else.** There is no yield, building, free unit, policy, happiness, culture, tourism or score effect in the project code, and **no Lua game event fires on completion** in this DLL (only the `CityCanCreate`/`PlayerCanCreate` tests exist). Score does not count projects (searched `CvPlayer.cpp`/`CvGame.cpp`).

## Who reads a project count (the full list from a search for `getProjectCount`, `getProjectCreatedCount`, `isProjectMaxedOut`, `isProjectAndArtMaxedOut`)
- Limits: `CvPlayer::canCreate`, `CvPlayer::isProductionMaxedProject` (7574-7591).
- **`Units.ProjectPrereq`**: a unit cannot be trained until the team has ≥ 1 of the project (`CvPlayer.cpp` 6817-6830, tooltip `TXT_KEY_NO_ACTION_UNIT_PROJECT_REQUIRED`). Base: Atomic Bomb and Nuclear Missile need Manhattan; the four SS units need Apollo. **This is the only other table that can reward a project.** There is no project column on Buildings, Policies, Beliefs, Techs, Traits or Improvements (base CSV headers searched).
- **`Units.SpaceshipProject`**: the unit's part counts against the project's team limit (`CvPlayer.cpp` 6790-6802) and creates the project when added to the capital.
- Other projects: `Project_Prereqs`, `AnyonePrereqProject`.
- Victory: `CvGame::testVictory` (`CvGame.cpp` 8713-8728) via `Project_VictoryThresholds`.
- Spaceship graphics in the capital (`CvCity::setupSpaceshipGraphics` 1119-1190 and `CreateProject`), keyed on the PostDefines (P2).
- AI: `PROJECT_APOLLO_PROGRAM` looked up **by name** (`CvEconomicAI.cpp` 4002, `CvGrandStrategyAI.cpp` 731, 1133) or by `SPACE_RACE_TRIGGER_PROJECT` (`CvHomelandAI.cpp` 3784, 3979) for space-race behaviour.
- Lua (`Lua/CvLuaTeam.cpp`, `CvLuaCity.cpp`): counts, production, art types; UI use is not in the game code read.

### Answer: what can a new project do?
- **With no special column it does nothing when completed except count**, send everyone a notification and replay message, and consume resources if listed. It is a "prestige" build.
- It becomes useful only by (a) `TechShare`, (b) unlocking units through `Units.ProjectPrereq`, (c) unlocking other projects, (d) a victory threshold, or (e) the global switches `AllowsNukes`/`EveryoneSpecialUnit` (which do nothing new in base BNW, see P16, P20). A Lua mod can read the count; table-only, that is the list.

---

# Part 1. Projects columns

### P1. ID
1. **Read:** `CvBaseInfo::CacheResults` (`CvInfos.cpp` 47-76) and the type map (`CvDllDatabaseUtility.cpp` 128-160).
2. **Effect:** index of the project in every per-project array (team counts, city production, AI weights).
3. **Kind:** int, contiguous from 0.
4. **Traps:** a gap leaves a NULL entry, and several loops dereference `GC.getProjectInfo(i)` without a NULL check (`CvTeam.cpp` 4336-4340, 4709-4723, `CvProjectProductionAI.cpp` 72-88 checks, the others do not): **let the database assign the ID** (insert without ID). Base 0-5.

### P2. Type
1. **Read:** type map → `GC.getInfoTypeForString`. All types of all tables are registered **before** any table is cached (`CvDllDatabaseUtility.cpp` 128-160), so projects may name projects defined later.
2. **Effect:** name used by other tables (`Units.ProjectPrereq`, `Units.SpaceshipProject`, the four lists, `PostDefines`).
3. **Hard-coded names:** `PROJECT_APOLLO_PROGRAM` by name in three AI files (above); `PostDefines` rows `SPACE_RACE_TRIGGER_PROJECT` = Apollo, `SPACESHIP_CAPSULE` = Cockpit, `SPACESHIP_BOOSTER`, `SPACESHIP_STASIS`, `SPACESHIP_ENGINE`, `MANHATTAN_PROJECT` = Manhattan (resolved to IDs at load, `CvDllDatabaseUtility.cpp` 201-230; used `CvCity.cpp` 1125-1134, 12069-12073; `MANHATTAN_PROJECT` is read into `CvGlobals` 5516 and **used nowhere**). There is **no fixed enum** of projects.
4. **Safe:** a new, unique `PROJECT_…` name. Never reuse or delete the six base types (spaceship graphics, AI and SS units depend on them).

### P3. Description
1. **Read:** `CvBaseInfo` (text key, localised; it is also the project's `TextKey` because Projects has no `Text` column, `CvInfos.cpp` 61-73).
2. **Effect:** the name in the completion notification and replay message (`CvTeam.cpp` 4362-4364), the city message "created … in …" (`CvCity.cpp` 11732-11735), the maxed-out gold message, spy intrigue ("is building …", `CvEspionageClasses.cpp` 3023-3030), the "unit needs project" tooltip (`CvPlayer.cpp` 6826). The UI uses it everywhere else.
3. **Kind:** `TXT_KEY_…` with a Language row. **Trap:** a missing text row shows the raw key.

### P4-P6. Civilopedia, Strategy, Help
Read into `CvBaseInfo` (`CvInfos.cpp` 52-54) and **not used by the DLL**. UI only (Civilopedia page, advisor/strategy text, tooltip). Base: `…_PEDIA`, `…_STRATEGY`, `…_HELP` keys; the SS parts share `TXT_KEY_UNIT_HELP_SS_PART`/`_SS_BOOSTER`. Help is the only place that says what the project does.

### P7. Requirements
**Not read** by the DLL (no `"Requirements"` in the source). Empty on every base row. The screens show it as an extra line of the production tooltip.

### P8. MaxGlobalInstances
1. **Read:** `CvProjectClasses.cpp` 38. **Used:** `isWorldProject` = `!= -1` (`CvGameCoreUtils.cpp` 579-587); `CvGame::isProjectMaxedOut` (`CvGame.cpp` 7301-7314): maxed when `created count in the whole game + extra >= MaxGlobalInstances`.
2. **Effect:** a cap over **all teams together**. -1 = no world cap.
3. **Traps:**
   - `0` (or any value ≤ 0 other than -1) = **never buildable** (0 ≥ 0 is always maxed).
   - Several teams may build a world project at the same time (the "in production" term only counts the builder's own team, 7349-7352). Losers get their production back as 300% gold (Part 0, step 5).
   - A world project uses the AI's `AIWorldCreatePercent` instead of `AICreatePercent` (P10).
   - Base: **all -1**. Vanilla BNW has no world project; every team may build Manhattan and Apollo.

### P9. MaxTeamInstances
1. **Read:** 39. **Used:** `isTeamProject` = `!= -1` (`CvGameCoreUtils.cpp` 589-597); `CvTeam::isProjectMaxedOut` (`CvTeam.cpp` 4200-4213).
2. **Effect:** a cap per **team**. Projects have **no per-player ("national") limit**; the team is the smallest unit. One team member's project fills the limit for all members.
3. **Traps:**
   - `0` = never buildable.
   - Only one city per team can be building a team-capped project at a time (`getProjectMaking` is team-wide, `CvPlayer.cpp` 7354-7357), unless MaxTeam > 1.
   - **Both -1 = unlimited**: any city can build it again and again, forever. Every completion repeats every effect: another notification to every civ, more resources used up, more NukeInterception. The AI will repeat it too if it has flavor.
   - Base: 1, booster 3.
4. **Safe:** `MaxGlobal -1, MaxTeam 1` (like Manhattan) for "each civ once"; `MaxGlobal 1, MaxTeam 1` for a true world project.

### P10. Cost
1. **Read:** 40. **Used:** `CvPlayer::getProductionNeeded(ProjectTypes)` (`CvPlayer.cpp` 7747-7783) and `canCreate` (7280).
2. **Effect:** production needed = `Cost`
   × `MINOR_CIV_PRODUCTION_PERCENT`/100 (150; city-states only, but they cannot build projects)
   × `PROJECT_PRODUCTION_PERCENT`/100 (100)
   × game speed `CreatePercent`/100 (Quick 67, Standard 100, Epic 150, Marathon 300)
   × **start** era `CreatePercent`/100 (Ancient 100, Classical 85, Medieval 75, Renaissance 55, Industrial 37, Modern 30, Atomic 30, Information 21)
   × for AI players (not human, not an AI teammate of a human): game handicap `AIWorldCreatePercent` (world projects) or `AICreatePercent` (others), then × (100 + `AIPerEraModifier` × the AI's current era index)/100;
   at least 1. Integer division at each step.
   **Not scaled** by map size or number of players or cities.
   Example: Manhattan 750 → Marathon 2250, Quick 502; a Deity AI in the Atomic era (index 6): 750 × 50% = 375 × (100 − 30)% = 262.
3. **Traps:**
   - `-1` = **cannot be built in a city at all** (the SS parts). Only a unit with `SpaceshipProject` can create it.
   - `0` = 1 production (finished next turn).
   - Spies: `canSpyDestroyProject` (`CvPlayer.cpp` 22890-22925) refuses Cost ≤ 0, but **nothing calls it** (dead code).
4. **Safe:** any positive number; base scale 750 for late-game.

### P11. NukeInterception
1. **Read:** 41. **Used:** added × count to the team's `m_iNukeInterception` (`CvTeam.cpp` 4298, 2652-2663).
2. **Effect:** **none in the DLL.** `getNukeInterception` is read only by Lua (`Lua/CvLuaTeam.cpp` 574-584); the nuke code never checks it. Whether the UI or exe uses it is not in the game code read. A Civ IV (SDI) leftover.
3. Base: 0 everywhere.

### P12. CultureBranchesRequired
1. **Read:** 42. **Used:** `CvPlayer::canCreate` 7293-7299.
2. **Effect:** the **player** (not team) must have **finished** at least this many policy branches. Finished = every policy of the branch adopted (`CvPolicyClasses.cpp` 2270-2302, counted 3435-3451); the finisher bonus comes with that. Any `PolicyBranchTypes` row counts, ideologies included (only if all its tenets are taken).
3. **Kind:** int; 0 = no requirement. Hides the project until met.
4. **Traps:** a number above the branches a player can finish hides the project for ever. G&K's Utopia used 5; BNW base rows are all 0.
5. **Safe:** 0-3 as a "culture-gated" project.

### P13. TechShare
1. **Read:** 43. **Used:** `changeProjectCount` 4300-4303 → `CvTeam::changeTechShareCount(TechShare − 1, …)` (3084-3097) → `updateTechShare` (5781-5837). Same mechanism as `Buildings.TechShare` (`CvTeam.cpp` 690-693).
2. **Effect (works):** from then on the team **receives free any tech that at least `TechShare` other teams it has met already know.** Checked at once for all techs, again whenever any team learns a tech (5565-5575) and whenever the team meets a new team (3332). Granted with announcement (`setHasTech(…, true, true)`). With several tech-share sources the smallest number wins. Removing the project does not take techs back.
3. **Kind:** int, 1 to `MAX_TEAMS` (64); 0 or out of range = nothing.
4. **Traps:**
   - **City-state teams count** (the loop is over all alive civ teams the team has met, `CvTeam.cpp` 5800-5820). In a normal game that makes small numbers very strong: `TechShare 1` = every tech anyone you met has; 2-3 = catch-up to the leaders.
   - Team-wide, and it never stops.
   - Base: 0 everywhere (no base building uses it either).
5. **Safe:** this is the **one real standalone reward** a project can give. 3 or more with a hard tech is mild; 1-2 is game-breaking.

### P14. VictoryDelayPercent
1. **Read:** 44. **Used:** only in `CvTeam::getVictoryDelay` (4704-4725), and **nothing calls `getVictoryDelay`**.
2. **Effect:** **none** in the DLL. (Civ IV spaceship travel-time leftover; BNW's spaceship wins on completion, no flight.) Base 0.

### P15. Spaceship
1. **Read:** 46. **Used:**
   - production: the city's and player's **space production modifiers** apply (`CvCity.cpp` 5189-5194, `CvPlayer.cpp` 7977-7982), e.g. Buildings.SpaceProductionModifier;
   - on completion (`CvCity::CreateProject` 12098-12147): if the team now "can launch" the `VictoryPrereq` victory, `sendLaunch` (whose handler `CvPlayer::launch`, 22702-22710, does nothing); otherwise the **spaceship model is redrawn at this city's plot** from the counts of the four PostDefine parts;
   - spies (dead code, P10).
2. **Kind:** bool. **It does not make the project count for any victory by itself**; that is `Project_VictoryThresholds`.
3. **Traps:** a city-built `Spaceship = 1` project sends a spaceship-model update to whatever city built it (the exe draws something there; untested). Base: only the four SS parts.
4. **Safe:** 0 for new projects.

### P16. Religious
**Not read** by the DLL (no `"Religious"` anywhere; `CvProjectEntry` has no such field). 0 on every base row. Does nothing.

### P17. AllowsNukes
1. **Read:** 47. **Used:** `changeProjectCount` 4321-4324 → `CvGame::makeNukesValid(true)` (`CvGame.cpp` 7389-7392); `canCreate` 7359-7373.
2. **Effect:** a **single game-wide switch**: once any team finishes any `AllowsNukes` project, units with `NukeDamageLevel != -1` become trainable **for every civ** as far as this check goes (`CvPlayer.cpp` 6884-6893). Each nuke unit is still gated by its own `ProjectPrereq` (base: Manhattan, for the builder's team only) and by the World Congress nuclear ban (6895-6902).
3. **Traps:**
   - Never switched off again.
   - In base it only matters as "Manhattan switches nukes on"; a second AllowsNukes project would do nothing new once Manhattan exists — **unless** a mod's nuke unit has no `ProjectPrereq`: then this project unlocks it for everyone.
   - The `canCreate` branch "nukes disabled" tests `isNoNukes`, whose counter is never changed in the DLL (`changeNoNukesCount` has no caller): dead.
4. **Safe:** 0 for an ordinary project.

### P18. MovieDefineTag
Read (49) into `m_strMovieArtDef`; the getter `GetMovieArtDef` is **never called** and there is no DLL interface for projects that passes it to the exe. Whether the exe reads the database itself is not in the game code read. Empty on every base row, so a new project without a movie is like all base projects.

### P19. VictoryPrereq
1. **Read:** 51-52, `getInfoTypeForString(…, true)`: misspelled or empty → -1, silently.
2. **Effect:** `CvPlayer::canCreate` 7302-7317: the project is **hidden** when that victory is switched off in game setup (`isVictoryValid`), for city-states, and when the team's victory countdown is running (the countdown is never set in this DLL). For `Spaceship = 1` projects it also names the victory to "launch" (P15).
3. **Traps:** it does **not** make the project count towards the victory (that is PV). A misspelling silently removes the condition.
4. Base: Apollo and SS parts = `VICTORY_SPACE_RACE`.
5. **Safe:** any victory ("only when Science Victory is enabled" is `VICTORY_SPACE_RACE`); harmless.

### P20. TechPrereq
1. **Read:** 54-55, `getInfoTypeForString(…, true)`.
2. **Effect:** team must have the tech (`CvPlayer.cpp` 7286-7290). Hides the project until then.
3. **Trap:** **empty or misspelled = available from turn 1** (`HasTech(NO_TECH)` is true, `CvTechClasses.cpp` 1833-1838). SS parts have none because Cost -1 already blocks them.

### P21. EveryoneSpecialUnit
1. **Read:** 57-58, `getInfoTypeForString`.
2. **Effect:** on completion, `CvGame::makeSpecialUnitValid` for the whole game (4316-4319, `CvGame.cpp` 7373-7377): units whose `Units.Special` is that SpecialUnits row become trainable **for every civ** (the check is `CvPlayer.cpp` 6904-6912).
3. **Traps:** every base `SpecialUnits` row (`FIGHTER`, `PEOPLE`, `MISSILE`, `STEALTH`) has `Valid = 1` and is made valid at game start (`CvGame.cpp` 358-368), so **in base BNW this column does nothing**. It only matters with a modded `SpecialUnits` row `Valid = 0`, and then it unlocks for everyone, not the builder. Never switched off.
4. Base: empty. 5CAM makes no SpecialUnits rows.

### P22. CreateSound
Read (60-61) and stored; `GetCreateSound` is **never called** in the DLL and is not passed to the exe through any DLL interface. Not in the game code read beyond that. Empty on every base row. Leaving it empty is what all base projects do.

### P23. AnyonePrereqProject
1. **Read:** 63-64, `getInfoTypeForString`.
2. **Effect:** `CvPlayer::canCreate` 7375-7381: buildable only after **any team in the game** has completed that project (`getProjectCreatedCount > 0`). Not checked for visibility, so the project shows but cannot start.
3. **Traps:** misspelling = no condition; naming itself = never buildable. Base: empty.
4. **Safe:** it means "someone in the world must have finished X first".

### P24-P25. PortraitIndex, IconAtlas
**Not read by the DLL.** UI only (production list, Civilopedia, notifications' icon). Base: `BW_ATLAS_2`, indices 33-41. A new project needs an existing atlas/index pair (reuse a base icon) or its own atlas; with none, what the UI shows is not in the game code read (most likely an empty/missing icon, no crash found in the DLL since it never reads them).

---

# Part 2. The four lists

## PF. Project_Flavors (ProjectType, FlavorType, Flavor)
1. **Read:** `kUtility.SetFlavors(…, "Project_Flavors", "ProjectType", …)` (`CvProjectClasses.cpp` 96) = `PopulateArrayByValue` over `Flavors` (`CvDatabaseUtility.cpp` 218-264): an unknown FlavorType is dropped by the join; duplicates do not add, last row wins.
2. **Effect (AI only):**
   - city build choice: each city's flavors × the project's flavors = its weight (`CvProjectProductionAI.cpp` 72-88; `CvCityStrategyAI.cpp` 375-391), then reweighted by turns left; the city picks at random among the top `CityProductionNumOptions` buildables (`CvCityStrategyAI.cpp` 986-994, 1033-1037). Puppets do not consider projects (922).
   - advisor recommendation for humans (`CvAdvisorRecommender.cpp` 96-110, 545-575: the flavor decides which advisor recommends it).
3. **Trap:** **no flavors = weight 0 = the AI practically never builds it** (read, not tested). An unlimited project with high flavor would be built over and over.
4. Base: Apollo SPACESHIP 250, WONDER 10, SCIENCE 25; Manhattan NUKE 250, OFFENSE 20, DEFENSE 20.
5. **Safe:** 1-3 flavors with base-like values (10-50; 250 only for "drop everything" projects).

## PP. Project_Prereqs (ProjectType, PrereqProjectType, AmountNeeded)
1. **Read:** `PopulateArrayByValue(m_piProjectsNeeded, "Projects", "Project_Prereqs", "PrereqProjectType", "ProjectType", …, "AmountNeeded")` (97). Unknown project dropped; duplicates: last row wins.
2. **Effect:** `CvPlayer::canCreate` 7383-7389: the **team** must have at least `AmountNeeded` of each listed project. Not checked for visibility (shows, cannot start).
3. **Kind:** int; 0 = no requirement. **Yes, it is an amount**: e.g. needing 2 of a repeatable project works.
4. **Traps:** an amount above the prereq's `MaxTeamInstances` = never buildable. A cycle (A needs B, B needs A) = neither ever buildable.
5. Base: the four SS parts need 1 Apollo (irrelevant to the city, since Cost -1; the SS **units** are gated by `Units.ProjectPrereq`).

## PR. Project_ResourceQuantityRequirements (ProjectType, ResourceType, Quantity)
1. **Read:** `PopulateArrayByValue(…, "Resources", …, "Quantity")` (68).
2. **Effect:**
   - to start (and to continue an order, `bContinue`): the player needs that many **available** units of the resource (`CvPlayer.cpp` 7332-7346). Not reserved during production.
   - on completion: **every player on the team** has `Quantity` of it marked **used, permanently** (`CvTeam.cpp` 4398-4413). It is never given back unless the project count goes down (only through the victory reset, which never runs, see PV).
3. **Traps:**
   - It is a permanent cost, like a unit that never dies; a teammate without the resource goes below zero (shortage effects for strategic resources not traced here).
   - A repeatable project uses it up again each time.
   - A luxury or bonus resource: `getNumResourceAvailable` works for any resource; luxuries used this way would stop giving happiness (not traced).
   - Base: **empty table**; vanilla never uses it.
4. **Safe:** strategic resources, small amounts, limited projects; the resources are used up for ever.

## PV. Project_VictoryThresholds (ProjectType, VictoryType, Threshold, MinThreshold)
1. **Read:** custom query (`CvProjectClasses.cpp` 70-94). `VictoryType` via `getInfoTypeForString(…, true)`, **no check**: an unknown VictoryType gives index -1 and the code writes `m_piVictoryThreshold[-1]` = **memory corruption at load** (read, not tested).
   `GetVictoryMinThreshold` (249-265) returns `MinThreshold`, or `Threshold` when MinThreshold is 0.
2. **Effect:**
   - **Victory:** `CvGame::testVictory(eVictory, eTeam)` (`CvGame.cpp` 8411-8730): after the victory's own conditions, the team must have at least `MinThreshold` of **every** project with a row for that victory (8713-8728). It is an **extra AND condition** on that victory.
   - Every time such a project is completed the game re-tests victory **at once** (`CvTeam.cpp` 4305-4312).
   - `Threshold` (as opposed to MinThreshold) feeds only the dead `getVictoryDelay` and the `> 0` "re-test" switch.
   - Reset: `resetVictoryProgress` (`CvTeam.cpp` 4742-4780) would wipe such projects when the capital falls, but only while a victory countdown runs, and nothing sets one in this DLL: in practice **spaceship parts are not lost when the capital falls** (read; the reset in `CvPlayer.cpp` 2112 is also called on the captor's team).
3. **This is how the space race works:** `VICTORY_SPACE_RACE` has no other condition (`Victories.csv`), so **a team wins the moment it holds 1 Cockpit, 1 Stasis Chamber, 1 Engine and 3 Boosters**.
4. **Traps (game-breaking):**
   - A row for `VICTORY_SPACE_RACE` on a new project **adds a part every civ must build** to win by science. If the project cannot be built (Cost -1, no unit creates it, limit taken by someone else), **science victory becomes impossible**.
   - A row for `VICTORY_CULTURAL`, `VICTORY_DIPLOMATIC`, `VICTORY_DOMINATION` (as far as `testVictory` goes) gates that victory behind the project.
   - Deleting the base SS rows makes the space-race victory have **no condition at all**: the first team tested after the minimum turns would win (`MIN_GAME_TURNS_ELAPSED_TO_TEST_VICTORY`), read, not tested.
   - With a world limit, a project needed for a victory can be taken by one team, locking everyone else out.
5. **Safe:** nothing here is harmless; a row belongs only to a mod about a victory.

---

# Part 3. Adding a new project

- **Loading:** safe. No enum or array of fixed size: per-project arrays are sized from the table (`GC.getNumProjectInfos`), the AI weight vector's `SAFE_ESTIMATE_NUM_PROJECTS 18` (`CvProjectProductionAI.h` 16) is only a starting reserve (other AI vectors run past their estimates in base, e.g. 135 for 162 buildings). Types are resolved by name after every type is registered. Let the DB assign the ID.
- **Saved games:** team and game counts are saved by type hash, but city project production and player "making" counts are saved by position (`CvCity.cpp` 13413, `CvPlayer.cpp` 22042), and each city's AI weights are read as "one int per project in the **current** table" (`CvProjectProductionAI.cpp` 36-55), which misreads the save if the count changed. Adding or removing a project between save and load is **not safe** (the usual rule: mods are fixed per save).
- **No art/sound/movie:** the DLL never uses `MovieDefineTag`, `CreateSound`, `PortraitIndex`, `IconAtlas`; all base rows have no movie and no sound. Missing icon behaviour is UI (not in the game code read).
- **Crash risk found while reading:** the completion notification uses the **team leader's capital without a NULL check** (`pLeadersCapital->GetIDInfo()`, `->getX()`, `CvTeam.cpp` 4365-4392), for every completed project once the game is running. A team whose leader (the first alive player of the team, `CvTeam::getLeaderID` 2400-2414) has no capital would crash there: a civ without a Palace (see `civilization-starts.md` FB2), or in team games a leader who has lost all cities. Read, not tested. Base projects share this, so it is not new; it is another reason **never to drop the free Palace**.
- **City-states** never build projects; **barbarians** neither.

## An ordinary project
What it needs: a `Type`, `Description` and `Help`, a `TechPrereq`, a `Cost` above 0, a limit ("each civ once" = -1/1, "first civ only" = 1/1, "repeatable" = -1/-1), `Project_Flavors`, and an icon (or a base atlas and index). **It gives nothing on its own** unless `TechShare` is set or a unit or another project is tied to it (`Units.ProjectPrereq`, `Project_Prereqs`). `EveryoneSpecialUnit`, `AllowsNukes`, `Spaceship` and `Project_VictoryThresholds` are global or can break a victory.

---

## Summary table

| Table.Column | Read by vanilla DLL | Effect in play | Main trap |
|---|---|---|---|
| Projects.ID / Type | yes | index / name | let DB assign ID; never reuse the 6 base types (PostDefines, AI by name) |
| Description | yes (text) | name in notifications, messages, spy intrigue | missing Language row shows the key |
| Civilopedia / Strategy / Help | read, unused | UI only | — |
| **Requirements** | **no** | nothing | — |
| MaxGlobalInstances | yes | world cap; -1 none | 0 = never buildable; base has no world project |
| MaxTeamInstances | yes | team cap; -1 none; no per-player cap | both -1 = repeatable for ever, every effect repeats |
| Cost | yes | × speed × start era (× AI handicap/era) | -1 = not city-buildable; no wonder bonuses, no gold/faith buy, no engineer hurry |
| **NukeInterception** | yes, **no consumer** | nothing | — |
| CultureBranchesRequired | yes | player must have finished N branches | too high = never |
| **TechShare** | yes | team gets techs known by ≥ N met teams (city-states count) | **1-2 is game-breaking**; the only standalone reward |
| **VictoryDelayPercent** | yes, **dead** | nothing | — |
| Spaceship | yes | space production mods; spaceship model edit at the city | does not count for victory by itself |
| **Religious** | **no** | nothing | — |
| AllowsNukes | yes | game-wide nukes switch, for everyone | global, permanent |
| MovieDefineTag | read, unused | not in the game code read | empty in base |
| VictoryPrereq | yes | hidden when that victory is off | misspelling = no condition; does not count towards it |
| TechPrereq | yes | needs the tech | **empty/misspelled = available turn 1** |
| EveryoneSpecialUnit | yes | SpecialUnits row valid for all | all base rows already valid: no effect |
| CreateSound | read, unused | not in the game code read | empty in base |
| AnyonePrereqProject | yes | someone in the world built X | shows but cannot start |
| PortraitIndex / IconAtlas | no | UI icon | reuse a base atlas |
| Project_Flavors | yes | AI build weight, advisor | none = AI never builds it |
| Project_Prereqs.AmountNeeded | yes | team needs N of each | above prereq's limit or cycle = never |
| Project_ResourceQuantityRequirements | yes | needed to start; **used up for ever** by each team member | empty in base; repeats on repeatable projects |
| **Project_VictoryThresholds** | yes | extra AND condition on a victory; spaceship = these rows | **can make a victory impossible or instant**; bad VictoryType = memory write at index -1 |
| Units.ProjectPrereq (other table) | yes | unit needs team ≥ 1 of project | the main way a project "gives" something |
| Completion in general | yes | team count +1, notification to all, replay message | leader without capital → NULL dereference (read) |

---

# Part 4. More about units, victories and sharing

## P4a. A unit that adds a project (Units.SpaceshipProject)
- `CvPlayer::canTrain` (`CvPlayer.cpp` 6790-6802): for a unit whose `SpaceshipProject` is set, training is refused when the **team** has the project maxed out (`CvTeam::isProjectMaxedOut`, the team limit only), or when `team's count of the project + the player's units of the class + the team's units of the class in production >= UnitClasses.MaxPlayerInstances` of the unit's class.
- `MaxPlayerInstances` is **-1 for every class except** `UNITCLASS_SS_COCKPIT`, `_SS_STASIS_CHAMBER`, `_SS_ENGINE` (1) and `_SS_BOOSTER` (3) (`UnitClasses.csv`). With -1 the test `count >= -1` is always true, so **a unit of any other class that names a project can never be trained**. A 5CAM unit (not unique) gets a class copied from its base unit's class (`generate/unit.ts`, step 3), so it keeps its base's limit: only a unit based on a spaceship unit can add a project.
- `CvUnit::CanBuildSpaceship` / `DoBuildSpaceship` (`CvUnit.cpp` 7794-7857): the unit adds the project only in its owner's **capital**, then dies (`kill(true)`).

## P4b. The science victory and the parts' limits
- `Project_VictoryThresholds.MinThreshold`: Cockpit 1, Stasis Chamber 1, Engine 1, Booster 3 (`Project_VictoryThresholds.csv`; `CvGame::testVictory`, see PV). A team limit below that, or a world limit other than -1 (only some teams could finish the parts), makes the science victory impossible for some or all teams; so does the Apollo Program at 0 or with Cost -1 (every spaceship unit needs it, `Units.ProjectPrereq`).

## P4c. Technology sharing bounds
- `CvTeam::changeProjectCount` (`CvTeam.cpp` 4300): sharing is switched on only when `TechShare > 0 && TechShare <= MAX_TEAMS` (64). Above 64 it does nothing.
- `CvTeam::updateTechShare(TechTypes)` (5781-5826): the smallest active sharing number N wins; a technology is given when at least N alive civilization teams the team has met know it (the loop is over `MAX_CIV_TEAMS`, city-states included). N = 1: every technology anyone met knows. N = 2: anything two met teams know, a fast catch-up.

## P4d. Who is told
- `CvTeam::changeProjectCount` (`CvTeam.cpp` 4368-4395): the city message and `NOTIFICATION_PROJECT_COMPLETED` go to every alive player in `0 .. MAX_MAJOR_CIVS`: **major civilizations only**, city-states are not told. Both the "met" and the "not met" branches read the team leader's capital (`pLeadersCapital`) without a NULL check (the not-met branch for the active player's city message).
