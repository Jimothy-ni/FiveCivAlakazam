# Data model

Everything the app writes into a mod is derived from one in-memory object: the
**`ModProject`**, defined in [`src/core/types.ts`](../../src/core/types.ts).
Its comments say more than this page, which is a map of it.

## `ModProject`

```ts
interface ModProject {
  formatVersion: number;     // CURRENT_FORMAT_VERSION; older files migrated up on load
  properties: ModProperties; // name, GUID, version, expansion requirements, …
  components: ModComponent[]; // the actual mod content
  assets: ArtAsset[];        // imported media metadata, with bytes in assets/
  pack?: ProjectPack;        // files, targets and ordered direct table changes
}
```

Loaded files are run through `core/migrate.ts` (`loadProject`), which validates
the envelope, applies version-by-version migrations, and upgrades earlier shapes. Export freezes database
identity. `CURRENT_FORMAT_VERSION` (16) is the current shape; what each
older one lacked is under "The formats" below. 0.6.2, the first public version, saves format 16. Older formats are
from before it: 14 was a development format, read as format 15 (`DEV_FORMATS`).
`tests/format-history.test.ts` keeps a saved file of every older format
(`tests/fixtures/format-history/v<N>.5cam.json`, the development ones under `dev/`). A format-9 file is read through
the frozen copy of that shape in `core/format9.ts`.

A project is persisted as **`project.5cam.json`** in a folder, with the imported
files sitting next to it in an `assets/` subfolder. Because the project is plain
JSON, it is diffable and shareable; because the bytes of art live as ordinary
files, the whole project is a normal folder you can zip or commit.

### `ModProperties`

The `.modinfo` manifest fields: `name`, `teaser`, `description`, `authors`, a
positive integer `version` (bumped per release), a stable `guid` generated once
at project creation, the save/multiplayer/hotseat support flags, and
`packages`: a choice per expansion or pack of the game (`auto`, the default,
requires it when something in the mod needs it; `require`; `dontRequire`), by
the ids of `DLC_PACKAGES` in `schema/packages.ts` (format 11; before it, two tick boxes). A new project requires Brave New World: the schema data is its.
What the mod's parts need is collected by validation (`packageNeeds`), from the
same checks that warn about a part a player without the package lacks.

### `ArtAsset`

Metadata for one imported file: a local `id`, the `fileName` inside `assets/`
(`<id>.png` for a picture, `<id>.wav` for a recording, `<id>.pack` for a file under Maps and media, whatever its
kind), the user's original file name (for display), `width`/`height` (0 for what is no picture), a recording's
`duration` in seconds, and an `emblem`'s settings, so the icon designer can open it again.
A picture becomes a game-ready DDS at **build time**, not on import: the project
keeps the PNG.

## Components

Every component is one **item edit**: a new
row of a game table, or a change to one of the game's own rows. There is no
stored `kind`.

```ts
interface ItemEditBase {
  id: string;          // project-internal id (newLocalId), for cross-refs
  area: Area;          // a new kind ('unit', 'promotion', …) or a change area ('unit', 'defines', …)
  row: ItemRow;        // { new: base } | { new: base } copied whole | { new: null } | { existing: type }
  name: string;        // display name (free to change)
  dbName?: string;     // stable SCREAMING_SNAKE fragment for the DB Type; frozen on save
  columns: Columns;    // its row's columns it sets, by column name
  lists?: Lists;       // its lists (child tables): rows added, removed, ordered
  texts: Texts;        // its words, by the column the game reads them from (Help, Civilopedia, …)
  assets: Assets;      // its images, by place (icon; a civilization's alphaIcon, dawnOfMan, map; a building's wonderSplash, new or a change; a leader's icon and scene in ext.leader.assets)
  translations?: Translation[]; // optional: its words in the game's other languages, each keyed by its text's role ({ITEM}, {LEADER}, … in its text key) with the English it translated (src/core/languages.ts)
  ext: …;              // the area's own parts (who can build it, a technology's "Leads to", …)
}
```

- `kindOf(c)` is the area of a new row, or `'tweak'` for an existing one;
  `isNew(c, k)` and `isTweak(c)` narrow the union.
- `row` says where an unchanged value comes from: `BasedRow` (a new item based
  on a game row, which may start with none of that row's effects:
  `noCopiedEffects`), `CopiedRow` (an improvement or era, copied whole),
  `FreshRow` (`new: null`: a technology or civilization, written fresh) or
  `ExistingRow` (a change; `''` for the global rules, whose `columns` are rule
  names). A blank keeps the base's or the game's value; `null` sets nothing.
- A **new civilization** is three linked edits: its own row, `ext.leader` and
  `ext.ability` (each a `LinkedEdit` with its own name, columns, texts and
  assets). Its colours and "Looks like" stay in `ext`. A civ's unique unit,
  building or improvement is not stored on the civ: the link is each child's
  `ext.availability.civilizationComponentId`.
- Each area's spec (`core/schema/areas.ts`, `areaSpec`) gathers what an item of
  it holds: its table and columns, its placed lists, its texts and images, what a
  new one copies and its own parts.

