# Settings outside the guided editors

The less known settings of the game's tables, each read in the released
Brave New World code (the Firaxis DLL source's `CvGameCoreDLL_Expansion2`, cited as
`File.cpp line`) and the installed game's files (`Assets/`, the Brave New World copies under `Assets/DLC/Expansion2/`
where one exists). A setting is left out only where the game's code gives a reason, cited. Behaviour only the game can settle is in the game tests G440 to G454
(`docs/game-tests.md`).

## Settings outside the guided editors

### Offered

| Setting | What the game does with it | Where 5CAM offers it |
|---|---|---|
| `Buildings.ReplacementBuildingClass` | Not a civilization's replacement: once the player can build the civilization's building of the named class, this one can no longer be started (CvPlayer.cpp 7029-7039), and production put into it moves to that building (CvCity.cpp 12959-12975). The check is the player's (`CvPlayer::canConstruct` with its default arguments, no city), so a city that cannot build the upgrade (it lacks a building that one needs in the city) can then build neither. It calls `canConstruct` on the upgrade with no guard: a class naming itself, or a loop of classes (A stops once B, B once A), recurses without end, a crash once a player passes every earlier check of each building in it. No game building uses it. | Where and when tab, “Stops once this can be built”; validation refuses its own class and any loop through the game's and the mod's buildings (`building.replacementLoop`) (G441). |
| `Buildings.ThemingBonusHelp` | The theming tooltip while the building's works are not themed (CvCultureClasses.cpp 4800-4806), for a building with theming bonuses only (`IsThemingBonusPossible`, 4687-4701); shown by the Culture Overview (CultureOverview.lua 724, 782, 940; the city screen shows the tooltip only once themed, CityView.lua 370-375). | New building: Text tab; change: “Theming tip while not themed”. Warns when the building has no theming bonus (G442). |
| `Buildings.DisplayPosition`, `ArtInfoCulturalVariation`, `ArtInfoEraVariation`, `ArtInfoRandomVariation` | Engine art (CvDllBuildingInfo.h 31, 35-37). DisplayPosition above 0 makes the game place the building's model as a wonder's, and only for a building built or bought (`GetNumRealBuilding`: CvCity.cpp 1026-1033, CvPlayer.cpp 5467, CvBuildingClasses.cpp 2565). A tag two game buildings share with other values: the Colosseum's (Colosseum 2, Amphitheater, Constabulary, Police Station 0) and the Terracotta Army's (Great Firewall 0). | Written from the game building whose model “Looks like (3D model)” picks (`DB_BUILDING_ART_PLACEMENT`, the one that places it when two differ), on a new building and a change. A building only given free is not drawn when its model is placed as a wonder's; an ordinary model is untested (G442). |
| `Builds.Recommendation`, `ShowInTechTree`, `ShowInPedia` | The advisor's note on a recommended tile (GenericWorldAnchor.lua 259-264; empty: the yields added are listed); the small button on its technology in the tree (TechButtonInclude.lua 136); the list of worker actions on the technology's encyclopedia page (CivilopediaScreen.lua 2350). | Build change area (G443). |
| `Automates.ConfirmCommand` | The game asks “Are you sure?” first (CvInfos.cpp 1157-1163; CvGame.cpp 3119-3123; ConfirmCommandPopup.lua). | Automation change, “Its button” (G444). |
| `Civilizations.Playable`, `AIPlayable` | Playable off alone gives the civilization no spy set-up (CvEspionageClasses.cpp 117-120), which a computer player playing it would need (950). Both off: no one picks it, no computer player plays it. | One pick on a change to a game civilization, “Can be played” (by people or computer players; both together); a mix that is none of the two choices is one error, the pick's own, with this reason (G445). A new civilization always has both on. |
| `Diplomacy_Responses.Bias` | Each matching line is put into the pool Bias times (CvGame.cpp 5331-5362). Game rows use 1. | “How often” beside each line of “What the leader says” (G447). |
| `Eras.ShortDescription` | The Culture Overview's era column of Great Works (`GetGreatWorkEraShort`, CvCultureClasses.cpp 262-270; CultureOverview.lua 1282, 1449…). | Era change and new era, “Short name” (G449). |
| `Features.Civilopedia`, `Terrains.Civilopedia`, `Routes.Civilopedia`, `Specialists.Civilopedia`, `Strategy`, `GreatPeopleTitle` | Encyclopedia pages (CivilopediaScreen.lua 4478-4480, 4357, 4856, 3741-3747); a building's Great Person points (InfoTooltipInclude.lua 265; CivilopediaScreen.lua 3199). | Text boxes on the change areas (no new items of these kinds) (G449). |
| `Improvements.Goody`, `TilesPerGoody`, `GoodyRange` | A ruin: a unit entering takes a reward (CvPlot.cpp 3355 and its callers); new maps scatter every improvement with Goody on land by these numbers (MapGenerator.lua AddGoodies 671-705, CanPlaceGoodyAt 635-645), and so do ready-made maps with random ruins, which run the same function (CvWorldBuilderMapLoader.cpp 2121-2133, WorldBuilderRandomItems.lua 10; resource-placement.md). Ancient Ruins: 40 and 3. | New improvement and change, “Ancient ruin”; warns when the numbers are set without Goody (G450). |
| `Improvements.GraphicalOnly`, `ArtDefineTag` | The encyclopedia's improvement list skips it (CivilopediaScreen.lua 1253); engine art (CvDllImprovementInfo.h 32). | “Hidden from the encyclopedia”; “Looks like (3D model)” from the game improvements' tags (G450). |
| `MinorCivilizations.ArtStyleType`, `ArtStyleSuffix`, `ArtStylePrefix` | Engine art (CvDllMinorCivInfo.h 33-36). | One “City look” pick on a new city-state and a change: the civilizations' looks plus the three sets only city-states use (`DB_CITY_STATE_LOOKS`); a set no game row uses is refused: on a change by the pick's own check, on a new city-state with its kind, one error either way (G453). |
| `Policies.GridX/GridY`, `Technologies.GridX/GridY` | The panel's and tree's squares. | Change areas; a policy by the new policy's check (validate/itemRules.ts `policy.place`), a technology by `technology.place` (validate/otherSettingsRules.ts: a free square, left of what requires it, right of what it requires, as validate/graph.ts 160-235 checks a new one) (G454). |
| `PolicyBranchTypes.Title` | The policy screen's title for a leader mostly of this branch, with the leader's and civilization's names filled in (SocialPolicyPopup.lua 263-269; the game's: `{1_PlayerName:textkey} of {2_CivName:textkey}`). | Change, “Title of a leader who follows it”, `[leader]` and `[civilization]` written as the game's markup (G453). |
| `Projects.Requirements`, `Units.Requirements`, `Projects.Strategy` | An extra line at the end of the tooltip, appended raw (InfoTooltipInclude.lua 89-93, 377-381; so 5CAM writes `[NEWLINE]` before it, as the Settler's own text starts), shown only where a screen asks for it: the tooltip of what a city produces now (ProductionPopup.lua 819, 843), the tech tree's unlock buttons (TechButtonInclude.lua 556, 601) and the setup screen's unique-unit tooltip (UniqueBonuses.lua 22). Not in the production list: its tooltips pass `false` (ProductionPopup.lua 1230-1231). Words only, nothing enforced. The project's advice on its encyclopedia page (CivilopediaScreen.lua 3566). | Unit: new and change; project: change (a new project's shell has no box: an app limit) (G449). |
| `Resources.StartingResourceQuantity` | Every player starts with that many (CvPlayer.cpp 1295-1305). All game resources 0. | New resource and change, What it gives (G451). |
| `Resources.ArtDefineTag` (with `AltArtDefineTag`, `ArtDefineTagHeavy`, `AltArtDefineTagHeavy`) | Engine art (CvDllResourceInfo.h 35-38). | “Looks like (map model)”; the other three come with it from the game resource with the fullest set (`DB_RESOURCE_ART_SETS`) (G451). |
| `Resources.Area`, `RandApp3`, `RandApp4` | Read only by World Builder's random placement (WorldBuilderRandomItems.lua 21-23, 276), which the Scramble for Africa scenario also runs (ScrambleAfricaScenario/PostProcessAfrica.lua 7, 893), and CvArea.cpp 213 (a Lua method no game script calls). A ready-made map with random resources runs it too when a game starts on it (CvGame.cpp 428-458, CvWorldBuilderMapLoader.cpp 2107-2153; Earth, Americas, Asia, Mediterranean, Mesopotamia and five map-pack maps, resource-placement.md). | Offered in “Map generator fine-tuning”, said as those ready-made maps, World Builder and the Scramble for Africa scenario, as every box of the group. |
| `UnitPromotions.PostCombatPromotionsExclusive`, `Leader`, `DisabledHelp` | Only promotions no unit of the player has are picked after combat (CvPromotionClasses.cpp 1935, 1955-1970); a leader's promotion is never earned and given only by a leading unit (CvUnit.cpp 8694-8705, 8749, 8778-8800), and very likely no unit can lead without a script: `lead(-1)` returns false (8789-8792) and the unit panel's Lead order carries no unit, no computer player issues MISSION_LEAD (it is only handled, CvUnitMission.cpp 1153, 1631), and no shipped Lua handles BUTTONPOPUP_LEADUNIT (only registered, CvLuaEnums.cpp 95) (G468); help when it cannot be taken (UnitPanel.lua 1523-1531). | Flags on new and changed promotions, warning when no unit leads with it; DisabledHelp on a change only (a new promotion's shell has no box: an app limit) (G448). |
| `Civilizations.CivilopediaTag` (change) | The page reads `<tag>_HEADING_n`/`_TEXT_n` and a factoid (CivilopediaScreen.lua 3959-3990). | “New encyclopedia history” on a change: a page under a fresh tag with one heading (G454). |

### Kept out, with the precise reason

- `Buildings.NukeExplosionRand`: a meltdown crashes the game.
  `CvCity::doTurn` calls `doMeltdown` (CvCity.cpp 1497); on a hit (13170-13200) it calls
  `CvUnitCombat::ApplyNuclearExplosionDamage(plot(), 1)` (13192), which passes a NULL attacker (CvUnitCombat.cpp
  1893-1898). The city on that tile is always among the hit (`GenerateNuclearExplosionDamage` adds every city in the
  radius, 2055-2140), and the city's damage reads `pkAttacker->getOwner()` unchecked (2044, reached at damage level 1;
  also 2011 when a city dies, and 1933 for every unit hit). A stored value is refused by validation
  (`gameLimits.ts REFUSED_COLUMNS`). Game test G440.
- `Technologies.AdvancedStartCost` and `Worlds.AdvancedStartPointsMod`:
  one reason (`gameLimits.ts ADVANCED_START_WHY`). Every player starts with -1 points (CvPlayer.cpp 774), no setup
  screen offers them, and only a script can grant them (`Player:SetAdvancedStartPoints`, CvLuaPlayer.cpp 394-395), which
  no shipped Lua calls. The map size's is also never read (CvInfos.cpp 5682 has no caller).
- `Builds.EntityEvent`: `CvBuildInfo::getEntityEvent` (CvInfos.cpp 3703) has no caller; the engine's use is unknown (G446).
- `Automates.Automate`, `Command`: the game has two automations, fixed in CvGameCoreDLLUtil/include/CvEnums.h 1592-1603.
- `Leaders.CivilopediaTag` on a change: a page under a new tag would need the game's own name, subtitle, dates and
  titles (CivilopediaScreen.lua 4008-4080) copied as words the app does not hold: an app limit.
- `Technologies.Quote`, `Buildings.Quote` on a change: the engine reads the recording (AudioIntro, CvTechClasses.cpp
  142-145; WonderSplashAudio, CvDllBuildingInfo.cpp 119); whether a change could silence it is unknown (G452).
- `Technologies.Era`: the tree draws era bands over each era's columns (TechTree.lua 352-385).
- `Civilizations.ArtDefineTag`: stored (CvInfos.cpp 2128), no reader, not handed to the engine.
- `Buildings.MapCentering`, `Technologies.MapCentering`: a team mark nothing on screen reads (CvTeam.cpp 700-705, 5988,
  3045-3055).
- `AIEconomicStrategies.CheckTriggerTurnCount`, `MinimumNumTurnsExecuted`, `NoMinorCivs`, `WeightThreshold` on a
  leaning: 5CAM sets the timing so a leaning is tested every turn and ends with its stop technology (CvEconomicAI.cpp
  594-623, 712-718); the trigger number is read only by the game's own strategies' tests (3161-3297).
- `Concepts.CivilopediaPage`, `CivilopediaPageText`: only the tutorial's advisor window (AdvisorInfoPopup.lua 125-127, 220).
- `Eras.Abbreviation`: read only in lines the game switched off (CultureOverview.lua 1550, 1618). `Eras.Strategy`: no screen.
- `FakeFeatures`: only the encyclopedia reads it, and only moves, Impassable and defence (CivilopediaScreen.lua 4413-4430).
- `Features.AppearanceProbability`: only MapGenerator.lua 583-597's fallback, replaced by every shipped map script.
  `OccurrenceFrequency`: Brave New World reads Natural_Wonder_Placement's instead (AssignStartingPlots.lua 5678, 5927).
  Features' and terrains' art and sound: engine (CvDllFeatureInfo.h 38-40, CvDllTerrainInfo.h 33-35), an app limit.
- `GoodyHuts.Sound`: `CvGoodyInfo::getSound` has no caller.
- `HandicapInfos.AdvancedStartPointsMod`, `AIAdvancedStartPercent`, `Worlds.AdvancedStartPointsMod`: no caller, and a
  Brave New World game never gives Advanced Start points (CvPlayer.cpp 774 starts at -1; 19537-19743).
- `Improvements.BarbarianCamp`: camps are the rule BARBARIAN_CAMP_IMPROVEMENT (CvGlobals.cpp 5542); IsBarbarianCamp has
  no caller. `PromptWhenComplete`: the archaeology choice (CvPlot.cpp 8673-8690), meaningless without an artifact.
- `InterfaceModes.GotoPlot`: never loaded (CvInfos.cpp 5382-5400); `HighlightPlot`: loaded, no caller.
- `Leaders.Civilopedia`: no screen; `WorkAgainstWillingness`, `WorkWithWillingness`: never read (CvInfos.cpp 5541-5564).
- `Missions.Waypoint`, `Target`, `Build`, `EntityEventType`: no getter caller and not in CvDllMissionInfo.h.
- `Policies.Strategy`: the encyclopedia's line is switched off (CivilopediaScreen.lua 3683).
- `Projects.VictoryDelayPercent`: only CvTeam::getVictoryDelay (CvTeam.cpp 4722), which nothing calls.
- `Resources.PresentOnAllValidPlots`: never read. `Normalize`, `AITradeModifier`, `AIObjective`: loaded (CvInfos.cpp
  4606-4607, 4631), never read; kept as boxes marked “does nothing” (validation warns), since removing them would drop
  values older projects hold. `ConstAppearance`, `RandApp1/2`, `TilesPer`, `Unique`, `GroupRange`, `GroupRand`,
  `Player`, `PlacementOrder`, `MinLandPercent`: read only by World Builder's random placement, which the ready-made maps
  with random resources run at game start (resource-placement.md), and the Scramble for Africa
  scenario (PostProcessAfrica.lua); the hints say so. `MinAreaSize` is read by the game (CvPlot.cpp 1911).
- `Specialists.Cost`: `CvPlayer::canPrepare` always says no (CvPlayer.cpp 7417-7439); `Visible`: no caller.
- `Technologies.ScenarioTechButton`: only the scenarios' special tree buttons (TechButtonInclude.lua 406-429).
- `Terrains.Button`, `GraphicalOnly`: never read for terrains.
- `UnitPromotions.Button`, `LayerAnimationPath`: never read; `Sound`: `GetSound` has no caller, the panel plays its
  own fixed sound (UnitPanel.lua 890).

## Left-out tables

43 tables that seem to be only the game's own (`src/core/schema/tableCautions.ts`). Four are
offered; the others stay out, several with their reason below. What a player sees and what an editor can safely change are kept
apart: a table can be on screen (its pictures) while its rows are names the code binds (so no new row is safe).

Pictures: the game's own textures of these screens are packed in its UI archives (each with an `-index` file, so the
size stored says nothing about the size drawn). Each picture 5CAM writes is the size its screens draw it at, from the
screens' layout files, and uncompressed 32-bit as the game's own are (`src/core/art/pictures.ts`, `overlay`).

### GreatWorkSlots

Offered as a change to each of the three slot kinds (change area `greatWorkSlot`, "Great Work slot, its pictures and
tooltips"). The three rows are bound by name in the game's code (CvTypes.cpp 128-161) and the dig screen looks two up
by name (ChooseArchaeologyPopup.lua 97-98), so no new kind and no rename: a change edits only what the screens read.

- `FilledIcon`, `EmptyIcon`: the slot pictures. Read by the slot's name on the city screen (CityView.lua 363-365, 393,
  404), the Culture Overview (CultureOverview.lua 514-517, 902-905, 1042-1045) and the encyclopedia (CivilopediaScreen.lua
  3385). Offered as a pick of the game's pictures (the six the rows use and the artifact pair the game ships in
  `DLC/Expansion2/UI/Art/Icons` that no row uses) and as a picture of one's own. The slot is a 32x32 button
  (CityView.xml 201-204, CultureOverview.xml 24-43); the game's loose `GreatWorks_Artifact.dds` shows the file's form:
  32x128, uncompressed, the button's four looks one under another (as it is, lit, pressed, dimmed). Measured on that
  file: the lit look is each colour 36% of the way to white, the dimmed one 55% of the colour; 5CAM makes the four
  from one picture (`buttonStrip`).
