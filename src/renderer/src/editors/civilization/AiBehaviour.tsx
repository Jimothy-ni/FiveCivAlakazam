/**
 * AI behaviour: what only computer players use: the religion it founds, what it focuses on (leader
 * flavours), its personality, and its attitudes toward other civilizations and city-states. Each
 * personality, goal and attitude starts at a typical setting. All but the personality are lists since
 * format 8: the religion is the list's one choice, a goal or attitude a box per row (every one starts
 * at 5, the list's starting rows; a box set replaces it).
 */

import { baseLeaderRangeWords, baseLeaderSpan, COMMON_LEADER_FLAVORS, LEADER_FLAVOR_GUIDANCE, MAJOR_CIV_APPROACHES, MINOR_CIV_APPROACHES, PERSONALITY_FIELDS } from '../../../../core/schema/civ5data';
import { Field, NumberInput } from '../../ui';
import { useShowGameNames } from '../../gameNames';
import { FlavorsEditor, ListField, removeKeepingFocus, withChildEdit } from '../shared';
import { StrayRows } from '../shared/ListPresentations';
import { childTableSpec } from '../../../../core/schema/childTables';
import { keepingOtherColumns } from '../../../../core/schema/childTables/present';
import { wordsOf } from '../../../../core/schema/tableFields';
import { leaderValue } from '../../../../core/factory';
import { LEADER_GOALS } from '../../../../core/validate/leaderRangeRules';
import { leaderWeights } from '../../../../core/schema/civilizationLists';
import type { CivilizationComponent } from '../../../../core/types';
import { WORDS } from '../../../../core/vocabulary';
import { L, leaderUpdater, modders, type CivTabProps } from './common';
import { Terms } from '../../terms';

export const AI_FIELDS = ['Civilization_Religions', 'Leaders', ...PERSONALITY_FIELDS.map((f) => `Leaders.${f.column}`), 'Leader_Flavors', 'Leader_MajorCivApproachBiases', 'Leader_MinorCivApproachBiases'];

type WeightList = 'Leader_Flavors' | 'Leader_MajorCivApproachBiases' | 'Leader_MinorCivApproachBiases';
const WEIGHT_COLUMNS: Record<WeightList, [string, string]> = {
  Leader_Flavors: ['FlavorType', 'Flavor'],
  Leader_MajorCivApproachBiases: ['MajorCivApproachType', 'Bias'],
  Leader_MinorCivApproachBiases: ['MinorCivApproachType', 'Bias'],
};

/** Its lists with the rows of a goal or attitude list set to `weights` (a blank box: no row, so the starting 5 stays). */
function withWeights(c: CivilizationComponent, table: WeightList, weights: Partial<Record<string, number>>): CivilizationComponent['lists'] {
  const [key, value] = WEIGHT_COLUMNS[table];
  // A row with no goal (a hand edit, shown below the boxes with Remove) stays until it is removed there.
  const blank = (c.lists?.[table]?.added ?? []).filter((r) => typeof r[key] !== 'string' || !r[key]);
  const rows = Object.entries(weights)
    .filter((e): e is [string, number] => e[1] !== undefined && e[1] !== null)
    .map(([type, n]) => ({ [key]: type, [value]: n }));
  const added = [...keepingOtherColumns(childTableSpec(table)!, c.lists?.[table]?.added, rows), ...blank];
  return withChildEdit(c.lists, table, added.length ? { ...(c.lists?.[table] ?? {}), added } : undefined);
}

/** "The game’s own leaders use 2 to 8": the span of a list among the game's own leaders, measured (DB_LEADER_RANGES). */
const spanWords = (table: WeightList) => `The game’s own leaders use ${baseLeaderSpan(table).min} to ${baseLeaderSpan(table).max}`;
const PERSONALITY_SPAN = baseLeaderSpan('Leaders', PERSONALITY_FIELDS.map((f) => f.column));

/** A blank attitude or goal box: the generator writes the neutral 5. */
const TYPICAL = `${WORDS.noBase} (5)`;

/** The leader's common goals, kept out of the "Other goals" adder so none is offered twice. */
const COMMON_GOALS = new Set(COMMON_LEADER_FLAVORS.map((f) => f.type));

