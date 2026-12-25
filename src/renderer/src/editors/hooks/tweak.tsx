/**
 * A change's hooks: the parts of "Change something already in the game" the placed layout
 * (src/core/schema/editorLayout.ts, `changeLayout`) cannot hold as data. Above the tabs: the area, which of its rows,
 * and the change's name (changing the area asks first when it would clear something). On Basics: the "does nothing
 * yet" notice, the note over the stat boxes, a promotion's "Needs one of these first", and each pick that sets
 * several columns at once (a civilization's city look, an improvement's "Whose land"). The global rules' one tab.
 * The stat boxes, lists, texts and the table's goal tabs are the shell's shared slots.
 */

import { hintOfChange } from '../../../../core/hintParts';
import { useState } from 'react';
import { useAppState } from '../../state';
import { existingItemChange } from '../../existingItemChange';
import { useItemGroups } from '../../useItemGroups';
import type { ModComponent, TweakComponent, TweakTarget } from '../../../../core/types';
import { isTweak } from '../../../../core/types';
import { COMMON_DEFINES } from '../../../../core/schema/civ5data';
import { fieldLabel, OWN_ICON_WINS } from '../../../../core/schema/fieldLabels';
import { AREA_KIND, autoTweakName, columnSetChoice, isAutoTweakName, STRAY_LISTS_FIELD, strayListTables, TWEAK_TARGETS, tweakRowName, tweakTargetInfo, type TweakColumnSet } from '../../../../core/schema/tweaks';
import { ownIconColumns } from '../../../../core/schema/areas';
import { childTableSpec } from '../../../../core/schema/childTables';
import { areaNote } from '../../../../core/schema/tweakNotes';
import { WORDS } from '../../../../core/vocabulary';
import { useDefaultChoices, useRuleEdits } from '../../GlobalRules';
import { RuleBrowser } from '../../RuleBrowser';
import { removeKeepingFocus } from '../shared/columns';
import { ConfirmDialog, Field, RemoveButton, Select, TextInput } from '../../ui';
import { Intro, PrereqOrList } from '../shared';
import { UndoNote, useChoiceUndo } from '../shared/choiceUndo';
import { stepped, steppedBack } from '../shared/undoing';
import { showsWonderPicture } from '../../../../core/wonderPicture';
import type { Hook, HookProps } from './index';
import { GameplayRules } from '../civilization/GameplayRules';
import { clearedSentence, tweakContents } from './tweakContents';
import { Terms } from '../../terms';
import { quotedName } from '../../../../core/format';

const TARGET_UNDO = Symbol('what a change edits');
const AREA_OPTIONS = TWEAK_TARGETS.map((t) => ({ value: t.target, label: t.areaLabel }));

/** The words of one of the tweak editor's own boxes (src/core/schema/fieldLabels.ts). */
const L = (key: string) => fieldLabel('tweak', key) ?? { label: key };

/**
 * One pick that sets several columns at once (TweakTargetInfo.columnSets: a civilization's city look, an
 * improvement's "Whose land"), with the words of the same box on a new item. Blank keeps the game's.
 */
export function ColumnSetField({ component, set, game, onChange }: { component: TweakComponent | ModComponent; set: TweakColumnSet; game: Record<string, unknown> | undefined; onChange: (changes: TweakComponent['columns']) => void }) {
  const kind = isTweak(component) ? AREA_KIND[component.area] : component.area;
  const words = (kind && fieldLabel(kind, set.field)) || fieldLabel('tweak', set.field) || { label: set.field };
  const changed = set.columns.some((c) => c in component.columns);
  const now = changed ? columnSetChoice(set, (c) => (c in component.columns ? component.columns[c] : game?.[c])) : undefined;
  const kept = columnSetChoice(set, (c) => game?.[c], isTweak(component) ? component.row.existing : undefined);
  // Its own icon writes the same columns and wins: the pick is kept for when the icon is removed (areas.ts ownIconColumns).
  const iconColumns = isTweak(component) ? ownIconColumns(component) : new Set<string>();
  const unused = set.columns.every((c) => iconColumns.has(c));
  const choose = (value: string) => {
    const next = { ...component.columns };
    for (const c of set.columns) delete next[c];
    const option = set.options.find((o) => o.value === value);
    if (option) for (const c of set.columns) next[c] = option.values[c] ?? '';
    onChange(next);
  };
  return (
    <Field label={words.label} optional fieldKey={set.field} hint={words.hint ? hintOfChange(words.hint) : undefined}>
      <Select value={now?.value ?? ''} allowEmpty={WORDS.keep(kept?.label)} options={set.options.map((o) => ({ value: o.value, label: o.label }))} onChange={choose} />
      {unused && <span className="rj-note"><Terms>{OWN_ICON_WINS}</Terms></span>}
    </Field>
  );
}

