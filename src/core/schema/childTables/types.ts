/**
 * The shape of a child-table spec: one model for every child table a component
 * adds rows to or removes rows from (`ItemEditBase.lists`). Pure data,
 * browser-safe, no React. The registry and its helpers are in ./index.ts; each
 * area file (./buildings.ts, …) lists the specs written by hand.
 */

import type { ChildRow, ComponentKind, ModComponent, ModProject } from '../../types';
import type { CloneChildRole } from '../cloneCoverage';
import type { ColumnChoices, MakeKind } from '../tableFields/types';
import type { ItemMode, ItemView } from '../../itemView';

/**
 * What a column holds, which decides its control and its check:
 * `ref` a Type from a list (a picker); `number` a whole number; `percent` a
 * whole number shown with "%"; `flag` 0 or 1 (Yes/No); `text` any other words
 * or codes (a box); `words` words a player reads, which the generator writes as
 * game text (a TXT_KEY with its English line), as the game's own rows hold.
 */
type ChildColumnKind = 'ref' | 'number' | 'flag' | 'percent' | 'text' | 'words';

export interface ChildColumnSpec {
  column: string;
  label: string;
  hint?: string | undefined;
  kind: ChildColumnKind;
  /** For `ref`: what the picker offers. */
  ref?: ColumnChoices | undefined;
  /** For `ref`: the game table whose Types are valid (validation also accepts this project's). */
  refTable?: string | undefined;
  /** The game stores the value × scale; the box takes the plain value. */
  scale?: number | undefined;
  /**
   * For `ref` whose `ref` offers only part of a list the game has (only Gold,
   * of the six yields): the whole list, and a sentence saying why the rest do
   * nothing. A hand-made row holding one of the rest gets that sentence as a
   * warning (the game ignores the row); a value in neither list is an error.
   * `harmful`: values of the rest the game does not ignore but that break it
   * (a city focus turning production into production loops for ever), each
   * with why: such a row is an error instead.
   */
  limit?: { of: ColumnChoices; why: string; harmful?: Readonly<Record<string, string>> | undefined } | undefined;
  /** For `number` and `percent`: the smallest value that does anything in the game. */
  min?: number | undefined;
  /**
   * An added row must give this column a value. A list's only amount always does (./index.ts), unless the game gives a
   * blank one an amount (`gameDefault`); set it on one of several.
   */
  required?: boolean | undefined;
  /** For `number` and `percent`: the amount the game's table gives a line that leaves it blank (its DEFAULT), when that does something. The box shows it. */
  gameDefault?: number | undefined;
  /**
   * For `words`: a value that is the game's own (a key or pattern its rows hold, which a hand edit or a kept row may
   * carry), written as it is rather than as words of this mod; besides a game text key, which every `words` column
   * keeps.
   */
  gameValue?: ((value: string) => boolean) | undefined;
  /**
   * For `words`: the game reads the column as an SQL LIKE pattern over every English text key (Diplomacy_Responses'
   * Response, CvGame::GetDiploResponse). The key 5CAM writes there must match no other key, and no pattern of another
   * row may match it, or a line is said where it does not belong: the collision pass checks both (validate/collisions.ts).
   */
  like?: boolean | undefined;
}

/** Gives the words for the value a row holds in one column ("Gold" for YIELD_GOLD). */
export type ChildValueLabel = (column: string) => string;

/**
 * A batch tool the list field draws under a list (`ChildTableSpec.bulk`, src/renderer/src/editors/shared/BulkLists.tsx),
 * on top of its own presentation; its edit is the list's like any other. `amounts`: one amount, for one yield when the
 * key has YieldType, set on several choices of `target` at once, only for a list whose target and yield name one row
 * (a policy's Culture list, with no YieldType, never writes its yield list); `note` says what else stays.
 * `byUnitCombat`: promotions ticked per combat category, each category's units listed (key UnitCombatType and
 * PromotionType). `summary` is the fold's words.
 */
export type ListBulk =
  | { kind: 'amounts'; target: string; amount: string; summary: string; note?: string | undefined }
  | { kind: 'byUnitCombat'; summary: string };

/** How the list field draws a list (`ChildTableSpec.present`). */
type ListPresentation = 'yieldGrid' | 'promotions' | 'pickList' | 'flavours' | 'checklist' | 'names' | 'oneChoice' | 'lines';

