/**
 * The list field's presentations
 * (ChildTableSpec `present`): the controls beginners know, drawing a list's edit instead of a typed
 * field. ListField (./ListField.tsx) draws the list's words, its kept rows
 * (Remove, Undo) and "Use these"; a presentation draws what the item adds and
 * removes. What each control reads and writes is in core
 * (core/schema/childTables/present.ts). A change's lists use them since format
 * 7, a new item's since format 8.
 *
 * - `yieldGrid`: YieldChangesEditor, a box per yield; blank keeps ("Keep (N)"),
 *   0 removes, a number replaces.
 * - `promotions`: the promotions picker; its ticks are what the item ends with.
 * - `pickList`: the names it adds, each with Remove, and an adder that leaves
 *   out what it has.
 * - `flavours`: a box per goal it has, kept or set ("Keep (N)" in a blank one),
 *   and "Add a goal" for the rest (FlavorsEditor's layout).
 * - `checklist`: a tick per choice, with a search; ticked is what it ends with
 *   (a technology's Requires).
 * - `lines`: lines of words under a heading per choice (a leader's lines by
 *   situation), "Add a line" under each, and an adder of another choice.
 *
 * Every control of a presentation names its list, so no two controls on one
 * tab share a name (tests/list-placement-layout.test.tsx), and the whole is
 * keyed by the table (`data-field`), so "Go to" lands here.
 */

import { possessive, quotedName } from '../../../../core/format';
import type { ChildRow, ChildRowsEdit, YieldKey } from '../../../../core/types';
import type { ChildTableSpec } from '../../../../core/schema/childTables';
import {
  editAddingLine,
  editPastingLines,
  pastedLines,
  editFromGrid,
  editFromWeights,
  editPicking,
  editRemovingLine,
  editSettingLine,
  editSettingLineValue,
  editWithAdded,
  gridKept,
  gridRemoved,
  gridValues,
  lineGroups,
  pickedAdded,
  pickedEnds,
  weightKept,
  weightRemoved,
  weightValues,
} from '../../../../core/schema/childTables/present';
import { flavourRangeNote, PromotionChecklist, TypeListEditor, useChecklistSearch, useFocusAfterRemove, YieldChangesEditor } from './fieldEditors';
import { COMMON_PROMOTIONS, YIELD_TYPES } from '../../../../core/schema/civ5data';
import { useFlavorNames, useTypePrefix } from './widgets';
import { MakeNew } from './MakeNew';
import { madeSource } from '../../../../core/schema/tableFields/types';
import { missingItemName } from '../../../../core/missingName';
import { typedText } from '../../../../core/gameText';
import { WORDS } from '../../../../core/vocabulary';
import { OTHER_PROMOTIONS } from './options';
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent } from 'react';
import { choiceLabel, describeChildRow, gridYieldTypes, inOrder } from '../../../../core/schema/childTables';
import { isNameList, numberedNames } from '../../../../core/schema/civilizationLists';
import { Checkbox, NumberInput, RemoveButton, Select, TickGrid } from '../../ui';
import { useColumnOptions } from './ChildRowsEditor';
import { heldRows, setHeld } from '../../heldRows';
import { Terms } from '../../terms';

export interface PresentationProps {
  spec: ChildTableSpec;
  /** The item's edit of the list. */
  edit: ChildRowsEdit | undefined;
  /** The rows the item keeps (core ItemView `keptRows`). */
  kept: readonly ChildRow[];
  /** The list's words, for its controls' names. */
  listLabel: string;
  /** Whose rows it keeps, for a yield grid's note ("the Market's"); "its" when absent. */
  baseName?: string | undefined;
  /** The item takes no rows of this list from what it is based on, so a blank box keeps nothing. */
  startsEmpty?: boolean | undefined;
  /** Whose rows it keeps, as a sentence's start ("The game’s Jaguar"), for the promotions picker's kept ticks. */
  whose?: string | undefined;
  /** The item's own game name, which a checklist leaves out (a technology never requires itself). */
  ownType?: string | undefined;
  onChange: (edit: ChildRowsEdit) => void;
}

/**
 * A box per yield: blank keeps the kept row ("Keep (N)"), 0 removes it, a number replaces it. A removed yield's box
 * is blank and says "Removed", as on a new item's yields; a number typed there brings it back. Under the boxes, each
 * removed yield in words: what it removes, or that the row keeps none, so there is nothing to remove (as validation
 * says).
 */
