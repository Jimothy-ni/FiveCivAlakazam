<!-- Made from src/core/debugging.ts by `UPDATE_DOCS=1 npm test`: change the words there. -->

# Troubleshooting

Civilization V tends to fail quietly: a mod can load with no visible error and
still do nothing, because an effect only acts in some situations, an item it is
based on needs a DLC the player lacks, or one line was refused and only logged.
This guide pairs each common symptom with its likely causes and what to check.

## Turn on logging first

Civilization V can write down what went wrong while loading a mod, in files called logs. It does so only once logging is turned on, which you do once:

1. Close Civilization V.
2. Open the game’s own folder for your settings and mods. On Windows it is Documents › My Games › Sid Meier’s Civilization 5. With the game made for Linux, it is the hidden folder .local/share/Aspyr/Sid Meier’s Civilization 5 in your home folder. Your MODS folder is in it too.
3. In that folder, open config.ini with a plain text editor (such as Notepad on Windows). config.ini holds the game’s settings.
4. Find the line LoggingEnabled = 0, change the 0 to 1, and save the file.
5. Start the game and make the problem happen again.
6. Open the Logs folder, in that same folder, and read the logs below. Each one is a text file.

- Database.log: every line of a mod the game refused, with the reason. Look here first.
- Modding.log and xml.log: files of a mod the game could not read while loading it.

**If you play on Linux with Proton:** The game then keeps its folder inside Steam’s own: in your Steam library, steamapps › compatdata › 8930 › pfx › drive_c › users › steamuser › Documents › My Games › Sid Meier’s Civilization 5. Everything above happens in that folder.

## My mod doesn’t appear in the Mods menu

Civilization V lists only the mods it finds, each in its own folder, directly inside the MODS folder. A folder in the wrong place, or one folder too deep, is the usual cause.

- **The mod folder is in the wrong place, or one folder too deep.**
  Put the folder export made (named after your mod and its version, like My Mod (v 1)) straight inside MODS, not inside another folder of its own.
- **The mod’s files were changed by hand, and the game can no longer read them.**
  Export again from 5CAM instead of changing the files by hand. The game skips a mod it cannot read, without saying so.

## The mod is ticked but nothing changed in the game

A mod’s changes are made when a game is set up with the mod on. A game set up another way, an existing save, or one refused line can leave them out.

- **The game was not set up from the Mods screen.**
  In Mods, tick the mod, choose Next, then set up the game from that screen.
- **You loaded an existing save instead of starting a new game.**
  Start a new game with the mod on. Most changes take effect from game setup.
- **One line of the mod was refused, and part of the mod with it.**
  Turn on logging (above) and read Database.log: the first error names the item. Fix it here and export again. In a file ending in .sql, what comes after the refused line is left out; a file ending in .xml is probably left out whole.
- **“Games saved with this mod need it to load” was unticked.**
  In Mod properties, under “Saved games”, keep “Games saved with this mod need it to load” ticked, as it starts: everything 5CAM makes changes the game, and the game must know it.

## My change works, but the tooltip still shows the old numbers

The game’s own description of an item is separate text. Changing a number does not rewrite it.

- **The game’s own description text is not changed by a change to its numbers.**
  In the change, write a “New description” that says what it does now, for example “Walls now give +8 defence.”

## My new civilization is missing from the game-setup list

A civilization needs all its parts and text to load cleanly; a clash, or a missing expansion, leaves it out of setup.

- **Two items share the hidden name the game tells them apart by.**
  5CAM shows such a clash as an error before export: fix it (the error says how), then export again.
- **The mod uses Brave New World content but does not require it.**
  In Mod properties, under “What players need”, set Brave New World to “Automatic” or “Always require”.

## My icons show up pink, black, or blank

The game draws icons from picture sheets the mod lists. A sheet that is not listed, or a picture that was not made, leaves the icon blank.

- **The mod was exported without its pictures, or the mod folder was changed by hand.**
  Export again with the “Export to Civilization V” button (it includes the pictures); 5CAM makes and lists every picture itself.

## A building or unit effect is there but seems to do nothing

Many effects only act in a situation: a worked resource, a kind of tile, a specialist at work. Otherwise they do nothing, which is not a fault. An item the player’s game lacks (from a DLC) does nothing too.

- **The effect only acts in a situation the test city did not have.**
  Check that the effect has something to act on: see the notes on each effect below.
- **The item it is based on comes with a DLC or expansion the player does not have.**
  In Mod properties, under “What players need”, set that DLC or expansion to “Automatic” or “Always require”, so nobody plays the mod without it. Or base the item on something of the base game.

### Notes on each effect