export interface ChildTableSpec {
  /** The game table: 'Unit_ResourceQuantityRequirements'. */
  table: string;
  /** Why rows of it change nothing in the game, when that is so (see ColumnNoEffect): validation warns when a mod adds one. */
  noEffect?: string | undefined;
  /** Its column naming the parent item: 'UnitType'. */
  parent: string;
  /** The component kinds that may write it. */
  kinds: ComponentKind[];
  /** The columns that tell one row from another (an added row replaces a base row with the same key). */
  key: string[];
  /** Every column besides the parent, in the order the editor shows them. */
  columns: ChildColumnSpec[];
  /** The field's label and hint in the editor, and the heading of its rows in "What it keeps". */
  label: string;
  hint?: string | undefined;
  /** The words of its add button, for a new item and a change alike; from its key when absent ("Add a yield"). */
  add?: string | undefined;
  /** The list offers to make a new promotion or unit right there, given at once (editors/shared/MakeNew.tsx). */
  make?: MakeKind | undefined;
  /** What "Start with no copied effects" skips (effect only). */
  role: CloneChildRole;
  /**
   * How the list field draws the rows an item adds and removes, so a list keeps the control
   * beginners know: `yieldGrid` a box per yield (a number replaces the kept row's, 0 removes it, blank keeps it; the
   * key is YieldType and there is one value column), `promotions` the promotions picker (ticks, a search, every
   * promotion of the game and this mod), `pickList` a list of chosen names with an adder (one key column, no
   * values), `flavours` a box per goal it has (a weight, 0 included, replaces the kept one; blank keeps it) and an
   * adder of the rest (one key column, one value column), `checklist` a tick per choice of its one key column, with
   * a search (ticked: what it ends with, kept or added; no values), `names` a box of words, one per line, in order
   * (one key column of words), `oneChoice` one pick of its one key column, or none, `lines` lines of words under a heading per
   * choice of its first key column (two key columns, a pick and words: a leader's lines by situation), with "Add a line" under
   * each and an adder of another choice. Absent: rows, one control per column. Kept rows are listed
   * in place with Remove and Undo in every presentation but the yield grid, flavours and checklist, whose boxes say "Keep (N)"
   * or whose ticks are what it ends with.
   * A change's lists use them since format 7, a new item's since format 8.
   */
  present?: ListPresentation | undefined;
  /**
   * The presentation is a new item's only: a change keeps the rows editor (its kept rows each with
   * Change and Remove): a new civilization's lists.
   */
  presentNewOnly?: boolean | undefined;
  /** A batch tool under the list (see {@link ListBulk}). */
  bulk?: ListBulk | undefined;
  /**
   * Columns of the table with no control, each with why (the coverage page lists them, tests/db-coverage.test.ts):
   * a column the generator leaves to the game's default on purpose.
   */
  noBox?: Readonly<Record<string, string>> | undefined;
  /**
   * The words a kept row gives (a game leader's lines), quoted under it in the list, from the game's own words the app
   * read from the user's install (`gameWords`; none when it was not found); once the row is removed, each can be kept as
   * a row of the item's own (`ownRow`), so a beginner keeps two of three lines.
   */
  keptWords?: ((row: ChildRow, gameWords: Readonly<Record<string, readonly string[]>> | undefined) => readonly string[]) | undefined;
  /** The row of the item's own that keeps one of a removed kept row's words (`keptWords`). */
  ownRow?: ((row: ChildRow, words: string) => ChildRow) | undefined;
  /** A kept row that gives nothing (a game row whose words the game lacks): left out of the list, as removing it changes nothing. */
  keptQuiet?: ((row: ChildRow) => boolean) | undefined;
  /** For `lines`: a note under a choice's heading (what the game fills in its lines, what it says with none), given the rows the item keeps. */
  choiceNote?: ((choice: string, kept: readonly ChildRow[]) => string | undefined) | undefined;
  /** A control of the editor's own that edits this table (its key, the table's: 'Building_YieldModifiers'); "Change" goes there. */
  editField?: string | undefined;
  /** One row in words ("+25% Gold in this city"); see `describeChildRow` for the fallback. */
  describe?: ((row: ChildRow, value: ChildValueLabel) => string) | undefined;
  /** The same after its list's name and a colon, where the name says what the row's words begin with (`rowUnder`). */
  describeUnder?: ((row: ChildRow, value: ChildValueLabel) => string) | undefined;
  /**
   * More than `count` rows (after removals, counting the ones kept from the base)
   * work against each other in the game; `why` says how. Validation warns past it.
   * `rule`: the count is a game rule's, as the mod leaves it (NUM_AND_TECH_PREREQS), and `title` its name.
   * `refused`: the game's table takes no more (its column of the item is unique), so one over the count is an error.
   */
  rowsWarning?: { count: number; why: string; refused?: boolean } | { rule: string; why: (count: number, title: string) => string } | undefined;
  /**
   * The game applies this list once, when a game starts (CvPlayer::init), so a
   * unique ability that starts or stops working at a technology never gains or
   * loses it. Validation warns when such an ability has rows here.
   */
  atGameStart?: boolean | undefined;
  /**
   * The item's own setting `column` (of its game table) asks for rows here:
   * while it is on and the item ends with none, validation warns `why`. A
   * function gets what the item ends with, so the warning can say what follows.
   */
  neededWhen?:
    | {
        /** The setting that asks for rows; or `when`, for a need the item's other lists or base decide. */
        column?: string | undefined;
        when?: ((item: NeededContext) => boolean) | undefined;
        /** Which rows answer the need (all, when absent). */
        counts?: ((row: ChildRow, item: NeededContext) => boolean) | undefined;
        why: string | ((item: NeededContext) => string);
      }
    | undefined;
  /**
   * For a table whose parent is not the item itself (a build's lists, keyed by
   * BuildType, on an improvement): the game row whose rows the item keeps or a
   * change edits, from the item's kind and the Type it starts from. Absent: that Type.
   */
  baseParent?: ((kind: ComponentKind, sourceType: string) => string | undefined) | undefined;
  /**
   * The base rows the item really keeps, as the generator copies them: a copy may
   * leave some out or write them differently (a build done at once keeps no
   * feature time). All, unchanged, when absent.
   */
  kept?: ((rows: ChildRow[], item: KeptContext) => ChildRow[]) | undefined;
  /**
   * The rows every new item of this kind starts with, when it keeps none from a
   * base (a new civilization's Palace, Agriculture and Settler). The generator
   * writes them unless the item removes or replaces them, so the editor shows
   * them as kept, with Change and Remove.
   */
  startsWith?: ((item: KeptContext) => ChildRow[]) | undefined;
  /**
   * Its game table holds another list too (src/core/schema/listTables.ts: a difficulty level's rewards and a reward's
   * difficulty levels are both HandicapInfo_Goodies rows), so the rows a new item starts with are written one by one,
   * each by its key, never by deleting every row of the item: the other list's rows for it stay, whatever order the
   * files run in.
   */
  sharedTable?: boolean | undefined;
  /**
   * A warning about one added row that its own values cannot show: what the
   * row points at does not let it work (a promotion no unit type may take).
   */
  rowWarning?: ((row: ChildRow, item: NeededContext) => string | undefined) | undefined;
  /** An error about one added row that its own values cannot show: what it points at makes the row harmful (a branch closing an ideology). */
  rowError?: ((row: ChildRow, item: NeededContext) => string | undefined) | undefined;
  /**
   * A list between two items of the same kind that the game reads from both
   * sides (a branch that closes another): every row the item adds or removes
   * is also written mirrored, for the item its `column` names, with the
   * parent's Type in `column`. The generator writes both, removal removes
   * both, and a row naming the item itself is an error. `note` says so in the
   * preview.
   */
  twoWay?: { column: string; note: string } | undefined;
  /**
   * Rows the list usually holds for an item like this one, offered as one
   * click ("The game’s Maritime city-states have …  Use these") wherever the
   * list is edited, for a new item and a change alike: `words` says whose rows
   * they are, `rows` are the rows, and `ends` the rows the item ends with now
   * (its kept rows and this mod's other changes included), so the offer hides
   * once they match and "Use these" removes the rest. Undefined: nothing to offer.
   */
  suggest?: ((item: KeptContext) => { words: string; rows: ChildRow[]; ends: ChildRow[] } | undefined) | undefined;
  /**
   * The game reads the rows in the order they are written, and the order
   * matters: `why` says how ("the first is the capital's name"). The editor
   * offers "Make it first" on every row the item ends with, kept or added, and
   * the edit stores the order (`ChildRowsEdit.order`). The generators write
   * the rows in that order: a change to the game's own deletes every row of
   * its row's list and writes them all again, so the order holds.
   */
  ordered?: { why: string } | undefined;
  /**
   * The game's rows have no key of their own (the same row may be there twice: an army's places): each row is told
   * apart by its place, in this column, which the game's table does not have (baseRows.ts PLACED_LISTS numbers the
   * game's rows 1, 2, …). It is the list's key; the generators write the list whole, by place, without it.
   */
  place?: string | undefined;
  /**
   * Number columns added to `key` after 0.4.0, with every value they take: the Museum's
   * theming bonuses are twins that differ only in whose works they want, so their Description alone lost one of
   * them. A number key column's blank is 0, as the game reads it, and a key stored now always names it; a removed key
   * stored before, without it, meant every row of its other columns, and loading puts back that many keys
   * (migrate.ts `widenedListKeys`).
   */
  keyWidened?: Readonly<Record<string, readonly number[]>> | undefined;
}

