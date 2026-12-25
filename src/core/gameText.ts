/**
 * Line breaks between a text box and the game: the maker presses Enter; the game's texts hold `[NEWLINE]`
 * (vendor/domains/civ5/game-text.ts). The project keeps either, as typed; the export writes only the game's.
 */
import { TEXT_CODES } from './schema/textCodes';
import { asGameParagraphs } from './vendor/domains/civ5/game-text';

/** A line break in any spelling asGameParagraphs reads. */
const LINE_BREAK = /[\n\r\v\f\u0085\u2028\u2029]/;

/** A text as the export writes it: its line breaks as the game's; one with none as it is. */
export const writtenText = (words: string): string => (LINE_BREAK.test(words) ? asGameParagraphs(words) : words);

/** A stored text as its box shows it: each `[NEWLINE]` as a line break, or as it is where the export would then write another text. */
export function typedText(stored: string): string {
  const typed = stored.replace(/\[NEWLINE\]/g, '\n');
  return writtenText(typed) === writtenText(stored) ? typed : stored;
}

/** The icons with a name, by code: the ones 5CAM offers beside a text box. */
const ICON_WORDS = new Map(TEXT_CODES.flatMap((g) => g.codes).filter((c) => !c.end).map((c) => [c.code.slice(1, -1).toUpperCase(), c.label]));
/** What an icon shows, in words: a resource's by its name ("ICON_RES_IRON"). '' for one nobody could name, such as a mod's own. */
function iconWords(code: string): string {
  if (code === 'ICON_BULLET') return '•';
  const resource = /^ICON_RES_(.+)$/.exec(code)?.[1]?.replace(/_/g, ' ').toLowerCase();
  return ICON_WORDS.get(code) ?? (resource ? resource[0]!.toUpperCase() + resource.slice(1) : '');
}
/**
 * Every code of the game's texts but the icons and the line break: colours, links and spaces it draws itself. A code ends
 * before the next "[": looking further from each one that is never closed took minutes on a text of nothing else.
 */
const SILENT_CODES = /\[(?:COLOR[_:=][^\][]*|\/?ENDCOLOR|\/COLOR|LINK[=_][^\][]*|[\\/]LINK|ENDLINK|STYLE[_:=][^\][]*|ENDSTYLE|TAB|SPACE)\]/gi;
const wordStart = (word: string | undefined) => (word ?? '').toLowerCase().slice(0, 4);

/**
 * A text of the game or of another mod as a reader sees it, without its codes: `[NEWLINE]` breaks the line, colours and
 * links leave their words, and an icon gives way to its name ("+2 [ICON_GOLD] per turn") unless the text names it
 * beside it, as the game's own do ("+2 [ICON_GOLD] Gold").
 */
export function readableText(text: string): string {
  const plain = text.replace(/\s+/g, ' ').replace(SILENT_CODES, (code) => (/^\[(TAB|SPACE)\]$/i.test(code) ? ' ' : ''));
  const parts = plain.split(/(\[ICON_[^\][]*\])/i);
  return parts.map((part, i) => {
    if (i % 2 === 0) return part;
    const code = part.slice(1, -1).toUpperCase();
    const words = iconWords(code);
    if (words === '•') return ' • ';
    const own = [...words.split(' '), ...code.split('_').slice(1)].map(wordStart).filter((w) => w.length > 2);
    const next = /^\s*(\p{L}+)/u.exec(parts[i + 1] ?? '')?.[1];
    // The last word is in the last letters; from the start of a long text the search would begin anew at each.
    const before = /(\p{L}+)\s*$/u.exec((parts[i - 1] ?? '').slice(-80))?.[1];
    return !words || own.includes(wordStart(next)) || own.includes(wordStart(before)) ? '' : ` ${words} `;
  }).join('').replace(/ {2,}/g, ' ').replace(/ ([.,;:!?)])/g, '$1').replace(/ ?\[NEWLINE\] ?/gi, '\n').trim();
}
