/** Roster links open the item's own availability control. Only creation writes here. */
import { requestGoTo } from '../shared/widgets';
import type { BuildingComponent, CivilizationComponent, ImprovementComponent, UnitComponent } from '../../../../core/types';
import { newUnique } from '../../../../core/factory';
import { useAppState } from '../../state';
import { focusEditorHeading } from '../../analysis';
import { Field, Select } from '../../ui';
import { L } from './common';
import { isNew } from '../../../../core/types';
import { Terms } from '../../terms';

type Linkable = UnitComponent | BuildingComponent | ImprovementComponent;
const KIND_WORD: Record<Linkable['area'], string> = { unit: 'Unit', building: 'Building', improvement: 'Improvement' };

/** The three create buttons. */
const CREATE: { kind: Linkable['area']; label: string }[] = [
  { kind: 'unit', label: 'Add a unique unit' },
  { kind: 'building', label: 'Add a unique building' },
  { kind: 'improvement', label: 'Add a unique improvement' },
];

export function UniquesTab({ component: civilization }: { component: CivilizationComponent }) {
  const { state, dispatch } = useAppState();
  const linkable = state.project!.components.filter((c): c is Linkable => isNew(c, 'unit') || isNew(c, 'building') || isNew(c, 'improvement'));
  const mine = linkable.filter((c) => (c.ext.availability.mode === 'unique' || c.ext.availability.mode === 'exclusive') && c.ext.availability.civilizationComponentId === civilization.id);
  const others = linkable.filter((c) => !mine.includes(c));
  const describe = (item: Linkable) => {
    const a = item.ext.availability;
    if (a.mode === 'unique' || a.mode === 'exclusive') {
      const owner = state.project!.components.find((c) => isNew(c, 'civilization') && c.id === a.civilizationComponentId);
      return owner?.name || 'No civilization chosen';
    }
    return { everyone: 'Everyone', wonder: 'World wonder', national: 'National wonder', freeOnly: 'Only given free' }[a.mode];
  };
  const openAvailability = (id: string) => {
    dispatch({ type: 'select', selection: id });
    requestGoTo('ext.availability', id);
  };
  const open = (id: string) => {
    dispatch({ type: 'select', selection: id });
    focusEditorHeading();
  };
  return (
    <Field compound label={L('uniques').label} fieldKey="uniques" hint={L('uniques').hint}>
      {mine.length === 0 ? (
        <p className="rj-note"><Terms>None yet.</Terms></p>
      ) : (
        <div className="rj-rows">
          {mine.map((c) => (
            <div key={c.id} className="rj-row">
              <span className="rj-grow">
                <button type="button" className="rj-text-btn" onClick={() => openAvailability(c.id)}>
                  {c.name || 'Unnamed'}
                </button>
              </span>
              <span className="rj-row-badges"><span className="rj-badge rj-neutral">{c.ext.availability.mode === 'exclusive' ? 'Extra unit' : KIND_WORD[c.area]}</span></span>
            </div>
          ))}
        </div>
      )}
      <p className="fc-add-buttons">
        {CREATE.map((k) => (
          <button
            key={k.kind}
            type="button"
            className="rj-add"
            onClick={() => {
              const made = newUnique(k.kind, civilization.id);
              dispatch({ type: 'addComponent', component: made });
              open(made.id);
            }}
          >
            {k.label}
          </button>
        ))}
      </p>
      <p className="rj-note"><Terms>A new item opens so you can choose what to base it on.</Terms></p>
      {others.length > 0 && (
        <Field label="Open an existing item" hint={`To give it to ${civilization.name || 'this civilization'}, choose “One civilization” under “Who can build it?”.`}>
          <Select
            value=""
            allowEmpty="Choose an item…"
            options={others.map((c) => ({ value: c.id, label: `${KIND_WORD[c.area]}: ${c.name || 'Unnamed'}, ${describe(c)}` }))}
            onChange={(id) => { if (id) openAvailability(id); }}
          />
        </Field>
      )}
    </Field>
  );
}
