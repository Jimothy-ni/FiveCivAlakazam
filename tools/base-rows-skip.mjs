/**
 * The columns of a main table that src/core/schema/baseRows.generated.ts leaves
 * out besides text keys (found by their values): art and sound no box shows,
 * and the row's identity. Read by tools/generate-civ5db.mjs and
 * tests/base-rows.test.ts, so the test knows which offered columns have no
 * base value on purpose.
 */

export const BASE_MAIN_SKIP = new Set([
  'ID', 'Type', 'ArtDefineTag',
  'AltArtDefineTag', 'ArtDefineTagHeavy', 'AltArtDefineTagHeavy', 'AudioIntro', 'AudioIntroHeader', 'CivilopediaTag',
  'WonderSplashImage', 'WonderSplashAnchor', 'WonderSplashAudio', 'IconString', 'Button',
  'LayerAnimationPath', 'PediaType', 'PediaEntry',
  // Art no box shows: a civilization's map picture, Dawn of Man picture and sound.
  'MapImage', 'DawnOfManImage', 'DawnOfManAudio', 'PackageID',
]);

/**
 * Columns left out of one table only. (The city look, ArtStyleType, ArtStyleSuffix and ArtStylePrefix, is kept for a
 * civilization and a city-state: a change to either shows it as "Keep (…)".)
 */
export const BASE_MAIN_SKIP_IN = {
  // An encyclopedia page's shortcut in the advisor's window, which no box offers (encyclopedia-and-screens.md K8).
  Concepts: new Set(['CivilopediaPage']),
  // A ruin reward's sound, which nothing the game's code or screens read (ruins-victories-congress.md
  // Part B).
  GoodyHuts: new Set(['Sound']),
  // An army's two names, which no screen shows and nothing reads (setup-lists-and-strategies.md, "How the computer plays").
  MultiUnitFormations: new Set(['Description', 'Name']),
  // A battle move's two weights, which the game reads but never uses (CvTacticalAI.cpp 59-60).
  TacticalMoves: new Set(['OffenseFlavorWeight', 'DefenseFlavorWeight']),
};

/** Whether `column` of `table` is left out of the base rows: the row's key (Type, or its BASE_MAIN_KEYS columns) is its identity. */
export const skippedBaseColumn = (table, column) => BASE_MAIN_SKIP.has(column) || baseKeyColumns(table).includes(column) || !!BASE_MAIN_SKIP_IN[table]?.has(column);

/**
 * The column a main table's rows are keyed by when it has no Type: one that is unique and stable (a text key the game's
 * rows never share, a natural wonder's feature). A change to the game's row is keyed by the same column (tweaks.ts
 * `keyColumn`).
 */
export const BASE_MAIN_KEYS = {
  HistoricRankings: 'HistoricLeader', Natural_Wonder_Placement: 'NaturalWonderType', PostDefines: 'Name',
  // A row named by two columns: a movement animation over one distance (12 rows per type). Its rows are stored under
  // the values joined by ROW_KEY_JOIN (BIPED__2), as a change names them (tweaks.ts `keyColumns`).
  MovementRates: ['Type', 'NumHexes'],
};

/** What joins the values of a row named by several columns into one row name. */
export const ROW_KEY_JOIN = '__';

/** The columns that name one row of a main table: Type, or its BASE_MAIN_KEYS column or columns. */
export const baseKeyColumns = (table) => [BASE_MAIN_KEYS[table] ?? 'Type'].flat();

/** The name a row of `table` is stored under: its key columns' values (`row` holds the CSV's cells by `header`). */
export const baseRowName = (table, header, row) => baseKeyColumns(table).map((c) => row[header.indexOf(c)]).join(ROW_KEY_JOIN);

