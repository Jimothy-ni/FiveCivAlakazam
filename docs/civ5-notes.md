# Facts about the game's database

For people who change 5CAM's code or write mods by hand: how Civilization V's tables behave, and why 5CAM writes what it
does. Table facts come from the all-DLC export in [reference/civ5db](reference/civ5db/README.md). Facts about what the game
does with a table come from the game code Firaxis released, named by file and line; more of those are in
[reference/game-code](reference/game-code/README.md). What nobody has seen in a running game yet is listed in
[game-tests.md](game-tests.md).

## How a mod is put together

A mod is a folder in the game's `MODS` folder:

| System | The game's folder, which holds `MODS` |
| --- | --- |
| Windows | `Documents/My Games/Sid Meier's Civilization 5/` |
| Linux | `~/.local/share/Aspyr/Sid Meier's Civilization 5/` |

It holds:

- **`<Name>.modinfo`**, an XML manifest: the mod's id and version, its properties, a `<Files>` list with uppercase MD5
  checksums (`import="1"` puts a file in the game's own file system, which art needs), and `<Actions>` whose
  `OnModActivated/UpdateDatabase` entries run in the listed order against the game's database.
- **Database files**: XML in the `<GameData>` form, or SQL. The database is SQLite. Texts are written to
  `Language_en_US` and its sister tables, and the game keeps them in a database of their own.
- **Art files** (DDS), which must be imported.

A `.civ5mod` file is a 7z archive of such a folder under another name.

### One bad row can lose the whole file

A row the database refuses can cost everything else in its file. A column the table does not have is refused when the
statement is compiled, so guarding it with `EXISTS (SELECT …)` does not help. That is why 5CAM checks every column against
the real schema (`DB_TABLE_COLUMNS`) and writes a file per item: a failure stays small and easy to find.

## Why 5CAM writes what it does

| What it does | Why |
| --- | --- |
| New units, buildings and the like are cloned with SQL from the game's own row | The copy has whatever values the player's game holds, after patches, expansions and other mods |
| The clone goes through a temporary table | No need to name every column, and the integer `ID` can be raised |
| A civilization borrows its 3D art from one of the game's | 5CAM makes no 3D art, and the game's own is on every player's computer that has the pack it comes with |
| XML files run before SQL files | The SQL refers to rows the XML creates |
| Icons are uncompressed A8R8G8B8 DDS; big pictures are DXT1, or DXT5 with transparency | The game's own files are the same (`src/core/art/artFormat.ts`) |
| One icon in each atlas | No offsets to get wrong |
| New eras come after `ERA_FUTURE` | The game indexes eras by row order; moving one breaks what counts by era, and saved games |
| A change to the game is an `UPDATE` of its row | It needs no copy of the game's values, and does nothing where the row is absent |

### Icon sizes the game registers

| Kind | Sizes |
| --- | --- |
| Colour icons | 256, 128, 80, 64, 45, 32 |
| Technologies | 256, 214, 128, 80, 64, 45 |
| Units | 256, 128, 80, 64, 45 |
| Leaders | 256, 128, 64 |
| Civilization symbols | 128, 64, 48, 32, 24, 16 |
| Unit flags | 32 |

5CAM makes these and a few more (`ATLAS_SIZES`).

## Counts and odd names

- 81 technologies, 214 promotions, 140 buildings, 148 units (141 a player can get), 43 playable civilizations.
- Some names are not what you would guess: the Atomic era is `ERA_POSTMODERN`, Penicillin is `TECH_PENICILIN`, Plastics
  is `TECH_PLASTIC`, the Research Lab is `BUILDING_LABORATORY`, and Austria's leader is `LEADER_MARIA`.
- Every playable civilization has 10 spy names. All but the Huns and Venice have 25 city names or more. When a
  civilization runs out of city names the game borrows from others (`CvPlayer.cpp` 2738-2925).
- `Eras.ResearchPercent` (100, 67, 50, 33, 20, 12, 12, 5) scales the cost of technologies in a game that starts in that
  era.

## Buildings that give units

`Building_FreeUnits(BuildingType, UnitType, NumUnits)` gives units once, when the building is first completed
(`CvCity.cpp` 5729-5748). The player gets their own civilization's unit of that class. The Pyramids give 2 Workers, the
Hubble Space Telescope 2 Scientists, Borobudur 3 Missionaries, the Hagia Sophia a Prophet. The unit must exist in the
player's game, so one from an expansion needs that expansion.

## Where a building's yields come from

| Table | What it gives |
| --- | --- |
| `Building_YieldChanges` | A flat yield in the city |
| `Building_ResourceYieldChanges` | A yield on each worked tile of a resource |
| `Building_TerrainYieldChanges` | A yield on each worked tile of a terrain |
| `Building_SeaPlotYieldChanges` | A yield on each worked sea tile |
| `Building_SpecialistYieldChanges` | A yield for each specialist of a kind, in **every** city of the player (`CvPlayer.cpp` 8285, `CvCity.cpp` 9687) |
| `Building_TechEnhancedYieldChanges` | A yield once the technology in `Buildings.EnhancedYieldTech` is known (Petra: +6 Culture) |

`Buildings.SpecialistType` and `SpecialistCount` are the specialist slots. `Unit_YieldFromKills` gives a yield for each
enemy a unit kills.

## Where a building can be built

- `Water`, `River`, `FreshWater` and `NearbyMountainRequired` on the building's row.
- `Building_LocalResourceOrs`: any one of the resources (the Stable: Horses, Sheep or Cattle).
- `Building_ClassesNeededInCity`: a class of building already in the city (the Armory needs a Barracks, the Castle Walls,
  the Bank a Market).

## Great Work slots

`Buildings.GreatWorkSlotType` and `GreatWorkCount` set the slots, and `FreeGreatWork` a work the building comes with.
The city screen draws four slots at most.

## Columns that give something free

The kind of name each wants is easy to get wrong:

| Column | Holds | Example |
| --- | --- | --- |
| `Buildings.FreeBuilding` | a building **class** | the CN Tower gives a Broadcast Tower |
| `Traits.FreeUnit` | a unit **class** | Babylon's Scientist, Venice's Merchant |
| `Traits.FreeBuilding` | a **building** | Carthage's Harbor |

`Trait_ImprovementYieldChanges` and `Trait_UnimprovedFeatureYieldChanges` add yields to worked tiles.
`Trait_FreePromotions` is in the database, but the game's code never reads it.

## New improvements and resources

A new one needs an `ArtDefineTag`, so 5CAM copies one from the game. The game's random map scripts place only the game's
own resources, by name. A mod's resource needs another way in: a building, an ability, city-states, or 5CAM's own
scattering script (`src/core/resourceScatter.ts`).

## Other languages

How the game shows text in another language, from the game's files and an installed game's cache, and
what 5CAM writes (`src/core/languages.ts`, `generate/index.ts` `translationTables`, `validate/translations.ts`).

- **The languages.** Brave New World ships its text in ten languages: en_US, de_DE, es_ES, fr_FR, it_IT, ja_JP, ko_KR,
  pl_PL, ru_RU, zh_Hant_HK (the folders and credits files of `Assets/DLC/Expansion2/Gameplay/XML/Text/`). The base
  game's text is installed for the chosen language only: an English install's `Assets/Gameplay/XML/NewText/` holds
  `EN_US` and `English.xml`, whose `Languages` row is en_US alone.
- **The tables.** `Assets/SQL/Civ5LocalizationDatabaseSchema.sql:28-33` makes `LocalizedText(Language, Tag, Text,
  Gender, Plurality)`, and lines 45-103 a table per language, `Language_en_US` … `Language_ZH_HANT_HK`, each `Tag`
  unique and not null, `Text` not null, `Gender` and `Plurality` optional. The game's own files name the tables
  `Language_DE_DE`, `Language_FR_FR`, `Language_ZH_Hant_HK` (case does not matter to the database).
- **Installed languages only.** For each row of `Languages` the game drops that language's table and makes it a view of
  `LocalizedText` whose inserts, updates and deletes land there (strings of `CivilizationV.exe`: `select Type,
  TableName, … from Languages`, `DROP TABLE %s`, `CREATE VIEW %s AS SELECT Tag, Text, Gender, Plurality from
  LocalizedText where Language = '%s'`, `CREATE TRIGGER %s_insert INSTEAD OF INSERT …`). Seen in a copy of an
  installed game's `cache/Localization-Merged.db`: `Language_en_US` is a view,
  `Language_DE_DE` … `Language_ZH_HANT_HK` are plain tables with 0 rows. Rows a mod writes for a language the player
  has not installed go into a table nothing reads, with no error (G512).
- **Other languages' rows are there anyway.** The same cache's `LocalizedText` holds 12,637 rows each in de_DE, es_ES,
  fr_FR, it_IT and zh_Hant_HK (the expansions' and DLC's text files, merged from `Assets/SQL/Civ5DlcLocalizationDatabaseSchema.sql`,
  whose lines 16-73 make every language a view), beside 24,527 en_US. Only the player's language is a view, so a
  delete through another language's table never reaches them.
- **The lookup.** A text is looked up by its tag across every language, the player's first (strings of
  `CvLocalizationWin32Final Release.dll`: `select Text, Plurality, Gender from LocalizedText where rowid = (select rowid
  from (select rowid, Language from LocalizedText where Tag = ?2) as T1 left join (select Language, Priority from
  LanguagePriorities where LanguageSet = ?1) as Priorities on T1.Language = Priorities.Language order by Priority DESC
  LIMIT 1)`; the exe inserts the player's own language with priority 100). A tag with no row in the player's language
  shows the row of whichever other language the query meets first, unordered: a game text a mod rewrote in English
  only could show a French player the game's Chinese row (reproduced on a copy of the cache). The
  fallback can also be switched off (`Localization::Initialize(…, bool bDisableFallbackLanguageSupport)`,
  the Firaxis DLL source's `CvLocalization/include/CvLocalization.h:148`; whether any build sets it, and what a tag
  missing in the player's language then shows, is not known).
- **So 5CAM writes every text in all ten languages**: its translation where its item has one, else its English. The
  player's own language then always holds the mod's row, the one the lookup takes first, whichever languages are
  installed and whether or not the fallback is on. Whether a game installed in another language keeps English in
  `Languages` is not known. The code assumes it for leader lines, which are found by their tags in
  `Language_en_US` whatever the player's language ("Directly reference Language_en_US is safe here since we're just
  looking for the tag and not the actual text", `CvGameCoreDLL_Expansion2/CvGame.cpp:5329-5331` `GetDiploResponse`).
  With every table written it matters only for that search: the line's text is then shown by tag in the player's
  language (G510, G511).
- **Cost.** The translations file holds each text nine times, so it is about nine times the size of the English one. It is
  still small beside a mod's pictures.
- **Letters.** The game draws its texts with one font of 195 characters (`Assets/UI/Fonts/Tw Cent MT/TwCenMT14.ggxml` to
  `TwCenMT24.ggxml`: ASCII, U+00A0 to U+00FF, Œ œ Ř ř). It has no curly quotation mark or apostrophe, no dash and no
  ellipsis. A character it lacks is drawn as a space (`CivilizationV_DX11.exe` 0x6b9fb4-0x6b9fc8), also in the game's
  own texts, which hold about a hundred of them in English. Only a language with `Languages.UseExtendedFont` on is drawn
  with a font of the computer's; English has it off, and Polish, Russian, Japanese, Korean and Chinese need it on. So
  5CAM writes plain marks in English, French, German, Spanish, Italian and the `.modinfo`, and warns of letters with no
  plain twin (`src/core/gameFont.ts`, `src/core/validate/fontLetters.ts`). Read from the program, not seen in a game.
- **Grammar.** `Gender` is one of neuter, masculine, feminine, neuter when none is given
  (the Firaxis DLL source's `CvLocalization/include/CvLocalization.h:28-31` `enum Gender`, `:230` `Gender gender =
  GENDER_NEUTER`). The game's own text adds qualifiers, counted in the cache's `LocalizedText`: French writes
  `masculine:vowel`/`feminine:vowel` (310 and 241 names; 211 French texts read `*:vowel`, as l', d') and `…:no_article`
  (people's names; 103 texts read it); German `neuter:vowel` (19 texts read `:vowel`); Spanish `masculine:sinartmasc`
  and `feminine:sinartfem` ("sin artículo": people's and wonders' names, read by 8 texts); Italian none. `Plurality` 2
  marks a plural word (English "Barracks"); German, Italian and Spanish adjectives hold several forms in one text,
  split by `|`. 5CAM offers a name's gender, "a plural word", and the qualifiers each language reads, in plain words:
  "Starts with a vowel sound" (French, German) and "Used without an article" (French, Spanish). Not the `|` forms
  (G513).
- **Plural names in English.** The game marks a name with `Plurality` 2 on its own text row, and its sentences read it:
  "{resource} and {its/their} great value" (`TXT_KEY_NOTIFICATION_QUEST_CONNECT_RESOURCE`), "{unit or wonder} {has/have}
  been created/built in a far away land!", "{civilization} {is/are} ready for a new construction project". Only
  civilizations' short names, units, buildings and resources are read so. A new item's "This name is plural" writes the
  mark on its name row, and on the English that stands in for a missing translation (`src/core/pluralName.ts`); a
  civilization's full name ("Candy Empire") gets it only when it is the plural name itself. A change that renames a
  game item keeps the game's mark, from `src/core/schema/gamePluralNames.generated.ts`
  (`tools/extract-civ5-plural-names.mjs`). Brave New World writes the Pyramids' name again without the base game's mark.
- **What 5CAM writes.** `XML/GameTextTranslations.xml`, after `XML/GameText.xml`: a row in each of the nine other
  tables for every text the mod writes. A translation is shaped as its English is made from its box (a tooltip line's
  leading `[NEWLINE]`, a congress name's or a branch title's blanks such as `[city]` → `{@2_CityName}`, a branch's
  screen title in capitals, uppercased in the language's own rules). A game text a change rewrites under the game's
  own key (an end-of-game rank's name, a policy branch's screen title, a city-state's name) is first deleted in every
  language, as in English (G514).
- **The grammar of its rows** (`languages.ts` `translatedRow`), as the game's own rows of each kind have it. A
  translated name in French, Spanish, Italian, Polish and Russian has `Plurality` 1, or 2 for a plural; in German only
  the kinds whose German rows have one (civilizations, improvements, technologies, religions, Great Works). The two
  forms of a French or Spanish name are `1|2`, the eight of a Polish one `1|1|1|1|2|2|2|2`. A people's adjective of
  four forms (French, Spanish, Italian) or eight (Polish) has a gender and a number for each:
  `masculine|feminine|masculine|feminine`, `1|1|2|2`, a French form that starts with a vowel `masculine:vowel`.
- **How a project keeps them.** Per item, by the text's role: its key with the item's own names as `{ITEM}`,
  `{LEADER}`, `{ABILITY}`, `{PREFIX}` (`generate/index.ts` `roleKey`), so a rename or a new prefix keeps every
  translation; with the English it translated, so a changed English is said and offered for review (`types.ts`
  `Translation`).
- **The checks.** A translation of a text the item no longer writes, a text whose English changed since (the app's
  own filled-in words too, which a newer 5CAM may word differently), a language the game does not ship, value parts in
  braces (`{1_Num}`, `{TXT_KEY_…}`, compared by what is before a `:`) that differ from the English's, and, more softly,
  different icons, colours left open or line breaks: all warnings, each on its text.

## Saved games

`AffectsSavedGames` in the `.modinfo` says that a saved game needs the mod. Changing a mod's items while a game that uses
it is under way can break that game, because a save refers to rows by number.

## Checking a mod by hand

1. Turn it on in the game's Mods screen, choose **Next** and set up a game from there.
2. Read `Database.log` in the game's `Logs` folder ([debugging.md](debugging.md) says how to turn the logs on).
3. Look at the Civilopedia page, the icon at each size, and the names in the game's language.
4. Build, train or research the item, and look at the numbers.
