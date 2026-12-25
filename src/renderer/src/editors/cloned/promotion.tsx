/**
 * What the promotion editor adds to the shared cloned-kind shell.
 *
 * Basics: how units get it (picked on level-up or only given free), which kinds
 * of unit can take it, what it needs first, whether it is kept on upgrade, and
 * where this mod uses it. The Combat tab adds its bonuses against unit types and
 * on terrain, on top of the table's goal groups (src/core/schema/tableFields/promotions.ts).
 */

import { possessive } from '../../../../core/format';
import { focusEditorHeading } from '../../analysis';
import type { ModComponent } from '../../../../core/types';
import { componentTypeName } from '../../../../core/ids';
import { DB_UNIT_COMBATS } from '../../../../core/schema/civ5db.generated';
import { COMPONENT_DEFS } from '../../../../core/registry';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../../../../core/schema/tableFields/promotions';
import { TABLE_FIELDS } from '../../../../core/schema/tableFields';
import { WORDS } from '../../../../core/vocabulary';
import { useAppState } from '../../state';
import { Field, Select } from '../../ui';
import { ColumnGroupSection, OtherSideNotes, PrereqOrList, setColumn, useOwnChoiceOptions, useTypePrefix } from '../shared';
import { ChildChecklist } from './childFields';
import { UNIT_COMBATS } from '../../../../core/schema/tableFields/choices';
import type { Hook, HookProps } from '../hooks';
import { isNew, kindOf } from '../../../../core/types';
import { Terms } from '../../terms';

const UNIT_COMBATS_TABLE = 'UnitPromotions_UnitCombats';

const HOW_OPTIONS = [
  { value: '0', label: 'Picked on level-up' },
  { value: '1', label: 'Only given free by a unit, civilization, building, policy or technology' },
];
const KEPT_OPTIONS = [
  { value: '1', label: 'Yes' },
  { value: '0', label: 'No' },
];

/** A Yes/No column's value as '1', '0' or '' (not set). */
function flagOf(v: unknown): '' | '0' | '1' {
  if (v === 1 || v === '1' || v === true) return '1';
  if (v === 0 || v === '0' || v === false) return '0';
  return '';
}

const combatName = new Map(DB_UNIT_COMBATS.map((u) => [u.type, u.label]));

/** "Which units can take it": a tick box per unit type, the game's and this mod's, starting from the promotion it is based on. */
function UnitCombatsChecklist({ component, setChildRows, row, view, baseName }: HookProps) {
  const base = view.keptRows(UNIT_COMBATS_TABLE).map((r) => String(r.UnitCombatType));
  const own = useOwnChoiceOptions(UNIT_COMBATS);
  const nameOf = (t: string) => combatName.get(t) ?? own.find((o) => o.value === t)?.label ?? t;
  const fromBase = base.length > 0 ? ` ${baseName || 'The promotion it is based on'} is offered to ${base.map(nameOf).join(', ')}.` : '';
  return (
    <ChildChecklist
      component={component}
      table={UNIT_COMBATS_TABLE}
      options={DB_UNIT_COMBATS.map((u) => ({ value: u.type, label: u.label }))}
      baseType={row}
      onChildRows={setChildRows}
      label="Which units can take it"
      hint={`Only these kinds of unit are offered it on level-up.${fromBase}`}
      searchWords="combat types"
      // What this mod's unit types write for it from their own "Promotions it can take" (listTables.ts).
      after={<OtherSideNotes component={component} table={UNIT_COMBATS_TABLE} />}
    />
  );
}

/** "Needs one of these first": the shared list (../shared/PrereqOrList), starting as the promotion it is based on. */
function PrereqOrPicker({ component, cols, base, baseName, update }: HookProps) {
  const prefix = useTypePrefix();
  return (
    <PrereqOrList
      changes={cols}
      base={base}
      none={isNew(component, 'promotion') && component.ext.noPrereqOr}
      // One update, so the list and "needs none" never disagree.
      onChange={(next, none) => update({ columns: next, ext: { ...component.ext, noPrereqOr: none || undefined } })}
      source={baseName || 'the promotion it is based on'}
      exceptType={componentTypeName('promotion', component, prefix)}
    />
  );
}

