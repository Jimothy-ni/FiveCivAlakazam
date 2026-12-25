/**
 * A new resource's hooks (its layout is data, src/core/schema/editorLayout.ts): its kind (one choice
 * of cards over its ResourceClassType column, with its happiness for a luxury), how much of it a tile holds (shown for
 * a strategic resource), the improvement that connects it (one picker over its Improvement_ResourceTypes and
 * _ResourceType_Yields lists), the note on new maps and its latitude band.
 */

import { joinHints } from '../../../../core/hintParts';
import type { ChildRow, ChildRowsEdit, ModComponent, ResourceComponent } from '../../../../core/types';
import { columnBoxLimits, wordsOf } from '../../../../core/schema/tableFields';
import { withArticle } from '../../../../core/format';
import { RESOURCE_CLASSES } from '../../../../core/schema/civ5data';
import { DB_RESOURCES } from '../../../../core/schema/civ5db.generated';
import { baseRow } from '../../../../core/schema/baseRows';
import { childTableSpec, choiceLabel } from '../../../../core/schema/childTables';
import { keepingOtherColumns } from '../../../../core/schema/childTables/present';
import { fieldLabel } from '../../../../core/schema/fieldLabels';
import { IMPROVEMENTS } from '../../../../core/schema/tableFields/choices';
import { DISCOVERY_HINT, DISCOVERY_LABEL } from '../../../../core/schema/childTables/resources';
import { WORDS } from '../../../../core/vocabulary';
import { SCATTER_FIELD, SCATTER_LIMITS, scatterOf } from '../../../../core/resourceScatter';
import { SCRIPT_WORDS } from '../../../../core/schema/ruleWords';
import { SCATTER_LABEL } from '../../../../core/schema/resourcePlacement';
import { Checkbox, ChoiceCard, Field, NumberInput, RemoveButton, Select } from '../../ui';
import { useFocusAfterRemove } from '../shared/fieldEditors';
import { IMPROVEMENT_CLONE_OPTION_GROUPS, keepPlaceholder, OwnColumnBox, RESOURCE_OPTION_GROUPS, setColumn, useOwnChoiceOptions, withChildEdit } from '../shared';
import type { BasedOnChoices, Hook, HookProps } from './index';
import { Terms } from '../../terms';

/** A box's words by its key (fieldLabels.ts). */
const L = (key: string) => fieldLabel('resource', key) ?? { label: key };

const CONNECTS = 'Improvement_ResourceTypes';
const CONNECT_YIELDS = 'Improvement_ResourceType_Yields';
const QUANTITY = 'Resource_QuantityTypes';

const LUXURY = 'RESOURCECLASS_LUXURY';
const STRATEGIC = new Set(['RESOURCECLASS_RUSH', 'RESOURCECLASS_MODERN']);
const classLabel = (type: string | undefined) => RESOURCE_CLASSES.find((r) => r.type === type)?.label;

/** A kind of resource before the word "resource": "luxury", "early strategic". */
const kindWords = (type: string) => (classLabel(type) ?? 'different').toLowerCase().replace(/^(\w+), (\w+)$/, '$2 $1');

/** Whether an improvement is one a Great Person builds (they connect every strategic resource beside its own improvement). */
const greatPersonImprovement = (type: string) => Number(baseRow('Improvements', type)?.CreatedByGreatPerson ?? 0) === 1;

const resourceOf = (p: HookProps) => p.component as ResourceComponent;

/** Its kind: its own (its ResourceClassType box), else the base's. */
function kinds(p: HookProps) {
  const own = typeof p.cols.ResourceClassType === 'string' && p.cols.ResourceClassType ? p.cols.ResourceClassType : undefined;
  const baseKind = typeof p.base?.ResourceClassType === 'string' ? p.base.ResourceClassType : undefined;
  return { own, baseKind, kind: own ?? baseKind };
}

