# Building and testing

Requires Node at the version `package.json` gives under `engines` or newer; `.nvmrc` names the major version CI uses.
You do not need to run `npm install` yourself: the
`dev`, `build`, `start`, and `package` scripts run a setup step first (see
below) that installs and repairs dependencies automatically.

## npm scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | electron-vite dev server with hot reload (runs `setup` first). |
| `npm run build` | Production build into `out/` (runs `setup` first). |
| `npm start` | Preview the production build (runs `setup` first). |
| `npm test` | Run the Vitest suite once (`vitest.config.ts`). |
| `npm run check:app -- <a new folder>` | Build, then walk through the app without a window on the screen, for what only a drawn page shows (`tools/check-app.mjs`; Linux). See [below](#the-app-as-it-is-drawn). Not part of `npm test`. |
| `npm run benchmark` | Vitest's bench runner over `tests/perf/*.bench.ts`: relative timings of the core pipeline and of a keystroke in the heaviest editor. Not part of `npm test`. |
| `npm run lint` | ESLint (typescript-eslint + react-hooks) over the codebase. |
| `npm run typecheck` | Two passes. `tsc --noEmit` checks `src`, `tests`, `tools/web-preview` and the electron-vite and Vitest configs with Node types; then `tsc --noEmit -p tsconfig.web.json` checks the renderer (and the engine code it imports) with **no** Node types, which keeps the browser side free of Node. |
| `npm run preview:web` | The renderer alone in a browser, with a stub bridge (`tools/web-preview`, port 5199). |
| `npm run package[:win/:linux]` | Build, then produce installable/portable apps via electron-builder into `dist/`. |
| `npm run package:dir` | Unpacked app directory (no installer), for a quick local check. |
| `npm run gen:civ5db` | Regenerate `src/core/schema/civ5db.generated.ts` from the reference CSVs (see [schema-and-data.md](schema-and-data.md)). |
| `npm run notices` | Rewrite `THIRD-PARTY-NOTICES.txt`, the licences of the packages 5CAM ships with, from `node_modules`. |
| `npm run check:civ5db` | Verify the generated catalog is in sync with the CSVs (fails if stale; run in CI), and that `src/core/schema/defineReaders.generated.ts` matches the game code and the installed game (`tools/define-readers.mjs --check`, which fails without them unless `DEFINE_READERS_SKIP=1`, as CI sets). |

## The setup / dependency-repair step

`scripts/ensure-deps.mjs` (run via `npm run setup`, and automatically by the
`predev` / `prebuild` / `prestart` hooks) installs any missing dependencies and
checks that **Electron's separate platform binary** has been downloaded. A missing platform binary is the usual cause of the
confusing `Error: Electron uninstall` from electron-vite; the setup step detects
and repairs it. It does nothing once everything is present, and stops with a message when `package-lock.json` is damaged or a download fails.
A script that is also imported asks `scripts/called-directly.mjs` whether it was started itself.

## Tests (`tests/`)

The suite uses **Vitest**. `npm test` runs it in two batches, the heavy wiring test alone, within about 4 GB of memory. Most files exercise the pure `src/core` engine
directly (no Electron); a few test main-process helpers with Electron mocked,
and the `.tsx` files render the React UI in jsdom. Run all with `npm test`, or one file with `npx vitest run tests/<file>`.

A few tests read the installed game or the game code Firaxis released, and are skipped when these variables are unset
or name a folder that is not there:

| Variable | Folder | Tests |
| --- | --- | --- |
| `CIV5_GAME_DIR` | the installed game (holds `Assets/`) | `dxt-art`, `project-pack` |
| `CIV5_DLL_SOURCE` | the Firaxis DLL source (holds `CvGameCoreDLL_Expansion2/`; see [game-code/README.md](../reference/game-code/README.md)) | `trait-free-promotions` |

The tests that run the scripts 5CAM writes (`gameplay-scripts`, `resource-scatter`) need Lua 5.1, the game's version: a
`lua5.1` program, or the library `liblua5.1.so.0` with Python 3. Without one they are skipped; a run with `CI` set on Linux
fails instead, and the workflows install it. `tests/support/runLua.ts` takes away what the game's Lua does not have.

`tools/define-readers.mjs` reads `CIV5_DLL_SOURCE` too, and the game's `Assets` folder from `CIV5_ASSETS` or a Steam
library.

### Set-up shared by every test file

`vitest.config.ts` runs `tests/support/setup.ts` before every file. Files run in
node unless they start with a `// @vitest-environment jsdom` docblock (the
renderer tests and `fuzz-names-xml`). In jsdom the setup turns on React's
`act()` environment, makes the native `confirm()` throw (the app must use
its own dialog), and makes `data-field` / `data-fields` attribute selectors
case-sensitive, as a browser's are (jsdom matched `[data-field="cost"]` to a box
keyed `Cost`; `tests/test-setup-selectors.test.tsx`). After every test it unmounts what the test mounted, removes the
`window.fiveCam` mock and puts real timers back, so no app leaks into the next
test.

