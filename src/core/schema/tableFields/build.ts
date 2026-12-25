/** Compact spec builders, so a table with a hundred columns stays readable. */

import type { ColumnChoices, ColumnFlagSpec, ColumnNumberSpec, ColumnTextSpec } from './types';

/** A number box. */
export const n = (column: string, label: string, hint?: string, min?: number): ColumnNumberSpec => ({ column, label, hint, min });
/** A Yes/No flag. */
export const f = (column: string, label: string, hint?: string): ColumnFlagSpec => ({ column, label, hint });
/**
 * A Yes/No box over a column of whole numbers the game only tests (it reads the column as a Yes/No, or asks whether it is
 * above 0). Older versions showed a number box, so a project may hold 3: kept, exported as it is, and warned about.
 */
export const yes = (column: string, label: string, hint?: string): ColumnFlagSpec => ({ column, label, hint, wasNumber: true });
/** A text box. */
export const tx = (column: string, label: string, hint?: string): ColumnTextSpec => ({ column, label, hint });
/** A Type column the catalogues know: a picker of `choices` instead of a text box. */
export const pick = (column: string, label: string, hint: string | undefined, choices: ColumnChoices, noneLabel?: string): ColumnTextSpec =>
  noneLabel ? { column, label, hint, choices, noneLabel } : { column, label, hint, choices };
/** A column holding a text key (TXT_KEY_…), not words. */
export const key = (column: string, label: string, hint?: string): ColumnTextSpec => ({ column, label, hint, textKey: true });
