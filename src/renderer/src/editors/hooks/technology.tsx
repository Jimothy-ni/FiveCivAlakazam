/**
 * A new technology's hooks (its layout is data, src/core/schema/editorLayout.ts): the technology grid
 * (its era, which moves the square and cost the app chose; its cost with "Use <era> cost"; its square), "Leads to",
 * "Unlocked by this technology", "Units can cross water", its discovery speech, and the AI's wishes.
 */

import { useState } from 'react';
import { useFocusAfterRemove } from '../shared/fieldEditors';
import type { TechnologyComponent } from '../../../../core/types';
import { isNew, kindOf } from '../../../../core/types';
import { columnBoxLimits, wordsOf } from '../../../../core/schema/tableFields';
import { techEra, techSquare } from '../../../../core/ownColumns';
import { componentTypeName } from '../../../../core/ids';
import { newTweak, techEraChange } from '../../../../core/factory';
import { COMPONENT_DEFS } from '../../../../core/registry';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { tweakTargetInfo } from '../../../../core/schema/tweaks';
import { eraTechSpan, freeTechSpot, speechOf, techLabel, techSpeech, WATER_CHOICES, WATER_COLUMNS, LAST_TREE_ROW } from '../../../../core/schema/tableFields/technologies';
import { existingItemChange } from '../../existingItemChange';
import { useAppState } from '../../state';
import { focusEditorHeading, useAnalysis } from '../../analysis';
import type { ItemView } from '../../../../core/itemView';
import { referencesTo } from '../../../../core/referenceList';
import { otherTechs, lastNeededColumn, takenTechSquares } from '../../../../core/techSquares';
import { WORDS } from '../../../../core/vocabulary';
import { Field, NumberInput, RemoveButton, Select } from '../../ui';
import { BUILDING_OPTION_GROUPS, ERA_OPTIONS, UNIT_OPTION_GROUPS, UndrawnValue, useGoToField, useTypePrefix, type ExtraColumns } from '../shared';
import { removeKeepingFocus } from '../shared/columns';
import { UndoNote, useReplaced } from '../shared/choiceUndo';
import { childTableSpec } from '../../../../core/schema/childTables';
import { techPrereqs } from '../../../../core/schema/childTables/technologies';
import { ColumnAnchors, FlavourRows } from '../cloned/childFields';
import type { Hook, HookProps } from './index';
import { Terms } from '../../terms';

const L = (key: string) => fieldLabel('technology', key) ?? { label: key };
const TECH_GROUPS = tweakTargetInfo('technology').groups;

type Update = (patch: Partial<TechnologyComponent>) => void;

const COST_UNDO = Symbol('the era’s cost');
const MOVE_UNDO = Symbol('moved to a free spot');

/** "Leads to": game technologies that will now also need this one. */
function LeadsTo({ component, update }: { component: TechnologyComponent; update: Update }) {
  const focus = useFocusAfterRemove('.change-row > button[aria-label^="Remove"]');
  const list = component.ext.leadsTo ?? [];
  const set = (next: string[]) => update({ ext: { ...component.ext, leadsTo: next.length ? next : undefined } });
  const groups = TECH_GROUPS.map((g) => ({ ...g, options: g.options.filter((o) => !list.includes(o.value) && !techPrereqs(component).includes(o.value)) }));
  return (
    <Field compound label={L('ext.leadsTo').label} fieldKey="ext.leadsTo" hint={L('ext.leadsTo').hint}>
      <div className="change-list" ref={focus.ref}>
        {list.map((type, i) => (
          <div key={type} className="change-row">
            <span>{techLabel(type)}</span>
            <RemoveButton what={techLabel(type)} onClick={() => { set(list.filter((_, j) => j !== i)); focus.after(i); }} />
          </div>
        ))}
        <Select value="" label="Add a technology" allowEmpty="Add a technology" groups={groups} onChange={(t) => t && set([...list, t])} />
      </div>
    </Field>
  );
}

/** A column of its fresh row as a number (its cost and square are always set on a new one), or null when it holds none. */
const numberOf = (v: unknown) => (typeof v === 'number' ? v : null);

