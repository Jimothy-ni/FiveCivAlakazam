/**
 * Unique ability: its name and description, then one fold per goal ("Extra yields",
 * "Military" …). Each fold holds the ability's own boxes for that goal (its free
 * building and free unit, columns of its settings since format 9, placed first), its
 * lists (core/schema/listPlacement.ts: yields, free promotions, … — the five it had
 * as typed lists are lists since format 8, first in their folds) and the Traits
 * columns of the goal's group (src/core/schema/tableFields/traits.ts). A fold says
 * how many of its settings are set, and opens by itself when any is.
 */

import { joinHints } from '../../../../core/hintParts';
import { memo, useCallback, useRef, type ReactNode } from 'react';
import { textOf, withText, type CivilizationComponent, type LinkedEdit } from '../../../../core/types';
import type { OptionGroup } from '../../../../core/schema/catalog';
import { TABLE_FIELDS, columnGroupColumns, type ColumnGroup } from '../../../../core/schema/tableFields';
import { TRAIT_GOALS, TRAIT_OWN_BOXES, type TraitGoal } from '../../../../core/schema/tableFields/traits';
import { UNIT_CLASSES } from '../../../../core/schema/tableFields/choices';
import { traitTypeName } from '../../../../core/ids';
import { listsOn } from '../../../../core/schema/listPlacement';
import { DB_TRAITS_COLUMNS } from '../../../../core/schema/civ5db.generated';
import { BlankMeaning, NO_BASE_BLANK, Field, LazyDisclosure, TextArea, TextInput, type SelectOption } from '../../ui';
import {
  ColumnGroupSection,
  OtherColumnsSection,
  OwnColumnBox,
  PlacedLists,
  setColumn,
  useProjectBuildingOptions,
  useProjectUnitClassOptions,
  useUniqueClassNote,
  useTechOptions,
  useTypePrefix,
} from '../shared';
import { wordsOf } from '../../../../core/schema/tableFields';
import type { ExtraColumns } from '../shared';
import { WithTextCodes } from '../shared/TextCodes';
import { CityBonus } from './CityBonus';
import { GameplayRules } from './GameplayRules';
import { L, modders, traitUpdater, type CivTabProps } from './common';
import { Terms } from '../../terms';

/** A new civilization's ability has no row it is based on, so a blank already means none: no setting is set to nothing ("None"). */
function withoutNone(cols: Record<string, string | number | boolean | null>): Record<string, string | number | boolean> {
  return Object.fromEntries(Object.entries(cols).filter((e): e is [string, string | number | boolean] => e[1] !== null));
}

/** Traits columns with a box this tab places itself (they stay in the groups for a change). */
const OWN_BOX_COLUMNS = TRAIT_OWN_BOXES;

/** A setting of the ability that writes something (0, No and blank do not). */
const written = (v: unknown) => v !== undefined && v !== 0 && v !== false && v !== '' && v !== '0';

/** The boxes (by column) each goal places first, and whether each is set. */
const GOAL_FIELDS: Partial<Record<TraitGoal, { key: string; set: (c: CivilizationComponent) => boolean }[]>> = {
  wonders: [{ key: 'FreeBuilding', set: (c) => written(c.ext.ability.columns.FreeBuilding) }],
  freeUnits: [
    { key: 'FreeUnit', set: (c) => written(c.ext.ability.columns.FreeUnit) },
    { key: 'FreeUnitPrereqTech', set: (c) => written(c.ext.ability.columns.FreeUnitPrereqTech) },
  ],
};

const traitGroups = (): ColumnGroup[] => TABLE_FIELDS.Traits?.groups ?? [];
/** A goal's fold words (its group's label). */
const goalLabel = (goal: TraitGoal): string => traitGroups().find((g) => g.id === goal)?.label ?? goal;
/** The lists the placement (core/schema/listPlacement.ts) puts in a goal's fold, in the order shown. */
const goalTables = (goal: TraitGoal): string[] => listsOn('civilization', 'new', 'ability', goalLabel(goal)).map((p) => p.table);

