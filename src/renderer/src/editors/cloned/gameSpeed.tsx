/**
 * What the game speed editor adds to the shared cloned-kind shell.
 *
 * Basics: "Overall speed" (one percent for every pace the game's speeds scale
 * together), "Game length" (the calendar, GameSpeed_Turns, step by step), then
 * the six pacing percents (the table's `pace` group). Costs and Timing are the
 * table's goal groups (src/core/schema/tableFields/gameSpeeds.ts).
 */

import { useState } from 'react';
import { PLACED_LISTS } from '../../../../core/schema/baseRows';
import { childTableSpec } from '../../../../core/schema/childTables';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { calendar, calendarSpans, itemCalendar, rowsOf, sameSteps, startYearOf, stepsOf, stepWords, stretchSteps, TOTAL_TURNS_WORDS, yearWords, type CalendarStep } from '../../../../core/schema/gameSpeedCalendar';
import { isTweak, type ChildRowsEdit } from '../../../../core/types';
import { useAppState } from '../../state';
import { OVERALL_SPEED_COLUMNS } from '../../../../core/schema/tableFields/gameSpeeds';
import { TABLE_FIELDS } from '../../../../core/schema/tableFields';
import { Field, NumberInput } from '../../ui';
import { ColumnGroupSection, withChildEdit } from '../shared';
import { useFocusAfterRemove } from '../shared/fieldEditors';
import { removeKeepingFocus } from '../shared/columns';
import { normalizeTypePrefix } from '../../../../core/ids';
import { UndoNote, useReplaced } from '../shared/choiceUndo';
import type { Hook, HookProps } from '../hooks';
import { Terms } from '../../terms';

const L = (key: string) => fieldLabel('gameSpeed', key) ?? { label: key };
const TURNS = 'GameSpeed_Turns';
const STEP = PLACED_LISTS.GameSpeed_Turns!;

/** The six pacing percents (the table's `pace` group), on Basics under "Game length". */
const pace = () => TABLE_FIELDS.GameSpeeds!.groups.find((g) => g.id === 'pace')!;

const PACE_UNDO = Symbol('every pacing percent');
const CALENDAR_UNDO = Symbol('the calendar');

/** "Overall speed": one percent written to every pace the game's speeds scale together. */
function OverallSpeed({ cols, setCols }: HookProps) {
  const [value, setValue] = useState<number | null>(null);
  const paces = (from: HookProps['cols']): HookProps['cols'] => Object.fromEntries(OVERALL_SPEED_COLUMNS.filter((c) => from[c] !== undefined).map((c) => [c, from[c]!]));
  const replaced = useReplaced(PACE_UNDO, paces(cols));
  const apply = () => {
    if (value === null) return;
    const next = { ...cols };
    for (const c of OVERALL_SPEED_COLUMNS) next[c] = value;
    replaced.replace(paces(next), `Every pacing percent is now ${value}.`);
    setCols(next);
  };
  return (
    <Field label={L('overallSpeed').label} fieldKey="overallSpeed" hint={L('overallSpeed').hint}>
      <div className="fc-box-and-button">
        <NumberInput value={value} allowEmpty integer min={1} placeholder="For example 200" onChange={setValue} />
        <button type="button" className="rj-btn rj-secondary rj-small" disabled={value === null} onClick={apply}>
          Set every pacing percent
        </button>
      </div>
      <UndoNote
        said={replaced.said}
        button="Undo: put back the percents"
        onUndo={(button) => {
          button.closest('.rj-field')?.querySelector<HTMLElement>('input')?.focus();
          const rest = Object.fromEntries(Object.entries(cols).filter(([c]) => !(OVERALL_SPEED_COLUMNS as readonly string[]).includes(c)));
          setCols({ ...rest, ...replaced.back() });
        }}
      />
    </Field>
  );
}

/**
 * "Game length": the calendar (GameSpeed_Turns), step by step. Each step's turns and months per turn can be set, a step
 * added or removed, and the whole stretched or shrunk to a total; a table shows each step's turns and years and the end
 * year. The calendar is written whole, in this order (a placed list), from what the item starts with as the generator
 * keeps it (itemCalendar: a new speed's base, this mod's own included; a change's game speed after this mod's earlier
 * changes). Used by a new speed (Basics) and a change to a game speed (its list's hook, `gameSpeed.calendar`).
 */
