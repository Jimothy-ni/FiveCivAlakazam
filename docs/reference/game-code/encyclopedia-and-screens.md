# How unmodified BNW reads Concepts, Concepts_RelatedConcept and the other screen tables

Tables: `Concepts`, `Concepts_RelatedConcept`, `InterfaceModes`, `Controls`, `Commands`, `Cursors`, `Notifications`,
`HistoricRankings`, `ReplayDataSets`, `Contacts` (the "Screens, controls and the encyclopedia" group of
`docs/db-coverage.md`).

## Sources used (read this first)

- **DLL:** the game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer. Paths below are relative to its
  `CvGameCoreDLL_Expansion2/` folder unless they start with `CvGameCoreDLLUtil/`.
- **Game UI and data** (read only, from the installed game at `…/Sid Meier's Civilization V/Assets/`; the Brave New
  World copy under `DLC/Expansion2/` wins over `Assets/` where both exist):
  - `DLC/Expansion2/UI/Civilopedia/CivilopediaScreen.lua` (7,312 lines; "the encyclopedia" below). The base
    `UI/Civilopedia/CivilopediaScreen.lua` lists only sections 1-21 (its table stops at `HEADER_VICTORY = 21`, 254; Gods
    and Kings' copy adds 22-23) and loses to this one.
  - `UI/InGame/Popups/AdvisorInfoPopup.lua` (BNW ships only its `.xml`, so the base script runs), `UI/InGame/WorldView/Advisors.lua`,
    `Tutorial/lua/TutorialEngine.lua`.
  - `UI/InGame/Popups/Ranking.lua`, `UI/InGame/Popups/EndGameMenu.lua`, `UI/InGame/Popups/ReplayViewer.lua`,
    `DLC/Expansion2/UI/InGame/InGame.lua`, `DLC/Expansion2/UI/InGame/WorldView/UnitPanel.lua`, `MiniMapPanel.lua`.
  - The table definitions: `Gameplay/XML/BasicInfos/CIV5Concepts.xml` 5-22; BNW's rows in
    `DLC/Expansion2/Gameplay/XML/GameInfo/CIV5Concepts_Expansion2.xml` and `CIV5Concepts_Inherited_Expansion2.xml`.
  - The section names' English: `TXT_KEY_GAME_CONCEPT_SECTION_1` … `_21` in the base text, `_22`, `_23` in
    `DLC/Expansion2/Gameplay/XML/Text/en_US/CIV5GameTextInfos_InGameScreens_Inherited_Expansion2.xml` 65-69, `_24`,
    `_25` in `…/CIV5GameTextInfos_InGameScreens_Expansion2.xml` 1103-1107. (5CAM words them itself; no game text is
    copied.)
- **Base rows:** `docs/reference/civ5db/` (`Concepts.csv`, `Concepts_RelatedConcept.csv` and the CSV of each table).
- **Scope:** "read" = traced in the code; nothing here was run in a game. What the game's program (the
  exe) does is not in any source; where an answer lies there it says **exe, not in the sources read**.

## The base rows (BNW, all DLC)

- **Concepts: 504 rows**, IDs 0-504 with 292 missing (a row BNW deletes, `CIV5Concepts_Inherited_Expansion2.xml` 4).
  Every row has `Type`, `Topic`, `Description`, `Summary`, `AdvisorQuestion` and `Advisor` (ECONOMIC 171, SCIENCE 131,
  MILITARY 125, FOREIGN 77). 503 rows have one of the 25 section names in `CivilopediaHeaderType`; one,
  `CONCEPT_COMBAT_CITY_HEALING_DAMAGE` (ID 68), has none, so it is never listed (K10). 113 rows have
  `CivilopediaPage` and `CivilopediaPageText` (pairs such as `12` / `TXT_KEY_CIVILOPEDIA_SHORTCUT_TERRAIN_LIST`). 17
  rows set `InsertAfter`, 15 `InsertBefore`, always naming a page of the same section.
- **Concepts_RelatedConcept: 1,345 rows**, none repeated, every name a real page; 468 pages have from 1 to 16
  related pages (2 the commonest). 907 of the pairs are also written the other way round; 1,085 stay within one
  section. One row names its own page.
