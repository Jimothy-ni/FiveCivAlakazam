# Maps in game setup

Add a map file to the mod and choose **Map or map script**. Give it a name and, if helpful,
a description for players. Use a distinct filename for each map. Setup tells maps apart by file name only, so 5CAM puts the mod's mark
in front of the name when it exports (`FC_AB12CD34_Vale.Civ5Map`): a map is never taken for the game's or
another mod's.

- **For a map that changes on each play**, choose the main Lua map script. Only use scripts
  you trust. If 5CAM finds nothing in the script that tells setup about a map, it adds it as a helper
  (**Supporting file**); if it is your main map script all the same, set **Use as** to **Map or map
  script**. 5CAM never runs the script. The game does, and takes the map's name, its options and the
  downloads it needs from it.
- **For a script that is plainly cut short** (it opens a part it never closes, as half a download does), 5CAM says so as you add
  it: above the list of files, on the file's row, in Health and when you export.
- **What setup will show.** When you add a script, 5CAM reads what it tells setup, without running
  it, and shows, under the file, the name, the description, whether it is offered for single player
  and multiplayer, and each option with its values and starting value (an option with no values is
  a tick box). Beside each line it warns about what would not work: a setting that setup does not
  read, an option that starts on a value it does not have or has no starting value, an option with
  no name (setup calls it "Option 1"), a required download that is not one of the game's, and a name
  the game would show as a code. It also warns about a map turned off for both single player and
  multiplayer. 5CAM says so when the script works something out only while the game runs. Nobody has
  tried yet whether setup offers a map to a player without its required download. Setup shows the
  name the script gives itself; the **Map name** box starts with it and only names the file in the
  mod's list.
- **For a ready-made map**, choose a World Builder `.Civ5Map` file. Leave **World size** on
  **Standalone map** to list one file. 5CAM checks that all of the map's tiles are there. Start a
  game on it to check the land, the starting places and any scenario settings.
- **For several sizes**, choose the size the first World Builder file was made for. Pick a map
  picture and optionally name a setup folder. Add another file and choose **Use another size of**
  the first map. Check the suggested size against the file. The game chooses between your files
  by size. 5CAM never resizes terrain. Match the name, description, folder and picture across
  sizes. Different maps may share a folder.

## Checking an export (for modders)

A standalone map or script has a Map or MapScript entry point
in the mod manifest. In the game, look for standalone maps under **Additional Maps** in setup.
A map with explicit sizes uses the game's file system and database instead. The mod adds one
Maps row for the family, a Map_Sizes row per file and a Map_Folders row for each named folder.
**Not tried in a game yet:** each Map_Sizes row names its file as `Maps\FC_<mark>_<name>.Civ5Map`, imported into
the game's files. The game's own rows give full paths (`Assets\Maps\Earth_Duel.Civ5Map`), so
it may not find a mod's file by this short path. Better use a standalone map (World size **Standalone map**) for a map you
give to others. Try every size in setup after enabling the mod. Check a script's options and generate a
game.

5CAM reads a World Builder file's header and checks that its tiles are all there. It does not read
what follows them, the scenario's own data (game speed, players, cities, units), so it does not
notice a file cut short there: the game may, when it loads the map.

The [game-code notes](reference/game-code/setup-lists-and-strategies.md) describe how setup reads each table.