export function YieldGridList({ spec, edit, kept, listLabel, baseName, startsEmpty, onChange }: PresentationProps) {
  const keeps = gridKept(spec, kept);
  const removed = gridRemoved(edit);
  const offered = gridYieldTypes(spec) ?? [];
  const label = (y: string) => YIELD_TYPES.find((t) => t.type === y)?.label ?? y;
  const owner = baseName ? `${possessive(baseName)}` : 'its';
  return (
    <div data-field={spec.table} data-child-table={spec.table}>
      <YieldChangesEditor
        zero="removes"
        types={gridYieldTypes(spec)}
        fieldKey={spec.table}
        listLabel={listLabel}
        baseName={baseName}
        base={startsEmpty && Object.keys(keeps).length === 0 ? undefined : (keeps as Partial<Record<YieldKey, number>>)}
        blank={startsEmpty ? WORDS.noneYet : undefined}
        removed={removed}
        value={gridValues(spec, edit) as Partial<Record<YieldKey, number>>}
        onChange={(values) => onChange(editFromGrid(spec, edit, values))}
      />
      {removed.map((y) =>
        offered.includes(y) ? (
          <span key={y} className="rj-note" data-removed={y}>
            {y in keeps
              ? `${label(y)}: 0 removes ${owner} ${label(y).toLowerCase()}. Type a number to bring it back.`
              : `${label(y)}: ${owner === 'its' ? 'it has' : `${baseName} has`} no ${label(y).toLowerCase()} here, so there is nothing to remove; 0 changes nothing.`}{' '}
          </span>
        ) : (
          // A yield the list has no box for (a hand edit taking Production away): said, with Remove, where "Go to" lands.
          <span key={y} className="rj-note" data-removed={y} data-field={`${spec.table}.${y}`}>
            {`Takes ${label(y)} away${y in keeps ? '' : `, which ${owner === 'its' ? 'it' : baseName} does not have, so this changes nothing`}.`}{' '}
            <button
              type="button"
              className="rj-btn rj-secondary rj-small"
              aria-label={`Remove taking ${label(y)} away, in ${listLabel}`}
              onClick={(e) => {
                // Focus goes to the grid's first box, so it never drops to the page when the note goes.
                e.currentTarget.closest('[data-child-table]')?.querySelector<HTMLElement>('input')?.focus();
                onChange({ ...edit, removed: (edit?.removed ?? []).filter((k) => k.YieldType !== y) });
              }}
            >
              Remove
            </button>
          </span>
        )
      )}
    </div>
  );
}

/**
 * The promotions picker: ticked are the promotions it ends with. The ones it keeps are ticks of their own above the
 * catalogue ("The game's Jaguar has these: untick one to drop it"), left out of the catalogue, so each promotion has
 * one tick; the catalogue's "N chosen" counts the ones it adds.
 */
export function PromotionsList({ spec, edit, kept, listLabel, whose, onChange }: PresentationProps) {
  const keptTypes = [...new Set(kept.map((r) => String(r.PromotionType ?? '')).filter(Boolean))];
  const ends = pickedEnds(spec, edit, kept);
  const toggle = (type: string, on: boolean) => onChange(editPicking(spec, edit, kept, type, on));
  return (
    <div data-field={spec.table} data-child-table={spec.table}>
      <PromotionChecklist
        chosen={ends}
        added={pickedAdded(spec, edit).filter((t) => !keptTypes.includes(t))}
        name={listLabel}
        exclude={keptTypes}
        onToggle={toggle}
        top={spec.make && <MakeNew kind={spec.make} source={madeSource(spec.columns[0]?.ref, spec.make)} field={spec.table} where={listLabel} holds={(t) => ends.includes(t)} give={(t) => toggle(t, true)} takeBack={(t) => toggle(t, false)} />}
        before={
          keptTypes.length > 0 ? (
            <>
              <p className="rj-note"><Terms>{whose ?? 'It'} has these (untick one to drop it):</Terms></p>
              <TickGrid>
                {keptTypes.map((t) => (
                  <Checkbox key={t} label={promotionLabel(t)} ariaLabel={`${promotionLabel(t)} (it has it), in ${listLabel}`} checked={ends.includes(t)} onChange={(on) => toggle(t, on)} />
                ))}
              </TickGrid>
            </>
          ) : undefined
        }
      />
    </div>
  );
}

