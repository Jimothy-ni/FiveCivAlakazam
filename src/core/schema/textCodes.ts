/**
 * The codes the game turns into a small icon or a colour in its texts (IconFontMapping, Colors; the ones its
 * own texts use most). Shown beside long text boxes, each with what it gives, and put in at a press
 * (renderer editors/shared/TextCodes.tsx). Pure data.
 */
export interface TextCode {
  /** What it shows, in words. */
  label: string;
  code: string;
  /** For a colour: what ends it, so it can go around the words selected. */
  end?: string | undefined;
}

const icon = (label: string, name: string): TextCode => ({ label, code: `[ICON_${name}]` });
const colour = (label: string, name: string): TextCode => ({ label, code: `[COLOR_${name}]`, end: '[ENDCOLOR]' });

export const TEXT_CODES: readonly { heading: string; codes: readonly TextCode[] }[] = [
  {
    heading: 'Icons',
    codes: [
      icon('Food', 'FOOD'),
      icon('Production', 'PRODUCTION'),
      icon('Gold', 'GOLD'),
      icon('Science', 'RESEARCH'),
      icon('Culture', 'CULTURE'),
      // The dove: the game's texts write Faith with it, and it has no icon named for faith.
      icon('Faith', 'PEACE'),
      icon('Tourism', 'TOURISM'),
      icon('Happiness', 'HAPPINESS_1'),
      icon('Unhappiness', 'HAPPINESS_4'),
      icon('Golden age', 'GOLDEN_AGE'),
      icon('Combat Strength', 'STRENGTH'),
      icon('Ranged Strength', 'RANGE_STRENGTH'),
      icon('Moves', 'MOVES'),
      icon('Citizen', 'CITIZEN'),
      icon('Capital', 'CAPITAL'),
      icon('Great People', 'GREAT_PEOPLE'),
      icon('Great Work', 'GREAT_WORK'),
      icon('Influence', 'INFLUENCE'),
      icon('Trade route', 'INTERNATIONAL_TRADE'),
      icon('Spy', 'SPY'),
      icon('Bullet point', 'BULLET'),
    ],
  },
  {
    heading: 'Colours',
    codes: [colour('Green, for good news', 'POSITIVE_TEXT'), colour('Red, for bad news', 'NEGATIVE_TEXT'), colour('Yellow', 'YELLOW')],
  },
];

/** The text with a code put in at the selection (a colour goes around what is selected), and where the caret goes. */
export function withCode(text: string, from: number, to: number, c: TextCode): { text: string; caret: number } {
  const inside = c.end ? text.slice(from, to) : '';
  const put = `${c.code}${inside}`;
  return { text: `${text.slice(0, from)}${put}${c.end ?? ''}${text.slice(to)}`, caret: from + put.length };
}
