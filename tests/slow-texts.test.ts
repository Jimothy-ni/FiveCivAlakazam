/**
 * Texts from outside 5CAM (another mod's files, a project file) made to be slow to search: each is read in the time its
 * length asks for. A search that began anew at every "[ICON_" that is never closed took minutes for 700 KB.
 */
import { expect, it } from 'vitest';
import { readableText } from '../src/core/gameText';
import { markTerms } from '../src/core/glossaryMarks';
import { modinfoIdentity } from '../src/core/write';
import { parseLibraryFolders } from '../src/main/civ5Mods';

const LONG = 600_000;
const of = (piece: string, end = '') => piece.repeat(Math.ceil(LONG / piece.length)) + end;

it.each([
  ['an icon never closed', readableText, of('[ICON_')],
  ['a colour never closed', readableText, of('[COLOR:')],
  ['a link never closed', readableText, of('[LINK=')],
  ['one long word before an icon', readableText, of('a', '1[ICON_GOLD]')],
  ['spaces', readableText, of(' ', 'x')],
  ['a mod never closed', modinfoIdentity, of('<Mod ')],
  ['quotes never closed', (t: string) => markTerms(t), of('“')],
  ['a library file of empty lines', (t: string) => parseLibraryFolders(t), of('\n', '"')],
] as [string, (t: string) => unknown, string][])('%s', (_, read, text) => {
  const from = performance.now();
  read(text);
  expect(performance.now() - from).toBeLessThan(3000);
});

it('what the codes mean is unchanged', () => {
  expect(readableText('+2 [ICON_GOLD] Gold, [COLOR_POSITIVE_TEXT]good[ENDCOLOR] and [ICON_CULTURE] per turn[NEWLINE][ICON_BULLET]Two')).toBe('+2 Gold, good and Culture per turn\n• Two');
  expect(readableText('a [ICON_ b [ICON_GOLD] c')).toBe('a [ICON_ b Gold c');
  expect(modinfoIdentity('<Mod id="AB-1" version="2"><Properties><Name>Tide</Name>')).toEqual({ id: 'ab-1', name: 'Tide' });
});
