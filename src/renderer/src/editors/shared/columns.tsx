import { columnOptionGroups } from '../../../../core/schema/catalog';
import { MANAGED_COLUMNS } from '../../../../core/schema/managedColumns';
import { Field, FirstBox, NO_BASE_BLANK, NumberInput, Select, TextInput, useBlankMeaning } from '../../ui';
import { ChangeListEditor } from './fieldEditors';
import { Intro, useOwnChoiceOptions, useTechOptions } from './widgets';
import { useProjectRefs } from '../../state';
import { DB_RESOLUTIONS } from '../../../../core/schema/civ5db.generated';
import { resolutionName } from '../../../../core/schema/worldCongress';
import { componentTypeName, normalizeTypePrefix } from '../../../../core/ids';
import { madeSource, ownChoiceSources, type ColumnChoices, type MakeKind } from '../../../../core/schema/tableFields/types';
import { MakeNew } from './MakeNew';
import { createContext, Fragment, useContext, useState, type ReactNode } from 'react';
import type { BaseValues } from '../../../../core/schema/baseRows';
import { WORDS } from '../../../../core/vocabulary';
import { COLUMN_NONE, inverseRoundedWords, shownNumber, storedNumber, type NumberUnits } from '../../../../core/schema/tableFields/types';
import { columnGroupColumns, columnLabel, columnWords, wordsOf } from '../../../../core/schema/tableFields';
import type { ColumnFlagSpec, ColumnGroup, ColumnNumberSpec, ColumnSelectSpec, ColumnTextSpec, ExtraColumns } from '../../../../core/schema/tableFields/types';
import { Terms } from '../../terms';

// The column specs live in core (src/core/schema/tableFields/types.ts) so validation and preview can read labels.
export type { ExtraColumns } from '../../../../core/schema/tableFields/types';

/**
 * The "edit any remaining column directly" escape hatch every column-driven
 * editor ends with. Renders the standard explanation (overridable via `note`
 * for tables with their own caveats) over an {@link AdvancedColumnsEditor}, and
 * an optional "Other columns" heading when it sits inside a shared tab.
 */
export function OtherColumnsSection({
  table,
  value,
  onChange,
  managed = [],
  heading = false,
  note,
  keepManaged,
}: {
  table: string;
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  managed?: string[];
  heading?: boolean;
  note?: ReactNode;
  /** Offer the columns the app writes itself (a tweak's, which edits a game row in place). */
  keepManaged?: boolean | undefined;
}) {
  return (
    <>
      {heading && <h2>Other settings</h2>}
      <p className="fc-intro">
        <Terms>{note ?? (
          <>
            Every other setting the game has for this, not covered by the tabs above. Each is used exactly as you type
            it, so be sure what a setting does before you change it.
          </>
        )}</Terms>
      </p>
      <AdvancedColumnsEditor table={table} value={value} onChange={onChange} managed={managed} keepManaged={keepManaged} />
    </>
  );
}

/** The game row a change edits, for a group not offered on some rows (`ColumnGroup.notForRows`); undefined on a new item. */
export const GameRowContext = createContext<string | undefined>(undefined);