/** A promotion's name, as the picker shows it. */
function promotionLabel(type: string): string {
  return [...COMMON_PROMOTIONS, ...OTHER_PROMOTIONS].find((p) => p.type === type)?.label ?? type;
}

/** The names it adds, each with Remove, and an adder of the rest (what it keeps is listed above it, with Remove). */
export function PickList({ spec, edit, kept, listLabel, onChange }: PresentationProps) {
  const { groups, options } = useColumnOptions(spec.columns[0]);
  const all = [...(options.length ? [{ label: listLabel, options }] : []), ...groups];
  const ends = pickedEnds(spec, edit, kept);
  const added = pickedAdded(spec, edit);
  return (
    <div data-field={spec.table} data-child-table={spec.table}>
      <TypeListEditor
        value={added}
        groups={all}
        addLabel={`${spec.add ?? 'Add one'}…`}
        listLabel={listLabel}
        unavailable={ends.filter((v) => !added.includes(v))}
        onChange={(names) => onChange(editWithAdded(spec, edit, kept, names))}
      />
    </div>
  );
}

/** What the game's rows of a flavour list belong to, for the note on usual weights. */
const FLAVOUR_THINGS: Readonly<Record<string, string>> = { Unit_Flavors: 'units', Building_Flavors: 'buildings', Leader_Flavors: 'leaders' };

/**
 * A box per goal it has: the ones it keeps say "Keep (N)", the ones it sets hold their weight (0 included: a
 * weight of 0 is written), a removed one says "Removed" until a weight is typed. "Add a goal" adds one at 5.
 * A blank box adds nothing, so the kept weight stays.
 */
export function FlavoursList({ spec, edit, kept, listLabel, onChange }: PresentationProps) {
  const keeps = weightKept(spec, kept);
  const values = weightValues(spec, edit);
  const removed = new Set(weightRemoved(spec, edit));
  const entries = [...new Set([...Object.keys(keeps), ...Object.keys(values), ...removed])];
  const focus = useFocusAfterRemove('input[type=number]');
  const set = (type: string, v: number | null) => {
    const next: Partial<Record<string, number>> = { ...values };
    if (v === null) delete next[type];
    else next[type] = v;
    onChange(editFromWeights(spec, edit, next));
    // A box "Add a goal" made, emptied, goes: focus moves to the next box, or the adder.
    if (v === null && keeps[type] === undefined && !removed.has(type)) focus.after(entries.indexOf(type));
  };
  // The game's goals and this mod's own.
  const names = useFlavorNames();
  const options = names.filter((f) => !entries.includes(f.type)).map((f) => ({ value: f.type, label: f.label }));
  const label = (t: string) => names.find((f) => f.type === t)?.label ?? t;
  const typical = FLAVOUR_THINGS[spec.table] ? flavourRangeNote(spec.table, FLAVOUR_THINGS[spec.table]!) : undefined;
  // A list whose goals may lean away (a strategy's: what it adds while on) takes numbers below 0; the rest start at 0.
  const min = spec.columns.find((c) => !spec.key.includes(c.column))?.min ?? 0;
  return (
    <div data-field={spec.table} data-child-table={spec.table} ref={focus.ref}>
      {/* What is usual, over the boxes it is about: with none yet, only the Add picker shows. */}
      {typical && entries.length > 0 && <span className="rj-note"><Terms>{typical}</Terms></span>}
      {entries.length > 0 && (
        <div className="trait-grid rj-form-grid rj-auto">
          {/* Each goal is an entry of the one list field, as a row of a list is (not a field of its own: a goal is named
              like a box of the item's, "Happiness"), labelled by its words and keyed for "Go to" ('Unit_Flavors.FLAVOR_OFFENSE'). */}
          {entries.map((t) => (
            <label key={t} className="rj-field" data-field={`${spec.table}.${t}`}>
              <span className="rj-name">{label(t)}</span>
              <NumberInput
                label={`${label(t)}, in ${listLabel}`}
                value={values[t] ?? null}
                allowEmpty
                integer
                min={min}
                placeholder={removed.has(t) && values[t] === undefined ? 'Removed' : keeps[t] !== undefined ? WORDS.keep(keeps[t]) : undefined}
                onChange={(v) => set(t, v)}
              />
            </label>
          ))}
        </div>
      )}
      <Select value="" label={`${spec.add ?? 'Add a goal'}, in ${listLabel}`} allowEmpty={spec.add ?? 'Add a goal'} options={options} onChange={(t) => t && set(t, 5)} />
    </div>
  );
}

