/** Cities, text and speech: its city and spy names; the Dawn of Man speech and the Civilopedia history are the shell's text boxes. */

import { ListField } from '../shared';
import { type CivTabProps } from './common';

/** Its names: lists since format 8 (a box of names, one per line), where its typed names were. */
const NAME_LISTS = ['Civilization_CityNames', 'Civilization_SpyNames'];

/** Its city and spy names, side by side (lists since format 8: a box of names, one per line). */
export function Names({ component, update }: CivTabProps) {
  return (
    <div className="field-row rj-form-grid rj-auto">
      {NAME_LISTS.map((table) => (
        <ListField key={table} component={component} table={table} onChildRows={(childRows) => update({ lists: childRows })} />
      ))}
    </div>
  );
}
