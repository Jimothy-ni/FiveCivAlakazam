/**
 * What the policy editor adds to the shared cloned-kind shell.
 *
 * Basics: its branch, ideology tier or place on the branch panel, what it
 * requires and the technology it needs. What it gives: the effects kept as
 * rows (happiness and yields from buildings, free units …) above the table's
 * goal groups (src/core/schema/tableFields/policies.ts). More settings: how
 * much the AI wants it.
 */

import { useFocusAfterRemove } from '../shared/fieldEditors';
import { DB_POLICY_BRANCHES } from '../../../../core/schema/civ5db.generated';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { POLICIES } from '../../../../core/schema/tableFields/choices';
import { branchLabel, isIdeology, policyLabel } from '../../../../core/schema/policyTree';
import { allPolicies, policyOnSameSquare, policyPlace } from '../../../../core/policySquares';
import { pickedElsewhere } from '../../../../core/validate/pickedElsewhere';
import { childTableSpec } from '../../../../core/schema/childTables';
import { keepingOtherColumns } from '../../../../core/schema/childTables/present';
import { WORDS } from '../../../../core/vocabulary';
import { Field, NumberInput, RemoveButton, Select } from '../../ui';
import { keepNumber, OwnColumnBox, setColumn, useTechOptions, withChildEdit } from '../shared';
import { FlavourRows } from './childFields';
import type { Hook, HookProps } from '../hooks';
import { Terms } from '../../terms';

const L = (key: string) => fieldLabel('policy', key) ?? { label: key };
const PREREQ_TABLE = 'Policy_PrereqPolicies';
/** "Or requires one of these": the same picker, one of which must be adopted. */
const PREREQ_OR_TABLE = 'Policy_PrereqORPolicies';
const TIERS = [
  { value: '1', label: 'Tier 1' },
  { value: '2', label: 'Tier 2' },
  { value: '3', label: 'Tier 3' },
];

/** "Requires" (Policy_PrereqPolicies) or "Or requires one of these" (Policy_PrereqORPolicies) rows, from the policies of the same branch. */
function Requires({ component, update, view, baseName, branch, listTable = PREREQ_TABLE }: HookProps & { branch: string | undefined; listTable?: string }) {
  // Every policy where this mod leaves it: one moved to another branch is offered there.
  const all = allPolicies(view).filter((p) => p.component?.id !== component.id);
  const own = all.filter((p) => p.own);
  // "Requires" (all of them) offers its own branch, as the game's own do; "Or requires one of these" may name any branch (CvPlayerPolicies::CanAdoptPolicy has no branch rule).
  const anyBranch = listTable === PREREQ_OR_TABLE;
  const listOf = (t: string) => (component.lists?.[t]?.added ?? []).map((r) => String(r.PrereqPolicy));
  const list = listOf(listTable);
  // A policy in the other list is not offered: it would require it twice.
  const taken = new Set([...list, ...listOf(anyBranch ? PREREQ_TABLE : PREREQ_OR_TABLE)]);
  const name = (t: string) => allPolicies(view).find((o) => o.type === t)?.name ?? policyLabel(t);
  const set = (next: string[]) =>
    update({ lists: withChildEdit(component.lists, listTable, next.length ? { added: keepingOtherColumns(childTableSpec(listTable)!, component.lists?.[listTable]?.added, next.map((PrereqPolicy) => ({ PrereqPolicy }))) } : undefined) });
  const offered = anyBranch
    ? [...(POLICIES.groups ?? []), { label: 'This mod', options: own.map((o) => ({ value: o.type, label: `${o.name} (this mod)` })) }]
    : branch
      ? [
          { label: `${branchLabel(branch)} branch`, options: all.filter((p) => !p.own && p.branch === branch).map((p) => ({ value: p.type, label: p.name })) },
          { label: 'This mod', options: own.filter((o) => o.branch === branch).map((o) => ({ value: o.type, label: `${o.name} (this mod)` })) },
        ]
      : [];
  const groups = offered.map((g) => ({ ...g, options: g.options.filter((o) => !taken.has(o.value)) })).filter((g) => g.options.length > 0);
  const focus = useFocusAfterRemove('.change-row > button[aria-label^="Remove"]');
  const requiresNothing = list.length === 0 && listOf(PREREQ_OR_TABLE).length === 0;
  const tier = isIdeology(branch) ? Number(view.get('Level') ?? 1) : 1;
  const opensWith = [
    'its branch is open',
    ...(tier > 1 ? [`you have enough tenets of tier ${tier - 1}`] : []),
    ...(view.get('TechPrereq') ? ['you know its technology, below'] : []),
  ].join(' and ');
  return (
    <Field compound label={L(listTable).label} fieldKey={listTable} hint={`${childTableSpec(listTable)?.hint} (Modders: ${listTable})`}>
      <div className="change-list" ref={focus.ref}>
        {list.map((t, i) => (
          <div key={t} className="change-row">
            <span>{name(t)}</span>
            <RemoveButton what={name(t)} onClick={() => { set(list.filter((_, j) => j !== i)); focus.after(i); }} />
          </div>
        ))}
        {anyBranch || branch ? (
          <Select value="" label={`Add a policy to ${L(listTable).label}`} allowEmpty={anyBranch ? 'Add a policy that counts as one of these' : 'Add a policy it requires'} groups={groups} onChange={(t) => t && set([...list, t])} />
        ) : (
          <p className="rj-note"><Terms>Choose a branch first. This list offers the policies of that branch, as the game’s own policies require only such.</Terms></p>
        )}
      </div>
      {!anyBranch && branch && requiresNothing && <p className="rj-note"><Terms>Requires nothing, so it can be adopted as soon as {opensWith}.{baseName ? ` It does not keep what ${baseName} requires.` : ''}</Terms></p>}
    </Field>
  );
}