/** "technologies" from a column's "Technology", for the search box's words. */
const plural = (word: string) => (/y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`).toLowerCase();

/**
 * A tick per choice of its one column (the game's and this mod's, but the item itself), with a search: ticked is
 * what it ends with (the kept rows it does not remove and the ones it adds). Ticking a kept one it removed takes
 * the removal back; unticking a kept one removes it (core present.ts `editPicking`).
 */
export function ChecklistList({ spec, edit, kept, listLabel, ownType, onChange }: PresentationProps) {
  const col = spec.columns[0];
  const { options, groups } = useColumnOptions(col);
  const items = [...new Map([...options, ...groups.flatMap((g) => g.options)].filter((o) => o.value !== ownType).map((o) => [o.value, o])).values()];
  const ends = pickedEnds(spec, edit, kept);
  const toggle = (value: string, on: boolean) => onChange(editPicking(spec, edit, kept, value, on));
  const search = useChecklistSearch(items, ends, toggle, plural(col?.label ?? 'choice'), listLabel);
  return (
    <div data-field={spec.table} data-child-table={spec.table}>
      {search.box}
      {search.results ?? (
        <TickGrid>
          {items.map((o) => (
            <Checkbox key={o.value} label={o.label} ariaLabel={`${o.label}, in ${listLabel}`} checked={ends.includes(o.value)} onChange={(on) => toggle(o.value, on)} />
          ))}
        </TickGrid>
      )}
    </div>
  );
}

/** What an empty box of names shows. */
const NAMES_PLACEHOLDER: Readonly<Record<string, string>> = { Civilization_CityNames: 'Capital City\nSecond City\n…', Civilization_SpyNames: 'Agent One\nAgent Two\n…' };

/** The names of a box of lines: each line trimmed, blank ones and repeats left out (a name is the list's key). */
function linesToNames(text: string): string[] {
  return [...new Set(text.split('\n').map((l) => l.trim()).filter(Boolean))];
}

/**
 * A box of names, one per line, in order (a civilization's city names: the first is its capital's). What it keeps
 * is listed above it, with Remove; the box holds the names it adds. The box keeps what is typed (a blank line, a
 * name twice) while the list holds each name once; a name typed twice is said under the box. Each name keeps the
 * number of its text key while the box is changed (core civilizationLists numberedNames).
 */
export function NamesList({ spec, edit, kept, listLabel, onChange }: PresentationProps) {
  const placeholder = NAMES_PLACEHOLDER[spec.table];
  const column = spec.columns[0]!.column;
  const stored = inOrder(spec, edit?.added ?? [], edit?.order)
    .map((r) => String(r[column] ?? ''))
    .filter((n) => n.trim())
    .join('\n');
  const [text, setText] = useState(stored);
  // The list changed from elsewhere (Undo, Remove above, "Use … as the capital"): the box shows it.
  const [shown, setShown] = useState(stored);
  if (stored !== shown) {
    setShown(stored);
    if (linesToNames(text).join('\n') !== stored) setText(stored);
  }
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const twice = [...new Set(lines.filter((l, i) => lines.indexOf(l) !== i))];
  return (
    <div data-field={spec.table} data-child-table={spec.table}>
      <textarea
        rows={6}
        aria-label={listLabel}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          const before = text.split('\n');
          const after = e.target.value.split('\n');
          setText(e.target.value);
          const names = linesToNames(e.target.value);
          let next = editWithAdded(spec, edit, kept, names);
          // A new item keeps no names: the lines' order is the list's.
          if (kept.length === 0) next.order = [];
          // Each name keeps the number of its text key, which a saved game holds (core civilizationLists): one line typed
          // over in place is that name renamed, and keeps its number too.
          if (isNameList(spec.table)) {
            const changed = before.length === after.length ? after.map((_l, i) => i).filter((i) => before[i]!.trim() !== after[i]!.trim()) : [];
            const renamed = changed.length === 1 ? { from: before[changed[0]!]!.trim(), to: after[changed[0]!]!.trim() } : undefined;
            next = numberedNames(spec.table, edit, next, renamed);
          }
          const joined = names.join('\n');
          setShown(joined);
          onChange(next);
        }}
      />
      {twice.length > 0 && (
        <p className="rj-note" role="note">
          <Terms>{twice.map(quotedName).join(', ')} {twice.length === 1 ? 'is' : 'are'} typed more than once; the list holds each name once.</Terms>
        </p>
      )}
    </div>
  );
}

/** One pick of its one column, or none ("No preference"): the row it adds. What it keeps is listed above it, with Remove. */
export function OneChoiceList({ spec, edit, kept, listLabel, onChange }: PresentationProps) {
  const { groups, options } = useColumnOptions(spec.columns[0]);
  const column = spec.columns[0]!.column;
  // A change keeps the game's rows: the pick shows the one it keeps, and a pick replaces them all (the game reads one).
  const keptValues = kept.map((r) => String(r[column] ?? '')).filter(Boolean);
  const gameValues = [...new Set([...keptValues, ...(edit?.removed ?? []).map((r) => String(r[column] ?? '')).filter(Boolean)])];
  // What it ends with: a kept one it removes is not shown ("No preference" is then the pick).
  const value = pickedAdded(spec, edit)[0] ?? pickedEnds(spec, edit, kept)[0] ?? '';
  const pick = (v: string) => {
    const keepIt = !!v && gameValues.includes(v);
    onChange({ ...(edit ?? {}), added: v && !keepIt ? [{ [column]: v }] : [], removed: gameValues.filter((g) => g !== v).map((g) => ({ [column]: g })) });
  };
  return (
    <div data-field={spec.table} data-child-table={spec.table}>
      <Select
        value={value}
        label={listLabel}
        options={options}
        groups={groups}
        allowEmpty="No preference"
        onChange={pick}
      />
    </div>
  );
}

/**
 * Lines of words under a heading per choice of the list's first key column (`lines`: a leader's lines by situation).
 * Each line is a box of words with Remove; "Add a line" under a heading adds an empty line there, and the adder below
 * adds a choice with its first line. A line whose choice the picker does not offer, or whose words are the game's own
 * (a hand edit), is left to the stray rows below, with Remove. Focus goes to the new line's box, or after a Remove to
 * the next line of the same heading, the one before it, or the adder.
 */
export function LinesList({ spec, edit, kept, listLabel, onChange }: PresentationProps) {
  const col = spec.columns[0]!;
  const { options, groups } = useColumnOptions(col);
  const all = [...options, ...groups.flatMap((g) => g.options)];
  const label = (v: string) => all.find((o) => o.value === v)?.label ?? v;
  const shown = lineGroups(spec, edit, (v) => all.some((o) => o.value === v)).map((g) => ({ ...g, lines: g.lines.filter((l) => linesDrawn(spec, l.words)) })).filter((g) => g.lines.length > 0);
  const used = new Set(shown.map((g) => g.choice));
  const root = useRef<HTMLDivElement>(null);
  // Where focus goes once the edit is drawn: a line's box (its place in `added`), or the adder.
  const focusNext = useRef<number | 'adder' | null>(null);
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (next === null) return;
    focusNext.current = null;
    const el =
      next === 'adder'
        ? root.current?.querySelector<HTMLElement>(':scope > .fc-lines-add input, :scope > .fc-lines-add select')
        : root.current?.querySelector<HTMLElement>(`[data-line="${next}"] textarea`);
    el?.focus();
  });
  // A new, empty line is held (src/renderer/src/heldRows.ts) until focus leaves it, so "has no words" waits while it is
  // typed, as every added row does; nothing stays held once the list is gone.
  const hold = (at: number, on: boolean) => setHeld(`${spec.table}#${at}`, on);
  useEffect(
    () => () => {
      for (const k of [...heldRows]) if (k.startsWith(`${spec.table}#`)) setHeld(k, false);
    },
    [spec.table]
  );
  const add = (choice: string) => {
    const at = edit?.added?.length ?? 0;
    focusNext.current = at;
    hold(at, true);
    onChange(editAddingLine(spec, edit, choice));
  };
  const remove = (lines: readonly { at: number }[], n: number) => {
    const at = lines[n]!.at;
    const after = lines[n + 1] ?? lines[n - 1];
    // The lines after it in `added` move up a place, and what is held with them.
    const count = edit?.added?.length ?? 0;
    for (let k = at; k < count; k++) hold(k, heldRows.has(`${spec.table}#${k + 1}`));
    focusNext.current = after ? (after.at > at ? after.at - 1 : after.at) : 'adder';
    onChange(editRemovingLine(edit, at));
  };
  // Several lines pasted into one box become a line each, in order, after it; focus goes to the last.
  const [pasted, setPasted] = useState<{ choice: string; n: number } | null>(null);
  const paste = (e: ClipboardEvent<HTMLTextAreaElement>, choice: string, at: number) => {
    const lines = pastedLines(e.clipboardData.getData('text'));
    if (lines.length < 2) return;
    e.preventDefault();
    const box = e.currentTarget;
    const first = `${box.value.slice(0, box.selectionStart ?? box.value.length)}${lines[0]}${box.value.slice(box.selectionEnd ?? box.value.length)}`.trim();
    const done = editPastingLines(spec, edit, at, first, lines.slice(1));
    // The lines after the paste move down: what is held moves with them.
    const count = edit?.added?.length ?? 0;
    for (let k = count - 1; k > at; k--) hold(k + lines.length - 1, heldRows.has(`${spec.table}#${k}`));
    focusNext.current = done.last;
    setPasted({ choice, n: lines.length });
    onChange(done.edit);
  };
  const note = (choice: string) => spec.choiceNote?.(choice, kept);
  // A number each line may have besides its words (a leader's line's "How often").
  const weight = spec.columns.find((c) => c.kind === 'number' && !spec.key.includes(c.column));
  const addable = groups.map((g) => ({ ...g, options: g.options.filter((o) => !used.has(o.value)) })).filter((g) => g.options.length > 0);
  return (
    <div ref={root} className="fc-lines" data-field={spec.table} data-child-table={spec.table}>
      {shown.map((g) => {
        const words = label(g.choice);
        return (
          <fieldset key={g.choice} className="fc-lines-group" data-field={`${spec.table}.${g.choice}`}>
            <legend>{words}</legend>
            {note(g.choice) && <p className="rj-note"><Terms>{note(g.choice)}</Terms></p>}
            {g.lines.map((l, n) => {
              const name = `${words}, line ${n + 1}, in ${listLabel}`;
              return (
                // Keyed like its problems (`<table>.<situation>.<place>`), so Go to lands on the line at fault.
                <div key={l.at} className="fc-lines-line" data-field={`${spec.table}.${g.choice}.${l.at}`} data-line={l.at}>
                  <label className="rj-field">
                  <span className="rj-name">Line {n + 1}</span>
                  <textarea
                    rows={2}
                    aria-label={name}
                    placeholder="What the leader says…"
                    value={typedText(l.words)}
                    onBlur={() => hold(l.at, false)}
                    onPaste={(e) => paste(e, g.choice, l.at)}
                    onChange={(e) => onChange(editSettingLine(spec, edit, l.at, e.target.value.trim() ? e.target.value : ''))}
                  />
                  </label>
                  {weight && (
                    <label className="rj-field" title={weight.hint}>
                      <span className="rj-name">{weight.label}</span>
                      <NumberInput
                        label={`${weight.label}, ${name}`}
                        value={typeof edit?.added?.[l.at]?.[weight.column] === 'number' ? (edit.added[l.at]![weight.column] as number) : null}
                        allowEmpty
                        integer
                        min={weight.min}
                        placeholder={weight.gameDefault === undefined ? undefined : `Empty: ${weight.gameDefault}`}
                        onChange={(v) => onChange(editSettingLineValue(edit, l.at, weight.column, v))}
                      />
                    </label>
                  )}
                  <RemoveButton what={name} onClick={() => remove(g.lines, n)} />
                </div>
              );
            })}
            {pasted?.choice === g.choice && (
              <p className="rj-note" role="status">
                Pasted {pasted.n} lines: each is a line of its own here.
              </p>
            )}
            <button type="button" className="rj-add" aria-label={`Add a line to ${words}, in ${listLabel}`} onClick={() => add(g.choice)}>
              Add a line
            </button>
          </fieldset>
        );
      })}
      <div className="fc-lines-add">
        <Select
          value=""
          label={`${spec.add ?? 'Add one'}, in ${listLabel}`}
          allowEmpty={spec.add ?? 'Add one'}
          options={[]}
          groups={addable}
          onChange={(v) => v && add(v)}
        />
      </div>
    </div>
  );
}

