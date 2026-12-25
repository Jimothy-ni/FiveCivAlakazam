# Pictures and sound

Pictures aside, hardly any of this has been tried in a game yet: sounds, music, models, leader scenes and small icons in
text may not work as described. Try yours in a new game before you share it. **Health** in the preview lists what to look
for.

## Make a civilization icon from scratch

1. Open your civilization’s **Basics** tab and choose **Design civilization icon** under **Look**.
2. Pick one of the 12 silhouettes. For your own emblem, drop or paste a PNG, JPEG or WebP. A transparent
   logo works best. **Remove plain background** takes the colour at the picture's edges for the background. Turn it off
   if the edges already have transparency you want to keep.
3. Choose **Raised medallion** for a brass rim and relief, or **Flat disc** for solid colours. The field
   and symbol start with the civilization colours. You can enter hex values or swap the colours.
4. Drag the symbol or focus the preview and use the arrow keys. Adjust **Size**. Check the 32 px
   preview for detail that disappears, and check the separate map symbol for unwanted background.
5. Choose **Use icon and symbol**. This replaces both pictures and applies the selected colours to a new
   civilization. On a change to a game civilization, only the pictures change. **Cancel** keeps the old pair.

If you already have a separate white symbol, the designer names it. Choose **Keep current map symbol**
to reuse it. **Replace image…** on the colour icon in Basics also keeps the separate symbol. To make a
white version of the replacement instead, choose **Remove separate symbol and use a white version of
this icon**. Check the result, especially if the picture has a solid background.

Open the designer again to change an icon you made from one of its silhouettes. A picture of your own is saved as
one flat image, so keep the original for later changes. To replace only the white symbol, use **More pictures** on a
new civilization.

## Frame a portrait or prepare other pictures

Use **Frame portrait** for the leader. Choose an image, then drag and scale it inside the rim. Other icon
pickers offer **Design icon** or **Design symbol**. For a photograph in full colour, choose
**Framed portrait** or **Full square** as its finish. A symbol keeps only the shape, not the colours. The designer takes
pictures up to 32 MB and 8192 pixels on each side.

For a promotion, use a gold shape on a transparent background. 5CAM puts it on the dark disc and the blue plate that the
game's own promotions have, so it matches them in the unit panel. A picture with its own background stays as it is.

Drop a picture on any picture box, icons and portraits included, paste it while one of the
box's buttons is selected, or browse. PNG, JPEG and WebP up to 64 MB and 8192 pixels on each side work. Look at the
preview, and change how the picture fits where you can. 5CAM makes the sizes and files the game needs.

## Prepare a recording

| Where | What to add |
| --- | --- |
| New civilization, or a change to a game civilization → Basics → Sound → Music during play | Which of the game’s music plays on the map at peace and at war. A new civilization follows **Looks like** until you choose |
| New civilization → Basics → Sound → Leader music | Which game leader’s theme plays in diplomacy. It follows the leader’s scene until you choose |
| New civilization → Basics → Sound | Dawn of Man narration, leader music at peace and leader music at war, and the leader’s background sound in diplomacy |
| Change to a game leader → Basics → Sound | The leader’s background sound in diplomacy, in place of the game’s |
| New unit → Text, art and sound → Sound | Its sound when selected and when first selected |
| Change to a game unit → Basics → Sound | The same two, in place of the game’s |
| New world wonder → tab with the wonder picture | A recording of the wonder quote |
| New Great Work → Basics | Music, a reading or a sound for a painting. Artifacts have no playback screen. |
| New improvement → Text, art and sound → Sound | Background sound on the map, and a now-and-then sound |
| Change to a game terrain, feature (natural wonders too) or improvement → Basics → Sound | The same two, in place of the game’s; a kind you leave empty keeps the game’s (a forest’s birds alone keep its background) |

A **background sound on the map** loops while the camera is over the terrain, feature or
improvement; a **now-and-then sound** plays every 4 to 10 seconds over it, like the birds in a
forest.

For diplomacy, open the new civilization’s **Basics** tab. Under **Sound**, put the two tracks in
**Leader music at peace** and **Leader music at war**. **Add files** is for the music that
plays during the game and for supporting files. Neither one sets a leader's music in diplomacy.
With a recording for peace only or war only, the other mood plays the game’s music you chose for it.

Drop a recording on its box or choose **Choose audio…**. Use WAV, MP3 or Ogg Vorbis if you can.
It can be mono or stereo, up to 15 minutes and 100 MB.

Drag the edges of the waveform or enter start and end times in seconds. Fades are also in seconds.
**Even out the volume** makes a quiet recording as loud as it can be without crackling. Listen to the result and choose **Use recording**.
**Listen or edit** starts from the saved cut. To restore trimmed audio, choose the original file again.

