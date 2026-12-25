/**
 * Small formatting helpers shared across the whole project (core generators and
 * validation, plus the renderer's editors). The counterpart to ids.ts, which
 * turns a display name into a database identifier — these turn identifiers and
 * values back into human-readable prose.
 */

/**
 * Render a SCREAMING_SNAKE database type as readable lowercase words for
 * explanation/summary prose: strip the table prefix, lowercase, and turn the
 * remaining underscores into spaces.
 *
 * e.g. `humanizeType('UNIT_SKY_FORTRESS', 'UNIT_')` === `'sky fortress'`.
 */
/** An item named at the head of a message about it: `"Rowan": `, and one with no name yet as unnamed. */
export const messageHead = (name: string): string => `${quotedName(name)}: `;
/** A name typed as one whole quotation: “The Cliff”, "The Cliff", «The Cliff», „The Cliff“, 「The Cliff」. */
const QUOTATION = /“[^“”]+”|"[^"]+"|«[^«»]+»|»[^«»]+«|„[^„“”]+[“”]|「[^「」]+」|『[^『』]+』/;
const ONE_QUOTATION = new RegExp(`^(?:${QUOTATION.source})$`);
const HEAD = new RegExp(`^(?:“.*?”|${QUOTATION.source}): `);
/** A message without the item's name at its head ({@link messageHead}). */
export const withoutHead = (message: string): string => message.replace(HEAD, '');
/**
 * An item's name in quotation marks within a sentence; one with no name yet is “Unnamed”, as the list of parts calls it,
 * and one typed with quotation marks round it keeps those alone.
 */
export function quotedName(name: string): string {
  const typed = name.trim() || 'Unnamed';
  return ONE_QUOTATION.test(typed) ? typed : '“' + typed + '”';
}

export function humanizeType(type: string, prefix: string): string {
  return type.replace(prefix, '').toLowerCase().replace(/_/g, ' ');
}

/** Known acronyms kept upper-case when humanizing a PascalCase column name. */
const COLUMN_ACRONYMS = new Set(['AI', 'HP', 'XP', 'UI', 'SS', 'DOF', 'DLC', 'LOS', 'ZOC', 'GG', 'UU', 'ID']);

/**
 * Render a PascalCase database column name as a readable, sentence-case label:
 * split on camel-case and letter↔digit boundaries, keep known acronyms upper,
 * keep lone trailing capitals (GridX → "Grid X"), lower-case the rest.
 *
 * e.g. `humanizeColumn('RequiresEnhancedReligion')` === `'Requires enhanced religion'`,
 * `humanizeColumn('GoldMaintenance')` === `'Gold maintenance'`,
 * `humanizeColumn('AIObjective')` === `'AI objective'`.
 */
export function humanizeColumn(name: string): string {
  const words = name
    .replace(/_/g, ' ')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // acronym before a word: "AIObjective" → "AI Objective"
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camel boundary: "GoldMaintenance" → "Gold Maintenance"
    .replace(/([A-Za-z])(\d)/g, '$1 $2') // letter→digit: "Times100" → "Times 100"
    .split(/\s+/)
    .filter(Boolean);
  return words
    .map((w, i) => {
      if (COLUMN_ACRONYMS.has(w.toUpperCase())) return w.toUpperCase();
      if (/^\d+$/.test(w)) return w;
      if (w.length === 1) return w; // lone letter like X / Y
      const lower = w.toLowerCase();
      return i === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    })
    .join(' ');
}

/** "1 file", "3 files": a count and its noun, with the singular written as its own word. */
export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** "+2", "−1", "+0": a change with its sign, as a screen shows it; a value missing or not a number reads as 0. */
export function signedNumber(n: unknown): string {
  const v = Number(n ?? 0) || 0;
  return v >= 0 ? `+${v}` : `\u2212${-v}`;
}

/** Words shortened to `most` characters, never inside one (an emoji), with “…” right after the last word: no comma or stop before it. */
export function shortened(words: string, most: number): string {
  const chars = Array.from(words);
  return chars.length > most ? `${chars.slice(0, most - 1).join('').replace(/[\s.,;:…]+$/, '')}…` : words;
}

/** A sentence that ends in words with an end of their own ("“Is it?”.", "and so on..") without the second full stop. */
export const oneEnd = (sentence: string): string => sentence.replace(/([.!?…]”|(?<!\.)\.)\.(?=\s|$)/g, '$1');

/** "25% faster", "10% slower": a build speed. */
export const faster = (n: unknown): string => { const v = Number(n ?? 0) || 0; return `${Math.abs(v)}% ${v < 0 ? 'slower' : 'faster'}`; };