/** A grid of attitude boxes (0 to 20; blank is 5). */
function ApproachGrid({
  approaches,
  value,
  listLabel,
  table,
  onChange,
}: {
  /** The list, whose key each box is filed under for "Go to" ('Leader_MajorCivApproachBiases.MAJOR_CIV_APPROACH_WAR'). */
  table: string;
  approaches: { type: string; label: string; hint: string }[];
  /** The list's words, so each box's name says which list it is in (both lists have "Friendly"). */
  listLabel: string;
  value: Partial<Record<string, number>>;
  onChange: (v: Partial<Record<string, number>>) => void;
}) {
  const set = (type: string, v: number | null) => {
    const next = { ...value };
    if (v === null) delete next[type];
    else next[type] = v;
    onChange(next);
  };
  return (
    <div className="trait-grid rj-form-grid rj-auto">
      {approaches.map((a) => (
        <Field key={a.type} label={a.label} hint={a.hint}>
          {/* Keyed inside the box's field (both lists have "Friendly"), so "Go to" lands on this box. */}
          <span className="fc-through" data-field={`${table}.${a.type}`}>
            <NumberInput label={`${a.label}, in ${listLabel}`} value={value[a.type] ?? null} allowEmpty integer min={0} max={20} placeholder={TYPICAL} onChange={(v) => set(a.type, v)} />
          </span>
        </Field>
      ))}
    </div>
  );
}

/** The rows of a leader's list its boxes cannot show (no goal, an attitude the game does not have), each with Remove. */
function Strays({ component, update, table, drawn }: CivTabProps & { table: WeightList; drawn?: readonly string[] }) {
  const spec = childTableSpec(table);
  if (!spec) return null;
  return (
    <StrayRows
      spec={spec}
      edit={component.lists?.[table]}
      kept={[]}
      listLabel={L(table).label}
      drawnValue={drawn ? (v) => drawn.includes(v) : () => true}
      onChange={(next) => update({ lists: withChildEdit(component.lists, table, next) })}
    />
  );
}

