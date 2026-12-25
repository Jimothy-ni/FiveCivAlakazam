# Where a resource comes from

The game code behind the resource editor's wording and its three rules in `src/core/validate/resourceRules.ts`, read in the
Firaxis DLL source (`CvGameCoreDLL_Expansion2`, see README.md) and the installed game's `Assets/`. Every claim below was read, not run; what only a game can settle is G469-G474 in
`docs/game-tests.md`.

## The random map scripts never place a resource a mod adds; ready-made maps with random resources do

The random map scripts cannot place a new resource; the ready-made maps whose random-resources flag is set do.

- Every map script of the game (55 `.lua` under `Assets/Maps` and `Assets/DLC/*/Maps`, the World Builder `WB_Script_*`
  scripts too) places resources through `AssignStartingPlots:PlaceResourcesAndCityStates`
  (`DLC/Expansion2/Gameplay/Lua/AssignStartingPlots.lua` 9892). Its `__Init` (519-597) walks `GameInfo.Resources()` only
  to note the ID of each of the game's resources by name (`self.wheat_ID` … `self.bison_ID`: 35 names); the row it
  inserts into `self.resources` (520) is read nowhere else. Every placing function (`PlaceLuxuries` 8551,
  `PlaceStrategicAndBonusResources` 9712, `PlaceMarble` 8971, `PlaceFish` 9180, `PlaceSexyBonusAtCivStarts` 9222,
  `AddStrategicBalanceResources` 3635, `NormalizeStartLocation` 3810 …) and every luxury weight list
  (`luxury_region_weights`, `luxury_city_state_weights` 733-754) names those IDs. The map scripts that override them
  (`Great_Plains.lua`, `Amazon.lua` and their XP versions) name the same `self.*_ID` and nothing else (a grep of every
  `self.[a-z]+_ID` under `Maps`). So the random map scripts never place a new resource, nor Jewelry, Porcelain, Nutmeg,
  Cloves or Pepper. The two artifact resources are placed by the game's archaeology code (`CvGame.cpp` 11456-11460).
- A ready-made map (`.Civ5Map`) is loaded by `CvGame::InitMap` (`CvGame.cpp` 428-458), which runs
  `CvWorldBuilderMapLoader::AddRandomItems` (`CvWorldBuilderMapLoader.cpp` 2107-2153). With the map's
  `FLAG_RANDOM_RECOURCES` (0x02, `CvWorldBuilderMap/include/CvWorldBuilderMap.h` 720) it calls
  `AddResourcesForWorldBuilderMap` (`WorldBuilderRandomItems.lua` 256-280), which walks every resource in
  `PlacementOrder`, a mod's too, and places it by its settings. The flags were read from each shipped map's header
  (byte 0 version, uint32 width, uint32 height, byte players, uint32 flags), 84 maps, 17 with the flag:
  - `Maps/`: Americas (0x2), Asia (0x2), Earth_Duel (0x1b), Earth_Tiny, _Small, _Standard, _Large, _Huge (0x3),
    Mediterranean (0x2), Mesopotamia (0x2);
  - `DLC/DLC_SP_Maps/Maps/` (a map pack): BeringStrait, BritishIsles, Caribbean, EasternUnitedStates, JapaneseMainland (0x6);
  - scenarios: `DLC_06` WonderScenario (0x6), `Expansion` MedievalWorld (0x1a).
  - Without it: M_AncientLake, every `Random_*` map of the map packs 2 and 3 (their `WB_Script_*` use AssignStartingPlots),
    and the other scenarios' maps. The Scramble for Africa scenario calls the same function itself
    (`ScrambleAfricaScenario/PostProcessAfrica.lua` 7, 893).
- A map saved by World Builder also holds fixed resources by name (`CvWorldBuilderMapLoader.cpp` 70, 1059-1066).

## The placement boxes are read only where resources are placed at random