- `EmptyToolTipText`: the tooltip of an empty slot (CityView.lua 405, CivilopediaScreen.lua 3390). A filled slot shows
  the Great Work's own tooltip (`Game.GetGreatWorkTooltip`, CityView.lua 394); there is no `FilledToolTipText`.
- `SlotsToolTipText`: the line a building's tooltip adds, with the slot count as `{1_NumSlots}`
  (InfoTooltipInclude.lua 278-280); the box's `[number]` is written as that blank.

### MinorCivTraits

Offered as a change to each of the five kinds (change area `cityStateKind`): every city-state of that kind, the game's
and this mod's, changes together. The game's code loads only the table's ID and Type pairs, as it does for every table
with both (CvDllDatabaseUtility.cpp 131-160, into the name-to-number map), and a city-state's kind is that ID: its
`MinorCivTrait` name is turned into the row's ID (CvMinorCivAI.cpp 9945). The kinds' effects are fixed by that number
(CvEnums.h 2561-2572), so a sixth row would be a kind with no effects, and the kinds' names and tooltips on the
city-state screens come from fixed keys (CityStateStatusHelper.lua 686-694). So ID and Type stay; a change edits:

- `TraitIcon`: the kind's symbol on the city banner (CityBannerManager.lua 511, tinted with the city-state's colour),
  the diplomacy list (DiploList.lua 594), the relationships screen (DiploRelationships.lua 421) and the city-state
  screens (CityStateDiploPopup.lua 202, CityStateGreetingPopup.lua 69); drawn 32x32 (CityBannerManager.xml 129).
