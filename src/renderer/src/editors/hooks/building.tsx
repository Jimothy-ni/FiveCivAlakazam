/**
 * A new building's hooks (its layout is data, src/core/schema/editorLayout.ts): who can build it, its
 * cost and upkeep as a building only given free has them, the pickers of its own boxes, its placement rules, the
 * wonder notes, and its lists drawn their own way (yield modifiers and sea resource yields as a box per yield,
 * per-citizen yields, the domains' amounts, "in every city").
 */

import { joinHints } from '../../../../core/hintParts';
import { useEffect, useState } from 'react';
import { useFocusAfterRemove } from '../shared/fieldEditors';
import type { BuildingComponent, ChildRowsEdit, YieldKey } from '../../../../core/types';
import { wordsOf } from '../../../../core/schema/tableFields';
import { BUILDING_PLACEMENTS, YIELD_TYPES } from '../../../../core/schema/civ5data';
import { BUILDING_BY_TYPE } from '../../../../core/schema/catalog';
import { listRowWords } from '../../../../core/generate/childRows';
import { childTableSpec, choiceLabel } from '../../../../core/schema/childTables';
import { keptEffects } from '../../../../core/itemView';
import { citizensPerPoint, keyedAmounts, keyedAmountsEdit } from '../../../../core/schema/childTables/buildings';
import { CITY_RATE_YIELDS } from '../../../../core/schema/childTables/someYields';
import { PLACEMENT_COLUMN_FLAGS } from '../../../../core/schema/tableFields/buildings';
import { BUILDING_CLASSES, DOMAINS } from '../../../../core/schema/tableFields/choices';
import { WORDS } from '../../../../core/vocabulary';
import { possessive } from '../../../../core/format';
import { Field, LazyDisclosure, NumberInput, RemoveButton, Select } from '../../ui';
import { AvailabilityPicker, BUILDING_OPTION_GROUPS, ColumnFlags, GREAT_WORK_SLOT_OPTIONS, keepFlag, keepPlaceholder, OwnColumnBox, setColumn, SPECIALIST_OPTIONS, YieldChangesEditor, useOwnChoiceOptions, useProjectBuildingClassOptions, useFreeBuildingGroups, useUniqueClassNote, UndrawnValue, useGoToField, useTechOptions, withChildEdit } from '../shared';
import type { AvailabilityMode, ExtraColumns } from '../shared';
import { useChoiceUndo } from '../shared/choiceUndo';
import type { BaseValues } from '../../../../core/schema/baseRows';
import { textOf } from '../../../../core/types';
import { showsWonderPicture } from '../../../../core/wonderPicture';

import type { BasedOnChoices, Hook, HookProps } from './index';
import { Terms } from '../../terms';

/** A column's words, from the one word source (tableFields/buildings.ts). */
const C = (column: string) => wordsOf('Buildings', column);
/** A child table's label and hint (childTables/buildings.ts). */
const T = (table: string) => ({ label: childTableSpec(table)?.label ?? table, hint: childTableSpec(table)?.hint });

/** This mod's other buildings by their class: a building never needs itself first. */
const OWN_BUILDING_CLASSES = { own: ['buildingClass' as const] };
/** The three unit domains of the Land/Sea/Air boxes. */
const UNIT_DOMAINS = (DOMAINS.options ?? []).filter((d) => ['DOMAIN_LAND', 'DOMAIN_SEA', 'DOMAIN_AIR'].includes(d.value));

/** The technology box of a building only given free, left blank: what the export writes (no technology). */
const FREE_ONLY_NO_TECH = 'None: it is given free at once';
/**
 * The upkeep hint of a building only given free (read in the game's code; game test G475): the
 * game charges upkeep only for a building placed as a built one (CvBuildingClasses.cpp 2549-2552): a civilization's
 * starting buildings (Civilization_FreeBuildingClasses, CvCity.cpp 538) and this mod's scripts (an effect during play,
 * a building given in a captured city), never one it gives free itself (SetNumFreeBuilding, 2747-2773: a
 * civilization's ability, a policy, another building). Choosing "Only given free" sets the box to 0 (Availability).
 */
