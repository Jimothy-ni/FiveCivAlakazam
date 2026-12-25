/**
 * Lists of a game table that already holds a list hung on another of its columns
 * (docs/reference/game-code/ruins-victories-congress.md Parts A and B). One game table can be two lists: the rows of
 * UnitPromotions_UnitCombats are a promotion's "Offered to these unit types" (by PromotionType) and a unit type's
 * "Promotions it can take" (by UnitCombatType); the rows of HandicapInfo_Goodies are a difficulty level's "Ancient
 * ruin rewards" (by HandicapType) and an ancient ruin reward's "On these difficulty levels" (by GoodyType).
 *
 * A list by the other column has a name of its own here: its spec's `table` and its key in an item's `lists`, in
 * "Go to" and in the settings index. Everything that writes or reads the game's rows asks {@link gameTableOf} for the
 * game table: the clone that copies them, the rows a list adds and removes, the base rows the editors show (written
 * under the list's own name by tools/generate-civ5db.mjs, which reads this file). Browser-safe, no imports.
 */

/** A list's own name → the game table it is rows of, and the column that names the item it hangs on. */
export const LIST_GAME_TABLES: Readonly<Record<string, { table: string; parent: string }>> = {
  UnitCombat_Promotions: { table: 'UnitPromotions_UnitCombats', parent: 'UnitCombatType' },
  Goody_Handicaps: { table: 'HandicapInfo_Goodies', parent: 'GoodyType' },
};

/** The game table a list writes: its own name for every list but those above. */
export function gameTableOf(list: string): string {
  return LIST_GAME_TABLES[list]?.table ?? list;
}
