/**
 * Starting spot: one "Start bias" choice. The game reads one start bias per civilization, and no
 * base civilization mixes them, so the five options are exclusive: no preference, the coast, a
 * river, a kind of land it prefers, or a kind it avoids. The last two open one list of kinds of
 * land. The choice is derived from the four lists it writes (Civilization_Start_Along_Ocean,
 * _Along_River, _Region_Priority, _Region_Avoid); choosing one clears
 * the others. An older project that sets several shows every list it sets, with a note, until one is
 * chosen.
 */

import { useChoiceUndo } from '../shared/choiceUndo';
import { stepped, steppedBack } from '../shared/undoing';
import { useId, useState } from 'react';
import type { CivilizationComponent } from '../../../../core/types';
import { Checkbox, ChoiceCard, Field } from '../../ui';
import { ListField, REGION_OPTION_GROUPS, TypeListEditor, withChildEdit } from '../shared';
import { civStartBias } from '../../../../core/schema/civilizationLists';
import { StrayRows } from '../shared/ListPresentations';
import { childTableSpec } from '../../../../core/schema/childTables';
import { keepingOtherColumns } from '../../../../core/schema/childTables/present';
import { listsOn } from '../../../../core/schema/listPlacement';
import { L, modders, type CivTabProps } from './common';

type StartBias = 'none' | 'coast' | 'river' | 'prefers' | 'avoids';

const START_UNDO = Symbol('start bias');
const PLACE_FIRST = 'Civilization_Start_Place_First_Along_Ocean';
const OCEAN = 'Civilization_Start_Along_Ocean';
const RIVER = 'Civilization_Start_Along_River';
const PRIORITY = 'Civilization_Start_Region_Priority';
const AVOID = 'Civilization_Start_Region_Avoid';

/** Its starting kit: what it starts the game with, Palace, Agriculture and a Settler unless changed; the lists the placement puts on this tab (core/schema/listPlacement.ts). */
const START_KIT = listsOn('civilization', 'new', 'start')
  .filter((p) => !p.own)
  .map((p) => p.table);

export const STARTING_SPOT_FIELDS = ['startBias', PRIORITY, AVOID, ...START_KIT, PLACE_FIRST];

const START_BIAS_OPTIONS: { value: StartBias; label: string; hint: string }[] = [
  { value: 'none', label: 'No preference', hint: 'Placed wherever the map puts it.' },
  { value: 'coast', label: 'On the coast', hint: 'England, Carthage and ten others.' },
  { value: 'river', label: 'By a river', hint: 'None of the game’s own civilizations uses this.' },
  { value: 'prefers', label: 'Prefers a kind of land', hint: 'Arabia prefers desert, the Aztecs jungle.' },
  { value: 'avoids', label: 'Avoids a kind of land', hint: 'Egypt avoids jungle and forest.' },
];

/** Every start bias a civilization sets, in the order the game reads them. */
function startBiases(c: CivilizationComponent): StartBias[] {
  const s = civStartBias(c);
  return [s.ocean ? 'coast' : null, s.river ? 'river' : null, s.priority.length > 0 ? 'prefers' : null, s.avoid.length > 0 ? 'avoids' : null].filter(
    (b): b is StartBias => b !== null
  );
}

/** Its lists with a list of kinds of land set to `regions`. */
const withRegions = (childRows: CivilizationComponent['lists'], table: string, regions: readonly string[]) =>
  // A row with no kind of land (a hand edit, shown with Remove below) stays while the list is edited.
  withChildEdit(childRows, table, {
    added: [...keepingOtherColumns(childTableSpec(table)!, childRows?.[table]?.added, regions.map((RegionType) => ({ RegionType }))), ...(regions.length ? (childRows?.[table]?.added ?? []).filter((r) => !r.RegionType) : [])],
  });

/** Its lists for one start bias: every other one cleared. */
function startBiasPatch(c: CivilizationComponent, bias: StartBias): Partial<CivilizationComponent> {
  const s = civStartBias(c);
  let childRows = withChildEdit(c.lists, OCEAN, bias === 'coast' ? { added: [{ StartAlongOcean: 1 }] } : undefined);
  childRows = withChildEdit(childRows, RIVER, bias === 'river' ? { added: [{ StartAlongRiver: 1 }] } : undefined);
  childRows = withRegions(childRows, PRIORITY, bias === 'prefers' ? s.priority : []);
  childRows = withRegions(childRows, AVOID, bias === 'avoids' ? s.avoid : []);
  return { lists: childRows };
}

