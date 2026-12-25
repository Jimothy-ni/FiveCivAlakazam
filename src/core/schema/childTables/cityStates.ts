/**
 * A city-state's lists, worded from the game's code
 * (docs/reference/game-code/city-states.md, Parts 2 and 3). A new
 * city-state keeps the AI priorities of the one it is based on
 * (src/core/schema/cloneCoverage.ts) but not its city names: its first city
 * name is its own name, and the list starts with it (`startsWith`).
 */

import { DB_CITY_STATES } from '../civ5db.generated';
import type { CitedValue } from '../tableFields/types';
import { FLAVORS } from '../tableFields/choices';
import { usualPrioritiesOffer } from '../cityStateValues';
import { OWN_NAME, type ChildTableSpecPatch } from './types';
import { isNew } from '../../types';

/** The game's city-states' name keys (TXT_KEY_CITYSTATE_GENEVA), in words ("Geneva"): their city names are those keys. */
const NAME_OF_KEY = new Map(DB_CITY_STATES.map((c) => [c.nameKey, c.label]));

/** A city name as a player reads it: a game city-state's own name for its key, else the words as written. */
export function cityNameWords(value: unknown): string {
  const text = String(value ?? '');
  if (text === OWN_NAME) return 'Its own name';
  return NAME_OF_KEY.get(text) ?? text;
}

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'MinorCivilization_CityNames',
    add: 'Add a name',
    parent: 'MinorCivType',
    kinds: ['cityState'],
    key: ['CityName'],
    role: 'effect',
    label: 'City names',
    hint: 'The first is its capital’s name.\nEach city it founds takes the first name in this list that no city in the world has, and no city that was destroyed had. When none is left, it takes a name from a civilization’s list instead, so a capital named like a city of a civilization in the game may end up with another name. A city-state rarely has more than its capital, so later names are seldom used. Names added here come after the ones kept: to name the capital otherwise, add its name and use “Make it first” on it, which writes the whole list again (names another mod loaded before this one added are lost). Each of the game’s city-states has one, its own name, and a new city-state’s list starts with its own name.',
    columns: [{ column: 'CityName', label: 'Name', kind: 'words' }],
    describe: (row) => cityNameWords(row.CityName),
    // The capital takes the first name no city has (CvPlayer::getCivilizationCityName walks the list from the first; Part 2).
    ordered: { why: 'the first is the capital’s name' },
    // A new city-state's capital is named after it (its own name, written by the app); the game's city-states do the same.
    startsWith: (item) => (isNew(item.component, 'cityState') ? [{ CityName: OWN_NAME }] : []),
  },
  {
    table: 'MinorCivilization_Flavors',
    add: 'Add a goal',
    label: 'Goals',
    hint: '0 to 20, what it builds and how it fights. To switch a goal off, set it to 0: a missing one counts as 5.\nThese are for the city-state’s own computer player, and change nothing the city-state gives. Each game moves every goal above 0 by up to 2 at random, and its personality (picked at random each game) changes the three fighting goals: a hostile one moves each by up to 2 more either way, a friendly one sets all three to 10, and with either none passes 10. The game’s city-states set Wonders, Nuke and Expansion to 0, and the goals of their kind high: Riga, which is Maritime, has Naval 8 and Growth 8.',
    columns: [
      { column: 'FlavorType', label: 'Goal', kind: 'ref', ref: FLAVORS, refTable: 'Flavors' },
      { column: 'Flavor', label: 'How much', kind: 'number', required: true },
    ],
    describe: (row, value) => `${value('FlavorType')} ${Number(row.Flavor ?? 0)}`,
    // The usual priorities of its kind, a click away (src/core/schema/cityStateValues.ts).
    suggest: (item) => usualPrioritiesOffer(item),
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'MinorCivilization_Flavors', type: 'MINOR_CIV_RIGA', column: 'Flavor', value: 8, where: { FlavorType: 'FLAVOR_NAVAL' }, hint: 'child:MinorCivilization_Flavors' },
  { table: 'MinorCivilization_Flavors', type: 'MINOR_CIV_RIGA', column: 'Flavor', value: 8, where: { FlavorType: 'FLAVOR_GROWTH' } },
  { table: 'MinorCivilization_Flavors', type: 'MINOR_CIV_RIGA', column: 'Flavor', value: 0, where: { FlavorType: 'FLAVOR_WONDER' } },
  { table: 'MinorCivilization_Flavors', type: 'MINOR_CIV_RIGA', column: 'Flavor', value: 0, where: { FlavorType: 'FLAVOR_NUKE' } },
  { table: 'MinorCivilization_Flavors', type: 'MINOR_CIV_RIGA', column: 'Flavor', value: 0, where: { FlavorType: 'FLAVOR_EXPANSION' } },
  { table: 'MinorCivilization_CityNames', type: 'MINOR_CIV_GENEVA', column: 'CityName', value: 'TXT_KEY_CITYSTATE_GENEVA' },
];