`id` is how components reference each other inside a project. The Civ V database
**`Type` string** (`CIVILIZATION_ATLANTIS`, `UNIT_SKY_FORTRESS`, …) is derived
via `ids.ts`'s `componentTypeName` from the component's stable **`dbName`**,
generated from the display name when the component is first saved and then
**frozen**, so the display `name` can change freely without moving the database
identity a mod, save game or dependent mod relies on. Two components that
resolve to the same `Type` is a validation error.

### Keys of the boxes

Every box of an editor is keyed by what it edits (`fieldKey`, `data-field`; the
key a `ValidationIssue.field` names, "Go to" finds and a tab's `fields` list):
a column by its name, a list by its table, a text by `texts.<column>`, an image
by `assets.<place>`, "Based on" (or a change's row) by `row`, an area's own part
by `ext.<part>`, a linked edit's by its path (`ext.leader.name`,
`ext.ability.texts.Description`), the change area by `area`. A bespoke control
over several of those is keyed by its own name (`whoseLand`, `cityLook`,
`startBias`, `uniques`). Their words are in `core/schema/fieldLabels.ts`.

### Availability unions

Units, buildings and improvements each have an `ext.availability` union deciding
who can build them (everyone, one civilization of this mod, a world or national
wonder, nobody but given free). `civilizationComponentId` points at a
civilization component's `id`; the renderer's reducer unlinks these when a
civilization is deleted (`state.tsx`'s `removeComponent`).

### Changes to what already exists

A change (`row: { existing: type }`) is a pure table edit (SQL `UPDATE`) of one
row the player's game has: its `columns` are UPDATEs, its `lists` add to and
remove from the row's lists, its `texts` (a new name, description or other words)
are written under text keys of its own. Because a change is an in-place UPDATE,
it inherits the player's game version and does nothing when it names content the
player does not own.

## Output types

The engine's outputs are also defined in `types.ts`:

- **`BuiltFile`**: one file in the finished mod: `path`, `content`
  (`string` for text, `Uint8Array` for DDS), and the `importIntoVFS` /
  `updateDatabase` flags that determine how the `.modinfo` references it.
- **`ValidationIssue`**: `severity` (`'error'` blocks export, `'warning'` is
  shown but allowed), an optional `componentId`, a `message`, and the `field`
  key of the box it is about (above), which "Go to" opens.

## The formats

What each number changed in the file on disk. A project is always read up to the newest (`core/migrate.ts`).

- **1**: the first format; names in the game were made from the names shown.
- **2**: parts carry a name of their own for the game (`dbName`).
- **3**: a civilization keeps such a name for its leader and its ability too (now `ext.leader.dbName`, `ext.ability.dbName`).
- **4**: the prefix of all names is kept (`ModProperties.frozenTypePrefix`) once the project has content, so a later change of
  it is noticed instead of renaming everything.
- **5**: a civilization's list `uniqueComponentIds` is gone: its uniques are found from each part's `availability`.
- **6**: an era's research cost of 100 is unset, and a building's Quote column is its wonder quote.
- **7**: a change's typed extras (free promotions, yields from kills, a building's yields, free units, yields by key, nearby
  resources, required buildings) are lists of its `childRows`, so a change can also remove the game's own rows of them.
- **8**: a new item's typed lists (free promotions, yields, names, start bias, a leader's goals, ability lists, …) are lists of
  its `childRows` too. A city or spy name held twice is one row; every name keeps its text key's number
  (`ChildRowsEdit.keyNumbers`).
- **9**: a new item's typed boxes (strength, cost, placement, era, a leader's personality, …) are `changes` of its own row by
  column, as a change's are, and `extraColumns` join them: one column record for every kind.
- **10**: one shape for every item: `area`, `row` (new, based on a row, or an existing game row), `columns` (format 9
  `changes`), `lists` (`childRows`), `texts`, `assets` (icons and pictures) and `ext` (an area's own parts).
- **11**: the tick boxes for the expansions (`requiresGodsAndKings`, `requiresBraveNewWorld`) became a choice for each
  expansion or pack (`properties.packages`: automatic, always, never), and a rule typed under the other mods that named one
  of them as needed became its Always require.
- **12**: repeated victory awards have a Place; maps, media and table edits can be attached.
- **13**: civilization gameplay rules and further exclusive unit classes (5CAM 0.3.0 to 0.4.1).
- **14**: read as format 15, which holds all it held.
- **15**: what 0.4.1 cannot hold, so that it refuses the file instead of dropping the work: an item's `translations`
  (`Translation[]`: key, of, words, gender?, plural?, article?); a game speed's calendar as a placed list (an older file's
  steps are given places on load); and another mod's settings (`otherMods.ts`): what 5CAM read of that mod (`learned`), its
  columns in an item's `columns` and `ext.classColumns`, rows of its tables in `lists` (`added`, `removed`, `removedAll`), and
  the kind `otherModList`.

- **16**: the names the game knows things by are made otherwise from the names shown (0.6.2; `migrateFormat16.ts`): letters
  such as ø are spelled out, and where any are left the item's id marks it. Links to items never exported hold the new names, so
  an older app, which makes the old ones, refuses the file. The key of a `Translation` holds a change's own name as `{ITEM}`
  too, and no prefix.

0.6.0 added to format 15 without a new number, because the app before opens such a project and keeps them: a
resource's `ext.scatterPerCivilization`, `namePlural`, a new unit's `assets.flag`, a leader's history and dates. 0.5.0
exports the mod without them.