export function StartingSpotTab({ component, update }: CivTabProps) {
  const name = useId();
  const set = startBiases(component);
  const regions = civStartBias(component);
  const mixed = set.length > 1;
  // "Prefers" or "Avoids" picked, but no kind of land chosen yet: nothing is stored until one is.
  const [pending, setPending] = useState<StartBias | null>(null);
  const current: StartBias = set[0] ?? pending ?? 'none';
  // Several choices one after the other are gone back through one by one.
  const [steps, remember] = useChoiceUndo<{
    previous: StartBias; label: string; cleared: string; lists: CivilizationComponent['lists'];
    /** Something picked by hand went: kinds of land, or several biases an older project held. */ holds: boolean; mixed: boolean;
  }[]>(START_UNDO);
  const undo = steps?.at(-1);
  const goBack = () => {
    const lists = { ...component.lists };
    // Keep later edits to the starting kit and the coastal priority.
    for (const table of [OCEAN, RIVER, PRIORITY, AVOID]) {
      const edit = undo!.lists?.[table];
      if (edit) lists[table] = edit;
      else delete lists[table];
    }
    // Kinds of land picked since are offered back in turn.
    remember(steppedBack(steps!, holdsNow ? taken(set) : null));
    setPending(null);
    update({ lists });
  };
  const holdsNow = mixed || regions.priority.length + regions.avoid.length > 0;
  const taken = (gone: StartBias[]) => {
    const cleared = gone.map((v) => {
      const types = v === 'prefers' ? regions.priority : v === 'avoids' ? regions.avoid : [];
      const labels = types.map((type) => REGION_OPTION_GROUPS.flatMap((g) => g.options).find((o) => o.value === type)?.label ?? type);
      const title = START_BIAS_OPTIONS.find((o) => o.value === v)!.label;
      return labels.length ? `${title} (${labels.join(', ')})` : title;
    });
    return cleared.length ? {
      previous: current, lists: component.lists, cleared: cleared.join(', '), mixed,
      holds: gone.length > 1 || gone.some((v) => v === 'prefers' || v === 'avoids'),
      label: mixed ? 'previous starting preferences' : START_BIAS_OPTIONS.find((o) => o.value === current)!.label.toLowerCase(),
    } : null;
  };
  /** The kinds of land of a list. The last one taken out leaves the list there, empty, with its adder for the focus. */
  const setRegions = (table: typeof PRIORITY | typeof AVOID, list: string[]) => {
    if (!list.length && !mixed) setPending(table === PRIORITY ? 'prefers' : 'avoids');
    update({ lists: withRegions(component.lists, table, list) });
  };
  const choose = (bias: StartBias) => {
    // Choosing the kind it had again is the same as Undo.
    if (undo?.holds && !undo.mixed && undo.previous === bias && !set.includes(bias)) return goBack();
    const gone = taken(set.filter((v) => v !== bias));
    // An arrow key goes through several choices at once: the kinds of land an earlier one cleared stay on offer.
    // One that held none is only the way back from the last press.
    remember((all) => {
      const held = (all ?? []).filter((s) => s.holds);
      if (!gone?.holds && held.length) return held;
      return gone && stepped(held, gone);
    });
    setPending(bias === 'prefers' || bias === 'avoids' ? bias : null);
    update(startBiasPatch(component, bias));
  };
  const placeFirst = (component.lists?.[PLACE_FIRST]?.added ?? []).some((r) => Number(r.PlaceFirst) === 1);
  const [rareOpenAtStart] = useState(placeFirst);
  const placeSpec = childTableSpec(PLACE_FIRST);
  const showPrefers = (!mixed && current === 'prefers') || (mixed && set.includes('prefers'));
  const showAvoids = (!mixed && current === 'avoids') || (mixed && set.includes('avoids'));

  return (
    <>
      {/* A problem about the kinds of land it prefers or avoids lands here while their list is not shown (another bias is chosen). */}
      <div data-fields={[OCEAN, RIVER, !showPrefers && PRIORITY, !showAvoids && AVOID].filter(Boolean).join(' ')}>
        <Field compound label={L('startBias').label} fieldKey="startBias" hint={L('startBias').hint}>
          {mixed && (
            <div className="rj-notice rj-warn" role="note">
              <p className="rj-words">
                This civilization asks for several start biases, made with an older version of the app. The game honours only the first
                ({START_BIAS_OPTIONS.find((o) => o.value === set[0])?.label}). Choose one below; it clears the others.
              </p>
            </div>
          )}
          <div className="rj-choices">
            {START_BIAS_OPTIONS.map((o) => (
              <ChoiceCard key={o.value} group={name} label={o.label} hint={o.hint} checked={!mixed && current === o.value} onChoose={() => choose(o.value)} />
            ))}
          </div>
          <p className="rj-note" role="status">{undo && `Cleared starting preferences: ${undo.cleared}.`}</p>
          {undo && (
            <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => {
              e.currentTarget.closest('.rj-field')?.querySelectorAll<HTMLInputElement>('input[type=radio]')[START_BIAS_OPTIONS.findIndex((o) => o.value === undo.previous)]?.focus();
              goBack();
            }}>
              Undo: put back {undo.label}
            </button>
          )}
        </Field>
      </div>
      {(showPrefers || showAvoids) && (
        <div className="field-row rj-form-grid rj-auto">
          {showPrefers && (
            <Field compound label={L(PRIORITY).label} fieldKey={PRIORITY} hint={modders(childTableSpec(PRIORITY)?.hint, PRIORITY)}>
              <TypeListEditor
                value={regions.priority}
                onChange={(list) => setRegions(PRIORITY, list)}
                groups={REGION_OPTION_GROUPS}
                // A kind of land cannot be both preferred and avoided.
                unavailable={regions.avoid}
                listLabel={L(PRIORITY).label}
                addLabel="Add a kind of land…"
              />
            </Field>
          )}
          {showAvoids && (
            <Field compound label={L(AVOID).label} fieldKey={AVOID} hint={modders(childTableSpec(AVOID)?.hint, AVOID)}>
              <TypeListEditor
                value={regions.avoid}
                onChange={(list) => setRegions(AVOID, list)}
                groups={REGION_OPTION_GROUPS}
                unavailable={regions.priority}
                listLabel={L(AVOID).label}
                addLabel="Add a kind of land…"
              />
            </Field>
          )}
        </div>
      )}
      {/* Rows of its kinds of land the lists cannot show (no kind of land chosen), each with Remove. */}
      {[PRIORITY, AVOID].map((table) => {
        const spec = childTableSpec(table);
        return spec ? (
          <StrayRows
            key={table}
            spec={spec}
            edit={component.lists?.[table]}
            kept={[]}
            listLabel={L(table).label}
            onChange={(next) => update({ lists: withChildEdit(component.lists, table, next) })}
          />
        ) : null;
      })}
      <h2>What it starts with</h2>
      {START_KIT.map((table) => (
        <ListField key={table} component={component} table={table} onChildRows={(childRows) => update({ lists: childRows })} />
      ))}
      {/* Opened at first when its box is ticked, then left to the user: tied to the tick, unticking it shut the fold under the pointer. */}
      <details className="rj-disclosure" open={rareOpenAtStart || undefined}>
        <summary>Rarely used</summary>
        <div className="rj-body rj-form">
          <Field compound label={placeSpec?.label ?? 'Placed first on the coast'} fieldKey={PLACE_FIRST} hint={modders(placeSpec?.hint, PLACE_FIRST)}>
            <Checkbox
              label="Choose its coastal start first"
              checked={placeFirst}
              onChange={(on) => {
                const childRows = { ...(component.lists ?? {}) };
                if (on) childRows[PLACE_FIRST] = { added: [{ PlaceFirst: 1 }] };
                else delete childRows[PLACE_FIRST];
                update({ lists: childRows });
              }}
            />
          </Field>
        </div>
      </details>
    </>
  );
}
