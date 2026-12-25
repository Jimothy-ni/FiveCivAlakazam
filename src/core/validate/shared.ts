/**
 * Shared validation context and the per-component check helpers reused by every
 * per-kind validator (asset existence, extra-column names, and yield/resource/
 * terrain/specialist row sanity). componentChecks() binds them to one component,
 * exactly as the original single-pass validator did inline.
 */

import { notAddedWords, setByOtherMod } from './otherMods';
import { REFUSED_COLUMNS } from '../schema/gameLimits';
import { fitKey, PICTURE_FITS, pictureFitOf, pictureKindOf, pictureTooSmall, PICTURES } from '../art/pictures';
import { humanizeType, messageHead } from '../format';
import type { ModComponent, ModProject, NewComponent, ValidationIssue } from '../types';
import { classAsWritten, viewContext, type ItemViewContext } from '../itemView';
import { YIELD_KEYS, baseTypeInTable, columnKind, knownTableColumns, typePackage } from '../schema/catalog';
import { isNumeric } from './numbers';
import { LEGACY_MANAGED, MANAGED_COLUMNS } from '../schema/managedColumns';
import { columnAllowsNone, columnPicker, columnRefTable, columnRequiredWhy, columnLabel, columnWords, shownNumber, type ColumnChoices, type ColumnNumberSpec } from '../schema/tableFields';
import { GAME_INT_MAX, GAME_INT_MIN } from '../schema/tableFields/types';

export interface V {
  issues: ValidationIssue[];
  /** Project-wide identifier prefix (normalised; '' when none). */
  prefix: string;
  assetIds: Set<string>;
  knownTech: (t: string) => boolean;
  /** Type -> a new item of this project, for the checks of an item based on another of this project's. */
  projectItemByType: Map<string, NewComponent>;
  projectEraTypes: Set<string>;
  /**
   * A part of the mod that ships with an expansion or pack (its label, `requiresPackage`): recorded as a reason the mod
   * requires it, and a warning when the user chose not to (validate/index.ts). `consequence` says what players without
   * it get, when it is not "this part of the mod silently fails".
   */
  checkPackage: (componentId: string, name: string, what: string, pkg: string | null, field?: string, consequence?: string) => void;
  project?: ModProject;
  /** Every Type this mod adds, by game table (see ids.mintedTypes). */
  projectTypesByTable?: Map<string, Set<string>>;
  /** True when the id is a civilization in this mod. */
  isProjectCiv?: (componentId: string) => boolean;
  /** The pass's item views (src/core/itemView.ts): one index and memo for the whole validation. */
  views?: ItemViewContext;
}

/** The pass's item-view context, or a new one for a caller that made none. */
export function viewsOf(v: V): ItemViewContext {
  return (v.views ??= viewContext(v.project, v.prefix));
}

/**
 * The limits of a number column (in its box's units) and its scale, from the one word source: the
 * same for a new item's box of the column and a change's, so both refuse the same values.
 */
function columnLimits(
  table: string,
  column: string
): {
  min?: number | undefined;
  max?: number | undefined;
  scale: number;
  inverse?: number | undefined;
  inverseOf?: string | undefined;
  fraction: boolean;
  why?: string | undefined;
  warnAt?: readonly { value: number; why: string }[] | undefined;
} | undefined {
  const found = columnWords(table, column);
  if (found?.box !== 'number') return undefined;
  const spec = found.spec as ColumnNumberSpec;
  return { min: spec.min, max: spec.max, scale: spec.scale ?? 1, inverse: spec.inverse, inverseOf: spec.inverseOf, fraction: !!spec.fraction, why: spec.limitWhy, warnAt: spec.warnAt };
}

/** "of 1 or more", "from 0 to 90", "of 90 or less", or '' with no limits. */
function rangeWords(min: number | undefined, max: number | undefined): string {
  if (min !== undefined && max !== undefined) return `from ${min} to ${max}`;
  if (min !== undefined) return `of ${min} or more`;
  if (max !== undefined) return `of ${max} or less`;
  return '';
}

/**
 * How a number passes the game's whole numbers (GAME_INT_MAX), in words that follow "is", or undefined when the game
 * can keep it: the one wording for an item's own settings, its lists, a unique ability and the global rules.
 */