5CAM keeps your cut as a WAV file of about 10 MB a minute and 100 MB at most, which is about
9 minutes 54 seconds. Your original file is not changed. To share the project, share its whole
folder. **Into the game, without pictures (faster)** still includes recordings.

## Checking an export (for modders)

With recordings present, look for the WAVs under `Audio/`, the registration tables in
`XML/Audio.xml` (two, and the three soundscape tables for a background sound), imported files in
the manifest and `ReloadAudioSystem` set to 1. A recording added under Maps and media is written
with the mod’s mark in front of its file name (`FC_`, the first 8 characters of the mod id), as every
picture, font icon, sound, map and script 5CAM writes: the game finds these files by name alone, and all
mods in use share the names. Models, scenes and supporting files keep the names you gave them, since they
name each other, so choose names no other mod is likely to have. A background or now-and-then sound is a
soundscape of the item's own, and the background is marked in the column the game's program
reads for it. The music of a civilization is named by its tag: `SONG_<tag>_PEACE_1`, `_2`… and
`SONG_<tag>_WAR_1`…, with the civilization's own tag (the mod’s mark in it), or numbered after
the game's own when added to one of its sets. Two civilizations cannot share one tag.
A wonder quote turns the music off while it plays, as the game’s own quotes do. Names follow
the stable game identifiers. A leader’s themes use the peace and war suffixes.

## Bring in maps, models and music

Choose **Maps and media** in the side list, or **Add files** under **To start with** in **Add to
your mod**. Drop a set of files on **Add files together**, or press **Choose files** there.
Open a file's name in the list to check **Use as** and **Use for**. If you started from
an item that can use the file, the menu marks it with “where you started”.
Check which item is chosen, or choose **Supporting file** for a file that only helps another. A PNG here can be a resource or religion text icon.
For a civilization emblem, use **Design civilization icon** in the civilization’s **Basics** tab.

The same page lists your files, and its side-list row shows how many. Use it to review assignments,
change a target or remove a file from the mod. If you remove an item, check its files and
choose another target for any marked **Choose an item**.
[Map setup](maps.md) covers scripts, standalone maps and map families.

5CAM copies the originals into the project under private names. Keep the assets folder
when sharing a project. The game looks up the exported files by name, so preserve the
names used inside the source files. Keep names unique across the mod. Each file can be
up to 100 MB, scripts and XML files up to 5 MB. PNG imports also have a 64 MB and 8192 px per side limit.

| What you have | What to select | What to check |
|---|---|---|
| A model for a unit, resource, improvement or natural wonder | A model description ending in .fxsxml and its companion files | Set **3D model** on the main description. For a natural wonder, change its feature. The model is used for every member of a unit or as a single landmark. Set scale if needed. For units, leave both model variation settings (era and culture) blank or set them to **No**. |
| A building model | The city art XML and the files it names | Better use **Looks like (3D model)** on the building. **Building art definition (may not work)**, with the art name written in the file, may do nothing: the game may never load the file, and the building may then show no model at all. |
| An animated leader | The leader scene's own XML file | Add its models, textures and animations too. Choose either a still **Leader picture** or an imported scene. For an imported scene, clear the picture and leave **Use a different leader scene** on **Follows Looks like** for a new civilization. For a game leader, start from a change to the leader. |
| A symbol for a religion or resource | A transparent PNG | Choose **Small icon in text**. 5CAM makes the small picture and everything the game needs to show it. Look for it in a tooltip in the game. |
| Background music for a civilization | MP3, Ogg Vorbis or stereo 16-bit PCM WAV at 44.1 kHz | Select **Civilization music**, choose the civilization, whether it plays **In peace** or **At war**, and what it **Plays with**: only this mod’s recordings, in place of the game’s, or added to one of the game’s sets of music. Give every recording of one civilization the same choice. For the music in diplomacy, use the peace and war boxes on a new civilization. |
| The sounds of your own unit model or leader scene | A recording for each sound its trigger file (.ftsxml) names | Add the model with its trigger file, then each recording as **Sound a model plays**, pick the sound and choose **How loud** (a voice or a weapon or effect, as the game’s). 5CAM lists only the sounds the game does not have and no other recording took (footsteps such as `AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)` are the game’s) and warns about a sound with no recording, or a family of sounds of the model’s own it cannot record. |
| A song for all players in an era | A recording | **Era music** (experimental, probably silent) is kept only for a file already set to it. Nothing in the game’s code or program is known to read the era’s list, and the game’s own 120 entries name music no file defines. Use **Civilization music** instead. |

A supporting file is put in the mod so the game can find it by its name; it does nothing by
itself. Only add files you trust. 5CAM checks that recordings and pictures are whole, and says
when a file names another one you have not added. It cannot check everything a 3D model needs, so
choose the right use for each file and try it in the game.
