/**
 * "Needs one of these first": a promotion's PromotionPrereqOr1…9 as one list,
 * shared by the promotion editor (its list starts as the promotion it is based
 * on) and a change to the game's promotion (a tweak; its list starts as the
 * game's). The list logic is src/core/schema/promotionPrereqOr.ts, which the
 * generators use too.
 *
 * The starting row's list shows until the list changes. Emptied while the
 * starting row needs some, it needs none (`none`). A list the same as the
 * starting row's writes nothing.
 */

import { DB_PROMOTIONS } from '../../../../core/schema/civ5db.generated';
import { useFocusAfterRemove } from './fieldEditors';
import type { BaseValues } from '../../../../core/schema/baseRows';
import type { ExtraColumns } from '../../../../core/schema/tableFields/types';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../../../../core/schema/tableFields/promotions';
import { needsNoPrereqOr, ownPrereqOrSlots, rowPrereqOr, writePrereqOr } from '../../../../core/schema/promotionPrereqOr';
import { WORDS } from '../../../../core/vocabulary';
import { Field, RemoveButton, Select } from '../../ui';
import { useProjectPromotionOptions } from './widgets';
import { Terms } from '../../terms';

const promotionName = new Map(DB_PROMOTIONS.map((p) => [p.type, p.label]));
const GAME_OPTIONS = DB_PROMOTIONS.map((p) => ({ value: p.type, label: p.label }));

interface PrereqOrListProps {
  /** The record the slots are written to (a component's or a tweak's `changes`). */
  changes: ExtraColumns;
  /** The row the list starts as: the promotion it is based on, or the game's promotion it changes. */
  base: BaseValues | undefined;
  /** Whether the list was emptied ("needs none": `noPrereqOr`). */
  none: boolean | undefined;
  /** Writes the new changes and "needs none" together. */
  onChange: (changes: ExtraColumns, none: boolean) => void;
  /** Whose list it starts as, in words: "Shock II", "the game’s Shock II". */
  source: string;
  /** The promotion being edited, this mod's or the game's, left out of the choices (a promotion cannot need itself). */
  exceptType?: string | undefined;
}

export function PrereqOrList({ changes, base, none: noneFlag, onChange, source, exceptType }: PrereqOrListProps) {
  const focus = useFocusAfterRemove('.change-row > button[aria-label^="Remove"]');
  const slots = ownPrereqOrSlots(changes);
  const kept = rowPrereqOr(base);
  const none = needsNoPrereqOr(changes, noneFlag);
  const mine = useProjectPromotionOptions().filter((o) => o.value !== exceptType);
  const groups = [...(mine.length ? [{ label: 'This mod', options: mine }] : []), { label: 'The game’s promotions', options: GAME_OPTIONS.filter((o) => o.value !== exceptType) }];
  const label = (t: string) => mine.find((o) => o.value === t)?.label ?? promotionName.get(t) ?? t;
  // Each entry keyed by the slot it is written to, so a problem about PromotionPrereqOr3 leads to its row.
  const rows = slots.length > 0 ? slots : none ? [] : kept.map((type, i) => ({ column: PROMOTION_PREREQ_OR_COLUMNS[i]!, type }));
  const list = rows.map((r) => r.type);
  const write = (next: string[]) => {
    const out = writePrereqOr(changes, base, next);
    onChange(out.columns, out.none);
  };
  const full = list.length >= PROMOTION_PREREQ_OR_COLUMNS.length;
  const note = slots.length > 0 ? undefined : none ? `Needs none, unlike ${source}.` : kept.length > 0 ? WORDS.keep(kept.map(label).join(', ')) : undefined;
  return (
    <Field
      compound
      label="Needs one of these first"
      fieldKey="PromotionPrereqOr1"
      hint={`A unit must already have at least one of these; leave it empty for none. Shock II needs Shock I. Up to 9.${
        slots.length === 0 && !none && kept.length > 0 ? ` These are from ${source}; change the list to set your own.` : ''
      }`}
    >
      <div data-fields={PROMOTION_PREREQ_OR_COLUMNS.join(' ')}>
        <div className="change-list" ref={focus.ref}>
          {rows.map(({ column, type }, i) => (
            <div key={`${column}:${type}`} className="change-row" data-field={column}>
              <span>{label(type)}</span>
              <RemoveButton what={label(type)} onClick={() => { write(list.filter((_, j) => j !== i)); focus.after(i); }} />
            </div>
          ))}
          {!full && (
            <Select
              value=""
              label="Add a promotion"
              allowEmpty="Add a promotion"
              groups={groups.map((g) => ({ ...g, options: g.options.filter((o) => !list.includes(o.value)) }))}
              onChange={(t) => t && write([...list, t])}
            />
          )}
        </div>
        {note && <p className="rj-note"><Terms>{note}</Terms></p>}
      </div>
    </Field>
  );
}
