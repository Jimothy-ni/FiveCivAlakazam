/**
 * The one editor shell: it draws any area, a new item or a change to the game's own, from its placed
 * layout (src/core/schema/editorLayout.ts) with the shared renderers: the name and "Based on", what it keeps, one box
 * over a column in its columnWords words (OwnColumnBox), one fold per group of its table, the list field for the lists
 * the placement puts on a tab (PlacedLists), one text box, one image picker. The parts that stay bespoke are hooks,
 * registered here by id (./hooks/, ./cloned/, ./civilization/) and placed in the layout like any slot, so each tab's
 * `fields` ("Go to", problem markers, the reach checks) come from the layout, hooks included. The table's goal tabs are
 * merged in by withGoalTabs, as every editor did.
 */

import { joinHints } from '../../../core/hintParts';
import { changesTo } from '../../../core/schema/childTables';
import { startingValues } from '../../../core/itemView';
import { useAppState } from '../state';
import { buildingLabel } from '../buildingLabel';
import { buildingLimitWords } from '../../../core/buildingLimits';
import { empireName, withoutArticle, quotedName } from '../../../core/format';
import { ChoicePlace, PutBackFile } from './shared/choiceUndo';
import { tweakContents } from './hooks/tweakContents';
import { WithTextCodes } from './shared/TextCodes';
import { fitKey, pictureKindOf, type PictureFit } from '../../../core/art/pictures';
import { CivilizationIcon, IconDesigner } from '../IconDesigner';
import { PicturePicker } from '../PicturePicker';
import type { Over } from '../pictureDrop';
import { useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { BasedRow, ModComponent, NewKind, TweakComponent, TweakTarget } from '../../../core/types';
import { isNew, isTweak, textOf, withAsset, withText } from '../../../core/types';
import { areaLayout, boxKey, nameLabelOf, slotFields, walkSlots, type AreaLayout, type Slot } from '../../../core/schema/editorLayout';
import { NEUTRAL_PROMOTION, tweakExtraGroups, areaKindName } from '../../../core/schema/tweaks';
import { TABLE_FIELDS, columnGroupColumns, columnWords, type ExtraColumns } from '../../../core/schema/tableFields';
import type { BaseValues } from '../../../core/schema/baseRows';
import type { NumberUnits } from '../../../core/schema/tableFields/types';
import { WORDS } from '../../../core/vocabulary';
import { BlankMeaning, Checkbox, Field, IconPicker, LazyDisclosure, NO_BASE_BLANK, Select, TextArea, TextInput, type TabSpec } from '../ui';
import { ColumnGroupSection, DbId, InheritedRows, keepFlag, keepNumber, OwnColumnBox, PlacedLists, rowsChanged, TabbedEditor, useBaseRow, useItemView, useUpdate, type ListSlots, GameRowContext } from './shared';
import { PLURAL_NAME_FIELD } from '../../../core/pluralName';
import { listFieldsOn, listsOn } from '../../../core/schema/listPlacement';
import { withGoalTabs } from './tableFields';
import { HOOKS, useBasedOnChoices, type HookProps } from './hooks';
import { otherModTabs } from './OtherModTab';
import { otherModSettingsOf } from '../../../core/otherModItems';
import { storedKey, valuesOf } from '../../../core/otherMods';
import { PlainNames, Terms } from '../terms';

/** The hook registered under an id; a layout naming one that does not exist is a programming error. */
function hookOf(id: string) {
  const h = HOOKS[id];
  if (!h) throw new Error(`AreaEditor: no hook “${id}” is registered (src/renderer/src/editors/hooks/index.ts)`);
  return h;
}

/** One slot, drawn by its shared renderer or its hook. */
/** The lists drawn on the tab that says what the item keeps, each layout looked at once. */
const besideKept = new WeakMap<AreaLayout, ReadonlySet<string>>();
function listsBesideKept(layout: AreaLayout): ReadonlySet<string> {
  let tables = besideKept.get(layout);
  if (!tables) {
    const tab = layout.tabs.find((t) => [...walkSlots(t.slots)].some((s) => s.t === 'keeps'));
    besideKept.set(layout, (tables = new Set(tab ? listsOn(layout.area, layout.mode, tab.id).filter((l) => !l.own).map((l) => l.table) : [])));
  }
  return tables;
}

function SlotView({ slot, p }: { slot: Slot; p: HookProps }): ReactNode {
  const { component, update } = p;
  switch (slot.t) {
    case 'name':
      return (
        <Field label={nameLabelOf(component, slot.label)} fieldKey="name" hint={slot.hint}>
          <TextInput value={component.name} onChange={(name) => update({ name })} />
        </Field>
      );
    case 'plural':
      return <PluralName slot={slot} p={p} />;
    case 'basedOn':
      return <BasedOn slot={slot} p={p} />;
    case 'keeps': {
      if (isTweak(component)) return null;
      // A row based on another, which may start with no copied effects (an improvement's and an era's copy it whole).
      const row = component.row as BasedRow;
      return (
        <InheritedRows
          component={component}
          baseType={row.new}
          baseName={p.baseName}
          sameTab={listsBesideKept(p.layout)}
          onChange={p.setChildRows}
          noCopiedEffects={row.noCopiedEffects}
          onNoCopiedEffects={(noCopiedEffects) => update({ row: { ...row, noCopiedEffects } } as Partial<ModComponent>)}
          switchHint={slot.with ? hookOf(slot.with).switchHint?.(p) : slot.switchHint}
        />
      );
    }
    case 'row':
      return (
        <div className="field-row rj-form-grid rj-auto">
          <Slots slots={slot.slots} p={p} />
        </div>
      );
    case 'frame':
      return slot.dim ? (
        <DimFrame dim={!!hookOf(slot.dim).when?.(p)}>
          <Slots slots={slot.slots} p={p} />
        </DimFrame>
      ) : (
        <div className="fc-groups">
          <Slots slots={slot.slots} p={p} />
        </div>
      );
    case 'group': {
      const g = TABLE_FIELDS[p.table]?.groups.find((x) => x.id === slot.id);
      if (!g) throw new Error(`AreaEditor: ${p.table} has no group “${slot.id}”`);
      return (
        <div className="rj-form" data-fields={columnGroupColumns([g]).join(' ')}>
          <ColumnGroupSection group={g} value={p.cols} onChange={p.setCols} base={p.base} />
        </div>
      );
    }
    case 'fold':
      return <SlotFold slot={slot} p={p} />;
    case 'when':
      return hookOf(slot.hook).when?.(p) ? <Slots slots={slot.slots} p={p} /> : null;
    case 'heading':
      return slot.level === 3 ? <h3>{slot.text}</h3> : <h2>{slot.text}</h2>;
    case 'box':
      return <ColumnBox slot={slot} p={p} />;
    case 'folds':
      return slot.lists ? <FoldsWithLists slot={slot} p={p} /> : <Folds slot={slot} p={p} />;
    case 'lists': {
      const slots: ListSlots = {};
      for (const [table, id] of Object.entries(slot.hooks ?? {})) slots[table] = hookOf(id).list?.(p, table);
      return <PlacedLists component={component} area={p.layout.area} mode={p.layout.mode} tab={slot.tab} part={slot.part} slots={slots} onChildRows={p.setChildRows} />;
    }
    case 'text': {
      // Its own words, or its leader's (a linked edit of a civilization).
      const leader = slot.of === 'leader' && isNew(component, 'civilization') ? component.ext.leader : undefined;
      const value = textOf(leader ?? component, slot.column);
      const set = (v: string) =>
        leader && isNew(component, 'civilization')
          ? update({ ext: { ...component.ext, leader: { ...leader, texts: withText(leader.texts, slot.column, v) } } } as Partial<ModComponent>)
          : update({ texts: withText(component.texts, slot.column, v) });
      const placeholder =
        slot.placeholder === 'name' ? withoutArticle(component.name) : slot.placeholder === 'empire' ? empireName(component.name) : slot.placeholder === 'keepRow' ? WORDS.keep(p.rowWords) : undefined;
      const field = (
        <Field label={slot.label} optional fieldKey={boxKey(slot)} hint={slot.hint}>
          {slot.line ? <TextInput value={value} onChange={set} {...(placeholder !== undefined ? { placeholder } : {})} /> : <TextArea value={value} onChange={set} {...(slot.rows ? { rows: slot.rows } : {})} />}
        </Field>
      );
      return slot.line ? field : <WithTextCodes value={value} onChange={set} name={slot.label}>{field}</WithTextCodes>;
    }
    case 'image': {
      // Its own image, or its leader's (a linked edit of a civilization).
      const leader = slot.of === 'leader' && isNew(component, 'civilization') ? component.ext.leader : undefined;
      const assets = leader ? leader.assets : component.assets;
      // An import takes a while: it changes the pictures as they are when it ends, so what was typed meanwhile stays.
      const setAssets = (change: (now: Record<string, string>) => Record<string, string>) =>
        update((now) =>
          leader && isNew(now, 'civilization')
            ? ({ ext: { ...now.ext, leader: { ...now.ext.leader, assets: change(now.ext.leader.assets) } } } as Partial<ModComponent>)
            : { assets: change(now.assets) }
        );
      const set = (id: string | null, _asset?: unknown, over?: Over) => setAssets((now) => {
        if (over) over.done = (now[slot.place] ?? null) === over.was;
        return over && !over.done ? now : withAsset(now, slot.place, id);
      });
      // A full picture (art/pictures.ts): its fit beside it (`<place>.fit`, none for the start, "fit inside") and its preview.
      const kind = pictureKindOf(slot.place);
      const setFit = (fit: PictureFit) =>
        setAssets((now) => {
          const next = { ...now };
          if (fit === 'fit') delete next[fitKey(slot.place)];
          else next[fitKey(slot.place)] = fit;
          return next;
        });
      // What goes with the picture: its fit; and on a civilization's icon the map symbol and colours the designer sets with it.
      const both = isNew(component, 'civilization') && !leader && slot.place === 'icon' ? component : undefined;
      const files = { [slot.place]: assets[slot.place], ...(both ? { alphaIcon: assets.alphaIcon } : {}) };
      const putPictureBack: ComponentProps<typeof PutBackFile>['onPutBack'] = (back) => {
        const next = Object.fromEntries(Object.entries({ ...assets, ...back.files, ...back.fits }).filter(([, v]) => v !== undefined)) as Record<string, string>;
        if (both) update({ assets: next, ext: { ...both.ext, ...back.beside } } as Partial<ModComponent>);
        else setAssets(() => next);
      };
      return (
        <Field compound label={slot.label} optional={!slot.required} fieldKey={boxKey(slot)} hint={slot.hint}>
          <div>
            {kind ? (
              <PicturePicker
                kind={kind}
                what={slot.label}
                assetId={assets[slot.place] ?? null}
                fit={assets[fitKey(slot.place)]}
                onChange={(id, keepFit, over) =>
                  setAssets((now) => {
                    if (over) over.done = (now[slot.place] ?? null) === over.was;
                    if (over && !over.done) return now;
                    const next = withAsset(now, slot.place, id);
                    // A new picture of another shape than the last starts at "Fit inside" (types.ts withAsset).
                    if (!keepFit) delete next[fitKey(slot.place)];
                    return next;
                  })
                }
                onFit={setFit}
              />
            ) : (
              <div>
                <IconPicker {...(slot.named ? { what: slot.label } : { box: slot.label })} assetId={assets[slot.place] ?? null} onChange={set} />
                {component.area === 'civilization' && !leader && slot.place === 'icon' ? (
                  <CivilizationIcon key={component.id} civ={component} label={slot.label} update={update} />
                ) : (
                  <IconDesigner
                    key={component.id + slot.place + slot.of}
                    label={slot.label}
                    pair={false}
                    colours={isNew(component, 'civilization') && !leader ? component.ext : undefined}
                    symbol={slot.place === 'alphaIcon' || slot.place === 'flag'}
                    portrait={!!leader}
                    assetId={assets[slot.place]}
                    onApply={(id) => set(id)}
                  />
                )}
              </div>
            )}
            <PutBackFile name={`${slot.of ?? ''}${slot.place}`} what="picture" files={files} fits={{ [fitKey(slot.place)]: assets[fitKey(slot.place)] }}
              {...(both ? { beside: { primaryColor: both.ext.primaryColor, secondaryColor: both.ext.secondaryColor } } : {})} onPutBack={putPictureBack} />
          </div>
        </Field>
      );
    }
    case 'details':
      return (
        <StartsOpen open={!!hookOf(slot.open).when?.(p)} title={slot.title}>
          <Slots slots={slot.slots} p={p} />
        </StartsOpen>
      );
    case 'hook':
      return <>{hookOf(slot.id).render?.(p)}</>;
    default:
      return null;
  }
}

/** A fold open at first when something in it is set, then left to the user: tied to what is set, removing the last of it would shut the fold under the pointer. */
function StartsOpen({ open, title, children }: { open: boolean; title: string; children: ReactNode }) {
  const [atStart] = useState(open);
  return (
    <details className="rj-disclosure" open={atStart || undefined}>
      <summary>{title}</summary>
      <div className="rj-body rj-form">{children}</div>
    </details>
  );
}

/**
 * Boxes the game does not read now (`frame` with `dim`): set aside with a dashed rule and a background,
 * and each box described by the frame's first note, the one that says why, for a screen reader.
 */
function DimFrame({ dim, children }: { dim: boolean; children: ReactNode }) {
  const ref = useRef<HTMLFieldSetElement>(null);
  const id = useId();
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    const mine = `dim-note${id.replace(/:/g, '')}`;
    const note = dim ? frame.querySelector<HTMLElement>(':scope > .rj-note') : null;
    if (note) note.id = mine;
    for (const box of frame.querySelectorAll<HTMLElement>('input, select, textarea')) {
      const ids = (box.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== mine);
      if (note) ids.push(mine);
      if (ids.length) box.setAttribute('aria-describedby', ids.join(' '));
      else box.removeAttribute('aria-describedby');
    }
  });
  return (
    <fieldset ref={ref} className={dim ? 'rj-group rj-plain rj-set-aside' : 'rj-group rj-plain'} role={dim ? undefined : 'presentation'}>
      {children}
    </fieldset>
  );
}