const FREE_ONLY_MAINTENANCE_HINT =
  'Gold paid every turn, in each city that has the building. Choosing “Nobody (only given free)” sets it to 0.\nThe game charges nothing for a building it gives free itself (from a civilization’s ability, a policy or another building), but one among a civilization’s starting buildings, or one this mod gives during play or in a captured city, is charged like a built one.';

const buildingOf = (p: HookProps) => p.component as BuildingComponent;
/** A number of the base as it copies it (AreaEditor's overlay of this mod's changes), else the catalogue's; undefined when none. */
const baseNumber = (p: HookProps, column: 'Cost' | 'GoldMaintenance'): number | undefined => {
  const v = p.base?.[column];
  if (typeof v === 'number') return v;
  const b = BUILDING_BY_TYPE.get(buildingOf(p).row.new);
  return column === 'Cost' ? b?.cost : b?.goldMaintenance;
};
const modeOf = (p: HookProps) => buildingOf(p).ext.availability.mode;

/** One table's edit replaced, its order kept (the one way, withChildEdit). */
const setChild = (p: HookProps, table: string, edit: ChildRowsEdit | undefined) => p.setChildRows(withChildEdit(p.component.lists, table, edit));
/** The rows of a copied table a building starts with, as it copies them (with this mod's changes to its base): none with no copied effects. */
const keepRows = (p: HookProps, table: string) => p.view.keptRows(table);
/** The yields of a copied table it starts with, as {@link keepRows} (its boxes keep 0 with no copied effects); none with no base row. */
const keepYields = (p: HookProps, table: string): Partial<Record<YieldKey, number>> | undefined => {
  if (!p.base) return undefined;
  const out: Partial<Record<YieldKey, number>> = {};
  // The amount is the row's one number besides its yield (Yield, YieldChange), as the game's rows are read (baseYields).
  for (const r of keepRows(p, table)) {
    const amount = Object.entries(r).find(([k, v]) => k !== 'YieldType' && typeof v === 'number')?.[1];
    if (typeof r.YieldType === 'string' && typeof amount === 'number') out[r.YieldType as YieldKey] = amount;
  }
  return out;
};

const FREE_UPKEEP = Symbol('upkeep set by “only given free”');