/** A goal's group less the columns with a typed control here (built once per goal, so a fold's memo can compare it). */
const SHOWN_GROUPS = new Map<TraitGoal, ColumnGroup | undefined>();
function shownGroup(goal: TraitGoal): ColumnGroup | undefined {
  if (!SHOWN_GROUPS.has(goal)) SHOWN_GROUPS.set(goal, buildShownGroup(goal));
  return SHOWN_GROUPS.get(goal);
}
function buildShownGroup(goal: TraitGoal): ColumnGroup | undefined {
  const g = traitGroups().find((x) => x.id === goal);
  if (!g) return undefined;
  const keep = <T extends { column: string }>(specs: T[] | undefined) => specs?.filter((s) => !OWN_BOX_COLUMNS.has(s.column));
  const out = { ...g, numbers: keep(g.numbers), selects: keep(g.selects), texts: keep(g.texts), flags: keep(g.flags) };
  return columnGroupColumns([out]).length > 0 ? out : undefined;
}

/** Every Traits column this tab offers a box for. */
const ALL_COLUMNS = new Set(columnGroupColumns(traitGroups()));

/** Ability settings the project holds that no box here shows (a misspelt or unknown column). */
function leftoverColumns(c: CivilizationComponent, otherFields?: ReadonlySet<string>): string[] {
  // Not another mod's setting its "From" tab draws.
  return Object.keys(c.ext.ability.columns).filter((k) => !ALL_COLUMNS.has(k) && !otherFields?.has(`Traits.${k}`));
}

/** The fields the Unique ability tab holds, for problem markers and "Go to" (its settings with no box only while it has some: then they are drawn). */
export function abilityFields(c: CivilizationComponent, otherFields?: ReadonlySet<string>): string[] {
  return [
    'ext.ability.name',
    'ext.ability.texts.Description',
    ...(leftoverColumns(c, otherFields).length > 0 ? ['ext.ability.columns'] : []),
    ...TRAIT_GOALS.flatMap((goal) => [...(GOAL_FIELDS[goal] ?? []).map((f) => f.key), ...goalTables(goal), ...columnGroupColumns(shownGroup(goal) ? [shownGroup(goal)!] : [])]),
  ];
}

interface GoalFoldProps {
  goal: TraitGoal;
  group: ColumnGroup | undefined;
  component: CivilizationComponent;
  setTrait: (patch: Partial<LinkedEdit>) => void;
  setChildRows: (childRows: CivilizationComponent['lists']) => void;
  otherFields?: ReadonlySet<string> | undefined;
}

/**
 * The body of one goal's fold. Memoised on what it shows (the goal's trait
 * fields, the ability's boxes, the child rows), with setters that never change,
 * so typing the ability's name does not re-render every open fold: with all of
 * them open that cost some 60 ms a keystroke.
 */