/** "Where this promotion is used": every component of this mod that names its Type. */
function UsedBy({ component }: { component: ModComponent }) {
  const { state, dispatch } = useAppState();
  const prefix = useTypePrefix();
  const type = componentTypeName('promotion', component, prefix);
  const names = (value: unknown): boolean => {
    if (value === type) return true;
    if (Array.isArray(value)) return value.some(names);
    if (value && typeof value === 'object') return Object.values(value).some(names);
    return false;
  };
  const users = (state.project?.components ?? []).filter((c) => c.id !== component.id && names(c));
  return (
    <Field compound label="Where this mod uses it" fieldKey="usedBy" hint="The units, civilizations, buildings, policies and technologies of this mod that name this promotion.">
      {users.length === 0 ? (
        <p className="rj-note"><Terms>Nothing in this mod gives it yet. To give it, open a unit and tick it under Free promotions.</Terms></p>
      ) : (
        <ul className="fc-keeps-list">
          {users.map((u) => (
            <li key={u.id}>
              {COMPONENT_DEFS[kindOf(u)].label}: {u.name.trim() || 'Unnamed'}{' '}
              <button
                type="button"
                className="rj-text-btn"
                aria-label={`Open ${u.name.trim() || 'Unnamed'}`}
                onClick={() => {
                  dispatch({ type: 'select', selection: u.id });
                  // This button leaves the page with the editor: focus goes to the opened one's heading.
                  focusEditorHeading();
                }}
              >
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}

/** Its two other rules for being picked, in the table's own words and choices. */
const PREREQ_GROUP = {
  id: 'prereqs',
  label: 'Before it can be picked',
  texts: TABLE_FIELDS.UnitPromotions!.groups.flatMap((g) => g.texts ?? []).filter((t) => ['PromotionPrereq', 'TechPrereq'].includes(t.column)),
};

function PromotionBasics(props: HookProps) {
  const { component, cols, setCols, base, baseName } = props;
  const howLabel = (v: string) => HOW_OPTIONS.find((o) => o.value === v)?.label;
  const baseHow = flagOf(base?.CannotBeChosen);
  const baseKept = flagOf(base?.LostWithUpgrade);
  const how = flagOf(cols.CannotBeChosen) || baseHow;
  return (
    <>
      <h2>Level-up</h2>
      <div className="field-row rj-form-grid rj-auto">
        <Field
          label="How units get it"
          fieldKey="CannotBeChosen"
          hint={'Only given free: a unit, civilization, building, policy or technology gives it.\nPicked on level-up: units of the types below are offered it when they gain a level.'}
        >
          <Select
            value={flagOf(cols.CannotBeChosen)}
            options={HOW_OPTIONS}
            allowEmpty={WORDS.keep(howLabel(baseHow || '0'))}
            onChange={(v) => setCols(setColumn(cols, 'CannotBeChosen', v === '' ? null : Number(v)))}
          />
        </Field>
        <Field label="Lost when the unit upgrades" fieldKey="LostWithUpgrade" hint="Yes: the unit loses it when it upgrades to a newer unit.">
          <Select
            value={flagOf(cols.LostWithUpgrade)}
            options={KEPT_OPTIONS}
            allowEmpty={WORDS.keep(KEPT_OPTIONS.find((o) => o.value === (baseKept || '0'))!.label)}
            onChange={(v) => setCols(setColumn(cols, 'LostWithUpgrade', v === '' ? null : Number(v)))}
          />
        </Field>
      </div>
      <UnitCombatsChecklist {...props} />
      {how !== '1' || ['PromotionPrereq', 'TechPrereq', ...PROMOTION_PREREQ_OR_COLUMNS].some((col) => cols[col] !== undefined) ? (
        <>
          <h3>Before it can be picked</h3>
          <PrereqOrPicker {...props} />
          <ColumnGroupSection group={PREREQ_GROUP} value={cols} onChange={setCols} base={base} />
        </>
      ) : (
        <p className="rj-note">
          <Terms>Only given free: what it needs first on level-up does not matter. {baseName ? `It keeps ${possessive(baseName)} rules for that.` : ''}</Terms>
        </p>
      )}
      <UsedBy component={component} />
    </>
  );
}

export const hooks: Record<string, Hook> = {
  'promotion.basics': { render: (p) => <PromotionBasics {...p} /> },
};
