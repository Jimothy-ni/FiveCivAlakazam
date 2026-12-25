/**
 * A new era's hooks (its layout is data, src/core/schema/editorLayout.ts): its opening words, its
 * technologies (the era append: players reach it through them) and the note on its short name.
 */

import type { EraComponent } from '../../../../core/types';
import { isNew, isTweak } from '../../../../core/types';
import { componentTypeName } from '../../../../core/ids';
import { eraTechnologyName, newTechnology } from '../../../../core/factory';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { itemView, type ItemView } from '../../../../core/itemView';
import { takenTechSquares } from '../../../../core/techSquares';
import { techEra } from '../../../../core/ownColumns';
import { focusEditorHeading } from '../../analysis';
import { useAppState } from '../../state';
import { Field } from '../../ui';
import { ERA_OPTIONS, useTypePrefix } from '../shared';
import type { BasedOnChoices, Hook, HookProps } from './index';
import { Terms } from '../../terms';

const L = (key: string) => fieldLabel('era', key) ?? { label: key };

/** "Technologies in this era", and a button that adds one. */
function EraTechs({ component, view }: { component: EraComponent; view: ItemView }) {
  const { state, dispatch } = useAppState();
  const prefix = useTypePrefix();
  const eraType = componentTypeName('era', component, prefix);
  // New technologies in it, and the game's a change moves into it.
  const mine = (state.project?.components ?? []).filter((c) => (isNew(c, 'technology') && techEra(c) === eraType) || (isTweak(c) && c.area === 'technology' && itemView(c, view.context).get('Era') === eraType));
  const add = () => {
    const tech = newTechnology(eraTechnologyName(component.name), eraType, takenTechSquares(view));
    dispatch({ type: 'addComponent', component: tech });
    dispatch({ type: 'select', selection: tech.id });
    focusEditorHeading();
  };
  return (
    <Field compound label={L('eraTechs').label} fieldKey="eraTechs" hint={L('eraTechs').hint}>
      {mine.length === 0 ? (
        <p className="rj-note"><Terms>None yet, so no one can reach this era.</Terms></p>
      ) : (
        <ul className="fc-keeps-list">
          {mine.map((t) => (
            <li key={t.id}>
              {t.name.trim() || 'Unnamed'}{' '}
              <button type="button" className="rj-text-btn" onClick={() => {
                // The button goes with this editor: focus goes to the opened one's heading.
                dispatch({ type: 'select', selection: t.id });
                focusEditorHeading();
              }}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="rj-add" onClick={add}>
        Add a technology to this era
      </button>
    </Field>
  );
}

/** The era it is based on, in words. */
const source = (p: HookProps) => p.baseName || (p.component as EraComponent).row.new;

export const basedOn: BasedOnChoices = { options: ERA_OPTIONS, labelOf: (v) => ERA_OPTIONS.find((e) => e.value === v)?.label ?? '' };

export const hooks: Record<string, Hook> = {
  'era.intro': {
    render: (p) => (
      <>
        A new era, based on the {source(p)} era and changed here. It comes after the Information era.{'\n'}
        The game’s own eras stay where they are. Players reach it by researching one of its technologies.
      </>
    ),
  },
  'era.techs': { render: (p) => <EraTechs component={p.component as EraComponent} view={p.view} /> },
  'era.shortName': { render: (p) => <p className="rj-note"><Terms>Its abbreviation and advice text are written from its name (no screen shows either), so none of the {source(p)} era’s words stay.</Terms></p> },
};
