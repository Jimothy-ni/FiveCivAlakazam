# The desktop app (Electron + React)

The Electron shell adds two things the pure engine can't do on its own: a GUI,
and access to the filesystem. The rules of the game and the writing of
the mod are in `src/core`. The app has the standard three Electron layers.

## Main process: `src/main/`

The Node side. It owns the window lifecycle and **all filesystem access**; the
renderer never touches disk directly. `index.ts` is only the window and the
wiring point; each group of channels lives in its own service, and the rules
those services follow are in Electron-free files with their own unit tests.

| File | Holds |
| --- | --- |
| `index.ts` | The window (`contextIsolation`, no `nodeIntegration`, `sandbox`), the single-instance lock, navigation guards, the close/flush handshake, the menu, the headless smoke shot, and `registerIpcHandlers` (calls each service's `register…Handlers`, plus `civ5:detectModsFolders`, `civ5:leaderLines`, `shell:showFolder`, `app:flushed`). |
| `projectStore.ts` | Project IPC: create, open (picked or recent), save, close, recent list, startup auto-open. The only place that reads or writes `project.5cam.json`. |
| `projectFiles.ts` | Electron-free file helpers: atomic, durable project writes with a kept `.bak` and the permissions of the file replaced (a read-only one is refused), recovery from the backup, the save-payload check, asset path containment (`assetPath`, `realAssetPath`), and the clean-up: assets no component and no copy of the project uses, and scratch files of cut-off saves and imports, go to the system's bin. |
| `assetStore.ts` | Media IPC (import a PNG, save a file made or chosen in the window, read one back as a data URL), each checked against the window's open project and contained on its real path. |
| `saveMedia.ts` | Checks a picture, recording or packed file made or chosen in the window, and writes it into the project. |
| `pngInfo.ts` | Electron-free PNG checks before decoding: size read from the IHDR header, files over 64 MB or sides over 8192 px refused before any pixels are unpacked. |
| `exportService.ts` | Export IPC: `mod:export`, the remembered export folder and "Change…"; the folder picker and the secret-free failure diagnostic. |
| `exportRun.ts` | One export, Electron-free: build, zip if the profile says so, write atomically, report. Exports to the remembered folder; a picked folder is remembered only after the export worked. The mod's folder and the zip are each recorded with the project they came from, so another copy of the project asks before it replaces either. |
| `exportBuild.ts`, `exportWorker.ts` | The heavy part of an export (build, picture conversion, zip), in a worker thread of its own so the window never freezes. |
| `otherVersions.ts` | Finds other versions of the exported mod beside it (same mod id), for the export report. Read-only. |
| `inspectService.ts` | `mod:inspect` and `mod:learn`: pick another mod's `.modinfo` and read it. Read-only. |
| `otherModRead.ts`, `otherModWorker.ts` | That reading, in a worker thread ended after a minute or 1 GB, so another mod's files never freeze or kill the app. |
| `sourceInfo.ts`, `sourceInfoWorker.ts` | What a project's own map script or model file says, read when the project opens; a large one in a worker thread. |
| `jsonText.ts` | The text of a JSON file a person may have edited: UTF-8, UTF-16, or an old encoding (`core/fileText.ts`, which says when the letters are not certain). |
| `regularFile.ts` | One file of the user's own folder, refused when it is a pipe or a device, which would hold the app up for ever. |
| `projectCopies.ts` | Every copy of the project file in the project's folder, whatever it is called: the clean-up of unused files spares what one uses, and stops at one it cannot read. |
| `workerCall.ts` | One piece of work in a worker: its input, one reply, a time and memory limit (the export build uses it without one). |
| `inspectSources.ts` | Reads that mod's own files the bounded way, for what the report shows of them. |
| `otherModFiles.ts` | Reads the database files of a mod this one builds on, to learn the settings it adds. |
| `exportedNames.ts` | Puts the names an export fixes (each item's Type) into the project file before the mod is written; and one write of a project's file at a time (`inTurn`). |
| `closeGuard.ts` | What happens when a window is asked to close: hold it, have it save, then close or ask. Electron-free. |
| `closedOutput.ts` | The app goes on when whatever reads its printed lines has gone. Electron-free. |
| `smokeShot.ts` | The picture a development run takes of its window for a check. Electron-free. |
| `pageStopped.ts` | What happens when the window's page stops by itself: say so, and offer the project again. Electron-free. |
| `session.ts` | What the main process itself knows is open: the project folder per window, the folders an export wrote this session, and assets imported but not yet saved. Handlers never trust a folder path the renderer sends (`requireProject`, `mayShow`). |
| `ipcGuard.ts` | `trustedSender(e)`, which every handler calls first: only the app's own page may call in; returns the window id. |
| `windowPolicy.ts` | Electron-free window decisions: which environment variables a build obeys (`devRendererUrl`, `smokeShotPath`, development runs only), `isAppUrl`, the menu (no developer tools or reload when packaged), the background colour before the CSS loads. |
| `newProjectFolder.ts` | Electron-free: where a new project goes. Its folder is named after the mod (`core/exportNames.ts` `projectFolderName`: safe on every system, numbered when the name is taken) in the folder chosen for projects, else beside the last project, else in Documents, or by a name the person gave it; or an empty folder they chose is the project's own. It is made only when it is the one the window showed, and a chosen folder that is gone is said, never replaced by itself. `whyNotHere` refuses a place in another project, in an exported mod or in the game's own folders, at any depth and through links. |
| `settingsStore.ts` | App settings in a JSON file: the last export folder, the folders chosen for new projects and for the zip to share, light or dark, up to 8 recent projects, and which project folder each mod folder was last exported from (so a copied project asks before it replaces the first one's export). Tolerates a missing or damaged file; gives back what a newer version put in it; writes atomically and flushed; a failure is logged, never thrown into an export or an open. |
| `settings.ts` | The one `SettingsStore`, in Electron's userData folder. |
| `civ5Mods.ts` | Where Civ V keeps its user `MODS` folder per platform (see below). |
| `modsFolder.ts` | Whether a chosen folder is the game's MODS folder, by its place and what lies beside it; the one the person probably meant when it is not; the question asked then. |
| `civ5Game.ts` | The user's own Civilization V install, read-only: its `Assets` folder under the Steam libraries (on Windows also Steam's own folder from the registry, by reading only; the native Linux game's lower-case `steamassets/assets`), and the game leaders' dialogue: listed and read in a worker thread (`leaderLinesWorker.ts`, a second main entry in electron.vite.config.ts, started by `leaderLinesService.ts`) with a memory cap and a 15 s limit that terminates it; regular files only (`boundedRead.ts`), no linked folder or path outside the game, bounded listings; asks join a read in flight; a found answer kept for the session. Parsed by `core/schema/leaderDialog.ts`. 5CAM ships none of the game's text. |
| `folderNames.ts` | Folder names where letter case may or may not count: whether two paths are one folder, and a path of a mod made on Windows as the disk spells it. |
| `boundedRead.ts` | One file of a folder the user does not control, read defensively: a regular file by lstat, opened with O_NOFOLLOW and O_NONBLOCK, the same device and inode by fstat, a fixed buffer of limit+1 bytes. Used by the game reader and the MODS detection's libraryfolders.vdf. |
| `diagnostics.ts` | Structured, secret-free export diagnostics: stage, outcome, duration, counts, a sanitized error category; never content or paths. |

Every channel is an `ipcMain.handle(...)`:

| IPC channel | Does |
| --- | --- |
| `project:initial` | Loads a project passed on the command line / `FIVECAM_OPEN_PROJECT` env. Served once per run, so a reload cannot replace the project open since. Like `project:open`, reports `recovered` and `recovery` when the backup was used. It is only offered: see `project:confirmOpen`. |
| `project:confirmOpen` | The renderer took the project `project:initial` offered: it is now the window's open project. |
| `project:newFolder` | The folder a new project of this name would get (`newProjectFolder.ts`), for the window to show: with the person's own name for it, or the empty folder they chose itself, when they asked for that. When the folder chosen for projects is not there, or cannot hold them any more, it says so and names another, which is used only once the person agrees. Makes nothing. |
| `project:chooseHome` | "Change place…" beside it: picks and remembers the folder new projects go in; one that is, or lies in, a project, an exported mod or one of the game's own folders is refused, with why. With `instead`, the other folder `project:newFolder` named is used for this run. |
| `project:create` | Makes that folder, a `factory.newProject` and an `assets/` dir in it, opens it for the window and lists it as recent. For a project made from an example (`toFill`) the project file is left to the window's first save, once the example is in it, so one cut off halfway is no project. Refused when the folder the window showed is not the one worked out now. |
| `project:open` | Picks a project **folder** (so a project whose file survives only as `.bak` can still be opened) and reads it; when the backup was used, reports `recovered` and `recovery` (`reason`, technical `details`, and `damagedCopy`, where the damaged file was moved aside). |
| `project:recent` | The recent-projects list for Welcome, each with `available` (its file or backup exists). |
| `project:openRecent` | Opens a folder from that list; any folder not on it is refused, so the renderer cannot name an arbitrary path. |
| `project:forgetRecent` | Removes a folder from the list (its files stay). |
| `project:close` | Forgets the window's open project in the Session. |
| `project:save` | Checks the payload, writes the project JSON atomically, moves assets no longer used to the bin (sparing this session's unsaved imports), renames the recent entry. |
| `asset:import` | File-picks a PNG (starting in Pictures), checks its size, validates it decodes, copies it into `assets/<id>.png`, returns `ArtAsset` metadata. |
| `asset:saveMedia` | Saves a picture, recording or packed file from the window into `assets/`, checked for its kind (`saveMedia.ts`). |
| `asset:readDataUrl` | Reads an asset as a `data:` URL for `<img>` previews. |
| `mod:export` | Runs `buildMod` + `writeModToDisk` for a chosen **export profile** (`core/exportProfiles.ts`: into the game, without pictures, build folder, zip to share). MODS-folder profiles export to the remembered folder, asking only the first time; the zip profile also writes a `.zip` (`core/vendor/modules/zip.ts`, made before anything is written, without the two files that are for the maker alone). Returns an `ExportReport`. |
| `mod:exportFolder` | The folder MODS-folder exports go to, or null until one is chosen. |
| `mod:exportFolderPlace` | Whether the game reads mods from that folder, and if not, its MODS folder when it is known (`modsFolder.ts`). |
| `mod:chooseExportFolder` | "Change…": picks a new MODS folder and remembers it. A folder the game does not read is asked about first. |
| `mod:zipFolder` | The folder the zip to share goes in (null: beside the mod in the project's build folder), and whether it is there now. An export asks again when it is not. |
| `mod:chooseZipFolder` | Picks and remembers that folder, or goes back to the build folder; gives the place after it. |
| `civ5:detectModsFolders` | The Civ V `MODS` folders found on this machine (`civ5Mods.ts`), most likely first: a hint, the user still picks. |
| `civ5:leaderLines` | The game leaders' own dialogue, read from the user's own Civilization V install (`civ5Game.ts`: the Steam libraries, only the LeaderDialog folders, bounded, read-only); a found answer kept for the session; `found: false` with a plain reason otherwise, asked again on "Look again". 5CAM ships none of the game's text. |
| `mod:inspect` | File-picks an existing mod's `.modinfo` and returns a read-only `inspectModinfo` (`core/inspect.ts`) report. Never writes or converts. |
| `mod:learn` | File-picks the `.modinfo` of a mod this one builds on and returns its id, name and the settings its database files add (`core/otherMods.ts`). Read-only. |
| `shell:showFolder` | Shows a folder in the OS file manager: only the open project or something an export wrote this session. |
| `app:theme` | How the app looks: `light`, `dark` or `system`. |
| `app:setTheme` | Sets it (`nativeTheme.themeSource`), at once, and remembers it. Set before the window is made, so it never opens in the wrong one. |
| `app:flushed` | The renderer's answer to `app:flushBeforeClose` (see closing, below). |

Main also **sends** two messages: `app:flushBeforeClose` (see closing, below) and `project:offered`, when a project file is
opened while the app already runs. `tests/ipc-docs.test.ts` keeps this table and the handlers the same.

Notable details:

- **Closing the window.** The window's `close` is held: main
  sends `app:flushBeforeClose`; the preload runs the handler the renderer
  registered with `onCloseRequest` (autosave's `flushSave`) and answers
  `app:flushed` with whether everything is saved, or with what failed meanwhile (`FailedMeanwhile`: its words, and whether an export is in it). Saved: the window closes. Not
  saved, or no answer within 10 s: a dialog offers "Keep the window open"
  (default) or "Close without saving". Closing the window also closes its
  project in the Session. A save that is only slow offers to wait longer; that question goes by itself when the save
  ends, and what came of it counts; the next question waits until it is off the screen (a second at most). A question
  that cannot be shown keeps the window open.
- **What an export fixes is saved first.** The items' names in the game's database are fixed at their first export. Once
  the new mod is whole and staged, `exportedNames.ts` writes them into the project file, and only then does the mod take
  its place; a project that cannot be saved is not exported. A save the window sent before it took the names gets them
  too.
- **Closing a project.** "Close project" (`ProjectControls.tsx`) sets
  `closing`; `useProjectAutosave` waits for a running export and for files still being added
  (`exportsInFlight.ts`), flushes, then calls `project:close` and
  returns to Welcome, or stays open if the save failed.
- **A file that fails while closing.** Every way a file comes in is counted with `trackFile`, whose promise resolves with
  what to say when it fails. A failure while a close waits holds the close, though all is saved: the project asks in a
  dialog, and for the window `app:flushed` carries it and `closeGuard.ts` asks. An export that fails meanwhile is
  told the same way. Work that goes on after its box was left (a picture being read) still lands in the place it was meant
  for, unless another was chosen there; when it cannot, `useSayIfGone` says so over the editor. With both asked to close, or the window twice, only the window's latest request answers
  (`beginClosing`), so each failure is told once, and never by an answer nobody takes.
- **Work open and not used yet.** A recording chosen and trimmed but not used, or a picture being drawn in the designer, is
  not in the project, so saving does not keep it (`unusedWork.ts`). A recording stays open while its tab, its part or the
  page is left; closing the project or the window asks first, in the same dialogs, with `unused` set.
- **A page that stops.** When the window's page dies (out of memory, most often), main hears `render-process-gone` and
  `pageStopped.ts` says so in a system dialog and offers the project as last saved, the start page, or closing. The project
  is offered to the fresh page as a second launch's is. A picture's size is read from its header
  (`core/art/pictureHeader.ts`) before it is decoded, so one over 8192 pixels never gets that far.
- **A part of the page that cannot be drawn.** An error while drawing would empty the window without a word, and take the
  answer to a close with it. `Stopped.tsx` stands round the open editor, round the open page and round the preview (the
  side list stays, and another part opens), and once round everything in `App` but the autosave, so what was typed is
  saved and the window closes. It says what happened in the words of a page that stops (`core/stoppedWords.ts`), with the
  error folded away, and offers the project as last saved or the start page. An error in the reducer or in the items the
  lists offer (`state.tsx`) is kept in the state and thrown inside those bounds.
- **Single instance.** `app.requestSingleInstanceLock()`: a second launch quits
  and focuses the first window, so two processes never write one project.
- **Navigation guards.** `will-navigate` is refused for any URL but the app's
  own page (`isAppUrl`), new windows are denied, `<webview>` attachment is
  refused, and `trustedSender` refuses IPC from any other frame. A packaged
  build ignores `ELECTRON_RENDERER_URL` and `FIVECAM_SMOKE_SHOT`.
- **Path-escape guard.** Asset paths resolve under `<projectDir>/assets` on
  their real path and throw if a name or link would escape that folder.
- **Project loading.** `readProjectAt` runs the parsed JSON through
  `core/migrate`'s `loadProject` (envelope check, version-by-version migration,
  identity freezing), refusing only a project from a *newer* app; a damaged
  or missing file falls back to the `.bak`.
- **MODS auto-detect.** `civ5Mods.ts` knows where Civ V keeps its user `MODS`
  folder per platform: Windows Documents/OneDrive, and Linux native (Aspyr) plus Proton/Steam Play prefixes (appid 8930, incl.
  Flatpak Steam). The path-building is a pure, unit-tested function of
  platform/home/env.
- **Headless smoke test.** In a development run with `FIVECAM_SMOKE_SHOT` set,
  the window screenshots itself once the start page, or the project the run was given, has drawn, and exits; with
  code 1 when there is no picture (after 30 seconds at most).

## Preload bridge: `src/preload/`

The narrow, **typed** API the renderer is allowed to use, exposed via
`contextBridge.exposeInMainWorld('fiveCam', api)` in `index.ts`. The contract is
`api.ts` (`FiveCamApi`, `ExportReport`, `OpenedProject`, `RecentProjectInfo`).
Each method is a thin `ipcRenderer.invoke` wrapper; `ipcError.ts` takes
Electron's "Error invoking remote method" wrapper off a failure so the renderer
shows the handler's own message. `onCloseRequest(handler)` registers the close
flush and returns an unregister function. The renderer augments `Window` with
`fiveCam: FiveCamApi` in `state.tsx`. **When you add or change an IPC channel,
update `api.ts`, `index.ts` here and the main-process handler together**; the
`FiveCamApi` type fails the type check when they differ.

## Renderer: `src/renderer/src/`

A React 19 app. Browser-safe `src/core` modules are imported **directly** here
(no IPC) so validation and the live preview run in-process.

### `state.tsx`: app state
A `useReducer` store (`AppState`: the project and its folder, what is selected, and the numbers of the last edit and the
last save, so an edit made during a save still counts as unsaved) behind a `StateProvider` / `useAppState` context. The reducer is where in-memory project
mutations live: `setProperties`, `addComponent`, `updateComponent`,
`removeComponent`, `addAsset` and `select`. **`removeComponent`** also
**unlinks** any unit/building/improvement whose `ext.availability` pointed at a
deleted civilization, so no reference is ever left dangling.

### `history.ts`: Undo and Redo
`reducer` passes every action's result to `remember`, which keeps the state before each step: the project, the links
waiting for a name, the Deleted list and what the Undo offers beside a change hold. States share what an edit left alone, so
a step costs little and Undo is exact for any action, new ones included. An editor has nothing to do for it.

- **A step** is all one press sends (`presses.ts` gives each action the `press` it came from: the browser event being handled,
  the name of the control, and which one it is in its `data-field`). Typing falls into runs: a new one begins after a second's pause,
  a new line, a paste, a change between typing and deleting, a moved caret, and at the next word after 30 letters. An action
  that leaves the project as it was is no step; nor are those in `NO_STEP` and a change's own search text.
  A new action that changes the project without anybody asking for it belongs in `NO_STEP`.
- **One history for the project.** A rename or a delete changes several items, so a history per item could not be
  taken back in order. `travel` returns to the page, item and tab of the step; `UndoRedo.tsx` marks the box and says what was done.
- **Exports.** What an export fixed since (`exports`) is put into an older state when it comes back, links following.
- **Files.** `historyFiles` names every file a step may need, and each save leaves those in the folder.
- **Text boxes.** The project's boxes have no undo of their own: Ctrl+Z, the button and the Edit menu (`app:history`, in place
  of Electron's roles) are the same history, with one Redo. Chromium has one undo list for the whole window, which takes back typing in
  other boxes; `undoInOwnBox` uses it only where the words are not the project's (a search, a dialog, an open picker, a
  name typed for a button), and only for typing of this visit.
- **A value not saved yet** marks its box with `data-draft` (a number box, a colour's code, an open picker). The Undo button
  names it. Leaving the box refuses or saves it, and a refusal is the Undo: nothing before it goes. A new box that saves on leaving
  needs the mark.
- **What is shown** is the control itself: `showControl` finds it by its name among those of its field, opens its folds, marks it
  and keeps it in view for a second, since a notice may come with the change. The rules page opens the rule's topic (`RuleBrowser.tsx`).
- An Undo button beside a change (below) is a step too, unless it is pressed straight after that change: then it counts as
  undoing it, so Ctrl+Z does not bring the change back. It is known by its name, which starts with "Undo".

`tests/undo-every-editor.test.tsx` uses each control of every editor and page and undoes and redoes it; `undo-history.test.ts`
has the rules and a run of random edits; `undo-keys.test.tsx` the keys and buttons.

### `App.tsx`: shell
The top-level layout, in the app's own style (see "The style of the app"
below): a `Welcome` page (new/open project, inspect a mod) when no
project is loaded; otherwise a top bar (app name, project name, Undo and Redo,
save status) over a split view (`rj-split`) with the side column (`Sidebar.tsx`: the
four fixed places (Mod properties, Game rules, Maps and media, Look up the game), then **Your mod** with **Add to your mod**, then Export and Settings), the selected
editor and the preview rail. For the chooser and the Game rules page,
and for Look up the game, `App.tsx` uses the two-pane layout. It keeps project navigation and lets
`StartPanel.tsx` or `RuleBrowser.tsx` use the rest of the window. Inside a
component, the same rules editor keeps the three-pane layout. Check both the keyboard cycle and skip links when changing which
panes are available.

The Create groups describe user goals. The two building starts share a saved
component type. `openStart.ts` applies the selected defaults and focuses the
initial field. A test that derives the number of goals from component kinds
would miss the world wonder. The committed availability determines the label
in the editor, component list and preview. The sidebar passes the mode into
each memoised row so an unrelated keystroke leaves the row alone.

The side column is a panel (`rj-panel`).
Components and Export are open initially. Each heading controls its own body
through `aria-expanded`. Desktop scrolling is independent. Keyboard shortcuts
reveal the relevant section before focusing a control inside it. The shell manages autosave
and export. A message that floats over the page (`ExportMessage.tsx`) reports the export result: what happened, the one next step
(`core/exportProfiles.ts` `firstStepAfterExport`), Open folder and Dismiss, with everything else in one fold, "Details",
and any failure's own text under "Technical details". `useClearOfMessages` scrolls the control in use out from under it. It sits in the one dock at the end of the editor pane, so
it floats while you scroll and leaves the last button free; where the panes stack, the dock stays in the window.

Look up the game is topics, a list and the chosen item side by side. `GameTables.tsx` is the page: the topics, the list, the search and the steps
back and forward. A place is what the list holds, the search and the chosen row; a move by an arrow key takes the present step, a press
makes a new one. `App.tsx` holds the place while another page is open. `GameItemDetails.tsx` draws the chosen item, and `tableBrowser.ts` holds
the data: names, topics, groups, figures, the search index and the links. An item is linked both ways, and a unit or building
through its class too, because a beginner never sees the class. All rows are on the page, so that the arrow keys, Home and End reach them;
`content-visibility` keeps the longest list (1,703 rules) quick. `ChangeGameItem.tsx` has the kinds of item in one column and the items of a kind in the next (`rj-pick-columns`).

The one pane shows every editor and page: `PanePlace` (App.tsx) opens each at its top, and a page where it was left; Game
rules also keeps its topic and search. The focus goes back into a part without moving it (`preventScroll`). What is out of
sight in the side list and in the preview's "What it does" is not laid out (`content-visibility`), and a side row answers
`checkVisibility` itself, since `browse-list.js` asks every row: opening a part lays the window out several times, and with
hundreds of parts these two were nearly all of it. The side list and the preview also have `contain: size` beside the form, so
that a change in the form does not go through them. A browser gives a screen reader nothing of what is inside an element that
is skipped this way: each such row has its words as its `aria-label`, and the headings of the preview stand outside the skipped
part (`tests/pages-and-lists.test.tsx`).

Every search folds its words with `foldSearch` (`ui.tsx`), the game rules' with `normalise` (`ruleTopics.ts`): capitals and
accents, and the signs that look alike (`plainSigns`, `core/format.ts`), so that a name typed with ' finds the one with ’.

The four places of the side list are links as wide as the column (`rj-place rj-slim`). The parts of the mod are rows of a list (`rj-browse-row`). `browse-list.js` makes each list one stop for Tab: the arrow keys, Home
and End move through it and open the row they reach.

`ProjectControls.tsx` holds the project-level controls the shell places: "Close
project" in the top bar, the notice that a backup copy was opened
(`OpenNotice`, at the top of the editor: the reason, "Its backup copy from the save before
was opened instead", the name of the kept damaged copy, and the technical details
folded away), and the lines in the side column's Export section that say where an export and a zip go
(`ExportFolder`, `ZipFolder`, with Change…). The start page is `Welcome.tsx`: `NewProject.tsx` (the folder shown before
it is made, and the dialog for a project made from an example), `YourProjects.tsx` (Open project folder…, the recent
projects with Open and Remove, "Not found" for a missing folder; three show at first) and `ExampleCards.tsx`, which
"Add to your mod" uses too. `useProjectAutosave.ts` and `useProjectExport.ts` hold autosave
(debounced, revision-safe, flushed on Ctrl+S, close and unload) and export.

Delete is at the foot of each editor (`editors/registry.tsx`
`DeleteComponent`): a full-size danger button, then a dialog of the app's own (a native
modal `<dialog>`) that names the thing and what happens to what links to it.
Cancel is focused first and Enter no longer confirms from anywhere.

### `editors/`: one editor shell for every kind and change area
One shell, `editors/AreaEditor.tsx`, draws every new kind and every change area from its
placed layout (`src/core/schema/editorLayout.ts`: per area, its tabs and, in each, its slots in order). The shared
slots have one renderer each: the name and "Based on", "What it keeps", one box over a column in its `columnWords`
words (`OwnColumnBox`), one fold per group of its table, a group's boxes in place, a fold of slots, the list field
for the lists the placement puts on a tab (`PlacedLists`), one text box and one image picker (`IconPicker`; for a full
picture, `PicturePicker.tsx`: its fit, "Fit inside" or "Fill", and a preview of exactly what export writes that opens
full size in a dialog). The parts that stay
bespoke are hooks, registered by id in `editors/hooks/` (a file per kind, a change's in `tweak.tsx`), `editors/cloned/` (the cloned kinds) and `editors/civilization/` (its leader, look, colours, ability,
uniques, names, start and AI). Each tab's `fields` (problem markers, "Go to", the reach checks) come from its slots,
hooks included; the table's goal tabs are merged in by `withGoalTabs`. `editors/registry.tsx` renders the shell for
a selected component; `editors/index.ts` re-exports `ModPropertiesEditor`. The ability tab of a civilization is a
**goal-first unique-ability builder**: the trait effects are sorted into one fold per goal ("Extra yields",
"Military", …), each with the ability's own boxes, lists and settings for that goal and a count of those set.

**Every column has a friendly field.** The words, groups and goal tabs of every
gameplay table's columns live in core, one file per table
(`src/core/schema/tableFields/`): its `featured` columns (owned by a control of
the layout: identity, the boxes of its own row, the texts and art) and `groups`,
where every *remaining* column is hand-placed into a themed goal tab as a typed
box (number / Yes-No flag / choice / text). There is no raw "add a column" picker
in any editor. `editors/tableFields.ts` turns the data into tabs: `withGoalTabs`
merges an area's own tabs with its table's goal tabs, each group a folded
Disclosure whose boxes mount only while it is open, the rest in one "More
settings" tab, so no editor shows more than six tabs (the most a row of tabs shows).
`tests/table-fields-coverage.test.ts` fails if any column is left uncovered,
listed twice, or doesn't exist, so every column keeps a box.

Every panel shares the same scaffolding from `editors/shared/` (`widgets.tsx`, `fieldEditors.tsx`, `columns.tsx`, `options.ts`): `EditorShell`
renders the `.editor` frame, the head and the page, and `TabbedEditor` wraps it around a
`Tabs` (the shell gives every slot and hook its component, `cols`/`setCols` and `update`). A tab's worth of friendly fields is described as data (`ColumnGroup`) and
rendered with `ColumnGroupSection`, built on the typed
`ColumnNumberFields`/`ColumnSelectFields`/`ColumnTextFields`/`ColumnFlags`
renderers. `editors/shared/` also holds the reusable sub-editors and form
state, and the picker hooks that add the project's own items as "Name (this
mod)" (`useTechOptions`, `useProjectUnitOptions`, `useProjectBuildingOptions`,
`useProjectResourceOptions`); dropdown options come from `schema/catalog.ts` and `schema/tweaks.ts`.

**Make one here.** A list or picker whose data says `make` (`childTables/`, `tableFields/`: a place that gives a
promotion or a free unit) offers "Make a new promotion" (`shared/MakeNew.tsx`): the item is added and chosen there in one
press. Opening it from there passes `from` to `select`, and `cameFrom` in the state gives it a "Back to" that leads to the
same list. What was made, and what the box held before, is in the state (`made`), so its Undo is there after the way back
too, while the box still holds the new item. `tests/make-new-here.test.tsx` fails for a new place that gives a promotion without it.

**Undo of one thing.** Beside the history (`history.ts`), which takes back the last change, a press that writes over several values offers to put them back later too, with `UndoNote` and one of the hooks in
`shared/choiceUndo.tsx`: `useReplaced` for a set of values, `PutBackFile` for a picture or recording. `undoing.ts` has the
one rule: only what the press changed and nobody has changed since is put back. What is one thing goes back whole or not
at all: a square's column and row (`useReplaced` with `whole`), a picture and its crop. A picture an Undo takes out is
offered in turn. Each area a change was pointed at has its own memory (`ChoiceMemory`), since places share their names. `keepFiles` spares the file meanwhile.

### `PreviewPane.tsx`: what the mod does
It reads the one shared analysis (`analysis.tsx`, below), made again after every
project change, and shows, byte-for-byte, the text files that will ship, plus the
validation issues. The "What this mod does"
tab is **grouped by component** via `core/preview.ts`'s `groupGeneration`: each
component lists its plain-English explanation, the Civ V registry methods it uses
(with how many entries each writes), and the files it produced (click to open
it in the Files tab); shared files (text, icon atlases) get their own group. The
rail has four tabs (What this mod does, Health, Troubleshooting, Files); the
Files tab picks one generated file from a drop-down rather than one tab per file.
Because `generateMod` is a pure browser-safe function, this preview is exactly
what exports (binary DDS files and `.modinfo` checksums are the only things
produced later, at export time). If generation throws, the pane shows the error
instead of crashing the app.

It never leads: all of it is in the sans and no larger than the form's own words, and it has a third of what the side
list leaves, the form the rest.

### `ui.tsx`, `styles.css`, `main.tsx`
`ui.tsx` holds shared presentational components (`ConfirmDialog`, `Tabs`,
`Field`, `TextInput`, `NumberInput`, `Select`, `LazyDisclosure`,
`TechnicalDetails`, …), each written with the classes of the app's style. `Select` renders a native
`<select>` for short lists but **auto-upgrades to a searchable `Combobox`** (its list opens on a press,
an arrow or typing, not when the focus comes to the box; a choice is taken when the press on it is let go, by
Enter, or by leaving the box with its whole name typed; `pickerPlace.ts` puts the list over the box where there
is no room under it; a list with a search box, `rj-picker`) from `SEARCHABLE_THRESHOLD` (8) options, counting all groups, so the
large Civ V reference pickers become type-to-filter fields with the same
`value`/`onChange` contract. The chooser and the editor get leader labels from
`useItemGroups.ts`. Showing game names changes the labels and preserves the
stored keys. In an open picker, the highlighted option carries
`aria-selected`. Escape restores the saved choice and lets the user type a new
search straight away. Two items of a mod can have one name and then one value, so the choices are keyed by place
(`choiceKeys` in a list of ticks). A key held down presses a button once (`pressOnce.ts`): a Remove gives the focus to the
next one. A single section gets a heading. Editors with two to six
sections use the shared tab list. `main.tsx` is the React entry point that mounts `App`
inside `StateProvider`.

### `analysis.tsx`: one analysis, problems where you work
`AnalysisProvider` (in `App`) runs `analyzeProject` once per project change and
shares it. The side list, the editor and the preview rail all read it, so they
never disagree, and an edit is analysed once instead of being validated again by
the side list. The letter typed is drawn first, the analysis after it. React cannot interrupt an analysis once it
runs, so in a mod of 100 parts or more (`LARGE_MOD`) it waits until the mod is left as it is for 150 ms; the first
analysis of a project never waits. The rail draws again only the parts and problems whose content changed
(`ExplainGroup` and `ProblemRow` in `PreviewPane.tsx`). `tests/shell-render-cost.test.tsx` counts all of this, and
`tests/large-project-growth.test.ts` what one analysis reads: a check that goes through every item for every item fails
it. Gather what it needs once per pass instead (`oncePerPass` in `core/itemView.ts`). On the analysis:
- each component in the side list carries an error or warning count;
- `EditorShell` opens each editor with that component's own problems. Issues
  whose `code` an editor shows in place are left out (`prefix-changed`, shown with
  its buttons in Mod properties);
- each problem in the rail has "Open <name>";
- a blocked Export offers "Show it" or "Show the first".
- a problem in an editor has "Go to", which opens the tab (and folded group)
  holding the field named by the issue's `field` and focuses it; a field is
  found by its `fieldKey` (`data-field`), the key of what the box edits
  (`data-model.md`, "Keys of the boxes"). `tests/surface-reach-goto.test.tsx`
  checks that every field a tab declares is a control keyed exactly by it.
Every one of these moves focus to the opened editor's heading (`focusEditorHeading`),
as Delete does.
It can be behind by a moment (`of` is the project it is of), so an export asked for meanwhile goes on: it checks the project itself.

### `terms.tsx`: marked words and their tips
`core/glossary.ts` explains each word of the game and of 5CAM once; the comment above an entry says where its facts were
read. `core/glossaryMarks.ts` finds those words in a text: whole words with their plurals, once per text, three at most,
never inside quotation marks, a game item's name or a name the project uses. Draw a plain text with `<Words text>`, and a
note written in JSX with `<Terms>` around its content; not inside a label, a button, a heading or a live region.
The name of a box is marked by `Field` itself (`NameWords`): each entry in one name on the page, the first that has it, and not
where the hint under it marks it already. A press on such a word goes to the box, as on the rest of the name; pointing at it and F1
open its tip, which stands at the end of the field, so that its text is not part of the name. `PlainNames` leaves the names in the
game rules and in what computer players' lists hold as they are.

`Tip` draws a `rj-help` button, and after it the tip, which is put on the page when the word is first
pointed at, focused or pressed, and filled only while it is open. Opening, keeping open and Escape are
`public/house/house-tips.js`. `tipPlace.ts` says where a tip lies: beside its word (an inner one beside the tip around it),
on the first side inside the window that covers neither the box it is about, an open list nor another tip, else just past
the thing in the way. It is set as a distance from the word with `anchor()`; the browser's own fallbacks are off, since
they put tips over their own word and moved kept ones. An open tip moves only when its place is no longer free. `tipKeep.ts` keeps a kept tip while its own field is pressed, and has Escape close
what was opened last, a picker's list or a tip. A word under a box is no Tab stop; F1 (`helpKey`) goes to it and back.
Elsewhere the first marked word of a text is one, and F1 goes to its next ones; `AsOneText` makes many lines one text.
`tipKeys.ts` keeps Tab out of tips: what is in one is a stop only while the focus is in it, which takes an Enter on its word.

**The head of an editor is low** (`EditorShell`, `.fc-head`), so the first box stands in the upper half of the smallest
window. The title is the item's name, its kind after it set lighter. The folds "Still to do" and "Change target or
rename" stand on the title's line while closed (`display: contents` on the fold, so its title stays where it was pressed
and its body takes the next row). The intro is `fc-intro`, one size and colour on every page. A long note on a tab goes
through `Intro`, with a line break in its text where it is split; a single tab called "Basics" shows no heading.