`CvPlot::canHaveResource` (`CvPlot.cpp` 1848-1945) is the one reader of the terrains, features, terrains under a feature
(`Resource_TerrainBooleans`, `_FeatureBooleans`, `_FeatureTerrainBooleans`), Hills, Flatlands, NoRiverSide, MinAreaSize,
OnlyMinorCivs (1919-1922: refused), CivilizationType (1924-1927: refused) and the latitude band (1929-1940). The DLL never
calls it itself; Lua calls it as `Plot:CanHaveResource` (`Lua/CvLuaPlot.cpp` 523), and only `WorldBuilderRandomItems.lua`
(33, 56), `PostProcessAfrica.lua` and 5CAM's scatter script (below) do. The fine-tuning columns (`ConstAppearance`, `RandApp1-4`, `TilesPer`, `Player`,
`Unique`, `GroupRange`, `GroupRand`, `MinLandPercent`, `PlacementOrder`, `Area`) are read by the same script (16-22,
75, 111, 180-233, 268-276). So all of them matter on the 17 maps above, in World Builder and in the Scramble for Africa
scenario. `AssignStartingPlots.lua` builds its own plot lists by terrain and never calls it, so a change to a game
resource's placement boxes changes no map of the random map scripts, and CivilizationType on a resource they place
(Wheat) keeps it there. `Resource_QuantityTypes` (“Amount per tile”) is read by `CvMap::getRandomResourceQuantity`
(`CvMap.cpp` 1169-1192; with no rows the amount is 1, `CvInfos.cpp` 4690-4693), called by World Builder's placement,
by an improvement that turns up a resource (`CvPlot.cpp` 468) and by 5CAM's scatter script; the random map scripts set their own amounts.

## Every way a player gets a resource, and which 5CAM offers

| Way | Game code | In 5CAM |
|---|---|---|
| A tile of it on the map, improved | `CvPlot.cpp` 6049, `CvCity.cpp` 473 | the random map scripts: the game's own only; ready-made maps with random resources: every resource, by its placement settings (above) |
| A building's supply (`Building_ResourceQuantity`) | `CvCity.cpp` 5976-5985 | a building's “Resources it provides” |
| Placed on the first cities' tiles (`Trait_FreeResourceFirstXCities`) | `CvCity.cpp` 420-435 | a unique ability's “A resource in your first cities” |
| Every player starts with it (`StartingResourceQuantity`) | `CvPlayer.cpp` 1295-1307 | “Every player starts with this many” |
| A mercantile city-state's special luxury (`OnlyMinorCivs`) | `CvMinorCivAI.cpp` 2374-2431 | “Given by mercantile city-states” |
| A unique luxury of an ability (`CivilizationType` + `Traits.UniqueLuxuryCities`, `UniqueLuxuryQuantity`) | `CvTraitClasses.cpp` 1948-2006 | “Belongs to a civilization's ability” with “Cities that get a unique luxury” and “Copies of each unique luxury” |
| A city-state ally's resources | `CvMinorCivAI.cpp` 5576-5585, `CvPlayer.cpp` 17541-17552 | follows from the above |
| Trade, siphoning a spy's target | `CvDealClasses.cpp` 2126, `CvPlayer.cpp` 17640-17680 | moves what exists |
| A World Congress resolution's luxury (`Resolutions.ResourceQuantity`) | `CvVotingClasses.cpp` 1324-1328; its choices are luxuries already on the map (2873-2885) | not a way in for one nobody has |
| Scattered over the map by 5CAM's script as a new game starts | none: `generate/resourceScatter.ts` (below) | “Scatter it over the map” on a new resource (G524) |
| **Not a way in**: an improvement that turns it up (`Improvement_ResourceTypes.DiscoveryRand`) | `CvPlot.cpp` 440-505, from `CvCity.cpp` 1499-1512: the copy is never counted as the player's (below) | “May turn up under it, not counted as yours: 1 chance in”: beside “Improvement that connects it” on a new resource, a column of that list on a change; no game row uses it (G474) |

Abilities only multiply what a tile holds (below); beliefs do nothing here (`Belief_ResourceQuantityModifiers` is loaded and
asked for by nothing, `CvBeliefClasses.cpp` 1313); no policy or natural wonder gives a resource.

### More of a resource, by an ability

`CvPlot::getNumResourceForPlayer` (`CvPlot.cpp` 5742-5790) works out what a tile gives its owner, in whole numbers, each step
cut off:

1. A strategic resource: amount × (100 + `Trait_Terrains.StrategicResourceQuantityModifier`) / 100 (5757-5762). Below 0
   takes some away.
2. Any resource: × (100 + `Trait_ResourceQuantityModifiers.ResourceQuantityModifier`) / 100, only when that is above 0
   (5776-5781).

So a percentage adds 1 only from 100 / amount, rounded up. The random map scripts put on a tile (`AssignStartingPlots.lua`,
Expansion2, 9700-9709 small, 9687-9697 large):

| Resources | Iron | Horses | Coal | Oil | Aluminum | Uranium |
|---|---|---|---|---|---|---|
| Sparse | 1, 4 | 1, 4 | 2, 5 | 2, 5 | 2, 5 | 1, 2 |
| Standard | 2, 6 | 2, 4 | 3, 7 | 3, 7 | 3, 8 | 2, 4 |
| Abundant | 3, 9 | 3, 6 | 3, 10 | 3, 9 | 3, 10 | 3, 4 |