- **The 25 sections** (`CivilopediaScreen.lua` 239-266), in the order the encyclopedia lists them, with the game's
  English heading and the number of base pages in each:

| # | `CivilopediaHeaderType` | Heading | Pages |
|---|---|---|---|
| 1 | `HEADER_CITIES` | Cities | 36 |
| 2 | `HEADER_COMBAT` | Combat Rules | 52 |
| 3 | `HEADER_TERRAIN` | Terrain and Features | 29 |
| 4 | `HEADER_RESOURCES` | Resources | 5 |
| 5 | `HEADER_IMPROVEMENTS` | Constructing Improvements | 22 |
| 6 | `HEADER_CITYGROWTH` | Food and City Growth | 16 |
| 7 | `HEADER_TECHNOLOGY` | Technology | 15 |
| 8 | `HEADER_CULTURE` | Culture | 16 |
| 9 | `HEADER_DIPLOMACY` | Diplomacy | 23 |
| 10 | `HEADER_HAPPINESS` | Happiness | 8 |
| 11 | `HEADER_FOW` | Fog of War | 8 |
| 12 | `HEADER_POLICIES` | Social Policies | 17 |
| 13 | `HEADER_GOLD` | Gold and the Economy | 29 |
| 14 | `HEADER_ADVISORS` | Advisors | 7 |
| 15 | `HEADER_PEOPLE` | Great People and Specialists | 45 |
| 16 | `HEADER_CITYSTATE` | City-States | 24 |
| 17 | `HEADER_MOVEMENT` | Unit Movement | 17 |
| 18 | `HEADER_AIRCOMBAT` | Air Combat Rules | 30 |
| 19 | `HEADER_RUBARB` | Ruins and Barbarians | 19 |
| 20 | `HEADER_UNITS` | Units | 13 |
| 21 | `HEADER_VICTORY` | Victory | 25 |
| 22 | `HEADER_ESPIONAGE` | Espionage | 13 |
| 23 | `HEADER_RELIGION` | Religion | 16 |
| 24 | `HEADER_TRADE` | Trade | 9 |
| 25 | `HEADER_WORLDCONGRESS` | World Congress | 9 |

The section names: the list is exactly these 25, a local table of the script, and
the heading of section *n* is the text `TXT_KEY_GAME_CONCEPT_SECTION_<n>` (`CivilopediaScreen.lua` 5176-5181,
6124-6131). No table holds the sections, so a mod cannot add one.

---

# Part 1. Who reads Concepts

- **The DLL never does.** No file of `CvGameCoreDLL_Expansion2`, `CvGameCoreDLLUtil` or `CvGameDatabase` names
  `Concepts` or `Concepts_RelatedConcept` (searched). Its only touch is generic: every table with an `ID` and a `Type`
  has its Type→ID pairs put in the global type map before any table is cached (`CvDllDatabaseUtility.cpp` 128-160),
  which nothing reads for these types.
- **The encyclopedia** reads every row once, when its screen is set up: `PopulateList` for each of the 16
  categories runs in a loop at the end of the script (`CivilopediaScreen.lua` 7302-7306), the game concepts being
  category 2 (37), before technologies (3), units (4) and the rest.
- **The advisor's answer window** (`AdvisorInfoPopup.lua`) reads one page by its Type when it is opened (72-135).
  It is opened only from the advisor's speech panel (`Advisors.lua` 169-198), whose three question links come from
  the tutorial's own fixed list of pages (`Advisors.lua` 207-260; `TutorialEngine.lua` 14-16, 528-530), and from the
  related-page buttons inside the window itself (112-123, 60-68).
- **Two other screens** name one fixed page each, for its title: `CONCEPT_WORKERS_CLEARINGLAND`
  (`DLC/Expansion2/UI/InGame/TechTree/TechButtonInclude.lua` 652, `CivilopediaScreen.lua` 2363).
- Nothing else in the game's scripts reads the table (searched every `.lua` under `Assets/` except scenarios).

# Part 2. Concepts columns

