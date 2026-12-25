/**
 * The game leaders' own words, read from the user's own Civilization V install at run time (never shipped with 5CAM:
 * the dialogue is the game's text). This file is the browser-safe part: which text files hold the leaders' dialogue,
 * in which order the game loads them, a bounded parse of one file's English rows, and the lines each game leader's
 * Diplomacy_Responses row gives. The main process finds and reads the files (src/main/civ5Game.ts) and hands the
 * result to the renderer through the preload API (`leaderLines`).
 *
 * The files are untrusted input: the parse reads only `<Row Tag="…"><Text>…</Text></Row>` inside `<Language_en_US>`,
 * decodes only the five XML entities and numeric references (no DOCTYPE, no entity of the file's own: a file that
 * declares one is refused), keeps strings only, and stops at fixed sizes.
 */

import { gameResponses, likeMatches } from './diplomacy';
import { stripInvalidXmlChars } from '../emit/xml';

/** The English words of each game leader's row, by its Response pattern, in key order. */
type LeaderLines = Readonly<Record<string, readonly string[]>>;

/** What the main process found: the words, or why there are none (the renderer then shows counts). */
export type LeaderLinesResult = { found: true; lines: LeaderLines; files: number } | { found: false; why: LeaderLinesWhy };

/**
 * Why there are no words (src/main/civ5Game.ts), which the renderer turns into plain words and the advice that fits:
 * the game is in none of the Steam libraries; its folder holds no leader dialogue; it could not be read; the read took
 * too long; the reader failed (out of memory, a crash); or this window has no way to read files (the web preview).
 */
export type LeaderLinesWhy = 'notInLibraries' | 'noDialogue' | 'unreadable' | 'tooSlow' | 'failed' | 'noBridge';

/** Limits of one read: files, bytes of a file, bytes in all, rows of a file, characters of one text. */
interface LeaderDialogLimits {
  files: number;
  fileBytes: number;
  totalBytes: number;
  rowsPerFile: number;
  textChars: number;
}
export const LEADER_DIALOG_LIMITS: Readonly<LeaderDialogLimits> = { files: 200, fileBytes: 2_000_000, totalBytes: 12_000_000, rowsPerFile: 5_000, textChars: 4_000 };

/**
 * Whether a path under the game's Assets folder (with `/`) is a file of English leader dialogue the game loads in a
 * normal game: `Gameplay/XML/NewText/EN_US/LeaderDialog/…` (the base game) or `DLC/<pack>/Gameplay/XML/Text/en_US/
 * LeaderDialog/…`; never a scenario's.
 */
export function isLeaderDialogFile(rel: string): boolean {
  const p = rel.replace(/\\/g, '/');
  if (!/\.xml$/i.test(p) || /scenario/i.test(p)) return false;
  return /^Gameplay\/XML\/NewText\/EN_US\/LeaderDialog\/[^/]+$/i.test(p) || /^DLC\/[^/]+\/Gameplay\/XML\/Text\/en_US\/LeaderDialog\/[^/]+$/i.test(p);
}

/** The order the game loads them in, so a key in several takes the last: the base game, Gods and Kings, other DLC, Brave New World. */
export function leaderDialogOrder(rels: readonly string[]): string[] {
  const rank = (rel: string) => (/^DLC\/Expansion2\//i.test(rel) ? 3 : /^DLC\/Expansion\//i.test(rel) ? 1 : /^DLC\//i.test(rel) ? 2 : 0);
  return [...rels].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

const ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

/** Whether XML 1.0 allows a character (tab, LF, CR, and the planes but surrogates, U+FFFE and U+FFFF). */
const xmlAllowed = (n: number) => n === 9 || n === 10 || n === 13 || (n >= 0x20 && n <= 0xd7ff) || (n >= 0xe000 && n <= 0xfffd) || (n >= 0x10000 && n <= 0x10ffff);

/** The five XML entities and numeric references to characters XML allows; anything else is left as written (never expanded). */
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-z]{2,4});/g, (whole, e: string) => {
    if (e.startsWith('#')) {
      const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return xmlAllowed(n) ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[e] ?? whole;
  });
}

/** Text with every character XML 1.0 cannot carry taken out, in one pass (the text writer's own rule, emit/xml.ts). */
function withoutXmlInvalid(text: string): string {
  return stripInvalidXmlChars(text);
}

/**
 * The next place of `needle` at or after a position that only moves forward: each search starts where the last one
 * found, so all the searches of one parse cost one pass over the text.
 */
function forward(text: string, needle: string): (from: number) => number {
  let at = -2;
  return (from) => {
    if (at === -1 || (at !== -2 && at >= from)) return at;
    at = text.indexOf(needle, from);
    return at;
  };
}

