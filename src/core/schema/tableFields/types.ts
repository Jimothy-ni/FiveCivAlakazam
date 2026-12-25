/**
 * The shape of the friendly column fields every table-backed
 * editor shows (in core, so core code —
 * validation, preview, tweak summaries — can read the same labels).
 * Pure data, browser-safe; no React.
 */

/**
 * A column record: the column overrides a component or tweak writes. A column
 * absent keeps the value of the row it is based on; {@link COLUMN_NONE} (null)
 * sets it to nothing (SQL NULL), for a picker with a `noneLabel`.
 */
export type ExtraColumns = Record<string, string | number | boolean | null>;

/** The value of a column set to nothing ("None"): written as NULL. Saved in the project file as JSON null. */
export const COLUMN_NONE = null;

/**
 * Why setting a column changes nothing in the game (its value is never read, or what reads it is dead in Brave New
 * World), in the game's terms: validation warns when a mod sets it, so a beginner is not left wondering. The hint says it too.
 */
interface ColumnNoEffect {
  noEffect?: string | undefined;
}

export interface ColumnNumberSpec extends ColumnNoEffect {
  column: string;
  label: string;
  hint?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  /**
   * The game stores this column in units of 1/scale (city defence in
   * hundredths): the box takes whole points and stores points × scale.
   */
  scale?: number | undefined;
  /**
   * The game stores this number divided by the box's value, as a whole number: a route's cost of a tile, in sixtieths
   * of a move (60), is shown as tiles per move (2 for the road's 30). The box's limits and warnings are on its own
   * value; the stored value is rounded. Not with `scale`. See {@link shownNumber} and {@link storedNumber}.
   */
  inverse?: number | undefined;
  /** For `inverse`: what the game keeps, in words ("cost per tile"), for the note when a typed value is rounded. */
  inverseOf?: string | undefined;
  /** Fractions allowed (the few real-valued columns); whole numbers otherwise. */
  fraction?: boolean | undefined;
  /** Why a value outside `min`/`max` is refused, in the game's terms, when the limit is the game's and not only usual. */
  limitWhy?: string | undefined;
  /** Values the box takes but that rarely do what a player means, each with a warning in the game's terms (a cost of 0). */
  warnAt?: readonly { value: number; why: string }[] | undefined;
  /**
   * The only numbers the game means anything by, each with its name (an influence level's marker, by its place among the
   * game's five pictures): the box is a pick of these names and stores the number.
   */
  named?: readonly { value: number; label: string }[] | undefined;
}

/**
 * The game's whole numbers: it reads a number column with `GetInt`, a 32-bit C++ int (CvGameDatabase/include/
 * DatabaseResults.h, Database::Results::GetInt; a unit's strength: CvGameCoreDLL_Expansion2/CvUnitClasses.cpp,
 * CvUnitEntry::CacheResults, `GetInt("Combat")`), so a number outside these is not kept as written.
 */
export const GAME_INT_MAX = 2147483647;
export const GAME_INT_MIN = -2147483648;

/** How a number box turns a stored column value into its own and back: its `scale` or its `inverse`. */
export type NumberUnits = Pick<ColumnNumberSpec, 'scale' | 'inverse'>;

/**
 * A number box's value for a value the game stores: the stored value ÷ `scale`, or `inverse` ÷ the stored value (to two
 * decimals). Undefined when the box cannot show it (0 or less under an `inverse`: no number of tiles per move).
 */
export function shownNumber(units: NumberUnits | undefined, stored: number): number | undefined {
  if (units?.inverse) return stored > 0 ? Math.round((units.inverse / stored) * 100) / 100 : undefined;
  return stored / (units?.scale ?? 1);
}

/**
 * The value the game stores for a number box's value: × `scale` (rounded), or under an `inverse` the whole stored value
 * (at least 1) whose shown value is nearest the one typed, compared in the box's own units (24.5 tiles per
 * move is saved as 20, a cost of 3, not as 30 from rounding 60 ÷ 24.5 = 2.45); halfway between two, the faster (the
 * smaller cost: 25 is saved as 30).
 */
export function storedNumber(units: NumberUnits | undefined, shown: number): number {
  if (units?.inverse) {
    if (!(shown > 0)) return 0;
    const exact = units.inverse / shown;
    const low = Math.max(1, Math.floor(exact));
    const high = Math.max(1, Math.ceil(exact));
    return Math.abs(units.inverse / high - shown) < Math.abs(units.inverse / low - shown) ? high : low;
  }
  return Math.round(shown * (units?.scale ?? 1));
}