- **A new civilization**
  - In other languages, each text shows its translation where the item has one (its Other languages section), else its English.
  - An animated leader uses the voice from the scene you choose. Recordings can supply narration and leader music.
- **Its leader**
  - It shows a game leader’s moving scene (Looks like), unless you give it a still picture (Leader picture) or add a leader scene you have under Maps and media.
- **Its unique ability**
  - Only the effects the editor offers; nothing that needs extra programming.
- **Effects during play that run as a script**
  - A mod with one is marked for single player only.
- **Unique ability: bonuses set by number**
  - Some settings only work together with another one, or do nothing in the game as it comes; check in a game.
- **Unique ability: free building in every city**
  - Every city you found gets it at once, without the technology it normally needs. Only a city whose place does not suit the building goes without, such as an inland city for one that needs the coast.
- **Unique ability: free unit at a technology**
  - If this civilization has its own version of that unit, it gets that one.
- **Unique ability: more from worked improvements**
  - Only tiles a city works, with that improvement on them, give it.
- **Unique ability: more from untouched features**
  - Only worked tiles of that feature with no improvement on them give it.
- **Unique ability: a promotion for units of a type**
  - Units without a combat type (Workers, Settlers, Great People) never get it.
- **Unique ability: more from specialists**
  - Only specialists of that kind who are working give it.
- **Unique ability: strategic resources by terrain**
  - Does nothing where that terrain holds no strategic resource.
- **Leader: what its computer player focuses on**
  - Only changes computer players; watch a game computer players play to see the effect.
- **Leader: attitude towards others**
  - Only changes computer players, never you.
- **Leader: what they say**
  - The game mixes in its own shared lines for most situations.
  - Write each line in English first. You can add its words in other languages under Other languages.
  - The voice is the leader scene’s own.
- **Start bias**
  - Only map types that follow start biases use it.
- **Preferred religion**
  - Only for computer players; people choose their own religion.
- **Looks like another civilization**
  - The civilization it looks like must be in the player’s game (a DLC civilization needs that DLC).
- **Music during play**
  - With no choice, it is the music of the civilization it looks like.
- **Leader music from the game**
  - The mod holds no recording of the game’s, only the names of its sounds. Recordings of your own play instead.
- **Symbol and leader portrait**
  - 5CAM cannot check what the picture shows; look at it in the game.
- **Dawn of Man picture**
  - Optional: with none, the picture of the civilization it looks like is used.
- **Map picture**
  - Optional: with none, the map picture of the civilization it looks like is used.
- **Leader picture (a still scene)**
  - A still picture: no animation and no voice (a game leader’s scene brings its voice; a picture has none).
  - Optional: with none, it uses the moving scene you added for this leader, or else a game leader’s.
- **New unit based on one of the game’s**
  - It keeps most of what the unit it is based on has; the list What it keeps shows exactly what.
- **Replaces a unit for one civilization**
  - Needs a civilization of this mod chosen under Who can build it.
- **Extra unit for one civilization**
  - Upgrades and free grants may bypass the training limit. Other civilizations can receive gifts.
- **A unit for everyone**
  - A few settings belong to the kind of item rather than the item itself; check them in a game.
- **Unit strength, moves, cost and technologies**
  - An empty box keeps the value of the item it is based on.
- **Free promotions**
  - Only promotions the game or this mod has.
- **Yield from kills**
  - Only when the unit destroys an enemy unit.
  - A weak victim gives little: killing a Warrior (strength 8) at 50 earns 4.
- **How much computer players want the unit**
  - Only changes computer players, never you.
- **New building based on one of the game’s**
  - It keeps most of what the building it is based on has; the list What it keeps shows exactly what.
- **Replaces a building for one civilization**
  - Needs a civilization of this mod chosen under Who can build it.
- **A building for everyone**
  - A few settings belong to the kind of item rather than the item itself; check them in a game.
- **World wonder**
  - The first player to finish it gets it.
- **National wonder**
  - Once one city of a player has it, their other cities cannot build it.
- **A building only given free**
  - Nobody has it until something in the mod gives it.
- **Building cost, upkeep and technology**
  - An empty box keeps the value of the item it is based on.
- **Yields added to the city**
  - A number replaces that yield of the building it is based on; 0 removes it.
- **Yield from each worked resource**
  - Only resources the city works give it; a city working none gets nothing.
  - Adds to what the building keeps from the one it is based on; a value set here replaces the kept value for the same resource and yield.
- **Yield from each worked terrain tile**
  - Only worked tiles of that terrain give it; a city working none gets nothing.
- **Yield from each worked specialist**
  - Applies to each working specialist of the kind in every city of the player, not only the city with the building.
