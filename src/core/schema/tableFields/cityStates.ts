/**
 * The MinorCivilizations table's friendly fields: a
 * city-state, new or one of the game's 58. Three tabs: Basics (its kind and
 * colour, beside the name, Based on and text the editor shell shows), City
 * names, and AI priorities. Every hint is from the game's code
 * (docs/reference/game-code/city-states.md, C1-C12 and Parts 4-7); every
 * example it gives is in CITED. The columns never offered are in `hidden` with
 * the reason; the name, adjective and history text are the shell's own boxes.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, ColumnChoices, TableFields } from './types';
import { pick } from './build';
import { CITY_STATE_KINDS, cityStateColourOptions } from '../cityStateKinds';

/** The editor's tab ids, in order. */
export const CITY_STATE_TABS = { basics: 'basics', names: 'names', ai: 'ai' } as const;

/** The five kinds of city-state, each with what it gives. */
const CITY_STATE_KIND_CHOICES: ColumnChoices = {
  options: CITY_STATE_KINDS.map((k) => ({ value: k.type, label: k.label })),
};

/** The city-state colours, each with how many of the game's city-states share it. Read when the picker renders. */
const CITY_STATE_COLOURS: ColumnChoices = {
  get options() {
    return cityStateColourOptions();
  },
};

/** What the kind decides, in one hint: each kind and what it gives. */
const KIND_HINT = `Its kind decides everything it gives. No other kind can be made. Riga: Maritime.\n${CITY_STATE_KINDS.map((k) => `${k.label}: ${k.effect}`).join(' ')} The amounts are the game’s own rules, the same for every city-state of that kind.`;

export const CITY_STATES_FIELDS: TableFields = {
  // The app writes the name (Description, ShortDescription), the adjective and the history text from the editor's own boxes.
  // Its city look is one pick over the three ArtStyle columns (the hook cityState.cityLook; tweaks.ts columnSets).
  featured: ['ID', 'Type', 'Description', 'ShortDescription', 'Adjective', 'Civilopedia', 'ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix'],
  hidden: [
    { column: 'ArtDefineTag', reason: 'Every city-state uses the same city-state art, and yours does too.' },
  ],
  tabs: [
    { id: CITY_STATE_TABS.basics, label: TAB_NAMES.basics },
    { id: CITY_STATE_TABS.names, label: 'City names' },
    { id: CITY_STATE_TABS.ai, label: 'Goals' },
  ],
  groups: [
    {
      id: 'kind',
      label: 'Kind and colour',
      tab: CITY_STATE_TABS.basics,
      fold: 'open',
      texts: [
        {
          ...pick('MinorCivTrait', 'Kind of city-state', KIND_HINT, CITY_STATE_KIND_CHOICES),
          requiredWhy: 'a city-state with no kind gives nothing, and the game shows errors on its city banner and on every city-state screen',
        },
        {
          ...pick(
            'DefaultPlayerColor',
            'Colour',
            'The colour of its borders, city banner and icon. Only the city-state colours are offered.\nCity-states may share one (five of the game’s use cyan), and then they look alike. Riga: cyan.',
            CITY_STATE_COLOURS
          ),
          requiredWhy: 'with no colour the game shows errors on its city banner and on the city-state screens',
        },
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'MinorCivilizations', type: 'MINOR_CIV_RIGA', column: 'MinorCivTrait', value: 'MINOR_TRAIT_MARITIME' },
  { table: 'MinorCivilizations', type: 'MINOR_CIV_RIGA', column: 'DefaultPlayerColor', value: 'PLAYERCOLOR_MINOR_CYAN' },
  { table: 'Resources', type: 'RESOURCE_JEWELRY', column: 'OnlyMinorCivs', value: 1 },
  { table: 'Resources', type: 'RESOURCE_PORCELAIN', column: 'OnlyMinorCivs', value: 1 },
];