/** A slot's identity among its neighbours: a part keeps its state only while the same part is in its place (a change's area switched draws other parts). */
function slotKey(s: Slot, i: number): string {
  const what = s.t === 'hook' ? s.id : s.t === 'box' ? s.column : s.t === 'text' ? `${s.of ?? ''}${s.column}` : s.t === 'image' ? `${s.of ?? ''}${s.place}` : s.t === 'lists' ? `${s.tab}:${s.part ?? ''}` : s.t === 'fold' || s.t === 'group' ? s.id : '';
  return `${i}:${s.t}:${what}`;
}

function Slots({ slots, p }: { slots: readonly Slot[]; p: HookProps }) {
  return (
    <>
      {slots.map((s, i) => (
        <SlotView key={slotKey(s, i)} slot={s} p={p} />
      ))}
    </>
  );
}

const NOTHING_MORE = () => ({});

/** One box over a column of its row, its blank the base's value; a hook (`with`) gives it more (a picker's choices). */
function ColumnBox({ slot, p }: { slot: Extract<Slot, { t: 'box' }>; p: HookProps }) {
  const more = (slot.with ? (hookOf(slot.with).useBox ?? NOTHING_MORE) : NOTHING_MORE)(p, slot.column);
  const { project } = useAppState().state;
  const words = columnWords(p.table, slot.column);
  const units = words?.spec as NumberUnits | undefined;
  const keep = (base: BaseValues | undefined) => words?.box === 'flag'
    ? keepFlag(base, slot.column) : keepNumber(base, slot.column, units ?? 1);
  let placeholder = keep(p.base);
  let hint: string | undefined;
  // Older projects can split one row across several named changes. The blank
  // stat inherits the other writer, which may also override this box entirely.
  const c = p.component;
  if (isTweak(c) && (words?.box === 'number' || words?.box === 'flag')) {
    const edits = changesTo(project ?? undefined, c.area, c.row.existing);
    const writer = edits.reverse().find(item => item.id !== c.id && item.columns[slot.column] !== undefined && item.columns[slot.column] !== '');
    if (writer) {
      const value = writer.columns[slot.column];
      placeholder = value === null ? WORDS.keep('None') : keep({ [slot.column]: typeof value === 'boolean' ? Number(value) : String(value) });
      const later = edits.indexOf(writer) < edits.indexOf(c);
      const note = later ? `${quotedName(writer.name)} sets this later and takes priority.` : `An empty box keeps the value from ${quotedName(writer.name)}.`;
      hint = joinHints(words.spec.hint, note);
    }
  }
  return <OwnColumnBox table={p.table} column={slot.column} value={p.cols} onChange={p.setCols} placeholder={placeholder} hint={hint} {...more} />;
}

