/**
 * One check for the characters a text of the mod cannot hold, used for everything the
 * mod writes: the mod's name, summary, description and author; every item's name, its leader's and ability's names,
 * its texts, its city and spy names and the words of its lists.
 *
 * What really happens to them:
 *  - a character XML 1.0 cannot carry (a C0 control character other than tab, line feed and carriage return; half of a
 *    character pair left alone; the non-characters U+FFFE and U+FFFF) is dropped by the text writer (emit/xml.ts
 *    `stripInvalidXmlChars`, the .modinfo too), so the words would change without a word said;
 *  - in a name, which is one line (a box of one line, a file and folder name, a text the game shows on one line), a
 *    tab or a line break, or DEL, is kept by the writer but has no place: it is refused too.
 * The position is counted in characters as a reader sees them (code points), and the text is shown with each such
 * character as "�".
 */

import { xmlInvalidChar } from '../vendor/modules/ts-utils';

/** A tab, line break or DEL: fine in a text of several lines, not in a name. */
const ONE_LINE = /[\t\n\r\u007F]/;

interface BadCharacter {
  /** Its place, counted in code points from 1. */
  at: number;
  codePoint: number;
  kind: 'control' | 'half' | 'noncharacter' | 'lineBreak';
}

/** The first character `text` cannot hold, or null; `oneLine` for a name. */
export function badCharacter(text: string, oneLine: boolean): BadCharacter | null {
  const xml = xmlInvalidChar(text);
  const line = oneLine ? ONE_LINE.exec(text) : null;
  const first = xml && (!line || xml.index <= line.index) ? { index: xml.index, codePoint: xml.codePoint } : line ? { index: line.index, codePoint: line[0].charCodeAt(0) } : null;
  if (!first) return null;
  const cp = first.codePoint;
  const kind: BadCharacter['kind'] = cp >= 0xd800 && cp <= 0xdfff ? 'half' : cp === 0xfffe || cp === 0xffff ? 'noncharacter' : cp === 9 || cp === 10 || cp === 13 || cp === 0x7f ? 'lineBreak' : 'control';
  return { at: Array.from(text.slice(0, first.index)).length + 1, codePoint: cp, kind };
}

/** The text with every character it cannot hold shown as "�" (a line break shown as it is in a text of several lines), cut to `max` characters. */
export function printable(text: string, max = 60, oneLine = true): string {
  const shown = Array.from(text, (ch) => (badCharacter(ch, oneLine) ? '�' : ch));
  return shown.length > max ? `${shown.slice(0, max - 1).join('')}…` : shown.join('');
}

const u = (cp: number) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;

/**
 * The problem with a text of the mod, in plain words, or undefined: `box` names it as the editor does ("Adjective",
 * "City names"), `oneLine` for a name, `fileName` for a name that is also a file and folder name (the mod's).
 */
export function characterProblem(box: string, text: string, oneLine: boolean, fileName = false): string | undefined {
  const bad = badCharacter(text, oneLine);
  if (!bad) return undefined;
  const what =
    bad.kind === 'control' || bad.codePoint === 0x7f
      ? `an invisible control character (${u(bad.codePoint)})`
      : bad.kind === 'half'
        ? `a broken character (${u(bad.codePoint)}), half of an emoji or a rare letter`
        : bad.kind === 'noncharacter'
          ? `the code ${u(bad.codePoint)} (not a character)`
          : bad.codePoint === 9
            ? 'a tab'
            : 'a line break';
  // Windows refuses the C0 control characters (below U+0020) in a file or folder name; for the rest of a name that is
  // also one (DEL, a non-character, half a pair) the true reason is the writer's or the one line's.
  const then =
    fileName && bad.codePoint < 0x20
      ? 'which a file or folder name cannot have on Windows'
      : bad.kind === 'lineBreak'
        ? 'which a name cannot have'
        : 'which would be dropped when the mod is written';
  return `the box “${box}”, at character ${bad.at}, has ${what} (“${printable(text, 60, oneLine)}”), ${then}. Retype it.`;
}
