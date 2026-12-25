/**
 * Carry out a creation preset from the Add chooser. Add its
 * components (the first is selected), then open the box it names in the new
 * component's editor. The editor's shell does the opening (`requestGoTo`): it
 * knows which tab holds a field and opens the folds around it.
 */

import type React from 'react';
import type { ModComponent } from '../../core/types';
import { startComponents, type Start } from '../../core/starts';
import { COMPONENT_DEFS } from '../../core/registry';
import type { Action } from './state';
import { requestGoTo } from './editors/shared/widgets';

export function addStart(dispatch: React.Dispatch<Action>, start: Start): ModComponent[] {
  const add = startComponents(start, (kind) => (COMPONENT_DEFS[kind].create as () => ModComponent)());
  requestGoTo(start.field, add[0]?.id ?? null);
  dispatch({ type: 'addComponents', components: add });
  return add;
}