/** Whether a line's words are drawn as a box: not a game row's value (its key or pattern, which a hand edit may leave). */
function linesDrawn(spec: ChildTableSpec, words: string): boolean {
  const col = spec.columns.find((c) => c.column === spec.key[1]);
  return !col?.gameValue?.(words);
}

/**
 * The rows a presentation cannot draw: a blank row a hand edit or an older file left (carried for
 * validation to refuse), a name the game and this mod do not have (no tick or box is offered for it), a second choice
 * of a one-choice list. Each is a line in plain words with Remove, so every row of the list can be taken out here.
 */
export function StrayRows({ spec, edit, listLabel, ownType, onChange, drawnValue }: PresentationProps & { drawnValue?: ((value: string) => boolean) | undefined }) {
  const col = spec.columns.find((c) => c.column === spec.key[0]) ?? spec.columns[0];
  const { options, groups } = useColumnOptions(col);
  const prefix = useTypePrefix();
  if (!col) return null;
  const all = [...options, ...groups.flatMap((g) => g.options)];
  const known = (v: string) => (spec.present === 'yieldGrid' ? (gridYieldTypes(spec) ?? []).includes(v) : col.kind !== 'ref' || all.some((o) => o.value === v));
  const drawn = (row: ChildRow, i: number): boolean => {
    const v = String(row[col.column] ?? '').trim();
    if (!v) return false;
    if (drawnValue) return drawnValue(v);
    switch (spec.present) {
      case 'yieldGrid':
      case 'promotions':
        return known(v);
      case 'checklist':
        return known(v) && v !== ownType;
      case 'oneChoice':
        return i === 0 && known(v);
      case 'lines':
        return known(v) && linesDrawn(spec, String(row[spec.key[1]!] ?? ''));
      default:
        // A pick list, the goal boxes and the box of names draw any name they hold.
        return true;
    }
  };
  const added = edit?.added ?? [];
  const stray = added.map((row, i) => ({ row, i })).filter(({ row, i }) => !drawn(row, i));
  if (stray.length === 0) return null;
  const what = col.label.toLowerCase();
  const missing = (v: string) => {
    const name = missingItemName(v, prefix);
    return name ? `“${name}”, which this mod does not have` : `Unknown: ${v}`;
  };
  const words = (row: ChildRow) => {
    const v = String(row[col.column] ?? '').trim();
    if (!v) return `${spec.present === 'lines' ? 'A line' : 'An entry'} with no ${what} chosen`;
    // A choice the list leaves out (the game reads it and ignores it: `limit`) is named in its words too.
    const label = all.find((o) => o.value === v)?.label ?? (col.limit ? choiceLabel(col.limit.of, v) : undefined);
    if (!label) return spec.present === 'lines' ? `A line for a situation the game does not have: ${describeChildRow(spec, row).replace(/^[^:]*: /, '')}` : missing(v);
    // A line is said with its words (a leader's line whose words are the game's own says so).
    const shown = spec.present === 'lines' ? describeChildRow(spec, row) : label;
    return `${shown} (${spec.present === 'oneChoice' ? 'only one is used' : 'not offered here'})`;
  };
  return (
    <ul className="fc-game-rows rj-rows" data-stray={spec.table} data-field={spec.table}>
      {stray.map(({ row, i }) => {
        const text = words(row);
        const v = String(row[col.column] ?? '').trim();
        return (
          <li key={i} className="rj-row" {...(v ? { 'data-field': `${spec.table}.${v}` } : {})}>
            <span className="rj-grow">{text}</span>{' '}
            <span className="rj-row-actions"><button
              type="button"
              className="rj-btn rj-secondary rj-small"
              aria-label={`Remove ${text} from ${listLabel}`}
              // Focus to the list's first box before the line goes, so it never drops to the page.
              onClick={(e) => {
                const boxes = [...(e.currentTarget.closest('.rj-field')?.querySelectorAll<HTMLElement>('input, select, button:not(.rj-help)') ?? [])];
                const next = boxes.find((b) => !b.closest('[data-stray]'));
                next?.focus();
                onChange({ ...(edit ?? {}), added: added.filter((_r, j) => j !== i) });
              }}
            >
              Remove
            </button></span>
          </li>
        );
      })}
    </ul>
  );
}
