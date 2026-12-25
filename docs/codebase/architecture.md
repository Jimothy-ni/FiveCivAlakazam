# Architecture

## The parts

FiveCivAlakazam is an Electron + React desktop app around a TypeScript engine that writes the mod:

```
┌──────────────────────────────────────────────────────────────┐
│  Electron renderer process  (Chromium + React)                 │
│    src/renderer/        editors, live preview, app state        │
│      │  reads/writes the ModProject in memory                   │
│      │  calls window.fiveCam.*  (typed IPC)                      │
└──────┼─────────────────────────────────────────────────────────┘
       │  contextBridge  (src/preload/index.ts)
┌──────┼─────────────────────────────────────────────────────────┐
│  Electron main process  (Node.js)                               │
│    src/main/  the window (index.ts) + a service per kind of I/O  │
│      │  open/save project, import PNG, export mod                │
│      ▼                                                           │
│    src/core/build.ts → write.ts   (Node-only: DDS + MD5 + disk)  │
└──────┼─────────────────────────────────────────────────────────┘
       │  imports
┌──────▼─────────────────────────────────────────────────────────┐
│  src/core   the mod-generation engine                           │
│    generate/  emit/  validate/  schema/  vendor/  + types, ids, …     │
│    Browser-safe parts run in BOTH processes; node-only parts     │
│    (build, write, art/pngFile) run only in main.                 │
└──────────────────────────────────────────────────────────────────┘
```

The engine does not depend on Electron. Most tests (`tests/`) call it directly.

## The browser-safe / Node-only split

`src/core` holds two kinds of module:

- **Browser-safe** (no `node:` imports): `types.ts`, `ids.ts`, `factory.ts`,
  `format.ts`, everything under `schema/`, `emit/`, `generate/`, `validate/`,
  `art/` but for `pngFile.ts`, and `modinfo.ts`. These run in the **renderer** so the GUI can validate the
  project and show every text file as it will be written, and in the **main**
  process during export.
- **Node-only** (`node:crypto`, `node:fs`, `node:zlib`, `pngjs`): `build.ts` (MD5
  checksums, orchestrates the art), `art/pngFile.ts` (PNG decode), `vendor/modules/zip.ts`,
  `zipEntries.ts`, `auditFile.ts`, `renameWithRetry.ts`, `durableWrite.ts` and `write.ts` (disk writes). These run **only in the main process**.

The renderer calls `generateMod(project)` and `validateProject(project)` itself, so the preview follows what is typed
without asking the main process. What needs Node (binary art, file hashing, disk) happens in the main process at export.

```
generateMod(project)   → text files (XML/SQL) + jobs describing binary work
       (browser-safe, runs live in the renderer for the preview)

buildMod(project, …)   → runs generateMod, then executes the binary jobs
       (node-only: decodes PNGs, encodes DDS, computes MD5, builds .modinfo)
```

`generateMod` never touches the filesystem. Instead of producing DDS bytes it
produces **`iconJobs` / `imageJobs`**, which describe the art to create. The Node-only `buildMod` reads the PNGs and
encodes DDS.

## Why both XML and SQL

A mod holds both formats, by two rules:

1. **Wholly-new content → authored in XML.** Civilizations, technologies, and
   all localized text are brand-new rows with no base-game equivalent. They are
   written as `GameData` XML (`emit/xml.ts`) because that is the most readable
   format for a user inspecting their own mod.

2. **Anything based on an existing game object → cloned via SQL at activation
   time.** Units, buildings, improvements, resources, eras, promotions,
   policies, beliefs, game speeds, difficulties, and the visual identity a civ
   *borrows* are produced by SQL that, when the mod activates,
   does `CREATE TABLE tmp AS SELECT * FROM <table> WHERE Type = <source>; …` to
   clone whatever the **player's own game version** has, then overrides a few
   columns.

With rule 2 the mod holds no copy of the game's numbers: it starts from whatever version, expansions and modified DLL the
player has, and a copy or change of something the player doesn't own does nothing. See `emit/sql.ts` (`cloneRowStatements`,
`cloneChildRowsStatements`, `borrow`) for the mechanics and `core-engine.md` for
how each generator uses them.

### Other choices

- **Transparent.** The preview shows a plain "What this mod does" and, under Files, the text files the mod ships: its XML,
  SQL and scripts, with comments. Some files exist only after an export: the `.modinfo` with its checksums, the converted
  DDS pictures, recordings, maps and models, the list of game tests and the record of the build.
