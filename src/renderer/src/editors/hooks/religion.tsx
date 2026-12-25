/**
 * A new religion's hooks (its layout is data, src/core/schema/editorLayout.ts):
 * its intro and the notes on what a religion row is: what it does comes from its founder's beliefs, how many are
 * founded is the map size's, and its small icon in text is the general symbol until it is given one. Words: src/core/schema/religions.ts.
 */

import { RELIGION_FOUNDING_WORDS, RELIGION_SMALL_ICON_WORDS } from '../../../../core/schema/religions';
import type { Hook } from './index';
import { Terms } from '../../terms';

export const hooks: Record<string, Hook> = {
  'religion.intro': {
    render: () => (
      <>
        A new religion players can found, like Buddhism or Tengriism.{'\n'}What a religion does comes from the beliefs its founder picks in a game, so a
        religion here is its name, its Civilopedia text and its symbol.
      </>
    ),
  },
  'religion.notes': {
    render: () => (
      <>
        <p className="rj-note"><Terms>{RELIGION_FOUNDING_WORDS}</Terms></p>
        <p className="rj-note"><Terms>{RELIGION_SMALL_ICON_WORDS}</Terms></p>
      </>
    ),
  },
};
