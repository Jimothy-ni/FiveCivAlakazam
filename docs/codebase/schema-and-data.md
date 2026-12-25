# Schema & reference data

For the app to offer dropdowns of real units/buildings/techs, validate
references, and emit "borrow from existing" SQL, it needs to know the Civ V
gameplay database. That knowledge lives in `src/core/schema/`, and most of it is
**generated** from a checked-in database export rather than hand-maintained.

## Where it comes from: `docs/reference/`

- **`docs/reference/civ5db/`**: the all-DLC Civ V (BNW) gameplay database
  exported as **one CSV per table** (`Buildings.csv`, `Leaders.csv`,
  `Improvement_Yields.csv`, …). This is what the build tooling
  reads. It is described as an exact copy of `Civ5DebugDatabase.db` when owning
  all DLC. The data is Firaxis's and is not covered by this project's licence, and nor is what is made from it in
  `src/core` (listed in [its README](../reference/civ5db/README.md)).
- **`docs/reference/game-code/`**: what the game code Firaxis released does with
  its tables, with files and lines.
- **`docs/civ5-notes.md`**: how the game's tables behave and why the generators
  write what they do. Read this when a Civ-V fact (not
  a code fact) is in question.

## `schema/`: the main files

### `civ5data.ts`: curated reference data
What a database export **cannot** provide: human-friendly display labels with
context, curated subsets, and packaging facts. Examples: the `ERAS` label list
(note that the "Atomic" era's Type is the misleadingly-named `ERA_POSTMODERN`),
the ordered `TECHNOLOGIES` list with tree positions, the expansions and packs with their GUIDs (`DLC_PACKAGES`, in `schema/packages.ts`), `ATLAS_SIZES`,
specialist/terrain/region/yield/great-work label sets, and `COMMON_DEFINES` /
`TWEAK_QUICK_FIELDS` (a change's stat boxes). Its header
records provenance: the lists were compared with the `civ5db` CSV export.

### `civ5db.generated.ts`: GENERATED catalogs
**Do not edit by hand.** It holds every unit, building,
promotion, civilization, policy, belief, resource, improvement, feature,
religion, trait, define, and the per-table column lists, made from the CSVs
by `tools/generate-civ5db.mjs`, with what no single table says: a unit's era (via `PrereqTech → Technologies.Era`), whether an
item is some civ's unique replacement and of what, wonder kinds (from
`BuildingClasses` instance limits), expansion/DLC origin, and civs' default
colors (`DefaultPlayerColor → PlayerColors → Colors`). Items only barbarians or
minor civs can own are excluded.

### `catalog.ts`: lookups & dropdown options
Joins the generated catalogs with the curated labels into the maps, sets, and
**grouped dropdown option** builders the editors and validators use
(`UNIT_BY_TYPE`, `BUILDING_BY_TYPE`, `PROMOTION_TYPES`, `BASE_TECH_TYPES`,
`unitOptionGroups`, `buildingOptionGroups`, `civShortLabel`, `typePackage`,
…). Pure data, browser-safe. It also trims map-only pseudo-improvements (City
Ruins, Encampment, Ancient Ruins) out of the clone/art-source list.

### `tweaks.ts`: the areas

A change is named after its item (`autoTweakName`) until its author names it. `isAutoTweakName` also knows the names earlier
versions gave (`formerChangeNames.generated.ts`); after a change of an item's words, `UPDATE_CHANGE_NAMES=1` in
`tests/change-names.test.ts` writes down the ones no longer given.
One `TweakTargetInfo` per area a change can edit, joining the catalogs (row
pickers, real column lists) with curated labels: the gameplay `table`, its
`keyColumn` (`Type`, or `Name` for `Defines`), its name and help columns and its
other text columns, its stat boxes, its lists (`childTables`) and the columns it
never offers, with why. The same metadata drives a change's layout and generator
and the shared generator of a new row based on one of a table's (a promotion,
policy, …).

### The rest of the model
- **`tableFields/`**: one file per table: the words (label, hint, limits,
  choices), groups and goal tabs of every column, the one word source
  (`columnWords`) that the boxes, validation and the preview read.
- **`childTables/`**: one spec per list (child table): its key, columns, words
  and presentation; `listPlacement.ts` and `changeListPlacement.ts` say where each
  list sits on a new item's and a change's tabs.
- **`areas.ts`**: `areaSpec(area, mode)`: everything an item edit of an area
  holds (its table, columns, lists, texts, images, what a new one copies,
  its own parts).
- **`editorLayout.ts`**: each area's placed layout (tabs and slots in order) the
  one editor shell draws, and the keys its boxes go by.
- **`fieldLabels.ts`**: the words of the boxes that are not a column's or a
  list's, by their keys.
- **`managedColumns.ts`**: the columns the app writes itself (identity, texts,
  icons, class), refused as settings.
- **`baseRows.ts`** with **`baseRows.generated.ts`**: the game's rows (and their
  lists) an item is based on, for "Keep (N)" and the item view. Generated with
  `civ5db.generated.ts` by `tools/generate-civ5db.mjs`.
- **`baseData.generated.ts`**: base-game types, table columns and column kinds
  for validation, written by `tests/support/baseData.ts`
  (`UPDATE_BASE_DATA=1 npx vitest run tests/base-data.test.ts`).
- **`gameTextKeys.generated.ts`**: the game's text keys, packed
  (`tools/game-text-keys.mjs`), so a new key that clashes with the game's is
  refused.
- **No game text is shipped.** The game leaders' own dialogue (what a change to a game
  leader quotes) is read at run time from the user's own Civilization V install: the
  parser and load order are `src/core/schema/leaderDialog.ts` (browser-safe), the
  locator and bounded, read-only reader `src/main/civ5Game.ts`, run in a worker thread
  with a memory cap and a time limit that terminates it (Steam libraries only; regular
  files only, never through a link or outside the game folder; fixed byte and entry
  limits; a linear parse), exposed as
  `leaderLines()` on the preload API. Without the game, the list counts lines from
  `gameTextKeys.generated.ts`, which holds keys, not words.

## The generation step: `tools/generate-civ5db.mjs`

A standalone Node script (no app dependency) run via **`npm run gen:civ5db`**:

```
docs/reference/civ5db/*.csv  ──► tools/generate-civ5db.mjs ──►  src/core/schema/civ5db.generated.ts
```

- `node tools/generate-civ5db.mjs` rewrites the output.
- `node tools/generate-civ5db.mjs --check` fails if the committed file is out of
  date. CI runs it (`npm run check:civ5db`).

The generated file and the cross-references it computes are **test-locked** by
`tests/civ5db.test.ts`, so a change to it fails a test. When the reference CSVs change,
regenerate and re-run the tests.
