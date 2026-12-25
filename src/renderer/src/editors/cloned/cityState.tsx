/**
 * What the city-state editor adds to the shared cloned-kind shell. Basics: its kind and colour (the table's group), its name,
 * adjective and history (the shell's text boxes). City names: the list that
 * starts with its own name, its capital's. AI priorities: what its computer
 * player works towards, kept from the city-state it is based on, with the
 * usual ones of its kind a click away. The columns are in
 * src/core/schema/tableFields/cityStates.ts, the rules in
 * src/core/schema/cityStates.ts; what the game's code does with each is in
 * docs/reference/game-code/city-states.md.
 */

import { CITY_STATE_POOL_WORDS, CITY_STATE_RANDOM_WORDS } from '../../../../core/schema/cityStates';
import { tweakTargetInfo } from '../../../../core/schema/tweaks';
import type { Hook } from '../hooks';
import { ColumnSetField } from '../hooks/tweak';



export const hooks: Record<string, Hook> = {
  // Its city look: the same pick a change to a game city-state has, blank keeping the one it is based on.
  'cityState.cityLook': {
    render: (p) => {
      const set = tweakTargetInfo('cityState').columnSets?.find((s) => s.field === 'cityLook');
      return set ? <ColumnSetField component={p.component} set={set} game={p.base} onChange={p.setCols} /> : null;
    },
  },
  'cityState.intro': {
    render: () => (
      <>
        A new city-state, like Geneva or Riga.{'\n'}{CITY_STATE_POOL_WORDS} Its kind decides what it gives
        its friends and allies, the same as every city-state of that kind. {CITY_STATE_RANDOM_WORDS} It starts as the city-state you pick under Based on, with its own
        name.
      </>
    ),
  },
};