### K1. ID
1. **Read:** the encyclopedia keys its list entries by it (`article.entryID`, 284; `categorizedList[2 * 10000 + ID]`,
   295) and opens a page by it (`GameInfo.Concepts[conceptID]`, 2130).
2. **Kind:** let the database number it (a mod row gets 505 and up). An ID of 10,000 or more would share a key with
   the next category's entries (`absurdlyLargeNumTopicsInCategory = 10000`, 65); a mod never comes near.

### K2. Type
1. **Read:** the advisor window looks a page up by it (76-125); the encyclopedia's place in a section uses it
   (`article.Type`, 288; `articlesByType`, 321); `InsertAfter`, `InsertBefore` and `Concepts_RelatedConcept` name it.
2. **Kind:** unique text, `notnull` (`CIV5Concepts.xml` 7). The `CONCEPT_` beginning is a habit; no code needs it.
3. **Trap:** a Type the game has stops the mod's file (unique).

### K3. Description: the page's title
1. **Read:** the list entry's words (282-283), the article's heading (2135-2136), the encyclopedia's search by
   words (`searchableList[lower(name)]`, 293) and by key (`searchableTextKeyList[Description]`, 294); the advisor
   window's title (76) and its related-page buttons (117); the advisor window's "Civilopedia" button searches by it
   (207-214).
2. **Kind:** a text key, `notnull`.
3. **Trap, the search:** `searchableList` keeps one entry per lower-case name, filled category by category with Game
   Concepts second (293), technologies third (424), units fourth (455) and so on. A page whose title is also the name of
   anything listed later (a unit, a building, a technology, this mod's own items) is overwritten there, so the search
   box never finds the page; two pages with one title leave the later one. 5CAM warns about a title that is the name of
   a game item (in 5CAM's words for its name, which follow the game's) or of an item of this mod. A key with no text
   shows the key.

### K4. Summary: the page's text
1. **Read:** the article's one block of text (`UpdateTextBlock(... Summary ...)`, 2141-2143); the advisor window's
   text (77).
2. **Kind:** a text key, `notnull` (10). The game's own texts break lines with the markup `[NEWLINE]`, never with a
   line break in the file (the base English holds 14 stray line breaks among thousands of texts; how the screen
   draws one is not in the sources). 5CAM writes each paragraph break as `[NEWLINE][NEWLINE]` and a line break as
   `[NEWLINE]`.
3. **The page shows nothing else.** The script also asks for `Extended` and `DesignNotes` (2146-2153), which the
   table does not have, so they are always empty; its "portrait", "related images" and "related concepts" parts are
   empty comments (2138, 2155, 2157), and `ClearArticle` hides the picture frame and the related-articles frame
   first (6922-6960). **So a concept page can carry no picture and shows no related pages in the encyclopedia.**

### K5. Topic
1. **Read:** by nothing. No script reads `.Topic` of a concept (searched), and the DLL does not read the table.
2. **Kind:** a text key, `notnull` (8), so a row must have one. 5CAM writes the page's own title key there.

### K6. AdvisorQuestion
1. **Read:** only by the advisor's speech panel, as the words of a question link, for the pages the tutorial names
   (`Advisors.lua` 228-260). A mod's page is never one of them (the tutorial's list is a Lua file).
2. **Kind:** a text key, may be empty. 5CAM leaves it empty (NULL): the panel never shows a mod page's question.

### K7. Advisor
1. **Read:** only by the advisor window (85-102): `MILITARY`, `ECONOMIC`, `FOREIGN` or `SCIENCE` picks the advisor's
   picture and title. **Anything else leaves `imgCtrl` nil and `imgCtrl:SetHide(false)` (102) stops the script with
   an error**, before the related pages are listed.
2. **Kind:** one of the four, `notnull` (12).
3. **When it is seen:** only when the page opens in the advisor window, which for a mod page needs a related-page
   link from a page the window shows (Part 3).

### K8. CivilopediaPage, CivilopediaPageText
1. **Read:** only by the advisor window: with a page number, it shows a button with the words `CivilopediaPageText`
   (125-130) that opens that category's home page of the encyclopedia (`Events.GoToPediaHomePage`, 218-223). The base
   uses 11 categories (3 technologies, 4 units, 5 promotions, 6 buildings, 7 wonders, 8 social policies, 9 Great People,
   11 city-states, 12 terrain, 13 resources, 14 improvements), each with its own shortcut text.
