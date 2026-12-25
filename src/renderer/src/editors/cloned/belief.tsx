/**
 * What the belief editor adds to the shared cloned-kind shell.
 *
 * Basics: the kind of belief (one choice; it narrows Based on), the effect text
 * players read, and when it works. What it gives: yields from the map and from
 * buildings as rows, above the table's goal groups
 * (src/core/schema/tableFields/beliefs.ts). Faith purchases: what faith can buy.
 */

import { DB_BELIEFS } from '../../../../core/schema/civ5db.generated';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { BELIEF_KIND_COLUMNS } from '../../../../core/schema/tableFields/beliefs';
import { Field, Select } from '../../ui';
import { ColumnAnchors } from './childFields';
import type { Hook, HookProps } from '../hooks';

const L = (key: string) => fieldLabel('belief', key) ?? { label: key };
type Kind = (typeof BELIEF_KIND_COLUMNS)[number];

const KIND_WORDS: Record<Kind, string> = {
  Pantheon: 'Pantheon',
  Founder: 'Founder',
  Follower: 'Follower',
  Enhancer: 'Enhancer',
  Reformation: 'Reformation',
};
/** The game's belief categories by column. */
const CATEGORY: Record<string, Kind> = { pantheon: 'Pantheon', founder: 'Founder', follower: 'Follower', enhancer: 'Enhancer', reformation: 'Reformation' };
const BASE_KIND = new Map(DB_BELIEFS.map((b) => [b.type, CATEGORY[b.category]!]));

const on = (v: unknown) => v === 1 || v === '1' || v === true;

/** The one kind a belief's columns say, if any. */
const kindIn = (get: (column: Kind) => unknown): Kind | undefined => BELIEF_KIND_COLUMNS.find((k) => on(get(k)));

/** "Kind of belief": one choice writing one of the five Yes/No columns. */
function KindChoice({ cols, setCols, view, base }: HookProps) {
  // The kind it ends as: one it sets itself, else that of the belief it is based on (the game's or this mod's).
  const kind = kindIn((k) => cols[k]) ?? kindIn((k) => view.get(k)) ?? '';
  const choose = (v: string) => {
    const next = { ...cols };
    for (const k of BELIEF_KIND_COLUMNS) delete next[k];
    // Its base is already of that kind: nothing to write.
    if (v && kindIn((k) => base?.[k]) !== v) for (const k of BELIEF_KIND_COLUMNS) next[k] = k === v ? 1 : 0;
    setCols(next);
  };
  return (
    <Field label={L('beliefType').label} fieldKey="beliefType" hint={L('beliefType').hint}>
      <ColumnAnchors columns={BELIEF_KIND_COLUMNS}>
        <Select value={kind} allowEmpty={kind ? undefined : 'Choose a kind'} options={BELIEF_KIND_COLUMNS.map((k) => ({ value: k, label: KIND_WORDS[k] }))} onChange={choose} />
      </ColumnAnchors>
    </Field>
  );
}

/** Based on offers beliefs of the chosen kind (and this mod's), plus the one it is based on now. */
function beliefCloneGroups(groups: { label: string; options: { value: string; label: string }[] }[], props: HookProps) {
  const kind = kindIn((k) => props.cols[k]) ?? kindIn((k) => props.view.get(k));
  if (!kind) return groups;
  const shown = groups.filter((g) => g.options.every((o) => !BASE_KIND.has(o.value)) || g.options.some((o) => BASE_KIND.get(o.value) === kind));
  const now = groups.flatMap((g) => g.options).find((o) => o.value === props.row);
  const kept = shown.some((g) => g.options.some((o) => o.value === props.row));
  return now && !kept ? [{ label: 'Based on now', options: [now] }, ...shown] : shown;
}


export const hooks: Record<string, Hook> = {
  'belief.kind': { render: (p) => <KindChoice {...p} /> },
  'belief.choices': { choices: (groups, p) => beliefCloneGroups(groups, p) },
};
