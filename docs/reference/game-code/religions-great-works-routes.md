# How unmodified BNW reads Religions, GreatWorks (and its classes and slots), Routes and Processes (and their lists)

## Sources used (read this first)

- **DLL:** the game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer.
  File names below are in `CvGameCoreDLL_Expansion2/` unless marked otherwise; `CvEnums.h` is `CvGameCoreDLLUtil/include/CvEnums.h`, `CvWeightedVector.h` is `CvGameCoreDLLUtil/include/CvWeightedVector.h`. Line numbers are of that version.
- **Game UI and XML** (read only, from the installed game; the Brave New World copy under `Assets/DLC/Expansion2/` wins over `Assets/`): `UI/InGame/Popups/ChooseReligionPopup.lua`/`.xml`, `ReligionOverview.lua`, `GreatWorkPopup.lua`, `ChooseArchaeologyPopup.lua`, `CultureOverview.lua`, `ProductionPopup.lua`, `LeagueProjectPopup.lua`; `UI/InGame/CityView/CityView.lua`/`.xml`; `UI/InGame/InfoTooltipInclude.lua`, `CityBannerManager.lua`, `CityStateStatusHelper.lua`, `UnitFlagManager.lua`, `PlotMouseoverInclude.lua`, `WorldView/UnitPanel.lua`, `TechTree/TechButtonInclude.lua`; `UI/Civilopedia/CivilopediaScreen.lua`; `Gameplay/XML/Religions/Civ5Religions.xml`, `Gameplay/XML/GameInfo/CIV5GreatWorks_Expansion2.xml`, `Gameplay/XML/GameInfo/CIV5Processes.xml`; `Assets/Gameplay/XML/Misc/CIV5Routes.xml` (base copy).
- **Base rows:** `docs/reference/civ5db/` (`Religions.csv`, `Civilization_Religions.csv`, `GreatWorks.csv`, `GreatWorkClasses.csv`, `GreatWorkSlots.csv`, `GreatWorkArtifactClasses.csv`, `Unit_UniqueNames.csv`, `Buildings.csv`, `Building_ThemingBonuses.csv`, `Routes.csv`, `Route_Yields.csv`, `Route_TechMovementChanges.csv`, `Route_ResourceQuantityRequirements.csv`, `Improvement_RouteYieldChanges.csv`, `Processes.csv`, `Process_Flavors.csv`, `Process_ProductionYields.csv`, `LeagueProjects.csv`, `IconTextureAtlases.csv`, `IconFontMapping.csv`, `IconFontTextures.csv`, `Worlds.csv`, `Defines.csv`, `PostDefines.csv`).
- **Scope:** "Read" = traced in the code; nothing here was run in a game. Some decisions are made by the **game executable**, which is not in any source: above all, how the map draws a route and how a Great Work's sound is played. Where an answer lies there it says **exe, not in the sources read**. "Read, not tested" marks a consequence traced in the code, not seen in a game.

---

# Religions and Great Works

## The base rows (BNW, all DLC)

**Religions: 14 rows, IDs 0-13.** ID 0 is `RELIGION_PANTHEON`, pinned by an explicit `<ID>0</ID>` in `Civ5Religions.xml`; the 13 foundable religions follow (Buddhism, Christianity, Confucianism, Hinduism, Islam, Judaism, Shinto, Sikhism, Taoism, Tengriism, Zoroastrianism, Orthodoxy, Protestantism).