2. **Not offered by 5CAM:** seen only in the advisor window, and only as a shortcut to a list the encyclopedia's top
   buttons already open. A new page leaves both empty, so the window shows no button.

### K9. CivilopediaHeaderType: the section
1. **Read:** `conceptSections[thisConcept.CivilopediaHeaderType]` (278); a page is listed only when it is one of the
   25 names (279). **Any other value, or none, and the page is never listed**, cannot be searched for, and is opened
   only by the advisor window.
2. **Kind:** one of the 25 names above. Not `notnull` in the schema, so the game takes a wrong one silently.

### K10. InsertAfter, InsertBefore: the place in the section
How the encyclopedia orders a section (285-389), read step by step:

1. Pages are gathered per section in table order (`GameInfo.Concepts()`, ID order), so a mod's pages come after every
   game page of their section.
2. **Keeping the order:** every page with neither column gets `InsertAfter` = the nearest page before it that has
   neither (299-315). A mod page with neither therefore follows the last game page of its section that has neither.
3. **Sorting:** a page with `InsertBefore` X makes X depend on it; a page with `InsertAfter` X depends on X (330-343).
   Then, repeatedly, the first page in table order with nothing left to wait for is taken (348-372).
4. **`InsertBefore` alone places a page only when nothing earlier in table order is ready first.** A page with only
   `InsertBefore` X waits for nothing, so it is taken as soon as no page earlier in table order is ready: a mod page
   (the last IDs) lands just before X, but **a game page (an early ID) moved by a change lands at the start of the
   section** (it misses its place in 7,013 of 12,952 pairs). **`InsertAfter` alone does not place either:** the mod page and the page that already follows X both
   wait only for X, and the earlier in table order is taken first, so the page ends up last. **Both together do**: all
   15 of the game's rows with `InsertBefore` also set `InsertAfter` to the page before it. 5CAM offers "just before a
   chosen page" and writes both: `InsertBefore` the page chosen and `InsertAfter` the page before it as the section is
   ordered without this page (`placedAfter`, src/core/schema/concepts.ts; checked for every pair of a section's first
   pages in the tests), and warns when the place still does not land, or when it moves the game's own pages (the
   Great Admiral's pages, which the game places itself).
5. **Trap, an error that breaks the encyclopedia:** `InsertBefore` or `InsertAfter` naming a Type that is not a listed
   page *of the same section* makes `articlesByType[...]` nil, and `dependencies[nil][v] = true` (335) or
   `dependencies[v][nil] = true` (341) fails with an error. That stops `PopulateList` for game concepts, so the loop
   at 7302-7306 never sets up categories 3 to 16 (technologies to the World Congress): **the encyclopedia is left with
   empty lists** (read, not tried: game test G222). The schema's `reference="Concepts(Type)"` (16-17) is not
   enforced by the game's database. So: only a page of the same section may be named, and a page another page is
   placed against must not leave its section.
6. **Trap, a loop:** pages placed before each other in a ring: the sort finds no page to take, prints "Failed to sort
   articles topologically" and keeps the section in table order (359-361, 382-385). Nothing breaks; the order is not
   the one asked for.

# Part 3. Concepts_RelatedConcept (ConceptType, RelatedConcept)

1. **Read:** only by the advisor window: `GameInfo.Concepts_RelatedConcept{ConceptType = page}` (112) gives a button
   per row, worded with the related page's title (114-117); a click opens it in the same window (60-68).
2. **Not in the encyclopedia:** its "related concepts" part is an empty comment (2157). So related pages are seen only
   in the advisor window, which the tutorial's advisor opens on its own pages (Part 1).
3. **How a mod page is reached there:** a row with `ConceptType` = a game page and `RelatedConcept` = the mod page puts
   a button for it under that game page; from the mod page, its own rows give buttons onward. The base writes 907 of
   1,345 pairs both ways.