/** "This name is plural": on or absent. */
function PluralName({ slot, p }: { slot: Extract<Slot, { t: 'plural' }>; p: HookProps }) {
  const noteId = useId();
  return (
    <div data-field={PLURAL_NAME_FIELD}>
      <Checkbox label={slot.label} describedBy={noteId} checked={p.component.namePlural === true} onChange={(on) => p.update({ namePlural: on || undefined })} />
      <p className="rj-note" id={noteId}><Terms>{slot.hint}</Terms></p>
    </div>
  );
}

/** "Based on": the row a new item starts from, among its area's choices (narrowed by a hook where the kind says). */
function BasedOn({ slot, p }: { slot: Extract<Slot, { t: 'basedOn' }>; p: HookProps }) {
  const { component, update } = p;
  if (isTweak(component)) return null;
  const choices = p.choices;
  const groups = slot.choices && choices.groups ? hookOf(slot.choices).choices!(choices.groups, p) : choices.groups;
  return (
    <Field label={slot.label} fieldKey={boxKey(slot)} hint={slot.hint}>
      <Select value={component.row.new ?? ''} onChange={(v) => update({ row: { ...component.row, new: v } } as Partial<ModComponent>)} groups={groups} {...(choices.options ? { options: choices.options } : {})} />
    </Field>
  );
}

