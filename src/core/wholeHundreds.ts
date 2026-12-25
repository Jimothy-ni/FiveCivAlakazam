/**
 * Percentages the game divides by 100 in whole numbers before it multiplies: what one that is not a whole hundred does,
 * for the check of the item (validate/needsRules.ts) and for what the summary says it does (generate/shared.ts).
 */

/** What the game multiplies by for such a number: 0 from -1 to -199, then a loss (-1 at -200). */
const wholeHundreds = (n: number): number => Math.trunc((100 + n) / 100);
/** What a number that is not a whole hundred above 0 does, from that. `heldAt0`: the game takes a result below 0 for 0. */
export function wholeHundredsWords(n: number, heldAt0: boolean): string {
  const times = wholeHundreds(n);
  if (times < 0 && !heldAt0) return `this turns all of it into ${times === -1 ? 'an equal loss' : `a loss ${-times} times as large`}`;
  if (times <= 0) return 'this takes all of it away';
  return times === 1 ? 'this does nothing' : `this works as ${(times - 1) * 100}`;
}
/** The game holds this one's sum at 0 (CvUnit.cpp 11309). */
export const HELD_AT_0: ReadonlySet<string> = new Set(['UnitFortificationModifier']);

/** Columns the game divides by 100 in whole numbers before it multiplies ((100 + n) / 100), so 1 to 99 do nothing. */
export const WHOLE_HUNDREDS: Readonly<Record<string, { table: string; columns: readonly string[] }>> = {
  technology: { table: 'Technologies', columns: ['UnitFortificationModifier', 'UnitBaseHealModifier'] }, // CvUnit.cpp 11303-11307, 4874-4878
  building: { table: 'Buildings', columns: ['CapturePlunderModifier'] }, // CvPlayer.cpp 1824
  trait: { table: 'Traits', columns: ['PlunderModifier'] }, // CvPlayer.cpp 1825, CvUnit.cpp 13266
  civilization: { table: 'Traits', columns: ['PlunderModifier'] }, // a new civilization's own ability
};

/** What the summary adds to such a number that does not work as it reads: "50 (only whole hundreds count: this does nothing)"; '' for the rest. */
export function wholeHundredsNote(table: string, column: string, value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0 || (n > 0 && n % 100 === 0)) return '';
  if (!Object.values(WHOLE_HUNDREDS).some((t) => t.table === table && t.columns.includes(column))) return '';
  return ` (only whole hundreds count: ${wholeHundredsWords(n, HELD_AT_0.has(column))})`;
}