- **Yields on worked sea tiles**
  - Does nothing in a city with no sea tiles.
  - Lakes are not sea tiles here: “Yields on worked lake tiles” is a list of its own.
- **Extra yields after a technology**
  - Needs the technology chosen; nothing happens until it is researched.
- **Specialist slots**
  - An empty box keeps the slots of the building it is based on.
- **Great Work slots**
  - An empty box keeps the slots of the building it is based on.
- **Free building in every city**
  - The free building is a separate building, with its own effects.
- **Free units when finished**
  - Given once, when the building is finished.
- **Placement requirements**
  - Each one limits the cities that can build it.
- **Requires a nearby resource**
  - Any one of the resources is enough. To need all of them, use “Needs every one of these resources nearby”.
- **Requires buildings in the city**
  - Any building of the same kind counts, a unique version included.
- **How much computer players want the building**
  - Only changes computer players, never you.
- **New improvement based on one of the game’s**
  - It keeps only the main settings of the improvement it is based on; set its terrains and yields here.
- **Who can build the improvement**
  - Needs a civilization of this mod chosen under Who can build it.
- **Where it can be built**
  - It cannot be built on both land and water; 5CAM warns when both are chosen.
- **Tile yields**
  - Only tiles a city works give it.
- **Extra tile yields after a technology**
  - Nothing happens until the technology is researched.
- **How it is built**
  - It clears forest, jungle and marsh as the improvement it is based on does, until you change “What happens to land cover (forest, jungle, marsh, fallout)”.
- **Improvement settings**
  - An empty box keeps the value of the improvement it is based on.
- **New resource based on one of the game’s**
  - The game’s random maps never place it: they place only the game’s own resources. Ready-made maps that place resources at random (Earth, the Americas, Asia, the Mediterranean, Mesopotamia and five from the map packs) do, by its placement settings. Elsewhere players get it when it is scattered over the map, or through a building that provides it, an ability that puts it in the first cities, a starting amount, or mercantile city-states (the editor warns when it has none).
- **Scattered over the map as a new game starts**
  - The game’s random maps place only its own resources, so 5CAM adds a small script that places this one. A mod with a script is marked for single player only.
  - A map that already holds the resource gets no more of it, and a game already begun is not changed.
- **Where it appears on the map**
  - These are used only where resources are placed at random: when it is scattered over the map, on ready-made maps that do so (Earth, the Americas, Asia, the Mediterranean, Mesopotamia and five from the map packs), in World Builder and in the Scramble for Africa scenario. The random maps never use them.
- **Resource yields**
  - A number replaces that yield of the resource it is based on; 0 removes it.
- **Kind of resource and happiness**
  - An empty box keeps the value of the resource it is based on.
- **A new technology**
  - Adds technologies; it does not rebuild the whole tree.
- **Era, science cost and place in the tree**
  - A new technology starts with all four set: its era’s middle cost and a free square.
- **What the technology requires**
  - Only technologies the game or this mod has.
- **A new era after the last one**
  - Always after the last era; it cannot go between two of the game’s eras.
- **Research cost in the era**
  - An empty box keeps the cost of the era it is based on.
- **A new Civilopedia page**
  - Only in one of the Civilopedia’s 25 sections; a mod cannot add a section.
  - No picture: the game’s pages have none.
  - In other languages, each text shows its translation where the item has one (its Other languages section), else its English.
- **The section, place and advisor of a Civilopedia page**
  - Only before a page of the same section. 5CAM refuses any other page, because it would break the Civilopedia’s lists.
- **A leaning of every computer player**
  - Always on between its start and its stop technology: it reacts to nothing in the game.
  - To make cities lean, use the leaning’s own list for cities.
- **When a leaning starts and stops, and its advice**
  - Its advice is shown to the player at this computer only, while the leaning is on for them.
- **A goal for computer players of this mod’s own**
  - Only leaders and items you give a value for it take any notice of it. The game’s own leaders ignore it until you change one and give it a value.
  - The game’s own 38 goals are never renamed or removed: its code looks them up by name.
- **Entries of another mod’s list**
  - 5CAM does not know what the list does: that mod’s own documentation says.
  - If that mod is missing from a player’s game, these entries do nothing.
- **New item based on one of the game’s**
  - It keeps most of what the item it is based on has; the list What it keeps shows exactly what. A policy’s place in its branch is set on its own.
- **Changed settings of the new item**
  - Some settings only work together with another one; check in a game.
- **A new victory points award**
  - Victory points count only when a technology that ends the game is researched and a victory is “Won by victory points”.
  - Several cities reaching the size in one check add the points once each.
