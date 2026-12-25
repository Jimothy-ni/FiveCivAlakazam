import { isWorldWonderEdit } from '../../../../core/wonderPicture';
import { exclusiveUnitWords } from '../../../../core/unitLimits';
import type { UnitTrainingLimit } from '../../../../core/types';
import { buildingLimitWords } from '../../../../core/buildingLimits';
import { conflictingReplacement, defaultUnitForBase } from '../../../../core/uniqueReplacement';
import { BUILDING_BY_TYPE, UNIT_BY_TYPE } from '../../../../core/schema/catalog';
import type { BuildingComponent, UnitComponent, ImprovementComponent, CivilizationComponent, YieldKey } from '../../../../core/types';
import { COMMON_PROMOTIONS, YIELD_TYPES } from '../../../../core/schema/civ5data';
import { DB_FLAVOR_RANGES } from '../../../../core/schema/civ5db.generated';
import { WORDS } from '../../../../core/vocabulary';
import { andList, possessive, quotedName } from '../../../../core/format';
import { useAppState } from '../../state';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Checkbox, choiceKeys, choiceMatches, Field, foldSearch, NumberInput, Select, RemoveButton, SEARCHABLE_THRESHOLD, TickGrid } from '../../ui';
import { useFlavorNames, useProjectPromotionOptions } from './widgets';
import type { OptionGroup } from '../../../../core/schema/catalog';
import { COMMON_PROMOTION_TYPES, OTHER_PROMOTIONS, YIELD_OPTIONS, remainingGroups } from './options';
import { isNew } from '../../../../core/types';
import { Terms } from '../../terms';

type Linkable = UnitComponent | BuildingComponent | ImprovementComponent;
export type AvailabilityMode = Linkable['ext']['availability']['mode'];
type Choice = { mode: AvailabilityMode; civId: string | null; limit: UnitTrainingLimit };

function consequence(item: Linkable, mode: AvailabilityMode, owner: string, limit: UnitTrainingLimit) {
  if (mode === 'exclusive') return exclusiveUnitWords(owner, limit);
  if (mode === 'unique') {
    if (item.area === 'improvement') return `Only ${owner} can build this improvement.`;
    const ordinary = item.area === 'unit'
      ? UNIT_BY_TYPE.get(defaultUnitForBase(item.row.new))
      : BUILDING_BY_TYPE.get(BUILDING_BY_TYPE.get(item.row.new)?.replaces ?? item.row.new);
    const replacement = ordinary ? `For ${owner}, it replaces ${ordinary.label}.` : `Choose what it is based on to see what it replaces for ${owner}.`;
    return item.area === 'building' ? `${replacement} ${buildingLimitWords(item.row.new, mode)}` : replacement;
  }
  return item.area === 'building' ? buildingLimitWords(item.row.new, mode) : 'Every player, as a new item alongside the one it is based on.';
}

/**
 * "Who can build it?". World wonder and National wonder are saved when chosen on an item everyone can build; any other
 * change is previewed with what it means, and saved by Apply.
 */
