/**
 * A new improvement's hooks (its layout is data, src/core/schema/editorLayout.ts): "Use <base>'s
 * terrains, features, resources and yields", who can build it, its technology, its terrains beside "Also on hills"
 * (which also writes the hills row), its resources and their yields (rows of the resources' lists), its build action
 * (how it is built, its builders, build time and gold: columns of its Builds row and other units' lists), and "Whose
 * land" (one choice over four Yes/No columns).
 */

import { UndoNote, useChoiceUndo } from '../shared/choiceUndo';
import { putBack as partsPutBack, stillAsLeft, beforeFirst } from '../shared/undoing';
import { useFocusAfterRemove } from '../shared/fieldEditors';
import { removeKeepingFocus } from '../shared/columns';
import { keepingOtherColumns } from '../../../../core/schema/childTables/present';
import { childTableSpec } from '../../../../core/schema/childTables';
import { useState } from 'react';
import type { ChildRow, ChildRowsEdit, ImprovementBuildStyle, ImprovementComponent, YieldKey } from '../../../../core/types';
import { columnBoxLimits, wordsOf } from '../../../../core/schema/tableFields';
import { DB_IMPROVEMENTS } from '../../../../core/schema/civ5db.generated';
import { TERRAIN_TYPES, WATER_TERRAINS, YIELD_TYPES } from '../../../../core/schema/civ5data';
import { andList, possessive } from '../../../../core/format';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import {
  autoBuildStyle,
  improvementBuildStyle,
  improvementList,
  improvementPrefill,
  isWaterImprovement,
  whoseLandColumns,
  whoseLandOf,
  WHOSE_LAND_COLUMNS,
  WHOSE_LAND_OPTIONS,
  type WhoseLand,
} from '../../../../core/schema/improvementData';
import { WORDS } from '../../../../core/vocabulary';
import { KEYS } from '../../../../core/schema/uiActions';
import { BUILD_KEYS_FIELD, KEY_COLUMN_NAMES, SLOT_COLUMNS } from '../../../../core/schema/tableFields/keyWords';
import { baseBuildOf } from '../../../../core/keyboardShortcuts';
import { baseRow } from '../../../../core/schema/baseRows';
import { useAppState } from '../../state';
import { Checkbox, ChoiceCard, ConfirmDialog, Field, NumberInput, Select } from '../../ui';
import { AvailabilityPicker, FEATURE_OPTION_GROUPS, IMPROVEMENT_CLONE_OPTION_GROUPS, KeyedYieldsEditor, PlacedLists, keepPlaceholder, setColumn, TERRAIN_OPTION_GROUPS, TypeListEditor, UndrawnValue, useProjectResourceOptions, useProjectUnitOptions, useTechOptions, useTypePrefix, withChildEdit } from '../shared';
import type { ExtraColumns } from '../shared';
import { PARTS } from '../../../../core/schema/listPlacement';

import type { BasedOnChoices, Hook, HookProps } from './index';
import { Terms } from '../../terms';

/** A box's words by its key (fieldLabels.ts). */
const L = (key: string) => fieldLabel('improvement', key) ?? { label: key };

const HILLS_CHOICES = [
  { value: '1', label: 'Yes' },
  { value: '0', label: 'No' },
];

const BUILD_UNDO = Symbol('build style');
const PREFILL_UNDO = Symbol('its base’s lists');
/** The lists "Use <base>'s terrains, features, resources and yields" replaces (its resources are `ext.resourceTypes`). */
const PREFILL_LISTS = ['Improvement_ValidTerrains', 'Improvement_ValidFeatures', 'Improvement_Yields'];
type PrefillParts = Record<string, unknown>;
/** Everything that button writes, a part each, so what was set in one since is told from the rest. */
const prefillParts = (c: Pick<ImprovementComponent, 'lists' | 'columns' | 'ext'>): PrefillParts => ({
  ...Object.fromEntries(PREFILL_LISTS.map((t) => [t, c.lists?.[t]])),
  resourceTypes: c.ext.resourceTypes ?? [],
  HillsMakesValid: c.columns.HillsMakesValid,
});
/** The two build styles as choice cards (worded from the data, not from what the game then does). */
const BUILD_STYLES: { value: ImprovementBuildStyle; label: string; hint: string }[] = [
  { value: 'worker', label: 'A worker spends turns on it', hint: 'As the Farm. Set the number of turns below.' },
  {
    value: 'instant',
    label: 'Built the way the Academy is built',
    hint: 'As every Great Person and Work Boat improvement in the game: no build time. Choose this for a Great Person or a boat.',
  },
];