/** The longest tag read (a longer one is passed over): the game's tags are a few dozen characters. */
const TAG_MAX = 400;
const TAG_NAME = /^<(\/?)([A-Za-z_][A-Za-z0-9_.:-]*)/;
const TAG_ATTR = /\bTag\s*=\s*(["'])([A-Za-z0-9_]{1,200})\1/;

/**
 * The English rows of one game text file (Tag → Text), read by one forward scan over its markup:
 *  - comments, CDATA sections, declarations and processing instructions outside a text are passed over, so a block
 *    or row marker inside them is never read;
 *  - only `<Language_en_US …>` blocks (attributes allowed) are read; a block of another language is passed over whole,
 *    and a `</Language_en_US>` counts only as a tag, never inside a comment;
 *  - a `<Row … Tag="…">` (or `Tag='…'`) opens a row, `<Row/>` and other tags (`<Rows>`) do not; its `<Text …>` is
 *    plain text (the five entities and numeric references to allowed characters decoded) and CDATA (taken as it is),
 *    mixed, up to `</Text>`, each piece capped as it is added, then the characters XML cannot carry taken out;
 *  - names are matched in their case: XML is case-sensitive and the game's files write them so (whether the game's
 *    own loader, which is outside the code read, accepts other cases is not known).
 * A file that declares a DOCTYPE or an entity is refused (empty); the scan stops at a missing close or a limit, and
 * never goes back, so a crafted file costs one pass.
 */
export function parseEnglishRows(xml: string, limits: Readonly<LeaderDialogLimits> = LEADER_DIALOG_LIMITS): Map<string, string> {
  const out = new Map<string, string>();
  if (xml.length > limits.fileBytes || /<!DOCTYPE|<!ENTITY/i.test(xml)) return out;
  const lt = forward(xml, '<');
  const gt = forward(xml, '>');
  const commentEnd = forward(xml, '-->');
  const cdataEnd = forward(xml, ']]>');
  /** Past a comment, CDATA or declaration that starts at `p`; -1 when it is not closed. */
  const pastSpecial = (p: number): number => {
    if (xml.startsWith('<!--', p)) {
      const e = commentEnd(p + 4);
      return e < 0 ? -1 : e + 3;
    }
    if (xml.startsWith('<![CDATA[', p)) {
      const e = cdataEnd(p + 9);
      return e < 0 ? -1 : e + 3;
    }
    const e = gt(p);
    return e < 0 ? -1 : e + 1;
  };
  let lang: 'none' | 'en' | 'other' = 'none';
  let row: string | undefined;
  let i = 0;
  while (i >= 0 && i < xml.length) {
    const p = lt(i);
    if (p < 0) break;
    if (xml.startsWith('<!', p) || xml.startsWith('<?', p)) {
      i = pastSpecial(p);
      continue;
    }
    const e = gt(p);
    if (e < 0) break;
    i = e + 1;
    if (e - p > TAG_MAX) continue;
    const tag = xml.slice(p, e + 1);
    const m = TAG_NAME.exec(tag);
    if (!m) continue;
    const closing = m[1] === '/';
    const name = m[2]!;
    const selfClosing = !closing && tag.endsWith('/>');
    if (name.startsWith('Language_')) {
      if (closing) {
        if ((lang === 'en' && name === 'Language_en_US') || (lang === 'other' && name !== 'Language_en_US')) lang = 'none';
      } else if (!selfClosing && lang === 'none') lang = name === 'Language_en_US' ? 'en' : 'other';
      row = undefined;
      continue;
    }
    if (lang !== 'en') continue;
    if (name === 'Row') {
      row = !closing && !selfClosing ? TAG_ATTR.exec(tag)?.[2] : undefined;
      continue;
    }
    if (name !== 'Text' || closing || selfClosing || !row) continue;
    // The row's text: plain text and CDATA up to </Text>; comments in it skipped; any other tag ends it unread.
    let words = '';
    const add = (piece: string) => {
      if (words.length < limits.textChars) words += piece.slice(0, limits.textChars - words.length);
    };
    let k = e + 1;
    let done = false;
    for (;;) {
      const q = lt(k);
      if (q < 0) return out;
      add(decode(xml.slice(k, q)));
      if (xml.startsWith('<![CDATA[', q)) {
        const ce = cdataEnd(q + 9);
        if (ce < 0) return out;
        add(xml.slice(q + 9, ce));
        k = ce + 3;
        continue;
      }
      if (xml.startsWith('<!--', q)) {
        const ce = commentEnd(q + 4);
        if (ce < 0) return out;
        k = ce + 3;
        continue;
      }
      if (xml.startsWith('</Text>', q) || /^<\/Text\s*>/.test(xml.slice(q, q + 20))) {
        const te = gt(q);
        if (te < 0) return out;
        k = te + 1;
        done = true;
      }
      break;
    }
    if (done) {
      if (out.size >= limits.rowsPerFile) return out;
      out.set(row, withoutXmlInvalid(words));
      row = undefined;
      i = k;
    } else i = k;
  }
  return out;
}

/**
 * The lines each game leader's own row gives (not the shared GENERIC rows), from the English texts of the dialogue
 * files merged in load order: every key the row's Response matches with the game's LIKE, in key order. A row whose
 * pattern matches no text is left out.
 */
export function leaderLinesFrom(texts: ReadonlyMap<string, string>): Record<string, string[]> {
  const keys = [...texts.keys()].sort();
  const out: Record<string, string[]> = {};
  for (const r of gameResponses()) {
    if (r.leader === 'GENERIC' || out[r.response]) continue;
    const words = keys.filter((k) => likeMatches(r.response, k)).map((k) => texts.get(k)!);
    if (words.length) out[r.response] = words;
  }
  return out;
}
