/** Which values a number column of the game takes. */

/** A decimal number as SQLite reads text in a number column: spaces around it allowed, no hexadecimal, no Infinity. */
const SQLITE_DECIMAL = /^[ \t\n\f\r]*[-+]?(\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?[ \t\n\f\r]*$/i;

/**
 * True for a finite number, or a string SQLite reads as one in a number column ('5', ' 5', '2.5', '1e3' are stored as
 * numbers). Only decimal: JavaScript reads '0x10' as 16 and '0b1' as 1, but SQLite keeps them as words, so the game
 * would read 0.
 */
export function isNumeric(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'boolean') return true;
  return typeof value === 'string' && SQLITE_DECIMAL.test(value) && Number.isFinite(Number(value));
}