function Availability({ p }: { p: HookProps }) {
  const component = buildingOf(p);
  // Only given free: the base's effects it keeps apply in every city it is given to. Said here, at the
  // choice, with the one switch that leaves them out ("Start with no copied effects") and a way to keep them on
  // purpose (as rows of its own); validation says it too until one is chosen.
  const kept = component.ext.availability.mode === 'freeOnly' ? keptEffects(p.view) : [];
  const keptWords = kept.flatMap((l) => {
    const spec = childTableSpec(l.table);
    return spec ? l.rows.map((r) => listRowWords(component, spec, r, p.view)) : [];
  });
  const base = p.baseName || 'the building it is based on';
  const goTo = useGoToField();
  // "Only given free" set the blank upkeep box to 0: another choice takes that 0 out again, while the item is open.
  const [zeroed, rememberZero] = useChoiceUndo<true>(FREE_UPKEEP);
  const isBlank = component.columns.GoldMaintenance === undefined || component.columns.GoldMaintenance === '';
  // Another upkeep typed since: a 0 typed after that is the person's own, and stays.
  const forget = zeroed && component.columns.GoldMaintenance !== 0;
  useEffect(() => {
    if (forget) rememberZero(null);
  });
  /** Its columns with the upkeep that goes with who can build it now. */
  const upkeepFor = (m: AvailabilityMode): Partial<BuildingComponent> => {
    const was = component.ext.availability.mode;
    if (m === 'freeOnly' && was !== 'freeOnly' && isBlank) {
      // As the bonus button's building has it: a blank keeps the base's upkeep, which a project saved before keeps meaning.
      rememberZero(true);
      return { columns: { ...component.columns, GoldMaintenance: 0 } };
    }
    if (m !== 'freeOnly' && was === 'freeOnly') {
      rememberZero(null);
      if (zeroed && component.columns.GoldMaintenance === 0) return { columns: setColumn(component.columns as ExtraColumns, 'GoldMaintenance', null) };
    }
    return {};
  };
  return (
    <>
    <AvailabilityPicker
      component={component}
      onChange={(m: AvailabilityMode, civ) =>
        p.update({
          ext: {
            ...component.ext,
            availability:
              m === 'unique' ? { mode: 'unique', civilizationComponentId: civ } : m === 'wonder' ? { mode: 'wonder' } : m === 'national' ? { mode: 'national' } : m === 'freeOnly' ? { mode: 'freeOnly' } : { mode: 'everyone' },
          },
          ...upkeepFor(m),
        } as Partial<BuildingComponent>)
      }
    />
    {keptWords.length > 0 && (
      <div className="fc-groups">
        <p className="rj-note"><Terms>{`It keeps ${possessive(base)} ${keptWords.length > 2 ? `${keptWords.length} effects in every city it is given to.` : `effects in every city it is given to: ${keptWords.join('; ')}.`}`}</Terms></p>
        <div className="fc-buttons">
        <button
          type="button"
          className="rj-btn rj-secondary rj-small"
          onClick={() => {
            p.update({ row: { ...component.row, noCopiedEffects: true } } as Partial<BuildingComponent>);
            // The button goes with the effects: focus moves to the switch it turned on.
            setTimeout(() => goTo('row.noCopiedEffects'), 0);
          }}
        >
          Start with none of them
        </button>{' '}
        <button
          type="button"
          className="rj-btn rj-secondary rj-small"
          onClick={() => {
            // Kept on purpose: each becomes a row of its own (what a row's Change does), so validation stops asking.
            const lists = kept.reduce<BuildingComponent['lists']>((acc, l) => {
              const edit = acc?.[l.table] ?? {};
              return withChildEdit(acc, l.table, { ...edit, added: [...(edit.added ?? []), ...l.rows.map((r) => ({ ...r }))] });
            }, component.lists);
            p.setChildRows(lists);
            setTimeout(() => goTo('ext.availability'), 0);
          }}
        >
          Keep them in every city
        </button>
        </div>
        {keptWords.length > 2 && (
          <LazyDisclosure summary="The effects it keeps" countWords={String(keptWords.length)} ofBox>
            {() => <ul className="fc-game-rows rj-rows">{keptWords.map((w, i) => <li key={i} className="rj-row">{w}</li>)}</ul>}
          </LazyDisclosure>
        )}
      </div>
    )}
    </>
  );
}

/** A technology box: a picker of the technologies, its blank the base's technology (or "None"). */
function useTechKeep(p: HookProps, column: string): Record<string, unknown> {
  const techs = useTechOptions();
  return { options: techs, allowEmpty: WORDS.keep(techs.find((t) => t.value === p.base?.[column])?.label ?? (p.base ? 'None' : undefined)) };
}

/** The free-building picker: the game's kinds of building and this project's own (by their class, unique ones too), never its own kind. */
function useFreeBuilding(p: HookProps): Record<string, unknown> {
  const groups = useFreeBuildingGroups(BUILDING_CLASSES.options ?? []);
  // While the one it names is unique to a civilization, its hint says what the game gives.
  const note = useUniqueClassNote('building', p.cols.FreeBuilding);
  return {
    groups,
    hint: note ? joinHints(wordsOf('Buildings', 'FreeBuilding').hint, note) : undefined,
    allowEmpty: WORDS.keep(p.base ? (choiceLabel(BUILDING_CLASSES, String(p.base.FreeBuilding ?? '')) ?? 'None') : undefined),
  };
}

export const basedOn: BasedOnChoices = { groups: BUILDING_OPTION_GROUPS, labelOf: (v) => BUILDING_BY_TYPE.get(v)?.label ?? '' };