/** Cost box (its Cost column, format 9), with "Use <era> cost" when the cost is outside the era's base range. */
function Cost({ component, cols, setCols }: { component: TechnologyComponent; cols: ExtraColumns; setCols: (v: ExtraColumns) => void }) {
  const span = eraTechSpan(techEra(component));
  const cost = numberOf(cols.Cost);
  const outside = span && cost !== null && (cost < span.minCost || cost > span.maxCost);
  const words = wordsOf('Technologies', 'Cost');
  const replaced = useReplaced(COST_UNDO, { Cost: cols.Cost! });
  return (
    <Field label={words.label} fieldKey="Cost" hint={words.hint}>
      <NumberInput value={cost} integer {...columnBoxLimits('Technologies', 'Cost')} onChange={(v) => setCols({ ...cols, Cost: v ?? 1 })} />
      <UndrawnValue column="Cost" label={words.label} value={cols} onChange={setCols} drawn={(v) => typeof v === 'number'} />
      {outside && (
        <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => removeKeepingFocus(e.currentTarget, () => {
          replaced.replace({ Cost: span.midCost }, `The cost was ${cost}.`);
          setCols({ ...cols, Cost: span.midCost });
        })}>
          Use {span.label} cost ({span.midCost})
        </button>
      )}
      <UndoNote said={replaced.said} button="Undo: put back the cost" onUndo={(button) => removeKeepingFocus(button, () => setCols({ ...cols, ...replaced.back() }))} />
    </Field>
  );
}

/**
 * Column and row (its GridX and GridY columns, format 9; the tree's own boxes, which keep to the tree's columns and
 * rows), with what holds that square now and a way to a free one.
 */
function Position({ component, cols, setCols, view }: { component: TechnologyComponent; cols: ExtraColumns; setCols: (v: ExtraColumns) => void; view: ItemView }) {
  const { gridX, gridY } = techSquare(component);
  const goTo = useGoToField();
  // Every other technology where this mod leaves it: a game one it moved holds its new square, not its old one.
  const holder = otherTechs(view).find((t) => t.x === gridX && t.y === gridY);
  const takenBy = holder && (holder.own ? `${holder.by?.name.trim() || 'Unnamed'} (this mod)` : holder.name);
  // A column the tree's lines cannot reach (a warning on the column box) is not "free", even with nothing on the square.
  const { issues } = useAnalysis();
  const columnProblem = issues.some((i) => i.componentId === component.id && i.field === 'GridX');
  const moved = useReplaced(MOVE_UNDO, { GridX: cols.GridX!, GridY: cols.GridY! }, true);
  const move = () => {
    const spot = freeTechSpot(techEra(component), takenTechSquares(view), lastNeededColumn(view));
    moved.replace({ GridX: spot.gridX, GridY: spot.gridY }, `It was at column ${gridX}, row ${gridY}.`);
    setCols({ ...cols, GridX: spot.gridX, GridY: spot.gridY });
    goTo('GridX');
  };
  const x = wordsOf('Technologies', 'GridX');
  const y = wordsOf('Technologies', 'GridY');
  return (
    <>
      <h3>Position in the tree</h3>
      <div className="field-row rj-form-grid rj-auto">
        <Field label={x.label} fieldKey="GridX" hint={x.hint}>
          <NumberInput value={numberOf(cols.GridX)} integer min={0} max={30} onChange={(v) => setCols({ ...cols, GridX: v ?? 0 })} />
          <UndrawnValue column="GridX" label={x.label} value={cols} onChange={setCols} drawn={(v) => typeof v === 'number'} />
        </Field>
        <Field label={y.label} fieldKey="GridY" hint={y.hint}>
          <NumberInput value={numberOf(cols.GridY)} integer min={0} max={LAST_TREE_ROW} onChange={(v) => setCols({ ...cols, GridY: v ?? 0 })} />
          <UndrawnValue column="GridY" label={y.label} value={cols} onChange={setCols} drawn={(v) => typeof v === 'number'} />
        </Field>
      </div>
      <p className="rj-note" role="status">
        {takenBy
          ? `Taken by ${takenBy}: one would hide the other. `
          : columnProblem
            ? 'Nothing else is on this square, but this column does not fit what it requires and leads to: see the warning at the top.'
            : 'This spot is free.'}
        {takenBy && (
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={move}>
            Move to a free spot
          </button>
        )}
      </p>
      <UndoNote
        said={moved.said}
        button="Undo: put back its place"
        onUndo={() => {
          setCols({ ...cols, ...moved.back() });
          goTo('GridX');
        }}
      />
    </>
  );
}

