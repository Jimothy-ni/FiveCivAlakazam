/**
 * A new unit's hooks (its layout is data, src/core/schema/editorLayout.ts): its opening words, who can
 * build it, the technology pickers of its own boxes, and "Upgrades to" (one picker over its Unit_ClassUpgrades list).
 */

import { possessive } from '../../../../core/format';
import { joinHints } from '../../../../core/hintParts';
import type { ChildRowKey, ChildRowsEdit, ModComponent, UnitComponent } from '../../../../core/types';
import { UNIT_BY_TYPE } from '../../../../core/schema/catalog';
import { childTableSpec, choiceLabel } from '../../../../core/schema/childTables';
import { keepingOtherColumns } from '../../../../core/schema/childTables/present';
import { UNIT_CLASSES } from '../../../../core/schema/tableFields/choices';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { WORDS } from '../../../../core/vocabulary';
import { Field, Select } from '../../ui';
import { AvailabilityPicker, UNIT_OPTION_GROUPS, useItemView, useOwnChoiceOptions, useProjectUnitClassOptions, useTechOptions, withChildEdit } from '../shared';
import type { BasedOnChoices, Hook, HookProps } from './index';

type ChildRows = NonNullable<ModComponent['lists']>;

/** The words of one of the editor's own boxes (src/core/schema/fieldLabels.ts). */
const L = (key: string) => fieldLabel('unit', key) ?? { label: key };

/** This mod's other units by their class: a unit never upgrades into itself. */
const OWN_UNIT_CLASSES = { own: ['unitClass' as const] };

const unitOf = (p: HookProps) => p.component as UnitComponent;

/**
 * "Upgrades to": one picker. Blank keeps the base's upgrade; a unit replaces it
 * (the base's rows removed, the new one added); "Nothing" removes it.
 */
function UpgradesToField({ component, onChange }: { component: UnitComponent; onChange: (rows: ChildRows | undefined) => void }) {
  const table = 'Unit_ClassUpgrades';
  const own = useOwnChoiceOptions(OWN_UNIT_CLASSES);
  // Named among all of them: what it keeps may be its own kind (a base this mod makes upgrade into it), which is a problem to see.
  const all = useProjectUnitClassOptions();
  const edit = component.lists?.[table];
  // The upgrades it keeps from its base as it copies them: with this mod's changes to that unit, none with no copied effects.
  const base = useItemView(component).keptRows(table).map((r) => String(r.UnitClassType));
  // A base the game has (not this mod's own unit), so "none" is known.
  const known = UNIT_BY_TYPE.has(component.row.new);
  const added = (edit?.added ?? []).map((r) => String(r.UnitClassType ?? '')).filter(Boolean);
  const removedAll = base.length > 0 && base.every((t) => (edit?.removed ?? []).some((k) => k.UnitClassType === t));
  const NONE = '__none__';
  const value = added[0] ?? (removedAll ? NONE : '');
  const labelOf = (t: string) => all.find((o) => o.value === t)?.label ?? choiceLabel(UNIT_CLASSES, t) ?? t;
  const set = (v: string) => {
    const removed: ChildRowKey[] = v === '' ? [] : base.map((t) => ({ UnitClassType: t }));
    const next: ChildRowsEdit | undefined = v === '' ? undefined : { ...(v !== NONE ? { added: keepingOtherColumns(childTableSpec(table)!, edit?.added, [{ UnitClassType: v }]) } : {}), ...(removed.length ? { removed } : {}) };
    onChange(withChildEdit(component.lists, table, next));
  };
  const words = L(table);
  const availability = component.ext.availability;
  const mode = availability.mode;
  const freesSlot = mode === 'exclusive' && availability.trainingLimit !== 'unlimited';
  return (
    <Field
      label={words.label}
      fieldKey={table}
      hint={joinHints(childTableSpec(table)?.hint, freesSlot ? 'Upgrading frees a slot to train another copy. Choose Nothing to prevent upgrades.' : mode === 'everyone' ? 'No older unit upgrades into yours.\nThey keep upgrading to the units they did before, as nothing upgrades into a new unit for everyone.' : undefined)}
    >
      <Select
        value={value}
        onChange={set}
        options={[{ value: NONE, label: 'Nothing (it never upgrades)' }, ...(UNIT_CLASSES.options ?? [])]}
        groups={own.length ? [{ label: 'This mod', options: own }] : undefined}
        allowEmpty={base.length ? WORDS.keep(base.map(labelOf).join(', ')) : known ? WORDS.keep('none') : WORDS.keep()}
      />
    </Field>
  );
}

/** Its technology boxes: a picker of the technologies, its blank the base's technology in words. */
function useTechBox(p: HookProps, column: string): Record<string, unknown> {
  const techs = useTechOptions();
  const t = p.base?.[column];
  const label = typeof t === 'string' && t ? (techs.find((o) => o.value === t)?.label ?? t) : undefined;
  return { options: techs, allowEmpty: p.base ? WORDS.keep(label ?? 'none') : WORDS.keep() };
}

export const basedOn: BasedOnChoices = { groups: UNIT_OPTION_GROUPS, labelOf: (v) => UNIT_BY_TYPE.get(v)?.label ?? '' };

export const hooks: Record<string, Hook> = {
  'unit.intro': {
    render: (p) => (
      <>
        A new unit starts as the unit it is based on: its 3D model, sounds, combat type and how computer players use it.{'\n'}Pick the nearest one first, then who can build it, its
        stats and its abilities. An empty box keeps {p.baseName ? `${possessive(p.baseName)}` : 'its'} value, as its “Keep” says.
      </>
    ),
  },
  'unit.availability': {
    render: (p) => {
      const component = unitOf(p);
      return (
        <AvailabilityPicker
          component={component}
          onChange={(mode, civilizationComponentId, limit) => {
            const availability: UnitComponent['ext']['availability'] = mode === 'exclusive'
              ? { mode, civilizationComponentId, ...(limit === 'unlimited' ? { trainingLimit: limit } : {}) }
              : mode === 'unique' ? { mode, civilizationComponentId } : { mode: 'everyone' };
            p.update({ ext: { ...component.ext, availability } } as Partial<UnitComponent>);
          }}
        />
      );
    },
  },
  'unit.tech': { useBox: useTechBox },
  'unit.upgradesTo': { list: (p) => () => <UpgradesToField component={unitOf(p)} onChange={p.setChildRows} /> },
};