export const hooks: Record<string, Hook> = {
  'building.availability': { render: (p) => <Availability p={p} /> },
  'building.prereqTech': {
    useBox: (p, column) => {
      const more = useTechKeep(p, column);
      const freeOnly = modeOf(p) === 'freeOnly';
      return {
        ...more,
        hint: freeOnly ? 'An ability gives this building without checking its technology: choosing one here does not delay that gift.' : undefined,
        // The export clears the base technology unless one is chosen.
        ...(freeOnly ? { allowEmpty: FREE_ONLY_NO_TECH } : {}),
      };
    },
  },
  'building.cost': {
    render: (p) =>
      modeOf(p) === 'freeOnly' ? (
        // Its cost is kept for when it is buildable again; only given free, it is written as one nobody can pay.
        <Field label={C('Cost').label} fieldKey="Cost">
          <p className="rj-note"><Terms>None: nobody can build it, and 5CAM makes sure no city can start it.</Terms></p>
        </Field>
      ) : (
        <OwnColumnBox table="Buildings" column="Cost" value={p.cols} onChange={p.setCols} placeholder={keepPlaceholder(baseNumber(p, 'Cost'))} />
      ),
  },
  'building.maintenance': {
    useBox: (p) => ({
      // The base as it copies it (with this mod's changes to it: AreaEditor's overlay).
      placeholder: keepPlaceholder(baseNumber(p, 'GoldMaintenance')),
      hint: modeOf(p) === 'freeOnly' ? FREE_ONLY_MAINTENANCE_HINT : undefined,
    }),
  },
  // Only given free: its cost and technology are not kept (it has none); its upkeep is its box's.
  'building.keeps': {
    switchHint: (p) =>
      modeOf(p) === 'freeOnly'
        ? `The new building starts with none of the effects listed here. How much computer players want it stays. ${possessive(p.baseName || 'its base')} own values in the boxes are still kept, such as the happiness or defence it gives.`
        : undefined,
  },
  'building.specialist': {
    useBox: (p) => ({ options: SPECIALIST_OPTIONS, allowEmpty: WORDS.keep(p.base ? (SPECIALIST_OPTIONS.find((o) => o.value === p.base!.SpecialistType)?.label ?? 'None') : undefined) }),
  },
  'building.greatWorkSlot': {
    useBox: (p) => ({ options: GREAT_WORK_SLOT_OPTIONS, allowEmpty: WORDS.keep(p.base ? (GREAT_WORK_SLOT_OPTIONS.find((o) => o.value === p.base!.GreatWorkSlotType)?.label ?? 'None') : undefined) }),
  },
  // A count box: its blank the base's count, 0 when the base has none.
  'building.count': { useBox: (p, column) => ({ placeholder: p.base ? WORDS.keep(Number(p.base[column] ?? 0)) : undefined }) },
  'building.techKeep': { useBox: useTechKeep },
  'building.freeBuilding': { useBox: useFreeBuilding },
  'building.themingNote': { render: () => <p className="rj-note"><Terms>Theming bonuses (extra tourism for matching Great Works, as in a Museum) are kept from the building it is based on. Change them in the list “Theming bonuses”. The tip players see until the works match is on the Text tab.</Terms></p> },
  'building.placement': { render: (p) => <PlacementRulesEditor cols={p.cols} setCols={p.setCols} base={p.base} /> },
  'building.wonderGoldNote': {
    render: (p) =>
      modeOf(p) === 'wonder' ? <p className="rj-note"><Terms>World wonders cannot be bought with gold: 5CAM sets the gold price change to -1 for them. A number you type here replaces it.</Terms></p> : null,
  },
  'building.wonderText': {
    when: (p) => {
      const mode = modeOf(p);
      const kind = BUILDING_BY_TYPE.get(buildingOf(p).row.new)?.kind;
      return mode === 'wonder' || mode === 'national' || kind === 'worldWonder' || kind === 'nationalWonder' || !!textOf(p.component, 'Quote')
        // A damaged file can hold a quote that is not words: the box shows, so the problem leads to it.
        || (p.component.texts.Quote !== undefined && typeof p.component.texts.Quote !== 'string');
    },
  },
  // A world wonder's own picture: offered on a world wonder, or while one (or its corner) is set (core/wonderPicture.ts).
  'building.wonderPicture': { when: (p) => showsWonderPicture(p.component) },
  'building.keyedYields': {
    list: (p, table) => () => <KeyedYieldRow table={table} edit={p.component.lists?.[table]} onChange={(e) => setChild(p, table, e)} baseName={p.baseName} keep={keepYields(p, table)} />,
  },
  'building.domains': {
    list: (p, table) => () => (
      <Field compound label={T(table).label} fieldKey={table} hint={T(table).hint}>
        <DomainAmounts
          table={table}
          amountColumn={table === 'Building_DomainFreeExperiences' ? 'Experience' : 'Modifier'}
          percent={table === 'Building_DomainProductionModifiers'}
          edit={p.component.lists?.[table]}
          onChange={(e) => setChild(p, table, e)}
          keepRows={p.base ? keepRows(p, table) : undefined}
          baseName={p.baseName}
        />
      </Field>
    ),
  },
  'building.perCitizen': {
    list: (p) => () => (
      <PerCitizenYields
        edit={p.component.lists?.Building_YieldChangesPerPop}
        onChange={(e) => setChild(p, 'Building_YieldChangesPerPop', e)}
        keep={p.base ? keepYields(p, 'Building_YieldChangesPerPop') : undefined}
      />
    ),
  },
  'building.everyCity': {
    list: (p) => () => (
      <Field compound label={T('Building_PrereqBuildingClasses').label} fieldKey="Building_PrereqBuildingClasses" hint={T('Building_PrereqBuildingClasses').hint}>
        <EveryCityEditor edit={p.component.lists?.Building_PrereqBuildingClasses} onChange={(e) => setChild(p, 'Building_PrereqBuildingClasses', e)} />
      </Field>
    ),
  },
};