/** Moves the focus to the card of a style, from a button beside the cards that goes when pressed. */
const focusStyle = (button: Element, style: ImprovementBuildStyle) =>
  button.closest('.rj-field')?.querySelectorAll<HTMLInputElement>('input[type=radio]')[BUILD_STYLES.findIndex((o) => o.value === style)]?.focus();

/** Whether it may be built on hills: its HillsMakesValid column (format 9), '1', '0' or '' (keeps its base's). */
function hillsChoice(c: ImprovementComponent): string {
  const col = c.columns.HillsMakesValid;
  if (col === 1 || col === '1' || col === true) return '1';
  if (col === 0 || col === '0' || col === false) return '0';
  return '';
}

const sameList = (a: readonly string[] | undefined, b: readonly string[]) => (a ?? []).length === b.length && b.every((x) => (a ?? []).includes(x));
const sameYields = (a: Partial<Record<YieldKey, number>> | undefined, b: Partial<Record<YieldKey, number>>) => {
  const own = Object.entries(a ?? {}).filter(([, v]) => v !== undefined && v !== 0);
  return own.length === Object.keys(b).length && own.every(([k, v]) => b[k as YieldKey] === v);
};
/** Its tile yields, as the boxes hold them (a list since format 8). */
const ownYields = (c: ImprovementComponent): Partial<Record<YieldKey, number>> =>
  Object.fromEntries((c.lists?.Improvement_Yields?.added ?? []).map((r) => [String(r.YieldType), Number(r.Yield)]));

const improvementOf = (p: HookProps) => p.component as ImprovementComponent;
type Update = (patch: Partial<ImprovementComponent>) => void;
const updateOf = (p: HookProps) => p.update as Update;

/**
 * "Use <base>'s terrains, features, resources and yields": offered whenever it would change something; when it
 * would replace lists the item already has, it first asks, naming them.
 */