- **Tables first.** An effect a table can give is a table row. Only an effect during play that no table gives runs as a
  small Lua script, and that marks the mod single player only.
- **Borrowed 3D art.** Cities, units and animated leader scenes come from a civilization the person chooses, so a mod needs
  no model of its own. Pictures can be the person's own.
- **Stops what would break.** Validation blocks an export that the game would refuse (two items with one identifier, a
  civilization with no capital, a unique unit tied to no civilization) and warns about what is only poor.
- **Self-contained projects.** A project is one folder: `project.5cam.json`, readable and comparable, beside its pictures
  and recordings.
- **Why TypeScript and Electron:** modders use Windows and Linux, and one Electron build brings a form-heavy
  interface to both. TypeScript types the many game tables the forms write.

## Data flow: project → mod folder

```
            ┌─ user edits in React editors
            ▼
   ModProject  (in-memory, src/renderer/src/state.tsx reducer)
            │
            │  autosaved as project.5cam.json  (main process, JSON.stringify)
            │
   ┌────────┴─────────────────────────────────────────┐
   │ LIVE (renderer, every change)   EXPORT (main, on demand)
   ▼                                  ▼
 generateMod(project)              buildMod(project, readAsset)
   → text files                      → generateMod(project)
   → validation issues               → decode PNGs, encode DDS  (vendor/)
   shown in PreviewPane              → MD5 every file
                                     → renderModinfo(...)        (modinfo.ts)
                                     → writeModToDisk(...)       (write.ts)
                                          ▼
                                  …/MODS/<Mod Name> (v N)/
                                     XML/*.xml  SQL/*.sql  Art/*.dds  *.modinfo
```

- **The whole mod is made from the `ModProject`** JSON document. Its art lies beside it as imported PNGs in an `assets/`
  folder. (See `data-model.md`.)
- **Generation order matters.** `generateMod` topologically sorts components so
  a new item based on *another item of the same project* (a promotion based on
  this mod's promotion), or a change to a row another item edits, is emitted
  after it (`orderForGeneration` in `generate/order.ts`), and it
  emits XML files before SQL files so new civ/tech/text rows exist before the
  SQL clones and overrides that reference them.
- **Export targets.** The main process can export either into the project's own
  `build/` folder or into the user's Civ V `MODS` folder. It replaces a folder of the same name and version only when
  that is this project's own export, unchanged since. For anything else the app asks first, and what is replaced goes to
  the bin (`write.ts`).

## Where to make a change

Every item, new or a change to the game's own, is one item edit (`data-model.md`), every area has one spec, and every editor is drawn by one shell from a layout
held as data. A new game table therefore needs one spec, not an editor.

| You want to… | Go to |
| --- | --- |
| Offer a column of a table as a box | its words and group in `schema/tableFields/<table>.ts` (the one word source); a new item's box appears in its goal tab, a change's in its area |
| Offer a list (a child table) | its spec in `schema/childTables/<area>.ts` and its place in `schema/listPlacement.ts` (a new item) or `schema/changeListPlacement.ts` (a change); the one list field draws it |
| Add a whole new game table as a change area | a `TWEAK_TARGETS` entry in `schema/tweaks.ts`, its table fields and its lists; the change layout is built from them |
| Add a new kind of new item | `ComponentKind` and its component type in `types.ts`, a factory, its generator and validator (or the shared row ones) registered in `core/registry.ts`, and its layout in `schema/editorLayout.ts` |
| Move or add a box on a screen | the area's layout in `schema/editorLayout.ts` (tabs and slots in order); a part that cannot be a shared slot is a hook, registered by id in `renderer/src/editors/hooks/` (or `cloned/`, `civilization/`) |
| Write a game rule | once, in `validate/itemRules.ts`, over the item as it ends (`ItemView`): it runs for new items and changes alike |
| Change generated XML/SQL output | the relevant `generate/<kind>.ts` (and `emit/` for shared formatting) |
| Update what the app knows about Civ V | `schema/civ5data.ts` (curated) or regenerate `civ5db.generated.ts` via `npm run gen:civ5db` |
| Change filesystem/IPC behavior | the service in `src/main/` that handles the channel (the table in `desktop-app.md`) + `src/preload/index.ts` (keep the two in sync) |

A box is keyed by what it edits (`data-model.md`, "Keys of the boxes"): give a validation problem that key as its
`field`, and "Go to" finds the box; `tests/surface-reach*.test.ts*` check every setting on every surface.

See the other docs in this folder for the detail behind each of these.