export function beyondGameWhole(value: unknown): string | undefined {
  if (typeof value === 'boolean' || !isNumeric(value)) return undefined;
  const n = Number(value);
  if (n <= GAME_INT_MAX && n >= GAME_INT_MIN) return undefined;
  const words = (limit: number) => limit.toLocaleString('en-US');
  return `${String(value)}, ${n > 0 ? 'more' : 'less'} than the game can keep in a whole number (${words(GAME_INT_MAX)} at most, ${words(GAME_INT_MIN)} at least). Type a ${n > 0 ? 'smaller' : 'larger'} number`;
}

/** Whether a picker offers the value among its own choices. */
const pickerOffers = (choices: ColumnChoices, value: unknown): boolean => [...(choices.options ?? []), ...(choices.groups ?? []).flatMap((g) => g.options)].some((o) => o.value === value);

/** Whether a Yes/No box was a number box in an older version (ColumnFlagSpec.wasNumber). */
const wasNumberBox = (spec: object): boolean => 'wasNumber' in spec && !!spec.wasNumber;

export function componentChecks(v: V, c: ModComponent) {
  const { assetIds } = v;
  // Every per-component check pushes an issue with this same componentId and a
  // message prefixed by `"<name>": `. These two binders capture that shared
  // shape so each call site reads as one line of intent (`err('…')`).
  // An optional `field` names the form field or column the message is about.
  // `row`: a problem about one row a list adds, its place among them, for "Go to" (validate/childRows.ts addedRowPlace).
  const issue = (severity: 'error' | 'warning', message: string, field?: string, row?: number) =>
    v.issues.push({ severity, componentId: c.id, message: `${messageHead(c.name)}${message}`, ...(field ? { field } : {}), ...(field && row !== undefined ? { row } : {}) });
  const err = (message: string, field?: string, row?: number) => issue('error', message, field, row);
  const warn = (message: string, field?: string, row?: number) => issue('warning', message, field, row);
  /** A warning about something not filled in yet (ValidationIssue `todo`). */
  const todo = (message: string, field: string) => v.issues.push({ severity: 'warning', componentId: c.id, message: `${messageHead(c.name)}${message}`, field, todo: true });

  const checkAsset = (assetId: string | null | undefined, what: string, field?: string) => {
    if (assetId && !assetIds.has(assetId)) {
      err(`the picture imported for its ${what} is missing from the project folder. Import it again, or remove it.`, field);
    }
  };

  /**
   * A full picture (art/pictures.ts) at `place` of an images record (an item's `assets`, a leader's): missing from the
   * project's folder is an error (as every image); enlarged at export (smaller than its kind, as its fit makes it) a
   * warning; a fit that is not one of the choices an error. `what` is its box's label, `field` its box's key.
   */
  const checkPicture = (record: Readonly<Record<string, string>>, place: string, what: string, field: string) => {
    const kind = pictureKindOf(place);
    const assetId = record[place];
    const stored = record[fitKey(place)];
    if (stored !== undefined && !(PICTURE_FITS as readonly string[]).includes(stored)) {
      err(`the way the picture for “${what}” fills its shape is “${stored}”, which is not one of the choices. Choose one under the picture.`, field);
    }
    if (!assetId || !kind) return;
    if (!assetIds.has(assetId)) {
      err(`the picture imported for “${what}” is missing from the project folder. Import it again, or remove it.`, field);
      return;
    }
    const asset = v.project?.assets.find((a) => a.id === assetId);
    const { width, height } = PICTURES[kind];
    if (asset && pictureTooSmall(asset.width, asset.height, kind, pictureFitOf(record, place))) {
      warn(`the picture for “${what}” is ${asset.width}×${asset.height}, smaller than the ${width}×${height} the game shows, so it will be enlarged and look soft. Import a picture at least ${width}×${height}.`, field);
    }
  };

  /** A box that is Yes or No now and was a number (tableFields/build.ts `yes`): the number stays and is exported as it is. */
  const warnWasNumber = (table: string, col: string, value: unknown, field: string) =>
    warn(`“${columnLabel(table, col)}” (Modders: ${col}) is Yes or No, and it holds ${String(value)}. The game does not read how big the number is. Choose Yes or No.`, field);

  /**
   * A value written to a game column must suit the column: a number column
   * gets a number (`Combat = 'abc'` stores text the game reads as 0), and a
   * column naming a Type (PrereqTech, PolicyBranchType …) gets a Type that
   * exists in the game or this project — an unknown one leaves the row
   * pointing at nothing. Which table comes from the base game's own rows, else
   * from the column's picker (columnRefTable).
   */
  const checkColumnValue = (table: string, col: string, stored: string | number | boolean | null, field: string) => {
    if (stored === '') return; // reported as "added but has no value" by the callers
    // A column no mod may set (gameLimits.ts): its box is hidden; a value kept from before is refused.
    const refused = REFUSED_COLUMNS[table]?.[col];
    if (refused?.severity === 'error' && stored !== null && Number(stored) !== 0) {
      err(`“${columnLabel(table, col)}” (Modders: ${col}) is set, but no mod may set it: ${refused.why.replace(/\.$/, '')}. Remove it.`, field);
      return;
    }
    if (refused?.severity === 'warning' && stored !== null) {
      // Harmless, but it does nothing: worded as any column that does nothing is (columnWords noEffect below).
      warn(`“${columnLabel(table, col)}” (Modders: ${col}) does nothing in the game: ${refused.why.replace(/\.$/, '')}. Remove it unless you want it for another mod.`, field);
      return;
    }
    // A class column naming this mod's item names the class the game gets (its own, or its base's while it is unique).
    const value = classAsWritten(table, col, stored, viewsOf(v)) as typeof stored;
    if (value === null) {
      // "None": the column set to nothing, which only a picker that offers it may write.
      if (!columnAllowsNone(table, col)) {
        const why = columnRequiredWhy(table, col);
        err(`“${columnLabel(table, col)}” (Modders: ${col}) is set to nothing, which this setting does not allow${why ? `: ${why}` : ''}. Choose a value, or remove it to keep the one it starts with.`, field);
      }
      return;
    }
    const kind = columnKind(table, col);
    const limits = columnLimits(table, col);
    // A text-key box holding a Yes/No or a number: an older 5CAM showed Policies.WeLoveTheKing as a Yes/No, but the
    // game reads a text key there, so such a value writes a key that names no text.
    const words = columnWords(table, col);
    // A box the game never reads and no game row fills: that it does nothing says it all.
    const refTable = words?.spec.noEffect && !kind?.startsWith('ref:') ? undefined : columnRefTable(table, col);
    if (words?.spec.noEffect) warn(`“${columnLabel(table, col)}” (Modders: ${col}) does nothing in the game: ${words.spec.noEffect}. Remove it unless you want it for another mod.`, field);
    // A Yes/No box holding anything else (2, "maybe": a hand edit): the game reads any number but 0 as Yes and text as 0,
    // and the box cannot show it.
    if (words?.box === 'flag' && ![0, 1, '0', '1', true, false].includes(value as never)) {
      if (wasNumberBox(words.spec) && isNumeric(value)) {
        warnWasNumber(table, col, value, field);
        return;
      }
      err(`“${columnLabel(table, col)}” (Modders: ${col}) is Yes or No (1 or 0), but it is set to ${typeof value === 'string' ? `“${value}”` : String(value)}. Choose Yes or No.`, field);
      return;
    }
    // A box whose choices are the only values the game takes (a keyboard key: any other name is no key, CvInfos.cpp
    // 168-290): another value is refused on its box, which shows it with Remove.
    const only = words && 'choices' in words.spec ? words.spec.choices : undefined;
    if (only?.onlyThese && !(only.options ?? []).some((o) => o.value === value)) {
      err(`“${columnLabel(table, col)}” holds “${String(value)}”, which the game does not know, so it is no key at all. Choose one from the list, or remove it.`, field);
      return;
    }
    if (words && 'textKey' in words.spec && words.spec.textKey && (typeof value === 'boolean' || isNumeric(value))) {
      warn(`“${columnLabel(table, col)}” (Modders: ${col}) holds ${String(value)}, left by an older version of 5CAM that showed it as Yes or No. It does nothing. Remove it.`, field);
      return;
    }
    // A whole-number column beyond the game's whole numbers (tableFields/types.ts GAME_INT_MAX): the game
    // would not keep the number as written, whatever the box's own limits say.
    if ((kind === 'number' || limits) && !limits?.fraction && beyondGameWhole(value)) {
      err(`“${columnLabel(table, col)}” (Modders: ${col}) is set to ${beyondGameWhole(value)}.`, field);
      return;
    }
    if (kind === 'number' && !isNumeric(value)) {
      err(`“${columnLabel(table, col)}” (Modders: ${col}) takes a number, but it is set to “${String(value)}”. Type a number.`, field);
    } else if (limits && typeof value !== 'boolean' && isNumeric(value)) {
      // The box's limits, as its box on a new item and on a change both keep them; a box of whole numbers takes no
      // fraction (the game's column is a whole number: it would be cut).
      // In the box's units: an `inverse` box (tiles per move) cannot show 0 or less, which is below any limit it has.
      const inBox = shownNumber(limits, Number(value));
      const shown = inBox ?? Number(value);
      // The number stored for the game, said when the box shows it in other units (a scale or an inverse).
      const own = `${String(value)}${limits.inverseOf ? ` (its ${limits.inverseOf})` : ''}`;
      const label = columnLabel(table, col);
      if (inBox === undefined) {
        err(`“${label}” (Modders: ${col}) must be a number ${rangeWords(limits.min, limits.max)}. The number stored for the game is ${own}, which this box cannot show${limits.why ? `: ${limits.why}` : ''}. Type the value again.`, field);
      } else if ((limits.min !== undefined && shown < limits.min) || (limits.max !== undefined && shown > limits.max)) {
        err(`“${label}” (Modders: ${col}) must be a number ${rangeWords(limits.min, limits.max)}, but it is set to ${shown}${limits.why ? `: ${limits.why}` : ''}.`, field);
      } else if ((!limits.fraction || limits.inverse) && !Number.isInteger(Number(value))) {
        // The game's column holds whole numbers: the stored value is what must be whole, named as it is.
        err(
          limits.inverse || limits.scale !== 1
            ? `“${label}” (Modders: ${col}) is set to ${shown}, which the game would have to store as ${own}, and it stores only whole numbers there. Type another value.`
            : `“${label}” (Modders: ${col}) must be a whole number, but it is set to ${shown}.`,
          field
        );
      }
      const note = limits.warnAt?.find((w) => w.value === shown);
      if (note) warn(`“${columnLabel(table, col)}” (Modders: ${col}) is ${shown}: ${note.why}.`, field);
    } else if (refTable) {
      const ok = typeof value === 'string' && (baseTypeInTable(refTable, value) || (v.projectTypesByTable?.get(refTable)?.has(value) ?? false));
      if (!ok) err(`“${columnLabel(table, col)}” (Modders: ${col}) is set to something that neither the game nor this mod has (Modders: ${String(value)}). Choose another, or remove it.`, field);
      // A game unit, building or class of a DLC or expansion the mod does not declare: for players without it the
      // column names nothing (the same check as every list's row, ./childRows.ts).
      // Not a Great Work's kind: the Great Work itself is the reason, on that box (validateGreatWork), as every kind is
      // Brave New World's.
      const from = ok && typeof value === 'string' && !(table === 'GreatWorks' && col === 'GreatWorkClassType') ? typePackage(refTable, value) : undefined;
      if (from) v.checkPackage(c.id, c.name, `“${columnLabel(table, col)}”: ${from.label}`, from.pkg, field);
    } else {
      // A picker of names that are no table's rows (a 3D model, a picture, a sound): one it does not offer may still be
      // another mod's, so it is only warned about. (Not one that takes any name typed, nor one a rule of its own reads.)
      const picker = columnPicker(table, col);
      if (picker && !picker.typed && !picker.ownRule && !words?.spec.noEffect && !pickerOffers(picker, value)) {
        warn(`“${columnLabel(table, col)}” (Modders: ${col}) is set to “${String(value)}”, which is not one of its choices, so the game may show or do nothing there. Choose one from the list, unless another mod brings it.`, field);
      }
    }
  };

  // A new item's column edits (`columns`: every box of its own row, and any column from "More settings") write
  // arbitrary columns. A name the table doesn't have fails hard: SQL aborts with "no such column" and skips the rest
  // of the file; an XML GameData column is worse — the game silently discards the whole file.
  // Columns the generator writes itself (identity, text, icons, class) are refused.
  const checkColumns = (
    extra: Record<string, string | number | boolean | null> | undefined,
    table: string,
    xml: boolean,
    /** Before the column in each problem's field: a linked edit's row's columns are keyed by their table (`Leaders.`). */
    fieldPrefix = '',
  ) => {
    const cols = knownTableColumns(table);
    if (!extra || !cols) return;
    const set = new Set(cols);
    const managed = MANAGED_COLUMNS[table];
    for (const [col, value] of Object.entries(extra)) {
      // The column's name, the key the editors give its box (a linked row's: `Leaders.<column>`).
      const field = `${fieldPrefix}${col}`;
      if (!set.has(col)) {
        // A column another mod adds, which this item can set: checked with that mod's settings (validate/otherMods.ts).
        if (setByOtherMod(v.project, c, table, col)) continue;
        err(
          `it has a setting the game does not have (Modders: ${table}.${col}). ` +
            (xml
              ? 'One unknown setting makes the game silently ignore the whole file. Remove it.'
              : 'The game would stop at it and skip the rest of that file. Remove it.') +
            notAddedWords(v.project),
          field,
        );
      } else if (LEGACY_MANAGED[table]?.has(col)) {
        // An older project's extra column the app now writes itself: loaded, but not written.
        warn(
          `“${columnLabel(table, col)}” (Modders: ${col}) is now set by 5CAM from this part’s own boxes, so the value here (${String(value)}) is not written. Remove it to clear this message.`,
          field,
        );
      } else if (managed?.has(col)) {
        err(
          col === 'ID' || col === 'Type'
            ? `“${columnLabel(table, col)}” (Modders: ${col}) is how the game tells it apart from everything else, and 5CAM sets it; changing it here would break it. Remove it.`
            : `“${columnLabel(table, col)}” (Modders: ${col}) is set by 5CAM from this part’s own boxes (its name, text, icon or class); remove it here and use those boxes instead.`,
          field,
        );
      } else if (value === '') {
        // A column added from the dropdown but never given a value would emit
        // `Column = ''` (or an empty XML element) and blank a real database value.
        err(`“${columnLabel(table, col)}” (Modders: ${col}) was added but has no value. Type a value or remove it.`, field);
      } else {
        checkColumnValue(table, col, value, field);
      }
    }
  };

  /**
   * A box of another row a new item writes, kept as a field of its own (an improvement's build action: Builds.Cost): a whole number within the column's limits from the one word source, named by the
   * column's label, as a change's box of the column is. (A new item's own row's boxes are its `columns`, format 9,
   * checked by `checkColumns`.)
   */
  const checkStat = (value: number | null | undefined, table: string, col: string, field: string) => {
    if (value === null || value === undefined) return;
    const limits = columnLimits(table, col);
    const whole = limits?.fraction ? Number.isFinite(value) : Number.isInteger(value);
    // Past the game's whole numbers it would not be kept as typed, whatever the column's own limits say (as checkColumnValue).
    const beyond = limits?.fraction ? undefined : beyondGameWhole(value);
    const low = limits?.min !== undefined && value < limits.min;
    const high = limits?.max !== undefined && value > limits.max;
    if (!whole || low || high) {
      err(`“${columnLabel(table, col)}” must be a ${limits?.fraction ? 'number' : 'whole number'}${rangeWords(limits?.min, limits?.max) ? ` ${rangeWords(limits?.min, limits?.max)}` : ''}.`, field);
    } else if (beyond) {
      err(`“${columnLabel(table, col)}” is ${beyond}.`, field);
    } else {
      const note = limits?.warnAt?.find((w) => w.value === value);
      if (note) warn(`“${columnLabel(table, col)}” is ${value}: ${note.why}.`, field);
    }
  };

  /** Yield amounts and similar counts: the game's columns hold whole numbers; anything else is dropped or truncated. */
  const checkWhole = (value: unknown, what: string, field?: string) => {
    if (value === undefined || value === null) return;
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      err(`${what} must be a whole number, but it is ${typeof value === 'string' ? `“${value}”` : String(value)}.`, field);
    } else if (beyondGameWhole(value)) {
      err(`${what} is ${beyondGameWhole(value)}.`, field);
    }
  };

  // Yield-from-kills / worked-resource-yield rows come from typed editors,
  // but a hand-edited project file (or a future migration) could still carry
  // an unknown yield/resource; an unknown one makes the game discard the row.
  const checkYieldKeys = (yields: Record<string, number | undefined> | undefined, what: string, field?: string) => {
    for (const [yieldType, amount] of Object.entries(yields ?? {})) {
      if (!YIELD_KEYS.has(yieldType)) err(`its ${what} names a yield the game does not have (Modders: ${yieldType}). Remove it, or choose one from the list.`, field);
      else checkWhole(amount, `the ${what} amount for ${humanizeType(yieldType, 'YIELD_')}`, field);
    }
  };
  return { err, warn, todo, checkAsset, checkPicture, checkColumns, checkColumnValue, checkStat, checkWhole, checkYieldKeys };
}

/** True when this project itself adds `type` to the game table `table` (a unit, a building, …). */
export function isProjectType(v: V, table: string, type: string): boolean {
  return v.projectTypesByTable?.get(table)?.has(type) ?? false;
}