/* ------------------------------------------------------------------ */
/* Child-row controls                                                  */
/* ------------------------------------------------------------------ */

/**
 * A one-key yield table (YieldType, Yield) as a row of six yield boxes: a
 * number adds or replaces that yield's row, 0 removes the row it starts with.
 */
function KeyedYieldRow({
  table,
  edit,
  onChange,
  baseName,
  keep,
}: {
  table: string;
  edit: ChildRowsEdit | undefined;
  onChange: (edit: ChildRowsEdit | undefined) => void;
  baseName: string;
  keep: Partial<Record<YieldKey, number>> | undefined;
}) {
  return (
    <Field compound label={T(table).label} fieldKey={table} hint={T(table).hint}>
      <YieldChangesEditor
        zero="removes"
        fieldKey={table}
        // Each box named by its list too ("Food, in Yield modifiers"): the tab has several rows of Food to Faith.
        listLabel={T(table).label}
        baseName={baseName || undefined}
        base={keep}
        value={keyedAmounts(edit, 'YieldType', 'Yield') as Partial<Record<YieldKey, number>>}
        onChange={(map) => onChange(keyedAmountsEdit(map, 'YieldType', 'Yield', edit))}
      />
    </Field>
  );
}

/**
 * Building_YieldChangesPerPop as "citizens needed for +1": the game stores the
 * yield per citizen in hundredths (the Library's 50 is 1 Science for every 2
 * citizens), so a box of N stores 100 / N.
 */
function PerCitizenYields({ edit, onChange, keep }: { edit: ChildRowsEdit | undefined; onChange: (edit: ChildRowsEdit | undefined) => void; keep: Partial<Record<YieldKey, number>> | undefined }) {
  const table = 'Building_YieldChangesPerPop';
  const stored = keyedAmounts(edit, 'YieldType', 'Yield');
  // What was typed for a yield when the game cannot hold it exactly, with what it is kept as.
  const [typed, setTyped] = useState<Record<string, { citizens: number; kept: number }>>({});
  const set = (y: string, n: number | null) => {
    const next: Record<string, number | null> = { ...stored };
    if (n === null) delete next[y];
    else next[y] = n === 0 ? 0 : Math.max(1, Math.round(100 / n));
    setTyped((all) => ({ ...all, [y]: { citizens: n ?? 0, kept: next[y] ?? 0 } }));
    onChange(keyedAmountsEdit(next, 'YieldType', 'Yield', edit));
  };
  return (
    <Field compound label={T(table).label} fieldKey={table} hint={joinHints(T(table).hint, `Each box is the number of citizens needed for +1; 0 removes it.\nThe game counts in hundredths of a yield per citizen, so a number it cannot hold becomes the nearest one when you leave the box.`)}>
      <div className="field-row rj-form-grid rj-auto">
        {/* Culture and faith do nothing in this list (the list's spec says why); a box shows for one only to remove it. */}
        {YIELD_TYPES.filter((y) => CITY_RATE_YIELDS.includes(y.type) || stored[y.type] !== undefined).map((y) => {
          const v = stored[y.type];
          const k = keep?.[y.type as YieldKey];
          const was = typed[y.type];
          const inexact = !!was && !!v && was.kept === v && was.citizens * v !== 100;
          return (
            <Field key={y.type} label={`${y.label}: citizens for +1`}>
              <span className="fc-through" data-field={`${table}.${y.type}`}>
                <NumberInput
                  value={v === undefined ? null : v === 0 ? 0 : citizensPerPoint(v)}
                  allowEmpty
                  min={0}
                  commitOnBlur
                  placeholder={keep ? (k ? WORDS.keep(citizensPerPoint(k)) : WORDS.keep('none')) : undefined}
                  onChange={(n) => set(y.type, n)}
                />
              </span>
              <span className="rj-note" role="status">{inexact && `${was.citizens} is kept as ${v} ${y.label} for every 100 citizens.`}</span>
            </Field>
          );
        })}
      </div>
    </Field>
  );
}

