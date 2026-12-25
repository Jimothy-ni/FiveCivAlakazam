/**
 * Reading a stored value of a game column, as the game reads it: one place, so every rule reads the same value the same
 * way. (Yes or No: ./yes.ts.)
 */

/** The number a value is; 0 for blank, None and words, as the game reads them in a number column. */
export const num = (v: unknown): number => (Number.isFinite(Number(v ?? 0)) ? Number(v ?? 0) : 0);

/** The same where blank says something else than 0 (keep the base's, no limit): undefined for blank and None, NaN for words. */
export const numOrBlank = (v: unknown): number | undefined => (v === undefined || v === null || v === '' ? undefined : Number(v));

/** Whether a column that names something names anything. */
export const set = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** Whether an item writes the column at all: None (null) is a value, blank is not. */
export const written = (v: unknown): boolean => v !== undefined && v !== '';