export function AvailabilityPicker({ component, onChange }: {
  component: Linkable;
  onChange: (mode: AvailabilityMode, civId: string | null, limit?: UnitTrainingLimit) => void;
}) {
  const { state } = useAppState();
  const project = state.project!;
  const civs = project.components.filter((c): c is CivilizationComponent => isNew(c, 'civilization'));
  const current = component.ext.availability;
  const owner = current.mode === 'unique' || current.mode === 'exclusive' ? current.civilizationComponentId : null;
  const [draft, setDraft] = useState<(Choice & { source: typeof current }) | null>(null);
  const pending = draft?.source === current ? draft : null;
  const mode = pending?.mode ?? current.mode;
  const civId = pending ? pending.civId : owner;
  const currentLimit = current.mode === 'exclusive' ? current.trainingLimit ?? 'one' : 'one';
  const limit = pending?.limit ?? currentLimit;
  const restricted = mode === 'unique' || mode === 'exclusive';
  const building = component.area === 'building';
  const nameOf = (id: string | null) => civs.find((c) => c.id === id)?.name || 'the selected civilization';
  const conflict = mode === 'unique' && component.area !== 'improvement' ? conflictingReplacement(project, component, civId) : undefined;
  const incompatibleMedia = pending && mode !== 'exclusive' && component.area === 'building' && (component.assets.wonderAudio || component.assets.wonderSplash)
    && !isWorldWonderEdit({ ...component, ext: { ...component.ext, availability: mode === 'unique' ? { mode, civilizationComponentId: civId } : { mode } } });
  const group = useRef<HTMLDivElement>(null);
  const finish = () => {
    setDraft(null);
    group.current?.querySelector<HTMLElement>('select, [role="combobox"]')?.focus();
  };
  const choose = (next: AvailabilityMode, id: string | null, nextLimit: UnitTrainingLimit = limit) => {
    if (next === current.mode && id === owner && (next !== 'exclusive' || nextLimit === currentLimit)) setDraft(null);
    else if (current.mode === 'everyone' && (next === 'national' || next === 'wonder')) onChange(next, id);
    else setDraft({ source: current, mode: next, civId: id, limit: nextLimit });
  };
  return (
    <div ref={group}>
      <div className="field-row rj-form-grid rj-auto">
        <Field label="Who can build it?" fieldKey={restricted ? undefined : 'ext.availability'} hint={consequence(component, mode, nameOf(civId), limit)}>
          <Select
            value={mode}
            onChange={(m) => choose(m as AvailabilityMode, m === 'unique' || m === 'exclusive' ? civId ?? owner ?? (civs.length === 1 ? civs[0]!.id : null) : null)}
            options={[
              { value: 'everyone', label: 'Everyone' },
              { value: 'unique', label: component.area === 'unit' ? 'One civilization (replaces a unit)' : 'One civilization' },
              ...(component.area === 'unit' ? [{ value: 'exclusive', label: 'Extra unit for one civilization' }] : []),
              ...(building ? [
                { value: 'wonder', label: 'World wonder' },
                { value: 'national', label: 'National wonder (one per civilization)' },
                { value: 'freeOnly', label: 'Nobody (only given free)' },
              ] : []),
            ]}
          />
        </Field>
        {restricted && (
          <Field label="Civilization" fieldKey="ext.availability" hint={civs.length === 0 ? 'Add a civilization to this mod first.' : undefined}>
            <Select value={civId ?? ''} onChange={(v) => choose(mode, v || null)}
              options={civs.map((c) => ({ value: c.id, label: c.name.trim() || 'Unnamed' }))} allowEmpty="Choose…" />
          </Field>
        )}
        {mode === 'exclusive' && (
          <Field label="Training limit" fieldKey="ext.availability.trainingLimit">
            <Select value={limit} onChange={(v) => choose(mode, civId, v === 'unlimited' ? 'unlimited' : 'one')}
              options={[{ value: 'one', label: 'One per player' }, { value: 'unlimited', label: 'Unlimited' }]} />
          </Field>
        )}
      </div>
      {pending && (
        <>
          <p className="rj-note" role="status">
            Current setting for {component.name || 'this item'}: {consequence(component, current.mode, nameOf(owner), currentLimit)}
            {incompatibleMedia && component.assets.wonderSplash && ' The picture stays attached but will not appear.'}
            {incompatibleMedia && component.assets.wonderAudio && ' The recording stays attached and blocks export until you remove it or make this a world wonder.'}
            {conflict && ` ${quotedName(conflict.name)} already replaces the same thing for ${nameOf(civId)}. Choose another civilization, or change what this one is based on.`}
          </p>
          <div className="rj-actions">
            <button type="button" className="rj-btn rj-secondary" disabled={!!conflict || (restricted && !civs.some((c) => c.id === civId))}
              onClick={() => { finish(); onChange(mode, civId, limit); }}>Apply change</button>
            <button type="button" className="rj-btn rj-quiet" onClick={finish}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}


/**
 * The measured range of a flavour table's base values, as a line for the
 * editor: "The game's units use 1 to 150; 8 is typical." Undefined for a table
 * the generated ranges do not cover.
 */
export function flavourRangeNote(table: string, things: string): string | undefined {
  const r = DB_FLAVOR_RANGES[table];
  return r ? `The game’s ${things} use ${r.min} to ${r.max}; ${r.median} is typical. Higher means computer players want it more.` : undefined;
}

/**
 * Edits an AI-flavour map (FLAVOR_* → weight) for a unit or building: each set
 * flavour shows as a numeric input (clearing it removes it), with a dropdown to
 * add any other flavour. `exclude` hides flavours shown elsewhere (e.g. a civ's
 * curated leader-flavour grid). A copied unit or building keeps its base's
 * flavours; `base` shows them as "Keep (N)" placeholders, and anything set here
 * overrides them. No upper limit: base values run to 150 (units) and 250
 * (buildings), so `typical` (see {@link flavourRangeNote}) says what is usual.
 */
export function FlavorsEditor({
  value,
  onChange,
  exclude,
  base,
  typical,
  fieldKeyOf,
  hintOf,
}: {
  /** A goal's own hint under its box (a leader's: what the game's own leaders use for it). */
  hintOf?: ((type: string) => string | undefined) | undefined;
  /** The key each goal's box is filed under, for "Go to" ('Leader_Flavors.FLAVOR_GOLD'). */
  fieldKeyOf?: ((type: string) => string) | undefined;
  value: Partial<Record<string, number>>;
  onChange: (v: Partial<Record<string, number>>) => void;
  exclude?: Set<string>;
  /** The flavours of the row it is based on, shown as "Keep (N)" in their boxes. */
  base?: Record<string, number> | undefined;
  /** A line saying what values are usual for this table. */
  typical?: string | undefined;
}) {
  const ex = exclude ?? new Set<string>();
  const entries = [...new Set([...Object.keys(base ?? {}), ...Object.keys(value)])].filter((t) => !ex.has(t));
  const focus = useFocusAfterRemove('input[type=number]');
  const set = (type: string, v: number | null) => {
    const next = { ...value };
    if (v === null) delete next[type];
    else next[type] = v;
    onChange(next);
    // A goal box emptied goes (unless it keeps a base's weight): focus moves to the next box, or "Add a goal".
    if (v === null && base?.[type] === undefined) focus.after(entries.indexOf(type));
  };
  const used = new Set([...entries, ...ex]);
  // The game's goals and this mod's own.
  const names = useFlavorNames();
  const options = names.filter((f) => !used.has(f.type)).map((f) => ({ value: f.type, label: f.label }));
  const label = (t: string) => names.find((f) => f.type === t)?.label ?? t;
  return (
    <>
      {/* What is usual, over the boxes it is about: with none yet, only the Add picker shows. */}
      {typical && entries.length > 0 && <span className="rj-note"><Terms>{typical}</Terms></span>}
      <div ref={focus.ref}>
      {entries.length > 0 && (
        <div className="trait-grid rj-form-grid rj-auto">
          {entries.map((t) => (
            <Field key={t} label={label(t)} hint={hintOf?.(t)} fieldKey={fieldKeyOf?.(t)}>
              <NumberInput
                value={value[t] ?? null}
                allowEmpty
                integer
                min={0}
                placeholder={base?.[t] !== undefined ? WORDS.keep(base[t]) : undefined}
                onChange={(v) => set(t, v)}
              />
            </Field>
          ))}
        </div>
      )}
      <Select value="" label="Add a goal" allowEmpty="Add a goal" options={options} onChange={(t) => t && set(t, 5)} />
      </div>
    </>
  );
}


/**
 * A set of tick boxes that answer one question:
 * a fieldset whose legend asks it, so the boxes are named as a set.
 */
export function ChoiceGroup({ legend, hint, fieldKey, children }: { legend: string; hint?: string | undefined; fieldKey?: string | undefined; children: ReactNode }) {
  return (
    <fieldset className="rj-group rj-plain" data-field={fieldKey}>
      <legend>{legend}</legend>
      {hint && <p className="rj-note"><Terms>{hint}</Terms></p>}
      <TickGrid>{children}</TickGrid>
    </fieldset>
  );
}

/**
 * A search box over a long list of tick boxes: what is
 * typed narrows the list to the items whose name holds it, ignoring case and
 * accents; one sentence replaces the boxes when nothing matches. Returns null
 * when the box is empty, so the caller shows its usual layout.
 */
export function useChecklistSearch(
  items: { value: string; label: string }[],
  chosen: string[],
  onToggle: (value: string, on: boolean) => void,
  noun: string,
  /** The list's words, for each box's name ("Mining, in Requires"), so two lists on one tab never share a name. */
  listLabel?: string
): { box: ReactNode; results: ReactNode | null } {
  const [query, setQuery] = useState('');
  if (items.length < SEARCHABLE_THRESHOLD && !query) return { box: null, results: null };
  const q = foldSearch(query);
  const hits = q ? items.filter((i) => choiceMatches(i, q)) : items;
  const keys = choiceKeys(hits.map((i) => i.value));
  const box = (
    <>
    <input
      type="search"
      className="fc-checklist-search"
      aria-label={listLabel ? `Search ${noun}, in ${listLabel}` : `Search ${noun}`}
      placeholder={`Search ${noun}`}
      value={query}
      onChange={(e) => setQuery(e.target.value)}
    />
    <span className="rj-visually-hidden" role="status">{q && !hits.length ? WORDS.noMatch(query) : ''}</span>
    </>
  );
  if (!q) return { box, results: null };
  const results =
    hits.length === 0 ? (
      <p className="rj-note" aria-hidden="true"><Terms>{WORDS.noMatch(query)}</Terms></p>
    ) : (
      <TickGrid>
        {hits.map((i, n) => (
          <Checkbox key={keys[n]} label={i.label} ariaLabel={listLabel ? `${i.label}, in ${listLabel}` : undefined} checked={chosen.includes(i.value)} onChange={(on) => onToggle(i.value, on)} />
        ))}
      </TickGrid>
    );
  return { box, results };
}

/**
 * The promotions picker (the list presentation `promotions`, the one renderer of a list of promotions): the
 * search, this mod's promotions, the game's common ones, then all the others in a fold. `chosen` are ticked;
 * `added` (the ones the item adds itself) count in the fold's "N chosen". `name`, when given, is added to each
 * tick's accessible name ("Drill I, in Free promotions"), so two lists on one tab never share a name.
 */
export function PromotionChecklist({
  chosen,
  onToggle,
  added = chosen,
  before,
  top,
  name,
  exclude,
}: {
  chosen: string[];
  onToggle: (type: string, on: boolean) => void;
  added?: string[] | undefined;
  before?: ReactNode;
  /** Under the search, whatever is searched for ("Make a new promotion"). */
  top?: ReactNode;
  name?: string | undefined;
  /** Promotions shown in `before` (the ones it keeps, each a tick there): left out of the lists below, so each has one tick. */
  exclude?: readonly string[] | undefined;
}) {
  const own = useProjectPromotionOptions();
  // Promotions this project creates, so a new promotion can actually be granted.
  const shownBefore = new Set(exclude ?? []);
  const allOwn = own.map((o) => ({ type: o.value, label: o.label }));
  const projectPromotions = allOwn.filter((p) => !shownBefore.has(p.type));
  const everything = [...allOwn, ...COMMON_PROMOTIONS, ...OTHER_PROMOTIONS].map((p) => ({ value: p.type, label: p.label }));
  const search = useChecklistSearch(everything, chosen, onToggle, 'promotions');
  // A promotion of this mod may have the name of another: their names then say which they are.
  const sameName = (p: { type: string; label: string }) => everything.filter((e) => e.label === p.label);
  const nameOf = (p: { type: string; label: string }) => {
    const same = sameName(p);
    return same.length > 1 ? `${p.label} (${same.findIndex((e) => e.value === p.type) + 1} of ${same.length} of that name)` : p.label;
  };
  const ticks = (list: readonly { type: string; label: string }[]) => {
    const keys = choiceKeys(list.map((p) => p.type));
    return <TickGrid>{list.map((p, i) => tick(p, keys[i]!))}</TickGrid>;
  };
  const tick = (p: { type: string; label: string }, key: string) => (
    <Checkbox key={key} label={p.label} ariaLabel={name ? `${nameOf(p)}, in ${name}` : undefined} checked={chosen.includes(p.type)} onChange={(on) => onToggle(p.type, on)} />
  );
  if (search.results) {
    return (
      <>
        {search.box}
        {top}
        {search.results}
      </>
    );
  }
  return (
    <>
      {search.box}
      {top}
      {before}
      {projectPromotions.length > 0 && (
        <p className="rj-note">
          <Terms>{projectPromotions.length === 1 ? '1 promotion' : `${projectPromotions.length} promotions`} of this mod:</Terms>
        </p>
      )}
      {projectPromotions.length > 0 && ticks(projectPromotions)}
      {ticks(COMMON_PROMOTIONS.filter((p) => !shownBefore.has(p.type)))}
      <details className="rj-disclosure">
        <summary>
          All promotions
          {added.some((t) => !COMMON_PROMOTION_TYPES.has(t)) && <span className="rj-count">{added.filter((t) => !COMMON_PROMOTION_TYPES.has(t)).length} chosen</span>}
        </summary>
        <div className="rj-body rj-form">
          {ticks(OTHER_PROMOTIONS.filter((p) => !shownBefore.has(p.type)))}
        </div>
      </details>
    </>
  );
}



/** One blank-able number input per yield. */
export function YieldChangesEditor({
  value,
  onChange,
  zero,
  baseName,
  base,
  blank,
  fieldKey,
  removed,
  listLabel,
  types,
}: {
  // May be undefined when an older project file predates a yield field (the
  // loader keeps format-version-1 JSON as-is); default so a missing field never
  // crashes the editor, matching the generator/validator's defensive reads.
  value: Partial<Record<YieldKey, number>> | undefined;
  onChange: (v: Partial<Record<YieldKey, number>>) => void;
  /** What the generator does with a 0 here: removes the row the item starts with, or leaves it out (no effect). */
  zero: ZeroMeaning;
  /** The item it is based on, for the note ("the Market"); "its" when not given. */
  baseName?: string | undefined;
  /**
   * The yields of the row it is based on (baseYields('Building_YieldChanges', …)):
   * a blank box says "Keep (1)" for a yield the base has and "Keep (0)" for one
   * it has not. Undefined: the editor's blank words ("Keep").
   */
  base?: Partial<Record<YieldKey, number>> | undefined;
  /** What a blank box says when there is no `base`. */
  blank?: string | undefined;
  /** The field key of the whole editor ('yieldChanges'): each box gets a go-to anchor '<fieldKey>.<YIELD_X>', so "Change" in the keeps list can focus one yield. */
  fieldKey?: string | undefined;
  /**
   * Yields of the base removed under "What it keeps" (their YieldType): a blank
   * box says "Removed" rather than "Keep (1)".
   */
  removed?: readonly string[] | undefined;
  /** The list's words, for each box's name ("Food, in Yields"), so two grids on one tab never share a name. */
  listLabel?: string | undefined;
  /** The yields it has a box for, when the list takes only some (a city focus's Gold, Science and Food); all six when absent. */
  types?: readonly string[] | undefined;
}) {
  const yields = value ?? {};
  const gone = new Set(removed ?? []);
  const shown = types ? YIELD_TYPES.filter((y) => types.includes(y.type)) : YIELD_TYPES;
  const zeros = shown.filter((y) => yields[y.type as YieldKey] === 0).map((y) => y.label);
  return (
    <>
      <div className="field-row rj-form-grid rj-auto">
        {shown.map((y) => (
          <Field key={y.type} label={y.label}>
            {/* A go-to anchor for one yield ('yieldChanges.YIELD_GOLD'), not a field key: the six boxes share their labels with the other yield lists. */}
            <span className="fc-through" data-field={fieldKey ? `${fieldKey}.${y.type}` : undefined}>
              <NumberInput
                label={listLabel ? `${y.label}, in ${listLabel}` : undefined}
                value={yields[y.type as YieldKey] ?? null}
                allowEmpty
                integer
                placeholder={gone.has(y.type) ? 'Removed' : base ? WORDS.keep(base[y.type as YieldKey] ?? 0) : blank}
                onChange={(v) => {
                  const next = { ...yields };
                  if (v === null) delete next[y.type as YieldKey];
                  else next[y.type as YieldKey] = v;
                  onChange(next);
                }}
              />
            </span>
          </Field>
        ))}
      </div>
      {zeros.length > 0 && <ZeroNote what={zeros} zero={zero} baseName={baseName} />}
    </>
  );
}

/**
 * What a 0 typed in a yield box does, which depends on the generator behind the
 * box: `'removes'` deletes the row the item starts with (a copied building's
 * Gold, a tweaked unit's kill yield); `'nothing'` is left out of the mod.
 */
type ZeroMeaning = 'removes' | 'nothing';

/**
 * The note under a yield set to 0, worded from what the generator does with it.
 * `what` names the yields (or the key of a keyed row); `from` adds the key a
 * keyed row's yield comes from ("from Wheat").
 */
function ZeroNote({ what, zero, baseName, from }: { what: string[]; zero: ZeroMeaning; baseName?: string | undefined; from?: string | undefined }) {
  const names = what.join(', ');
  if (zero === 'removes') {
    const owner = baseName ? `${possessive(baseName)}` : 'its';
    return (
      <span className="rj-note">
        <Terms>{from ?? names}: 0 removes {owner} {andList(what.map((w) => w.toLowerCase()))}
        {from ? ` from ${from}` : ''}.</Terms>
      </span>
    );
  }
  return <span className="rj-note"><Terms>{from ?? names}: 0 is left out of the mod, so it changes nothing. Leave it empty, or give a number other than 0.</Terms></span>;
}


/**
 * Edits a list of "yield from a keyed source" rows — a building's bonus yield
 * per worked copy of a resource (Building_ResourceYieldChanges, e.g. +2 culture
 * from each worked Wheat) or per worked tile of a terrain
 * (Building_TerrainYieldChanges, e.g. food/gold from worked Desert). Both differ
 * only in the key column, so they share this editor.
 */
export function KeyedYieldsEditor({
  rows,
  groups,
  addLabel,
  onChange,
  zero,
  baseName,
}: {
  rows: { key: string; yieldType: YieldKey; amount: number }[];
  groups: OptionGroup[];
  addLabel: string;
  onChange: (rows: { key: string; yieldType: YieldKey; amount: number }[]) => void;
  /** What the generator does with a row set to 0 (see {@link ZeroMeaning}). */
  zero: ZeroMeaning;
  baseName?: string | undefined;
}) {
  const focus = useFocusAfterRemove('.change-row > button');
  const yieldLabel = (y: string) => YIELD_TYPES.find((t) => t.type === y)?.label ?? y;
  const keyLabel = (key: string) => groups.flatMap((g) => g.options).find((o) => o.value === key)?.label ?? key;
  const setRow = (i: number, patch: Partial<{ yieldType: YieldKey; amount: number }>) =>
    onChange(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  return (
    <div className="change-list" ref={focus.ref}>
      {rows.map((row, i) => (
        <div key={`${row.key}-${row.yieldType}-${i}`} className="change-row">
          <span>{keyLabel(row.key)}</span>
          <Select label={`Yield for ${keyLabel(row.key)}`} value={row.yieldType} options={YIELD_OPTIONS} onChange={(yieldType) => setRow(i, { yieldType: yieldType as YieldKey })} />
          <NumberInput label={`Amount for ${keyLabel(row.key)}`} value={row.amount} integer onChange={(amount) => setRow(i, { amount: amount ?? 0 })} />
          <RemoveButton what={keyLabel(row.key)} onClick={() => { onChange(rows.filter((_, idx) => idx !== i)); focus.after(i); }} />
          {row.amount === 0 && <ZeroNote what={[yieldLabel(row.yieldType)]} from={keyLabel(row.key)} zero={zero} baseName={baseName} />}
        </div>
      ))}
      <Select
        value=""
        label={addLabel.replace(/…$/, '')}
        allowEmpty={addLabel.replace(/…$/, '')}
        groups={groups}
        onChange={(key) => key && onChange([...rows, { key, yieldType: 'YIELD_CULTURE', amount: 1 }])}
      />
    </div>
  );
}




/**
 * Focus for a list whose row goes when it is removed or cleared (a pick list's Remove, a goal box emptied): after
 * the row has gone, the control of the row that took its place (`selector`, the n-th match), else the adder (the last
 * select or one marked `data-adder`), so focus is never dropped to the page. Call `after(n)` when row n goes.
 */
export function useFocusAfterRemove(selector: string): { ref: RefObject<HTMLDivElement | null>; after: (index: number) => void } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  useEffect(() => {
    if (pending === null) return;
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) {
      const rows = root.querySelectorAll<HTMLElement>(selector);
      const adders = root.querySelectorAll<HTMLElement>('select, [role="combobox"], .rj-add, [data-adder]');
      (rows[pending] ?? rows[rows.length - 1] ?? adders[adders.length - 1] ?? root.closest<HTMLElement>('.editor-tabpanel'))?.focus();
    }
    setPending(null);
  }, [pending, selector]);
  return { ref, after: setPending };
}

/** Edits a plain list of Types picked from grouped options (each item once): a line each with Remove, and an adder. */
export function TypeListEditor({
  value,
  onChange,
  groups,
  addLabel,
  unavailable,
  listLabel,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  groups: OptionGroup[];
  addLabel: string;
  /** Choices taken elsewhere (a region already in the other list), left out of the adder. */
  unavailable?: string[] | undefined;
  /** The list's words, for the controls' names ("Remove Horses from Needs one of these resources nearby"). */
  listLabel?: string | undefined;
}) {
  const list = value ?? [];
  const used = new Set([...list, ...(unavailable ?? [])]);
  const remaining = remainingGroups(groups, used);
  const label = (type: string) => groups.flatMap((g) => g.options).find((o) => o.value === type)?.label ?? type;
  const inList = listLabel ? ` from ${listLabel}` : '';
  const focus = useFocusAfterRemove('.change-row > button');
  return (
    <div className="change-list" ref={focus.ref}>
      {/* A name held twice (a hand edit, which validation refuses) gets a Remove of its own per line, named by the line. */}
      {list.map((type, i) => (
        <div key={`${i}:${type}`} className="change-row">
          <span>{label(type)}</span>
          <RemoveButton
            what={`${label(type)}${list.filter((t) => t === type).length > 1 ? ` (entry ${i + 1})` : ''}${inList}`}
            onClick={() => {
              onChange(list.filter((_, at) => at !== i));
              focus.after(i);
            }}
          />
        </div>
      ))}
      <Select value="" label={`${addLabel.replace(/…$/, '')}${listLabel ? ` to ${listLabel}` : ''}`} allowEmpty={addLabel.replace(/…$/, '')} groups={remaining} onChange={(type) => type && onChange([...list, type])} />
    </div>
  );
}

/** Numbers stay numbers in the project file; anything else is a string. */
function parseChangeValue(raw: string): string | number {
  return /^-?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw.trim()) : raw;
}


/**
 * Free-form key -> value rows over a fixed vocabulary (table columns or
 * global-rule names): every remaining option is one dropdown away, which is
 * what keeps "everything tweakable" inside the UI.
 */
export function ChangeListEditor({
  changes,
  onChange,
  exclude,
  adderGroups,
  adderLabel,
  describeKey,
  labelOf,
}: {
  changes: Record<string, string | number | boolean | null>;
  onChange: (changes: Record<string, string | number | boolean | null>) => void;
  /** Keys managed by dedicated inputs elsewhere in the editor. */
  exclude: Set<string>;
  adderGroups: { label: string; options: { value: string; label: string }[] }[];
  adderLabel: string;
  /** Optional hint per key (e.g. a rule's shipped value). */
  describeKey?: (key: string) => string | undefined;
  /** A key in words (a table column's label), shown instead of the key itself. */
  labelOf?: ((key: string) => string) | undefined;
}) {
  // The box being typed in shows what was typed, not the number it stands for so far ("1.0" on the way to "1.05").
  const [typing, setTyping] = useState<{ key: string; text: string } | null>(null);
  const entries = Object.entries(changes).filter(([k]) => !exclude.has(k));
  const used = new Set(Object.keys(changes));
  const remaining = remainingGroups(adderGroups, used);
  const setKey = (key: string, value: string | number | boolean) => onChange({ ...changes, [key]: value });
  const removeKey = (key: string, button: HTMLElement) => {
    // Focus moves to the next row's Remove button (else the one before, else the adder) before the row goes, so it never drops to the page.
    const row = button.closest('.change-row');
    const list = button.closest('.change-list');
    const near = (row?.nextElementSibling?.matches('.change-row') ? row.nextElementSibling : row?.previousElementSibling)?.querySelector<HTMLElement>('button[aria-label^="Remove"]');
    // The last one: the adder, else the fold or tab panel holding the list (made focusable for the moment it takes focus).
    const summary = list?.closest('details')?.querySelector<HTMLElement>('summary');
    const panel = list?.closest<HTMLElement>('.editor-tabpanel');
    if (!summary && panel && !panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
    const holder = summary ?? panel;
    (near ?? list?.querySelector<HTMLElement>('select, [role=combobox]') ?? holder)?.focus();
    const next = { ...changes };
    delete next[key];
    onChange(next);
  };
  return (
    <div className="change-list">
      {entries.map(([key, value]) => (
        // data-field: a problem about this column or rule ("Go to") lands on its box.
        <div key={key} className="change-row" data-field={key}>
          {labelOf ? <span>{labelOf(key)}</span> : <code>{key}</code>}
          {/* A setting set to nothing ("None") shows empty, saying so; typing gives it a value. */}
          <input
            type="text"
            aria-label={`Value for ${labelOf?.(key) ?? key}`}
            value={typing?.key === key ? typing.text : value === null ? '' : String(value)}
            placeholder={value === null ? 'None (set to nothing)' : undefined}
            onChange={(e) => {
              setTyping({ key, text: e.target.value });
              setKey(key, parseChangeValue(e.target.value));
            }}
            onBlur={() => setTyping(null)}
          />
          <RemoveButton what={labelOf?.(key) ?? key} onClick={(e) => removeKey(key, e.currentTarget)} />
          {describeKey?.(key) && <span className="rj-note"><Terms>{describeKey(key)}</Terms></span>}
        </div>
      ))}
      {/* No adder when there is nothing to add (the leftover columns list offers none). */}
      {remaining.length > 0 && (
        <Select value="" label={adderLabel.replace(/^\(|…\)$|\)$/g, '')} allowEmpty={adderLabel.replace(/^\(add /, 'Add ').replace(/…?\)$/, '')} groups={remaining} onChange={(key) => key && setKey(key, '')} />
      )}
    </div>
  );
}

