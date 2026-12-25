/** A new flavor (src/core/schema/flavors.ts, docs/reference/game-code/other-settings.md "Flavors"). */

import type { FlavorComponent } from '../types';
import { componentTypeName } from '../ids';
import { componentChecks, type V } from './shared';
import { flavorUsers } from '../schema/flavors';

export function validateFlavor(v: V, c: FlavorComponent): void {
  const { todo } = componentChecks(v, c);
  const type = componentTypeName('flavor', c, v.prefix);
  // Only what names it weighs it: with nothing of this mod naming it, the goal changes nothing unless another mod does.
  if (flavorUsers(v.project, type).length === 0) {
    todo('nothing in this mod gives this goal a value yet, so no computer player weighs it (unless another mod does). Give it a value on a leader, a city-state or an item under its goals.', 'name');
  }
}
