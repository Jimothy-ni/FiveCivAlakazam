/**
 * What the difficulty level editor adds to the shared cloned-kind shell.
 *
 * Basics: "Copy the AI bonuses of" another difficulty. You: ancient ruin
 * rewards and free technologies, above the human player's groups. The AI: the
 * technologies the AI starts with, above the AI's groups (what makes a
 * difficulty hard leads). Barbarians: the table's groups
 * (src/core/schema/tableFields/handicaps.ts).
 */

import { useState } from 'react';
import { aiBonusesOf, AI_TECHS_TABLE as AI_TECHS } from '../../../../core/schema/handicapPresets';
import { gameRowView } from '../../../../core/itemView';
import { childTableSpec } from '../../../../core/schema/childTables';
import { GOODIES } from '../../../../core/schema/childTables/handicaps';
import { DB_HANDICAPS } from '../../../../core/schema/civ5db.generated';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { Field, Select } from '../../ui';
import { ChildChecklist } from './childFields';
import { OtherSideNotes, withChildEdit } from '../shared';
import { UndoNote, useReplaced } from '../shared/choiceUndo';
import { HANDICAP_AI_COLUMNS } from '../../../../core/schema/tableFields/handicaps';
import type { Hook, HookProps } from '../hooks';
import { noCopiedEffects, type ChildRowsEdit } from '../../../../core/types';

const L = (key: string) => fieldLabel('handicap', key) ?? { label: key };
/** The difficulties a player picks (not the AI's own default row). */
const LEVELS = DB_HANDICAPS.filter((h) => h.type !== 'HANDICAP_AI_DEFAULT');

const COPY_UNDO = Symbol('bonuses copied');
/** What the copy writes over: the columns of the AI's bonuses, and its technologies. */
type Bonuses = Record<string, unknown>;

/** "Copy the AI bonuses of": a difficulty, then a button. */
function CopyAi({ component, view, cols, update }: HookProps) {
  const [from, setFrom] = useState('');
  const parts = (columns: typeof cols, techs: ChildRowsEdit | undefined): Bonuses => ({ ...Object.fromEntries(HANDICAP_AI_COLUMNS.map((c) => [c, columns[c]])), [AI_TECHS]: techs });
  const replaced = useReplaced<Bonuses>(COPY_UNDO, parts(cols, component.lists?.[AI_TECHS]));
  const copy = () => {
    if (!from) return;
    const out = aiBonusesOf(gameRowView('handicap', from, view.context), view.before(), view.keptRows(AI_TECHS), cols);
    const lists = withChildEdit(component.lists, AI_TECHS, out.aiTechs);
    replaced.replace(parts(out.columns, lists?.[AI_TECHS]), `The computer players’ bonuses here are now those of ${LEVELS.find((h) => h.type === from)?.label ?? 'that difficulty'}.`);
    update({ columns: out.columns, lists });
  };
  const back = () => {
    const was = replaced.back();
    const columns = { ...cols };
    for (const c of HANDICAP_AI_COLUMNS) {
      if (was[c] === undefined) delete columns[c];
      else columns[c] = was[c] as (typeof cols)[string];
    }
    update({ columns, lists: withChildEdit(component.lists, AI_TECHS, was[AI_TECHS] as ChildRowsEdit | undefined) });
  };
  return (
    <Field label={L('copyAi').label} fieldKey="copyAi" hint={L('copyAi').hint}>
      <div className="field-row rj-form-grid rj-auto">
        <Select value={from} allowEmpty="Choose a difficulty…" options={LEVELS.map((h) => ({ value: h.type, label: h.label }))} onChange={setFrom} />
        <button type="button" className="rj-btn rj-secondary rj-small" disabled={!from} onClick={copy}>
          Copy its computer players’ bonuses
        </button>
      </div>
      <UndoNote
        said={replaced.said}
        button="Undo: put back what was here"
        onUndo={(button) => {
          button.closest('.rj-field')?.querySelector<HTMLElement>('input, select')?.focus();
          back();
        }}
      />
    </Field>
  );
}


export const hooks: Record<string, Hook> = {
  'handicap.copyAi': { render: (p) => <CopyAi {...p} /> },
  'handicap.goodies': {
    list: (p) => () => <Goodies p={p} />,
  },
};

/**
 * Its ancient ruin rewards (a tick each), and under them the rows this mod's rewards write for it from their own "On
 * these difficulty levels" (the same game rows seen from the reward: src/core/schema/listTables.ts), read only, each
 * naming the reward, so what the game gets is shown where the level is edited.
 */
function Goodies({ p }: { p: HookProps }) {
  return (
    <>
      <ChildChecklist
        component={p.component}
        table="HandicapInfo_Goodies"
        options={GOODIES}
        // What it starts with: its base's game rewards, none when it starts with no copied effects (childTables/handicaps.ts).
        baseType={noCopiedEffects(p.component) ? null : p.row}
        onChildRows={p.setChildRows}
        label={L('HandicapInfo_Goodies').label}
        hint={childTableSpec('HandicapInfo_Goodies')?.hint ?? ''}
      />
      <OtherSideNotes component={p.component} table="HandicapInfo_Goodies" />
    </>
  );
}
