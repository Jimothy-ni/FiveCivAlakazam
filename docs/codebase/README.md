# Codebase documentation

How FiveCivAlakazam is built: its parts, its data model and what each large module does. The rest of `docs/` is about
the game and about making mods:

| Folder | Audience | Contents |
| --- | --- | --- |
| `docs/codebase/` (this folder) | programmers | how the code is organized and why |
| `docs/README.md` | people making a mod | the player guides |
| `docs/civ5-notes.md` | programmers | how the game's tables behave, and why the app writes what it does |
| `docs/reference/` | the build tooling | the all-DLC Civ V database (per-table CSVs) and notes from the game's code |
| `docs/game-tests.md` | programmers and modders | what nobody has tried in a game yet, by number |
| `README.md` (repo root) | users & first-time readers | what the app does and how to run it |

## What the app is, in one paragraph

FiveCivAlakazam is a desktop app (Electron + React) for building Civilization V
mods through forms instead of SQL and Lua. You describe a mod
in forms; the app writes the database files (XML + SQL), localized text,
icon art (PNG → DDS), and the `.modinfo` manifest, and shows you its text files
live as you work. The
mod-generation logic is a **pure TypeScript library** (`src/core`) with no
Electron dependency; the Electron shell only adds filesystem access and a GUI.

## Read these in order

1. **[architecture.md](architecture.md)**: which code runs in which process, the browser-safe and Node-only halves, and
   how a project becomes a mod.
2. **[data-model.md](data-model.md)**: `ModProject` and the one item edit every
   component is, and the keys its boxes go by. Everything else is made from it.
3. **[core-engine.md](core-engine.md)**: `src/core`: generation, emitters,
   validation, the art (PNG→DDS) pipeline, and build/write.
4. **[schema-and-data.md](schema-and-data.md)**: where the app's knowledge of
   the Civ V database lives, and how the generated catalogs are produced.
5. **[desktop-app.md](desktop-app.md)**: the Electron main/preload/renderer
   layers, the IPC bridge, and the React editors + live preview.
6. **[build-and-test.md](build-and-test.md)**: scripts, the dependency-repair
   setup step, packaging, the test suite, and CI.

## Repository layout at a glance

```
src/core/            mod-generation engine (browser-safe + node-only parts)
  types.ts           the ModProject data model
  ids.ts             type-name / text-key / GUID helpers
  factory.ts         "new …" defaults for projects and every component
  format.ts          string humanizers shared by UI and generators
  schema/            the app's knowledge of the Civ V database
    civ5data.ts      curated reference data (labels, packaging facts)
    civ5db.generated.ts  GENERATED cross-referenced catalogs
    catalog.ts       lookups + grouped dropdown options over the catalogs
    tweaks.ts        per-area metadata of a change to the game's own
    tableFields/     every column's words, groups and goal tabs, one file per table
    childTables/     every list's spec; listPlacement.ts places them on tabs
    areas.ts         one spec per area (columns, lists, texts, images, rules)
    editorLayout.ts  each area's placed layout, which the one editor shell draws
  emit/              XML & SQL string emitters (browser-safe)
  itemView.ts        one view of an item as it ends, for rules, lists and the preview
  settings.ts        the settings index the reach tests measure
  generate/          project → mod files, one module per component kind
  validate/          export-blocking checks: per kind, and the game rules once (itemRules.ts)
  vendor/            general-purpose modules, kept as they are: zip (node), image, dds, alpha-icon, text-fold (browser-safe)
  art/               DXT1/DXT5 encoder and decoder, and which format each kind of art gets (browser-safe)
  modinfo.ts         .modinfo manifest writer (browser-safe)
  build.ts           full export with real MD5 checksums (node)
  write.ts           writes a built mod to disk (node)
src/main/            Electron main process (all filesystem access)
src/preload/         typed IPC bridge exposed as window.fiveCam
src/renderer/        React GUI (one editor shell with hooks, live preview pane)
tools/               scripts: the CSVs into the catalogs, the licence notices, the check of named files, the web preview
tests/               Vitest suite incl. end-to-end export of the example
examples/            the two example mods the app offers, with their pictures
scripts/             the set-up step that installs what is missing
docs/                the player guides, this documentation, Civ V notes, and reference data
```

## Conventions

- **Nearly every source file opens with a comment** that says what it does and why it is done that way. Where such a
  comment and this folder disagree, the comment is newer.
- **Two rules decide the format of what is written** (see `architecture.md`): something new is written as XML; something
  based on an item of the game is copied by SQL when the mod is turned on, so it starts from the player's own version of
  the game.
- **The preview shows what the export writes.** `generateMod` depends on the project alone and touches no files, so the
  app can run it after every change.
