# A mod's own pictures

What the game does with a leader's still scene, a wonder's picture and a civilization's map picture, read in the
installed game (`Assets/`, the `.fpk` archives' own DDS headers and blocks) and the Firaxis DLL
source (`CvGameCoreDLL_Expansion2`). 5CAM's code: `src/core/art/pictures.ts` (sizes, the
map frame), `src/core/art/artFormat.ts` (formats), the generators `generate/civilization.ts`, `building.ts`,
`tweak.ts`. Game tests G240-G249 are in `docs/game-tests.md`.

## Sizes and formats (read)

Headers of every texture in the install, `docs/reference/game-dds-headers.py` (11,281 textures; DX9 archives, the
DX9_Low copies left out):

| Picture | The game's own | 5CAM writes |
|---|---|---|
| Leader still (a scene's `FallbackImage`) | The 41 `*_Scene.xml` files under `Assets/` name 35 images: 34 at **1600x900** (26 DXT1, 8 DXT5, among them the five steampunk stills in `SteamPunkTextures.fpk`), Dido's 1896x1068 DXT1; none with mipmaps | 1600x900, letterboxed on black, DXT1 (opaque) |
| Wonder picture (`Buildings.WonderSplashImage`) | 60 `WonderConcept*.dds`: 47 at **972x568** (45 DXT1, 2 DXT5: BigBen, Kremlin), 6 at 976x576, 3 at 972x448, Broadway 974x575, GreatWall and NotreDame 971x565 (uncompressed), UN 952x616 | 972x568, letterboxed on black, DXT1 |
| Map picture (`Civilizations.MapImage`) | 55 `Map*512.dds` / `Map*360x410.dds`: 51 at **360x412 DXT5**; MapNetherlands512 and MapSweden512 410x360 and MapDENMARK360x410 253x211, uncompressed | 360x412 with the game's frame in its alpha, DXT5 |

"Exact colours" (Mod properties > Pictures) writes each uncompressed instead.

## Leader still scene

- **The file.** Firaxis's still scenes, the whole of each file: `Assets/DLC/Expansion/Scenarios/SteampunkScenario/
  Curnow_Scenario_Scene.xml` is a comment line, then `<LeaderScene FallbackImage="Leader_Ignace_Curnow.dds">`, a line
  break and `</LeaderScene>` (CRLF, no XML declaration, no byte-order mark; read with `xxd`). The other four steampunk
  scenes are the same with their own picture. The animated scenes carry `FallbackImage` beside their lights, camera
  and model (`Assets/DLC/Expansion/Leaders/Huns_Attila_Scene.xml` line 1). 5CAM writes exactly the still form
  (`leaderSceneXml`, `generate/civilization.ts`) as `Art/FC_<mark>_LeaderScene_Civ<name>.xml`, imported into the game's files
  (`import="1"`, not run on the database), as the scenario's `.modinfo` lines 34-45 import theirs.
- **The column.** `Leaders.ArtDefineTag` holds the scene file's name (the scenario's `NewCivilizations.xml` 185-221:
  `<ArtDefineTag>Curnow_Scenario_Scene.xml</ArtDefineTag>`). The DLL only stores it (`CvInfos.cpp` 5512-5519) and
  hands it to the game's program (`CvDllLeaderheadInfo.cpp` 85-87); no UI script reads it (searched: `ArtDefineTag`
  and `LeaderScene` in every `.lua` under `Assets/`, none). With a picture of its own, 5CAM writes the column in the
  leader's XML row and leaves out the companion SQL's borrow.

### Screens that read the leader scene (traced)

The scene is drawn by the game's program, never by a UI script, behind one family of screens:

| Screen | How it is reached | What a still scene shows (inferred; G240) |
|---|---|---|
| `LeaderHeadRoot` (`Assets/UI/InGame/LeaderHead/LeaderHeadRoot.lua`, BNW copy `DLC/Expansion2/UI/InGame/LeaderHead/`) | `Events.AILeaderMessage` (line 107/108): the AI contacting you, and you contacting it from the diplomacy list (`DiploList.lua` 159 `DoBeginDiploWithHuman`), the relations overview (`DiploRelationships.lua` 254), a city banner (`CityBannerManager.lua` 1096) or the multiplayer list (`MPList.lua` 326) | the picture full screen behind the speech box, as the steampunk scenario's leaders |
| `DiscussionDialog`, `DiploTrade`, `DiscussLeader` (child contexts of `LeaderHeadRoot`, `LeaderHeadRoot.xml` 49-50, `DiscussionDialog.xml` 145) | Discuss and Trade from `LeaderHeadRoot`; each also listens to `AILeaderMessage` | the same picture behind them |

Every other screen that shows a leader uses its **portrait**, `Leaders.IconAtlas` / `PortraitIndex` through
`IconHookup` (which 5CAM has always made from the imported leader portrait), not the scene: AdvancedSetup,
CivilopediaScreen, CultureOverview, DeclareWarPopup (it queues with the leader-head popup priority but draws the
portrait), DiploRelationships, GameMenu, GameSetupScreen, HallOfFame, Leaderboard, LeagueOverview, LeagueProjectPopup,
LoadMenu, LoadReplayMenu, LoadScreen, SaveMenu, StagingRoom, VictoryProgress, VoteResultsPopup and WhosWinningPopup
(each `.lua` reads `leader.PortraitIndex`). So a leader picture changes only the diplomacy screens; the portrait stays
the leader's everywhere else.

What the still scene does **not** have, worked out, not seen (G240): no animation, and no voice. The game's
leader lines are spoken by the animated scene (`diplomacy-lines.md`, point 2: the voice comes with the scene), so a
still scene is silent, as the steampunk leaders are.

### The two choices

"Leader picture" (`ext.leader.assets.scene`) and "Use a different leader scene" (`ext.borrowSceneFromLeader`) both set
`Leaders.ArtDefineTag`. The picture wins: while it is set, the scene is not written or checked, and the scene's box
says "Not used now: your Leader picture above is shown instead" and keeps the choice for when the picture is removed.

## Wonder picture

- **Read by** `UI/InGame/Popups/WonderPopup.lua` 39-48 only: if `WonderSplashImage` is set, the picture is anchored by
  `WonderSplashAnchor` (else `"T,R"`) and drawn with `SetTextureAndResize`, so the file's own pixel size is the size
  drawn, in a 971x565 clipping panel (`WonderPopup.xml` 6-7). It opens at 1.5 times its size and shrinks to 1 over 5
  seconds (`OnUpdate`, `m_fScaleFactor = 0.5`, `m_fAnimSeconds = 5`): the anchored corner is the one that stays in view.
  The encyclopedia home page only sorts by `WonderSplashImage IS NULL` (`CivilopediaScreen.lua` 1607, 1639).
- **Only a world wonder's** is ever shown: the DLL raises the popup (or its multiplayer notification) only for a
  world wonder's class (`CvBuildingClasses.cpp` 2642 `isWorldWonderClass`, popup at 2666). 5CAM offers the picture on a
  new world wonder (its own class, or a unique replacement of a game wonder) and on a change to a game world wonder
  (`src/core/wonderPicture.ts`), and warns when one is set on anything else.
- **The corner** (`WonderSplashAnchor`): the game's buildings hold `R,T` (134 rows), `L,B` (4), `L,T` (2)
  (`Buildings.csv`); 5CAM offers the four corners in words. It is a column of the building's own row, so a new
  building keeps its base's corner until one is picked.
- The DLL reads the wonder's sound (`WonderSplashAudio`, `CvBuildingClasses.cpp` 379-380), not its picture; sounds are
  in `art-sounds-map-scripts.md`.

## Map picture and its frame

- **Read by** `UI/FrontEnd/GameSetup/GameSetupScreen.lua` 501, `UI/FrontEnd/LoadMenu.lua` 314,
  `UI/InGame/Menus/SaveMenu.lua` 316 and `UI/FrontEnd/LoadReplayMenu.lua` 203, each `SetTexture(civ.MapImage)`.
- **The frame.** The alpha of all 45 different DXT5 map pictures was decoded from their DDS blocks (by
  script): it is **the same in all 45**, opaque inside and clear outside a
  rounded rectangle. Fitted: edges 5 px in from the left, 4 from the right, 4 from the top and 5 from the bottom (a
  pixel off centre, as the game's is), corners of radius 10, an edge softened over 4/3 px. The drawing
  (`mapFrameAlpha`) gives the game's own values either side of each edge (32 and 223) and differs from the game's alpha
  by 0.045 levels of 255 on average; 99.94% of pixels are within 8 levels; the rest are in the corners, which the game's frame has drawn by hand, not as a true arc (the same in all 45).
- **What 5CAM does:** the beginner's PNG is letterboxed to 360x412 and given this frame automatically (its own
  transparency is kept inside the frame), so it is DXT5 as the game's own. The frame is drawn by 5CAM, not copied from
  the game's files.

## Changes to the game's own

A change can point a game row at a picture of the mod's own, with the same pickers, kinds and checks:

- **A game civilization** (`Civilizations.MapImage`, `DawnOfManImage`): `UPDATE Civilizations SET MapImage =
  'FC_<mark>_MapTweak_<change>.dds', DawnOfManImage = 'FC_<mark>_DOMTweak_<change>.dds' WHERE Type = …`, the pictures imported. The same
  readers as above (setup, load and save screens; `LoadScreen.lua` 89).
- **A game leader** (`Leaders.ArtDefineTag`): the still scene file `Art/FC_<mark>_LeaderSceneTweak_<change>.xml` and its
  picture, imported, and `UPDATE Leaders SET ArtDefineTag = 'FC_<mark>_LeaderSceneTweak_<change>.xml'`. The leader then shows the
  picture instead of its animated scene, and is silent there (the voice comes with the scene; G248).
- A wonder's picture on a change, as above. Their icons are a change's own icons, below.
- **Order with a look-alike.** A new civilization's companion SQL copies its "Looks like" civilization's and leader's
  look from the database when the mod loads. It is always written **before** any change of the same mod to those
  rows (`generate/order.ts` orderForGeneration, `borrowedLook`), whatever the order of items in the project: a
  look-alike copies the game's own look, so its "Looks like Greece (Alexander's diplomacy scene)" line stays true.
  Tested on the database for both orders (`tests/picture-export-and-preview.test.ts`).
- **File names.** Every picture file 5CAM writes, for a new item or a change, starts with the mod's mark:
  `FC_<mark>_…`, the first 8 characters of its mod id (`src/core/ids.ts` `ownFileName`, which sounds, font icons, maps
  and scripts take too). The game finds an imported file by its bare name, so without it two mods with an item of one
  name, or that each change a game leader, would import files of one name, and one would show the other's picture. The
  identifier prefix is not enough: one person's mods may share it. Two mods that both change one leader's
  `ArtDefineTag` (or one civilization's pictures) are a different matter: the one loaded last wins, as for any column.

## Fit inside or fill

A picture of another shape is made to its kind's shape one of two ways, chosen under the picture: **fit inside**
(whole, on black bars; what it starts as) or **fill** (cut to the shape, keeping the middle, the left or top, or the
right or bottom). Stored beside the picture in the same `assets` record, at `<place>.fit`
(`assetIdsOf` and `strayParts` know the key). The export (`exportPicture`), the warnings, the
small-picture check (fit inside is enlarged only when both sides are short, fill when either is) and the preview all
follow it.

A big image is made smaller once, to twice the largest size drawn, and keeps its shape (`shrinkKeepingShape`).

## The preview

The picker shows what export writes (`core/art/picturePreview.ts`, checked byte for byte against the build's file):
the build's own steps (`shrinkKeepingShape`, `exportPicture`, then
`encodeArt` and `decodeDds` as the project's Pictures setting says), drawn on a checkerboard so a map picture's frame
shows; a click opens it full size. It is made in a Web Worker (`renderer/src/pictureWorker.ts`) and kept in a cache of
24 by image, kind, fit, Pictures setting and the largest size the image is drawn at in the mod, so a return to a tab
costs nothing. The worker
decodes the PNG with no colour conversion and no premultiplying, as pngjs reads it; a PNG with a colour profile may
still differ slightly (G251).

A **tiny picture** is enlarged before it is fitted or cropped, so the bars or the crop are measured in the final
pixels and its shape stays right to a pixel (made to shape at 5x5, a fill to 16:9 rounded to 5x3, 6% too narrow).

## A change's own icons

A mod can point any game row at an icon of its own: add `IconTextureAtlases` rows for an atlas of their own and
`UPDATE` the row's atlas and index columns. So every change area whose table has an icon atlas offers it, from one
rule over the table's columns (`areas.ts` `changeIcons`, read by the generator, the layout, validation, the settings
index and the method catalogue; no per-area code):

- **Icon** where the table has `IconAtlas` and an index for it (`PortraitIndex`, or `IconIndex` for a button), the
  index set to 0. A unit's icon also goes to its art definitions that carry an icon of their own
  (`ArtDefine_UnitInfos`: 18 rows a unit reaches, of 19 with an icon: the Caravan, the Cargo Ship and the Great Writer,
  Artist and Musician of Brave New World and their era looks, the late looks of the Worker, Work Boat, Great Engineer,
  General, Merchant, Scientist and Admiral; `ART_DEF_UNIT_ARTIST_LATE` is reached by no unit), found at load by the unit's `UnitArtInfo`
  and the names starting with it, since the screens take a unit's portrait through `UI.GetUnitPortraitIcon` (the
  game's program, not read: `UnitPanel.lua` 496, `ProductionPopup.lua` 814) and may show the art definition's (G354).
- **Symbol (white on transparent)** where it has `AlphaIconAtlas` (civilizations), and **Icon once adopted** where it
  has `IconAtlasAchieved` (policies). The game reads each at the icon's index (`UI/IconSupport.lua` 174,
  `CivIconHookup`; `SocialPolicyPopup.lua` 475), so with an icon of its own each is written too: the imported one,
  else the symbol made white from the icon and the adopted icon the icon's own atlas (the game's at index 0 would be
  another row's). Alone, the index stays the game's: its atlas is a grid with the picture in every cell (5x5 for a
  symbol, 8x8 for an adopted icon, as the game's own), so it shows whatever the index is (every row the areas offer is
  inside it; tested against the export).
- **Map flag symbol** where it has `UnitFlagAtlas` and `UnitFlagIconOffset` (units): made white from the PNG at 32
  pixels, as a new unit's flag is. Its index is its own, so an icon and a flag are independent.

Sizes: every size the game's own atlases of that column carry (`IconTextureAtlases.csv`, checked per row in
`tests/change-icons.test.ts`): `ATLAS_SIZES.standard` for icons (`tech` for technologies, with the tree's 214),
`symbol` (128 down to 16: the base game's symbol atlas has no 45 and none has 256, so a lone symbol's grid is 640 px
across at most), `adopted` (64), `unitFlag` (32). The small-picture warning and each picker's hint name the largest
size the game's own atlases of that column carry (`AreaIcon.shows`: 256; 64 for buttons, 128 for game speeds,
difficulty levels and symbols, 64 for an adopted icon, 32 for a flag), also tested against the export. Files and
atlases carry the mod's mark: `IconTweak<mark>_<change>_<size>.dds` (`__Alpha`, `__Flag`, `__Adopted`: every variant
has its own, so a policy's icon and adopted icon, both 64 px, never write one file), atlas
`ATLAS_TWEAK_<mark>_<row>_<change>` (`__ALPHA`, `__FLAG`, `__ADOPTED`), so two mods changing one row never share an
atlas or a file; the one loaded last wins the row's columns, as for any column. Two changes of one mod that would
write one file are refused by the output collision pass, as for every file.

Each picker's words are its area's: a leader's is "Portrait", and each hint says where
that area's icon shows (`fieldLabels.ts` `changeIconWords`). A clash inside one item (one item writing a file, an
atlas or a text twice) says renaming would not help, since both come from that item. Two changes of this mod to one
row whose own icons write the same column: the later in the list wins (its file runs after, `generate/order.ts`), and it
is warned at its picker, naming the earlier change. A new item with no icon of its own, based on a game row a change of
this mod gives an icon, copies that row after the change, so it shows the change's icon: its preview says "your
change's icon for it" (`generate/index.ts` `explainCopiedIcon`, every new kind). A **new unit** with an icon of its own
based on a unit whose art definitions carry an icon (the Caravan, the Cargo Ship, a Great Writer, Artist or Musician, a
late-era Worker, Work Boat or Great Person) would share the base's art definition, and the screens might show the base's
icon (G354): it gets art definitions of its own, copied when the game loads under `ART_DEF_<unit>` (each era look
with its own ending), with their members and map symbol, its icon where the base's had one, and its `UnitArtInfo`
pointed at the copy, only when the base's carry an icon (`generate/shared.ts` `ownArtDefineStatements`; tested on the
real database). How it is known: the tables and the copy are tested; whether the screens read the art definition's icon
is G354.

**Which wins.** A command's or unit order's "Button picture" (the picture of another game button) and its own
icon write the same two columns: the icon wins; the picture's box says "Not used now" and keeps its choice, and is
neither written nor checked while the icon is set. The same for a value an older file holds in a hidden icon column.

**Checks.** An image missing from the project is an error; one smaller than the largest size made from it a warning
(enlarged, soft), both at the picker (`assets.<place>`) for Go to; the build then adds no second small-image warning
(`IconJob.sizeChecked`), and its other warnings (not square) carry the picker's key too. A lone symbol or adopted icon
whose index an older file sets past its grid is warned. A change to a downloadable row needs that download, as any change of it does. Changing a
change's area takes its pictures with the rest, and the question first says so.

**Covered (20 areas):** `Units` (icon, map flag, its art definitions), `Buildings`, `Technologies`, `Policies` (icon, icon once adopted),
`Resources`, `Improvements`, `Terrains`, `Features`, `Builds`, `Specialists`, `UnitPromotions`, `Leaders` (the
portrait), `GameSpeeds`, `HandicapInfos`, `Projects`, `Commands`, `InterfaceModes`, `Civilizations` (icon, symbol),
`Routes`, `Processes`. Each read by the game's screens (BNW copies): the encyclopedia (`CivilopediaScreen.lua`, a
terrain 4228, a feature 4382, a specialist 3719-3725, a route 4868-4875), the unit panel (`UnitPanel.lua` 90-131 for
commands, orders and promotions, 263 and 397 for builds), the city screens for processes (`CityView.lua` 724,
`ProductionPopup.lua` 851, `CityBannerManager.lua` 482), the setup screens for game speeds and difficulty levels
(`SelectGameSpeed.lua` 69, `SelectDifficulty.lua` 56). The DLL does not read these icons; the screens do.

**Left out, with the game's reason:**
- Change areas with no icon atlas in their table: beliefs, unique abilities, eras, policy branches, city-states,
  encyclopedia pages, end-of-game ranks, replay graphs, unit types, ancient ruins, natural wonder placement, global
  rules (their tables have no `IconAtlas`; `docs/reference/civ5db`).
- `Controls.Button`: no control of the game sets it, and the unit panel draws no picture for a control
  (`UnitPanel.lua` 120-123 reads columns that table does not have).
- `UnitPromotions.Button`, `Terrains.Button`: no screen reads them (searched every `.lua` under `Assets/`).
- `Resources.IconString`: a font icon (`[ICON_…]`, IconFontTextures/IconFontMapping), not an atlas picture
  (made from a file under Maps and media, “Small icon in text”, `packPlan.ts` glyph; the hidden reason points there).

**Builds' `DisabledHelp`** has no box: the unit panel never shows it for
a build. When a build cannot be done it lists its own reasons (technology, territory, a feature in the way) and shows
`DisabledHelp` only on other actions' buttons (`UnitPanel.lua` 1319-1327 and 1500-1531, the Brave New World copy; the
base copy 1111/1181/1204 and the Gods & Kings copy 1165/1254/1277 alike; no other script reads `GameInfoActions`'
`DisabledHelp`). The DLL only hands it over (`CvInfos.cpp` 1343-1347, `CvLuaGameInfo.cpp` 85). G348 is the game test.

## Not known

- What the game draws for a still on screens of other shapes (G241).

## Reusing game pictures

Each of the 25 change areas with an icon picker also offers an existing picture. The editor reads atlas
and index pairs from generated base rows and selects them together. A civilization's white symbol and
a policy's adopted picture use their companion atlas at that same index. A unit's map flag is independent.
A change to a unit's portrait also updates later-era art rows that carry a portrait of their own.

An imported picture wins while present. Removing it restores the saved game choice. Clearing the choice
keeps the original picture. No image files are copied from the installation. Check the unit panel, map
and adopted policy screen in game to confirm these choices on a running installation.
