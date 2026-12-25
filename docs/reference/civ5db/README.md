# Civ V all-DLC gameplay database (CSV export)

One CSV file per table, exported from the `Civ5DebugDatabase.db` that Civilization V writes when every
expansion and DLC is installed. What the app knows about the game's tables comes from here.

**This is Firaxis's data, not this project's.** The names, texts and values are part of Sid Meier's Civilization V
and belong to its owners, Firaxis Games and Take-Two Interactive (2K). They are here so the app's lists can be checked
against the game. This project's licence (GPL-3.0-or-later) covers its own code and documents. It does not cover this
folder, nor the game's data in the files made from it or from the installed game:

- `src/core/gameTables.generated.ts`
- in `src/core/schema`: `baseData.generated.ts`, `baseRows.generated.ts`, `civ5db.generated.ts`,
  `defineReaders.generated.ts`, `gamePluralNames.generated.ts`, `gameSounds2d.generated.ts`,
  `gameSounds3d.generated.ts`, `gameTextKeys.generated.ts`
- `tests/fixtures/civ5-schema.json`

367 tables; one CSV per table, header row = exact column names. (`sqlite_stat1`/`sqlite_sequence`
internals omitted.)

## Base-game atlas size sets (from `IconTextureAtlases.csv`)

| Atlas | Sizes |
| --- | --- |
| `CIV_COLOR_ATLAS` | 256, 128, 80, 64, 45, 32 |
| `CIV_ALPHA_ATLAS` | 128, 64, 48, 32, 24, 16 |
| `LEADER_ATLAS` | 256, 128, 64 |
| `TECH_ATLAS_1` | 256, 214, 128, 80, 64, 45 |
| `UNIT_ATLAS_1` | 256, 128, 80, 64, 45 |
| `UNIT_FLAG_ATLAS` | 32 |

The app's `ATLAS_SIZES` sets hold these and a few more.

## How it feeds the program

`tools/generate-civ5db.mjs` (run via `npm run gen:civ5db`) parses
them and emits `src/core/schema/civ5db.generated.ts` with **cross-referenced** catalogs:

- every player-obtainable **unit** and **building**, with its era derived through
  `PrereqTech → Technologies.Era`, unique-replacement info joined from
  `Civilization_*ClassOverrides` + `*Classes.Default*`, wonder kind from `BuildingClasses`
  instance limits, and the owning expansion/DLC from `Civilizations.PackageID` (civ uniques) or
  icon-atlas provenance (shared expansion/DLC content like the Gatling Gun or the Wonders of the
  Ancient World wonders); barbarian-/minor-civ-only rows are excluded;
- all 214 **promotions**, all 81 **technologies** (type/era/grid/cost), the 43 playable
  **civilizations** with leader and default colors resolved to RGB through
  `PlayerColors → Colors`, and the full **Traits column list**.

The editor's clone-source dropdowns, the promotions picker and the civilization colour picker are built
from these catalogs (`src/core/schema/catalog.ts`), and validation cross-checks every project reference
(clone sources, promotions, techs, eras, trait columns, art-borrow civs) against them — including a
warning when a clone/borrow source ships with an expansion or DLC the mod doesn't declare.

`tests/civ5db.test.ts` keeps the generated file in sync with these CSVs (`--check` mode) and keeps the
remaining hand-curated lists in `civ5data.ts` consistent with the catalogs.