/**
 * A one-key table by unit domain (DomainType + an amount) as Land, Sea and Air
 * boxes: a number adds or replaces that domain's row, 0 removes the row it
 * starts with. Each box has the go-to anchor `<table>.<DOMAIN>`.
 */
function DomainAmounts({
  table,
  amountColumn,
  percent,
  edit,
  onChange,
  keepRows,
  baseName,
}: {
  table: string;
  amountColumn: string;
  percent?: boolean;
  edit: ChildRowsEdit | undefined;
  onChange: (edit: ChildRowsEdit | undefined) => void;
  /** The base rows, for "Keep (15)"; undefined when the base is this mod's own. */
  keepRows: Record<string, string | number>[] | undefined;
  baseName: string;
}) {
  const values = keyedAmounts(edit, 'DomainType', amountColumn);
  const keepOf = (d: string) => keepRows?.find((r) => r.DomainType === d)?.[amountColumn];
  const zeros = UNIT_DOMAINS.filter((d) => values[d.value] === 0).map((d) => d.label.toLowerCase());
  return (
    <>
      <div className="field-row rj-form-grid rj-auto">
        {UNIT_DOMAINS.map((d) => (
          <Field key={d.value} label={`${d.label} units${percent ? ' (%)' : ''}`}>
            <span className="fc-through" data-field={`${table}.${d.value}`}>
              <NumberInput
                value={values[d.value] ?? null}
                allowEmpty
                integer
                placeholder={keepRows ? WORDS.keep(Number(keepOf(d.value) ?? 0)) : undefined}
                onChange={(n) => {
                  const next: Record<string, number | null> = { ...values };
                  if (n === null) delete next[d.value];
                  else next[d.value] = n;
                  onChange(keyedAmountsEdit(next, 'DomainType', amountColumn, edit));
                }}
              />
            </span>
          </Field>
        ))}
      </div>
      {zeros.length > 0 && (
        <span className="rj-note">
          <Terms>0 removes {baseName ? `${possessive(baseName)}` : 'its'} amount for {zeros.join(', ')} units.</Terms>
        </span>
      )}
    </>
  );
}

/**
 * Building_PrereqBuildingClasses as "needs this building in every city": every
 * row of the game holds -1 (every city), so a row added here holds -1. Another
 * number is the game's to explain; one already in the project stays and is shown.
 */
