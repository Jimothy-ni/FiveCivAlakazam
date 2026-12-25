/** Era validation. */

import type { EraComponent } from '../types';
import { componentChecks, viewsOf, type V } from './shared';
import { BASE_ERA_TYPES } from '../schema/catalog';
import { componentTypeName } from '../ids';
import { techEra } from '../ownColumns';
import { itemView } from '../itemView';
import { isNew, isTweak } from '../types';

export function validateEra(v: V, c: EraComponent): void {
  const { err, checkColumns, todo } = componentChecks(v, c);
  if (!c.row.new) {
    err(`choose the era it is based on.`, 'row');
  } else if (!BASE_ERA_TYPES.has(c.row.new)) {
    err(`the era it is based on is not in the game (Modders: ${c.row.new}). Choose another under “Based on”.`, 'row');
  }
  // Its research cost and every other box: columns of its row.
  checkColumns(c.columns, 'Eras', false);

  // No technology belongs to it: no player can ever reach it.
  if (v.project) {
    const eraType = componentTypeName('era', c, v.prefix);
    // A new technology, or one of the game's a change moves into it.
    const hasTech = v.project.components.some((x) => (isNew(x, 'technology') && techEra(x) === eraType) || (isTweak(x) && x.area === 'technology' && itemView(x, viewsOf(v)).get('Era') === eraType));
    if (!hasTech) {
      todo(`it has no technologies, so no one can reach it. Add one with “Add a technology to this era” on Basics.`, 'eraTechs');
    }
  }
}