/** Boxes that name a technology without needing it: what it makes obsolete, and who starts with it. */
const NOT_UNLOCKED: ReadonlySet<string> = new Set(['ObsoleteTech', 'TechObsolete', 'Civilization_FreeTechs', 'HandicapInfo_FreeTechs', 'HandicapInfo_AIFreeTechs']);

const TWEAK_KINDS = [
  { value: 'unit', label: 'A unit', groups: UNIT_OPTION_GROUPS },
  { value: 'building', label: 'A building or wonder', groups: BUILDING_OPTION_GROUPS },
] as const;

/** "Unlocked by this technology": this mod's items that need it, and a way to make a game item need it. */
function UnlockedBy({ component }: { component: TechnologyComponent }) {
  const { state, dispatch } = useAppState();
  const prefix = useTypePrefix();
  const type = componentTypeName('technology', component, prefix);
  // Every box of this mod's items and changes that names it, as Delete finds them, by item.
  const refs = state.project ? referencesTo(state.project, component, (path) => !path.some((p) => NOT_UNLOCKED.has(p))) : [];
  const users = (state.project?.components ?? []).filter((c) => refs.some((r) => r.componentId === c.id));
  const [kind, setKind] = useState<'unit' | 'building'>('unit');
  const [target, setTarget] = useState('');
  const groups = TWEAK_KINDS.find((k) => k.value === kind)!.groups;
  const targetLabel = groups.flatMap((g) => g.options).find((o) => o.value === target)?.label ?? target;
  const make = () => {
    if (!target || !state.project) return;
    // This page goes with the button: focus goes to the opened change's heading.
    focusEditorHeading();
    const owner = existingItemChange(state.project.components, kind, target, { column: 'PrereqTech' });
    if (owner) {
      dispatch({ type: 'updateComponent', id: owner.id, patch: { columns: { ...owner.columns, PrereqTech: type } } });
      dispatch({ type: 'select', selection: owner.id });
      return;
    }
    const tweak = newTweak(`${targetLabel} needs ${component.name.trim() || 'this technology'}`);
    tweak.area = kind;
    tweak.row = { existing: target };
    tweak.columns = { PrereqTech: type };
    dispatch({ type: 'addComponent', component: tweak });
  };
  return (
    <>
      <Field compound label={L('unlockedBy').label} fieldKey="unlockedBy" hint={L('unlockedBy').hint}>
        {users.length === 0 ? (
          <p className="rj-note"><Terms>Nothing in this mod needs it yet. Pick it as “Unlocked by technology” on a unit or building of this mod, or make a game item need it below.</Terms></p>
        ) : (
          <ul className="fc-keeps-list">
            {users.map((u) => (
              <li key={u.id}>
                {COMPONENT_DEFS[kindOf(u)].label}: {u.name.trim() || 'Unnamed'} ({refs.filter((r) => r.componentId === u.id).map((r) => r.where).join(', ')}){' '}
                <button type="button" className="rj-text-btn" onClick={() => {
                  dispatch({ type: 'select', selection: u.id });
                  focusEditorHeading();
                }}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        )}
      </Field>
      <Field compound label={L('makeNeed').label} fieldKey="makeNeed" hint={L('makeNeed').hint}>
        <div className="field-row rj-form-grid rj-auto">
          <Field label="Kind of item"><Select value={kind} label="Kind of item" options={TWEAK_KINDS.map((k) => ({ value: k.value, label: k.label }))} onChange={(v) => { setKind(v as 'unit' | 'building'); setTarget(''); }} /></Field>
          <Field label="Item"><Select value={target} label="Item" allowEmpty="Choose one…" groups={groups} onChange={setTarget} /></Field>
        </div>
        <button type="button" className="rj-btn rj-secondary" disabled={!target} onClick={make}>
            Make it need this technology
          </button>
      </Field>
    </>
  );
}

/** "Units can cross water": one choice over AllowsEmbarking and EmbarkedAllWaterPassage. */
function CrossWater({ cols, setCols }: { cols: Record<string, string | number | boolean | null>; setCols: (v: Record<string, string | number | boolean | null>) => void }) {
  const on = (c: string) => cols[c] === 1 || cols[c] === '1' || cols[c] === true;
  const value = on('EmbarkedAllWaterPassage') ? 'ocean' : on('AllowsEmbarking') ? 'coast' : '';
  const choose = (v: string) => {
    const next = { ...cols };
    for (const c of WATER_COLUMNS) delete next[c];
    Object.assign(next, WATER_CHOICES.find((w) => w.value === v)?.columns ?? {});
    setCols(next);
  };
  return (
    <Field label={L('crossWater').label} fieldKey="AllowsEmbarking" hint={L('crossWater').hint}>
      <ColumnAnchors columns={['EmbarkedAllWaterPassage']}>
        <Select value={value} allowEmpty={WORDS.noBase} options={WATER_CHOICES.map((w) => ({ value: w.value, label: w.label }))} onChange={choose} />
      </ColumnAnchors>
    </Field>
  );
}

/** "Discovery speech": the narration of a game technology, written as its two sound columns. */
function Speech({ cols, setCols }: { cols: Record<string, string | number | boolean | null>; setCols: (v: Record<string, string | number | boolean | null>) => void }) {
  const chosen = speechOf(cols.AudioIntro) ?? '';
  const raw = typeof cols.AudioIntro === 'string' && !chosen ? cols.AudioIntro : '';
  const choose = (type: string) => {
    const next = { ...cols };
    delete next.AudioIntro;
    delete next.AudioIntroHeader;
    if (type) Object.assign(next, techSpeech(type));
    setCols(next);
  };
  return (
    <Field label={L('AudioIntro').label} fieldKey="AudioIntro" hint={L('AudioIntro').hint}>
      <ColumnAnchors columns={['AudioIntroHeader']}>
        <Select value={chosen} allowEmpty="Silent" groups={TECH_GROUPS} onChange={choose} />
      </ColumnAnchors>
      {raw && <p className="rj-note"><Terms>The project file sets the sound {raw}; choosing here replaces it.</Terms></p>}
    </Field>
  );
}

/** Its era: the Era column of its row; an era change moves the square, cost and requirement the app chose with it (techEraChange); ones the user set stay. */
function EraPick({ component, update, view }: { component: TechnologyComponent; update: Update; view: ItemView }) {
  const { state } = useAppState();
  const prefix = useTypePrefix();
  const customEras = state.project!.components.filter((c) => isNew(c, 'era'));
  const eraOptions = [...ERA_OPTIONS, ...customEras.map((e) => ({ value: componentTypeName('era', e, prefix), label: `${e.name.trim() || 'Unnamed'} (this mod)` }))];
  return (
    <Field label={wordsOf('Technologies', 'Era').label} fieldKey="Era" hint={wordsOf('Technologies', 'Era').hint}>
      <Select
        value={techEra(component)}
        onChange={(era) => update(techEraChange(component, era, takenTechSquares(view)))}
        options={[...(techEra(component) && !eraOptions.some((o) => o.value === techEra(component)) ? [{ value: techEra(component), label: techEra(component) }] : []), ...eraOptions]}
      />
    </Field>
  );
}

const techOf = (p: HookProps) => p.component as TechnologyComponent;
const updateOf = (p: HookProps) => p.update as Update;

export const hooks: Record<string, Hook> = {
  'technology.era': { render: (p) => <EraPick component={techOf(p)} update={updateOf(p)} view={p.view} /> },
  'technology.leadsTo': { render: (p) => <LeadsTo component={techOf(p)} update={updateOf(p)} /> },
  'technology.cost': { render: (p) => <Cost component={techOf(p)} cols={p.cols} setCols={p.setCols} /> },
  'technology.square': { render: (p) => <Position component={techOf(p)} cols={p.cols} setCols={p.setCols} view={p.view} /> },
  'technology.unlockedBy': { render: (p) => <UnlockedBy component={techOf(p)} /> },
  'technology.crossWater': { render: (p) => <CrossWater cols={p.cols ?? {}} setCols={p.setCols} /> },
  'technology.speech': { render: (p) => <Speech cols={p.cols ?? {}} setCols={p.setCols} /> },
  'technology.aiNote': {
    render: (p) =>
      (techOf(p).lists?.Technology_Flavors?.added?.length ?? 0) > 0 ? null : <p className="rj-note"><Terms>Computer players use “{WORDS.aiWants}” to decide what to research; with none they may ignore this technology.</Terms></p>,
  },
  'technology.flavours': {
    list: (p) => () => <FlavourRows component={p.component} table="Technology_Flavors" onChildRows={p.setChildRows} things="technologies" hint={childTableSpec('Technology_Flavors')?.hint ?? ''} />,
  },
};
