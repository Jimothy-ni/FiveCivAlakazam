/**
 * The characters the game can draw, and what the export writes for the ones it cannot.
 *
 * The game's texts are drawn in six sizes of one font (Assets/UI/Fonts/Tw Cent MT/TwCenMT14 to TwCenMT24.ggxml), each
 * with the same 195 characters: plain ASCII, the Western European letters and marks from U+00A0 to U+00FF, and Œ œ Ř ř.
 * A curly quotation mark or apostrophe, a dash and an ellipsis are not among them. A text control looks a character up
 * there (CivilizationV_DX11.exe 0x560c90) and, when it is missing, draws a space (0x6b9fb4-0x6b9fc8, 0x6bb96c-0x6bb983,
 * 0x6bf8f0-0x6bf8ff): "Santa’s" shows as "Santa s". Only a language whose `Languages.UseExtendedFont` is on is drawn with
 * a font of the computer's instead (0x67cb50 reads it, 0x6be550 chooses). English has it off
 * (Civ5LocalizationDatabaseSchema.sql 23, and English.xml sets no other value). French, German, Spanish and Italian
 * need no letter the font lacks, so they are taken to be the same; their `Languages` rows are not in an English install.
 * The other five cannot be read without it.
 *
 * So the words stay in the project as they were typed, and each mark with a plain twin is written plainly for those
 * five languages and in the .modinfo. What has none is said by the checks (validate/fontLetters.ts).
 */

/** The languages drawn by the game's own font alone, by code. */
export const OWN_FONT_LANGUAGES: ReadonlySet<string> = new Set(['en_US', 'fr_FR', 'de_DE', 'es_ES', 'it_IT']);

/** A run of characters the font has. Tabs and line breaks are no letters of it, and the text writers see to them. */
const DRAWN = /[\t\n\r\x20-\x7e\u00a0-\u00ff\u0152\u0153\u0158\u0159]/;

const TWINS: readonly (readonly [RegExp, string])[] = [
  [/[\u2018-\u201b\u2032\u02bb\u02bc]/g, "'"],
  [/[\u201c-\u201f\u2033]/g, '"'],
  // Between two words with no spaces, a long dash is a pause: a bare hyphen would join them into one word.
  [/(?<=\p{L})\u2014(?=\p{L})/gu, ' - '],
  [/[\u2010-\u2015\u2212]/g, '-'],
  [/\u2026/g, '...'],
  [/\u2022/g, '\u00b7'],
  [/[\u2000-\u200a\u202f\u205f\u3000]/g, ' '],
  // Marks with no shape of their own.
  [/[\u200b-\u200d\u2060\ufeff]/g, ''],
];

/** A text with each mark the game's font lacks written as its plain twin. An accent typed as a mark of its own joins its letter. */
export function plainMarks(text: string): string {
  if (!/[\u0100-\uffff]/.test(text)) return text;
  return TWINS.reduce((t, [mark, plain]) => t.replace(mark, plain), text.normalize('NFC'));
}

/** A text as the export writes it for a language: plain marks where the game's own font draws it, else as typed. */
export const fontText = (text: string, language: string): string => (OWN_FONT_LANGUAGES.has(language) ? plainMarks(text) : text);

/**
 * The characters of a text the game's font lacks and that have no plain twin, each once: players see a space there. Not
 * those no text can hold, which the check of characters refuses (validate/characters.ts).
 */
export function missingLetters(text: string): string[] {
  return [...new Set([...plainMarks(text)].filter((ch) => !DRAWN.test(ch) && !/\p{C}/u.test(ch)))];
}

/** Letters whose plain form is no letter with a mark taken off. */
const PLAIN_LETTERS: Readonly<Record<string, string>> = { Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', ı: 'i', Ħ: 'H', ħ: 'h', Ŧ: 'T', ŧ: 't', ẞ: 'SS', '€': 'EUR', '™': '(TM)' };

/** A word with its missing letters written plainly ("Łódź": "Lódz"), or undefined when one of them has no plain form. */
export function plainLetters(word: string): string | undefined {
  const out = [...plainMarks(word)].map((ch) => (DRAWN.test(ch) ? ch : PLAIN_LETTERS[ch] ?? ch.normalize('NFKD').replace(/\p{M}/gu, ''))).join('');
  return missingLetters(out).length > 0 ? undefined : out;
}