- `TraitTitleIcon`: the heading picture of the two city-state screens (CityStateDiploPopup.lua 190,
  CityStateGreetingPopup.lua 40), drawn 300x200 (CityStateDiploPopup.xml 7).
- `BackgroundImage`: the faded picture behind them (CityStateDiploPopup.lua 193-194, CityStateGreetingPopup.lua 43-44);
  the game's are 524x300 DXT1, drawn 523x300.
- `Description`: the heading of the kind's city-states in the encyclopedia's list (CivilopediaScreen.lua 5753-5765,
  6633-6640), offered as the change's new name ("New heading").

### MinorCivTraits_Status

Offered as a change to each of the six influence levels (change area `cityStateStatus`). The screens pick a row by one
of six fixed names (`GetCityStateStatusRow`, CityStateStatusHelper.lua 48-91, names 68-90), and a missing or renamed
row is a Lua error on every banner (96, 110), so no row is added, removed or renamed. A change edits:

- `StatusIcon`: the backdrop behind the kind's symbol (142-147); a pick of the game's five or a 32x32 picture of one's own
  (CityBannerManager.xml 128).
- The bar of the side the level fills: ALLIES, FRIENDS and NEUTRAL fill `PositiveStatusMeter` and leave
  `NegativeStatusMeter` NULL; AFRAID, ANGRY and WAR the reverse. A NULL side hides that bar (110-130), never an error;
  filling it would draw both bars at once, so the box of the side a level leaves empty is not offered on that level and
  validation refuses it (a group's `notForRows`). An empty text would hand `SetTexture` an empty name: a box set to
  nothing is refused. The level's own bar picture is written to its side (`AreaAsset.columnFor`), 81x7: the bar's length
  in every layout and in the script (`kPosBarRange = 81`, CityStateStatusHelper.lua 16). Whether the game draws a
  picture of that size as it draws its own is game test G465.
- `StatusMeterIconAtlasIndex`: the marker, 0 to 4 in `CITY_STATE_INFLUENCE_METER_ICON_ATLAS` (one row of five,
  IconTextureAtlases.csv 472-473); at exactly no influence the screens show 4 whatever the level says (135-136).

### Flavors

Offered as a new kind, "Goal for computer players" (`flavor`). The game counts the flavors once every mod has loaded (`MaxRows`,
CvDllDatabaseUtility.cpp 375-390) and loops over that count everywhere (111 `getNumFlavorTypes()` loops); a leader's
values are read for every flavor there is (`Leader_Flavors`, CvInfos.cpp 5569), a missing one as 0 (`SetFlavors`'s default,
CvDatabaseUtility.h 84). So a new flavor is private among computer players: only the leaders and items that name it weigh it,
while a game flavor is weighed by every leader that has it. A human player is different: every flavor, a new one too, is set
to `DEFAULT_FLAVOR_VALUE` (5) (CvFlavorManager.cpp 200-208), which feeds only what the game decides on their behalf; and a
city-state's missing value is -1 (`MinorCivilization_Flavors`, CvMinorCivAI.cpp 9949), read as that default too
(CvFlavorManager.cpp 187-191).

A flavor is a row of its own with a Type, as a unit type (`unitCombat`) or a leaning (`aiLeaning`) is: one registry entry
with a name box, a generator, a validator and a method. Every goal list offers it through the one option resolver
(`ColumnChoices.own: ['flavor']`, and `refTable: 'Flavors'` on every `FlavorType` column so validation accepts it).

Written as `INSERT OR IGNORE INTO Flavors (Type) VALUES ('FLAVOR_<prefix>_<NAME>')`, so several mods may declare one
name (the first adds it, the rest find it). Not `INSERT OR REPLACE`: a replace deletes
and re-adds the row, moving its ID. The game's 38 flavors are never renamed or removed: its code looks them up by name
167 times.

### InvisibleInfos

Kept out. The sight arrays are sized for one kind (`NUM_INVISIBLE_TYPES 1`, CvPlot.h 43, "please don't change this"),
and both the getter and the setter return early for any other kind (CvPlot.cpp 8883, 8908). So a unit given a second
kind is hidden from every other team for good: `CvUnit::isInvisible` asks the plot whether the team sees that kind
(CvUnit.cpp 11820-11825), and nothing can ever see it. No crash. The closest goal: a promotion's "Hidden as" the
submarine kind (`INVISIBLE_SUBMARINE`), seen by the units that see submarines. Game test G466.

### HurryInfos

Kept out. A player has a hurry when it adopts the policy the hurry's own row names (`PolicyPrereq`, counted in
CvPlayer.cpp 20965-20970; `IsHasAccessToHurry`, 18331-18334); a policy's own hurry list is commented out
(CvPolicyClasses.cpp 218, 1651-1656). Neither game row names one. A mod that sets one gives only computer players a
rush (`CvEconomicAI::DoHurry`, CvEconomicAI.cpp 1711-1782): no screen script calls `CanHurry` or `Hurry`. Buying with
gold looks up `HURRY_GOLD` by name (CvCity.cpp 4782): the key of the purchase-cost lists, which are offered.