/** "Kind of resource": a card per kind, an Undo back to the base's, and what a kind unlike the base's means. */
function KindCards({ p }: { p: HookProps }) {
  const { cols, setCols, baseName } = p;
  const component = resourceOf(p);
  const { own: ownKind, baseKind, kind } = kinds(p);
  const setKind = (v: string | null) => setCols(setColumn(cols, 'ResourceClassType', v));
  return (
    <Field compound label={wordsOf('Resources', 'ResourceClassType').label} fieldKey="ResourceClassType">
      <div className="rj-choices">
        {RESOURCE_CLASSES.map((o) => (
          <ChoiceCard key={o.type} group={`resource-kind-${component.id}`} label={o.label} hint={`${o.hint.replace(/^./, (ch) => ch.toUpperCase())}.`} checked={kind === o.type} onChoose={() => setKind(o.type)} />
        ))}
      </div>
      <p className="rj-note">
        <Terms>{cols.ResourceClassType !== undefined ? (
          // An action, worded as one: it goes back to the base's kind (and drops a value no card shows). With the base's
          // kind chosen there is nothing to undo: it only stops being a choice of its own.
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => {
            const cards = e.currentTarget.closest('.rj-field')?.querySelectorAll<HTMLInputElement>('input[type=radio]');
            (cards?.[RESOURCE_CLASSES.findIndex((o) => o.type === baseKind)] ?? cards?.[0])?.focus();
            setKind(null);
          }}>
            {ownKind && ownKind === baseKind ? `Keep the kind of ${baseName || 'the resource it is based on'}` : `Undo: put back ${classLabel(baseKind) ?? 'the kind it is based on'}`}
          </button>
        ) : (
          <>{WORDS.keep(classLabel(kind))}: the kind of {baseName || 'the resource it is based on'}.</>
        )}</Terms>
      </p>
      {cols.ResourceClassType !== undefined && !ownKind && (
        // A value no card shows (a hand edit): said, and the Undo above removes it.
        <p className="rj-note"><Terms>It holds “{String(cols.ResourceClassType)}”, which is not a kind this box offers.</Terms></p>
      )}
      {baseKind && ownKind && ownKind !== baseKind && (
        // A kind unlike its base's: it still looks like the base, so suggest a base of that kind.
        <p className="rj-note">
          <Terms>{baseName || 'The resource it is based on'} is {withArticle(kindWords(baseKind))} resource. Yours looks like it and keeps its settings. To look like{' '}
          {withArticle(kindWords(ownKind))} resource, base it on one{ownKind === LUXURY ? ', such as Silk or Wine,' : ''} in “{L('row').label}” above.</Terms>
        </p>
      )}
    </Field>
  );
}