export function AiBehaviourTab({ component, update }: CivTabProps) {
  const names = useShowGameNames();
  const flavours = leaderWeights(component, 'Leader_Flavors');
  // The goals every game leader sets and this one leaves blank (each written as 5).
  const blank = LEADER_GOALS.filter((t) => flavours[t] === undefined);
  const setWeights = (table: WeightList) => (weights: Partial<Record<string, number>>) => update({ lists: withWeights(component, table, weights) });
  return (
    <>
      <p className="fc-intro"><Terms>Choose a preferred religion if a computer player may have this civilization. The other settings start at typical values.</Terms></p>
      <ListField component={component} table="Civilization_Religions" onChildRows={(childRows) => update({ lists: childRows })} />

      <details className="rj-disclosure" data-field="Leader_Flavors">
        <summary>{L('Leader_Flavors').label}</summary>
        <div className="rj-body fc-fold">
          <p className="rj-note"><Terms>{names ? modders(LEADER_FLAVOR_GUIDANCE, 'Leader_Flavors') : LEADER_FLAVOR_GUIDANCE}</Terms></p>
          <div className="trait-grid rj-form-grid rj-auto">
            {COMMON_LEADER_FLAVORS.map((f) => (
              <Field key={f.type} label={f.label} hint={f.hint} fieldKey={`Leader_Flavors.${f.type}`}>
                <NumberInput
                  value={flavours[f.type] ?? null}
                  allowEmpty
                  integer
                  min={0}
                  placeholder={TYPICAL}
                  onChange={(v) => {
                    const next: Partial<Record<string, number>> = { ...flavours };
                    if (v === null) delete next[f.type];
                    else next[f.type] = v;
                    setWeights('Leader_Flavors')(next);
                  }}
                />
              </Field>
            ))}
          </div>
          {blank.length > 1 && (
            <p className="rj-note">
              <Terms>{blank.length} goals are empty, so the mod gives each 5, an ordinary amount. To see them all and change the ones you want:{' '}
              <button
                type="button"
                className="rj-btn rj-secondary rj-small"
                onClick={(e) => {
                  // The button goes with the blanks: focus stays in the fold, on its first box.
                  e.currentTarget.closest('details')?.querySelector<HTMLElement>('input')?.focus();
                  setWeights('Leader_Flavors')({ ...flavours, ...Object.fromEntries(blank.map((t) => [t, 5])) });
                }}
              >
                Fill in empty goals with 5
              </button></Terms>
            </p>
          )}
          <h3>Other goals</h3>
          <FlavorsEditor
            value={flavours}
            onChange={setWeights('Leader_Flavors')}
            exclude={COMMON_GOALS}
            typical={`${spanWords('Leader_Flavors')}; each box says what they use for it. Higher means computer players want it more.`}
            fieldKeyOf={(t) => `Leader_Flavors.${t}`}
            hintOf={(t) => baseLeaderRangeWords('Leader_Flavors', t) || undefined}
          />
          <Strays component={component} update={update} table="Leader_Flavors" />
        </div>
      </details>

      {/* Its leader's personality: columns of its Leaders row (`leaderChanges`, format 9), in the columns' words; a box
          shows the new leader's starting value until it is set. */}
      <details className="rj-disclosure" data-field="Leaders">
        <summary>{L('personality').label}</summary>
        <div className="rj-body fc-fold">
          <p className="rj-note"><Terms>From 1 (low) to 12 (high). The game’s own leaders use {PERSONALITY_SPAN.min} to {PERSONALITY_SPAN.max}; 5 is typical. Each box says what they use for it.</Terms></p>
          <div className="personality-grid rj-form-grid rj-auto">
            {PERSONALITY_FIELDS.map((f) => {
              const words = wordsOf('Leaders', f.column);
              const own = component.ext.leader.columns?.[f.column];
              const shown = leaderValue(component, f.column);
              return (
                <Field key={f.column} label={words.label} hint={words.hint} fieldKey={`Leaders.${f.column}`}>
                  <NumberInput
                    value={typeof shown === 'number' ? shown : null}
                    integer
                    min={1}
                    max={12}
                    onChange={(v) => v !== null && leaderUpdater({ component, update })({ columns: { ...component.ext.leader.columns, [f.column]: v } })}
                  />
                  {own !== undefined && typeof own !== 'number' && (
                    // A value the box cannot show (a hand edit): said, with a way back to the starting value.
                    <span className="rj-note">
                      <Terms>Holds {own === null ? 'nothing' : `“${String(own)}”`}, which this box cannot show.{' '}
                      <button
                        type="button"
                        className="rj-btn rj-secondary rj-small"
                        aria-label={`Remove the value of ${words.label}`}
                        onClick={(e) =>
                          removeKeepingFocus(e.currentTarget, () => leaderUpdater({ component, update })({ columns: Object.fromEntries(Object.entries(component.ext.leader.columns).filter(([k]) => k !== f.column)) }))
                        }
                      >
                        Remove
                      </button></Terms>
                    </span>
                  )}
                </Field>
              );
            })}
          </div>
        </div>
      </details>

      <details className="rj-disclosure" data-field="Leader_MajorCivApproachBiases">
        <summary>{L('Leader_MajorCivApproachBiases').label}</summary>
        <div className="rj-body fc-fold">
          <p className="rj-note"><Terms>How likely it is to take each attitude: higher is more likely, empty: 5. {spanWords('Leader_MajorCivApproachBiases')}; each box says what they use for it.</Terms></p>
          <ApproachGrid approaches={MAJOR_CIV_APPROACHES} table="Leader_MajorCivApproachBiases" listLabel={L('Leader_MajorCivApproachBiases').label} value={leaderWeights(component, 'Leader_MajorCivApproachBiases')} onChange={setWeights('Leader_MajorCivApproachBiases')} />
          <Strays component={component} update={update} table="Leader_MajorCivApproachBiases" drawn={MAJOR_CIV_APPROACHES.map((a) => a.type)} />
        </div>
      </details>

      <details className="rj-disclosure" data-field="Leader_MinorCivApproachBiases">
        <summary>{L('Leader_MinorCivApproachBiases').label}</summary>
        <div className="rj-body fc-fold">
          <p className="rj-note"><Terms>How likely it is to take each attitude: higher is more likely, empty: 5. {spanWords('Leader_MinorCivApproachBiases')}; each box says what they use for it.</Terms></p>
          <ApproachGrid approaches={MINOR_CIV_APPROACHES} table="Leader_MinorCivApproachBiases" listLabel={L('Leader_MinorCivApproachBiases').label} value={leaderWeights(component, 'Leader_MinorCivApproachBiases')} onChange={setWeights('Leader_MinorCivApproachBiases')} />
          <Strays component={component} update={update} table="Leader_MinorCivApproachBiases" drawn={MINOR_CIV_APPROACHES.map((a) => a.type)} />
        </div>
      </details>
    </>
  );
}
