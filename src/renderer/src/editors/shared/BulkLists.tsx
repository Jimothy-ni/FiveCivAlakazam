import { useMemo, useState } from 'react';
import type { ItemView } from '../../../../core/itemView';
import { sameChildKey, type ChildTableSpec, type ListBulk } from '../../../../core/schema/childTables';
import type { ChildRow, ChildRowsEdit } from '../../../../core/types';
import { ArrowWords, Checkbox, LazyDisclosure, NumberInput, Select, TickGrid } from '../../ui';
import { useColumnOptions } from './ChildRowsEditor';
import { UndoNote, useReplaced } from './choiceUndo';
import { planBulkRows, unitsByCombat, type BulkTarget } from './bulkRows';
import { Terms } from '../../terms';

interface Props {
  spec: ChildTableSpec;
  view: ItemView;
  kept: readonly ChildRow[];
  edit: ChildRowsEdit | undefined;
  onChange: (edit: ChildRowsEdit) => void;
}

/** The batch tool a list's spec names (ChildTableSpec.bulk), folded under the list; none for a list without one. */
export function BulkLists(all: Props) {
  const { bulk, table } = all.spec;
  const replaced = useReplaced<{ rows?: ChildRowsEdit | undefined }>(Symbol.for(`a batch over ${table}`), { rows: all.edit });
  if (!bulk) return null;
  const props: Props = {
    ...all,
    onChange: (edit) => {
      replaced.replace({ rows: edit }, 'The batch was applied to this list.');
      all.onChange(edit);
    },
  };
  return (
    <>
      <LazyDisclosure summary={bulk.summary}>{() => (bulk.kind === 'amounts' ? <YieldBatch {...props} columns={bulk} /> : <PromotionGrid {...props} />)}</LazyDisclosure>
      <UndoNote
        said={replaced.said}
        button="Undo: put back the list"
        onUndo={(button) => {
          button.closest('.rj-field')?.querySelector<HTMLElement>('summary')?.focus();
          all.onChange(replaced.back().rows ?? {});
        }}
      />
    </>
  );
}

function useChoices(spec: ChildTableSpec, column: string) {
  const choices = useColumnOptions(spec.columns.find((c) => c.column === column));
  // Each value once: two items of the mod can have one name.
  return [...new Map([...choices.options, ...choices.groups.flatMap((g) => g.options)].map((o) => [o.value, o])).values()];
}

function Actions({ plan, apply, cancel }: { plan: ReturnType<typeof planBulkRows>; apply: () => void; cancel: () => void }) {
  return (
    <div className="fc-buttons">
      <button type="button" className="rj-btn" disabled={!plan.count} onClick={apply}>
        Apply {plan.count} {plan.count === 1 ? 'change' : 'changes'}
      </button>{' '}
      <button type="button" className="rj-btn rj-secondary" onClick={cancel}>Clear selection</button>
    </div>
  );
}

function YieldBatch({ spec, kept, edit, onChange, columns }: Props & { columns: Extract<ListBulk, { kind: 'amounts' }> }) {
  const { target, amount: amountColumn } = columns;
  // A list keyed by its target alone has no yield to choose (a policy's Culture list).
  const noYield = !spec.key.includes('YieldType');
  const amountLabel = spec.columns.find((c) => c.column === amountColumn)?.label ?? 'Amount';
  const choices = useChoices(spec, target);
  const yields = useChoices(spec, 'YieldType');
  const [selected, setSelected] = useState<string[]>([]);
  const [yieldType, setYieldType] = useState('YIELD_GOLD');
  const [amount, setAmount] = useState<number | null>(1);
  const chosen = choices.filter((r) => selected.includes(r.value));
  const label = noYield ? amountLabel : yields.find((y) => y.value === yieldType)?.label;
  const valid = amount !== null && Number.isSafeInteger(amount) && amount !== 0;
  const plan = planBulkRows(spec, kept, edit, valid && label ? chosen.map(({ value }) => {
    const row: ChildRow = { [target]: value, [amountColumn]: amount };
    if (!noYield) row.YieldType = yieldType;
    return { row };
  }) : []);
  return (
    <>
      <p className="rj-note">
        <Terms>Set the total bonus per worked tile for this list. {columns.note ?? 'Other yields and requirements stay the same.'}</Terms>
      </p>
      <div className="rj-form-grid rj-auto">
        {!noYield && (
          <label className="rj-field">
            <span className="rj-name">Yield</span>
            <Select label={target === 'ResourceType' ? 'Worked resource yield' : 'Worked improvement yield'}
              value={yieldType} options={yields} onChange={setYieldType} />
          </label>
        )}
        <label className="rj-field">
          <span className="rj-name">{noYield ? amountLabel : 'Amount'}</span>
          <NumberInput label="Amount per worked tile" integer allowEmpty value={amount} onChange={setAmount} />
        </label>
      </div>
      {!valid && <p className="rj-note"><Terms>Enter a non-zero whole number. To remove a bonus, use its own entry.</Terms></p>}
      <TickGrid>
        {choices.map(({ value, label }) => (
          <Checkbox key={value} label={label} checked={selected.includes(value)}
            onChange={(on) => setSelected(on ? [...selected, value] : selected.filter((s) => s !== value))} />
        ))}
      </TickGrid>
      <ul className="fc-game-rows" aria-live="polite">
        {plan.preview.map(({ row, before, action }, i) => (
          <li key={row[target]}>
            {chosen[i]!.label}: {action} {before && Number(before[amountColumn]) !== row[amountColumn] && <><ArrowWords text={`${before[amountColumn]} → `} /></>}
            {row[amountColumn]} {label}
          </li>
        ))}
      </ul>
      <Actions plan={plan} apply={() => onChange(plan.edit)} cancel={() => setSelected([])} />
    </>
  );
}