/** The improvement that connects it: one picker; its own replaces the base's main one (that row and its extra yields go). */
function ConnectedBy({ p }: { p: HookProps }) {
  const component = resourceOf(p);
  const childOf = (table: string) => component.lists?.[table];
  // Several tables' edits replaced at once, each the one way (withChildEdit, which keeps a list's order).
  const setChildren = (edits: Record<string, ChildRowsEdit | undefined>) =>
    p.setChildRows(Object.entries(edits).reduce<ModComponent['lists']>((rows, [table, edit]) => withChildEdit(rows, table, edit), component.lists));
  /** The rows of a copied table it starts with, as it copies them (its base with this mod's changes to it; none with no copied effects). */
  const startRows = (table: string): ChildRow[] => p.view.keptRows(table);
  // The improvement that connects it: the base's own (not the Great Person improvements every strategic resource lists).
  const connectRows = startRows(CONNECTS);
  const mainConnect = connectRows.map((r) => String(r.ImprovementType)).filter((t) => !greatPersonImprovement(t));
  const connectEdit = childOf(CONNECTS);
  const addedRows = (connectEdit?.added ?? []).filter((r) => !!r.ImprovementType);
  const first = String(addedRows[0]?.ImprovementType ?? '');
  // Oil keeps two (Well, Offshore Platform): a row of its own for one of them that removes no other only sets that
  // one's chance, so the picker still says "Keep". A pick removes the others.
  const removedMain = (connectEdit?.removed ?? []).some((k) => mainConnect.includes(String(k.ImprovementType)));
  const keepsAll = mainConnect.length > 1 && mainConnect.includes(first) && !removedMain;
  const connectValue = keepsAll ? '' : first;
  // More than one improvement of its own (a hand edit): each after the first is listed below, with Remove.
  const more = addedRows.slice(1);
  // How often its improvement turns it up on a worked tile with no resource (DiscoveryRand): on its own row.
  const discovery = (() => {
    const n = Number(addedRows[0]?.DiscoveryRand ?? 0);
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  // This mod's improvements too ("Name (this mod)", the one own-choice resolver), by their names wherever they show.
  const own = useOwnChoiceOptions(IMPROVEMENTS);
  const improvementLabel = (t: string) => choiceLabel(IMPROVEMENTS, t) ?? own.find((o) => o.value === t)?.label ?? t;
  const groups = own.length ? [...IMPROVEMENT_CLONE_OPTION_GROUPS, { label: 'This mod', options: own }] : IMPROVEMENT_CLONE_OPTION_GROUPS;
  /** The item's own row of an improvement, with what another mod's settings on it hold. */
  const rowOf = (v: string, chance: number | null): ChildRow[] =>
    keepingOtherColumns(childTableSpec(CONNECTS)!, connectEdit?.added, [
      { ImprovementType: v, ResourceMakesValid: 1, ResourceTrade: 1, ...(chance ? { DiscoveryRand: chance } : {}) },
    ]);
  const setConnect = (v: string, discoveryRand: number | null = discovery) => {
    const yieldsEdit = childOf(CONNECT_YIELDS);
    const keepYieldRemovals = (yieldsEdit?.removed ?? []).filter((k) => !mainConnect.includes(String(k.ImprovementType)));
    const otherConnectRemovals = (connectEdit?.removed ?? []).filter((k) => !mainConnect.includes(String(k.ImprovementType)));
    const others = more.filter((r) => r.ImprovementType !== v);
    if (!v) {
      setChildren({
        [CONNECTS]: { added: others, removed: otherConnectRemovals },
        [CONNECT_YIELDS]: { ...(yieldsEdit?.added ? { added: yieldsEdit.added } : {}), removed: keepYieldRemovals },
      });
      return;
    }
    // Its own improvement replaces the base's: that row and its extra yields go, the new one connects it.
    const baseYieldRows = startRows(CONNECT_YIELDS).filter((r) => mainConnect.includes(String(r.ImprovementType)));
    setChildren({
      [CONNECTS]: {
        added: [...rowOf(v, discoveryRand), ...others],
        removed: [...otherConnectRemovals, ...mainConnect.filter((t) => t !== v).map((t) => ({ ImprovementType: t }))],
      },
      [CONNECT_YIELDS]: {
        ...(yieldsEdit?.added ? { added: yieldsEdit.added } : {}),
        removed: [...keepYieldRemovals, ...baseYieldRows.filter((r) => r.ImprovementType !== v).map((r) => ({ ImprovementType: r.ImprovementType!, YieldType: r.YieldType! }))],
      },
    });
  };
  /** The chance alone: with several improvements kept it is written on the first's row, and every one stays. */
  const setDiscovery = (chance: number | null) => {
    if (connectValue || mainConnect.length === 1) {
      setConnect(connectValue || mainConnect[0]!, chance);
      return;
    }
    setChildren({ [CONNECTS]: { ...(connectEdit ?? {}), added: [...(chance ? rowOf(mainConnect[0]!, chance) : []), ...(keepsAll ? more : addedRows)] } });
  };
  const focus = useFocusAfterRemove('.change-row > button[aria-label^="Remove"]');
  return (
    // The list below goes with its last row; the picker above it stays, for focus to go to.
    <div data-field={CONNECTS} ref={focus.ref}>
      <Field label={L('connectedBy').label} fieldKey="connectedBy" hint={`${L('connectedBy').hint ?? ''} (Modders: ${CONNECTS})`}>
        <Select
          value={connectValue}
          onChange={(v) => setConnect(v)}
          groups={groups}
          allowEmpty={mainConnect.length ? WORDS.keep(mainConnect.map(improvementLabel).join(', ')) : WORDS.keep('none')}
        />
      </Field>
      {(connectValue || mainConnect[0]) && (
        // Setting it on a kept improvement writes that improvement's row of its own (it replaces the base's, by its key).
        <Field label={DISCOVERY_LABEL} fieldKey="DiscoveryRand" hint={joinHints(DISCOVERY_HINT, !connectValue && mainConnect.length > 1 ? `This sets it for the ${improvementLabel(mainConnect[0]!)}.` : undefined, `(Modders: ${CONNECTS}.DiscoveryRand)`)}>
          <NumberInput
            value={discovery}
            allowEmpty
            integer
            min={0}
            placeholder={WORDS.keep(0)}
            onChange={(v) => setDiscovery(v && v > 0 ? v : null)}
          />
        </Field>
      )}
      {more.length > 0 && (
        <div className="change-list">
          <p className="rj-note"><Terms>It is also connected by:</Terms></p>
          {more.map((r, i) => {
            const name = improvementLabel(String(r.ImprovementType));
            return (
              <div key={String(r.ImprovementType)} className="change-row">
                <span>{name}</span>
                <RemoveButton what={name} onClick={() => {
                  setChildren({ [CONNECTS]: { ...(connectEdit ?? {}), added: (connectEdit?.added ?? []).filter((x) => x !== r) } });
                  focus.after(i);
                }} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** "Scatter it over the map": on or off, and how many. Its kind of ground is the rest of the tab. */
function Scatter({ p }: { p: HookProps }) {
  const component = resourceOf(p);
  const count = component.ext.scatterPerCivilization;
  const set = (n: number | undefined) => {
    const ext = { ...component.ext };
    if (n === undefined) delete ext.scatterPerCivilization;
    else ext.scatterPerCivilization = n;
    p.update({ ext } as Partial<ModComponent>);
  };
  const { kind } = kinds(p);
  return (
    <Field compound label={SCATTER_LABEL} fieldKey={SCATTER_FIELD} hint={L(SCATTER_FIELD).hint}>
      <Checkbox label="Yes, when a new game starts" checked={count !== undefined} onChange={(on) => set(on ? SCATTER_LIMITS.start : undefined)} />
      {count !== undefined && (
        <>
          <Field label="About how many for each civilization in the game" fieldKey="scatterCount" hint={'1 is about as common as one of the game’s luxuries; 2 or 3 makes it easy to find.\nA map with too little fitting ground gets fewer.'}>
            <NumberInput value={count} integer min={SCATTER_LIMITS.min} max={SCATTER_LIMITS.max} onChange={(n) => set(n ?? SCATTER_LIMITS.start)} />
          </Field>
          {kind && STRATEGIC.has(kind) && <p className="rj-note"><Terms>Each tile holds one of the amounts in “{childTableSpec(QUANTITY)?.label}”, on Basics.</Terms></p>}
          <p className="rj-note"><Terms>{SCRIPT_WORDS.multiplayer}</Terms></p>
        </>
      )}
    </Field>
  );
}

/** Its latitude band: two boxes over MinLatitude and MaxLatitude. */
function Latitude({ p }: { p: HookProps }) {
  const { cols, setCols, base } = p;
  const minLat = cols?.MinLatitude;
  const maxLat = cols?.MaxLatitude;
  const setLatitude = (col: string, v: number | null) => setCols(setColumn(cols, col, v));
  const latKeep = (col: string) => (typeof base?.[col] === 'number' ? WORDS.keep(base[col]) : WORDS.keep());
  return (
    <div className="field-row rj-form-grid rj-auto">
      <Field label={`${L('latitude').label}: from`} fieldKey="MinLatitude" hint={L('latitude').hint}>
        <NumberInput
          value={typeof minLat === 'number' ? minLat : minLat === undefined ? null : Number(minLat)}
          allowEmpty
          integer
          {...columnBoxLimits('Resources', 'MinLatitude')}
          placeholder={latKeep('MinLatitude')}
          onChange={(v) => setLatitude('MinLatitude', v)}
        />
      </Field>
      <Field label={`${L('latitude').label}: to`} fieldKey="MaxLatitude">
        <NumberInput
          value={typeof maxLat === 'number' ? maxLat : maxLat === undefined ? null : Number(maxLat)}
          allowEmpty
          integer
          {...columnBoxLimits('Resources', 'MaxLatitude')}
          placeholder={latKeep('MaxLatitude')}
          onChange={(v) => setLatitude('MaxLatitude', v)}
        />
      </Field>
    </div>
  );
}

export const basedOn: BasedOnChoices = { groups: RESOURCE_OPTION_GROUPS, labelOf: (v) => DB_RESOURCES.find((r) => r.type === v)?.label ?? '' };

export const hooks: Record<string, Hook> = {
  'resource.kind': { render: (p) => <KindCards p={p} /> },
  'resource.happiness': {
    render: (p) => {
      const { own, kind } = kinds(p);
      if (kind !== LUXURY && p.cols.Happiness === undefined) return null;
      // The base as it copies it, with this mod's changes to it.
      const keep = own ? (own === LUXURY ? 4 : 0) : Number(p.base?.Happiness ?? 0);
      return <OwnColumnBox table="Resources" column="Happiness" value={p.cols} onChange={p.setCols} placeholder={keepPlaceholder(keep)} />;
    },
  },
  'resource.quantity': {
    list: (p) => {
      const kind = kinds(p).kind;
      const edit = resourceOf(p).lists?.[QUANTITY];
      return (!!kind && STRATEGIC.has(kind)) || (edit?.added?.length ?? 0) + (edit?.removed?.length ?? 0) > 0 ? undefined : null;
    },
  },
  'resource.connectedBy': { list: (p) => () => <ConnectedBy p={p} /> },
  'resource.scatter': { render: (p) => <Scatter p={p} /> },
  'resource.mapNote': {
    render: (p) => (scatterOf(p.component) !== undefined ? (
      <p className="rj-note"><Terms>The settings below decide which tiles it may be scattered on. Those under “Map generator fine-tuning” do not change that.</Terms></p>
    ) : (
      <div className="rj-notice rj-warn" role="note">
        <p className="rj-words">
          {/* The random map scripts place resources through AssignStartingPlots.lua, which knows only
              the game's own by name (519-597); a ready-made map with random resources places every resource by the settings
              on this tab (CvWorldBuilderMapLoader.cpp 2107-2153; src/core/schema/resourcePlacement.ts). */}
          <strong>The random map scripts never place a resource a mod adds.</strong> They place only the game’s own resources.
          The settings on this tab are read only where resources are placed at random, as some ready-made maps do. To put it on every map, switch on “{SCATTER_LABEL}” above. Or give it another way in: “Who
          gives it”, under What it gives, or a building or a civilization’s ability of this mod.
        </p>
      </div>
    )),
  },
  'resource.latitude': { render: (p) => <Latitude p={p} /> },
};