const GoalFold = memo(
  function GoalFold({ goal, group, component, setTrait, setChildRows, otherFields }: GoalFoldProps) {
    const techs = useTechOptions();
    // The free unit (by its class) and free building may also be this project's own.
    // This mod's unique units too, by the class they have while everyone's (the box's hint says what the game gives meanwhile).
    const unitClasses = useProjectUnitClassOptions(true);
    const buildings = useProjectBuildingOptions();
    const trait = component.ext.ability;
    const modifiers = trait.columns as ExtraColumns;
    const freeUnitNote = useUniqueClassNote('unit', modifiers.FreeUnit);
    const leftovers = goal === 'rare' ? leftoverColumns(component, otherFields) : [];
    return (
      <div className="fc-fold">
        {ownBoxes(goal, modifiers, (next) => setTrait({ columns: withoutNone(next) }), { techs, unitClasses, buildings, freeUnitNote })}
        <PlacedLists component={component} area="civilization" mode="new" tab="ability" part={goalLabel(goal)} onChildRows={setChildRows} />
        {group && <ColumnGroupSection group={group} value={modifiers} onChange={(next) => setTrait({ columns: withoutNone(next) })} />}
        {goal === 'rare' && leftovers.length > 0 && (
          <div data-field="ext.ability.columns">
            <OtherColumnsSection
              table="Traits"
              value={Object.fromEntries(leftovers.map((k) => [k, modifiers[k]!]))}
              onChange={(kept) => setTrait({ columns: withoutNone({ ...Object.fromEntries(Object.entries(modifiers).filter(([k]) => !leftovers.includes(k))), ...kept }) })}
              // Every other column has a box above, so nothing is offered to add.
              managed={DB_TRAITS_COLUMNS.filter((c) => !leftovers.includes(c))}
              note={<>Settings in the project file that have no box above, under the game’s own names. Correct or remove each one.</>}
            />
          </div>
        )}
      </div>
    );
  },
  (a, b) =>
    a.goal === b.goal &&
    a.group === b.group &&
    a.setTrait === b.setTrait &&
    a.setChildRows === b.setChildRows &&
    a.component.id === b.component.id &&
    a.component.lists === b.component.lists &&
    a.component.ext.ability.columns === b.component.ext.ability.columns &&
    [...(a.otherFields ?? [])].join(' ') === [...(b.otherFields ?? [])].join(' ')
);

/**
 * The boxes a goal places first, before its group's: its free building (a building's Type: the game reads
 * Traits.FreeBuilding as a building), its free unit (a kind of unit, Traits.FreeUnit) and the technology that gives
 * it, columns of the ability's settings (format 9), in the columns' words.
 */
function ownBoxes(
  goal: TraitGoal,
  modifiers: ExtraColumns,
  setModifiers: (next: ExtraColumns) => void,
  { techs, unitClasses, buildings, freeUnitNote }: { techs: SelectOption[]; unitClasses: SelectOption[]; buildings: OptionGroup[]; freeUnitNote?: string | undefined }
): ReactNode {
  const hint = (column: string) => modders(wordsOf('Traits', column).hint, `Traits.${column}`);
  switch (goal) {
    case 'wonders':
      return <OwnColumnBox table="Traits" column="FreeBuilding" value={modifiers} onChange={setModifiers} hint={hint('FreeBuilding')} groups={buildings} allowEmpty="None" />;
    case 'freeUnits': {
      const unitGroups = [{ label: 'In the game', options: UNIT_CLASSES.options ?? [] }, ...(unitClasses.length ? [{ label: 'This mod', options: unitClasses }] : [])];
      const tech = modifiers.FreeUnitPrereqTech;
      return (
        <div className="field-row rj-form-grid rj-auto">
          <OwnColumnBox
            table="Traits"
            column="FreeUnit"
            value={modifiers}
            // Without a free unit there is nothing for the technology to give, so it goes too.
            onChange={(next) => setModifiers(written(next.FreeUnit) ? next : setColumn(next, 'FreeUnitPrereqTech', null))}
            hint={joinHints(hint('FreeUnit'), freeUnitNote)}
            groups={unitGroups}
            allowEmpty="None"
          />
          {written(modifiers.FreeUnit) ? (
            // No blank choice once one is picked: a free unit with no technology is probably never given (game test G8).
            <OwnColumnBox
              table="Traits"
              column="FreeUnitPrereqTech"
              value={modifiers}
              onChange={(next) => written(next.FreeUnitPrereqTech) && setModifiers(next)}
              hint={hint('FreeUnitPrereqTech')}
              options={techs}
              allowEmpty={written(tech) ? undefined : 'Choose a technology…'}
            />
          ) : written(tech) ? (
            // A technology with no free unit gives nothing (and is not written): shown, so it can be cleared.
            <OwnColumnBox table="Traits" column="FreeUnitPrereqTech" value={modifiers} onChange={setModifiers} hint={hint('FreeUnitPrereqTech')} options={techs} allowEmpty="None" />
          ) : (
            <p className="rj-note"><Terms>Choose a free unit first; then choose the technology that gives it.</Terms></p>
          )}
        </div>
      );
    }
    default:
      return null;
  }
}