function EveryCityEditor({ edit, onChange }: { edit: ChildRowsEdit | undefined; onChange: (edit: ChildRowsEdit | undefined) => void }) {
  const focus = useFocusAfterRemove('.change-row > button[aria-label^="Remove"]');
  const own = useOwnChoiceOptions(OWN_BUILDING_CLASSES);
  const all = useProjectBuildingClassOptions();
  const rows = edit?.added ?? [];
  const removed = edit?.removed ?? [];
  const used = new Set(rows.map((r) => String(r.BuildingClassType)));
  const gameOptions = (BUILDING_CLASSES.options ?? []).filter((o) => !used.has(o.value));
  const ownOptions = own.filter((o) => !used.has(o.value));
  const nameOf = (v: string) => all.find((o) => o.value === v)?.label ?? choiceLabel(BUILDING_CLASSES, v) ?? v;
  const commit = (added: typeof rows) =>
    onChange(added.length || removed.length ? { ...(added.length ? { added } : {}), ...(removed.length ? { removed } : {}) } : undefined);
  return (
    <div className="change-list" ref={focus.ref}>
      {rows.map((r, i) => {
        const v = String(r.BuildingClassType ?? '');
        const n = Number(r.NumBuildingNeeded ?? -1);
        return (
          <div key={v || i} className="change-row" data-field={`Building_PrereqBuildingClasses#${i}`}>
            <span>
              {nameOf(v)} {n === -1 ? 'in every city' : `(${n} needed)`}
            </span>
            <RemoveButton what={nameOf(v)} onClick={() => { commit(rows.filter((_, idx) => idx !== i)); focus.after(i); }} />
          </div>
        );
      })}
      <Select
        value=""
        label="Add a building needed in every city"
        allowEmpty="Add a building needed in every city"
        groups={[{ label: 'In the game', options: gameOptions }, ...(ownOptions.length ? [{ label: 'This mod', options: ownOptions }] : [])]}
        onChange={(v) => v && commit([...rows, { BuildingClassType: v, NumBuildingNeeded: -1 }])}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Placement                                                           */
/* ------------------------------------------------------------------ */

/*
 * Where a building may be built. The four Buildings columns of its placement
 * rules (Water, River, FreshWater, NearbyMountainRequired) are three-way: Require
 * (1), Not required (0, clearing a requirement the building it is based on had)
 * or Keep, as columns of its
 * `columns`. The other three terrain columns
 * (Mountain, Hill, Flat) are plain column flags, shown beside them so every
 * placement rule is in one place.
 */

const PLACEMENT_CHOICES = [
  { value: 'require', label: 'Require' },
  { value: 'clear', label: 'Not required' },
];

/**
 * Wording per placement. NearbyMountainRequired is Machu Picchu's rule, not
 * adjacency: the game's text says "within 2 tiles of a Mountain that is inside
 * your territory". Adjacency is the Mountain column (the Observatory).
 */
const PLACEMENT_WORDING: Record<string, { label: string; hint?: string }> = {
  NearbyMountainRequired: {
    label: 'Mountain within 2 tiles (Machu Picchu)',
    hint: 'The city must be within 2 tiles of a mountain inside your territory, like Machu Picchu.\nA mountain next to the city is the separate rule below.',
  },
};

function PlacementRulesEditor({
  cols,
  setCols,
  base,
}: {
  cols: ExtraColumns | undefined;
  setCols: (v: ExtraColumns) => void;
  /** The row it is based on, for the Keep (Yes/No) of every rule. */
  base?: BaseValues | undefined;
}) {
  const choiceOf = (v: unknown) => (v === 1 || v === '1' || v === true ? 'require' : v === 0 || v === '0' || v === false ? 'clear' : '');
  const set = (column: string, choice: string) => setCols(setColumn(cols, column, choice === 'require' ? 1 : choice === 'clear' ? 0 : null));
  return (
    <fieldset className="rj-group rj-plain">
      <legend>Where it can be built</legend>
      <p className="rj-note"><Terms>Rules for the city’s site. A rule left on “Keep” keeps the rule of the building it is based on.</Terms></p>
      <Field compound label="Placement requirements" fieldKey="placementRules">
        <div className="column-grid rj-form-grid rj-auto">
          {BUILDING_PLACEMENTS.map((p) => {
            const wording = PLACEMENT_WORDING[p.column] ?? { label: p.label, hint: p.hint };
            const kept = keepFlag(base, p.column);
            return (
              <Field key={p.column} label={wording.label} hint={wording.hint} fieldKey={p.column}>
                <Select
                  value={choiceOf(cols?.[p.column])}
                  options={PLACEMENT_CHOICES}
                  allowEmpty={kept ? kept.replace('(Yes)', '(Required)').replace('(No)', '(Not required)') : WORDS.keep()}
                  onChange={(v) => set(p.column, v)}
                />
                <UndrawnValue column={p.column} label={wording.label} value={cols} onChange={setCols} drawn={(v) => choiceOf(v) !== ''} />
              </Field>
            );
          })}
        </div>
      </Field>
      <ColumnFlags flags={PLACEMENT_COLUMN_FLAGS} value={cols} onChange={setCols} base={base} />
    </fieldset>
  );
}
