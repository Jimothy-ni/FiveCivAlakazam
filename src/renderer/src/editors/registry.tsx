/**
 * Renderer-side companion to the core component registry: the sidebar's Add list and kind words, and the editor of
 * a selected component (the one shell, ./AreaEditor.tsx, for every kind and change area). Labels and the kind
 * ordering come from the core registry (COMPONENT_DEFS / COMPONENT_KINDS), so the sidebar's Add list is driven from
 * one source of truth.
 */

import { useState } from 'react';
import { useAppState } from '../state';
import { focusEditorHeading } from '../analysis';
import { ConfirmDialog } from '../ui';
import type { ComponentKind, ModComponent } from '../../../core/types';
import { COMPONENT_DEFS, COMPONENT_KINDS, kindNoun } from '../../../core/registry';
import { duplicateComponent } from '../../../core/factory';
import { referencesTo, type Reference } from '../../../core/referenceList';
import { AreaEditor } from './AreaEditor';
import { isNew, kindOf } from '../../../core/types';

/** A component kind as a word, for the sidebar's kind badge and the delete wording. */
export function kindLabel(kind: ComponentKind): string {
  return COMPONENT_DEFS[kind].label;
}

/** Sidebar Add-menu descriptors, in registry order. */
export const ADD_ENTRIES = COMPONENT_KINDS.map((kind) => ({
  kind,
  label: COMPONENT_DEFS[kind].label,
  create: COMPONENT_DEFS[kind].create,
}));

/** Render the editor of a selected component: the one editor shell, drawing its area's layout. */
export function ComponentEditor({ component }: { component: ModComponent }) {
  return (
    <>
      <AreaEditor component={component} />
      <DeleteComponent component={component} />
    </>
  );
}

/**
 * What deleting a component
 * does to the others. Each component that names it
 * is named, with the box, and what happens there: a unique item goes back to
 * no civilization; any other box keeps the name, which then names nothing and
 * shows an error until something else is chosen.
 */
export function deleteMessage(component: ModComponent, refs: Reference[]): string {
  const uniques = refs.filter((r) => isNew(component, 'civilization') && r.where === 'Who can build it?');
  const others = refs.filter((r) => !uniques.includes(r));
  const list = (rs: Reference[]) => rs.map((r) => `${r.componentName} (${r.where})`).join('; ');
  const parts: string[] = [];
  if (uniques.length > 0)
    parts.push(`${uniques.length === 1 ? 'Its unique item stays' : 'Its unique items stay'} in the project with no civilization, so nobody can build ${uniques.length === 1 ? 'it' : 'them'}: ${list(uniques)}.`);
  if (others.length > 0)
    parts.push(
      `${others.length === 1 ? 'This box uses it. After you delete it, the box points to something that is gone and shows' : 'These boxes use it. After you delete it, they point to something that is gone and show'} a problem until you choose something else there: ${list(others)}.`
    );
  if (parts.length === 0) parts.push('Nothing else in the mod uses it.');
  return `${parts.join(' ')} You can undo this until you close the project.`;
}

/**
 * Delete of a saved record: a full-size danger button
 * at the foot of the editor, away from the inline controls, that asks first and
 * names what will be lost.
 */
function DeleteComponent({ component }: { component: ModComponent }) {
  const { state, dispatch } = useAppState();
  const [asking, setAsking] = useState(false);
  const noun = kindNoun(kindOf(component));
  const name = component.name.trim() || 'Unnamed';
  return (
    <div className="fc-delete">
      <button
        type="button"
        className="rj-btn rj-secondary"
        onClick={() => {
          // A new, separate copy (new id and database identity), opened at once.
          dispatch({ type: 'addComponent', component: duplicateComponent(component) });
          focusEditorHeading();
        }}
      >
        Duplicate {noun}
      </button>
      <button type="button" className="rj-btn rj-danger" onClick={() => setAsking(true)}>
        Delete {noun}
      </button>
      {asking && (
        <ConfirmDialog
          title={`Delete the ${noun} ${name}?`}
          message={deleteMessage(component, state.project ? referencesTo(state.project, component) : [])}
          confirmLabel={`Delete ${noun}`}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            dispatch({ type: 'removeComponent', id: component.id });
            // Keep your place: the neighbouring component opens; move focus to its
            // heading, since the button that was pressed is gone.
            focusEditorHeading();
          }}
        />
      )}
    </div>
  );
}
