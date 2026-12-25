/**
 * The Concepts table's friendly fields: an encyclopedia page of Game Concepts, new or one of
 * the game's. Two tabs: Basics (its section and place, beside the title and text the editor shell shows) and Related
 * pages (the list, and who answers in the advisor's window). Every hint is from the game's code
 * (docs/reference/game-code/encyclopedia-and-screens.md, K1-K10 and Part 3); every example it gives is in CITED. The columns
 * never offered are in `hidden` with the reason; the title, text and topic are the app's own (MANAGED_COLUMNS).
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { pick } from './build';
import { ADVISOR_CHOICES, PAGE_CHOICES, SECTION_CHOICES } from '../conceptPages';

/** The editor's tab ids, in order. */
export const CONCEPT_TABS = { basics: 'basics', related: 'related' } as const;

export const CONCEPTS_FIELDS: TableFields = {
  // The app writes the title (Description) and the text (Summary) from the editor's own boxes.
  featured: ['ID', 'Type', 'Description', 'Summary'],
  hidden: [
    { column: 'Topic', reason: 'Nothing in the game reads it, but a page must have one: 5CAM writes the page’s title there.' },
    {
      column: 'AdvisorQuestion',
      reason: 'The question the tutorial’s advisor shows as a link, read only for the pages the tutorial itself names (a script of the game), never for a mod’s page; a new page leaves it empty.',
    },
    {
      column: 'CivilopediaPage',
      reason: 'A button in the advisor’s window that opens one of the Civilopedia’s lists (its technologies, units…), which its top buttons already open; a new page has none.',
    },
    { column: 'CivilopediaPageText', reason: 'The words of that button in the advisor’s window; a new page has none.' },
    {
      column: 'InsertAfter',
      reason: 'The game reads “after this page” but cannot keep to it: the game’s next page is placed after the same page and comes first, so the page still ends up last. “Place it before” does what it says.',
    },
  ],
  tabs: [
    { id: CONCEPT_TABS.basics, label: TAB_NAMES.basics },
    { id: CONCEPT_TABS.related, label: 'Related pages' },
  ],
  groups: [
    {
      id: 'place',
      label: 'Where it is listed',
      tab: CONCEPT_TABS.basics,
      fold: 'open',
      texts: [
        {
          ...pick(
            'CivilopediaHeaderType',
            'Section',
            'The section of Game Concepts it is listed in, by its title.\nThe Civilopedia has these 25 and no others; a mod cannot add one. Founding cities is in Cities.',
            SECTION_CHOICES
          ),
          requiredWhy: 'a page with no section, or one not among the 25, is never listed in the Civilopedia and cannot be searched for',
        },
        pick(
          'InsertBefore',
          'Place it before',
          'A page of the same section: one of another stops the Civilopedia. Empty: at the end.\nIt is listed just before the page you pick here. The Civilopedia could not set up its lists otherwise.',
          PAGE_CHOICES,
          'At the end of its section'
        ),
      ],
    },
    {
      id: 'advisor',
      label: 'In the advisor’s window',
      tab: CONCEPT_TABS.related,
      fold: 'open',
      texts: [
        {
          ...pick(
            'Advisor',
            'Advisor who answers',
            'Whose picture and title the advisor’s window shows with the page.\nThat window opens from the tutorial’s advisor and from a related page’s button; the Civilopedia never shows it. The game’s Combat rules pages are answered by the Military advisor.',
            ADVISOR_CHOICES
          ),
          requiredWhy: 'the advisor’s window showing a page with any other advisor stops with an error',
        },
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Concepts', type: 'CONCEPT_FOUNDING_CITIES', column: 'CivilopediaHeaderType', value: 'HEADER_CITIES' },
  { table: 'Concepts', type: 'CONCEPT_COMBAT', column: 'Advisor', value: 'MILITARY' },
];