- **What the World Congress votes on and what the proposer picks**
  - Effects needing two different picks cannot be in one resolution.
- **A victory’s, World Congress session’s or project’s own picture**
  - A picture of another shape gets black bars, unless you choose Fill under it.
  - A new victory has none: the end screen shows a picture only for the game’s five.
- **A World Congress project’s own city focus and starting resolution**
  - Computer players value a new project less than the game’s three, which they know by name.
- **A new Great Work**
  - Without a recording, writings and pieces of music are silent and paintings use the game’s painting sound.
- **What kind of Great Work, and where it is found**
  - An artifact comes up only at the kinds of dig site offered. The game fills its sites of written finds only with writings that archaeologists find, so for one of those, make a writing instead.
- **A Great Work’s own picture**
  - An artifact opens no page, so it can have no picture. The game may not show one on a writing or a piece of music. Not tried in a game yet.
- **A new religion**
  - It does not raise how many religions a game founds: that is the map size’s.
  - Its small icon in text is the general religion symbol, unless you add one of its own under Maps and media (“Small icon in text”).
- **Its own pictures (a game civilization or leader)**
  - A leader picture is still: no animation and no voice.
- **Its own screen pictures (a Great Work slot, a kind of city-state, an influence level)**
  - A picture of another shape gets clear margins (a background gets black bars), unless you choose Fill under it.
  - The game may not show a bar of your own. Not tried in a game yet.
- **Its own icons (something in the game)**
  - You can add a civilization’s symbol, or a policy’s icon once adopted, without adding a new icon as well.
  - Some units change their look, such as the Caravan and a late-era Worker, and may go on showing the game’s icon. Not tried in a game yet.
- **Changed values of something in the game**
  - If the player’s game does not have the item (a DLC one), the change does nothing.
  - The game’s own description text is not changed; write a new description if it states a number you changed.
- **Lists added to or removed from something in the game**
  - Only the lists the editor offers for that kind of item.
- **Uses its own words, such as a help text**
  - In other languages, each text shows its translation where the item has one (its Other languages section), else its English.
- **A name marked as a plural**
  - Only for the English name, and where it stands in for a missing translation: a translation has its own mark, under Other languages.
- **Changes to its lists**
  - Only the lists the editor offers for that kind of item.
- **Your own icon**
  - For a civilization, also make a white symbol in the icon designer. Without one, a picture with no see-through parts shows as a plain filled shape.
- **Recordings**
  - Only a world wonder opens the wonder screen. An artifact has no playback screen.
- **A unit’s own selection sounds**
  - The game may not play a mod’s sound here. Not tried in a game yet.
- **A game leader’s background sound in diplomacy**
  - The game has a sound of the same name for its own leader, and may play that one. Not tried in a game yet.
- **Background sound on the map**
  - The game may not play a mod’s sound here. Not tried in a game yet.
  - One background and one now-and-then recording per item; on a game item, the game’s own sounds of the other kind are kept.
- **Background sound on the map of a game terrain, feature or improvement**
  - The game may not play a mod’s sound here. Not tried in a game yet.
  - One background and one now-and-then recording per item; on a game item, the game’s own sounds of the other kind are kept.
- **Wonder picture**
  - Only a world wonder’s picture is ever shown.
- **Other settings from the game’s own lists**
  - Only settings the game has; any other name is refused.

## In-game text shows as TXT_KEY_… instead of words

Such a code on screen means the game found no words for that item: the mod’s text did not load, or the names no longer match.

- **The mod’s text did not load, often because an earlier error stopped it.**
  Read Database.log for the first error and fix that item; once the file loads cleanly, the text shows.
- **Every name and description of the mod is missing. The game finds each text by a hidden name. One of this mod’s hidden names is already used by the game, so the game refused all of the mod’s texts. Database.log then has the line “columns Language, Tag are not unique”. A mod exported by an older 5CAM can have this.**
  Open the project here: it now names the item to rename. Rename it and export again. You can also change the “Identifier prefix” in Mod properties instead: then choose “Keep the new prefix”, export, and start a new game, because games saved with the old prefix no longer load.
- **The mod’s files were changed by hand, so a name no longer matches its text.**
  Make every change in 5CAM and export again: renaming something here keeps its text in step.

## The game crashes or hangs while loading

A crash at loading is often a line the game cannot read, or a clash with something else ticked in the Mods screen. The logs often say which.

- **Something else ticked in the Mods screen changes the same items.**
  In the Mods screen, untick everything except this mod and try again; if it then loads, tick the others back one at a time to find the one that clashes.
- **A line of the mod stopped the game.**
  Turn on logging (above) and read Database.log: the last lines name what failed. Fix that item here and export again.
