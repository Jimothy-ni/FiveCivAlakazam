/**
 * Rows of another mod's list (types.ts OtherModListComponent): its mod and list, picked among the lists of
 * the mods read under Mod properties, then its lines, whose boxes are the columns 5CAM read (OtherModTab.tsx
 * OtherModLines, the same lines an item's "From <mod>" tab shows).
 */

import type { OtherModListComponent } from '../../../../core/types';
import { learnedMods, otherModName, otherModTableLabel } from '../../../../core/otherMods';
import { otherModListTable, tableItHangsOn } from '../../../../core/otherModItems';
import { useAppState } from '../../state';
import { Field, Select } from '../../ui';
import { plural } from '../../../../core/format';
import { UndoNote, useChoiceUndo } from '../shared/choiceUndo';
import { linesIn, listHoldsSomething, stepped, steppedBack } from '../shared/undoing';
import { requestGoTo } from '../shared/widgets';
import { OtherModHeldNote, OtherModLines } from '../OtherModTab';
import type { Hook, HookProps } from './index';
import { Terms } from '../../terms';

const LIST_UNDO = Symbol('other mod list');
const SEP = '\u0000';

function Rows({ p }: { p: HookProps }) {
  const c = p.component as OtherModListComponent;
  const { state, dispatch } = useAppState();
  const project = state.project!;
  const mods = learnedMods(project);
  const found = otherModListTable(project, c);
  const groups = mods
    .filter((m) => m.learned.tables.length > 0)
    .map((m) => ({ label: otherModName(m), options: m.learned.tables.map((t) => ({ value: `${m.id}${SEP}${t.table}`, label: otherModTableLabel(t.table) })) }));
  const chosen = found ? `${found.mod.id}${SEP}${found.table.table}` : '';
  // Lines to add and lines to remove are both the user's.
  const lines = Object.values(c.lists ?? {}).reduce((n, e) => n + linesIn(e), 0);
  const holds = Object.values(c.lists ?? {}).some(listHoldsSomething);
  const [steps, remember] = useChoiceUndo<(Pick<OtherModListComponent, 'ext' | 'lists'> & { name: string; lines: number })[]>(LIST_UNDO);
  const undo = steps?.at(-1);
  // Lines this takes out can be put back. With none, what an earlier choice took out stays on offer (an arrow key goes
  // through several lists at once).
  const change = (to: Pick<OtherModListComponent, 'ext' | 'lists'>, back = false) => {
    const now = holds ? { ext: c.ext, lists: c.lists, lines, name: found ? otherModTableLabel(found.table.table) : c.ext.table || 'the list before' } : null;
    // Several lists tried one after the other are gone back through one by one.
    if (back) remember(steppedBack(steps!, now));
    else if (now) remember((all) => stepped(all, now));
    p.update(to as Partial<OtherModListComponent>);
  };
  const choose = (v: string) => {
    if (v === chosen) return;
    const [mod = '', table = ''] = v.split(SEP);
    // A list chosen afresh starts with no lines: the old list's lines name its columns.
    change({ ext: { mod, table }, lists: undefined });
  };
  const hangsOn = found && tableItHangsOn(found.table);
  return (
    <>
      <Field
        label="The list"
        fieldKey="ext.table"
        hint={'Choose a list from one of the mods you named under Mod properties, Advanced, “If this mod needs another mod”.\nIf its entries belong to an item (a game speed, a unit), set them on that item instead, under “From” and the mod’s name.'}
      >
        {groups.length ? (
          <Select value={chosen} onChange={choose} allowEmpty="Choose a list" groups={groups} />
        ) : (
          // A real control even before any mod is read, so a problem's Go to lands here (the wiring tests' focus check).
          <p className="rj-note">
            <Terms>None of the mods you named has a list of its own, or you have not named one yet.{' '}
            <button type="button" className="rj-text-btn" onClick={() => {
              dispatch({ type: 'select', selection: 'properties' });
              requestGoTo('modRelationships');
            }}>
              Choose the mod under Mod properties
            </button>
            , then its list here.</Terms>
          </p>
        )}
        <UndoNote
          said={undo ? `${undo.lines ? `The ${plural(undo.lines, 'entry', 'entries')}` : 'What'} you had in ${undo.name} went with the change of list.` : undefined}
          button={`Undo: put back ${undo?.name}`}
          onUndo={(button) => {
            button.closest('.rj-field')?.querySelector<HTMLElement>('select, input')?.focus();
            change({ ext: undo!.ext, lists: undo!.lists }, true);
          }}
        />
      </Field>
      {found && <OtherModHeldNote mod={found.mod} />}
      {hangsOn && <p className="rj-note"><Terms>Each entry of this list belongs to an item of the game, so here you say which one on every entry. On the item itself, under “From {otherModName(found.mod)}”, 5CAM fills that in for you.</Terms></p>}
      {found && <OtherModLines c={c} mod={found.mod} table={found.table} fieldKey={found.table.table} setLists={(lists) => p.update({ lists })} />}
    </>
  );
}

export const hooks: Record<string, Hook> = {
  'otherModList.rows': {
    render: (p) => <Rows p={p} />,
    fields: (p) => {
      const t = (p.component as OtherModListComponent).ext.table;
      return t ? [t] : [];
    },
  },
};