4. **Traps:** a row naming a Type that is not a page makes `GameInfo.Concepts[row.RelatedConcept]` nil and `.Type`
   (114) an error, which stops the window's script before its sizes are set (132-134) (read, not tried). A page
   whose `Advisor` is not one of the four stops it earlier (K7). A row naming the page itself gives a button that
   opens the same page.
5. **No order column:** buttons come in table order.

# Part 4. Can a mod add a page? What it needs

**Yes**, with text rows only:
- `Type` (unique), `Description` (title key), `Summary` (text key), `Topic` (any text key; 5CAM: the title key),
  `Advisor` (one of four), `CivilopediaHeaderType` (one of the 25). For a place: `InsertBefore` a page of the same
  section and `InsertAfter` the page before it (K10.4).
- The words as game text (`Language_en_US`).
- No art: the page has no picture place (K4).

A change to one of the game's own pages works the same way on its row: new words under keys of the mod's own (the
game's keys stay untouched), a new section, a new place. Moving a page another game page is placed against out of
its section breaks the encyclopedia (K10.5); 5CAM refuses it.

## What a reader sees

- The page shows in the encyclopedia under "Game Concepts", in the section chosen, by its title; the text is one
  block, with paragraphs.
- No picture, and its related pages show only in the advisor's answer window, not in the encyclopedia.
- Placing it before a page of another section, or moving a game page others are placed against, breaks the
  encyclopedia's lists; the app refuses it.

# Part 5. The other screen tables

## InterfaceModes, Controls and Commands

**State 2 (changeable, not creatable).** These rows hold words, keys and pictures a mod can change.
- **No new row:** the modes, controls and commands are fixed lists in the code (`enum InterfaceModeTypes`,
  `CvGameCoreDLLUtil/include/CvEnums.h` 530-559; `enum ControlTypes`, 1660-1709; `enum CommandTypes`, 1642-1657, "any
  additions need to be reflected in GlobalTypes.xml"), acted on by number (`CvGame::doControl`, `CvGame.cpp` 3260;
  `CvUnit::doCommand`, `CvUnit.cpp` 1988; the screens' handlers by mode, `InGame.lua` before 825). A new row is a
  button or key that does nothing.
- **Words:** each row's `Description` is the action's name (the action's `TextKey`, `CvInfos.cpp` 1363) and `Help` and
  `DisabledHelp` its tooltip (`CvActionInfo::GetHelp`/`GetDisabledHelp`, 1333-1352; handed to the screens,
  `Lua/CvLuaGameInfo.cpp` 67, 84-85; shown by `UnitPanel.lua` 1284-1293, 1523-1531). A change gives new words under
  keys of its own.
- **Keys:** `HotKey`, `HotKeyAlt`, their priorities and the Shift, Ctrl and Alt flags (`CvHotKeyInfo::CacheResults`,
  `CvInfos.cpp` 491-520); the game finds the action by the key pressed and, of two with it, the higher priority
  (`CvGame.cpp` 10094-10150). Only the 108 key names the game knows are offered (`GetHotKeyInt`, `CvInfos.cpp`
  168-290; any other is no key).
- **The button (commands and interface modes):** its picture, `IconIndex` of `IconAtlas` (`UnitPanel.lua` 90-123),
  offered as the picture of another of the game's action buttons, or a picture of one's own under
  "Icon", which wins while set (`pictures.md`, "A change's own icons"); `OrderPriority`, its place
  among the buttons (above 100 among the main ones, `UnitPanel.lua` 275); `Visible`. A command's `ConfirmCommand`
  (asks first, `CvGame.cpp` 3119) and `All` (with Alt, every unit of its kind, `CvDllNetMessageHandler.cpp` 246). An
  interface mode's `CursorType`, the pointer while choosing (`InGame.lua` 825-845).
- **Left out, fixed in the code:** a command's `Automate` (no game row sets it; automations are fixed by number,
  `CvInfos.cpp` 932-946); an interface mode's `Mission`, `GotoPlot`, `HighlightPlot`, `SelectType`, `SelectAll` (how
  the mode works, read for its own fixed handling, `CvGame.cpp` 2978-2992, `CvInfos.cpp` 5382-5400); a control's
  `Button` (no row sets it, and the unit panel reads columns the table does not have, `UnitPanel.lua` 120-123).

## Cursors

State 3. The DLL defines no cursors (`enum CursorTypes`, `CvEnums.h` 1838: only `NO_CURSOR`) and reads only the row
number an interface mode names (`CvInfos.cpp` 5386-5387). The screens set cursors by row number (`UIManager:SetUICursor(0)`
for the pointer, `(1)` for busy, `InGame.lua` 861; `WorldView.lua` 434) or by an interface mode's `CursorType`
(`InGame.lua` 825-845). `CursorPath` (an `.ani` file in the game's own folders) is loaded by the game's program (exe,
not in the sources read). A new row is never asked for, as no interface mode can be added (above). Whether a changed
`CursorPath` pointing at a mod's own file is ever loaded is outside the code read (game test G223); if it is, a cursor
of one's own would be art, not a row here. The table holds no
words, and its only other column is that file. Which pointer an interface mode shows is offered on the mode (above).

## Notifications

State 3. The DLL keeps only each row's name (`CvNotificationEntry::CacheResults`, `CvNotificationClasses.cpp` 28-32)
and gives the scripts its hash as a number (`Lua/CvLuaEnums.cpp` 335-344). Every notification the game sends is a
fixed hash in the code (`enum NotificationTypes`, `CvEnums.h` 592 and on: "the enum NOTIFICATION_TECH is equivalent to
FString::Hash("NOTIFICATION_TECH")", 582). `Welcomeness` and `Urgent` are read by nothing (searched: the DLL caches
only `NotificationType`, and no script reads either). A new row is sent only by a Lua script (`Player:AddNotification`),
which a table-edit mod does not have. The table holds no text and no icon (its
columns are only these three); a notification's words are given by the code that sends it, and its icon is drawn by
the notification panel's script by type.

## HistoricRankings

**State 2: changeable, not creatable**; a change area keyed by `HistoricLeader` (see point 4).
1. **Read:** only by the end-of-game "Ranking" screen (`UI/InGame/Popups/Ranking.lua` 14-60; opened from
   `EndGameMenu.lua` 290, hidden in a tutorial game, 233). It walks every row in table order (28), lists the
   historic leader's name, quote and score, and **the first row whose `LeaderScore` is at most the player's score is
   the player's rank** (37-49: "You rank as …", `TXT_KEY_RANKING_STATEMENT`). The DLL never reads it (searched).
2. **Base:** 21 rows, IDs 1-21, scores 2500 down to 300, then 0 (the last row matches every score). Loaded from Brave
   New World's `DLC/Expansion2/Gameplay/XML/GameInfo/CIV5Victories.xml` (35-40, 96-202), which defines the table again
   over the base game's copy.
3. **A new row is never anyone's rank:** it comes after row 21, whose score 0 every player reaches first. It is only
   listed at the bottom. So a mod changes the 21 rows (a historic leader's name, quote, the score) but does not add
   one: state 2. A changed score out of order makes a lower row unreachable (the walk takes the first match).
4. **What a change needs:** the rows have no Type. `ID` is given by load order (the rows set none), so each is named by
   its name key `HistoricLeader`, unique and stable. A new name or quote cannot be a key of the mod's own: written into
   `HistoricLeader`, it would change the row's identity, which other changes and the game's rows name it by. So the
   words are written under the game's own keys (`TXT_KEY_DQ_LEADER_NAME_<n>` and `…_QUOTE`, the quote key always the
   name key with `_QUOTE`), replacing the game's English text only (`Language_en_US`; another language keeps its own),
   and the score by an UPDATE keyed by `HistoricLeader`. A name or quote set as a column is refused. Checks: a score at
   or above a rank above it (the lower one is never given), at or below one below it, and no rank left at 0 (a player
   below the lowest gets none); two changes giving one rank words is an error (the game keeps one).

## ReplayDataSets

**State 2** (its graphs' names are words a mod can change). The graphs' values are
recorded by the DLL under fixed names: each turn `CvPlayer::GatherPerTurnReplayStats` sets 26 data sets by name
(`CvPlayer.cpp` 24578-24703, e.g. 24598 `REPLAYDATASET_PRODUCTIONPERTURN`), and a data set is created on first use by
its name (`getReplayDataSetIndex`, 19362-19379), not from the table, so a new row is a graph with no values (only a Lua
script hooked to `GatherPerTurnReplayStats`, 24591, records new ones). The replay viewer lists the rows as the graph
choices by `Description`, sorted by their words (`ReplayViewer.lua` 1167-1188, 1058-1066): a change renames a graph.
`Name` is set by no row and read by nothing there (left out).

## Contacts

State 3. Read by nothing: no file of the DLL names the table or any `CONTACT_` type (the DLL's `NetContactTypes` is
an unrelated network enum, `CvEnums.h` 1848-1857), and no game script does (searched). Its 13 rows are a leftover
list of diplomatic contact kinds with only an ID and a Type.

---

# Part 6. Summary

| Table | State | Why, in one line |
|---|---|---|
| `Concepts` | 1 | text rows a mod adds or changes: a new encyclopedia page, or a game page's words, section and place |
| `Concepts_RelatedConcept` | 1 | a page's related pages, seen in the advisor's answer window |
| `HistoricRankings` | 2 | the 21 ranks can change (name, quote, score); a new one is never reached (Ranking.lua 37) |
| `InterfaceModes` | 2 | fixed enum; its words, keys, button picture, place and pointer change |
| `Controls` | 2 | fixed enum; its words and keys change |
| `Commands` | 2 | fixed enum; its words, keys, button picture and place change |
| `Cursors` | 3 | picked by row number; files loaded by the exe |
| `Notifications` | 3 | sent by fixed hashes in the code; new ones only from Lua |
| `ReplayDataSets` | 2 | values recorded by fixed names in the code; a graph's name changes |
| `Contacts` | 3 | read by nothing |

# Part 7. Not tried in a game (in `docs/game-tests.md`)

- **G220** A mod's new page shows in its section of Game Concepts, with its title and its text in paragraphs
  (`[NEWLINE][NEWLINE]`), at the end of the section, and the search finds it by its title, unless that title is also
  the name of something listed later (K3).
- **G221** A mod's page, and a game page moved by a change, written with `InsertBefore` a page and `InsertAfter` the
  page before it are listed just before that page (K10.4); a hand-made game page with only `InsertBefore` lands at the
  start of its section.
- **G222** A page placed before a page of another section stops the encyclopedia's other categories (K10.5): checked
  once, so the error's reach is known (5CAM refuses it either way).
- **G223** A changed `Cursors.CursorPath` pointing at a mod's own `.ani` file: is it loaded? (Part 5, Cursors.)
- **G224** A related-page row from a game page the tutorial's advisor names to a mod page: the button shows in the
  advisor window and opens the mod page with its advisor's picture (Part 3).
- **G225** A change to a game page (new words, new section): the encyclopedia shows the new words in the new
  section, and the game's own words are gone from the old one.
- **G226** A changed rank's name, quote and score show on the Ranking screen (Part 5).
- **G227** A rank set above the one before it is never given; with no rank at 0 a low score gets none (Part 5).
- **G228** A changed unit command (new name and help, a new key with Shift, the picture of another button, a higher place) shows so in the unit panel, and its new key does it (Part 5).
- **G229** A renamed replay graph shows its new name in the end-of-game replay's list of graphs (Part 5).

# Left out of 5CAM

## Cursors

Never offered (state 3). The screens pick a cursor by its row number or through a fixed interface mode, and its file
is loaded by the game's program; a new row is never asked for. A cursor file of one's own is art, open as game test
G223 (Part 5).

## Notifications

Never offered (state 3). The game sends each notification by a fixed hash of its name in the code (`enum
NotificationTypes`, `CvEnums.h` 582-592); the DLL keeps only the name, and `Welcomeness` and `Urgent` are read by
nothing. A new row is sent only by a Lua script (Part 5).

## Contacts

Never offered (state 3). Nothing reads it: neither the DLL nor any game script names the table or a `CONTACT_` type;
its rows are an ID and a Type (Part 5).