### SeaLevels

Kept out. Every new game takes sea level 1 (CvPreGame.cpp 1928). `SeaLevelChange` is read only by three helper scripts
that no map script includes (PangaeaWorld.lua 17 and 38, ContinentsWorld.lua 31 and 52, FourContinentsWorld.lua 31 and
52); the DLL uses only the name, in a log line (CvMap.cpp 330-334).

### Climates

Kept out. Every new game takes climate 0 (CvPreGame.cpp 1927). Brave New World's FeatureGenerator.lua loads the row
(268) and never uses it; no getter of `CvClimateInfo` has a caller (CvInfos.cpp 5904-5922).

### Seasons

Kept out. Read only for the seasons calendar (GameCalendarUtilities.lua 86-90, 177-181; CvGameTextMgr.cpp 113-119), and
every game takes calendar 0, the usual one (CvPreGame.cpp 1932).

### Improvement_FreshWaterYields

Kept out. Added to a tile's yield only when the "optimal" yield is asked for (CvPlot.cpp 7132-7135); every caller asks
for the real one (CvPlot.cpp 7300 and 10003, CvBuilderTaskingAI.cpp 2037; `bOptimal` defaults to false, CvPlot.h 534).
`Improvement_TechFreshWaterYieldChanges` works and is offered.

### GreatWorkArtifactClasses

Kept out. Besides the reasons in religions-great-works-routes.md, the dig screen looks all six up by name to say what was found
(ChooseArchaeologyPopup.lua 118-146).

### Votes and unit roles: where they are read

- `UnitAIInfos`: an enum, CvEnums.h 1517-1564.
- `Vote_DiploVotes`: read at CvInfos.cpp 6187.
- `Votes`, `VoteSources`: their rows must not be removed; `CvGame::reset` asserts there is at least one
  (CvGame.cpp 1145, 1153).

### Also kept out

MultiUnitPositions, EmphasizeInfos, EmphasizeInfo_Yields, CivilianAttackPriorities, SpecialUnit_CarrierUnitAI,
SpecialistFlavors, Trait_FreePromotions, GreatWorkClasses, Cursors, Notifications, Contacts, Attitudes, Trades,
DenialInfos, MemoryInfos, Domains, Regions, ResourceClasses, CitySizes, MajorCivApproachTypes, MinorCivApproachTypes,
ApplicationInfo, ScannedFiles, DownloadableContent, Calendars, MultiplayerOptions, PlayerOptions (G315),
Votes, VoteSources, Vote_DiploVotes, ResolutionDecisions: each for its reason in `tableCautions.ts`.