**What is chosen is in view.** A list that scrolls on its own and has a chosen row calls `useChosenInView`
(`chosenInView.ts`); tick boxes stand in `TickGrid` (`ui.tsx`), which opens at the first ticked one. It scrolls the list
again until its rows have settled, since `content-visibility` guesses the heights of those out of sight.

**Every box has its name in sight**, as a `Field`'s name, a column's heading or a legend; a placeholder is not a name.
An entry of several boxes is an `EntryForm`. A search box over its list is the one exception.

A setting whose label ends with "(no effect)" is moved to its table's "Rarely used" group (`idleBoxesLast`).

`core/hintParts.ts` splits a hint where its writer did, at a line break: `Short words.\nThe rest.` shows the short words
under the box and opens the rest from "More". Without a break all of it stays: nothing is guessed from the words. Put hints
together with `joinHints`, not with `+`: it keeps what stays of each part in sight and the rest behind "More". The
paragraph under an editor's heading is split the same way, and "More" unfolds it in place.

How to write a hint:
- What stays is one short sentence that lets a newcomer fill in the box, at most 118 characters. For a number, which way it
  works: "Higher: borders take the tile later."
- Not what the label says, and not the value that the empty box shows ("Keep (25)"). A number that means something of
  its own stays: "0: never", "-1: no limit". A rule's "Game value 25." comes by itself once the box shows another number.
