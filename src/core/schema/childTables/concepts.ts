/**
 * An encyclopedia page's list: its related pages (Concepts_RelatedConcept), worded from the
 * game's code (docs/reference/game-code/encyclopedia-and-screens.md, Part 3). Only the advisor's window reads them, as a button
 * per row (AdvisorInfoPopup.lua 112-123); the encyclopedia never shows them. A new page is reached there only through
 * a game page that names it, so the list is `twoWay`: each row is written for both pages, as the game writes most of
 * its own (907 of 1,345 pairs).
 */

import { PAGE_CHOICES } from '../conceptPages';
import type { CitedValue } from '../tableFields/types';
import type { ChildTableSpecPatch } from './types';

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Concepts_RelatedConcept',
    add: 'Add a related page',
    parent: 'ConceptType',
    kinds: ['concept'],
    key: ['RelatedConcept'],
    role: 'effect',
    label: 'Related pages',
    hint:
      'Shown as buttons in the advisor’s window. Each goes both ways.\nThe advisor’s window opens from the tutorial’s advisor and from these buttons; the Civilopedia itself never shows related pages. The other page shows a button for this one too: that is how a new page is reached there. The game’s pages have up to 16; Cities has 5, Founding cities among them.',
    columns: [{ column: 'RelatedConcept', label: 'Page', kind: 'ref', ref: PAGE_CHOICES, refTable: 'Concepts', required: true }],
    twoWay: { column: 'RelatedConcept', note: 'Written both ways: the other page shows a button for this one too.' },
    describe: (_row, value) => value('RelatedConcept'),
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Concepts_RelatedConcept', type: 'CONCEPT_CITIES', column: 'RelatedConcept', value: 'CONCEPT_FOUNDING_CITIES', hint: 'child:Concepts_RelatedConcept', shown: 'Founding cities' },
];