/** "a", "a and b", "a, b and c". */
export function andList(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** "a", "a or b", "a, b or c". */
export function orList(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/**
 * "a" or "an" for the word that follows, by its sound: "an improvement", "an
 * Armory", "a unit", "a unique ability", "a one-off", "an hour". Used wherever
 * a sentence builds "a <noun>" from a word it does not know in advance.
 */
export function aOrAn(word: string): 'a' | 'an' {
  const w = word.trim().toLowerCase();
  // A vowel letter with a "y" or "w" sound, and a silent h.
  if (/^(?:uni|use|usu|uti|ura|eu|ewe|one|once|ufo)/.test(w)) return 'a';
  if (/^(?:hour|honest|honou?r|heir)/.test(w)) return 'an';
  return /^[aeiou]/.test(w) ? 'an' : 'a';
}

/** The article a name starts with ("The" of "The Elves"), or undefined. */
export const ownArticle = (name: string): string | undefined => /^(the|an?)\s+\S/i.exec(name.trim())?.[1];

/** Whether a name brings its own article ("The Elves", "A Long Night"), so that a sentence must not add another. */
const hasArticle = (name: string) => ownArticle(name) !== undefined;

/** A name after "the" in a sentence or a longer name: "The Atlantis", and "The Elves" as it is. */
export function withThe(name: string, the: 'the' | 'The' = 'the'): string {
  return hasArticle(name) ? name.trim() : `${the} ${name}`;
}

/** A name inside a sentence: "the North Pole" for "The North Pole"; another name as it is. */
export const inSentence = (name: string) => name.trim().replace(/^The\s+(?=\S)/, 'the ');

/** A name without the article it brings, for words that have their own ("the Great Canal project"). */
export const withoutArticle = (name: string) => (hasArticle(name) ? name.trim().replace(/^\S+\s+/, '') : name.trim());

/**
 * A civilization's long name when it has none of its own: "Atlantis Empire", "Elves Empire". Without "The", as the game
 * writes its own ("American Empire"): its sentences put one in front (CvAdvisorCounsel.cpp 759 on, CvPlayer.cpp 3009).
 */
export const empireName = (name: string) => `${withoutArticle(name)} Empire`;

/** The word with its article: "an improvement", "a unit"; a name that brings its own keeps it. */
export function withArticle(word: string): string {
  if (hasArticle(word)) return word;
  return `${aOrAn(word)} ${word}`;
}

/** "Stonehenge’s", "the Pyramids’": a name with its possessive ending. */
export function possessive(name: string): string {
  return /s[”)]?$/i.test(name.trim()) ? `${name}’` : `${name}’s`;
}

/** Names that are their own plural ("2 Infantry", "3 Samurai"), by how they end. */
const SAME_IN_PLURAL = /(?:infantry|cavalry|artillery|samurai|siege|aircraft|bowmen|men|s)$/i;
/** A name as many of it are called: "Swordsmen", "Ships of the Line", "Janissaries"; one the game or a player writes as a plural stays. */
export function severalOf(name: string): string {
  const [, head, rest] = /^(.*?)( of .*| \(.*)?$/.exec(name)!;
  if (!head || SAME_IN_PLURAL.test(head)) return name;
  const many = /man$/i.test(head) ? head.replace(/an$/i, 'en') : /[^aeiou]y$/i.test(head) ? head.replace(/y$/i, 'ies') : /(?:ch|sh|x|z)$/i.test(head) ? `${head}es` : `${head}s`;
  return `${many}${rest ?? ''}`;
}
/** "2 Swordsmen", "1 Swordsman": so many of a thing, by its name. */
export const countOf = (n: number, name: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? name : severalOf(name)}`;

/** The units of a combat type: "Scout units" (the type is called Scouts), "Melee units". */
export const unitsOf = (combatType: string): string => `${combatType.trim().replace(/([^s])s$/, '$1')} units`;

/** A text to read with the minus sign before its numbers: the hyphen the texts are typed with closes up to the word before it ("160.-1"). */
export const withMinus = (text: string): string => text.replace(/(^|[\s(“])-(?=\d)/g, '$1\u2212');

/**
 * The signs that look alike as one: the apostrophes (’ ‘ ʼ ′ ` ´), the double quotes (“ ” „ « ») and the hyphens, dashes and
 * the minus sign, as a keyboard has them. For both sides of a search only: a name typed is found whichever sign it is
 * written with.
 */
export const plainSigns = (text: string): string =>
  text.replace(/[\u2018-\u201b\u02b9\u02bb-\u02bd\u2032\u2035`\u00b4\uff07]/g, "'").replace(/[\u201c-\u201f\u2033\u2036\u00ab\u00bb\uff02]/g, '"').replace(/[\p{Pd}\u2212]/gu, '-');