Helpers in `tests/support/`:

| File | What it gives |
| --- | --- |
| `renderer.tsx` | `render`, `mountApp` (the whole app with a fake bridge), `fakeFiveCam` (typed as the real `FiveCamApi`, so a new bridge method must be mocked), `click`, `typeInto`, `chooseOption`, and `fakeAnimationFrames` / `nextFrame` for focus that moves on the next frame. Assert focus against an element of the test's own container, never by id on `document`. |
| `cleanup.ts` | The after-test registry the setup file drains. |
| `sqlFixture.ts` | The SQL dry-run database (below). |
| `runLua.ts`, `gameWorld.ts` | A generated script run in Lua 5.1, in a stand-in for the part of the game it calls. |
| `sampleProject.ts`, `weirdNames.ts` | Shared fixtures. |

### What the files cover

Grouped by area; `ls tests` is the complete list.

| Area | Files |
| --- | --- |
| Engine, by concern | `core-ids`, `core-emit`, `core-generate`, `core-validation`, `core-modinfo`, `core-build`, `core-art`, `core-cloned-components` |
| Generation and validation of particular features | `tweaks`, `methods`, `methodCatalog`, `cloneCoverage`, `table-fields-coverage`, `modRelationships`, `validate-inputs`, `stable-ids`, `prefix-and-file-shape`, `duplicate`, `starters`, `white-symbol`, `build-warnings`, `export-profiles` |
| Reference data | `civ5db` (locks the generated catalogs and their cross-references to `docs/reference/civ5db`) |
| Whole mods | `example-project` (end-to-end export of `tests/fixtures/examples/atlantis`, the closest thing to a real-mod integration test), `examples` (the two shipped examples with their pictures, and the tests' own small projects), `golden` (full output of a full-civ and a tweak-only project against `tests/golden/*.txt`) |
| SQL that runs | `sql-dryrun`, `fuzz-names` (below) |
| Chance edits | `fuzz-edits` (below) |
| Limits | `limits-at-their-edge`: what is just at a limit is taken, one more is not |
| Generated XML | `fuzz-names-xml`: weird names give well-formed XML that carries the name back out |
| Analysis and preview | `analyze`, `health`, `preview`, `starts-open`, `manifest`, `sql-ops`, `inspect`, `diagnostics`, `debugging`, `registry` |
| Main-process helpers | `project-files` (asset paths, atomic project writes, recovery), `write-recovery` (`writeModToDisk`: stale backup and temp folders, orphaned backup, a failed swap puts the old export back), `cut-off-writes` (a save, an import and an export ended at every step, by a power cut and by a failing disk: `tests/support/powerCut.ts`), `settings` (the last-export-folder store), `civ5-mods` |
| Renderer (jsdom) | `renderer-editors` (every editor mounts, renames, renders every tab and folded group), `editor-layout` (every area's layout against its spec and the hook registry), `renderer-delete`, `renderer-problems`, `state-reducer`, `combobox`, `color-input` |
| One shape for every item | `surface-reach` (every setting on every surface: validation, the preview, the method catalogue, its words), `surface-reach-goto` ("Go to" reaches every setting, and every field a tab declares is a control keyed exactly by it), `item-view-db` (the item view against the real database), `db-state-baselines` and `format-history` (the database state of every example and every older project file), `wiring-problems` (every problem's "Go to"; about 2.7 GB, run it on its own) |

**SQL dry-run.** `sql-dryrun.test.ts` and `fuzz-names.test.ts` execute the
generated SQL in a throwaway SQLite database (`node:sqlite`) seeded with base
rows. `tests/support/sqlFixture.ts` creates every table the SQL touches from the
header row of its CSV in `docs/reference/civ5db`, with `Type` UNIQUE as in the
game. So a wrong column on any table, a table the game does not have, a bad
statement order, a missing source row, or a row that reuses a base-game Type
fails the test. Column defaults and NOT NULL are not modelled (the CSVs do not
record them).

**Chance edits.** `fuzz-edits.test.ts` edits a whole mod by chance through the window's own reducer: items made, renamed,
set, linked, deleted and brought back, the prefix changed, an export's names taken. After each edit nothing may have
thrown, every link still names its item, and the project saved and opened again is the same; at each tenth, a mod the
checks find no error in goes into the game's own database without one. A few seeds run with `npm test`. After a change to
the reducer, links, loading or generation, try others: `FUZZ_SEEDS=100-160 FUZZ_STEPS=150 npx vitest run tests/fuzz-edits.test.ts`.
A run is made from its seed alone, so one that fails fails again.

When you add a component field or a new kind, extend the relevant test with the
change: the `core-*` file for its concern (`core-generate` for generation,
`core-validation` for validation), `example-project.test.ts` if it touches the
sample mod. Refresh the committed artifacts when output deliberately changes:

| Artifact | Checked by | Refresh with |
| --- | --- | --- |
| `tests/golden/*.txt` | `golden.test.ts` | `UPDATE_GOLDEN=1 npx vitest run tests/golden.test.ts` |
| `docs/methods.md` | `methodCatalog.test.ts` | `UPDATE_DOCS=1 npx vitest run tests/methodCatalog.test.ts` |
| `docs/debugging.md` | `debugging.test.ts` | `UPDATE_DOCS=1 npx vitest run tests/debugging.test.ts` |
| `examples/` and `tests/fixtures/examples/` | `examples.test.ts` | `UPDATE_EXAMPLES=1 npx vitest run tests/examples.test.ts` |
| `src/core/gameTests.generated.ts` (from `docs/game-tests.md`) | `game-tests.test.ts` | `UPDATE_GAME_TESTS=1 npx vitest run tests/game-tests.test.ts` |
| `docs/db-coverage.md` | `db-coverage.test.ts` | `UPDATE_DOCS=1 npx vitest run tests/db-coverage.test.ts` |
| `tests/fixtures/surface-reach-counts.json` (how many settings each surface reaches) | `surface-reach.test.ts`, `surface-reach-goto.test.tsx` | `UPDATE_SURFACE_COUNTS=1 npx vitest run tests/surface-reach.test.ts tests/surface-reach-goto.test.tsx --maxWorkers 1` |
| `tests/baselines/` (the database a mod leaves) | `db-state-baselines.test.ts`, `format-history.test.ts` | `UPDATE_BASELINES=1 npx vitest run tests/<file>`: only for a change meant to alter what the game gets |
| `tests/fixtures/hints-stay-and-move.txt` (what of each hint stays under its box and what "More" opens) | `hint-parts.test.ts` | `UPDATE_HINTS=1 npx vitest run tests/hint-parts.test.ts` |
| `src/renderer/src/example-pictures/` (the start page's small pictures of the examples) | `example-pictures.test.ts` | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tools/example-pictures.mjs` |
| `src/core/schema/baseData.generated.ts` | `base-data.test.ts` | `UPDATE_BASE_DATA=1 npx vitest run tests/base-data.test.ts` |

A test fails when one of them no longer matches the code.

### The app as it is drawn

jsdom lays nothing out, so a word broken in two or a page wider than its pane shows only in a browser.
`npm run check:app -- <a new folder>` builds the app and starts it headless, opens every page, makes a new item and a change
of every kind, and looks at each tab with its folds open, at 1100×700 and 1440×900 with the usual text and with text twice
as large. Faults are an error, a word broken inside, something wider than its part of the window, and an empty window; each is listed with a
picture and the run ends with 1. It takes about five minutes, needs no display, and writes only into the folder, where the app has a home of its
own. `--only new,changes` walks a part.

### Checks on the documents

- `named-files` checks that every file of this project named in a document or a comment exists (`tools/named-files.mjs`).
- `player-docs` holds the numbers in the player guides to the code they come from.
- `ipc-docs` compares the channel table in [desktop-app.md](desktop-app.md) with the handlers in `src/main`.
- `third-party-notices` fails when a package changed and `npm run notices` was not run.

## Example projects

`examples/north-pole/` and `examples/candy-canes/` are the examples the app offers, built by `src/core/exampleNorthPole.ts`
and `src/core/exampleCandyCanes.ts`, with their pictures beside them. The tests' own projects are in
`tests/fixtures/examples/`: one small project per kind of item (`tests/support/fixtureProjects.ts`), and `atlantis`, a whole
mod saved in format 1, the fixture for `example-project.test.ts`.

## CI: `.github/workflows/`

- **`ci.yml`** runs on every push to `main`: `npm ci`, then
  `npm run check:civ5db`, `npm run lint`, `npm run typecheck`, `npm test`, and
  `npm run build`, on Ubuntu and Windows, with the Node version in `.nvmrc`.

## Packaging notes

electron-builder is configured by `electron-builder.yml`. Each `package:*`
command builds into `out/` and emits finished artifacts in `dist/`:
Windows → NSIS installer + portable `.exe`;
Linux → AppImage. The app's icon is `build/icon.ico`
(Windows) and `build/icons/<size>.png` (Linux). `node tools/make-icon.mjs` makes them from the drawings in
`tools/icon/`.

## Git ignores

`node_modules/`, `out/`, `dist/`, `dist-*/`, `releases/`, `coverage/`, `*.log` and `.env` files are ignored. The
generated `src/core/schema/civ5db.generated.ts` **is committed** (it is a build
input for the app, regenerated deliberately via `npm run gen:civ5db`).
