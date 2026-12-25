/**
 * The five kinds of city-state (MinorCivTraits) and the city-state colours
 * (PLAYERCOLOR_MINOR_*), in words. It reads only the
 * generated game data, so tweaks.ts and the table fields can both import it. Every claim is from docs/reference/game-code/city-states.md
 * (read in the game's code, not run in a game): the five kinds are fixed in
 * the game's code (Part 4), so no other kind is offered.
 */

import { DB_CITY_STATES } from './civ5db.generated';
import { BASE_TYPES } from './baseData.generated';
import { baseRow } from './baseRows';

/** One kind of city-state: its game name, its name in words, and what it gives in one line (Part 4). */
interface CityStateKind {
  type: string;
  label: string;
  effect: string;
}

/** The five kinds, in the game's order (MinorCivTraits IDs 0 to 4, which the game's code matches by number). */
export const CITY_STATE_KINDS: CityStateKind[] = [
  { type: 'MINOR_TRAIT_CULTURED', label: 'Cultured', effect: 'gives culture to the civilizations that are its friends or allies.' },
  {
    type: 'MINOR_TRAIT_MILITARISTIC',
    label: 'Militaristic',
    effect: 'gives units to its friends and allies from time to time; each game the game gives it a unique unit picked at random.',
  },
  { type: 'MINOR_TRAIT_MARITIME', label: 'Maritime', effect: 'gives food to the cities of its friends and allies.' },
  {
    type: 'MINOR_TRAIT_MERCANTILE',
    label: 'Mercantile',
    effect: 'gives happiness to its friends and allies; when it founds its capital, the game puts a special luxury there (Jewelry or Porcelain, picked at random).',
  },
  {
    type: 'MINOR_TRAIT_RELIGIOUS',
    label: 'Religious',
    effect: 'gives faith to its friends and allies, and faith to each civilization that meets it (8 to the first, 4 to the later ones), but not to one the game counts as an aggressor towards city-states.',
  },
];

const KIND_BY_TYPE = new Map(CITY_STATE_KINDS.map((k) => [k.type, k]));

/** A kind of city-state by its game name, or undefined for one that is not one of the five. */
export function cityStateKind(type: unknown): CityStateKind | undefined {
  return typeof type === 'string' ? KIND_BY_TYPE.get(type) : undefined;
}

/** The colours made for city-states: every one has the same icon colour and differs in its second colour. */
export const CITY_STATE_COLOUR_PREFIX = 'PLAYERCOLOR_MINOR_';

/** "PLAYERCOLOR_MINOR_LIGHT_GREEN" → "Light green". */
function cityStateColourWords(type: string): string {
  const words = type.slice(CITY_STATE_COLOUR_PREFIX.length).toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A game city-state's kind (MINOR_TRAIT_…), from its row. */
export function gameCityStateKind(type: string): string | undefined {
  const v = baseRow('MinorCivilizations', type)?.MinorCivTrait;
  return typeof v === 'string' ? v : undefined;
}

/** A game city-state's colour (PLAYERCOLOR_MINOR_…), from its row. */
function gameCityStateColour(type: string): string | undefined {
  const v = baseRow('MinorCivilizations', type)?.DefaultPlayerColor;
  return typeof v === 'string' ? v : undefined;
}

/** How many of the game's city-states use each colour (several share one: five use cyan). */
function gameCityStatesWithColour(type: string): number {
  return DB_CITY_STATES.filter((c) => gameCityStateColour(c.type) === type).length;
}

/** The city-state colours, each with how many of the game's city-states use it. */
export function cityStateColourOptions(): { value: string; label: string }[] {
  return (BASE_TYPES.PlayerColors ?? [])
    .filter((t) => t.startsWith(CITY_STATE_COLOUR_PREFIX))
    .map((t) => {
      const n = gameCityStatesWithColour(t);
      const used = n === 0 ? 'no city-state of the game uses it' : n === 1 ? 'one city-state of the game uses it' : `${n} city-states of the game use it`;
      return { value: t, label: `${cityStateColourWords(t)} (${used})` };
    });
}