/** Whether the item sets a key: a column of its row, or a list it edits (a table's name has a "_"). */
function isSet(component: ModComponent, key: string): boolean {
  if (key.includes('_')) {
    const edit = component.lists?.[key];
    return (edit?.added?.length ?? 0) + (edit?.removed?.length ?? 0) > 0;
  }
  const v = component.columns[key];
  // None (null) is a setting, as a group's count has it.
  return v !== undefined && v !== '';
}

/** A fold of slots: open when the item sets a column of its groups or one of its keys, with "N set" in its title. */
function SlotFold({ slot, p }: { slot: Extract<Slot, { t: 'fold' }>; p: HookProps }) {
  const columns = (slot.groups ?? []).flatMap((id) => columnGroupColumns(TABLE_FIELDS[p.table]?.groups.filter((g) => g.id === id) ?? []));
  const count = columns.filter((c) => p.cols[c] !== undefined && p.cols[c] !== '').length + (slot.keys ?? []).filter((k) => isSet(p.component, k)).length;
  return (
    <div data-fields={[...columns, ...(slot.keys ?? [])].join(' ')}>
      <LazyDisclosure summary={slot.title} rememberKey={`${p.layout.area}:${slot.id}`} count={count} defaultOpen={count > 0}>
        {() => <Slots slots={slot.slots} p={p} />}
      </LazyDisclosure>
    </div>
  );
}

