# The core engine (`src/core`)

`src/core` is the mod-generation library: given a `ModProject`, produce the
files of a Civilization V mod. It has **no Electron dependency** and is split
into browser-safe and Node-only parts (see [architecture.md](architecture.md)).
This page walks through each piece.

## Top-level helpers

### `types.ts`
The data model. Covered in full in [data-model.md](data-model.md).

### `ids.ts`: identifiers
Turns user-facing display names into the SCREAMING_SNAKE `Type` strings Civ V
uses for everything, so the user never types one.

- `toTypeFragment(text)`: for a name already made for the game (a frozen one)
  and for maps and recordings: strips accents and non-alphanumerics, uppercases;
  apostrophes vanish (rather than splitting words); empty input → `UNNAMED`. It
  never changes what it makes, since mods already exported have it.
- `typeName(kind, name)`: prefixes the fragment per kind (`CIVILIZATION_…`,
  `UNIT_…`, `TECH_…`, …) using the `KIND_PREFIX` table.
- `dbFragment(component)` / `componentTypeName(kind, component)`: the **stable**
  identity of an existing component: they read its frozen
  [`dbName`](data-model.md) when present and fall back to the display name
  otherwise. A name is spelled out (`Øresund` → `ORESUND`, by `vendor/modules/text-fold.ts`); where letters,
  digits or emoji are left over the item's id marks it (`Рыцарь 1` →
  `1_ID_K3J9X2AB`, `Москва` → `ID_K3J9X2AB`), so two names never make one Type
  because letters were dropped. Every generator and validator derives a component's own (and a
  referenced component's) `Type` through `componentTypeName`, **not**
  `typeName(kind, c.name)`, so renaming the display label never moves the
  database identity an exported mod (or a save game) relies on.
- `withNamesAsBefore(work)`: names read as up to 0.6.1 while `work` runs. Only
  loading uses it, for a file's links hold the Types of the version that saved it.
- `txtKey(type, suffix?)`: builds `TXT_KEY_…` localization keys.
- `atlasName(type)`: `ATLAS_…` icon-atlas names.
- `newGuid(rng?)`: a v4 GUID in the braceless uppercase form `.modinfo` uses
  (pure-JS so it runs in both processes; `rng` injectable for tests).
- `newLocalId()`: short random id for project-internal references.
- `toFileFragment(name)`: PascalCase file-name fragment (`Sky Fortress` →
  `SkyFortress`).

### `factory.ts`: defaults
`newProject(name, authors)` and a `new<Kind>()` for each component, each
filled in with values the game accepts. A new leader's
personality boxes start at 5 or 6 (`PERSONALITY_FIELDS` in `schema/civ5data.ts`).

### `format.ts`: humanizers
String helpers (`humanizeType`, `humanizeColumn`, …) shared by the UI labels and
the plain-English "what this mod does" explanations the generators emit. A name a
person typed goes into a sentence through `quotedName`, never in quotation marks written round it.