Oil at sea is 4, on Abundant 6 (9576-9579); luxuries and bonus resources are 1. On Standard 50 adds at least 1 to every
strategic tile and below 13 adds nothing to any; a luxury needs 100. The rule is `trait.moreOfAResource`
(`src/core/validate/roundedAwayRules.ts`).

Details that shape the rules' words:

- **City-states.** `DoAddStartingResources` runs for a mercantile city-state's first city only, unless an
  `OnlyMinorCivs` resource is already there (2385-2398), and picks one of all `OnlyMinorCivs` resources at random
  (2401-2427), `MINOR_CIV_MERCANTILE_RESOURCES_QUANTITY` (1) of it. No other tile may hold one:
  `CvPlot::setResourceType` returns unless called with `bForMinorCivPlot` (`CvPlot.cpp` 5659-5675; default false,
  `CvPlot.h` 455), which only the city-state's call (`CvMinorCivAI.cpp` 2427) and a unique luxury's
  (`CvTraitClasses.cpp` 2005) pass. So the map scripts (Lua `Plot:SetResourceType`, `Lua/CvLuaPlot.cpp` 1241-1244), a
  World Builder map (`CvWorldBuilderMapLoader.cpp` 1065) and an ability's first cities (`CvCity.cpp` 432) cannot place
  it, and a game resource changed to OnlyMinorCivs leaves random maps. The city screen never demands one
  (`CvCity.cpp` 3123-3131).
- **Unique luxuries.** The Nth qualifying city gets `UniqueLuxuryQuantity` of the Nth resource whose `CivilizationType`
  is the player's, walking resources in ID order (`CvTraitClasses.cpp` 1984-1998, 2005), up to `UniqueLuxuryCities`
  (1951). Both are summed over every ability the leader has (`CvTraitClasses.cpp` 1376-1377), so a quantity of 0 gives
  nothing. Indonesia: 3, with Nutmeg,
  Cloves, Pepper; a 4th resource of Indonesia is never given. A mod resource's ID is after the game's (5CAM writes it
  as the largest + 1: `cloneRowStatements` bumpIdColumn). G470.
- **A bonus resource** counts only on its tile: trade and city-state allies move strategic and luxury resources only
  (`CvDealClasses.cpp` 416-418, `CvMinorCivAI.cpp` 5562), and happiness is a luxury's. A supply of a bonus resource
  matters only to something that needs one: a unit, building, project or route (`*_ResourceQuantityRequirements`). One
  given by city-states helps only the city-state, and takes the pick of Jewelry or Porcelain.
- **A tile nearby.** `Building_LocalResourceAnds` and `_Ors` ask for the resource on a connected tile near the city
  (`CvCity::canConstruct`), so only a way that puts it on a tile counts for them: scattered over the map, first
  cities, city-states, a unique luxury, or a ready-made map with random resources.
- **An improvement turning it up.** `CvPlot::doImprovement` (`CvPlot.cpp` 440-469) runs each turn on every worked tile
  of a city (`CvCity.cpp` 1499-1512); on a tile with an improvement and no resource, for each resource whose revealing
  technology the team has (none counts as known, `CvTechClasses.cpp` 1833-1838) and whose `DiscoveryRand` for that
  improvement is above 0, 1 chance in `DiscoveryRand` (loaded `CvImprovementClasses.cpp` 308-328) puts it there with a
  random amount. It calls `setResourceType` without the city-state flag, so an `OnlyMinorCivs` resource is refused.
  The copy is not credited to anyone. `setResourceType` (5659-5720) updates yields and area counts and
  never calls `changeNumResourceTotal`; that is called when an improvement is built on the resource (6040-6055), and here the
  improvement stands already. So the tile shows the resource and gains its yields, but its owner gets no Happiness and
  nothing to trade or build with. Removing or pillaging that improvement even subtracts a copy never added (6089, 6173). An
  edge: a tile changing owner (4864, 5023), or a team later learning the technology of the resource's city trade
  (`CvTeam.cpp` 5201), counts it.
- **StartingResourceQuantity.** `CvGame::initFreeState` calls `CvPlayer::initFreeState` for every living player
  (`CvGame.cpp` 1366-1373): city-states and the barbarians too (the barbarian slot is `SS_COMPUTER`, `CvGame.cpp` 638,
  so `CvPlayer::init` makes it alive, `CvPlayer.cpp` 523-525). A city-state's total passes to its ally when the alliance
  starts (`CvMinorCivAI.cpp` 5576-5585) and a change while allied follows (`CvPlayer.cpp` 17541-17552). The trade check
  (`CvDealClasses.cpp` 367-440) asks only for the amount and the kind, never the revealing technology, and the trade
  screen lists what it allows (`TradeLogic.lua` 1527-1529); only the top bar hides an unrevealed strategic resource
  (`TopPanel.lua` 197-201). G472.