function PromotionGrid({ spec, view, kept, edit, onChange }: Props) {
  const categories = useChoices(spec, 'UnitCombatType');
  const promotions = useChoices(spec, 'PromotionType');
  const units = useMemo(() => unitsByCombat(view), [view]);
  const [extra, setExtra] = useState<string[]>([]);
  const [pending, setPending] = useState<BulkTarget[]>([]);
  const existing = [...kept, ...(edit?.added ?? [])];
  const columns = promotions.filter((p) => extra.includes(p.value) || existing.some((r) => r.PromotionType === p.value));
  const currentPair = (row: ChildRow) => {
    const matches = (r: ChildRow) => sameChildKey(spec, r, row);
    const inherited = kept.some(matches) && !edit?.removed?.some(matches);
    return { inherited, current: !!edit?.added?.some(matches) || inherited };
  };
  const selectColumn = (promotion: string) => {
    const rest = pending.filter((t) => t.row.PromotionType !== promotion);
    for (const c of categories) {
      const row = { UnitCombatType: c.value, PromotionType: promotion };
      if (!currentPair(row).current) rest.push({ row });
    }
    setPending(rest);
  };
  const plan = planBulkRows(spec, kept, edit, pending.filter(({ row }) =>
    columns.some((p) => p.value === row.PromotionType) && categories.some((c) => c.value === row.UnitCombatType)));
  return (
    <>
      <p className="rj-note"><Terms>Choose promotions, then tick the categories that receive each one at training. Leave exceptions unticked. Level-up choices stay the same.</Terms></p>
      <Select label="Add a promotion column" allowEmpty="Add a promotion column…" value=""
        options={promotions.filter((p) => !columns.includes(p))}
        onChange={(p) => { if (p) setExtra([...extra, p]); }} />
      {columns.length > 0 && (
        <>
          <p className="rj-note"><Terms>Under each category you tick, you see the units it has. What limits their training stays the same.</Terms></p>
          <div className="rj-table-wrap">
            <table className="rj-table" aria-label="Starting promotions">
              <thead>
                <tr>
                  <th scope="col">Combat type</th>
                  {columns.map((p) => (
                    <th scope="col" key={p.value}>
                      {p.label}{' '}
                      <button type="button" className="rj-btn rj-secondary rj-small"
                        aria-label={`Select all categories for ${p.label}`} onClick={() => selectColumn(p.value)}>
                        Select all
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {categories.map((c) => {
                  let active = false;
                  const cells = columns.map((p) => {
                    const row = { UnitCombatType: c.value, PromotionType: p.value };
                    const matches = (r: ChildRow) => sameChildKey(spec, r, row);
                    const { inherited, current } = currentPair(row);
                    const draft = pending.find((t) => matches(t.row));
                    const checked = draft ? !draft.remove : current;
                    if (checked) active = true;
                    const change = checked ? (kept.some(matches) ? 'Put back' : 'Add') : 'Remove';
                    const status = checked !== current ? change : inherited ? 'From its base' : current ? 'Keep' : '';
                    return (
                      <td key={p.value}>
                        <Checkbox label={status} ariaLabel={`${c.label}: ${p.label}`} checked={checked} onChange={(on) => {
                          const rest = pending.filter((t) => !matches(t.row));
                          setPending(on === current ? rest : [...rest, { row, remove: !on }]);
                        }} />
                      </td>
                    );
                  });
                  return (
                    <tr key={c.value}>
                      <th scope="row">{c.label}{active && <div className="rj-note"><Terms>{units.get(c.value)?.join(', ') || 'No matching units'}</Terms></div>}</th>
                      {cells}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Actions plan={plan} apply={() => { onChange(plan.edit); setPending([]); }} cancel={() => { setPending([]); setExtra([]); }} />
        </>
      )}
    </>
  );
}