type FoldsSlot = Extract<Slot, { t: 'folds' }>;

/** A table's groups, one fold each. */
function Folds({ slot, p }: { slot: FoldsSlot; p: HookProps }) {
  return (
    <div className="fc-groups">
      {slot.groups.map((id) => (
        <GroupFold key={id} id={id} p={p} more={slot.hooks?.[id]} />
      ))}
    </div>
  );
}

/** A table's groups, one fold each, with the lists placed in each fold after its boxes; a fold counts its lists' changed rows too. */
function FoldsWithLists({ slot, p }: { slot: FoldsSlot; p: HookProps }) {
  const view = useItemView(p.component);
  return (
    <div className="fc-groups">
      {slot.groups.map((id) => (
        <GroupFold key={id} id={id} p={p} more={slot.hooks?.[id]} listsTab={slot.lists} rowsIn={(t) => rowsChanged(p.component, t, view.keptRows(t))} />
      ))}
    </div>
  );
}

/**
 * One group of the table's boxes in one fold, open as the group says or when it holds a value; `more` (a hook) inside
 * it after its boxes, and the lists of `listsTab` placed in a fold of the group's words (their changed rows counted
 * with its boxes, `rowsIn`).
 */
function GroupFold({ id, p, more, listsTab, rowsIn }: { id: string; p: HookProps; more?: string | undefined; listsTab?: string | undefined; rowsIn?: ((table: string) => number) | undefined }) {
  const g = TABLE_FIELDS[p.table]?.groups.find((x) => x.id === id);
  if (!g) throw new Error(`AreaEditor: ${p.table} has no group “${id}”`);
  const columns = columnGroupColumns([g]);
  const tables = listsTab ? listFieldsOn(p.layout.area, p.layout.mode, listsTab, g.label) : [];
  const count = columns.filter((c) => p.cols[c] !== undefined && p.cols[c] !== '').length + tables.reduce((n, t) => n + (rowsIn?.(t) ?? 0), 0);
  const extra = more ? hookOf(more) : undefined;
  return (
    <div data-fields={[...columns, ...tables, ...(extra?.fields?.(p) ?? [])].join(' ')}>
      <LazyDisclosure summary={g.label} rememberKey={`${p.table}:${id}`} count={count} defaultOpen={g.fold === 'open' || count > 0}>
        {() => (
          <>
            <ColumnGroupSection group={g} value={p.cols} onChange={p.setCols} base={p.base} />
            {tables.length > 0 && <PlacedLists component={p.component} area={p.layout.area} mode={p.layout.mode} tab={listsTab!} part={g.label} onChildRows={p.setChildRows} />}
            {extra?.render?.(p)}
          </>
        )}
      </LazyDisclosure>
    </div>
  );
}

