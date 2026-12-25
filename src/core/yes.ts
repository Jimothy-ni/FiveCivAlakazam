/**
 * Whether a stored Yes/No value is a Yes, as the game reads the column (Database::Results::GetBool: anything but 0): the
 * number, its digits, or true. Blank and None are No.
 */
export function isYes(v: unknown): boolean {
  if (v === true || v === 'true') return true;
  if (typeof v === 'string' && v.trim() === '') return false;
  return (typeof v === 'number' || typeof v === 'string') && Number.isFinite(Number(v)) && Number(v) !== 0;
}