/** The change a hook is given (the shell gives every change area these hooks). */
const tweakOf = (p: HookProps) => p.component as TweakComponent;

/** Above the tabs: the area, which of its rows, and the change's name. */
function Target({ p }: { p: HookProps }) {
  const component = tweakOf(p);
  const update = p.update as (patch: Partial<TweakComponent>) => void;
  const info = tweakTargetInfo(component.area);
  const groups = useItemGroups(info);
  const defines = component.area === 'defines';
  const [askTarget, setAskTarget] = useState<TweakTarget | null>(null);
  const [askRow, setAskRow] = useState<string | null>(null);
  const { state, dispatch } = useAppState();
  // Only seed the fold on mount. Typing the first letter after clearing a name must not collapse it.
  const [repair] = useState(() => (!defines && !info.types.has(component.row.existing)) || !component.name.trim());
  const contents = tweakContents(component);
  const other = askRow && existingItemChange(state.project?.components ?? [], component.area, askRow, { originId: undefined });
  const rowLabel = (key: string) => groups?.flatMap(g => g.options).find(o => o.value === key)?.label ?? key;
  // The name follows the row while it is the one the app gave it.
  const namedByApp = !component.name.trim() || component.name === 'New Tweak' || isAutoTweakName(component.area, component.row.existing, component.name);
  const named = (target: TweakTarget, targetType: string) => (namedByApp ? { name: autoTweakName(target, targetType) } : {});
  // What it was before the last change of what it edits. Going back to another row keeps what was set since; going back
  // to another area puts back all it held, and offers what it held there in turn. A name typed since stays either way.
  // Several changes of area or row one after the other are gone back through one by one.
  const [steps, remember] = useChoiceUndo<{ was: TweakComponent; cleared: boolean }[]>(TARGET_UNDO);
  const undo = steps?.at(-1);
  const goesTo = (c: TweakComponent) => (c.area === 'defines' ? 'the game rules' : tweakRowName(c.area, c.row.existing));
  // A row to go back to means nothing once this change edits something else again; what was cleared stays on offer.
  const forgetMove = () => {
    if (undo && !undo.cleared) remember((all) => (all && all.filter((s) => s.cleared).length ? all.filter((s) => s.cleared) : null));
  };
  const switchRow = (key: string) => {
    if (contents.length > 0) remember((all) => stepped(all, { was: component, cleared: false }));
    else forgetMove();
    update({ row: { existing: key }, ...named(component.area, key) });
  };
  const switchTarget = (target: TweakTarget) => {
    const next = tweakTargetInfo(target);
    const targetType = target === 'defines' ? '' : (next.groups[0]?.options[0]?.value ?? '');
    if (contents.length > 0) remember((all) => stepped(all, { was: component, cleared: true }));
    else forgetMove();
    // Its pictures go too: a place of the new area of the same name (an icon) would otherwise show them on another row.
    replace({ area: target, row: { existing: targetType }, ...named(target, targetType), columns: {}, texts: {}, ext: {}, lists: undefined, assets: {}, translations: undefined });
  };
  const replace = (patch: Partial<TweakComponent>) => dispatch({ type: 'updateComponent', id: component.id, patch });
  const goBack = () => {
    const { was, cleared } = undo!;
    const name = namedByApp ? was.name : component.name;
    if (!cleared) {
      remember(steppedBack(steps!, null));
      update({ row: was.row, name });
      return;
    }
    remember(steppedBack(steps!, contents.length > 0 ? { was: component, cleared: true } : null));
    const { area, row, columns, texts, ext, lists, assets, translations } = was;
    replace({ area, row, name, columns, texts, ext, lists, assets, translations });
  };
  return (
    <>
      <details className="rj-disclosure fc-head-fold" open={repair}>
        <summary>Change target or rename</summary>
        <div className="rj-body rj-form">
          <div className="field-row rj-form-grid rj-auto">
            <Field label={L('area').label} fieldKey="area" hint={L('area').hint}>
              <Select
                value={component.area}
                onChange={(t) => {
                  if (t === component.area) return;
                  // Changing the area clears what was set for the old one: ask first when something would go.
                  if (contents.length > 0) setAskTarget(t as TweakTarget);
                  else switchTarget(t as TweakTarget);
                }}
                options={AREA_OPTIONS}
              />
            </Field>
            {!defines && (
              <Field label={`Which ${info.noun}?`} fieldKey="row">
                <Select value={component.row.existing} onChange={(key) => {
                  if (key === component.row.existing) return;
                  if (contents.length || existingItemChange(state.project?.components ?? [], component.area, key, { originId: undefined })) setAskRow(key);
                  else switchRow(key);
                }} groups={groups} />
              </Field>
            )}
            <Field label={L('name').label} fieldKey="name" hint={L('name').hint}>
              <TextInput value={component.name} onChange={(name) => update({ name })} />
            </Field>
          </div>
        </div>
      </details>
      <UndoNote
        said={undo ? (undo.cleared ? `What this change set for ${goesTo(undo.was)} was cleared.` : `This change was moved from ${goesTo(undo.was)}, with all its settings.`) : undefined}
        button={undo ? `Undo: put back ${goesTo(undo.was)}` : ''}
        onUndo={() => {
          document.getElementById('editor-heading')?.focus();
          goBack();
        }}
      />
      {askRow && (
        <ConfirmDialog
          title={`Change the target from ${rowLabel(component.row.existing)} to ${rowLabel(askRow)}?`}
          message={`This moves ${quotedName(component.name)} and all its settings to ${rowLabel(askRow)}.${other ? ` ${quotedName(other.name)} already targets this item. The two changes can override each other.` : ''}`}
          confirmLabel="Change target"
          onCancel={() => setAskRow(null)}
          onConfirm={() => {
            switchRow(askRow);
            setAskRow(null);
          }}
        />
      )}
      {askTarget && (
        <ConfirmDialog
          title={`Change this to ${tweakTargetInfo(askTarget).areaLabel.toLowerCase()}?`}
          message={clearedSentence(contents, `the ${info.areaLabel.toLowerCase()} ${defines ? '' : tweakRowName(component.area, component.row.existing)}`.trim())}
          confirmLabel="Change area"
          onCancel={() => setAskTarget(null)}
          onConfirm={() => {
            const t = askTarget;
            setAskTarget(null);
            switchTarget(t);
          }}
        />
      )}
    </>
  );
}