## Scattered over the map

No table puts a mod's resource on a random map, so a new resource with `ext.scatterPerCivilization` gets one script. What it
stands on (read, not run; G524):

- **When.** `InGame.lua` (Expansion2) 1257-1270 loads every `InGameUIAddin`. `Events.SequenceGameInitComplete` comes for a new
  game and a loaded one alike (`LoadScreen.lua` 132-146 asks `UI:IsLoadedGame()` in its own handler), before the player
  begins. `Game.GetElapsedGameTurns` (`Lua/CvLuaGame.cpp` 745) is 0 in a new game of any era (`CvGame.cpp` 973) and is saved.
  A save of the first turn is known by the tiles already on the map (`Map.GetNumResources`). No mark is kept in the save: “Restart
  Game” makes a new map in the same game, and a mark that outlived the old one would leave it with none.
- **Where.** `Plot:CanHaveResource(resource, false)` (`Lua/CvLuaPlot.cpp` 523): no resource there already, hidden ones
  included, no mountain, and the resource's terrains, features, hills, rivers, latitude and area size. It looks at neither
  owner nor improvement, so the script leaves out owned tiles, cities, civilizations' starts, impassable tiles, natural
  wonders and every improvement (ancient ruins and barbarian camps are improvements).
- **How many.** The number asked for, times the major civilizations alive. `AssignStartingPlots.lua` 8482-8508 puts 6 of a
  region's luxury on a Standard map for 8 civilizations, 7 on Large for 10, 8 on Huge for 12: about 1 each, the setting's start.
- **How far apart.** At first the square root of the fitting tiles per copy, by `Map.PlotDistance` (`Lua/CvLuaMap.cpp` 363,
  which wraps with the map), then one tile closer at a time until all are placed or no fitting tile is left.
- **What.** `Plot:SetResourceType(resource, amount)` (`Lua/CvLuaPlot.cpp` 1241-1244), as `WorldBuilderRandomItems.lua` 173-174
  calls it. The amount is `Map.GetRandomResourceQuantity` (`Lua/CvLuaMap.cpp` 291) for a strategic resource or one with
  amounts of its own, else 1, as the map scripts give a luxury. No tile has an improvement then, so the player is credited
  when they build one (`CvPlot.cpp` 6040-6055).
- **Left alone.** A map that already holds the resource (`Map.GetNumResources`, `Lua/CvLuaMap.cpp` 176): a ready-made map
  with random resources placed it at `CvGame::InitMap`, before any of this. Two mods keep apart by their id in the key and
  the file name, and the second finds the first's tiles taken.

## Ancient ruins on ready-made maps

`AddRandomItems` (`CvWorldBuilderMapLoader.cpp` 2107-2153) also places ruins: with `FLAG_RANDOM_GOODIES` (0x04), or
`FLAG_OLD_GOODIE_RULES` (0x08) when the map is not loaded as a scenario (`CvPreGame::loadWBScenario`, 2121-2123), it calls
`AddGoodies`, which `WorldBuilderRandomItems.lua` takes from `MapGenerator.lua` (include at line 10; `AddGoodies`
671-705): the same function, era and game-option checks, and `Goody`/`TilesPerGoody`/`GoodyRange` as the random map
scripts. Shipped maps with either flag (same header read): Earth_Duel (0x1b; the other Earth sizes are 0x3, no ruins),
the second map pack's `Random_Earth_*` (0x19), the first map pack's five maps (0x6), and as scenarios South Pacific (0x4),
WonderScenario (0x6), FoRScenario (0x18) and MedievalWorld (0x1a), the last two only when played as maps. The words are
`RANDOM_RUIN_MAPS` in `src/core/schema/resourcePlacement.ts`. Nothing else `AddRandomItems` places: natural wonders
stay the map scripts' (a ready-made map holds its own).

## Font icons

5CAM makes a resource's or a religion's small icon in text: Maps and media, “Small icon in text” (`docs/media.md`) writes
a 22 px DDS, a `.ggxml`, `IconFontTextures`/`IconFontMapping` rows and `UPDATE Resources SET IconString`
(`src/core/packPlan.ts`, the `glyph` case). The hidden reasons of `Resources.IconString` and `Religions.IconString` point
there. G417 (the font file's shape) and G469 (a new resource's icon in game) are not tried.