- Limits, warnings and "Not tried in a game yet" stay, in as few words as they take.
- The rest says only what the line does not. It is read with the line in sight, so it may lean on it ("It is added to the
  tile's value"), in whole sentences, but never says a sentence of it again, nor most of its words. The first word of the
  rest must be clear when the two are read as one text, as search and lists show them.
- A rest of 40 characters or fewer goes into the line while that stays within its limit. A rest that adds nothing goes.
- What a game name says wrongly goes into the rule's `nameNote`: it is said beside the name, for those who see it.

`tests/hint-parts.test.ts` holds these, with the few sentences that share many words with their line and why.
`tests/fixtures/hints-stay-and-move.txt` lists every hint with what stays and what opens from "More"; write it again with
`UPDATE_HINTS=1` and read the difference.

### The style of the app
Every screen uses one style: plain CSS over design tokens.
`src/renderer/public/house/` holds `theme.js` (loaded first in `index.html`; it
sets light or dark from the system setting, which Electron gives as the one chosen in the app: `ThemeChoice.tsx`, `app:setTheme`), `tokens.css` (colours, spacing, type, and the two fonts in `fonts/`),
`bundle.css` (every `rj-` class: buttons, panels, dialogs, tabs, lists, and the drawn icons), `browse-list.js` (the
keys of a list) and `house-tips.js` (tips).
These files are kept as they are. The licences of the fonts go into `THIRD-PARTY-NOTICES.txt` (`npm run notices`). Use their classes and
tokens before writing new CSS, and keep app-specific layout in the renderer's own
stylesheets. The style also sets the gaps: put `rj-form` on what stacks fields and headings, and add no margin of your
own. It draws the plus of an add button and the arrow of a fold or a menu, so type neither; `ArrowWords` (`ui.tsx`)
draws the arrow in "8 → 12". Sizes of text are in rem times `--text-scale`. The full-width TopBar sets `--page-max: none`. The split view's
`rj-wide-rail` shares space between the editor and generated files.

To see the interface without Electron, `npm run preview:web` serves the renderer
in a browser with a stub of the preload bridge and a sample project
(`tools/web-preview/`; `?project=none` starts on Welcome, `?theme=dark|light`
forces a theme). Nothing is saved or exported there.

The page's content policy (`index.html`) allows styles from the app's own files only, and style attributes for values
such as `--cols`. While developing, Vite puts the stylesheets in as style elements; `electron.vite.config.ts` allows
those then, and only then.

## Build tooling for the app

`electron.vite.config.ts` configures three electron-vite targets: `main` and
`preload`, and `renderer` (with the React plugin).
`tsconfig.json` covers `src`, `tests`, and the vite config under strict mode
(`noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`).
Packaging is handled by `electron-builder.yml`: see
[build-and-test.md](build-and-test.md).