/** Each pick over several columns, by the key of its box, for every area that has one. */
const SET_HOOKS: Record<string, Hook> = Object.fromEntries(
  [...new Set(TWEAK_TARGETS.flatMap((t) => (t.target === 'defines' ? [] : (tweakTargetInfo(t.target).columnSets ?? []).map((x) => x.field))))].map((field) => [
    `tweak.set.${field}`,
    {
      render: (p: HookProps) => {
        const set = (tweakTargetInfo(tweakOf(p).area).columnSets ?? []).find((x) => x.field === field);
        return set ? <ColumnSetField component={tweakOf(p)} set={set} game={p.base} onChange={p.setCols} /> : null;
      },
    },
  ])
);

export const hooks: Record<string, Hook> = {
  'tweak.target': { render: (p) => <Target p={p} /> },
  // Rows of tables the change's area does not write (a hand edit, or rows of the area it pointed at before): not written,
  // listed with Remove where a problem's Go to lands (STRAY_LISTS_FIELD).
  'tweak.strayLists': {
    // Its key only while there are some, so the tab declares a control only when one is drawn.
    fields: (p) => (strayListTables(tweakOf(p), p.otherModLists).length > 0 ? [STRAY_LISTS_FIELD] : []),
    render: (p) => {
      const c = tweakOf(p);
      const tables = strayListTables(c, p.otherModLists);
      if (tables.length === 0) return null;
      const remove = (table: string) => {
        const lists = { ...(c.lists ?? {}) };
        delete lists[table];
        p.update({ lists } as Partial<TweakComponent>);
      };
      return (
        <Field label="Settings this change cannot hold" fieldKey={STRAY_LISTS_FIELD} hint={'Entries of lists this kind of change does not have. They are not written; remove them.\nA hand edit or another version of 5CAM left them.'}>
          <ul className="rj-list">
            {tables.map((table) => (
              <li key={table}>
                {childTableSpec(table)?.label ?? table} <RemoveButton what={`the entries of ${childTableSpec(table)?.label ?? table}`} onClick={(e) => removeKeepingFocus(e.currentTarget, () => remove(table))} />
              </li>
            ))}
          </ul>
        </Field>
      );
    },
  },
  'tweak.gameplay': { render: p => <GameplayRules key={p.component.id} component={tweakOf(p)} update={p.update as (patch: Partial<TweakComponent>) => void} /> },
  // A game world wonder's own picture: offered on a world wonder, or while one (or its corner) is set (core/wonderPicture.ts).
  'tweak.wonderPicture': { when: (p) => showsWonderPicture(p.component) },
  // What to know about the whole area first (TweakTargetInfo.note, placed by changeHooks).
  'tweak.areaNote': { render: (p) => <Intro more="about this kind of change">{areaNote(tweakOf(p))}</Intro> },
  'tweak.statsNote': { render: () => <p className="rj-note"><Terms>The game’s own description text is not changed by this; write a new description below if you want it to match.</Terms></p> },
  // A promotion's "Needs one of these first" is one list on Basics (shared with the promotion editor), not nine boxes.
  'tweak.prereqOr': {
    render: (p) => {
      const component = tweakOf(p);
      return (
        <PrereqOrList
          changes={component.columns}
          base={p.base}
          none={component.ext.noPrereqOr}
          onChange={(columns, none) => p.update({ columns, ext: { ...component.ext, noPrereqOr: none || undefined } } as Partial<TweakComponent>)}
          source={`the game’s ${tweakRowName(component.area, component.row.existing)}`}
          exceptType={component.row.existing}
        />
      );
    },
  },
  ...SET_HOOKS,
  // A rule the game sets after loading: the rows it may point at are its table's, the game's
  // and this mod's new ones (a new difficulty level), so the box's choices depend on the rule picked.
  'postDefine.key': {
    useBox: (p) => {
      const change = tweakOf(p);
      const name = change.row.existing;
      const edits = useRuleEdits(change);
      const owner = edits.defaults.get(name) ?? change;
      const choices = useDefaultChoices(name, typeof p.base?.Key === 'string' ? p.base.Key : undefined);
      return {
        ...choices,
        value: owner.columns,
        onChange: (next: TweakComponent['columns']) => edits.setDefault(name, String(next.Key ?? '')),
        hint: owner.id === change.id ? undefined : `Editing this value updates ${quotedName(owner.name)}.`,
      };
    },
  },
  'tweak.rules': {
    // The rules it sets, wherever their boxes are (a rule found by "Find a rule", one of "Any other rule").
    fields: (p) => [...new Set([...COMMON_DEFINES.map((d) => d.name), ...Object.keys(tweakOf(p).columns)])],
    render: (p) => {
      const component = tweakOf(p);
      return (
        <>
          {Object.keys(component.columns).length === 0 && <p className="rj-note"><Terms>This change does nothing yet: set a value below.</Terms></p>}
          <RuleBrowser change={component} key={component.id} />
        </>
      );
    },
  },
};