/** The keys a list of slots holds: the layout's, and those a hook's renderer adds (its own boxes, set ones). */
function fieldsOf(layout: AreaLayout, slots: readonly Slot[], p: HookProps): string[] {
  const fixed = slotFields(layout, slots);
  const ids = hookIdsOf(slots).filter((id) => hookOf(id).fields);
  if (ids.length === 0) return fixed;
  return [...new Set([...fixed, ...ids.flatMap((id) => hookOf(id).fields!(p))])];
}

/** The hooks a list of slots places (its own slots' and those inside a group's fold), found once per list (the one walk, walkSlots). */
const HOOK_IDS = new WeakMap<readonly Slot[], string[]>();
function hookIdsOf(slots: readonly Slot[]): string[] {
  let ids = HOOK_IDS.get(slots);
  if (!ids) {
    ids = walkSlots(slots).flatMap((s) => (s.t === 'hook' ? [s.id] : s.t === 'folds' ? Object.values(s.hooks ?? {}) : []));
    HOOK_IDS.set(slots, ids);
  }
  return ids;
}

/** The tabs of an area as the editor shows them: its own, merged with its table's goal tabs. */
function tabsOf(layout: AreaLayout, p: HookProps): TabSpec[] {
  const own: TabSpec[] = layout.tabs.map((t) => ({ id: t.id, label: t.label, fields: fieldsOf(layout, t.slots, p), render: () => <Slots slots={t.slots} p={p} /> }));
  if (!layout.table || layout.goal.off) return own;
  const g = layout.goal;
  const inGroups = g.inGroups
    ? Object.fromEntries(Object.entries(g.inGroups).map(([id, slots]) => [id, { fields: fieldsOf(layout, slots, p), render: () => <Slots slots={slots} p={p} /> }]))
    : undefined;
  const merged = withGoalTabs(layout.table, own, p.cols, p.setCols, {
    // Another mod's columns of its own row are drawn by its "From <mod>" tab, not among the leftovers.
    exclude: [...(g.exclude ?? []), ...(g.excludeUnlessSet ?? []).filter((c) => p.cols[c] === undefined), ...[...(p.otherModFields ?? [])].filter((f) => !f.includes('.'))],
    base: p.base,
    ownBoxes: g.ownBoxes,
    groupsFirst: g.groupsFirst,
    intoMore: g.intoMore,
    extra: g.extra ? tweakExtraGroups(layout.area as TweakTarget) : undefined,
    inGroups,
    row: isTweak(p.component) ? p.component.row.existing || undefined : undefined,
  });
  return g.basicsFirst ? [...merged.filter((t) => t.id === 'basics'), ...merged.filter((t) => t.id !== 'basics')] : merged;
}

/** The editor of one component: its area's layout, drawn. */
export function AreaEditor({ component }: { component: ModComponent }) {
  const tweak = isTweak(component);
  const layout = areaLayout(component.area as NewKind | TweakTarget, tweak ? 'change' : 'new');
  if (!layout) throw new Error(`AreaEditor: no layout for ${tweak ? 'a change to' : 'a new'} ${component.area}`);
  // A new kind's editor is mounted afresh for another kind, as each kind's editor was; a change's stays mounted when its
  // area changes, so focus stays on the area picker (its tabs reset through `resetKey`).
  return <Drawn key={tweak ? 'change' : `new:${component.area}`} layout={layout} component={component} />;
}