function GameLength({ component, update, baseName, rowWords }: Pick<HookProps, 'component' | 'update' | 'baseName' | 'rowWords'>) {
  const project = useAppState().state.project ?? undefined;
  const startYear = startYearOf(project);
  const { start: startRows, steps } = itemCalendar(component, project, normalizeTypePrefix(project?.properties.typePrefix));
  const start = stepsOf(startRows);
  const [total, setTotal] = useState<number | null>(null);
  // What the last Stretch said, with the calendar and total it was said of: shown only while both are unchanged, so an
  // edit of a step, a reset or another total never leaves it contradicting the table.
  const [said, setSaid] = useState<{ words: string; of: CalendarStep[]; total: number | null } | undefined>(undefined);
  const change = isTweak(component);
  const replaced = useReplaced<{ steps?: ChildRowsEdit | undefined }>(CALENDAR_UNDO, { steps: component.lists?.[TURNS] });
  // `words`: every step is written over at once, and can be put back.
  const write = (next: CalendarStep[], words?: string) => {
    // Each step keeps its other columns (another mod's settings on it: CalendarStep `extra`).
    const same = sameSteps(next, start);
    const edit = same
      ? undefined
      : {
          // The whole calendar is its own: the steps it starts from go, these are written in order.
          ...(startRows.length ? { removed: startRows.map((r) => ({ [STEP]: r[STEP]! })) } : {}),
          added: rowsOf(next),
        };
    const lists = withChildEdit(component.lists, TURNS, edit);
    if (words) replaced.replace({ steps: lists?.[TURNS] }, words);
    update({ lists });
  };
  const setStep = (i: number, patch: Partial<CalendarStep>) => write(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const stretch = (keep: 'months' | 'years') => {
    if (!total) return;
    const before = calendar(steps, startYear);
    const out = stretchSteps(steps, total, keep);
    if (!out) {
      const live = steps.filter((s) => s.turns > 0).length;
      setSaid({ words: `A total of ${total} turns is too few: each of the ${live} steps with turns keeps at least one. Type a total of ${live} or more, or remove a step.`, of: steps, total });
      return;
    }
    write(out.steps, 'Every step of the calendar was changed.');
    const after = calendar(out.steps, startYear);
    const words =
      keep === 'months'
        ? `Now ${after.turns} turns; the end year moved from ${yearWords(before.endYear)} to ${yearWords(after.endYear)}.`
        : out.drift === 0
          ? `Now ${after.turns} turns, still ending in ${yearWords(after.endYear)}${out.steps.length > steps.length ? '; the last step was split in two, with turns one month longer first, so the game still ends in the same year' : ''}.`
          : `Now ${after.turns} turns. A turn cannot be shorter than a month, so the end moved from ${yearWords(before.endYear)} to ${yearWords(after.endYear)}.`;
    setSaid({ words, of: out.steps, total });
  };
  const focus = useFocusAfterRemove('button[aria-label^="Remove step"]');
  const saidNow = said && said.total === total && sameSteps(said.of, steps) ? said.words : '';
  const cal = calendar(steps, startYear);
  const spans = calendarSpans(steps, startYear);
  const own = (component.lists?.[TURNS]?.added?.length ?? 0) > 0 || (component.lists?.[TURNS]?.removed?.length ?? 0) > 0;
  const last = steps.at(-1);
  // Whose calendar it starts from: a new speed's base, or the game speed a change edits (after this mod's earlier changes).
  const whose = change ? `${rowWords || 'this game speed'} without this change` : baseName || 'the speed it is based on';
  return (
    <Field compound label={L(TURNS).label} fieldKey={TURNS} hint={`${childTableSpec(TURNS)?.hint} (Modders: ${TURNS})`}>
      <div className="fc-through" ref={focus.ref}>
      {steps.length === 0 && !own ? (
        <p className="rj-note"><Terms>The speed it is based on has no calendar to start from. Add steps here for a calendar of its own.</Terms></p>
      ) : (
        <p className="rj-note" role="status">
          About {cal.words}.{own ? '' : ` This is the calendar of ${whose}.`}
        </p>
      )}
      {steps.length > 0 && (
        <div className="rj-table-wrap">
          <table className="rj-table fc-steps" aria-label="Steps of the calendar">
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Turns</th>
                <th scope="col">Months per turn</th>
                <th scope="col">Years</th>
                <th scope="col">
                  <span className="rj-visually-hidden">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {spans.map((s, i) => (
                <tr key={i} data-field={`${TURNS}.${i + 1}`}>
                  <th scope="row">{i + 1}</th>
                  <td>
                    <NumberInput value={s.turns} integer min={0} label={`Turns of step ${i + 1}`} onChange={(v) => setStep(i, { turns: v ?? 0 })} />
                  </td>
                  <td>
                    <NumberInput value={s.months} integer min={1} label={`Months per turn of step ${i + 1}`} onChange={(v) => setStep(i, { months: v ?? 1 })} />
                    <div className="rj-note"><Terms>{stepWords(s.months)}</Terms></div>
                  </td>
                  <td>
                    {s.turns > 0 ? (
                      <>
                        <span className="fc-steps-year">{yearWords(s.firstYear)}</span> to <span className="fc-steps-year">{yearWords(s.lastYear)}</span>
                        <div className="rj-note">
                          <Terms>turns {s.firstTurn} to {s.lastTurn}</Terms>
                        </div>
                      </>
                    ) : (
                      <span className="rj-note"><Terms>{i === steps.length - 1 ? 'No turns of its own: its months per turn are used if play goes on past the end' : 'No turns: adds nothing'}</Terms></span>
                    )}
                  </td>
                  <td>
                    <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Remove step ${i + 1}`} onClick={() => { write(steps.filter((_, j) => j !== i)); focus.after(i); }}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {last && (
        <p className="rj-note">
          <Terms>Turn 0 is {yearWords(startYear)}. The game expects to end at turn {cal.turns}, in {yearWords(cal.endYear)}. Played on past it, every turn keeps the last step’s length: {stepWords(last.months).toLowerCase()}. {TOTAL_TURNS_WORDS}</Terms>
        </p>
      )}
      <div className="fc-buttons fc-steps-add">
        <button type="button" className="rj-add" data-adder onClick={() => write([...steps, { months: last?.months ?? 12, turns: 10 }])}>
          Add a step
        </button>
        {own && start.length > 0 && (
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => removeKeepingFocus(e.currentTarget, () => write(start, `This is the calendar of ${whose} again.`))}>
            Use the calendar of {whose}
          </button>
        )}
      </div>
      </div>
      {steps.length > 0 && (
        <>
          <div className="fc-steps-total">
            <Field label="Total turns">
              <NumberInput value={total} allowEmpty integer min={1} label="Total turns" placeholder={`${cal.turns}`} onChange={setTotal} />
            </Field>
            <div className="fc-buttons">
              <button type="button" className="rj-btn rj-secondary rj-small" disabled={!total} onClick={() => stretch('months')}>
                Stretch or shrink every step, keeping its months per turn
              </button>
              <button type="button" className="rj-btn rj-secondary rj-small" disabled={!total} onClick={() => stretch('years')}>
                Stretch or shrink every step, keeping its years
              </button>
            </div>
          </div>
          <p className="rj-note">
            <Terms>Keeping months per turn: each step covers more years (or fewer), so the end year moves. Keeping its years: each step’s months per turn change instead, so each step and the game end when they did.</Terms>
          </p>
          {saidNow && (
            <p className="rj-note" role="status">
              {saidNow}
            </p>
          )}
        </>
      )}
      <UndoNote
        said={replaced.said}
        button="Undo: put back the calendar"
        onUndo={(button) => {
          button.closest('.rj-field')?.querySelector<HTMLElement>('input, button:not(.rj-help)')?.focus();
          update({ lists: withChildEdit(component.lists, TURNS, replaced.back().steps) });
        }}
      />
    </Field>
  );
}

function SpeedBasics(props: HookProps) {
  return (
    <>
      <OverallSpeed {...props} />
      <GameLength {...props} />
      <h2>Pacing</h2>
      <ColumnGroupSection group={pace()} value={props.cols} onChange={props.setCols} base={props.base} />
    </>
  );
}

export const hooks: Record<string, Hook> = {
  'gameSpeed.basics': { render: (p) => <SpeedBasics {...p} /> },
  // A change to a game speed: its calendar drawn the same way, where its list is placed (changeListPlacement.ts).
  'gameSpeed.calendar': { list: (p) => () => <GameLength {...p} /> },
};