/**
 * The note under an `inverse` box when a typed value is saved as another: "Saved as 30: the game keeps a whole cost per
 * tile (60 ÷ 2)." One source for the box and its tests.
 */
export function inverseRoundedWords(spec: Pick<ColumnNumberSpec, 'inverse' | 'inverseOf'>, typed: number, stored: number): string {
  const shown = shownNumber(spec, stored);
  return `Saved as ${shown} rather than ${typed}: the game keeps a whole ${spec.inverseOf ?? 'number'} (${spec.inverse} ÷ ${stored}).`;
}

/**
 * A kind of this mod's own items a picker offers beside the game's, as "Name (this mod)":
 * - `promotion`, `project`, `resource`, `improvement`, `building`: the item, valued by its Type (a building
 *   unique to a civilization too: a Type, unlike a class, may name one); `concept` (an encyclopedia page), valued by its Type
 * - `uniqueBuilding`: a building made unique to a civilization, valued by its Type (a civilization's unique buildings
 *   list: only such a building has the class of a game building it can replace)
 * - `policy`: a policy with no branch of its own (a branch's opening or finishing bonus), valued by its Type
 * - `anyPolicy`: a policy, in a branch or not; `civilization`: a civilization, valued by its Type
 * - `unitClass`, `buildingClass`: a unit or building with a class of its own (not unique to a
 *   civilization), valued by that class
 * - `greatWork`: a Great Work, valued by its Type; `carriedWork`: one a Great Person may carry (a writing or music
 *   that is not found only by archaeologists: an artifact never is carried); `religion`: a religion, valued by its Type
 * - `unitCombat`, `goodyHut`, `handicap`: a unit type, an ancient ruin reward, a difficulty level, valued by its Type
 *  
 */
export type OwnChoiceSource = 'unitClass' | 'buildingClass' | 'promotion' | 'project' | 'policy' | 'resource' | 'unit' | 'improvement' | 'building' | 'uniqueBuilding' | 'greatWork' | 'carriedWork' | 'religion' | 'concept' | 'unitCombat' | 'goodyHut' | 'handicap' | 'era' | 'victory' | 'resolution' | 'sessionResolution' | 'leagueProject' | 'leagueReward' | 'flavor' | 'anyPolicy' | 'civilization';

/** What a picker or a list can offer to make on the spot: a thing it gives, which is often one the person has yet to make. */
export type MakeKind = 'promotion' | 'unit';

/** The own item a place that makes a `kind` names it by: a unit by its Type, or by its class where the game asks for one. */
export function madeSource(choices: ColumnChoices | undefined, kind: MakeKind): 'promotion' | 'unit' | 'unitClass' | undefined {
  const named = ownChoiceSources(choices);
  return kind === 'promotion' ? named.find((s) => s === 'promotion') : named.find((s) => s === 'unit' || s === 'unitClass');
}

/** Where a Type column's choices come from: a list, grouped lists, or every technology; plus this mod's own items (`own`). */
export interface ColumnChoices {
  options?: { value: string; label: string }[] | undefined;
  groups?: { label: string; options: { value: string; label: string }[] }[] | undefined;
  /** Offer every technology, this project's included (see useTechOptions). */
  techs?: boolean | undefined;
  /** Also offer this project's units, as "Name (this mod)" (see useProjectUnitOptions). */
  projectUnits?: boolean | undefined;
  /** Also offer this project's buildings, as "Name (this mod)" (see useProjectBuildingOptions). */
  projectBuildings?: boolean | undefined;
  /** Offer this project's own promotions too ("Name (this mod)"), valued by their Type. */
  projectPromotions?: boolean | undefined;
  /** Offer this mod's own projects (like the Manhattan Project) too, as "Name (this mod)", valued by their Type. */
  projectProjects?: boolean | undefined;
  /** Offer this mod's own policies with no branch of their own too, as "Name (this mod)", valued by their Type (a branch's opening or finishing bonus). */
  projectPolicies?: boolean | undefined;
  /**
   * This mod's own items to offer too (the one option resolver). The `project*` flags above
   * are older names for the same, still read; {@link ownChoiceSources} merges both, and every picker and
   * check reads that.
   */
  own?: readonly OwnChoiceSource[] | undefined;
  /** The picker offers to make a new one of this kind right there, given at once (editors/shared/MakeNew.tsx). */
  make?: MakeKind | undefined;
  /**
   * Only these values mean anything to the game (a keyboard key's name: any other is no key, CvInfos.cpp 168-290): a
   * stored value that is none of them is not offered as a choice but said with Remove, and validation refuses it.
   */
  onlyThese?: boolean | undefined;
  /** What a game row that leaves the column empty has, for the blank choice of a change to it: "Keep (its own music)". Without it, "Keep (None)". */
  emptyKeeps?: string | undefined;
  /** A rule of the item's own refuses a name that is none of these, saying what the game does with it (tests/picked-item-gone.test.ts). */
  ownRule?: boolean | undefined;
  /**
   * Another name may be typed too (a unit model another file brings): the label of the small text box under the picker,
   * which holds a stored value that is not one of the choices.
   */
  typed?: string | undefined;
}

