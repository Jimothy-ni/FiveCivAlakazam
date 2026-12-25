/**
 * The game's own English text keys (Language_en_US Tags of the base game,
 * both expansions and every DLC), read from the front-coded list in
 * ./gameTextKeys.generated.ts (tools/extract-civ5-text-keys.mjs writes it from
 * an installed game; tools/game-text-keys.mjs has the encoding).
 *
 * A mod that inserts a text row with one of these keys fails on the table's
 * unique Tag, and the game then drops the mod's whole text file, so every name
 * and description of the mod is lost. Validation refuses such a key unless the
 * mod deliberately rewrites it (a <Delete Tag> before its row).
 *
 * Browser-safe; decoded once, on first use.
 */

import { GAME_TEXT_KEYS_PACKED } from './gameTextKeys.generated';

/** Characters saying how many leading characters a key shares with the one before it (tools/game-text-keys.mjs PREFIX_DIGITS). */
const PREFIX_DIGITS = 'abcdefghijklmnopqrstuvwxyz!#%&()*+,-./:;<=>?@[]^{|}~';

/** Char code -> prefix length, -1 for a key character. */
const DIGIT = new Int8Array(128).fill(-1);
for (let i = 0; i < PREFIX_DIGITS.length; i++) DIGIT[PREFIX_DIGITS.charCodeAt(i)] = i;
const digitAt = (text: string, i: number) => {
  const c = text.charCodeAt(i);
  return c < 128 ? DIGIT[c]! : -1;
};

let keys: ReadonlySet<string> | undefined;

/** Decode a front-coded list (tools/game-text-keys.mjs `frontCode`): each name is a prefix digit, then the characters after the part it shares with the name before; `prefix` is put back in front. */
export function decodeFrontCoded(packed: readonly string[], prefix: string): string[] {
  const out: string[] = [];
  const text = packed.join('');
  let prev = '';
  let i = 0;
  while (i < text.length) {
    const shared = digitAt(text, i);
    if (shared < 0) throw new Error(`front-coded list: unexpected character at ${i}`);
    let j = i + 1;
    while (j < text.length && digitAt(text, j) < 0) j++;
    prev = prev.slice(0, shared) + text.slice(i + 1, j);
    out.push(`${prefix}${prev}`);
    i = j;
  }
  return out;
}

/** Decode the packed text keys. */
export function decodeGameTextKeys(packed: readonly string[]): string[] {
  return decodeFrontCoded(packed, 'TXT_KEY_');
}

/** Every English text key the game has, sorted. */
export function gameTextKeys(): ReadonlySet<string> {
  return (keys ??= new Set(decodeGameTextKeys(GAME_TEXT_KEYS_PACKED)));
}

/** True when the game already has a text row with this key. */
export function isGameTextKey(tag: string): boolean {
  return gameTextKeys().has(tag);
}