/**
 * A value of a `startsWith` row that stands for the item's own name (a new
 * city-state's first city name). It is stored as this marker, so a removal or
 * change of the row is keyed on "its own name" and survives a rename; the
 * generator writes the name the item has when it is written
 * ({@link resolveStartRow} in ./index.ts).
 */
export const OWN_NAME = '{its own name}';

/** What `kept` may read: the item, and the project for anything that depends on its other parts. */
export interface KeptContext {
  /** Shared-table starts, by game table then item id. Only reused within one project and prefix pass. */
  sharedStarts?: Map<string, Map<string, ChildRow[]>> | undefined;
  component: ModComponent;
  project?: ModProject | undefined;
  prefix?: string | undefined;
}

/**
 * What a `neededWhen` warning may read about the item (given by validation):
 * a reading of its {@link ItemView}, the same for a new item and a change.
 */
export interface NeededContext {
  component: ModComponent;
  /** A new item, or a change to a game row: only for words, never for what the rule checks. */
  mode: ItemMode;
  /** The item as it ends (src/core/itemView.ts). */
  view: ItemView;
  /** Whatever has the game name `type` in `table`: this mod's item, else the game's row after this mod's changes. */
  viewOf: (table: string, type: string) => ItemView | undefined;
  /** The item's game name (UNIT_BARD; a change's target), or undefined for one with none. */
  ownType: string | undefined;
  /** The whole project, for a check that looks at the item's other parts (a civilization's unique units). */
  project: ModProject | undefined;
  /** The project's prefix, for working out the game names of its items. */
  prefix: string;
  /** The value the item ends with in a column of its own game row (its own, else its base's). */
  value: (column: string) => unknown;
  /** The same for another item of the project. */
  valueOf: (component: ModComponent, column: string) => unknown;
  /** Another item's game name, with this project's prefix (TECH_SKY_LORE). */
  typeOf: (component: ModComponent) => string | undefined;
  /** How many rows the item keeps from the game in another list (a change's target's; a copy's base's, for a table it copies). */
  baseRows: (table: string) => number;
  /** The game's row the item starts from (its base, or a change's target). */
  sourceType: string | undefined;
  /** The game's rows of a list for that row, copied or not. */
  sourceRows: (table: string) => ChildRow[];
  /** The rows the item itself ends with in a list: those it keeps (a change's target's, a copy's base's) less its edits, plus its added rows. */
  endRows: (table: string) => ChildRow[];
}

/**
 * What an area file lists: a whole spec for a table no clone copies, or, for a
 * copied table (which has a generic spec made from its CSV header), the parts
 * it words by hand. Columns are merged by name.
 */
export type ChildTableSpecPatch = Partial<Omit<ChildTableSpec, 'columns'>> & {
  table: string;
  /** `drop: true` leaves a generic column out of the editor (one every base row leaves empty, such as PediaType). */
  columns?: (Partial<ChildColumnSpec> & { column: string; drop?: boolean | undefined })[] | undefined;
};
