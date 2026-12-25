/**
 * The words of a game name this mod made for an item it no longer has: "PROMOTION_XMAS_REINDEER_FLIGHT" is "Reindeer
 * Flight" in a mod whose prefix is XMAS. Undefined for a name without the mod's prefix (the game's, another mod's, a slip).
 */
export function missingItemName(type: string, prefix: string): string | undefined {
  const at = prefix ? type.indexOf(`_${prefix}_`) : -1;
  const words = at > 0 ? type.slice(at + prefix.length + 2) : '';
  return words ? words.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : undefined;
}