| Column | Base values |
|---|---|
| `Description` | `TXT_KEY_RELIGION_<X>` (Christianity's is `TXT_KEY_RELIGION_CATHOLICISM`) |
| `Civilopedia` | `TXT_KEY_RELIGION_<X>_PEDIA` (Christianity borrows `TXT_KEY_MEDIEVAL_SCENARIO_RELIGION_CHRISTIANITY_PEDIA`) |
| `EarliestFoundDate` | -1 on every row |
| `PortraitIndex` / `IconAtlas` | 0-13 of `RELIGION_ATLAS_WHITE` (a 5×3 sheet; the pantheon is 11) |
| `IconString` | `[ICON_RELIGION_<X>]`, a text-font icon defined in `IconFontMapping` (e.g. `ICON_RELIGION_BUDDHISM`, glyph 88 of `ICON_FONT_TEXTURE_DEFAULT`) |

**GreatWorks: 279 rows, IDs 1-279** (no ID 0; the BNW XML gives no IDs).

| Class (`GreatWorkClassType`) | Rows | `Image` | `Audio` | `Quote` | Reached through |
|---|---|---|---|---|---|
| `GREAT_WORK_ART` | 94 | its own painting, `GW_<name>.dds`, on every row | `AS2D_GREAT_ARTIST_ARTWORK` (one sound for all) | empty | 93 names of `UNIT_ARTIST`; the 94th is `GREAT_WORK_PARTHENON_FRIEZE`, given by `BUILDING_PARTHENON.FreeGreatWork` |
| `GREAT_WORK_LITERATURE` | 85 | `GreatWriter_Background.dds` (one background for all) | its own reading (`AS2D_GREAT_WRITER_<X>`) on 70; **empty on the 15 `ArchaeologyOnly` rows** | its own `TXT_KEY_GREAT_WORK_QUOTE_<X>` on all 85 | 70 names of `UNIT_WRITER`; 15 with `ArchaeologyOnly` = 1 (Rosetta, Dead Sea scrolls, …) found only by digging |
| `GREAT_WORK_MUSIC` | 70 | `GreatMusician_Background.dds` (one background for all) | its own piece (`AS2D_GREAT_MUSICIAN_<X>`) | empty | 70 names of `UNIT_MUSICIAN` |
| `GREAT_WORK_ARTIFACT` | 30 | empty | empty | empty | archaeology only: for each artifact class one or two rows per era `ERA_ANCIENT` … `ERA_RENAISSANCE` and one or two with **no era** (`…_OTHER_ERA_…`, used for every later era) |

`EraType` and `ArtifactClassType` are set only on the 30 artifacts. `ArchaeologyOnly` = 1 only on the 15 written artifacts.

- **GreatWorkClasses: 4 rows, IDs 1-4:** `GREAT_WORK_ART` and `GREAT_WORK_ARTIFACT` → slot `GREAT_WORK_SLOT_ART_ARTIFACT`, `GREAT_WORK_LITERATURE` → `GREAT_WORK_SLOT_LITERATURE`, `GREAT_WORK_MUSIC` → `GREAT_WORK_SLOT_MUSIC`.
- **GreatWorkSlots: 3 rows, IDs 1-3:** `GREAT_WORK_SLOT_ART_ARTIFACT`, `_LITERATURE`, `_MUSIC`, each with two tooltip keys (`SlotsToolTipText`, `EmptyToolTipText`) and two texture names (`FilledIcon`, `EmptyIcon`).
- **GreatWorkArtifactClasses: 6 rows, IDs 1-6, in this order:** `ARTIFACT_BATTLE_RANGED` 1, `ARTIFACT_BATTLE_MELEE` 2, `ARTIFACT_BARBARIAN_CAMP` 3, `ARTIFACT_ANCIENT_RUIN` 4, `ARTIFACT_RAZED_CITY` 5, `ARTIFACT_WRITING` 6; `Value` equals the ID on every row. **No GreatWorks row uses `ARTIFACT_WRITING`**: a written artifact is a literature row with `ArchaeologyOnly`.

**Every other table that touches these** (grep over all civ5db headers for `Religion`, `GreatWork`, `Artifact`, `Theming`):
- `Civilization_Religions` (43 data rows, one per playable civilization in the all-DLC export): the religion the computer founds if it can. 5CAM offers it (`src/core/schema/childTables/tweaks.ts`, `generate/civilization.ts`).
- `Unit_UniqueNames.GreatWorkType` (233 rows carry one: 93 artist, 70 writer, 70 musician names): the only way a Great Person makes a Great Work. 5CAM offers it on new units (`ability-and-improvement-lists.md`, Unit_UniqueNames).
- `Buildings.GreatWorkSlotType`, `GreatWorkCount`, `FreeGreatWork`, `GreatWorksTourismModifier`, `ThemingBonusHelp`; `Building_ThemingBonuses` (21 rows; `MustBeArt`, `MustBeArtifact`, `MustBeEqualArtArtifact`, eras, players); `Building_DomainFreeExperiencePerGreatWork`; `Policy_GreatWorkYieldChanges`; `Building_YieldChangesPerReligion` (counts religions, names none). All are offered by 5CAM (building and policy editors).
- **Beliefs do not name a religion.** No column of `Beliefs` or of any `Belief_*` table refers to `Religions` or to a Great Work; a belief is attached to whatever religion a player founds, in play. The only religion-wide numbers live elsewhere: `Worlds.MaxActiveReligions` (Duel 2 … Huge 7) and the `RELIGION_*` Defines.
- `PostDefines`: `ARTIFACT_RESOURCE` → `RESOURCE_ARTIFACTS`, `HIDDEN_ARTIFACT_RESOURCE` → `RESOURCE_HIDDEN_ARTIFACTS` (the dig-site resources). No PostDefines row names a religion or a Great Work.

---

## Part 1. Religions (ID, Type, Description, Civilopedia, EarliestFoundDate, PortraitIndex, IconAtlas, IconString)

### Loading
- `PrefetchCollection(GC.getReligionInfo(), "Religions")` (`CvDllDatabaseUtility.cpp` 363). `CvReligionEntry::CacheResults` (`CvReligionClasses.cpp` 36-45) reads only what `CvBaseInfo` reads (`ID`, `Type`, `Description`, `Civilopedia`, …; `CvInfos.cpp` 47-76) **plus `IconString`**. Nothing else.
- **No fixed count.** `getNumReligionInfos` is the row count (`CvGlobals.cpp` 3408-3411); every loop over religions runs to it. No array is sized by a constant (grep for `NUM_RELIGION`, `MAX_RELIGION`: none).
- **ID 0 must be the pantheon.** `enum ReligionTypes { NO_RELIGION = -1, RELIGION_PANTHEON = 0 }` (`CvEnums.h` 1321-1325), registered to Lua (`Lua/CvLuaEnums.cpp` 927). A pantheon is founded as religion 0 (`CvReligionClasses.cpp` 689) and 57 places in the DLL compare against it (`eReligion > RELIGION_PANTHEON` = "a real religion"). The UI finds it by name: `GameInfo.Religions("Type <> 'RELIGION_PANTHEON'")` (`ChooseReligionPopup.lua` 304, `CivilopediaScreen.lua` 1309), `GameInfo.Religions["RELIGION_PANTHEON"]` (`ReligionOverview.lua` 300, 549).
- **No other religion is named in code.** No `RELIGION_<name>` string in the DLL (only Defines named `RELIGION_…`) and none in the BNW UI Lua outside scenarios.
- Saves keep a founded religion's **ID** (`CvReligion` write, `CvReligionClasses.cpp` 170-186); mods are fixed per save, so this only matters for the ID rule above.

### How many are founded, and which
- The number of religions in a game is **`Worlds.MaxActiveReligions`**, not the row count: `GetNumReligionsStillToFound` = max − founded (`CvReligionClasses.cpp` 1531-1534), checked first by `CanFoundReligion` (897-900).
- **A human picks any unfounded religion** from the founding screen, which lists every row except the pantheon, sorted by the text key of its name, not its words (`Locale.Compare` on `Description`, `ChooseReligionPopup.lua` 324-326; 304-349), and may type a **custom name** (`CanFoundReligion` 930-933; `CvReligion::GetName` uses the custom name, else `Description`, 190-202).
- **A computer player with a valid preference** takes its civilization's `Civilization_Religions` religion if unfounded (`GetReligionToFound`, 616-628; `CvCivilizationInfo::GetReligion` returns the **first** row by ID, `CvInfos.cpp` 2151-2160), else the lowest-ID unfounded religion that no civilization in the game prefers (630-655), else the lowest-ID unfounded one (657-680).

#### Missing preference on a computer player

The June 2014 code shows a risk before the fallback above.

1. `CvInfos.cpp:2462` loads `Civilization_Religions` through `CvDatabaseUtility.cpp:145–178`. The array starts false and only matching religion IDs are set. Without a match, `CvCivilizationInfo::GetReligion` returns `NO_RELIGION` (`CvInfos.cpp:2148–2160`), equal to −1 (`CvGameCoreDLLUtil/include/CvEnums.h:1323`).
2. In `CvUnit::DoFoundReligion` (`CvUnit.cpp:6650–6680`), humans get the founding notification. Computer players call `GetReligionToFound`. Its `HasBeenFounded` check only compares IDs against founded religions (`CvReligionClasses.cpp:616–628,1875–1887`). With no matching ID, the next call is `getReligionInfo(-1)`.
3. `CvGlobals.cpp:3418–3423` asserts a nonnegative index and then indexes a vector. The caller checks the pointer only after that access. This can go out of bounds before the search for another religion starts.

5CAM warns on the final empty list. **Add to your mod → Create a civilization** starts with a capital and no preference. **Looks like** borrows artwork. Duplicating a civilization preserves its preference or its absence. **Computer player → Preferred religion** sets the row. On an existing civilization, choosing **No preference** removes the original row. An empty legacy choice stays empty, and the warning permits export.

The installed DLL (2026-11-10) does the same: `GetReligionToFound` (0x101afce0) looks up religion -1 at 0x101afe13, and the lookup (0x100e8770) reads just before the list with no check. What lies there decides: anything but 0, and -1 is the answer and no religion is founded. It first asks Lua, with a hook the source does not have (`GameEvents.GetReligionToFound`), so a script can name one. No crash was observed. To see which happens, compare otherwise identical mods with and without a preference in fresh games with religion enabled. Have the computer play the tested civilization and observe an actual founding attempt while a slot is available. A human founding a religion or a successful database load does not exercise the risky call.

### Columns
| Column | Read by | Effect | In 5CAM |
|---|---|---|---|
| `ID` | DLL (index); saves | 0 = pantheon (hard-coded) | not written |
| `Type` | type map; UI finds the pantheon by name | identity; named by `Civilization_Religions`; `RELIGION_PANTHEON` is fixed | not changed |
| `Description` | DLL (`GetName` when no custom name; World Congress choices, `CvVotingClasses.cpp` 75-86); UI everywhere (founding screen, overview, unit flags `UnitFlagManager.lua` 1722, Civilopedia title) | the religion's name | text only |
| `Civilopedia` | UI only: Civilopedia summary (`CivilopediaScreen.lua` 4950-4962) | text | text only |
| `EarliestFoundDate` | **never read**: no use in the DLL source, and grep over all of `Assets/` finds it only in the two `Civ5Religions.xml` table definitions | nothing | not offered |
| `PortraitIndex`, `IconAtlas` | UI only: city banner (`CityBannerManager.lua` 225-227), founding buttons (`ChooseReligionPopup.lua` 332), overview (`ReligionOverview.lua` 296) | the big icon | art |
| `IconString` | DLL: World Congress choice text (`CvVotingClasses.cpp` 84, 4809, 4878); UI: city religion tooltip (`InfoTooltipInclude.lua` 1223, 1265), city-state "spread your religion" quest icon (`CityStateStatusHelper.lua` 514), trade route pressure (`DeclareWarPopup.lua` 367) | the small icon inside text | art (a text-font glyph) |

**So the table has no gameplay column at all.** Everything a religion *does* comes from the beliefs its founder chooses in play, and the number founded comes from `Worlds`.

### Can a mod add a religion?
- **DLL and screens: yes, generically.** The founding screen and the Civilopedia list every row; the computer picks new rows through `Civilization_Religions` or after the base ones run out (above). The founding screen's row of buttons scrolls when there are more than 13 (`ChooseReligionPopup.lua` 345-349, `ChooseReligionPopup.xml` 40-46).
- **Art:**
  - The big icon (`PortraitIndex`/`IconAtlas`) comes from an imported image.
  - The small text icon (`IconString`) must name a glyph in a font-icon sheet (`IconFontMapping` → `IconFontTextures` → a font texture file).
  - If `IconString` is empty, the city-state quest line does `sIconText .. nil` (`CityStateStatusHelper.lua` 514): a **Lua error** in the city-state screen whenever a city-state asks for that religion (read, not tested). The city tooltip passes nil to `Locale.ConvertTextKey` (1232); effect not traced.
  - Another religion's glyph makes the two look the same in every tooltip.
- **In 5CAM:** a new religion can be made; see "Religions" under "What 5CAM offers, and what it leaves out".

### Changing the game's religions
Only text (name, Civilopedia) and art. There is nothing else to change.

---

### What a price in faith comes to

`CvCity::GetFaithPurchaseCost`, for a unit (`CvCity.cpp` 4523-4682) and a building (4716-4752), in whole numbers, each step cut
off: `FaithCost` × the era's `FaithCostMultiplier` (100 to the Medieval era, 150, 200, 300, 400, 500) × the speed's
`TrainPercent` or `ConstructPercent` (Marathon 300, Epic 150, Standard 100, Quick 67), then down to a multiple of
`GOLD_PURCHASE_VISIBLE_DIVISOR` (10). A purchase that costs less than 1 is refused (12312-12316, 12431-12432). So 1 to 9 is
0 on Standard and 10 to 14 on Quick until a later era; 15 is never 0 for a human player. Cheaper still: the policy
Mandate of Heaven (Missionaries, Inquisitors and buildings), the belief Holy Order (Missionaries and Inquisitors), and a computer player's difficulty (Deity 50).
Great People (`Special` = `SPECIALUNIT_PEOPLE`) have a price of their own and never read `FaithCost` (4538-4627). The rule
is `faithPriceRoundedAway` (`src/core/validate/roundedAwayRules.ts`).

## Part 2. How a Great Work exists in the game

### Not loaded, read live
**`GreatWorks`, `GreatWorkClasses` and `GreatWorkArtifactClasses` are never cached** in an info vector. There is no `PrefetchCollection` for them in `CvDllDatabaseUtility.cpp`. What the DLL knows:
- **Type → ID pairs** of every table with both columns, from the global type map built before any table is cached (`CvDllDatabaseUtility.cpp` 128-160; same as `city-states.md` Part 0). That is how `Unit_UniqueNames.GreatWorkType` (`CvUnitClasses.cpp` 351-368) and `Buildings.FreeGreatWork` / `GreatWorkSlotType` (`CvBuildingClasses.cpp` 438-442) become numbers.
- **Everything else by SQL on the live database, by ID**, each time it is needed:
  - class: `CultureHelpers::GetGreatWorkClass` (`CvCultureClasses.cpp` 5057-5078);
  - slot: `GetGreatWorkSlot`, works → classes → slots (5124-5147);
  - name: `GetGreatWorkName`, `Description` (5080-5100);
  - sound: `GetGreatWorkAudio` (5102-5122);
  - artifact pick: `GetArtifact` (4989-5055);
  - the hidden-writing pool: `CvGame.cpp` 11418.
- **Fixed names, looked up once at load** (`CvTypes::AcquireTypes`, `CvTypes.cpp` 87-161, called from `CvDllDatabaseUtility.cpp` 168): the six `ARTIFACT_*` and the three `GREAT_WORK_SLOT_*` names. A missing one writes "is used in the DLL but does not exist in the database" to `Gamecore.log`. The four class names are looked up by string wherever used (`GC.getInfoTypeForString("GREAT_WORK_ART")` etc.: `CvCultureClasses.cpp` 397-398, 944-945, 1959; `CvDllNetMessageHandler.cpp` 499-533).
- In a game, a created work is stored by its **ID** (`CvGreatWork` read/write, `CvCultureClasses.cpp` 45-96); a unit's pending work by its **Type** hash (`CvUnit.cpp` 17675-17690). Mods are fixed per save.

### Four ways a work enters play
1. **A Great Person's name.** `CvUnit::init` gives a new unit an unused name from `Unit_UniqueNames` and that name's work (`CvUnit.cpp` 405-426). `canCreateGreatWork` needs that work, a friendly city in or next to the unit's plot, and **an empty slot of the work's slot type somewhere in the empire** (5784-5842). `createGreatWork` puts it in the closest such slot and records **the player's current era** and the person's name as artist (5845-5911). This is generic: **any unit type** with a name that has a work can make it, and the slot comes from the *work's* class, not the unit's (`ability-and-improvement-lists.md` notes the rest: names run out, each name is used once per game).
2. **A building's `FreeGreatWork`.** Created in slot 0 of that building when it is built, with the building's name as artist (`CvCity.cpp` 5816-5823). No check that the building has a slot of the right type (read, not tested).
3. **Archaeology, ordinary artifact.** Dig sites (`ARTIFACT_RESOURCE`, `HIDDEN_ARTIFACT_RESOURCE`) get an artifact class and an era from history or at random (`CvGame.cpp` 11285-11480). The class is the fixed list `RUIN, RUIN, RAZED_CITY, CAMP, CAMP, MELEE, RANGED` for invented sites (11292-11302). When dug and taken as an artifact, `GetArtifact` picks **at random** one `GREAT_WORK_ARTIFACT` row with that artifact class and that era. Only if no row exists for that era does it take one with **no era** (`CvCultureClasses.cpp` 5005-5052). The artifact's recorded era is the dig site's (`DoArchaeologyChoice`, 1950-2000).
4. **Archaeology, written artifact.** At the moment archaeology starts, every `ArchaeologyOnly` row goes into a pool (`CvGame.cpp` 11413-11428). About 30% of sites are hidden (`PERCENT_SITES_HIDDEN`), and 30% of those (`PERCENT_HIDDEN_SITES_WRITING`) get a writing, at most one per pool entry. Each writing is drawn at random and removed from the pool (11478-11495), so a written artifact appears **at most once per game**. A typical Standard game makes roughly 5-8 dig sites per civilization (`MIN_/MAX_DIG_SITES_PER_MAJOR_CIV` 5/8), so only a handful of writings appear and new ones dilute the pool.

### What every work gives
- **Each work gives the same: `BASE_CULTURE_PER_GREAT_WORK` 2 culture and `BASE_TOURISM_PER_GREAT_WORK` 2 tourism**, plus the owner's `Policy_GreatWorkYieldChanges` (tooltip `CvGameCulture::GetGreatWorkTooltip` 163-204; city totals 4066, 4316). No column of `GreatWorks` changes a work's yield.
- The rest is **theming**: `Building_ThemingBonuses` compares art vs. artifact (by class name), era and player (`CultureHelpers::IsValidForThemingBonus`, 5300-5352). For a work made by a person or a building, the **era is the maker's current era**, not `GreatWorks.EraType`.
- And swapping: the AI's `DoSwapGreatWorks` (940-1035) and the swap net message (`CvDllNetMessageHandler.cpp` 488-540) sort works by the four fixed class names.

---

## Part 3. GreatWorks columns

### W1. ID
- **Read:** the number behind every live query and in saves. **Base 1-279, no 0.**
- **Kind:** let the database assign it.
- **Trap:** a work with ID 0 would still work (`NO_GREAT_WORK` is -1); there is no reason to write one.

### W2. Type
- **Read:** type map only (from `Unit_UniqueNames`, `Buildings.FreeGreatWork`); queries `SELECT Type from GreatWorks` when saving a unit (`CvUnit.cpp` 17679).
- **Hard-coded names:** none. No `GREAT_WORK_<name>` in the DLL or the BNW UI.
- **Trap:** `GreatWorks.Type` and `GreatWorkClasses.Type` share the `GREAT_WORK_` prefix and the one global type map. A work named `GREAT_WORK_ART` (or `_ARTIFACT`, `_LITERATURE`, `_MUSIC`) would collide with a class (effect not traced). 5CAM's generated, prefixed types avoid this. Names and the Parthenon point at the base rows.

### W3. Description
- **Read:** DLL (`GetGreatWorkName`) for the tooltip, notifications and swap messages (`CvCultureClasses.cpp` 178, 5378-5383; `CvUnit.cpp` 5896); UI: the caption of the Great Work popup (`GreatWorkPopup.lua` 129), the archaeology choice for a writing (`ChooseArchaeologyPopup.lua` 149).
- **Effect:** the work's name. `notnull` in the schema. Text only.

### W4. GreatWorkClassType
- **Read:** live joins (class, slot); UI: popup icon by class name (`GreatWorkPopup.lua` 9-13, 95), "is it an artifact" (`CityView.lua` 392, `CultureOverview.lua` 770).
- **Effect:** decides **which slot** the work needs (through `GreatWorkClasses.SlotType`), art vs. artifact for theming, and which swap list it is in.
- **Kind:** one of the four base classes.
- **Traps:**
  - Empty or misspelled: no class, no slot. `GetGreatWorkSlot` returns `NO_GREAT_WORK_SLOT`, so a person carrying it can never place it (`canCreateGreatWork` asks for slots of type -1).
  - `GREAT_WORK_ARTIFACT` on a work given to a person: it is placed like art, but the city screen gives it no popup (`CityView.lua` 392) and themes count it as an artifact. Artifacts belong to archaeology.

### W5. ArtifactClassType
- **Read:** only the archaeology queries (`CvCultureClasses.cpp` 5007-5017), inner-joined on `GreatWorkArtifactClasses.Type`.
- **Effect:** which kind of dig site yields this artifact: battle (ranged or melee), barbarian camp, ancient ruin, razed city.
- **Traps:**
  - Only rows of class `GREAT_WORK_ARTIFACT` are searched.
  - `ARTIFACT_WRITING` is never searched; writings come from the `ArchaeologyOnly` pool instead.
  - Misspelled or empty: never found (inner join).
  - On a non-artifact class: ignored.
- **Safe:** one of the five dig kinds, on an artifact.

### W6. EraType
- **Read:** only the archaeology queries.
- **Effect:**
  - On an artifact: the dig sites of that era pick among rows with this era. A row with **no era** is used only for an era that has **no row at all** for that artifact class.
  - Base: Ancient to Renaissance have their own rows; Industrial and later use the no-era (`OTHER_ERA`) rows.
  - **Adding one artifact with era Industrial for a class replaces the generic row for Industrial sites of that class** (read, not tested).
- **Traps:**
  - Ignored on every other class: a person's work takes the maker's era.
  - A misspelled era counts as "no era" in the pick (left outer join, 5007-5009) but not in the "does this era have rows" test (inner join, 5014-5016). So it silently becomes a generic row.

### W7. Image
- **Read:** UI only. `GreatWorkPopup.lua` 89-101 shows it full size (`SetTextureAndResize`). The popup opens when a person makes the work (`CvUnit.cpp` 5900-5908, single player; a notification in multiplayer) and when a filled slot of a **non-artifact** is clicked in the city screen (`CityView.lua` 392-401). The code's fallback to `GW_Starry_Night.dds` applies only to nil; the schema default is `""`, which is not nil, so an empty image loads a texture named "" (blank; read, not tested).
- **Effect:**
  - Art: the painting itself; every base painting has its own file.
  - Literature and music: one shared background per class.
  - Artifacts: none (no popup).
- **Rule:**
  - A new book or piece of music uses the shared background of its class: no art needed.
  - A new painting needs its own picture, which 5CAM imports.

### W8. Audio
- **Read:** `CvDllGame::GetGreatWorkAudio` (`CvDllGame.cpp` 565-580) hands the string to the **exe**, which plays it. When and how is **exe, not in the sources read**.
- **Base:**
  - Each piece of music has its own clip.
  - 70 books have a reading.
  - Paintings share one sound.
  - **The 15 written artifacts have none**, so an empty sound on a literature row is a case the base game already has.
- **In 5CAM:** a recording of your own can be given to a writing, a piece of music or a painting (`docs/media.md`). Without one:
  - Literature and music: empty, so silent (G49).
  - Art: the shared `AS2D_GREAT_ARTIST_ARTWORK`.

### W9. Quote
- **Read:** UI only, the popup's quote line (`GreatWorkPopup.lua` 162-167).
- **Effect:** for literature it is the text the player reads (a short excerpt). Base art and music rows have `""`, which shows an empty quote line (the code tests only for nil).
- **Kind:** a game-text key with a Language row. A writing needs one; elsewhere it is optional.

### W10. ArchaeologyOnly
- **Read:** `CvGame.cpp` 11418 (the hidden-writing pool, **any class**, though the archaeology screen and city slot treat it as writing); UI: the popup title becomes "Written artifact" instead of the artist (`GreatWorkPopup.lua` 124-128).
- **Effect:** the work can appear as a hidden dig-site writing, once per game. It does **not** stop a person from carrying it if a name points at it.
- **Traps:**
  - On a non-literature class: the dig is offered as a writing and placed through the writing branch of `DoArchaeologyChoice`. Mismatches were not traced. It belongs only on literature.
  - Given to a name as well, it could exist twice (the game never stops duplicates).

---

## Part 4. GreatWorkClasses (ID, Type, SlotType)

1. **Read:** live joins only (Part 2); `Type` by string in the DLL (four names, above) and in the UI (`GreatWorkPopup.lua` 9-13; `CityView.lua` 392; `CultureOverview.lua` 770).
2. **IDs 1-4**, no 0 (the XML gives no IDs).
3. **A new class:**
   - It would load, and its works would go to whatever slot `SlotType` names.
   - But the AI's swapping (`DoSwapGreatWorks`, `CvCultureClasses.cpp` 940-1035), the swap net message and the swap rules (393-470) know only the four names, and so do theming (`IsMustBeArt`/`IsMustBeArtifact`).
   - The popup has no icon for it.
   - Effect on play: partial and unpredictable (read, not tested).
4. **Changing `SlotType`**, e.g. music into the writing slots: the generic slot lookup follows it, but swapping and theming still assume art and artifacts share one slot.
5. **In 5CAM:** fixed by the game, not offered.

## Part 5. GreatWorkSlots (ID, Type, SlotsToolTipText, EmptyToolTipText, FilledIcon, EmptyIcon)

1. **Read:** `Type`/`ID` by `CvTypes` (three fixed names, `CvTypes.cpp` 128-161). Every slot rule in the DLL compares with those three: art and artifacts share one slot; music has no theming swap (`CvCultureClasses.cpp` 1095-1140, 1265); the AI moves works per slot (1033-1035); the city's culture overview counts per slot (4652-4676).
2. **UI:**
   - `FilledIcon`/`EmptyIcon` are the slot pictures in the city screen (`CityView.lua` 363-406) and culture overview (`CultureOverview.lua` 505-520). The overview's highlight icons are fixed per slot name (506-510).
   - `EmptyToolTipText` is the empty slot's tooltip (`CityView.lua` 405).
   - `GameInfo.GreatWorkSlots[...]` gives the building tooltip's slot line (`InfoTooltipInclude.lua` 278).
   - The archaeology screen asks by fixed name (`ChooseArchaeologyPopup.lua` 97-98).
3. **A new slot type:** no swap, no AI placement, no overview highlight; buildings of that slot would show it, and works whose class points there could fill it. **Not viable.** Changing the two text keys or two textures is text or art with no gameplay.
4. **In 5CAM:** no new kind; a change can give one of the three new words and button pictures. A building's slots are a pick of the three.

## Part 6. GreatWorkArtifactClasses (ID, Type, Value)

1. **Read:**
   - `Type`/`ID` by `CvTypes` (six fixed names, `CvTypes.cpp` 90-126).
   - The archaeology joins by `Type` and `ID`.
   - UI: the archaeology screen chooses its description text by the six names (`ChooseArchaeologyPopup.lua` 118-150).
   - **`Value` is never read**: the DLL selects only `Type, ID` (`CvTypes.cpp` 102) and joins on `Type`/`ID`; the UI uses `.ID` only.
2. **The ID order is a rule.** A plot keeps only its **most significant** record, and significance is the class ID: `AddArchaeologicalRecord` replaces the record only if `eType > m_eArtifactType` (`CvPlot.cpp` 10482-10510). So ranged battle (1) < melee battle (2) < barbarian camp (3) < ancient ruin (4) < razed city (5) < writing (6). `NO_GREAT_WORK_ARTIFACT_CLASS` is **0** (`CvEnums.h` 3188-3191), which is why the table starts at 1: a class at ID 0 would never be recorded.
3. **Who records what:** combat writes battle records (`CvUnitCombat.cpp` 2318-2345); the game's history and the random fill use the fixed list in Part 2. **No code would ever create a seventh class**, so a new row could only be reached by changing existing records.
4. **In 5CAM:** fixed by the game, not offered. New artifacts are new `GreatWorks` rows of an existing class (Part 3).

## Part 7. Related limits (Buildings)

- **City screen shows at most 4 Great Work slots per building.** `CityView.lua` hides `BuildingFilledGreatWorkSlot1..4` (354-357) and then fills `1..GreatWorkCount` (377-396); `CityView.xml` 201-204 and `CityView_small.xml` define only four. A building with a slot kind and **`GreatWorkCount` 5 or more** makes `controlTable["BuildingFilledGreatWorkSlot5"]` nil, and `:SetHide(false)` on it is a **Lua error** in the city screen's building list (read, not tested). The DLL itself has no limit (`CvCityBuildings::SetBuildingGreatWork`, `CvBuildingClasses.cpp` 2862-2895), and the culture overview loops without a cap (`CultureOverview.lua` 705, 761). Base maximum is 4 (the Louvre, and others). 5CAM's box takes at most 4.
- **The Culture Overview has tighter limits for nine buildings**: one slot
  picture each for the Amphitheater, Opera House, Broadcast Tower, Cathedral, Palace, National Epic, Heroic Epic and
  Royal Library, two for the Museum; more slots there are a nil error in every city. And a building with slots that is
  neither a world wonder, the Hermitage, Oxford University nor one of those nine is not listed in that tab at all. More
  under "More on religions and Great Works".
- `FreeGreatWork` is placed in slot 0 without checking the building's slot type or count (`CvCity.cpp` 5816-5823). Pair it with a building that has at least one slot of the work's type. What a work in a building with no slots does (counted, shown) was not traced.

---

# Routes and processes

## The base rows (BNW, all DLC)

**Routes: 2 rows.**

| ID | Type | Movement | FlatMovement | GoldMaintenance | Value | Industrial | AdvancedStartCost | PortraitIndex/IconAtlas | Civilopedia |
|---|---|---|---|---|---|---|---|---|---|
| 0 | ROUTE_ROAD | 30 | 30 | 1 | 1 | 0 | 12 | 40 / `TERRAIN_ATLAS` | `TXT_KEY_CIV5_IMPROVEMENTS_ROAD_TEXT` |
| 1 | ROUTE_RAILROAD | 20 | 6 | 2 | 2 | 1 | 18 | 41 / `TERRAIN_ATLAS` | `TXT_KEY_CIV5_IMPROVEMENTS_RAILROAD_TEXT` |

- **Route_Yields:** `ROUTE_ROAD, YIELD_FOOD, 0` and `ROUTE_RAILROAD, YIELD_FOOD, 0`. Two rows of **0**: no effect.
- **Route_TechMovementChanges:** one row, `ROUTE_ROAD, TECH_MACHINERY, -10`.
- **Route_ResourceQuantityRequirements:** empty (header only).
- `Improvement_RouteYieldChanges` (empty; read in `ability-and-improvement-lists.md`) and `Builds.RouteType` (`BUILD_ROAD`, `BUILD_RAILROAD`: the worker actions, their tech and time) also name routes. `PostDefines`: `INITIAL_CITY_ROUTE_TYPE` → `ROUTE_ROAD`. `HandicapInfos.RouteCostPercent`, `Policies.RouteGoldMaintenanceMod`, `UnitPromotions.EnemyRoute`, `Traits.MoveFriendlyWoodsAsRoad` change how routes work from other tables.
- `Defines`: `MOVE_DENOMINATOR` 60 (one move = 60), `INDUSTRIAL_ROUTE_PRODUCTION_MOD` 25.

**Processes: 5 rows, IDs 0-4.**

| ID | Type | TechPrereq | Process_ProductionYields | Process_Flavors | Icon | Strategy |
|---|---|---|---|---|---|---|
| 0 | PROCESS_WEALTH | TECH_GUILDS | GOLD 25 | DIPLOMACY 5, GOLD 5 | 8 / `CITIZEN_ATLAS` | its own key |
| 1 | PROCESS_RESEARCH | TECH_EDUCATION | SCIENCE 25 | SCIENCE 4, SPACESHIP 5, NUKE 1 | 7 / `CITIZEN_ATLAS` | its own key |
| 2 | PROCESS_WORLD_FAIR | — | — | DIPLOMACY 30, CULTURE 60 | 0 / `INTL_PROJECT_ATLAS_EXP2` | = its Help key |
| 3 | PROCESS_WORLD_GAMES | — | — | DIPLOMACY 30, HAPPINESS 50, CULTURE 40 | same | = Help |
| 4 | PROCESS_INTERNATIONAL_SPACE_STATION | — | — | DIPLOMACY 30, SCIENCE 50, GREAT_PEOPLE 40, WONDER 40 | same | = Help |

The last three are the World Congress projects' processes, named by `LeagueProjects.Process`.

---

## Part 8. Routes

### Loading
- `PrefetchCollection(GC.getRouteInfo(), "Routes")` (`CvDllDatabaseUtility.cpp` 327). `CvRouteInfo::CacheResults` (`CvInfos.cpp` 4198-4217) reads `GoldMaintenance`, `AdvancedStartCost`, `Value`, `Movement`, `FlatMovement`, `Industrial`. It loads the three lists:
  - `Route_Yields` by `SetYields`: inner join on `Yields`, default 0.
  - `Route_TechMovementChanges` and `Route_ResourceQuantityRequirements` by `PopulateArrayByValue`: inner join on `Technologies`/`Resources`, default 0 (`CvDatabaseUtility.cpp` 218-273).
  - As in every list loaded this way, a misspelled type is **dropped silently** and two rows for one key keep the **last** (insertion order).
- **The first two IDs are a hard-coded enum:** `enum RouteTypes { NO_ROUTE = -1, ROUTE_ROAD, ROUTE_RAILROAD, NUM_ROUTE_TYPES }` (`CvEnums.h` 1216-1224). Used by:
  - the **map drawing** (`CvPlot::updateLayout`, `CvPlot.cpp` 9734-9866: a `switch` on `ROUTE_ROAD`/`ROUTE_RAILROAD` picks the road or railroad art state, normal/pillaged/trade route/under construction, handed to the exe by `GameplayPlotStateChange`);
  - "forest and jungle count as roads" (Iroquois, `CvUnitMovement.cpp` 91-96, reads `ROUTE_ROAD`'s costs);
  - WorldBuilder maps (byte 0 = road, else railroad, `CvWorldBuilderMapLoader.cpp` 1203-1210);
  - the "Cape to Cairo" achievement and a Lua helper (`Lua/CvLuaGame.cpp` 2694, 2711).
- Every other route rule loops over the table (`GC.getNumRouteInfos()`).
- Saves keep route types through the hashed serialization helper (`CvInfosSerializationHelper.cpp` 250).

### How a route works in play
1. **Moving** (`CvUnitMovement::GetCostsForMove`, `CvUnitMovement.cpp` 74-104). If both tiles have a valid route (not pillaged; not enemy land unless the unit has `EnemyRoute`, `CvPlot.cpp` 3977-3988), and the step does not cross a river unless the team has bridge building:
   - route cost = the higher of the two tiles' `Movement` + the team's tech change for that route;
   - flat cost = the higher of the two tiles' `FlatMovement` × the unit's **base moves**;
   - the step costs `max(1, min(terrain cost, route cost, flat cost))` (140-155), in sixtieths of a move.
   - Base road: 30 = half a move, **2 tiles per move**; after Machinery 20, **3 tiles per move**.
   - Base railroad: route cost 20, flat cost 6 × moves. A 2-move unit pays 12 of its 120: **10 tiles a turn whatever its speed**.
   - A route can only make a step cheaper, never dearer (the `min`).
2. **Upkeep.** Each route tile **inside your borders** (not a city tile; not hills for a civ whose trait waives hill upkeep, `CvPlot.cpp` 10471-10479) adds `GoldMaintenance` to the player's base improvement upkeep (`setRouteType`, 6300-6375). A route **built outside borders** is paid by its builder (8743-8752). The total is × (100 + policy `RouteGoldMaintenanceMod`)% × handicap `RouteCostPercent`% (`CvTreasury::GetImprovementGoldMaintenance`, `CvTreasury.cpp` 785-798).
3. **Which route is "better".** `Value`:
   - A route cannot be built over one of equal or higher `Value` unless that one is pillaged (`CvPlot::canBuild`, `CvPlot.cpp` 2349-2370).
   - The player's **best route** is the highest `Value` they can build (`CvPlayer.cpp` 8540-8570). Every city tile automatically has the best route (`CvPlot::updateCityRoute`, 6436-6453; `INITIAL_CITY_ROUTE_TYPE` before any is known).
   - The AI connects cities with the best route (`CvBuilderTaskingAI.cpp` 526, 1272; `CvCityConnections.cpp` 220).
4. **Railroad bonus.** The game's "industrial route" is **the first row by ID with `Industrial` = 1** (`CvGame::DoUpdateIndustrialRoute`, `CvGame.cpp` 9963-9983). A city joined to the capital by **that exact route on every tile** (`RouteValid`, `CvAStar.cpp` 2366-2373) gets `INDUSTRIAL_ROUTE_PRODUCTION_MOD` (+25%) production (`CvCity.cpp` 1718-1735, 4940-4951). City connections for gold accept any route.
5. **Tile yields.** `Route_Yields` adds to the yield of **every tile carrying that route**, unpillaged (`CvPlot::calculateYield`, `CvPlot.cpp` 7322-7329), owned or not, worked or not. Because city tiles always carry the best route, **every city centre gets it too**. The worker's yield preview (`getYieldWithBuild`, 9940-10050) does **not** include it. The tile's yield numbers and icons do (`CvPlot::calculateYield` feeds `getYield`, `CvPlot.cpp` 7249-7329, 7532; `PlotMouseoverInclude.lua` 440-470), but nothing says where the extra comes from.
6. **Tech speed-ups.** When a team learns a tech, each route's `Route_TechMovementChanges` value is added to the team's change for that route (`CvTeam.cpp` 6071-6074). It stacks over techs and adds to `Movement` only, not to `FlatMovement`. The tech tree shows a "faster movement on <route>" button (`TechButtonInclude.lua` 171-183).
7. **Resources.** `Route_ResourceQuantityRequirements`:
   - Reserves the resource while a worker builds (`CvUnitMission.cpp` 195-215).
   - Releases it when the build ends (290-305; `CvUnit.cpp` 8565-8590).
   - Uses it for every finished route tile inside your borders (`setRouteType`, `CvPlot.cpp` 6318-6326, 6365-6372).
   - **Nothing refuses the build for lack of the resource**: `CvUnit::canBuild` (8401-) and `CvPlayer::canBuild` have no resource test. A player can go into deficit (read, not tested).
8. **Advanced Start.** `AdvancedStartCost` is the price of a route tile in the Advanced Start game option, scaled by game speed; a negative value forbids it (`CvPlayer.cpp` 20395-20420).

### Columns
| Column | Read by | Effect in play | In 5CAM |
|---|---|---|---|
| `ID` | enum, map drawing | 0 = road, 1 = railroad | not offered |
| `Type` | type map; `Builds.RouteType`, `PostDefines` | identity | not changed |
| `Description` | UI: tile hover (`PlotMouseoverInclude.lua` 267-279), worker buttons (`UnitPanel.lua` 983-987), tech tree, Civilopedia | name | text |
| `Civilopedia` | UI: Civilopedia article (`CivilopediaScreen.lua` 4910-4911) | text | text |
| `PortraitIndex`, `IconAtlas` | UI: Civilopedia only (`CivilopediaScreen.lua` 1283, 4875) | art | art |
| `Movement` | movement | cost per tile, 60 = one move | offered |
| `FlatMovement` | movement | most a tile costs, per move the unit has | offered |
| `GoldMaintenance` | upkeep | gold per route tile per turn | offered |
| `Value` | build-over rule, best route | ranking | not offered (swapping makes railroads unbuildable over roads and cities carry the wrong route) |
| `Industrial` | railroad bonus | first flagged row only | not offered (road first by ID would take the bonus from the railroad) |
| `AdvancedStartCost` | Advanced Start only | price | offered |

### Traps when changing the road or railroad
- **`Movement` + all tech changes must stay above 0.** At 0 or below, the `max(1, …)` makes a step cost 1/60 of a move: about **60 tiles per move** (read, not tested). Base road reaches 20 after Machinery; a mod setting road `Movement` 10 with Machinery's -10 hits 0. A team learns technologies in any order, so the lowest a tile can cost is `Movement` plus the *negative* `Route_TechMovementChanges` rows (a positive row learned last does not save the moment before it). The game clamps a step at `max(1, …)` (`CvUnitMovement.cpp` 153), so a cost of 0 and of 1 play the same. 5CAM warns when the lowest cost reaches 1 or less, over this mod's rows (it cannot see other mods'), naming the speed after each cutting technology; its box takes 1 to 30 tiles per move (a cost of 2 or more).
- **A road as fast as the railroad.** `Movement` alone does not tell: after Machinery the road costs 20, the same as the railroad's `Movement` 20; the railroad is faster through its `FlatMovement` (6 × moves = 12 for a unit with 2 moves). 5CAM compares the cost of a tile for a unit with 2 moves, every technology known: `max(1, min(Movement + all changes, FlatMovement × 2))` (game: road 20, railroad 12).
- **`Movement` at 60 or more does nothing** on open ground (the terrain cost of 60 wins), and `FlatMovement` × moves ≥ 60 × moves does nothing either.
- **`FlatMovement` is per move of the unit**, so it equalises fast and slow units (railroad: 10 tiles a turn for everyone).
- Upkeep is paid only inside borders and for routes you built outside; city tiles are free. A road inside another civilization's land is paid by that owner; only a road on land no one owns is paid by its builder (`CvPlot.cpp` 6347-6375, 8743-8752).
- No setup screen of Brave New World offers Advanced Start (no GameOptions row), so `AdvancedStartCost` matters only to a scenario or mod that grants the points.
- `Route_Yields` also lands on every city centre; the tile's yield shows it, but nothing says where it comes from and the worker's build preview leaves it out.

### Can a mod add a route?
- **The DLL treats a third row generically** (movement, upkeep, `Value` ranking, yields, resources, `Industrial`), and saves are hashed.
- **But it cannot be drawn:** for a route that is neither `ROUTE_ROAD` nor `ROUTE_RAILROAD`, `CvPlot.cpp` 9780-9866 leaves the art state at `NUM_ROAD_RR_TYPES` and hands the exe a route number it has no art for. What the exe draws then is **exe, not in the sources read**; most likely nothing.
- It also needs its own `Builds` row with a button icon and its own Civilopedia icon.
- **In 5CAM:** changeable but not creatable, as a third route is not known to work on the map (G150).

---

## Part 9. Processes

### Loading
- `PrefetchCollection(GC.getProcessInfo(), "Processes")` (`CvDllDatabaseUtility.cpp` 314). `CvProcessInfo::CacheResults` (`CvInfos.cpp` 6050-6064) reads `TechPrereq` (type map, optional), `Process_ProductionYields` (`SetYields`, default 0) and `Process_Flavors` (`SetFlavors`, **default 0**, unlike city-state flavors). Same inner-join rules as above.
- **No fixed names, no fixed IDs.** `enum ProcessTypes { NO_PROCESS = -1 }` only (`CvEnums.h` 1452-1455); no `PROCESS_<name>` string in the DLL or the BNW UI. `SAFE_ESTIMATE_NUM_PROCESSES 4` (`CvProcessProductionAI.h` 13) is a starting reserve: the base game already has 5 rows. Saves store processes by type hash (`CvProcessProductionAI.cpp` 66-80; city order queue `CvCity.cpp` 13775).

### How a process works in play
1. **Can a city choose it?** `CvPlayer::canMaintain` (`CvPlayer.cpp` 7446-7490):
   - the row exists;
   - the team has `TechPrereq`, and **an empty `TechPrereq` counts as known** (`CvTeamTechs::HasTech(NO_TECH)` returns true, `CvTechClasses.cpp` 1833-1838), so a process with no tech is available from turn one;
   - if a `LeagueProjects` row names the process, the player must be able to contribute to that project now;
   - Lua `PlayerCanMaintain`, then `CityCanMaintain` (`CvCity.cpp` 2709-2740).
2. **While chosen** (`processProcess`, `CvCity.cpp` 6190-6205), the city's production-to-yield modifiers rise by the process's `Process_ProductionYields`. Each turn the city's **yield rate** of that yield gains production × value % (`CvCity::getYieldRateTimes100`, 9346-9351; base 25%). League processes also give their production to the project (`doProcess`, 13080-13099). The production itself builds nothing.
3. **Which yields actually arrive** (read, not tested):
   - **Gold, Science, Food:** yes. Treasury, science and growth use `getYieldRateTimes100` (`CvTreasury.cpp` 198, `CvPlayer.cpp` 16612, `CvCity.cpp` 6578-6582).
   - **Culture and Faith: no.** A city's culture and faith are summed from buildings, policies, specialists, Great Works, terrain, traits and religion (`GetBaseJONSCulturePerTurn` 7525-7540, `GetFaithPerTurn` 7635-7661) and never from the yield rate. Only the AI's "how valuable is this city" estimate would see it (`CvMilitaryAI.cpp` 1370-1371).
   - **Production: crash.** `getYieldRateTimes100(YIELD_PRODUCTION)` would compute its own process share by calling itself (9350), **endless recursion** in the release DLL (only an assert guards it, 9348).
4. **AI.**
   - A city considers processes only if it is not a puppet (Venice excepted) and not a city-state, and its production passes a threshold (`CvCityStrategyAI.cpp` 1000-1027): `iModifiedYield >= 8`, where `iModifiedYield` is the base production rate **× 100** (1005-1009: `getBaseYieldRate(YIELD_PRODUCTION) * 100`, plus per-population hundredths, times the modifier ÷ 100), so it means 0.08 production: in effect **any city that makes production**.
   - Each process weighs the sum of its `Process_Flavors` × the city's flavor weights (`CvProcessProductionAI::AddFlavorWeights` 82-98, called at `CvCityStrategyAI.cpp` 390).
   - The city then picks among the top choices (1036-1040). By `CvWeightedVector.h` 222-260, an option of weight 0 is never taken while any other has weight. **A process with no `Process_Flavors` is never chosen by the computer.**
   - Base behaviour, nothing a mod changes: the `CITY_BUILDABLE_PROCESS` case has **no `break`** and falls into `CommitToBuildingUnitForOperation` (`CvCityStrategyAI.cpp` 1080-1088).
5. **Screens.**
   - The production list shows **every** process the city can maintain, under "Other", with its icon at size 45 (`ProductionPopup.lua` 720-734, 1322-1340).
   - The tooltip is the upper-cased `Description` + `Help` + the league project's details (`InfoTooltipInclude.lua` 389-421).
   - City banner and city screen show the name (`CityBannerManager.lua` 481, `CityView.lua` 1008).
   - The tech tree shows a button under `TechPrereq` (`TechButtonInclude.lua` 157-163), if the tech has a free button.
   - **There is no Civilopedia article** for processes. **`Strategy` is never shown**: `CvBaseInfo` stores it (`CvInfos.cpp` 53) and no UI file that reads `Processes` uses it.

### Columns
| Column | Read by | Effect | In 5CAM |
|---|---|---|---|
| `ID` | index | none fixed | the database numbers it |
| `Type` | type map; `LeagueProjects.Process` | identity | not changed on base rows |
| `Description` | DLL (order name, `CvCity.cpp` 3852-3858), UI | name in the production list | text |
| `Help` | UI tooltip | what it does, in words | text |
| `Strategy` | stored, **never shown** | nothing | not offered |
| `TechPrereq` | `canMaintain` | when it becomes available (empty = from turn one) | offered |
| `PortraitIndex`, `IconAtlas` | production list, tech tree | icon | an imported icon, or a base process's |
| `Process_ProductionYields` | `processProcess` | % of production turned into the yield | offered: Gold, Science, Food only |
| `Process_Flavors` | AI | how much computer players want it (none: the AI never uses it) | offered |

### Can a mod add a process?
**Yes, as far as the code shows** (read, not tested). DLL and screens are generic, no names or IDs are fixed, saves are hashed. A new process needs:
- a generated `Type`;
- a name and `Help` text;
- a `TechPrereq`;
- one to three `Process_ProductionYields` rows among Gold, Science and Food;
- at least one `Process_Flavors` row;
- an icon.

---

## Summary table

| Table | Read by the DLL | Effect in play | Main trap | In 5CAM |
|---|---|---|---|---|
| Religions | yes (identity, `IconString`) | none of its own: names and icons | ID 0 = pantheon; empty `IconString` → Lua error; `EarliestFoundDate` never read | new ones |
| GreatWorks | live SQL by ID | which slot, which dig, the popup | class names, artifact era fallback, art needs its own picture | new ones |
| GreatWorkClasses | live joins, 4 names hard-coded | slot of each class | new class or changed slot breaks swaps and themes | not offered |
| GreatWorkSlots | 3 names hard-coded (`CvTypes`) | slot rules | new slot: no swaps, no AI | changes to the three (words, pictures) |
| GreatWorkArtifactClasses | 6 names hard-coded; **ID order = significance** | which dig site | `Value` never read; 0 = none | not offered |
| Routes | yes; IDs 0/1 hard-coded for map art | movement, upkeep, rail bonus | total movement ≤ 0 → near-free moves; a third route is not drawn | changes to the two |
| Route_Yields | yes | yield on every tile with the route, city centres too | unexplained on screens; the build preview leaves it out | list on a change to road/railroad |
| Route_TechMovementChanges | yes | team-wide speed-up per tech | sum must keep movement > 0 | same |
| Route_ResourceQuantityRequirements | yes | resource used per route tile | no build check: deficit possible | same, with that warning |
| Processes | yes; nothing fixed | production → yield | `YIELD_PRODUCTION` = crash; culture/faith do nothing; no tech = from turn one | new ones and changes |
| Process_ProductionYields | yes | % of production as yield | as above | list on a process |
| Process_Flavors | yes (AI) | AI wish | none = AI never picks it | list on a process |

---

## Easy to miss
- `GreatWorks`, `GreatWorkClasses` and `GreatWorkArtifactClasses` are **never cached**; the DLL queries them live by ID every time.
- **Every Great Work gives the same 2 culture and 2 tourism.** A work's row changes only where it goes, how it is found, and what the popup shows.
- A person's Great Work takes the maker's **current era**; `GreatWorks.EraType` only matters for artifacts.
- `GreatWorkArtifactClasses.Value` is never read; the **ID** is the significance order on a dig site, and the table starts at 1 because 0 means "none".
- One new artifact with an era of Industrial or later **replaces** the generic "other era" artifact of its kind for that era.
- A written artifact appears at most once per game, and only a handful appear at all.
- `Religions.EarliestFoundDate` is read by nothing, and the table has no gameplay column at all. An empty `IconString` breaks the city-state screen.
- A process with no technology is available from turn one; one with no flavors is never picked by the computer; one that converts into culture or faith gives nothing; one that converts into production would recurse forever.
- `Route_Yields` reaches every city centre; the tile's yield includes it but no screen says where it comes from.
- Route movement can be lowered into "nearly free" moves by stacking tech changes.
- Route resource requirements never block the build.
- The city screen can show only 4 Great Work slots per building (5+ = Lua error).
- (In the base game) The AI's process choice falls through into "commit to a unit for an operation".

---

# What 5CAM offers, and what it leaves out

## Left out: routes and processes

The parts of these tables a mod could not use, each with the code that shows it.

- **A new route.** Not offered: the map draws only `ROUTE_ROAD` and `ROUTE_RAILROAD` (`CvPlot::updateLayout`, `CvPlot.cpp` 9734-9866; Part 8, "Can a mod add a route?"). Game test G150 asks whether a third is drawn at all.
- **`Routes.Value`.** Which route is better: a route cannot be built over one of equal or higher `Value` unless pillaged (`CvPlot::canBuild`, `CvPlot.cpp` 2361-2368), and every city tile carries its owner's best (`CvPlot::updateCityRoute`, 6436-6453). Swapping the two would make railroads unbuildable over roads and give cities the road.
- **`Routes.Industrial`.** The railroad's production bonus goes to the first route with it (`CvGame::DoUpdateIndustrialRoute`, `CvGame.cpp` 9963-9983): set on the road, the road would take the bonus.
- **`Routes.ID`, `Type`, `Civilopedia`, `PortraitIndex`, `IconAtlas`.** Identity (the IDs are the enum the map art reads), an encyclopedia text key and art.
- **`Processes.Strategy`.** Stored (`CvBaseInfo`) and shown by no screen that reads processes; a new city focus writes it from its help text.
- **`Processes.ID`, `Type`.** Identity; the database numbers a new row.
- **Production, Culture and Faith in `Process_ProductionYields`.** Production loops for ever (`CvCity::getYieldRateTimes100`, `CvCity.cpp` 9344-9351: the process share of production asks for the production rate again, guarded only by an assert): refused. Culture and Faith never arrive (`GetBaseJONSCulturePerTurn` 7525-7540, `GetFaithPerTurn` 7635-7661 sum other things): not offered, and a hand-made row warns.
- **The three World Congress processes** (`PROCESS_WORLD_FAIR`, `PROCESS_WORLD_GAMES`, `PROCESS_INTERNATIONAL_SPACE_STATION`). They belong to their league projects (`LeagueProjects.Process`; `CvPlayer::canMaintain` 7458-7468 asks the project): neither changed nor used as a base. City-states never choose a process (`CvCityStrategyAI.cpp` 1004).

## More on routes and processes

Where each point stands in the code: the route loading (`CvInfos.cpp` 4198-4217), the movement formula and its `max(1, …)` (`CvUnitMovement.cpp` 74-104, 140-155), tech changes added to `Movement` only (`CvTeam.cpp` 6071-6074), upkeep inside borders and none on hills for the Inca's trait (`CvPlot::MustPayMaintenanceHere`, 10470-10478; `TRAIT_GREAT_ANDEAN_ROAD` is the one trait with `NoHillsImprovementMaintenance`), policy and difficulty modifiers (`CvTreasury.cpp` 785-798), the Advanced Start price and a negative one forbidding it (`CvPlayer.cpp` 20393-20425), route yields on every unpillaged tile (`CvPlot.cpp` 7322-7329), the Iroquois' forests reading the road's own `Movement` and `FlatMovement` (`CvUnitMovement.cpp` 91-96, `TRAIT_IGNORE_TERRAIN_IN_FOREST`); the process loading (`CvInfos.cpp` 6050-6064), `canMaintain` (`CvPlayer.cpp` 7446-7490), `HasTech(NO_TECH)` true (`CvTechClasses.cpp` 1833-1838), `processProcess` (`CvCity.cpp` 6190-6205), the production loop and the yields that arrive (above), the AI's flavor weights (`CvProcessProductionAI.cpp` 82-98). The production list draws a process's icon at 45 and the production portrait at 128 (`ProductionPopup.lua` 721-728, 851): the standard icon sizes 5CAM makes cover both.

The game tests are G140 to G150 in `docs/game-tests.md`.

## Religions

**Offered.** A religion row holds only a name, an encyclopedia text and
two icons (Part 1, Columns): what a religion does comes from the beliefs its founder picks in play, and how many are
founded comes from the map size (`Worlds.MaxActiveReligions`, Duel 2 to Huge 7; `CvReligionClasses.cpp` 1531-1534),
which a new row does not raise. The small icon in text has a way round: the game's
general symbol `[ICON_RELIGION]` (`IconFontMapping`, glyph 102 of `ICON_FONT_TEXTURE_DEFAULT`) as `IconString` keeps the
city-state screen's "spread your religion" line (`CityStateStatusHelper.lua` 514) from concatenating nil. So 5CAM makes
a new religion: written fresh in XML, numbered after the game's fourteen (the pantheon keeps ID 0), its name and
Civilopedia text, a white symbol made from an imported picture at the game's `RELIGION_ATLAS_WHITE` sizes (16 to 128),
and `[ICON_RELIGION]` until you give it a small icon of its own (Maps and media, “Small icon in text”). `EarliestFoundDate` is never read and is not
offered. `Civilization_Religions`' picker lists this mod's religions. The game's own religions cannot be changed in 5CAM: they hold only words and art. Game tests G55, G56.

## GreatWorkClasses

The four kinds of Great Work (art, artifact, writing, music) are named in the game's code: the AI's swapping
(`DoSwapGreatWorks`, `CvCultureClasses.cpp` 940-1035), the swap message (`CvDllNetMessageHandler.cpp` 488-540), the
swap rules (393-470), themes (`IsMustBeArt`, `IsMustBeArtifact`) and the screens (`GreatWorkPopup.lua` 9-13,
`CityView.lua` 392, `CultureOverview.lua` 770) know only these four by name (Part 4). A new class would load but break
all of them, and a changed `SlotType` (music into writing slots) breaks swapping and themes, which assume art and
artifacts share one slot. A new Great Work is one of the four kinds, chosen under "What kind".

## GreatWorkSlots

The three kinds of slot are named in the game's code (`CvTypes.cpp` 128-161), and every slot rule compares with
them: art and artifacts share one, music has no theming swap, the AI moves works per slot, the culture overview counts
per slot (Part 5). A new slot kind would get no swaps, no AI placement and no overview highlight. The other columns
are two tooltip keys and two pictures, with no gameplay; a change can set those. A building's slots are a pick of these three in the building
editor and in a change to a game building.

## GreatWorkArtifactClasses

The six kinds of dig site are named in the game's code (`CvTypes.cpp` 90-126) and recorded only by fixed code
(combat, cleared camps, a new map's invented sites; Part 6): no code would ever give a seventh kind to a dig site.
Their ID order decides which event a dig site remembers (`CvPlot::AddArchaeologicalRecord`, `CvPlot.cpp`
10482-10510), and `Value` is never read. A new artifact is a new Great Work of kind "Artifact", dug up at one of the
five kinds of site the game looks for (the sixth, writing, is a writing found only by archaeologists).

---

# More on religions and Great Works

Read in the DLL source and the installed game; nothing was run in a game.

- **The artifact pick** (`CultureHelpers::GetArtifact`, `CvCultureClasses.cpp` 4989-5055): an
  era-specific row is used when one exists (inner join on `Eras`), else a row whose era is NULL or unknown (left outer
  join, `Eras.ID is ?` bound to NULL). The written-find pool is `SELECT ID from GreatWorks WHERE ArchaeologyOnly = '1'`
  (`CvGame.cpp` 11418): any class. The name draw (`CvUnit::init`, `CvUnit.cpp` 404-426): a random starting name, then
  the first not yet born, only while fewer units of that type were made than it has names. A building's free work
  (`CvCity.cpp` 5816-5823) goes in slot 0 with no check of its kind. The 30 base artifacts: one per class and era from
  the Ancient to the Renaissance era plus one with no era, two each for melee battles.
- **Which eras dig sites have.** A tile records
  a battle, a cleared camp or a razed city only while archaeology has not been triggered
  (`CvPlot::AddArchaeologicalRecord`, `CvPlot.cpp` 10485 and 10501, `!IsArchaeologyTriggered()`), and the first team
  to learn Archaeology (an Industrial technology) triggers it (`CvTeam.cpp` 5978). The sites a new map invents take an
  era before the highest any player has then (`CvGame.cpp` 11327-11334, `i < eHighestEra`). So Industrial dig sites
  are rare. An artifact can have **no era** too, as the game's six "other era" artifacts do (`GetArtifact` uses them
  for an era with no row of its own).
- **Later dig sites** exist in some games. `CvGame::CheckGenerateArchaeology`
  (`CvGame.cpp` 783-806) triggers the sites as soon as any team holds a technology with `TriggersArchaeologicalSites`,
  which also runs when a game starts (4885): a game started in a later era invents its sites with eras before the
  highest one then (11330-11334), so a Modern start has Industrial and earlier sites, and so on; and a team reaches a
  later era through the era rules of `CvTeam.cpp` 5336-5370 whatever technology a mod moves the trigger to. So 5CAM
  offers every era, marks the later ones "only in some games", and warns on one after the latest technology that
  reveals dig sites in this mod (Archaeology by default), naming that technology. A no-era artifact of a kind for which
  this mod also makes an Industrial or later artifact is warned: that era then gives only the latter
  (`CvCultureClasses.cpp` 4989-5055).
- **Invented sites:** ancient ruins and barbarian camps are invented equally often (two
  entries each in the list of seven, `CvGame.cpp` 11294-11302); camps also come from cleared barbarian camps.
- **The Culture Overview's "Your Great Works" tab** (`CultureOverview.lua` 565-656, its XML) draws a
  fixed number of slot pictures for nine buildings: by class (the civilization's own unique building of the class
  included) the Amphitheater, Opera House, Broadcast Tower, Cathedral, Palace, National Epic and Heroic Epic 1 each and
  the Museum 2, and the Royal Library by Type 1. It fills one picture per slot (894, 943), so more slots than pictures
  stop the tab with a nil error in every city: 5CAM refuses that (rule `building.overviewSlots`). World wonders with
  slots, the Hermitage and Oxford University are listed apart with all their slots (642-656); any other building with
  slots (a new national wonder, an ordinary building) is not listed there at all, though works go into it and the city
  screen shows them: 5CAM warns.
- **A name carrying an artifact** does not break the game (the slot follows the work); what
  the Great Person's popup shows for it is not in the code read. 5CAM warns, and its picker never offers artifacts.
- **Paintings.** Most of
  the game's are packed in `Resource/DX9/Expansion2UITextures.fpk`: 79 of them, 78 DXT1 and 1 DXT5
  (`gw_saint_george`), no smaller copies, every width and height a multiple of 4, 67 of them 576 high, the widest 976.
  The 19 loose `DLC/Expansion2/UI/Art/Civilopedia/GW_*.dds` (uncompressed, one level, mostly 575 high
  with odd widths) are the exceptions. The popup shows the picture at its own size (`SetTextureAndResize`,
  GreatWorkPopup.lua 101) in a 957 by 563 area (GreatWorkPopup.xml 15). 5CAM writes an imported PNG 576 high, its shape
  kept, at most 976 wide, both sides multiples of 4, made straight at that size (no bars), as
  `Art/GreatWork_<name>.dds`, with the one sound every game painting has (`AS2D_GREAT_ARTIST_ARTWORK`) unless it has a
  recording. It is compressed as the project's Pictures setting says. How it looks in the game is game test G54.
- **Writings:** 70 of the game's 85 have their own reading. Only the 15 written finds have none.
- **What leaves each kind of dig site** (Part 2, way 3): a ranged attack on a unit by a unit or a city
  (`CvUnitCombat.cpp` 2310-2330), melee between units, not against a city (2333-2345), a cleared barbarian camp
  (`CvBarbarians::DoBarbCampCleared`, `CvBarbarians.cpp` 55-60), and a new map's invented sites (`CvGame.cpp`
  11292-11302).