function Drawn({ layout, component }: { layout: AreaLayout; component: ModComponent }) {
  // Another mod's settings the item can set: a tab per mod read, after its own.
  const project = useAppState().state.project;
  const other = project ? otherModSettingsOf(project, component) : { boxes: [], lists: [] };
  const update = useUpdate(component);
  const tweak = isTweak(component);
  const sourceRow = tweak ? (layout.area === 'defines' ? null : component.row.existing) : component.row.new;
  const gameBase = useBaseRow(layout.table ?? '', layout.noBase ? null : sourceRow);
  const view = useItemView(component);
  // A new item copies its base as this mod leaves it (generate/order.ts), a game row or an item of this mod: its boxes'
  // "Keep (N)" say that value.
  const base = useMemo(() => (tweak || layout.noBase ? gameBase : (startingValues(view) ?? gameBase)), [tweak, layout.noBase, gameBase, view]);
  const choices = useBasedOnChoices(layout, component);
  const p: HookProps = {
    component,
    layout,
    table: layout.table ?? '',
    row: sourceRow ?? '',
    cols: component.columns as ExtraColumns,
    setCols: (columns) => update({ columns }),
    base,
    view,
    // An empty promotion's start has no name worth saying ("Nothing" in the picker): its notes say "the promotion it is based on".
    baseName: choices.labelOf(tweak || component.row.new === NEUTRAL_PROMOTION ? '' : (component.row.new ?? '')),
    rowWords: choices.rowWords,
    choices,
    update,
    setChildRows: (lists) => update({ lists }),
    // Under the mod's spelling and the one the item holds, so neither is taken for a setting with no box.
    otherModLists: new Set(other.lists.flatMap((l) => [l.table.table, storedKey(component.lists, l.table.table) ?? l.table.table])),
    otherModFields: new Set(other.boxes.flatMap((b) => [b.field, `${b.row.fieldPrefix}${storedKey(valuesOf(component, b.row), b.col.column) ?? b.col.column}`])),
  };
  let title = layout.title;
  let intro = 'hook' in layout.intro ? hookOf(layout.intro.hook).render?.(p) : layout.intro.text;
  if (tweak) {
    title = component.area === 'defines' ? component.name || 'Game rules'
      : [choices.rowWords, areaKindName(component.area)].filter(Boolean).join(' · ');
    intro = component.area === 'defines' ? 'Edit the rules for all players in this mod.'
      // An info line, not a problem: a new change starts empty on purpose.
      : `${tweakContents(component as TweakComponent).length === 0 ? 'This change does nothing yet: set a value below. ' : ''}This affects every player using this mod. Leave a box empty to keep its previous value.`;
  } else if (isNew(component, 'building')) {
    const mode = component.ext.availability.mode;
    title = buildingLabel(mode);
    intro = [buildingLimitWords(component.row.new, mode), p.baseName && `Based on ${p.baseName}.`].filter(Boolean).join(' ');
  }
  // A new item's heading names it, then its kind ("Atlantis · Civilization"), as a change's does ("Scout · Unit").
  // One still named as its kind says it once.
  if (!tweak && component.name.trim() && component.name.trim() !== title) title = `${component.name.trim()} · ${title}`;
  const editor = (
    <TabbedEditor
      title={title}
      resetKey={tweak ? `${component.id}:${component.area}` : component.id}
      intro={
        <>
          {intro}
          {!tweak && <DbId component={component} />}
        </>
      }
      before={layout.before && <ChoicePlace.Provider value={component.id}>{hookOf(layout.before).render?.(p)}</ChoicePlace.Provider>}
      tabs={[...tabsOf(layout, p), ...otherModTabs(project, component, update, tweak ? { mode: 'change', name: choices.rowWords ?? '' } : component.row.new ? { mode: 'based', name: p.baseName } : { mode: 'fresh', name: '' })]}
    />
  );
  // A change's game row, for the groups not offered on some rows (ColumnGroup.notForRows).
  const withRow = <GameRowContext.Provider value={tweak ? (sourceRow ?? undefined) : undefined}>{editor}</GameRowContext.Provider>;
  return (
    // Where its choices keep what they took out, for their Undo: the item, and each area a change was pointed at, whose
    // places and lists have the same names (an icon) but other things in them.
    <ChoicePlace.Provider value={`${component.id} ${component.area}`}>
      <PlainNames.Provider value={/^(AI|CitySpecialization|MultiUnit|TacticalMoves)/.test(p.table)}>
        {layout.noBase ? <BlankMeaning.Provider value={NO_BASE_BLANK}>{withRow}</BlankMeaning.Provider> : withRow}
      </PlainNames.Provider>
    </ChoicePlace.Provider>
  );
}
