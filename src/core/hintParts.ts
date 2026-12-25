/**
 * What of a box's hint stays under the box and what goes into the tip behind "More".
 *
 * The writer says it, with a line break in the hint: `Short words.\nThe rest.` What stays is one short sentence a
 * newcomer can fill the box in with, and any warning, limit or "Not tried in a game yet", in as few words as they take.
 * The tip holds only what the line does not say: it is read with the line in sight, so it may lean on it, in whole
 * sentences, but says nothing of it again. A rest of 40 characters or fewer goes into the line while that stays short
 * (tests/hint-parts.test.ts holds both). A hint without a break stays whole: nothing is guessed from its words.
 *
 * Where a hint is shown whole or searched, the break reads as a space. Hints are put together with {@link joinHints},
 * never with `+` or a template after a part that may have a break. Nothing is dropped. Browser-safe.
 */

interface HintParts {
  /** What is drawn under the box. */
  stays: string;
  /** What the tip says; '' when all of it stays. */
  tip: string;
}

/** `text` (a hint as it is shown, without its "(Modders: …)" asides or with them) in its two parts. */
export function hintParts(text: string): HintParts {
  const cut = text.indexOf('\n');
  if (cut < 0) return { stays: text, tip: '' };
  // The game's names are shown because someone asked to see them: they stay in sight.
  const asides = text.match(/\s*\(Modders: [^)]*\)/g)?.join('') ?? '';
  const said = asides ? text.replace(/\s*\(Modders: [^)]*\)/g, '') : text;
  const at = said.indexOf('\n');
  return { stays: (said.slice(0, at).trim() + asides).trim(), tip: said.slice(at + 1).replace(/\n/g, ' ').trim() };
}

/** A new item's hint on a change to the game's own: an empty box there keeps the game's, whatever it does on a new item. */
export const hintOfChange = (hint: string): string => joinHints(hint.replace(/ ?\bEmpty: [^.\n]*\./g, '').trim(), 'Empty: the game’s.');

/** Hints said together under one box, in this order: what stays of each, then what each has behind "More". */
export function joinHints(...hints: readonly (string | undefined)[]): string {
  const parts = hints.filter((h): h is string => !!h?.trim()).map(hintParts);
  const stays = parts.map((p) => p.stays).filter(Boolean).join(' ');
  const tip = parts.map((p) => p.tip).filter(Boolean).join(' ');
  return stays && tip ? `${stays}\n${tip}` : stays || tip;
}