/** The `project*` flags of {@link ColumnChoices}, each an older name for one own source. */
const OWN_FLAGS: readonly (readonly [keyof ColumnChoices, OwnChoiceSource])[] = [
  ['projectUnits', 'unitClass'],
  ['projectBuildings', 'buildingClass'],
  ['projectPromotions', 'promotion'],
  ['projectProjects', 'project'],
  ['projectPolicies', 'policy'],
];

const OWN_ORDER: readonly OwnChoiceSource[] = ['unitClass', 'buildingClass', 'promotion', 'project', 'policy', 'resource', 'unit', 'improvement', 'building', 'uniqueBuilding', 'greatWork', 'carriedWork', 'religion', 'concept', 'unitCombat', 'goodyHut', 'handicap', 'era', 'victory', 'resolution', 'sessionResolution', 'leagueProject', 'leagueReward', 'flavor', 'anyPolicy', 'civilization'];

/** Every kind of this mod's own items a picker with these choices offers (`own` and the older flags), in a fixed order. */
export function ownChoiceSources(choices: ColumnChoices | undefined): OwnChoiceSource[] {
  if (!choices) return [];
  const named = new Set<OwnChoiceSource>(choices.own ?? []);
  for (const [flag, source] of OWN_FLAGS) if (choices[flag]) named.add(source);
  return OWN_ORDER.filter((s) => named.has(s));
}

export interface ColumnTextSpec extends ColumnNoEffect {
  column: string;
  label: string;
  hint?: string | undefined;
  /** The column holds a text key (TXT_KEY_…), not words: a code box. */
  textKey?: boolean | undefined;
  /** The column holds a Type the catalogues know: a picker instead of a text box. */
  choices?: ColumnChoices | undefined;
  /** See {@link ColumnSelectSpec.noneLabel}. */
  noneLabel?: string | undefined;
  /** See {@link ColumnSelectSpec.requiredWhy}. */
  requiredWhy?: string | undefined;
}

export interface ColumnSelectSpec extends ColumnChoices, ColumnNoEffect {
  column: string;
  label: string;
  hint?: string | undefined;
  /**
   * The picker may also say "nothing": the words of that choice ("None: shown in
   * every game"). It sets the column to nothing ({@link COLUMN_NONE}, written as
   * NULL), unlike a blank choice, which keeps the value of the row it is based
   * on. Only for a column where an empty value is one the game reads as "none"
   * (checked in docs/reference/game-code/), and offered only where a blank keeps
   * something (an item based on another, or a change to the game's own).
   */
  noneLabel?: string | undefined;
  /**
   * The column must never be set to nothing, and why, in the game's words: the
   * reason validation gives when a hand edit or an older file clears it (an
   * ordinary policy branch with no opening bonus). Without it the message is
   * the plain "does not allow".
   */
  requiredWhy?: string | undefined;
}

export interface ColumnFlagSpec extends ColumnNoEffect {
  column: string;
  label: string;
  /** Optional clarification of what Yes/No does, for flags whose label is ambiguous. */
  hint?: string | undefined;
  /** An older version showed it as a number box, so a project may hold any number: a warning, not an error (build.ts `yes`). */
  wasNumber?: boolean | undefined;
}

/**
 * A labelled group of friendly column inputs combining any mix of
 * number/select/text fields with a Yes/No flag grid.
 */