function PolicyBasics(props: HookProps) {
  const { cols, setCols, base, view } = props;
  const place = policyPlace(view);
  const techs = useTechOptions();
  const baseBranch = typeof base?.PolicyBranchType === 'string' && base.PolicyBranchType ? base.PolicyBranchType : undefined;
  const ideology = isIdeology(place.branch);
  const onSquare = policyOnSameSquare(view);
  const takenBy = onSquare && (onSquare.own ? `${onSquare.name} (this mod)` : onSquare.name);
  // A branch's opening or finishing bonus has no branch of its own: the branch gives it (as validation has it).
  const isBonus = !place.branch && !!view.ownType && pickedElsewhere(view.project, view.ownType, 'policy', view.context);
  const techLabel = (t: string) => techs.find((o) => o.value === t)?.label ?? t;
  return (
    <>
      <h2>Place in the tree</h2>
      <div className="field-row rj-form-grid rj-auto">
        <OwnColumnBox
          table="Policies"
          column="PolicyBranchType"
          value={cols}
          onChange={setCols}
          allowEmpty={WORDS.keep(baseBranch ? branchLabel(baseBranch) : 'None')}
          options={DB_POLICY_BRANCHES.map((b) => ({ value: b.type, label: b.label }))}
        />
        {ideology || cols.Level !== undefined ? (
          <Field label={L('Level').label} fieldKey="Level" hint={L('Level').hint}>
            <Select
              value={cols.Level === undefined ? '' : String(cols.Level)}
              allowEmpty={WORDS.keep(base?.Level ? `Tier ${base.Level}` : undefined)}
              options={TIERS}
              onChange={(v) => setCols(setColumn(cols, 'Level', v === '' ? null : Number(v)))}
            />
          </Field>
        ) : null}
        {!ideology || cols.GridX !== undefined || cols.GridY !== undefined ? (
          <>
            <Field label={L('GridX').label} fieldKey="GridX" hint={L('GridX').hint}>
              <NumberInput value={typeof cols.GridX === 'number' ? cols.GridX : null} allowEmpty integer min={0} placeholder={keepNumber(base, 'GridX')} onChange={(v) => setCols(setColumn(cols, 'GridX', v))} />
            </Field>
            <Field label={L('GridY').label} fieldKey="GridY" hint={L('GridY').hint}>
              <NumberInput value={typeof cols.GridY === 'number' ? cols.GridY : null} allowEmpty integer min={0} placeholder={keepNumber(base, 'GridY')} onChange={(v) => setCols(setColumn(cols, 'GridY', v))} />
            </Field>
          </>
        ) : null}
      </div>
      {!place.branch && !isBonus && <p className="rj-note rj-warn">It has no branch, so no player can ever adopt it. Choose a branch above.</p>}
      {place.branch && !ideology && (
        <p className="rj-note" role="status">
          {takenBy ? `Taken by ${takenBy}: one icon would cover the other. Pick another column or row.` : 'This spot is free.'}
        </p>
      )}
      <Requires {...props} branch={place.branch} />
      <Requires {...props} branch={place.branch} listTable={PREREQ_OR_TABLE} />
      <OwnColumnBox
        table="Policies"
        column="TechPrereq"
        value={cols}
        onChange={setCols}
        allowEmpty={WORDS.keep(typeof base?.TechPrereq === 'string' && base.TechPrereq ? techLabel(base.TechPrereq) : 'None')}
        options={techs}
      />
    </>
  );
}


/** The game's openers and finishers last: a policy based on one needs a branch of its own. */
function policyCloneGroups(groups: { label: string; options: { value: string; label: string }[] }[]) {
  const isOpeners = (label: string) => /openers/i.test(label);
  return [
    ...groups.filter((g) => !isOpeners(g.label)),
    ...groups.filter((g) => isOpeners(g.label)).map((g) => ({ ...g, label: 'Branch openers and finishers (choose a Branch for these)' })),
  ];
}

export const hooks: Record<string, Hook> = {
  'policy.basics': { render: (p) => <PolicyBasics {...p} /> },
  'policy.choices': { choices: (groups) => policyCloneGroups(groups) },
  'policy.flavours': {
    list: (p) => () => (
      <FlavourRows
        component={p.component}
        table="Policy_Flavors"
        baseType={p.row}
        onChildRows={p.setChildRows}
        things="policies"
        hint="The computer players use these to decide which policies to adopt; with none they may ignore it. No effect on you."
      />
    ),
  },
};