/** Renders one {@link ColumnGroup} as a tab body bound to a column record. `base` is the row it is based on (Keep placeholders). */
export function ColumnGroupSection({
  group,
  value,
  onChange,
  base,
}: {
  group: ColumnGroup;
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  base?: BaseValues | undefined;
}) {
  const row = useContext(GameRowContext);
  // Not offered on this game row: why, and each value set by hand with Remove (an influence bar's empty side is drawn only
  // then: tableFields.ts groupFolds), where "Go to" on the problem about it lands (validation refuses it). No box: a value
  // can only be taken out here.
  if (row && group.notForRows?.rows.includes(row)) {
    const held = columnGroupColumns([group]).filter((c) => value?.[c] !== undefined && value?.[c] !== '');
    return (
      <>
        <p className="rj-note"><Terms>{group.notForRows.why}</Terms></p>
        {held.length > 0 && (
          <ul className="fc-game-rows rj-rows">
            {held.map((c) => {
              const label = [...(group.numbers ?? []), ...(group.selects ?? []), ...(group.texts ?? []), ...(group.flags ?? [])].find((x) => x.column === c)?.label ?? c;
              return (
                <li key={c} className="rj-row" data-field={c}>
                  <span className="rj-grow">{label}: “{String(value?.[c])}”, set by hand.</span>{' '}
                  <span className="rj-row-actions"><button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Remove the value of ${label}`} onClick={(e) => removeKeepingFocus(e.currentTarget, () => onChange(setColumn(value, c, null)))}>
                    Remove
                  </button></span>
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }
  const onlyFlags = !group.numbers?.length && !group.selects?.length && !group.texts?.length;
  // Over the group's own note when these boxes are all it has; none over a single box, which names itself.
  const heading = group.flagsHeading && group.flagsHeading !== group.label && !!group.flags?.length && !(onlyFlags && group.flags.length === 1) && <h3>{group.flagsHeading}</h3>;
  const parts = {
    numbers: !!group.numbers?.length && <ColumnNumberFields fields={group.numbers} value={value} onChange={onChange} base={base} />,
    selects: !!group.selects?.length && <ColumnSelectFields fields={group.selects} value={value} onChange={onChange} base={base} />,
    texts: !!group.texts?.length && <ColumnTextFields fields={group.texts} value={value} onChange={onChange} base={base} />,
    flags: !!group.flags?.length && (
      <>
        {!onlyFlags && heading}
        <ColumnFlags flags={group.flags} value={value} onChange={onChange} base={base} />
      </>
    ),
  };
  const order = [...new Set<keyof typeof parts>([...(group.first ?? []), 'numbers', 'selects', 'texts', 'flags'])];
  // Alone in its row; beside others the one box with no name would look like a mistake.
  const firstRow = order.map((part) => group[part] ?? []).find((boxes) => boxes.length > 0) ?? [];
  return (
    <>
      {onlyFlags && heading}
      {group.intro && <Intro more={`about “${group.label}”`}>{group.intro}</Intro>}
      <FirstBox.Provider value={firstRow.length === 1 ? firstRow[0]!.label : ''}>
        {order.map((part) => <Fragment key={part}>{parts[part]}</Fragment>)}
      </FirstBox.Provider>
    </>
  );
}

/**
 * What a blank box says when the row it is based on is known: "Keep (2)", the
 * base value in the box's units; "Keep" when the base row leaves the column
 * empty. Undefined with no base row, so the box falls back to the editor's
 * {@link useBlankMeaning} words ("Keep", or "Default" on a technology).
 */
export function keepNumber(base: BaseValues | undefined, column: string, units: number | NumberUnits = 1): string | undefined {
  if (!base) return undefined;
  const v = base[column];
  if (v === undefined || v === '') return WORDS.keep();
  const n = Number(v);
  const shown = Number.isFinite(n) ? shownNumber(typeof units === 'number' ? { scale: units } : units, n) : undefined;
  return shown !== undefined ? WORDS.keep(shown) : WORDS.keep(String(v));
}

/** The blank choice of a Yes/No flag: "Keep (Yes)" / "Keep (No)" from the base row; undefined with no base row. */
export function keepFlag(base: BaseValues | undefined, column: string): string | undefined {
  if (!base) return undefined;
  const v = base[column];
  if (v === undefined || v === '') return WORDS.keep('No');
  return WORDS.keep(Number(v) ? 'Yes' : 'No');
}

/** The blank choice of a picker: "Keep (Iron Working)", the label of the base value, or "Keep (None)" when the base has none (`empty`: what it has then). */
function keepChoice(base: BaseValues | undefined, column: string, labelOf: (value: string) => string | undefined, empty = 'None'): string | undefined {
  if (!base) return undefined;
  const v = base[column];
  if (v === undefined || v === '') return WORDS.keep(empty);
  return WORDS.keep(labelOf(String(v)) ?? String(v));
}


/* ------------------------------------------------------------------ */

/** The picker's value for "None" (the column set to nothing); no Type looks like it (Types are capitals and _). */
const NONE_OPTION = '(none)';

/** Returns a new record with `column` set, or removed entirely when blanked. */
export function setColumn(value: ExtraColumns | undefined, column: string, v: string | number | null): ExtraColumns {
  const next = { ...(value ?? {}) };
  if (v === null || v === '') delete next[column];
  else next[column] = v;
  return next;
}

/** Reads a column as a number, treating unset/blank/non-numeric as "(keep)". */
function columnNumber(cols: ExtraColumns, column: string): number | null {
  const v = cols[column];
  if (v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function ColumnNumberFields({
  fields,
  value,
  onChange,
  base,
}: {
  fields: ColumnNumberSpec[];
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  base?: BaseValues | undefined;
}) {
  return (
    <div className="column-grid rj-form-grid rj-auto">
      {fields.map((f) => (
        f.named ? (
          <NamedNumberBox key={f.column} spec={f} value={value} onChange={onChange} placeholder={keepChoice(base, f.column, (v) => f.named!.find((o) => String(o.value) === v)?.label)} />
        ) : (
          <NumberBox key={f.column} spec={f} value={value} onChange={onChange} placeholder={keepNumber(base, f.column, f)} />
        )
      ))}
    </div>
  );
}

/** A number picked by its name (`ColumnNumberSpec.named`: an influence level's marker); stores the number. */
function NamedNumberBox({ spec: f, value, onChange, placeholder }: { spec: ColumnNumberSpec; value: ExtraColumns | undefined; onChange: (v: ExtraColumns) => void; placeholder?: string | undefined }) {
  const blank = useBlankMeaning();
  const stored = value?.[f.column];
  const current = stored === undefined || stored === null || stored === '' ? '' : String(stored);
  const options = (f.named ?? []).map((o) => ({ value: String(o.value), label: o.label }));
  return (
    <Field label={f.label} hint={f.hint} fieldKey={f.column}>
      <Select value={current} options={options} allowEmpty={placeholder ?? blank.choice} onChange={(v) => onChange(setColumn(value, f.column, v === '' ? null : Number(v)))} />
      <UndrawnValue column={f.column} label={f.label} value={value} onChange={onChange} drawn={(v) => options.some((o) => o.value === String(v))} />
    </Field>
  );
}

/** One number box of a column record; a value it cannot draw (text) is shown under it with Remove. */
function NumberBox({
  spec: f,
  value,
  onChange,
  placeholder,
  hint,
}: {
  spec: ColumnNumberSpec;
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  placeholder?: string | undefined;
  hint?: string | undefined;
}) {
  const stored = columnNumber(value ?? {}, f.column);
  // A stored value the box cannot show in its units (0 tiles per move) is said under it with Remove.
  const shownOf = (n: number | null) => (n === null ? undefined : shownNumber(f, n));
  // A box in other units than the game keeps (tiles per move) saves the nearest value the game can hold, once typing
  // ends, and says so when it differs from what was typed.
  const [rounded, setRounded] = useState<string | undefined>(undefined);
  const save = (v: number | null) => {
    const next = v === null ? null : storedNumber(f, v);
    const shown = next === null ? undefined : shownNumber(f, next);
    setRounded(f.inverse && v !== null && next !== null && shown !== v ? inverseRoundedWords(f, v, next) : undefined);
    onChange(setColumn(value, f.column, next));
  };
  return (
    <Field label={f.label} hint={hint ?? f.hint} fieldKey={f.column}>
      <NumberInput
        value={shownOf(stored) ?? null}
        allowEmpty
        integer={!f.fraction}
        min={f.min}
        max={f.max}
        placeholder={placeholder}
        commitOnBlur={!!f.inverse}
        why={f.limitWhy}
        onChange={save}
      />
      {rounded && stored !== null && <span className="rj-note"><Terms>{rounded}</Terms></span>}
      <UndrawnValue column={f.column} label={f.label} value={value} onChange={onChange} drawn={(v) => shownOf(columnNumber({ v }, 'v')) !== undefined} />
    </Field>
  );
}

/**
 * A value a box holds but cannot draw (text in a number box: a hand edit, or a value an older version kept), said in
 * plain words with Remove, so nothing the item writes is hidden. Nothing when the box draws it.
 */
export function UndrawnValue({
  column,
  label,
  value,
  onChange,
  drawn,
}: {
  column: string;
  label: string;
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  drawn: (v: string | number | boolean | null) => boolean;
}) {
  const stored = value?.[column];
  if (stored === undefined || stored === '' || drawn(stored)) return null;
  return (
    <span className="rj-note">
      <Terms>Holds {stored === null ? 'nothing (set to none)' : `“${String(stored)}”`}, which this box cannot show.{' '}
      <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Remove the value of ${label}`} onClick={(e) => removeKeepingFocus(e.currentTarget, () => onChange(setColumn(value, column, null)))}>
        Remove
      </button></Terms>
    </span>
  );
}

/**
 * Run `remove` from a button that goes with what it removes, focus first moved to the box of the same field (its
 * input or picker), so focus never drops to the page.
 */
export function removeKeepingFocus(button: HTMLElement, remove: () => void): void {
  const field = button.closest('.rj-field');
  const row = button.closest('li');
  const near = row?.nextElementSibling ?? row?.previousElementSibling;
  const box = field?.querySelector<HTMLElement>('input, select, textarea') ?? [...(field?.querySelectorAll<HTMLElement>('button:not([aria-label^="Remove the value"], .rj-help)') ?? [])].find((b) => b !== button);
  (near?.querySelector<HTMLElement>('button[aria-label^="Remove"]') ?? box ?? document.getElementById('editor-heading'))?.focus();
  remove();
}

/**
 * A box an editor places itself over one column of the item's own row (its `columns`, format 9), in the column's
 * words from the one word source (columnWords): a number box, or a picker of `options`/`groups` (a value no choice
 * has stays shown, and blank removes it). `hint` and the blank's words are the editor's when it says more.
 */
export function OwnColumnBox({
  table,
  column,
  value,
  onChange,
  placeholder,
  hint,
  options,
  groups,
  allowEmpty,
}: {
  table: string;
  column: string;
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  placeholder?: string | undefined;
  hint?: string | undefined;
  options?: { value: string; label: string }[] | undefined;
  groups?: { label: string; options: { value: string; label: string }[] }[] | undefined;
  allowEmpty?: string | undefined;
}) {
  const blank = useBlankMeaning();
  const words = wordsOf(table, column);
  const box = columnWords(table, column)?.box;
  if (box === 'number') return <NumberBox spec={{ ...(words as ColumnNumberSpec), column }} value={value} onChange={onChange} placeholder={placeholder} hint={hint} />;
  // A Yes/No column. With a row behind its blank (`placeholder`, "Keep (Yes)": a base or a game row): Yes, No, or blank,
  // which keeps that row's value. On a new item written fresh (a Great Work): Yes or No (OwnFlagBox).
  if (box === 'flag' && placeholder === undefined) return <OwnFlagBox label={words.label} hint={hint ?? words.hint} column={column} value={value} onChange={onChange} />;
  if (box === 'flag') return <KeepFlagBox label={words.label} hint={hint ?? words.hint} column={column} value={value} onChange={onChange} keep={placeholder} />;
  // A picker over the choices its words hold, when the editor gives it none of its own (a Great Work's dig site).
  if (!options && !groups && 'choices' in words && words.choices) {
    options = words.choices.options;
    groups = words.choices.groups;
  }
  const stored = value?.[column];
  // "None" (the column set to nothing), as ColumnSelectField offers it: where the column's words have one and a blank keeps something.
  const noneLabel = 'noneLabel' in words ? words.noneLabel : undefined;
  const none = noneLabel && (stored === COLUMN_NONE || blank.choice !== NO_BASE_BLANK.choice) ? [{ value: NONE_OPTION, label: noneLabel }] : [];
  const current = stored === COLUMN_NONE && none.length > 0 ? NONE_OPTION : stored === undefined || stored === null ? '' : String(stored);
  const known = [...none, ...(options ?? []), ...(groups ?? []).flatMap((g) => g.options)].some((o) => o.value === current);
  const kept = current && !known ? [{ value: current, label: current }] : [];
  // With groups, the None choice goes in a group of its own at the top, so it is never lost among them.
  const allGroups = groups && none.length > 0 ? [{ label: 'Nothing', options: none }, ...groups] : groups;
  const choices = 'choices' in words ? words.choices : undefined;
  const picker = (
    <Select
      value={current}
      options={[...kept, ...(groups ? [] : none), ...(options ?? [])]}
      groups={allGroups}
      allowEmpty={allowEmpty}
      onChange={(v) => onChange(v === NONE_OPTION ? { ...(value ?? {}), [column]: COLUMN_NONE } : setColumn(value, column, v))}
    />
  );
  return (
    <Field label={words.label} hint={hint ?? words.hint} fieldKey={column}>
      {choices?.make ? (
        <div className="fc-picker-typed">
          {picker}
          <MakeForBox choices={choices} make={choices.make} column={column} label={words.label} value={value} onChange={onChange} />
        </div>
      ) : (
        picker
      )}
      <UndrawnValue column={column} label={words.label} value={value} onChange={onChange} drawn={(v) => v !== null || none.length > 0} />
    </Field>
  );
}

/** "Make a new promotion" under a picker that gives one (`make`); its Undo puts back what the picker held. */
function MakeForBox({ choices, make, column, label, value, onChange }: { choices: ColumnChoices; make: MakeKind; column: string; label: string; value: ExtraColumns | undefined; onChange: (v: ExtraColumns) => void }) {
  return (
    <MakeNew<ExtraColumns[string] | undefined>
      kind={make}
      source={madeSource(choices, make)}
      field={column}
      where={label}
      holds={(type) => value?.[column] === type}
      give={(type) => {
        onChange(setColumn(value, column, type));
        return value?.[column];
      }}
      takeBack={(type, was) => {
        // Something else chosen since stays.
        if (value?.[column] === type) onChange(was === undefined ? setColumn(value, column, null) : { ...value, [column]: was });
      }}
    />
  );
}

/**
 * A Yes/No box an editor places itself over a column of a new item written fresh (a Great Work): Yes stores 1, No takes
 * the value out, which is No as the game's default is. Not for a row with a value behind its blank (a base or a game
 * row whose value may be Yes): No would then keep that Yes. Its placed slots are only on fresh rows today.
 */
function OwnFlagBox({ label, hint, column, value, onChange }: { label: string; hint?: string | undefined; column: string; value: ExtraColumns | undefined; onChange: (v: ExtraColumns) => void }) {
  const stored = value?.[column];
  const yes = stored === true || stored === 1 || stored === '1';
  return (
    <Field label={label} hint={hint} fieldKey={column}>
      <Select value={yes ? '1' : '0'} options={FLAG_OPTIONS} onChange={(v) => onChange(setColumn(value, column, v === '1' ? 1 : null))} />
      <UndrawnValue column={column} label={label} value={value} onChange={onChange} drawn={drawnFlag} />
    </Field>
  );
}

function ColumnTextFields({
  fields,
  value,
  onChange,
  base,
}: {
  fields: ColumnTextSpec[];
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  base?: BaseValues | undefined;
}) {
  const blank = useBlankMeaning();
  const techs = useTechOptions();
  const cols = value ?? {};
  const keepText = (column: string) => keepNumber(base, column) ?? blank.choice;
  return (
    <div className="column-grid rj-form-grid rj-auto">
      {fields.map((f) =>
        f.choices ? (
          <ColumnSelectField key={f.column} spec={{ column: f.column, label: f.label, hint: f.hint, noneLabel: f.noneLabel, ...f.choices }} value={value} onChange={onChange} techs={techs} blank={blank.choice} base={base} />
        ) : f.textKey ? (
          <Field key={f.column} label={f.label} hint={f.hint ?? 'The code name of one of the game’s texts, which starts with TXT_KEY_. Do not type the words themselves.'} fieldKey={f.column}>
            <TextKeyInput value={String(cols[f.column] ?? '')} placeholder={keepText(f.column)} onChange={(v) => onChange(setColumn(value, f.column, v))} />
            <UndrawnValue column={f.column} label={f.label} value={value} onChange={onChange} drawn={(v) => v !== null} />
          </Field>
        ) : (
          <Field key={f.column} label={f.label} hint={f.hint} fieldKey={f.column}>
            <TextInput value={String(cols[f.column] ?? '')} placeholder={keepText(f.column)} onChange={(v) => onChange(setColumn(value, f.column, v))} />
            <UndrawnValue column={f.column} label={f.label} value={value} onChange={onChange} drawn={(v) => v !== null} />
          </Field>
        )
      )}
    </div>
  );
}

/**
 * A box for a text key (TXT_KEY_…): monospaced, no spell check, and
 * flagged when what is typed is not a key, since words in a key column show as
 * a missing-text placeholder in the game.
 */
function TextKeyInput({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  const bad = value !== '' && !/^TXT_KEY_[A-Z0-9_]+$/.test(value);
  return (
    <>
      <input
        type="text"
        style={{ fontFamily: 'var(--font-mono)' }}
        aria-label={label}
        spellCheck={false}
        autoCapitalize="characters"
        value={value}
        placeholder={placeholder ?? 'TXT_KEY_…'}
        aria-invalid={bad ? true : undefined}
        onChange={(e) => onChange(e.target.value.trim())}
      />
      {bad && <span className="rj-error">Type the code name of a text: it starts with TXT_KEY_ and has only capital letters, numbers and _.</span>}
    </>
  );
}

function ColumnSelectFields({
  fields,
  value,
  onChange,
  base,
}: {
  fields: ColumnSelectSpec[];
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  base?: BaseValues | undefined;
}) {
  const blank = useBlankMeaning();
  const techs = useTechOptions();
  return (
    <div className="column-grid rj-form-grid rj-auto">
      {fields.map((f) => (
        <ColumnSelectField key={f.column} spec={f} value={value} onChange={onChange} techs={techs} blank={blank.choice} base={base} />
      ))}
    </div>
  );
}

/** One picker bound to a column; a value typed in before it was a picker stays shown and kept. */
function ColumnSelectField({
  spec: f,
  value,
  onChange,
  techs,
  blank,
  base,
}: {
  spec: ColumnSelectSpec;
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  techs: { value: string; label: string }[];
  blank: string;
  base?: BaseValues | undefined;
}) {
  const own = useOwnChoiceOptions(f);
  const refs = useProjectRefs();
  // What is in the text box while it is typed in: a name on the way to a longer one may be one of the choices.
  const [typing, setTyping] = useState<string | undefined>(undefined);
  const stored = (value ?? {})[f.column];
  // "None" (the column set to nothing) is offered where a blank keeps something: an item based on another, or a change to the game's own.
  const none = f.noneLabel && (stored === COLUMN_NONE || blank !== NO_BASE_BLANK.choice) ? [{ value: NONE_OPTION, label: f.noneLabel }] : [];
  const current = stored === COLUMN_NONE && none.length > 0 ? NONE_OPTION : String(stored ?? '');
  // A special session's vote: a game resolution as this mod changes it, offered when its proposer
  // picks nothing; one that now asks for a pick is not, and one that no longer does is added.
  const session = ownChoiceSources(f).includes('sessionResolution');
  const changedPick = session ? new Map(refs.items.filter((i) => i.changes).map((i) => [i.changes!, i.proposer])) : undefined;
  const picksNothing = (type: string) => (changedPick?.get(type) ?? DB_RESOLUTIONS.find((r) => r.type === type)?.proposer) === 'RESOLUTION_DECISION_NONE';
  const backAgain = session
    ? DB_RESOLUTIONS.filter((r) => r.proposer !== 'RESOLUTION_DECISION_NONE' && picksNothing(r.type)).map((r) => ({ value: r.type, label: r.label }))
    : [];
  const options = f.techs ? techs : [...(f.options ?? []).filter((o) => !session || picksNothing(o.value)), ...backAgain];
  // A list that also offers this mod's own items ("Name (this mod)", useOwnChoiceOptions) gets them as a last group.
  const groups = own.length > 0 ? [...(f.groups ?? (options.length > 0 ? [{ label: 'In the game', options }] : [])), { label: 'This mod', options: own }] : f.groups;
  const flat = own.length > 0 ? [] : options;
  const all = [...none, ...options, ...(groups ?? []).flatMap((g) => g.options)];
  const known = all.some((o) => o.value === current);
  // A stored value no longer offered is still shown, in words: a session's vote now asking for a pick says so.
  const staleWords = (v: string) => {
    if (!session) return v;
    const prefix = normalizeTypePrefix(refs.typePrefix);
    const ownName = refs.items.find((i) => i.kind === 'resolution' && componentTypeName('resolution', i, prefix) === v)?.name;
    const name = ownName ? `${ownName.trim() || 'Unnamed'} (this mod)` : (resolutionName(v) ?? v);
    return `${name}, asks for a pick`;
  };
  const kept = current && !known && !f.onlyThese ? [{ value: current, label: staleWords(current) }] : [];
  const labelOf = (v: string) => [...options, ...(groups ?? []).flatMap((g) => g.options)].find((o) => o.value === v)?.label;
  // With groups, the None choice goes in a group of its own at the top, so it is never lost among them.
  const groupsWithNone = groups && none.length > 0 ? [{ label: 'Nothing', options: none }, ...groups] : groups;
  const picker = (
    <Select
      value={f.onlyThese && !known ? '' : current}
      options={[...kept, ...(groups ? [] : none), ...flat]}
      groups={groupsWithNone}
      allowEmpty={keepChoice(base, f.column, labelOf, f.emptyKeeps) ?? blank}
      onChange={(v) => onChange(v === NONE_OPTION ? { ...(value ?? {}), [f.column]: COLUMN_NONE } : setColumn(value, f.column, v))}
    />
  );
  return (
    <Field label={f.label} hint={f.hint} fieldKey={f.column}>
      {f.typed ? (
        <span className="fc-picker-typed" onBlur={() => setTyping(undefined)}>
          {picker}
          <label className="rj-field">
            <span className="rj-name">{f.typed}</span>
            <TextInput
              label={f.typed}
              value={typing ?? (known ? '' : current)}
              onChange={(v) => {
                setTyping(v);
                onChange(setColumn(value, f.column, v.trim()));
              }}
            />
          </label>
        </span>
      ) : f.make ? (
        <div className="fc-picker-typed">
          {picker}
          <MakeForBox choices={f} make={f.make} column={f.column} label={f.label} value={value} onChange={onChange} />
        </div>
      ) : (
        picker
      )}
      {/* A value no choice has; and one set to nothing, where the picker has no choice for that. */}
      <UndrawnValue column={f.column} label={f.label} value={value} onChange={onChange} drawn={(v) => (v === null ? none.length > 0 : !f.onlyThese || all.some((o) => o.value === String(v)))} />
    </Field>
  );
}

const FLAG_OPTIONS = [
  { value: '1', label: 'Yes' },
  { value: '0', label: 'No' },
];

/**
 * A grid of tri-state flags. Each is a dropdown so the three real states stay
 * distinct: "(keep base value)" leaves the column untouched (the value cloned
 * from the base object wins), while "Yes"/"No" write an explicit 1/0 — so an
 * inherited flag (a Missionary's SpreadReligion, a Settler's Found) can be
 * turned off, not just left alone.
 */
export function ColumnFlags({
  flags,
  value,
  onChange,
  base,
}: {
  flags: ColumnFlagSpec[];
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  /** The row it is based on: the blank choice says "Keep (Yes)" or "Keep (No)". */
  base?: BaseValues | undefined;
}) {
  const blank = useBlankMeaning();
  return (
    <div className="column-grid rj-form-grid rj-auto">
      {flags.map((f) => (
        <KeepFlagBox key={f.column} label={f.label} hint={f.hint} column={f.column} value={value} onChange={onChange} keep={keepFlag(base, f.column) ?? blank.choice} />
      ))}
    </div>
  );
}

/** Whether a Yes/No box draws a stored value: 0 or 1 (or its text or boolean). Anything else is said by UndrawnValue. */
const drawnFlag = (v: string | number | boolean | null): boolean => [0, 1, '0', '1', true, false].includes(v as never);

/**
 * The one Yes/No box over a row with a value behind its blank (a base or a game row; ColumnFlags' grid and a placed
 * OwnColumnBox alike): Yes and No write 1 and 0, the blank (`keep`, "Keep (Yes)") keeps that row's value. Another
 * value (2, "maybe": a hand edit) is never shown as the blank: it is said with Remove.
 */
function KeepFlagBox({
  label,
  hint,
  column,
  value,
  onChange,
  keep,
}: {
  label: string;
  hint?: string | undefined;
  column: string;
  value: ExtraColumns | undefined;
  onChange: (v: ExtraColumns) => void;
  keep: string | undefined;
}) {
  const v = value?.[column];
  const current = v === 1 || v === '1' || v === true ? '1' : v === 0 || v === '0' || v === false ? '0' : '';
  return (
    <Field label={label} hint={hint} fieldKey={column}>
      <Select value={current} options={FLAG_OPTIONS} allowEmpty={keep} onChange={(x) => onChange(setColumn(value, column, x === '' ? null : Number(x)))} />
      <UndrawnValue column={column} label={label} value={value} onChange={onChange} drawn={drawnFlag} />
    </Field>
  );
}


/**
 * The "any other column" editor: every column of the item's database table that no box of its editor shows, edited as
 * typed. Columns with a box are left out of the adder so the two never fight; values are written verbatim, so
 * validation flags any column the table does not have.
 */
export function AdvancedColumnsEditor({
  table,
  value,
  onChange,
  managed = [],
  keepManaged,
}: {
  table: string;
  value: Record<string, string | number | boolean | null> | undefined;
  onChange: (changes: Record<string, string | number | boolean | null>) => void;
  /** Columns the editor's dedicated fields already set; kept out of the adder. */
  managed?: string[];
  /** Offer the columns the app writes itself for a new row (MANAGED_COLUMNS): only a tweak does. */
  keepManaged?: boolean | undefined;
}) {
  // The app's own columns are never offered; one already set (an older project)
  // stays listed, so the error about it can be fixed by removing it here.
  const appSets = keepManaged ? [] : [...(MANAGED_COLUMNS[table] ?? [])];
  return (
    <ChangeListEditor
      changes={value ?? {}}
      onChange={onChange}
      exclude={new Set(managed)}
      adderGroups={columnOptionGroups(table, new Set([...managed, ...appSets]))}
      adderLabel="(add another setting…)"
      // A leftover setting in its words, not its code.
      labelOf={(col) => columnLabel(table, col)}
    />
  );
}