export interface ColumnGroup {
  id: string;
  label: string;
  intro?: string | undefined;
  numbers?: ColumnNumberSpec[] | undefined;
  selects?: ColumnSelectSpec[] | undefined;
  texts?: ColumnTextSpec[] | undefined;
  flags?: ColumnFlagSpec[] | undefined;
  /** The boxes to draw first, where another kind of box means something only with them (a key before its priority). Absent: numbers, choices, texts, Yes or No. */
  first?: readonly ('texts' | 'flags')[] | undefined;
  /** Heading over the Yes-or-No boxes, saying what they are about; without one they stand under the group's own name. */
  flagsHeading?: string | undefined;
  /** The goal tab ({@link GoalTab} id) the group sits in; missing = the last "More settings" tab. */
  tab?: string | undefined;
  /**
   * How the group's fold starts: 'open', 'closed', or 'whenSet' (the default):
   * closed unless the component sets one of its columns.
   */
  fold?: 'open' | 'closed' | 'whenSet' | undefined;
  /**
   * Game rows on which a change does not offer the group's boxes, and why (a resolution's effects
   * on World Leader and Choose Host). The fold says why instead; a value set by hand is still shown, so it can be removed,
   * and validation refuses it.
   */
  notForRows?:
    | {
        rows: readonly string[];
        why: string;
        /**
         * Drawn on those rows only while a hand edit set one of its columns (then its reason and Remove): for a group whose
         * absence needs no word (the side of an influence bar a level leaves empty). Without it, the
         * reason is always shown (the World Congress effects Choose Host has none of).
         */
        hiddenWhenEmpty?: boolean | undefined;
      }
    | undefined;
}

/** A named tab of an editor, in the order the editor shows them. */
interface GoalTab {
  id: string;
  label: string;
}

export interface TableFields {
  /** Columns handled outside the groups (identity and dedicated controls). */
  featured: string[];
  /**
   * Columns deliberately not offered; the value of the row it is based on stays. Counted by the coverage test. `label`
   * names one a message or a Remove box can still show (a value kept from before is refused), when its name in words
   * would read as machine words.
   */
  hidden?: { column: string; reason: string; label?: string }[] | undefined;
  /** Tab order for the editor, hand-written tab ids included (for example 'basics', 'text'). At most 6. */
  tabs?: GoalTab[] | undefined;
  groups: ColumnGroup[];
  /**
   * The words (label, hint, limits, scale, choices) of `featured` columns that a change to the game's own shows as
   * boxes (a unit's Combat, a building's Cost): one source for both, so the box of a new item and the box of a
   * change say the same and refuse the same values. Not drawn as boxes on a new item, whose
   * editor gives each a control of its own (reading its words through `fieldLabel`).
   */
  words?: ColumnWordSpecs | undefined;
}

/** Column specs by the kind of box they make, as a group holds them, without its placement. */
export type ColumnWordSpecs = Pick<ColumnGroup, 'numbers' | 'selects' | 'texts' | 'flags'>;

/** Every spec a group holds, of any kind. */
export function groupSpecs(g: ColumnGroup): (ColumnNumberSpec | ColumnSelectSpec | ColumnTextSpec | ColumnFlagSpec)[] {
  return [...(g.numbers ?? []), ...(g.selects ?? []), ...(g.texts ?? []), ...(g.flags ?? [])];
}

/** Every column a set of groups touches. */
export function columnGroupColumns(groups: ColumnGroup[]): string[] {
  return groups.flatMap((g) => groupSpecs(g).map((f) => f.column));
}

/**
 * A base-game value a hint or intro cites ("the Walls give 5"). A table file
 * that cites one lists it in an exported `CITED` array, and
 * tests/cited-values.test.ts checks each against docs/reference/civ5db, so a
 * hint can never state a value the game does not have.
 */
export interface CitedValue {
  /** The CSV table, for example 'Buildings' or 'Building_YieldChanges'. */
  table: string;
  /** The row's Type, or its parent's (BUILDING_MARKET for a Building_YieldChanges row). */
  type: string;
  /**
   * The column `type` is in, when it is not the row's own key (Type) or the
   * child table's parent column: Improvement_ResourceType_Yields belongs to a
   * resource, but the improvement editor cites it by ImprovementType.
   */
  keyColumn?: string | undefined;
  column: string;
  value: string | number;
  /** Further columns the row must match (YieldType: 'YIELD_GOLD'). */
  where?: Record<string, string | number> | undefined;
  /**
   * The hint that cites it, when it is a table spec's: 'child:<Table>' (a child
   * table's hint) or 'column:<Table>.<Column>' (a column's hint). The test then
   * checks the hint contains the value, as `shown` when the hint words it
   * otherwise ("+25%" for 25).
   */
  hint?: string | undefined;
  shown?: string | undefined;
}