export function AbilityTab(props: CivTabProps) {
  const { component } = props;
  const prefix = useTypePrefix();
  // Setters that never change (they read the latest props), so the folds' memo holds.
  const latest = useRef(props);
  latest.current = props;
  const setTrait = useCallback((patch: Partial<LinkedEdit>) => traitUpdater(latest.current)(patch), []);
  const setChildRows = useCallback((childRows: CivilizationComponent['lists']) => latest.current.update({ lists: childRows }), []);
  const trait = component.ext.ability;
  const modifiers = trait.columns as ExtraColumns;
  const leftovers = leftoverColumns(component, props.otherFields);

  /** How much of one goal is set: its typed controls, its lists and its group's boxes. */
  const setCount = (goal: TraitGoal, group: ColumnGroup | undefined): number =>
    (GOAL_FIELDS[goal] ?? []).filter((f) => f.set(component)).length +
    goalTables(goal).filter((t) => (component.lists?.[t]?.added?.length ?? 0) > 0).length +
    (group ? columnGroupColumns([group]).filter((col) => modifiers[col] !== undefined && modifiers[col] !== '').length : 0) +
    (goal === 'rare' ? leftovers.length : 0);

  return (
    <>
      <Field label={L('ext.ability.name').label} fieldKey="ext.ability.name" hint={modders(L('ext.ability.name').hint, traitTypeName(component, prefix))}>
        <TextInput
          value={trait.name}
          onChange={(name) => setTrait({ name })}
        />
      </Field>
      <WithTextCodes name={L('ext.ability.texts.Description').label} value={textOf(trait, 'Description')} onChange={(description) => setTrait({ texts: withText(trait.texts, 'Description', description) })}>
        <Field label={L('ext.ability.texts.Description').label} fieldKey="ext.ability.texts.Description" hint={L('ext.ability.texts.Description').hint}>
          <TextArea value={textOf(trait, 'Description')} onChange={(description) => setTrait({ texts: withText(trait.texts, 'Description', description) })} />
        </Field>
      </WithTextCodes>
      <h2>What should your ability do?</h2>
      <p className="rj-note"><Terms>Open a goal and set what you want; leave the rest empty. An empty box adds nothing.</Terms></p>
      <CityBonus key={component.id} component={component} setTrait={setTrait} />
      {/* A blank Traits box writes nothing, so the row keeps the game's default (0 or No). */}
      <BlankMeaning.Provider value={NO_BASE_BLANK}>
        <div className="fc-groups">
          {TRAIT_GOALS.map((goal) => {
            const group = shownGroup(goal);
            const label = goalLabel(goal);
            const count = setCount(goal, group);
            const keys = [...(GOAL_FIELDS[goal] ?? []).map((f) => f.key), ...goalTables(goal), ...(group ? columnGroupColumns([group]) : []), ...(goal === 'rare' ? ['ext.ability.columns'] : [])];
            return (
              <div key={goal} data-fields={keys.join(' ')}>
                <LazyDisclosure summary={label} rememberKey={`Traits:${goal}`} count={count} defaultOpen={count > 0}>
                  {() => <GoalFold goal={goal} group={group} component={component} setTrait={setTrait} setChildRows={setChildRows} otherFields={props.otherFields} />}
                </LazyDisclosure>
              </div>
            );
          })}
        </div>
      </BlankMeaning.Provider>
      {/* After the plain goals: its effects during play, the game's tables first, then what runs as a script (core/gameplay.ts). */}
      <GameplayRules key={`effects-${component.id}`} component={component} update={props.update} />
    </>
  );
}