### `modinfo.ts`: the manifest writer
`renderModinfo(input)` produces the `.modinfo` XML the Civ V mod browser reads:
`<Properties>` from `ModProperties`, `<Dependencies>` (a `<Dlc>` line for each
expansion or pack the mod requires, `input.packages`: `requiredPackages` of
`schema/packages.ts` over the project's choices and what validation found its
parts need, then the mod's own rules), the `<Files>` list with per-file MD5 + import flag, and an
`<OnModActivated>` block listing the database-update files in run order. It is
browser-safe; the real MD5s are supplied by the caller (`build.ts` computes
them; the GUI preview shows placeholders).

### `gameFont.ts`: the letters the game can draw
The project keeps words as they were typed. `fontText` writes a text for one language: plain quotation marks, dashes and
ellipses where the game's own font draws it, since that font has no others. `validate/fontLetters.ts` warns of letters
with no plain twin.

## `emit/`: the string emitters

Browser-safe formatters that turn structured data into the exact text that
ships. Kept separate from the generators so output formatting is tested and
reused in one place.

### `emit/xml.ts`
`renderGameDataXml(tables, headerComment?)` renders `GameData` XML, the format
`<UpdateDatabase>` consumes. Null cells are omitted (so the game's column
defaults apply), tables with the same name merge in order, and `Language_*`
rows get the special `<Row Tag="…"><Text>…</Text></Row>` shape that
ModBuddy writes. `escapeXml` handles entity escaping.

### `emit/ops.ts`: structured SQL operations
The typed operation model the SQL emitters are built on. Generators
describe changes as small `SqlOp`s (`cloneRow`, `cloneChildRows`, `updateRow`,
`updateWhere`, `insertRow`, `deleteWhere`, and `raw` for the rest), and `renderOp` /
`renderOps` turn those into SQL text. `upsertRow` is the delete-then-insert pair for a
row another mod may have added first. `sqlQuote` / `sqlLiteral` live here (re-exported from `emit/sql`).

### `emit/sql.ts`
Thin builders over `emit/ops` for the "clone an existing row, then tweak it"
pattern that keeps mods compatible across patches/DLC:

- `cloneRowStatements({ table, keyColumn, sourceType, overrides, bumpIdColumn? })`
  runs `CREATE TABLE tmp AS SELECT * FROM table WHERE key = source; UPDATE tmp SET
  …overrides; INSERT INTO table SELECT * FROM tmp; DROP TABLE tmp;`. Clones
  **without naming every column**, so it survives schema additions from patches
  or DLL mods. `bumpIdColumn` assigns a fresh `MAX(id)+1` where a table has an
  integer id.
- `cloneChildRowsStatements({ table, parentColumn, sourceType, newType })`: the
  same trick for child tables (e.g. copy a unit's `Unit_AITypes` rows to the new
  unit's Type).
- `updateStatement(table, keyColumn, keyValue, sets)`: a single-row `UPDATE`;
  a set value may be `{ rawSql }` to splice a subselect.
- `borrow(table, column, keyColumn, keyValue)`: produces such a `{ rawSql }`
  subselect that pulls a column value from another row/table at activation time.
- `sqlQuote` / `sqlLiteral`: safe literal formatting; `renderSqlScript` wraps a
  header comment + statements into the final `.sql` text. `FIVE_CAM_STAMP` is the first
  line of every file of data: who made it, and that hand edits are lost at the next export.

## `registry.ts`: the component registry

`COMPONENT_DEFS` gives each component kind its `label`, `create` (factory), `validate` and `generate`, so a new kind is
one entry here and a layout (`schema/editorLayout.ts`). The kinds based on a row of
a table that need nothing more (a promotion, a policy, a belief, a game speed, a
difficulty, a city-state, a victory, the World Congress's and others) share one generator and validator
(`generate/clonedComponent.ts`, `validate/validateClonedComponent.ts`). `COMPONENT_KINDS` is the kinds in UI order, and the
`generateComponent` / `validateComponent` helpers call the right one for a component.
Civilizations and technologies author XML *tables*; the registry wraps those into
the uniform `generate → GeneratedTextFile[]` shape every other kind already has.
It is React/Electron-free; the renderer's companion (`editors/registry.tsx`) adds
the Add list and draws a selected component with the one editor shell.

## `methodCatalog.ts` and `methods.ts`: the method catalogue

A *method* describes one way a component changes the game
database. `methodCatalog.ts` holds the full catalogue (`METHOD_CATALOG`): every
method with its tables, its words and the kinds that use it; the preview's chips
read which methods a component uses (`componentMethodsUsed`), and
`renderCatalogDocs` regenerates [`docs/methods.md`](../methods.md) (a test keeps
the file in sync). `methods.ts` holds the three keyed building
yields as data, with the shared vocabulary every method is classified by: a
behaviour **`category`** (`METHOD_CATEGORY_LABELS`). Since format 8 those yields are lists of a building's
`lists`, written, checked and worded as every list is (`generate/childRows.ts`,
`validate/childRows.ts`).

## `generate/`: project → mod files

One module per component kind, dispatched through the registry by
**`generate/index.ts`** whose `generateMod(project)` is the engine's entry point.
It:

1. Builds a shared `Ctx` scratchpad (see below).
2. `orderForGeneration(components)`: a stable topological sort so a new item
   based on another item *of this project*, or a change to a row another item
   edits, is emitted after it. A cycle (which validation rejects) is broken
   arbitrarily.
3. Calls `generateComponent` for each component, partitioning the returned files
   into XML vs SQL.
4. Appends the shared `IconAtlases.xml` (icon-atlas registrations) and
   `GameText.xml` (all added localized text) if anything populated them.
5. Returns `{ files, iconJobs, imageJobs, warnings, explain }` with **XML files
   before SQL files**, because the SQL clones/overrides reference the new
   civ/tech/text rows the XML inserts.

`generateMod` depends on the project alone and touches no files, so the renderer runs it for the preview.

### `generate/shared.ts`: the generator toolkit

Defines `Ctx`, the scratchpad every generator receives:

```ts
interface Ctx {
  project: ModProject;
  text: TextRegistry;        // accumulates TXT_KEY → text, deduped
  atlasTables: GameDataTable; // IconTextureAtlases rows accumulate here
  iconJobs: IconJob[];       // declarative "make these DDS icons" instructions
  imageJobs: ImageJob[];     // full pictures by kind (Dawn of Man, leader still, wonder, map; art/pictures.ts)
  warnings: ValidationIssue[];
  explain: ExplainEntry[];   // the plain-English "what this mod does" summary
}
```

Generators **don't produce binary art**. They push `IconJob` /
`ImageJob` descriptions (asset source, sizes, file base, or `deriveWhite` /
`placeholder`) onto the context, and the Node-only `build.ts` executes them
later. `addIconAtlas` both records the `IconTextureAtlases` DB rows and queues
the conversion job in one call.

Shared helpers here keep generators from importing each other: `resolveCivType`, `describeYield`, the one formatter of a column's value
(`columnChangeWords`, `ownValuesLine`) and the explain entries. A component's lists
are written by `generate/childRows.ts` for every kind and change alike.

A text its author left empty gets a sentence made from the item's numbers (a resolution's tooltip, a ruin's message, a
victory award's notification): `core/modTexts.ts` has them. They follow the game's own form, its terms with a capital
("Gold upkeep", "Each World Wonder"); the same said on 5CAM's screens has small letters (`vocabulary.ts`).

### The per-kind generators

| Module | Output | Highlights |
| --- | --- | --- |
| `civilization.ts` | XML (`Traits`, `Leaders`, `Civilizations`, names, text, atlases) + an SQL file that **borrows** art/scene/soundtrack from an existing civ + leader | colors converted to the game's 0–1 floats; its ability's lists (`lists` of the Trait_ tables) and columns (`ext.ability.columns`) written with it |
| `unit.ts` | SQL: clone the base unit + its child rows, write its columns and lists, its class, link as a civ unique | |
| `building.ts` | SQL: clone the base building, write its columns and lists, its class, who can build it (a wonder, national, given free) | the densest generator |
| `improvement.ts` | SQL: clone for art/defaults, then author valid terrains, yields, pillage gold, and a worker `Builds` action | land/water build flagged automatically |
| `resource.ts` | SQL: clone for art + placement + improvement link, override class/happiness/yields | |
| `technology.ts` | XML: a new `Technologies` row with prereqs, position, quote, help | |
| `era.ts` | SQL: clone an existing era's pacing, append after Future, scale research cost | eras are row-order-indexed, so only appending is supported |
| `concept.ts` | XML: a new `Concepts` row (a Civilopedia page) with its title and text keys, section, place and advisor, and its related pages both ways | its text's paragraphs become the game's `[NEWLINE]` markup; the rules are in `schema/concepts.ts` |
| `order.ts` | the order items are written in (`orderForGeneration`), shared by `generateMod` and the rules that depend on it (a Civilopedia page's place) | |
| `areaWrites.ts` | columns a change of an area writes besides its boxes, worked out from them (a Civilopedia page's `InsertAfter`), and their words | the item view reads the same through `schema/derivedColumns.ts` |
| `clonedComponent.ts` | SQL: the shared generator of a new row based on one of its table's (a promotion, a policy, a belief, a victory, …: `registry.ts` says which) | driven by `tweaks.ts` table metadata |
| `tweak.ts` | SQL `UPDATE`s against an existing row (or `Defines` Name/Value), its new words as text keys of its own, and its lists' added and removed rows | |

## `validate/`: pre-export checks

`validateProject(project)` returns `ValidationIssue[]`; `hasErrors(issues)` tells
the GUI whether to block export. The goal is that what exports without an
error also loads in the game and does something there; most of that has not been tried in a game.

- **`validate/index.ts`** runs project-wide checks (mod name/GUID/version,
  empty-project and `AffectsSavedGames` warnings) and **per-component common
  checks**, first of all the identifier-collision check: two components that resolve
  to the same DB Type is an error (including a civilization's leader and trait
  sub-identities, so two civs can't collide on `LEADER_*`/`TRAIT_*`). It builds a `V` context of cross-cutting
  knowledge (which techs/promotions/eras/items *this project* defines, so
  intra-project references validate) and a `checkPackage` helper that **warns**
  when a clone/borrow source ships with an expansion or DLC the mod doesn't
  declare (for fixable expansion cases it suggests marking the requirement).
- It then dispatches each component to its registered **`validate<Kind>`** via
  the registry's `validateComponent`, and runs the game rules written once over
  the item as it ends (**`validate/itemRules.ts`**, over its `ItemView`) for new
  items and changes alike, and every list's rows (`validate/childRows.ts`).
  Each problem names the key of its box in `field` (`data-model.md`), so "Go to"
  finds it.
  Errors include things like a civ with no capital city or an unlinked unique
  unit; warnings cover quality issues like too few city names or floating techs.
- **`validate/shared.ts`** holds the `V` context type and the reusable check
  helpers (`componentChecks`: `checkColumns`, `checkAsset`, …).

## `migrate.ts`: the project-file load pipeline (browser-safe)

`loadProject(rawJson)` is the single entry point for turning a parsed
`project.5cam.json` into a usable `ModProject`. It runs a deliberately staged
pipeline so a load bug is easy to localise:

1. **`assertProjectEnvelope`**: rough shape check (a numeric `formatVersion`
   that isn't from a *newer* app, a `properties` object, the two arrays). The
   main process runs it alone on what a window asks it to save.
2. **version-by-version migrations** (`MIGRATIONS`): each bumps `formatVersion`
   by one, up to format 11 (the history is in `types.ts`); formats 11 to 15 are read
   as they are, with tidy passes for what changed inside them (a format-13 file's
   game speed calendar is given places, `placedCalendars`; format 15 added
   only optional shapes, so an older app refuses it by its number). `v1 → v2` froze every
   component's `dbName`; `v9 → v10` turned every component into one item edit
   (`itemEditOf`); `v10 → v11` turned the two expansion tick boxes and any typed
   rule naming a known pack into a choice per package (`packagesOf`), and says
   in the notice each package the export now requires that it did not. The format-9 shapes are frozen in `format9.ts`, and the older
   migrations read format 9 through them. A format-10 file's shape is checked on
   load (`assertItemEditShape`), so a wrongly typed value is refused when the file
   opens, naming the item and its box.
3. **`freezeDatabaseIds`**: normalisation, also run on save: idempotent,
   back-fills any missing component `dbName` (and civ leader/trait ids) from the
   matching display name, skipping unusable (`UNNAMED`) names so a later rename
   can still set the real id. `CURRENT_FORMAT_VERSION` lives in `types.ts`.
4. **`toFormat16`** (`migrateFormat16.ts`), once, for a file of an older format:
   the steps above read it by the names it was saved with (`withNamesAsBefore`);
   then items never exported get the Types this version makes of their names and
   the links follow (`settleUnnamedTypes`), and translations go to the roles their
   texts have now (`textRolesBefore.ts` knows the old ones). An item whose name
   would now read like another's keeps its old Type, and an exported mod keeps its
   Types and its prefix. A file of format 16 is never settled again: what it holds
   cannot be told from an older version's.

## `manifest.ts`: the build audit manifest

`buildAuditManifest(project, files, warnings)` produces a compact, deterministic
`BuildManifest`: the components and the database `Type`s the mod creates (tweaks
create none), which registry methods actually contributed rows, and every file
in load order tagged by format (`xml`/`sql`/`art`/`modinfo`/`other`) with a note
explaining the order (XML database updates before SQL; clone sources before
targets). `build.ts` writes it into the mod folder as
`FiveCivAlakazam.audit.json`, **kept out of the `.modinfo` file
list**, so the game never reads it, and out of the zip to share. It holds the md5 of every file and its own:
`write.ts` reads them to tell an export as it was written from one somebody has
changed since, and asks before replacing that.

## `exportProfiles.ts` and the zip

- **`exportProfiles.ts`**: named export presets (`EXPORT_PROFILES`): local test
  into the MODS folder, a no-art quick test, the build folder and a zip to share.
  Plain data the renderer lists and `build.ts`/the main process
  resolve into build options (`includeArt`) and a write target.
- **`vendor/modules/zip.ts`**: `zipArchive(entries, root?, options?)`, the deterministic ZIP
  writer (below). The zip holds the mod without `GameTests.txt` and the audit file, which are for
  the maker (`build.ts` `filesToShare`), so `write.ts` knows its own zip by the `.modinfo` in it. Whoever gets it unpacks
  it into their MODS folder. 5CAM does not make the game's own package format, `.civ5mod`: how the game wants it was not
  checked.

## `examples.ts`, `inspect.ts`, `debugging.ts`, `starts.ts`: teaching and helping

Browser-safe modules that teach and assist rather than generate, each backed by
tests and (where it makes sense) generated docs.

- **`examples.ts`**: `EXAMPLE_PROJECTS`: the two example mods the app offers (`exampleNorthPole.ts`,
  `exampleCandyCanes.ts`), built from the factories and run through a deterministic finaliser (`exampleTools.ts`: seeded
  GUID, `c0`/`c1` ids) so the committed `examples/<slug>/project.5cam.json` files never change by themselves.
  `examplePlace.ts` puts one into a project: free names, links written with that project's prefix, and its pictures as
  that project saved them (`renderer/src/examplePictures.ts`). The small pictures the app shows for them (`renderer/src/example-pictures/`) are
  made by `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tools/example-pictures.mjs`. A new project made from one gets a prefix with letters of
  its own mod id (`copyTypePrefix`), so two copies can both be on.
- **`inspect.ts`**: `inspectModinfo(xml)`: what an existing mod's `.modinfo` says, read-only: its metadata, the mods it needs,
  loads after and blocks, files by kind, code entry points, and which parts this tool could recreate (flagging Lua, entry
  points, maps, audio it can't model). Never writes or converts. `compareInspections` says what two mods looked at do to
  each other: one blocks the other, both replace the game's DLL, both import a file of one name.
- **`debugging.ts`**: `DEBUG_TOPICS` + `renderDebuggingGuide()`: symptom →
  cause → check guidance for Civ V's silent failures, with effect-specific
  no-ops derived from the method registry's `limitations` (so the guide follows the methods). Renders `docs/debugging.md` and the preview's Troubleshooting tab.
- **`starts.ts`** holds the creation presets for a civilization and a world wonder.
  The **Add to your mod** chooser (**To start with** and **Everything you can create**) uses these to
  populate the initial components and open the right field. The other kinds come from the
  component registry. Existing game items (**Change a game item**) and rules (**Game rules**)
  are reached from the same chooser.
- **`startFrom.ts`** sets up a technology, a civilization or a Civilopedia page, which are written fresh, from one of
  the game's own, and has the words for what a new item made from the game's starts with.

## `vendor/`: general-purpose modules

Modules the renderer and engine use that know nothing of 5CAM. They are kept as they are: a rule of 5CAM's goes in the
code that calls them.

- **`modules/text-fold.ts`** gives the renderer a common Unicode comparison for
  search. The renderer ignores spaces, underscores and hyphens in game codes.
  Only the search compares folded text. A selection stores the original value.
- **`modules/image.ts`**: dependency-free RGBA buffer ops. `resample` shrinks
  by exact pixel area and enlarges bilinearly, alpha-weighted, so transparent
  pixels don't bleed dark fringes into icon edges.
- **`domains/civ5/alpha-icon.ts`**: `deriveWhiteSymbol` (the white civ symbol)
  in two modes. `assessSymbolSource` picks the mode: `alpha` for cut-out art,
  `contrast` for art on an opaque background, which alpha mode would turn into a
  solid white square. `build.ts` warns when the symbol comes out empty or was
  traced in contrast mode. It does not pass on the module's own warnings, which
  name library calls. Also
  `placeholderIcon`, which `art/standIn.ts` shrinks to each size, white for the symbols the game colours.
- **`domains/civ5/game-text.ts`**: `asGameParagraphs`, typed lines and paragraphs as
  the game's `[NEWLINE]`. `gameText.ts` `writtenText` runs it on
  every text with a line break (the text registry's `add`, the mod's description), and `languages.ts` on every
  translation; `typedText` shows a stored `[NEWLINE]` as a line break in the text boxes.
- **`modules/dds.ts`**: `encodeDds` writes plain uncompressed 32-bit A8R8G8B8
  (BGRA byte order) DDS. A 128-byte header plus pixels; no native tooling needed.
- **`modules/zip.ts`**: `zipArchive(entries, root?)`, the deterministic ZIP
  writer (what goes in it: `exportProfiles.ts` and the zip, above). It sets the UTF-8 name flag. The zip export
  turns on `refuseCaseVariants`, so two names differing only by letter case (one
  file once unpacked on Windows) stop the export instead of losing a file.

## `art/`: DXT compression and the format each kind of art gets

Browser-safe, but for `pngFile.ts`, which reads PNG files with Node's `zlib` and `pngjs`. (`vendor/modules/dds.ts` writes only uncompressed files.)

- **`vendor/modules/block-compression.ts`**: `encodeBlockDds`, `decodeBc1` and
  `decodeBc3`. A principal-axis fit plus two least-squares refinements per
  block, and small steps where a block has little contrast; both BC3 alpha ramps tried; endpoint order kept for each
  mode (an opaque BC1 block and BC3's colour half always 4-colour). About 250 ms for a 1600x900 picture.
- **`ddsCompressed.ts`**: `encodeDdsCompressed` (a DXT1/DXT5 DDS with the header
  the game's own pictures carry: flags 0x1007, pitch 0, no mipmaps, as 4,297 of
  its 4,338 DXT files and every Dawn of Man), `readDdsHeader`, and
  `decodeDds` (DXT1, DXT5 and the uncompressed files 5CAM writes) for tests.
- **`artFormat.ts`**: `encodeArt(image, kind, setting)`, the one call export
  makes. Icons: uncompressed always. Pictures: DXT1 when opaque, DXT5 with
  transparency, uncompressed when the project's `pictureFiles` is `exact` or a
  side is not a multiple of 4. The header comment cites the game's files for
  each kind; `docs/reference/game-dds-headers.py` re-reads them.
- **`pictures.ts`**: the full pictures a mod can carry, one kind each
  (`dawnOfMan` 1024x768, `leaderScene` 1600x900, `wonderSplash` 972x568, `map`
  360x412): size, shape and words for the generators, validation (missing is an
  error, small a warning) and the build's letterbox warning; and the map frame
  (`mapFrameAlpha`, drawn after the alpha all the game's map pictures share,
  applied at export by `withPictureFrame`). A generator asks for a picture with
  `pictureJob(kind, assetId, fileName, fit)` (generate/shared.ts). A picture of
  another shape is fitted inside or filled (`<place>.fit` beside it in `assets`,
  `toShape`); `exportPicture` is the one pipeline the build and the editor's
  preview (`renderer/src/PicturePicker.tsx`) both run. A change takes pictures
  too: `areaAssets(area, 'existing')` (a game wonder's, a game civilization's map
  and Dawn of Man, a game leader's scene). A leader's still
  scene is a generated text file imported into the game's files
  (`importIntoVFS`), not run on the database. Research:
  `docs/reference/game-code/pictures.md`.

## `build.ts` and `write.ts`: export (Node-only)

- **`build.ts`**: `buildMod(project, readAsset)` is the full export. It first
  **freezes database ids and re-runs validation** at the export boundary itself
  (throwing `ExportValidationError` on any error, also when a script calls it), then runs `generateMod`, decodes each
  `iconJob`/`imageJob` source PNG (`pngjs`), resamples to each requested size and
  encodes DDS (`art/artFormat.ts`: icons uncompressed, pictures DXT1/DXT5), computes a real uppercase MD5 for every file, renders the
  `.modinfo`, and returns a `BuildResult` (`files`, `folderName` =
  `"<name> (v N)"`, warnings, explain, `manifest`). It also writes the build
  audit manifest (`FiveCivAlakazam.audit.json`, see `manifest.ts`) into the mod
  folder, excluded from the `.modinfo`. `readAsset` is injected by the caller so
  `build.ts` itself never decides where bytes come from.
- **`write.ts`**: `writeModToDisk(result, baseDir)` writes the mod into
  `<baseDir>/<folderName>` **atomically**: it stages every file into a sibling
  `.5cam-tmp` folder, flushes them to the disk, verifies them, does what must come first (`beforeSwap`), moves any existing export aside to
  `.5cam-bak`, swaps the temp folder into place, then deletes the backup. A
  failure at any point restores the backup, so a failed export leaves
  the one before it. Shared by the app and tests.
