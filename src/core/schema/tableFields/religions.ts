/**
 * The Religions table's friendly fields: a new religion, written fresh. A
 * religion row holds only words and icons (docs/reference/game-code/religions-great-works-routes.md Part 1): its name, its
 * Civilopedia text and its big icon are the editor's boxes; the app writes its identity and its small icon in text.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';

export const RELIGIONS_FIELDS: TableFields = {
  // The app writes its identity, its name (Description), its text (Civilopedia), its big icon (IconAtlas,
  // PortraitIndex) from the icon box, and its small icon in text (IconString: [ICON_RELIGION], the general symbol).
  featured: ['ID', 'Type', 'Description', 'Civilopedia', 'IconAtlas', 'PortraitIndex'],
  hidden: [
    {
      column: 'IconString',
      reason:
        /* CityStateStatusHelper.lua 514 */ 'Its small icon inside text. 5CAM uses the game’s general religion symbol until you give it one: import a transparent PNG in Maps and media and choose “Small icon in text” for this religion.',
    },
    {
      column: 'EarliestFoundDate',
      reason: /* religions-great-works-routes.md Part 1, Columns */ 'The game never reads it: no part of its code or screens uses it, and every game religion has -1.',
    },
  ],
  tabs: [{ id: 'basics', label: TAB_NAMES.basics }],
  groups: [],
};

/** Base values the hints and reasons cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Religions', type: 'RELIGION_BUDDHISM', column: 'EarliestFoundDate', value: -1 },
  { table: 'Religions', type: 'RELIGION_PANTHEON', column: 'ID', value: 0 },
  { table: 'Worlds', type: 'WORLDSIZE_STANDARD', column: 'MaxActiveReligions', value: 5 },
  { table: 'Worlds', type: 'WORLDSIZE_HUGE', column: 'MaxActiveReligions', value: 7 },
];
