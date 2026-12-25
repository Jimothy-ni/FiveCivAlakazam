/** A text of the game or another mod without its codes: what a person reads, and nothing lost of its words. */
import { expect, it } from 'vitest';
import { readableText } from '../src/core/gameText';
import { oneLine } from '../src/core/inspect';
import { EXAMPLE_PROJECTS, exampleParts } from '../src/core/examples';

it.each([
  ['[COLOR_POSITIVE_TEXT]Good[ENDCOLOR] news', 'Good news'],
  ['[COLOR:255:0:0:255]Red[/COLOR]', 'Red'],
  ['+2 [ICON_GOLD] Gold in every city.', '+2 Gold in every city.'],
  ['+2 [ICON_GOLD] per turn, +1[ICON_RESEARCH].', '+2 Gold per turn, +1 Science.'],
  ['+3 [ICON_PEACE] Faith and 1 Culture [ICON_CULTURE]', '+3 Faith and 1 Culture'],
  ['Needs 1 [ICON_RES_IRON] and [ICON_RES_HORSE] Horses', 'Needs 1 Iron and Horses'],
  ['[ICON_MY_MOD_LOGO] My mod', 'My mod'],
  ['[ICON_BULLET]One[NEWLINE][ICON_BULLET]Two', '• One\n• Two'],
  ['See [LINK=TECH_SAILING]Sailing[\\LINK].[TAB]Then[SPACE]go', 'See Sailing. Then go'],
  ['[color_red]Lower case[endcolor] [newline] works', 'Lower case\nworks'],
  // Brackets of the maker's own stay.
  ['[WIP] Rome [v2]', '[WIP] Rome [v2]'],
])('%s', (raw, read) => expect(readableText(raw)).toBe(read));

it('is one line among other words', () => expect(oneLine('North[NEWLINE][NEWLINE][COLOR_RED]Pole[ENDCOLOR]')).toBe('North Pole'));

it('leaves no code in the finished examples’ texts, and names nothing twice', () => {
  const texts = EXAMPLE_PROJECTS.flatMap((e) => exampleParts(e.slug)!.components.flatMap((c) => [...Object.values(c.texts ?? {}), ...Object.values(('ability' in c.ext && (c.ext.ability as { texts?: object }).texts) || {})]))
    .filter((t): t is string => typeof t === 'string' && t.includes('['));
  expect(texts.length).toBeGreaterThan(3);
  for (const t of texts) {
    expect(readableText(t)).not.toMatch(/\[[A-Z]/);
    expect(readableText(t)).not.toMatch(/\b(\p{L}{4,}) \1\b/u);
  }
});
