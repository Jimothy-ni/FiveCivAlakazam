/**
 * "Make a new promotion" (or unit) at a list or picker that gives one: it is added to the mod and chosen there at once,
 * without leaving the place. Then it can be opened, with a way back to the list ("Back to …", App.tsx), or taken back,
 * which puts back what the box held before. Which places offer it is said in their data (`make`: childTables, tableFields).
 */

import { useRef } from 'react';
import { componentTypeName, normalizeTypePrefix } from '../../../../core/ids';
import { COMPONENT_DEFS } from '../../../../core/registry';
import { UNIT_BY_TYPE } from '../../../../core/schema/catalog';
import type { MakeKind } from '../../../../core/schema/tableFields/types';
import { basedOn, type ModComponent } from '../../../../core/types';
import { useAppState, withUniqueNames } from '../../state';
import { projectPage } from '../../projectPages';
import { requestGoTo } from './widgets';
import { quotedName } from '../../../../core/format';

interface MakeNewProps<Was> {
  kind: MakeKind;
  /** How the place names the item: its Type, or a unit's class. Nothing is offered without one. */
  source: 'promotion' | 'unit' | 'unitClass' | undefined;
  /** The key of the list or box, where "Back to" leads. */
  field: string;
  /** The words of the list or box, for the button's name. */
  where: string;
  /** Whether the item of this Type is still chosen here: once it is not, there is nothing left to take back. */
  holds: (type: string) => boolean;
  /** Choose the new item here; returns what that replaced, for `takeBack`. */
  give: (type: string) => Was;
  /** Take the new item out here again and put back what it replaced. */
  takeBack: (type: string, was: Was) => void;
}

interface Made<Was> { id: string; as: ModComponent; was: Was; before?: Made<Was> | undefined }

const nameOf = (c: ModComponent) => c.name.trim() || 'Unnamed';

/** What the new item is so far, so nobody expects it to do something already. */
function soFar(c: ModComponent): string {
  const base = c.area === 'unit' ? UNIT_BY_TYPE.get(basedOn(c) ?? '')?.label : undefined;
  return base ? `So far it is the same as the ${base}: open it to change it.` : 'It does nothing yet: open it to choose what it does.';
}

export function MakeNew<Was>({ kind, source, field, where, holds, give, takeBack }: MakeNewProps<Was>) {
  const { state, dispatch } = useAppState();
  const button = useRef<HTMLButtonElement>(null);
  const project = state.project;
  // Kept by the app, not by this editor: the new item is opened, named and come back from meanwhile.
  const place = `${projectPage(state.selection) ? state.toolOrigin : state.selection}:${field}`;
  const made = state.made?.[place] as Made<Was> | undefined;
  if (!project || !source) return null;
  const typeOf = (c: ModComponent) => componentTypeName(source, c, normalizeTypePrefix(project.properties.typePrefix));
  const item = made ? project.components.find((c) => c.id === made.id && holds(typeOf(c))) : undefined;
  const untouched = !!item && JSON.stringify(item) === JSON.stringify(made!.as);
  const make = () => {
    // Numbered as adding it would, so the name chosen here is the one it ends up with.
    const c = withUniqueNames(project.components, [COMPONENT_DEFS[kind].create()])[0]!;
    dispatch({ type: 'addComponent', component: c, keepSelection: true });
    dispatch({ type: 'rememberMade', at: place, made: { id: c.id, as: c, was: give(typeOf(c)), before: item ? made : undefined } });
  };
  const open = () => {
    requestGoTo('name', item!.id);
    dispatch({ type: 'select', selection: item!.id, from: { to: state.selection, field } });
  };
  const undo = () => {
    button.current?.focus();
    takeBack(typeOf(item!), made!.was);
    // One with something set on it by now is worth saying where it went.
    dispatch({ type: 'removeComponent', id: item!.id, quiet: untouched });
    // One made here just before it is offered next.
    dispatch({ type: 'rememberMade', at: place, made: made!.before });
  };
  return (
    <div className="fc-make">
      <button ref={button} type="button" className="rj-add" data-make={kind} aria-label={`Make a new ${kind}, in ${where}`} onClick={make}>
        Make a new {kind}
      </button>
      <p className="rj-note" role="status">{item && `${quotedName(nameOf(item))} was added to your mod and chosen here.${untouched ? ` ${soFar(item)}` : ''}`}</p>
      {item && (
        <div className="fc-buttons">
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={open}>Open {quotedName(nameOf(item))}</button>
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={undo}>Undo: remove {quotedName(nameOf(item))}</button>
        </div>
      )}
    </div>
  );
}