function Prefill({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const update = updateOf(p);
  const { cols, baseName } = p;
  const prefill = improvementPrefill(component.row.new);
  const [askPrefill, setAskPrefill] = useState(false);
  // The game's resources and this mod's own, as its box names them.
  const resourceGroups = useProjectResourceOptions();
  const [undo, remember] = useChoiceUndo<{ was: PrefillParts; left: PrefillParts; words: Record<string, string> }>(PREFILL_UNDO);
  // Only what the button replaced, and of that only what has not been changed since.
  const undoable = undo ? stillAsLeft(undo.was, undo.left, prefillParts(component)) : [];
  /** The words of an earlier press for what it replaced and nobody changed since: those are what comes back. */
  const undoneWords = () => Object.fromEntries(Object.entries(undo?.words ?? {}).filter(([part]) => undoable.includes(part)));
  const undoWords = undo ? Object.entries(undo.words).filter(([part]) => undoable.includes(part)).map(([, words]) => words) : [];
  const putBack = () => {
    if (!undo) return;
    const parts = partsPutBack(undo.was, undo.left, prefillParts(component));
    const lists = { ...component.lists };
    for (const table of PREFILL_LISTS) {
      const edit = parts[table] as ChildRowsEdit | undefined;
      if (edit) lists[table] = edit;
      else delete lists[table];
    }
    const hills = parts.HillsMakesValid as ImprovementComponent['columns'][string] | undefined;
    const columns = { ...cols };
    if (hills === undefined) delete columns.HillsMakesValid;
    else columns.HillsMakesValid = hills;
    remember(null);
    update({ lists, columns, ext: { ...component.ext, resourceTypes: parts.resourceTypes as string[] } });
  };
  const focus = useFocusAfterRemove('button');
  const prefillDiffers =
    !!prefill &&
    (prefill.terrains.length + prefill.features.length + prefill.resources.length + Object.keys(prefill.yields).length > 0 || prefill.onHills) &&
    !(
      sameList(improvementList(component, 'Improvement_ValidTerrains'), prefill.terrains) &&
      sameList(improvementList(component, 'Improvement_ValidFeatures'), prefill.features) &&
      sameList(component.ext.resourceTypes, prefill.resources) &&
      sameYields(ownYields(component), prefill.yields) &&
      (!prefill.onHills || hillsChoice(component) !== '0')
    );
  // What it would replace, by part, in words: "its terrains (Tundra, Snow) and yields (+4 Gold)".
  const replacedParts = (): Record<string, string> => {
    if (!prefill) return {};
    const named = (what: string, values: string[], groups: { options: { value: string; label: string }[] }[]) =>
      `${what} (${values.map((v) => groups.flatMap((g) => g.options).find((o) => o.value === v)?.label ?? v).join(', ')})`;
    const out: Record<string, string> = {};
    const terrains = improvementList(component, 'Improvement_ValidTerrains');
    if (terrains.length && !sameList(terrains, prefill.terrains)) out.Improvement_ValidTerrains = named('terrains', terrains, TERRAIN_OPTION_GROUPS);
    const features = improvementList(component, 'Improvement_ValidFeatures');
    if (features.length && !sameList(features, prefill.features)) out.Improvement_ValidFeatures = named('features', features, FEATURE_OPTION_GROUPS);
    const resources = component.ext.resourceTypes ?? [];
    if (resources.length && !sameList(resources, prefill.resources)) out.resourceTypes = named('resources', resources, resourceGroups);
    const yields = Object.entries(ownYields(component)).filter(([, n]) => n !== undefined);
    if (yields.length && !sameYields(ownYields(component), prefill.yields))
      out.Improvement_Yields = `yields (${yields.map(([y, n]) => `${Number(n) >= 0 ? '+' : ''}${n} ${YIELD_TYPES.find((t) => t.type === y)?.label ?? y}`).join(', ')})`;
    if (prefill.onHills && hillsChoice(component) === '0') out.HillsMakesValid = `“${wordsOf('Improvements', 'HillsMakesValid').label}” choice (No)`;
    return out;
  };
  const replaced = () => Object.values(replacedParts());
  const offerPrefill = () => (replaced().length > 0 ? setAskPrefill(true) : applyPrefill());
  const applyPrefill = () => {
    setAskPrefill(false);
    if (!prefill) return;
    // Its own lists replaced by the base's (as added rows: an improvement keeps none of its base's lists).
    // Another mod's settings on a row that stays are kept.
    const rows = (table: string, next: ChildRow[]) => (next.length ? { added: keepingOtherColumns(childTableSpec(table)!, component.lists?.[table]?.added, next) } : undefined);
    const list = (table: string, column: string, values: readonly string[]) => rows(table, values.map((v) => ({ [column]: v })));
    const yieldRows = Object.entries(prefill.yields).map(([y, n]) => ({ YieldType: y, Yield: Number(n) }));
    let childRows = withChildEdit(component.lists, 'Improvement_ValidTerrains', list('Improvement_ValidTerrains', 'TerrainType', prefill.terrains));
    childRows = withChildEdit(childRows, 'Improvement_ValidFeatures', list('Improvement_ValidFeatures', 'FeatureType', prefill.features));
    childRows = withChildEdit(childRows, 'Improvement_Yields', rows('Improvement_Yields', yieldRows));
    const next = { lists: childRows, ext: { ...component.ext, resourceTypes: prefill.resources }, columns: prefill.onHills ? setColumn(cols, 'HillsMakesValid', 1) : component.columns };
    if (replaced().length > 0) remember({ was: beforeFirst(undo, prefillParts(component)), left: prefillParts(next), words: { ...replacedParts(), ...undoneWords() } });
    update(next);
    // The button goes with its notice: focus goes to Undo, or stays in the tab.
    focus.after(0);
  };
  return (
    <div className="fc-through" ref={focus.ref}>
      {prefill && prefillDiffers && (
        <div className="rj-notice" data-field="prefill">
          {/* A note, not a live region: it is on the page from the start, with nothing to announce. */}
          <div className="rj-words" role="note">
            <strong>{baseName || 'The improvement it is based on'} has its own lists.</strong> Its terrains, features, resources and yields are not taken by
            themselves; use them as a start, then change them.
            {prefill.onHills ? ' It also goes on hills, which sets “Also on hills”.' : ''}
          </div>
          <div className="rj-actions">
            <button type="button" className="rj-btn" onClick={offerPrefill}>
              Use {baseName ? possessive(baseName) : 'its base’s'} terrains, features, resources and yields
            </button>
          </div>
        </div>
      )}
      <UndoNote
        said={undoWords.length ? `Replaced its ${andList(undoWords)}.` : undefined}
        button="Undo: put back its own lists"
        onUndo={() => {
          document.getElementById('editor-heading')?.focus();
          putBack();
        }}
      />
      {askPrefill && prefill && (
        <ConfirmDialog
          title={`Replace its lists with ${possessive(baseName || 'the base')}?`}
          message={`This replaces its ${andList(replaced())} with those of ${baseName || 'the improvement it is based on'}.`}
          confirmLabel="Replace lists"
          onConfirm={applyPrefill}
          onCancel={() => setAskPrefill(false)}
        />
      )}
    </div>
  );
}

/** Its terrains (the placement's list), what sea and land terrains together mean, and "Also on hills" beside them. */
function Terrains({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const { cols, setCols, base } = p;
  const setHills = (v: string) => setCols(setColumn(cols, 'HillsMakesValid', v === '' ? null : Number(v)));
  // Sea and land terrains together: shown here, under the list, and by the generator's warning.
  const terrains = improvementList(component, 'Improvement_ValidTerrains');
  const water = isWaterImprovement(component);
  const mixed = water && terrains.some((t) => !WATER_TERRAINS.has(t));
  const noBoat = water && !(component.ext.builderUnits ?? []).includes('UNIT_WORKBOAT');
  const terrainLabel = (t: string) => TERRAIN_TYPES.find((x) => x.type === t)?.label ?? t;
  return (
    <div className="field-row rj-form-grid rj-auto">
      <div>
        <PlacedLists component={component} area="improvement" mode="new" tab="basics" part={PARTS.terrains} onChildRows={p.setChildRows} />
        {mixed && (
          <div className="rj-notice rj-warn" role="note">
            <p className="rj-words">
              Coast and Ocean make it a sea improvement, built from a boat, so{' '}
              {terrains
                .filter((t) => !WATER_TERRAINS.has(t))
                .map(terrainLabel)
                .join(', ')}{' '}
              would not be used. Keep only sea terrains or only land ones; make a second improvement for the other.
            </p>
          </div>
        )}
        {water && !mixed && noBoat && <p className="rj-note"><Terms>A sea improvement is built from a boat: add the Work Boat under How it is built.</Terms></p>}
      </div>
      {/* "Also on hills": its HillsMakesValid column (format 9), which also writes the hills terrain row. */}
      <Field label={wordsOf('Improvements', 'HillsMakesValid').label} fieldKey="HillsMakesValid" hint={wordsOf('Improvements', 'HillsMakesValid').hint}>
        <Select value={hillsChoice(component)} options={HILLS_CHOICES} allowEmpty={base ? WORDS.keep(Number(base.HillsMakesValid ?? 0) ? 'Yes' : 'No') : WORDS.keep()} onChange={setHills} />
        <UndrawnValue column="HillsMakesValid" label={wordsOf('Improvements', 'HillsMakesValid').label} value={cols} onChange={setCols} drawn={(v) => ['1', '0'].includes(String(Number(v)))} />
      </Field>
    </div>
  );
}

/** Its technology (its build's PrereqTech). */
function PrereqTech({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const techs = useTechOptions();
  return (
    <Field label={L('ext.prereqTech').label} fieldKey="ext.prereqTech" hint={L('ext.prereqTech').hint}>
      <Select value={component.ext.prereqTech ?? ''} onChange={(v) => updateOf(p)({ ext: { ...component.ext, prereqTech: v || null } })} options={techs} allowEmpty="From the start" />
    </Field>
  );
}

/** The resources it goes on (rows of the resources' Improvement_ResourceTypes lists). */
function Resources({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const resources = useProjectResourceOptions();
  return (
    <Field compound label={L('ext.resourceTypes').label} fieldKey="ext.resourceTypes" hint={L('ext.resourceTypes').hint}>
      <TypeListEditor value={component.ext.resourceTypes ?? []} onChange={(resourceTypes) => updateOf(p)({ ext: { ...component.ext, resourceTypes } })} groups={resources} addLabel="Add a resource…" />
    </Field>
  );
}

/** The yields it gives on each resource (rows of the resources' Improvement_ResourceType_Yields lists). */
function ResourceYields({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const resources = useProjectResourceOptions();
  return (
    <Field compound label={L('ext.resourceYields').label} fieldKey="ext.resourceYields" hint={L('ext.resourceYields').hint}>
      <KeyedYieldsEditor
        rows={(component.ext.resourceYields ?? []).map((r) => ({ key: r.resourceType, yieldType: r.yieldType, amount: r.amount }))}
        groups={resources}
        addLabel="Add a resource yield…"
        zero="nothing"
        onChange={(rows) => updateOf(p)({ ext: { ...component.ext, resourceYields: rows.map((r) => ({ resourceType: r.key, yieldType: r.yieldType, amount: r.amount })) } })}
      />
    </Field>
  );
}

/** How it is built: a worker's turns or at once (the Academy's way), chosen or decided from who builds it. */
function BuildStyle({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const update = updateOf(p);
  const { state } = useAppState();
  const prefix = useTypePrefix();
  const project = state.project ?? undefined;
  const water = isWaterImprovement(component);
  const style = improvementBuildStyle(component, project, prefix);
  const auto = autoBuildStyle(component.ext.builderUnits ?? [], project, prefix);
  const chosen = component.ext.buildStyle === 'worker' || component.ext.buildStyle === 'instant';
  // Instant has no build time, so choosing it clears the box; the note under the choices says so.
  const [undo, remember] = useChoiceUndo<{ time: number; chosen: boolean }>(BUILD_UNDO);
  // Offered while its build time is empty: one typed since is the newer choice.
  const clearedTime = undo && component.ext.buildTime == null ? undo.time / 100 : null;
  const chooseStyle = (s: ImprovementBuildStyle) => {
    if (s === 'instant') {
      if (component.ext.buildTime != null) remember({ time: component.ext.buildTime, chosen });
      update({ ext: { ...component.ext, buildStyle: s, buildTime: null } });
      return;
    }
    // Worker turns again: the build time it had comes back with them.
    remember(null);
    update({ ext: { ...component.ext, buildStyle: s, buildTime: component.ext.buildTime ?? undo?.time ?? null } });
  };
  return (
    <Field compound label={L('ext.buildStyle').label} fieldKey="ext.buildStyle">
      {water ? (
        <p className="rj-note"><Terms>It goes on Coast or Ocean, so it is built the way Fishing Boats are: from a boat, with no build time.</Terms></p>
      ) : (
        <>
          <div className="rj-choices">
            {BUILD_STYLES.map((o) => (
              <ChoiceCard key={o.value} group={`build-style-${component.id}`} label={o.label} hint={o.hint} checked={style === o.value} onChoose={() => chooseStyle(o.value)} />
            ))}
          </div>
          <p className="rj-note">
            <Terms>{chosen ? (
              <>
                Chosen by you.{' '}
                <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => {
                  focusStyle(e.currentTarget, auto);
                  if (auto === 'worker') remember(null);
                  update({ ext: { ...component.ext, buildStyle: null, ...(auto === 'worker' && undo ? { buildTime: component.ext.buildTime ?? undo.time } : {}) } });
                }}>
                  Decide from who builds it
                </button>{' '}
                (that would be “{BUILD_STYLES.find((o) => o.value === auto)!.label}”).
              </>
            ) : (
              <>Decided from who builds it: a Great Person or the Work Boat builds the Academy’s way; anyone else, such as the Worker or the Archaeologist, takes turns.</>
            )}</Terms>
          </p>
          {/* On the page from the start and filled on the change, so it is announced. */}
          <p className="rj-note" role="status">
            {clearedTime !== null ? `${style === 'instant' ? 'Built at once, so its' : 'Its'} build time (${clearedTime} ${clearedTime === 1 ? 'turn' : 'turns'}) was cleared.` : ''}
          </p>
          {undo && clearedTime !== null && (
            <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => {
              focusStyle(e.currentTarget, 'worker');
              update({ ext: { ...component.ext, buildTime: undo.time, buildStyle: undo.chosen || auto !== 'worker' ? 'worker' : null } });
              remember(null);
            }}>
              {style === 'instant' ? 'Undo: put back the worker turns' : 'Undo: put back the build time'}
            </button>
          )}
        </>
      )}
    </Field>
  );
}

/** Its builders (rows of other units' Unit_Builds lists). */
function Builders({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const units = useProjectUnitOptions();
  return (
    <Field compound label={L('ext.builderUnits').label} fieldKey="ext.builderUnits" hint={L('ext.builderUnits').hint}>
      <TypeListEditor value={component.ext.builderUnits ?? []} onChange={(builderUnits) => updateOf(p)({ ext: { ...component.ext, builderUnits } })} groups={units} addLabel="Add a builder unit…" />
    </Field>
  );
}

/** Its build time, in turns (the game keeps hundredths of a worker-turn), shown while it takes turns or holds one. */
function BuildTime({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const { state } = useAppState();
  const prefix = useTypePrefix();
  const style = improvementBuildStyle(component, state.project ?? undefined, prefix);
  if (!(style === 'worker' || component.ext.buildTime != null)) return null;
  return (
    // The game stores build time in hundredths of a worker-turn (the Farm's 700 is 7 turns);
    // the box takes turns, as its label says, and stores turns × 100.
    <Field label={L('ext.buildTime').label} fieldKey="ext.buildTime" hint={style === 'instant' ? 'Not used: it is built at once. Clear it.' : L('ext.buildTime').hint}>
      <NumberInput
        value={component.ext.buildTime === null ? null : component.ext.buildTime / 100}
        allowEmpty
        min={0.01}
        placeholder={`${WORDS.noBase} (7)`}
        onChange={(turns) => updateOf(p)({ ext: { ...component.ext, buildTime: turns === null ? null : Math.max(1, Math.round(turns * 100)) } })}
      />
    </Field>
  );
}

/** "Whose land": one choice over the four ownership columns (OutsideBorders, InAdjacentFriendly, OnlyCityStateTerritory, IgnoreOwnership). */
function WhoseLandChoice({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const { cols, setCols, base, baseName } = p;
  // Whose land: the component's columns over the base row's.
  const landValue = (col: string) => (cols?.[col] !== undefined ? cols[col] : base?.[col]);
  const land = whoseLandOf(landValue);
  const landSet = WHOSE_LAND_COLUMNS.some((c) => cols?.[c] !== undefined);
  const baseLand = base ? whoseLandOf((col) => base[col]) : undefined;
  const setLand = (v: WhoseLand | '') => {
    const next: ExtraColumns = { ...(cols ?? {}) };
    for (const c of WHOSE_LAND_COLUMNS) delete next[c];
    if (v) Object.assign(next, whoseLandColumns(v));
    setCols(next);
  };
  const landLabel = (v: WhoseLand | undefined) => WHOSE_LAND_OPTIONS.find((o) => o.value === v)?.label;
  return (
    <Field compound label={L('whoseLand').label} fieldKey="whoseLand" hint={L('whoseLand').hint}>
      {land === undefined && (
        <div className="rj-notice rj-warn" role="note">
          <p className="rj-words">It holds two of these rules at once; no improvement in the game has more than one. Choose one.</p>
        </div>
      )}
      <div className="rj-choices">
        {WHOSE_LAND_OPTIONS.map((o) => (
          // Each ownership column's card is where its problem's "Go to" lands.
          <ChoiceCard key={o.value} group={`whose-land-${component.id}`} fieldKey={o.value === 'own' ? undefined : o.value} label={o.label} hint={o.hint} checked={land === o.value} onChoose={() => setLand(o.value)} />
        ))}
      </div>
      {landSet ? (
        <p className="rj-note">
          <Terms><button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => removeKeepingFocus(e.currentTarget, () => setLand(''))}>
            {WORDS.keep(landLabel(baseLand))}
          </button>{' '}
          goes back to the rule of {baseName || 'the improvement it is based on'}.</Terms>
        </p>
      ) : (
        baseName && <p className="rj-note"><Terms>Kept from {baseName}.</Terms></p>
      )}
    </Field>
  );
}

export const basedOn: BasedOnChoices = { groups: IMPROVEMENT_CLONE_OPTION_GROUPS, labelOf: (v) => DB_IMPROVEMENTS.find((i) => i.type === v)?.label ?? '' };

/**
 * Its build action's keyboard keys: the same KEYS
 * picker, held keys and priorities a change to a game build gives (the words are Builds', ./tableFields/keyWords.ts),
 * and its place among the buttons, kept as the base improvement's build has it until set. Kept in `ext.buildKeys`.
 */
function BuildKeys({ p }: { p: HookProps }) {
  const component = improvementOf(p);
  const keys = component.ext.buildKeys ?? {};
  const set = (column: string, v: string | number | boolean | null) => {
    const next = { ...keys };
    if (v === null || v === '' || v === false) delete next[column];
    else next[column] = v;
    updateOf(p)({ ext: { ...component.ext, buildKeys: Object.keys(next).length ? next : undefined } });
  };
  const known = new Set(KEYS.map((k) => k.value));
  const slot = (i: 0 | 1) => {
    const c = SLOT_COLUMNS[i];
    const key = `${BUILD_KEYS_FIELD}.${c.key}`;
    const value = keys[c.key];
    return (
      <div key={i}>
        <Field label={L(key).label} fieldKey={key} hint={L(key).hint}>
          <Select value={typeof value === 'string' && known.has(value) ? value : ''} onChange={(v) => set(c.key, v)} options={[...KEYS]} allowEmpty="No key" />
          <UndrawnValue column={c.key} label={L(key).label} value={keys as ExtraColumns} onChange={(v) => set(c.key, v[c.key] ?? null)} drawn={(v) => typeof v === 'string' && known.has(v)} />
        </Field>
        <div className="field-row rj-form-grid rj-auto">
          {[c.shift, c.ctrl, c.alt].map((col) => {
            const k = `${BUILD_KEYS_FIELD}.${col}`;
            return (
              <Field key={col} label={L(k).label} fieldKey={k} hint={L(k).hint}>
                <Checkbox label="Yes" checked={keys[col] === true || Number(keys[col]) === 1} onChange={(on) => set(col, on ? 1 : null)} />
              </Field>
            );
          })}
          <Field label={L(`${BUILD_KEYS_FIELD}.${c.priority}`).label} fieldKey={`${BUILD_KEYS_FIELD}.${c.priority}`} hint={L(`${BUILD_KEYS_FIELD}.${c.priority}`).hint}>
            <NumberInput value={typeof keys[c.priority] === 'number' ? (keys[c.priority] as number) : null} allowEmpty integer {...columnBoxLimits('Builds', c.priority)} placeholder="0" onChange={(v) => set(c.priority, v)} />
          </Field>
        </div>
      </div>
    );
  };
  const order = `${BUILD_KEYS_FIELD}.OrderPriority`;
  // Kept as its base improvement's build has it (generate/improvement.ts borrows it).
  const baseBuild = baseBuildOf(component.row.new);
  const kept = baseBuild ? baseRow('Builds', baseBuild)?.OrderPriority : undefined;
  const baseOrder = typeof kept === 'number' ? kept : undefined;
  // Settings this app does not have (a hand edit, another version): shown, each with Remove, as validation names them.
  const strays = Object.keys(keys).filter((column) => !KEY_COLUMN_NAMES.includes(column) && column !== 'OrderPriority');
  return (
    <>
      <h3>Keyboard key</h3>
      {slot(0)}
      {slot(1)}
      {strays.length > 0 && (
        <Field label="Settings of how it is built that have no box here" fieldKey={BUILD_KEYS_FIELD}>
          {strays.map((column) => (
            <UndrawnValue key={column} column={column} label={column} value={keys as ExtraColumns} onChange={(v) => set(column, v[column] ?? null)} drawn={() => false} />
          ))}
        </Field>
      )}
      <Field label={L(order).label} fieldKey={order} hint={L(order).hint}>
        <NumberInput
          value={typeof keys.OrderPriority === 'number' ? keys.OrderPriority : null}
          allowEmpty
          integer
          placeholder={keepPlaceholder(baseOrder) ?? WORDS.keep()}
          onChange={(v) => set('OrderPriority', v)}
        />
      </Field>
    </>
  );
}

export const hooks: Record<string, Hook> = {
  'improvement.prefill': { render: (p) => <Prefill p={p} /> },
  'improvement.availability': {
    render: (p) => {
      const component = improvementOf(p);
      return (
        <AvailabilityPicker
          component={component}
          onChange={(mode, civ) => updateOf(p)({ ext: { ...component.ext, availability: mode === 'unique' ? { mode, civilizationComponentId: civ } : { mode: 'everyone' } } })}
        />
      );
    },
  },
  'improvement.prereqTech': { render: (p) => <PrereqTech p={p} /> },
  'improvement.terrains': { render: (p) => <Terrains p={p} /> },
  'improvement.resources': { render: (p) => <Resources p={p} /> },
  'improvement.resourceYields': { render: (p) => <ResourceYields p={p} /> },
  'improvement.pillage': { useBox: (p) => ({ placeholder: typeof p.base?.PillageGold === 'number' ? keepPlaceholder(p.base.PillageGold) : WORDS.keep() }) },
  'improvement.buildStyle': { render: (p) => <BuildStyle p={p} /> },
  'improvement.builders': { render: (p) => <Builders p={p} /> },
  'improvement.buildTime': { render: (p) => <BuildTime p={p} /> },
  'improvement.buildCost': {
    render: (p) => {
      const component = improvementOf(p);
      const update = updateOf(p);
      return (
        <div className="field-row rj-form-grid rj-auto">
          <Field label={L('ext.buildGoldCost').label} fieldKey="ext.buildGoldCost" hint={L('ext.buildGoldCost').hint}>
            <NumberInput value={component.ext.buildGoldCost ?? null} allowEmpty integer {...columnBoxLimits('Builds', 'Cost')} placeholder="0" onChange={(buildGoldCost) => update({ ext: { ...component.ext, buildGoldCost } })} />
          </Field>
          <Field label={L('ext.buildGoldPerImprovement').label} fieldKey="ext.buildGoldPerImprovement" hint={L('ext.buildGoldPerImprovement').hint}>
            <NumberInput
              value={component.ext.buildGoldPerImprovement ?? null}
              allowEmpty
              integer
              {...columnBoxLimits('Builds', 'CostIncreasePerImprovement')}
              placeholder="0"
              onChange={(buildGoldPerImprovement) => update({ ext: { ...component.ext, buildGoldPerImprovement } })}
            />
          </Field>
        </div>
      );
    },
  },
  // Only something built on water can be built by an embarked unit (CvUnit::canBuild checks it on water tiles only).
  'improvement.embarked': {
    render: (p) => {
      const component = improvementOf(p);
      if (!(isWaterImprovement(component) || component.ext.buildWhileEmbarked)) return null;
      return (
        <Field label={L('ext.buildWhileEmbarked').label} fieldKey="ext.buildWhileEmbarked" hint={L('ext.buildWhileEmbarked').hint}>
          <Checkbox label="Yes" checked={!!component.ext.buildWhileEmbarked} onChange={(on) => updateOf(p)({ ext: { ...component.ext, buildWhileEmbarked: on || undefined } })} />
        </Field>
      );
    },
  },
  'improvement.whoseLand': { render: (p) => <WhoseLandChoice p={p} /> },
  'improvement.buildKeys': {
    render: (p) => <BuildKeys p={p} />,
    // Its box of settings this app does not have, drawn only while one is held.
    fields: (p) => (Object.keys(improvementOf(p).ext.buildKeys ?? {}).some((c) => !KEY_COLUMN_NAMES.includes(c) && c !== 'OrderPriority') ? [BUILD_KEYS_FIELD] : []),
  },
};
