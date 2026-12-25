import type { ModComponent, ValidationIssue } from '../../../../core/types';
import { WORDS } from '../../../../core/vocabulary';
import { componentTypeName, normalizeTypePrefix } from '../../../../core/ids';
import { audioPlaceLabel } from '../../../../core/art/audio';
import { useAppDispatch, useAppState, useProjectRefs, type ItemPatch, type ProjectRefItem } from '../../state';
import { removeKeepingFocus } from './columns';
import { useShowGameNames, withoutGameNames } from '../../gameNames';
import { issuesFor, plural, problemCounts, toDoLast, useAnalysis } from '../../analysis';
import { isHeld, useHeldTables } from '../../heldRows';
import { findControl, isTextBox, type Control } from '../../presses';
import { FieldErrors, Tabs, WithCodeNames, type SelectOption, type TabSpec } from '../../ui';
import { carriedKind } from '../../../../core/schema/greatWorks';
import { ownChoiceSources, type ColumnChoices, type OwnChoiceSource } from '../../../../core/schema/tableFields/types';
import { BUILDING_PREREQ_OPTION_GROUPS, RESOURCE_OPTION_GROUPS, TECH_OPTIONS, UNIT_OPTION_GROUPS } from './options';
import type { OptionGroup } from '../../../../core/schema/catalog';
import { createContext, Fragment, isValidElement, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { baseRow, type BaseValues } from '../../../../core/schema/baseRows';
import { assetKey, textKey, withAsset, withText, type NewComponent } from '../../../../core/types';
import { strayParts } from '../../../../core/schema/areas';
import { FLAVOR_NAMES } from '../../../../core/schema/civ5data';
import { FLAVORS } from '../../../../core/schema/tableFields/choices';
import { Terms, TipsLine, Words } from '../../terms';
import { hintParts } from '../../../../core/hintParts';
import { shortened, withoutHead } from '../../../../core/format';

export function useUpdate<T extends ModComponent>(component: T) {
  const dispatch = useAppDispatch();
  return (patch: ItemPatch<T>) => dispatch({ type: 'updateComponent', id: component.id, patch: patch as ItemPatch<ModComponent> });
}

/** The project-wide identifier prefix (normalised; '' when none), for deriving display ids and cross-references. */
export function useTypePrefix(): string {
  return normalizeTypePrefix(useProjectRefs().typePrefix);
}

/** "Name (this mod)" options valued by `type(item)`, for the project's own items that `keep` accepts; the same array while the project's references stay the same. */
function useRefOptions(keep: (i: ProjectRefItem) => boolean, type: (i: ProjectRefItem, prefix: string) => string, deps: readonly unknown[]): SelectOption[] {
  const refs = useProjectRefs();
  return useMemo(() => {
    const prefix = normalizeTypePrefix(refs.typePrefix);
    return refs.items.filter(keep).map((i) => ({ value: type(i, prefix), label: `${i.name.trim() || 'Unnamed'} (this mod)` }));
    // keep and type are read through deps (their inputs), not by identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refs, ...deps]);
}

/**
 * The placeholder of a blank "keep" box when the kept value is known from the
 * game catalogue: "Keep (8)". Unknown or meaningless values (a Great Person's
 * cost of -1) give undefined, so the box says only "Keep".
 */
export function keepPlaceholder(base: number | null | undefined): string | undefined {
  return base === null || base === undefined || base < 0 ? undefined : WORDS.keep(base);
}

/**
 * The base-game row an item is based on, for the "Keep (N)" placeholders of its
 * blank boxes: `table` is the game table (Units, Policies, …), `type` the Type
 * picked in Based on. Undefined when `type` is not a base-game row (this mod's
 * own item, nothing picked), so the boxes say "Keep".
 */
export function useBaseRow(table: string, type: string | null | undefined): BaseValues | undefined {
  return useMemo(() => baseRow(table, type), [table, type]);
}

/**
 * Opens the tab that holds a field and moves focus to it, the way a problem's
 * "Go to" does. Given by every {@link EditorShell}; outside one it only moves
 * focus (see {@link focusField}).
 */
const GoToFieldContext = createContext<(field: string) => void>((field) => focusField(field));
export const useGoToField = () => useContext(GoToFieldContext);

/**
 * Every technology a picker may offer: the game's, then the ones this project
 * makes ("Name (this mod)"), which validation and the generators accept as
 * references. `exclude` leaves out one id (a technology cannot require itself).
 */
export function useTechOptions(exclude?: string): SelectOption[] {
  const own = useRefOptions((i) => i.kind === 'technology', (i, prefix) => componentTypeName('technology', i, prefix), []);
  return useMemo(() => {
    const kept = own.filter((o) => o.value !== exclude);
    return kept.length ? [...TECH_OPTIONS, ...kept] : TECH_OPTIONS;
  }, [own, exclude]);
}

/**
 * The project's own components of one kind as picker options, labelled
 * "Name (this mod)" and valued by their Type, leaving out `excludeId` (a
 * component never refers to itself).
 */
function useOwnOptions(kind: 'unit' | 'building' | 'resource', excludeId?: string): SelectOption[] {
  return useRefOptions((i) => i.kind === kind && i.id !== excludeId, (i, prefix) => componentTypeName(kind, i, prefix), [kind, excludeId]);
}

/** `base` with a last "This mod" group of the project's own items, when it has any. */
function withOwn(base: OptionGroup[], own: SelectOption[]): OptionGroup[] {
  return own.length ? [...base, { label: 'This mod', options: own }] : base;
}

/**
 * Every unit a reference picker may offer (a free unit, a builder unit): the
 * game's, then this project's ("Name (this mod)"), which validation and the
 * generators accept. `excludeId` leaves out one component.
 */
export function useProjectUnitOptions(excludeId?: string): OptionGroup[] {
  const own = useOwnOptions('unit', excludeId);
  return useMemo(() => withOwn(UNIT_OPTION_GROUPS, own), [own]);
}

/**
 * Every building a reference picker may offer (a prerequisite building, a
 * granted free building): the game's, then this project's ("Name (this mod)").
 * `excludeId` leaves out the building being edited, which cannot require or
 * grant itself.
 */
export function useProjectBuildingOptions(excludeId?: string): OptionGroup[] {
  const own = useOwnOptions('building', excludeId);
  return useMemo(() => withOwn(BUILDING_PREREQ_OPTION_GROUPS, own), [own]);
}

/**
 * This project's units that have a unit class of their own (every unit not
 * unique to a civilization: a unique unit keeps its base's class), as "Name
 * (this mod)" valued by that class: what a unit-class picker adds to the game's.
 */
export function useProjectUnitClassOptions(withUnique = false): SelectOption[] {
  return useRefOptions((i) => (withUnique ? i.kind === 'unit' : OWN_SOURCES.unitClass.keep(i)), OWN_SOURCES.unitClass.type, [withUnique]);
}

/**
 * This project's buildings that have a building class of their own (every one not unique to a civilization), valued by
 * that class. `withUnique` adds the unique ones by the class they have while everyone's: a class column that resolves
 * them (core/itemView.ts classAsWritten — a free building or free unit) may name them, and gives their base's kind
 * while they are unique.
 */
export function useProjectBuildingClassOptions(withUnique = false): SelectOption[] {
  return useRefOptions((i) => (withUnique ? i.kind === 'building' : OWN_SOURCES.buildingClass.keep(i)), OWN_SOURCES.buildingClass.type, [withUnique]);
}

/**
 * The free-building picker's groups for a building: the game's kinds, then this mod's (unique ones too, by the class
 * they have while everyone's), leaving out the building's own kind as the game would get it (its own class, or its
 * base's while it is unique): a building given its own kind would grant itself, which validation refuses.
 */
export function useFreeBuildingGroups(gameOptions: readonly SelectOption[]): OptionGroup[] {
  const refs = useProjectRefs();
  const own = useProjectBuildingClassOptions(true);
  return useMemo(() => {
    const self = refs.items.find((i) => i.id === refs.open)?.classWritten;
    const written = (value: string) => refs.items.find((i) => i.kind === 'building' && OWN_SOURCES.buildingClass.type(i, normalizeTypePrefix(refs.typePrefix)) === value)?.classWritten ?? value;
    const keep = (o: SelectOption) => !self || written(o.value) !== self;
    const mine = own.filter(keep);
    return [{ label: 'In the game', options: gameOptions.filter(keep) }, ...(mine.length ? [{ label: 'This mod', options: mine }] : [])];
  }, [refs, own, gameOptions]);
}

/**
 * The words a class column's box adds while the item of this mod it names is unique to a civilization: what the game
 * gives meanwhile (core/itemView.ts uniqueClassNote, the words the preview uses).
 */
export function useUniqueClassNote(kind: 'unit' | 'building', value: unknown): string | undefined {
  const refs = useProjectRefs();
  return useMemo(() => {
    const prefix = normalizeTypePrefix(refs.typePrefix);
    const source = kind === 'unit' ? OWN_SOURCES.unitClass : OWN_SOURCES.buildingClass;
    return refs.items.find((i) => i.kind === kind && source.type(i, prefix) === value)?.classNote;
  }, [refs, kind, value]);
}

/** This project's own promotions, as "Name (this mod)" valued by their Type. */
export function useProjectPromotionOptions(): SelectOption[] {
  return useRefOptions(OWN_SOURCES.promotion.keep, OWN_SOURCES.promotion.type, []);
}

/** Every resource a picker may offer: the game's, then this project's ("Name (this mod)"). */
export function useProjectResourceOptions(): OptionGroup[] {
  const own = useOwnOptions('resource');
  return useMemo(() => withOwn(RESOURCE_OPTION_GROUPS, own), [own]);
}

/** Which of the project's items each own source offers, and the value a picker stores for one. */
const OWN_SOURCES: Record<OwnChoiceSource, { keep: (i: ProjectRefItem) => boolean; type: (i: ProjectRefItem, prefix: string) => string }> = {
  unitClass: { keep: (i) => i.kind === 'unit' && i.mode !== 'unique', type: (i, prefix) => componentTypeName('unitClass', i, prefix) },
  buildingClass: { keep: (i) => i.kind === 'building' && i.mode !== 'unique', type: (i, prefix) => componentTypeName('buildingClass', i, prefix) },
  promotion: { keep: (i) => i.kind === 'promotion', type: (i, prefix) => componentTypeName('promotion', i, prefix) },
  project: { keep: (i) => i.kind === 'project', type: (i, prefix) => componentTypeName('project', i, prefix) },
  policy: { keep: (i) => i.kind === 'policy' && !i.branch, type: (i, prefix) => componentTypeName('policy', i, prefix) },
  resource: { keep: (i) => i.kind === 'resource', type: (i, prefix) => componentTypeName('resource', i, prefix) },
  // A unit by its own Type (a unique one too: a free unit, unlike a class, may be one civilization's).
  unit: { keep: (i) => i.kind === 'unit', type: (i, prefix) => componentTypeName('unit', i, prefix) },
  improvement: { keep: (i) => i.kind === 'improvement', type: (i, prefix) => componentTypeName('improvement', i, prefix) },
  // A building or wonder by its own Type, a unique one too (the game reads a building Type, not a class).
  building: { keep: (i) => i.kind === 'building', type: (i, prefix) => componentTypeName('building', i, prefix) },
  uniqueBuilding: { keep: (i) => i.kind === 'building' && i.mode === 'unique', type: (i, prefix) => componentTypeName('building', i, prefix) },
  // A Great Work; one a Great Person may carry: a writing or music not found only by archaeologists.
  greatWork: { keep: (i) => i.kind === 'greatWork', type: (i, prefix) => componentTypeName('greatWork', i, prefix) },
  religion: { keep: (i) => i.kind === 'religion', type: (i, prefix) => componentTypeName('religion', i, prefix) },
  era: { keep: (i) => i.kind === 'era', type: (i, prefix) => componentTypeName('era', i, prefix) },
  victory: { keep: (i) => i.kind === 'victory', type: (i, prefix) => componentTypeName('victory', i, prefix) },
  resolution: { keep: (i) => i.kind === 'resolution', type: (i, prefix) => componentTypeName('resolution', i, prefix) },
  // One a special session can put to the vote: its proposer picks nothing (schema/resolutions.ts, from its effects).
  sessionResolution: { keep: (i) => i.kind === 'resolution' && i.proposer === 'RESOLUTION_DECISION_NONE', type: (i, prefix) => componentTypeName('resolution', i, prefix) },
  leagueProject: { keep: (i) => i.kind === 'leagueProject', type: (i, prefix) => componentTypeName('leagueProject', i, prefix) },
  leagueReward: { keep: (i) => i.kind === 'leagueReward', type: (i, prefix) => componentTypeName('leagueReward', i, prefix) },
  carriedWork: {
    keep: (i) => i.kind === 'greatWork' && carriedKind(i.workClass) && !i.archaeologyOnly,
    type: (i, prefix) => componentTypeName('greatWork', i, prefix),
  },
  // An encyclopedia page: its related pages and its place name this mod's pages too.
  concept: { keep: (i) => i.kind === 'concept', type: (i, prefix) => componentTypeName('concept', i, prefix) },
  // A unit type, an ancient ruin reward, a difficulty level, each by its own Type.
  unitCombat: { keep: (i) => i.kind === 'unitCombat', type: (i, prefix) => componentTypeName('unitCombat', i, prefix) },
  goodyHut: { keep: (i) => i.kind === 'goodyHut', type: (i, prefix) => componentTypeName('goodyHut', i, prefix) },
  handicap: { keep: (i) => i.kind === 'handicap', type: (i, prefix) => componentTypeName('handicap', i, prefix) },
  anyPolicy: { keep: (i) => i.kind === 'policy', type: (i, prefix) => componentTypeName('policy', i, prefix) },
  civilization: { keep: (i) => i.kind === 'civilization', type: (i, prefix) => componentTypeName('civilization', i, prefix) },
  // A goal of this mod's own: every goal list offers it.
  flavor: { keep: (i) => i.kind === 'flavor', type: (i, prefix) => componentTypeName('flavor', i, prefix) },
};

/**
 * The one option resolver: this mod's own items a picker with
 * these choices offers beside the game's ("Name (this mod)"), from `own` and
 * the older `project*` flags, leaving out the item open in the editor (an item
 * never names itself). Every box and list cell reads this, so a picker that
 * offers the game's promotions or resources offers this mod's too.
 */
export function useOwnChoiceOptions(choices: ColumnChoices | undefined): SelectOption[] {
  const refs = useProjectRefs();
  const key = ownChoiceSources(choices).join(' ');
  return useMemo(() => {
    if (!key) return [];
    const prefix = normalizeTypePrefix(refs.typePrefix);
    return (key.split(' ') as OwnChoiceSource[]).flatMap((s) =>
      refs.items.filter((i) => i.id !== refs.open && OWN_SOURCES[s].keep(i)).map((i) => ({ value: OWN_SOURCES[s].type(i, prefix), label: `${i.name.trim() || 'Unnamed'} (this mod)` }))
    );
  }, [refs, key]);
}

/**
 * Every goal a goal list offers: the game's (FLAVOR_NAMES), then this mod's own ("Name (this mod)"), through
 * the one option resolver, so the leader's goals, a city-state's and every item's goal list offer the same.
 */
export function useFlavorNames(): { type: string; label: string }[] {
  const own = useOwnChoiceOptions(FLAVORS);
  return useMemo(() => [...FLAVOR_NAMES, ...own.map((o) => ({ type: o.value, label: o.label }))], [own]);
}

// No name box freezes its database id on blur any more: leaving a box
// unchanged froze "New Civilization". Ids freeze at export (src/core), so the
// id and file names follow every rename until then.

/**
 * The "Game name: CODE." sentence at the end of each editor's intro (only with
 * "Show game names" on), reading the
 * component's stable `dbName` (so it reflects the frozen identity, not the live
 * display name). `kind` is any component kind that maps to a database Type.
 */
export function DbId({ component }: { component: NewComponent }) {
  const prefix = useTypePrefix();
  // A game name: shown only with "Show game names" on (it follows the intro's last sentence).
  if (!useShowGameNames()) return null;
  return (
    <>
      {' '}
      Game name: <code><WithCodeNames text={componentTypeName(component.area, component, prefix)} /></code>.
    </>
  );
}



/* ------------------------------------------------------------------ */

/**
 * A "Go to" asked for from outside the editor (a start-panel card or an Add-menu
 * quick start): the field, and the component whose editor should take it
 * (none: whichever is open). The editor's shell takes it once that component's
 * editor is on the page, so the caller needs no knowledge of its tabs.
 */
let pendingGoTo: { field: string; componentId: string | null } | null = null;
const GO_TO_EVENT = 'fivecam:go-to';

/** The project is closed: a "Go to" no editor took would move the focus in the next one. */
export function forgetGoTo(): void {
  pendingGoTo = null;
}

/** Ask the open editor (or the next one, for `componentId`) to open the tab and folds that hold `field` and focus it. */
export function requestGoTo(field: string, componentId: string | null = null): void {
  pendingGoTo = { field, componentId };
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(GO_TO_EVENT));
}

/**
 * Take a requestGoTo on a page that is not an item's editor (Maps and media: a problem about one file names it
 * `file:<name>`): `take` returns whether it handled the field; one it does not is left for an editor.
 */
export function useGoToRequest(take: (field: string) => boolean): void {
  const now = useRef(take);
  now.current = take;
  useEffect(() => {
    const handle = () => {
      const request = pendingGoTo;
      if (!request || request.componentId || !now.current(request.field)) return;
      pendingGoTo = null;
    };
    handle();
    window.addEventListener(GO_TO_EVENT, handle);
    return () => window.removeEventListener(GO_TO_EVENT, handle);
  }, []);
}

/** What every editor's page has: the `.editor` frame, the heading with its intro, its problems, and who takes a "Go to". */
export function EditorShell({
  title,
  intro,
  head,
  children,
  tabFor,
  placeOf,
  onOpenTab,
}: {
  title: string;
  intro: ReactNode;
  /** More of the head, beside the title while it is folded (what a change edits). */
  head?: ReactNode;
  children: ReactNode;
  /** The tab that holds a field (a problem's `field`), when the editor has tabs. */
  tabFor?: ((field: string) => string | undefined) | undefined;
  /** Where on the page a field stands, for the order of what is left to do; unknown ones last. */
  placeOf?: ((field: string) => number) | undefined;
  /** Opens a tab, before focus moves to the field it holds. */
  onOpenTab?: ((tab: string) => void) | undefined;
}) {
  const goTo = (field: string) => {
    const tab = tabFor?.(field);
    if (tab) onOpenTab?.(tab);
    focusField(field);
  };
  // Take a requestGoTo meant for the component now open, on mount, when another is selected, or when one arrives.
  const selection = useAppState().state.selection;
  const goToNow = useRef(goTo);
  goToNow.current = goTo;
  useEffect(() => {
    const take = () => {
      const request = pendingGoTo;
      if (!request || (request.componentId && request.componentId !== selection)) return;
      // A file under Maps and media is that page's to take (useGoToRequest), not an editor's.
      if (request.field.startsWith('file:')) return;
      pendingGoTo = null;
      goToNow.current(request.field);
    };
    take();
    window.addEventListener(GO_TO_EVENT, take);
    return () => window.removeEventListener(GO_TO_EVENT, take);
  }, [selection]);
  const fieldErrors = useFieldErrors();
  return (
    <GoToFieldContext.Provider value={goTo}>
      <FieldErrors.Provider value={fieldErrors}>
      <div className="editor rj-form">
        {/* The head is kept low, so the first box stands in the upper half of the smallest window: the closed folds
            stand on the title's line (styles.css, "The head of an editor"). */}
        <div className="fc-head">
          {/* tabIndex -1: focus lands here after a delete opens the neighbouring component. */}
          <h1 tabIndex={-1} id="editor-heading"><TitleWords title={title} /></h1>
          <EditorProblems tabFor={tabFor} placeOf={placeOf} onGoTo={goTo} />
          {head}
          <Intro>{intro}</Intro>
          <TipsLine />
        </div>
        <StrayParts />
        {children}
      </div>
      </FieldErrors.Provider>
    </GoToFieldContext.Provider>
  );
}

/** An editor's heading: the item's name, and after the last dot its kind, set lighter. */
function TitleWords({ title }: { title: string }) {
  const dot = title.lastIndexOf(' · ');
  return dot < 0 ? <>{title}</> : <>{title.slice(0, dot)}<span className="fc-title-kind">{title.slice(dot)}</span></>;
}

/** A node's words when it is nothing but text, else undefined. */
function plainText(node: ReactNode): string | undefined {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (Array.isArray(node)) {
    const parts = node.map(plainText);
    return parts.includes(undefined) ? undefined : parts.join('');
  }
  return isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment ? plainText(node.props.children) : undefined;
}

/** The paragraph under an editor's heading: what stays in sight, the rest behind "More" where it stands (split at its line break, core hintParts). */
export function Intro({ children, more = 'about this page' }: { children: ReactNode; /** What its "More" is about, for a screen reader. */ more?: string | undefined }) {
  const [open, setOpen] = useState(false);
  // What follows the words (the item's name in the game) stays as it is.
  const whole = isValidElement<{ children?: ReactNode }>(children) && children.type === Fragment ? children.props.children : children;
  const [words, ...after] = Array.isArray(whole) ? (whole as ReactNode[]) : [whole];
  const text = plainText(words)?.replace(/[^\S\n]+/g, ' ').trim();
  const { stays, tip: rest } = hintParts(text ?? '');
  if (!rest) return <p className="fc-intro"><Terms>{children}</Terms></p>;
  return (
    <p className="fc-intro">
      <Words text={open ? `${stays} ${rest}` : stays} />{' '}
      <button type="button" className="rj-more-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Less' : 'More'}<span className="rj-visually-hidden"> {more}</span>
      </button>
      {after.map((x, i) => <Fragment key={i}>{x}</Fragment>)}
    </p>
  );
}

/** A problem's words: a long one has a line break after what is wrong and what to do, and the rest opens behind "More". */
export function ProblemWords({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const { stays, tip: rest } = hintParts(text);
  if (!rest) return <Words text={text} />;
  return (
    <>
      <Words text={open ? `${stays} ${rest}` : stays} />{' '}
      <button type="button" className="rj-more-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Less' : 'More'}<span className="rj-visually-hidden"> about this problem</span>
      </button>
    </>
  );
}

/** The field a problem names, when validation says (older issues name none). */
export function issueField(issue: ValidationIssue): string | undefined {
  const field = (issue as ValidationIssue & { field?: unknown }).field;
  if (typeof field !== 'string' || !field) return undefined;
  // A problem about one row of a list: that row first (fieldCandidates falls back to the list).
  return typeof issue.row === 'number' ? `${field}#${issue.row}` : field;
}

/**
 * The keys an editor may file a problem's field under, most specific first: the field itself (the key of the box it
 * names: a column, `texts.Help`, `ext.leader.name`, …), then each dotted parent, for a part of a box that holds it
 * (`Building_YieldChanges.YIELD_GOLD` in its list, `Leaders.Boldness` in the leader's fold under `Leaders`).
 */
export function fieldCandidates(field: string): string[] {
  const out: string[] = [field];
  // A row of a list (`<table>#<n>`): then the list itself.
  const hash = field.indexOf('#');
  if (hash > 0) {
    out.push(...fieldCandidates(field.slice(0, hash)));
    return out;
  }
  for (let dot = field.lastIndexOf('.'); dot > 0; dot = field.lastIndexOf('.', dot - 1)) {
    const k = field.slice(0, dot);
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

/** The tab whose `fields` hold a problem's field (or one of its candidates). */
export function tabHolding(tabs: TabSpec[], field: string): string | undefined {
  for (const key of fieldCandidates(field)) {
    const tab = tabs.find((t) => t.fields?.includes(key));
    if (tab) return tab.id;
  }
  return undefined;
}

/** Where a field stands: its tab's place in the row, then its place on the tab (a tab lists its fields from the top). */
function placeInTabs(tabs: TabSpec[], field: string): number {
  for (const key of fieldCandidates(field)) {
    const tab = tabs.findIndex((t) => t.fields?.includes(key));
    if (tab >= 0) return tab * 1000 + tabs[tab]!.fields!.indexOf(key);
  }
  return Infinity;
}

// The rows being filled in, held back from every problem count (src/renderer/src/heldRows.ts).
export { heldRows, setHeld } from '../../heldRows';

/** The open component's own problems, less those an editor shows in place. */
function useEditorIssues(): ValidationIssue[] {
  const { state } = useAppState();
  const { issues } = useAnalysis();
  const held = useHeldTables();
  return issuesFor(issues, state.selection).filter(
    (i) => !(i.code && SHOWN_IN_PLACE.has(i.code)) && !isHeld(i, state.selection, held)
  );
}

/** The open component's errors by the key of the box each is about, less the item's name before the words; the same map while they are the same. */
function useFieldErrors(): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const i of useEditorIssues()) {
    if (i.severity !== 'error' || !i.field || i.row !== undefined || found.has(i.field)) continue;
    const words = withoutHead(i.message);
    found.set(i.field, words.charAt(0).toUpperCase() + words.slice(1));
  }
  const kept = useRef<ReadonlyMap<string, string>>(found);
  if (kept.current.size !== found.size || [...found].some(([k, w]) => kept.current.get(k) !== w)) kept.current = found;
  return kept.current;
}

const cssEscape = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'));

/** The element keyed by a field (`data-field`), or the fold that will mount it (`data-fields`), inside `root`. */
function fieldHolder(root: ParentNode, field: string): { holder: HTMLElement | null; fold: HTMLElement | null } {
  for (const key of fieldCandidates(field)) {
    const sel = `[data-field="${cssEscape(key)}"]`;
    let holder = root.querySelector<HTMLElement>(sel);
    // A group keyed like the box inside it (the free-unit effect and its Free unit box): take the innermost.
    for (let inner = holder?.querySelector<HTMLElement>(sel); inner; inner = inner.querySelector<HTMLElement>(sel)) holder = inner;
    if (holder) return { holder, fold: null };
  }
  for (const key of fieldCandidates(field)) {
    // The one for the fewest fields: the field's own group, not a section that also names it ("What it keeps…").
    const [fold] = [...root.querySelectorAll<HTMLElement>(`[data-fields~="${cssEscape(key)}"]`)].sort((x, y) => x.dataset.fields!.split(' ').length - y.dataset.fields!.split(' ').length);
    if (fold) return { holder: null, fold };
  }
  return { holder: null, fold: null };
}

/**
 * Open every closed `<details>` from `el` up (plain folds and
 * LazyDisclosure folds alike). The toggle event is sent by hand as well, so a
 * fold whose body mounts on open (LazyDisclosure) mounts it now.
 */
function openFoldsAround(el: Element): void {
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
    if (!d.open) {
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
    }
  }
}

/** The lines a list cannot draw, when `holder` is the list itself: they are beside its boxes, under the same key. */
const strayLine = (holder: HTMLElement) => [...(holder.closest('.rj-field') ?? holder).querySelectorAll<HTMLElement>('[data-stray]')].find((e) => e.dataset.stray === holder.dataset.field);

/**
 * Move focus to the control that edits `field` (a Field's `fieldKey`, or a
 * validation field that stands for one: see {@link fieldCandidates}), opening
 * every folded section around it first. Tries for a short while, since the tab
 * that holds it may only now be mounting, and a lazy fold mounts its body only
 * once opened.
 */
export function focusField(field: string, tries = 12): void {
  findField(field, tries, (holder) => {
    // An entry drawn as a small form: its first box, not the Remove in its title line.
    // A line its list cannot draw (an item deleted since) is what is wrong with the list: its Remove, before the list's boxes.
    const control = holder.matches('input, select, textarea, button') ? holder : (strayLine(holder)?.querySelector<HTMLElement>('button') ?? (holder.querySelector(':scope.fc-entry-form > .rj-form-grid') ?? holder).querySelector<HTMLElement>('input, select, textarea, button:not(.rj-help)'));
    (control ?? holder).focus();
    holder.scrollIntoView?.({ block: 'nearest' });
  });
}

/**
 * Bring the control an Undo changed into view and mark it for a moment: the very box, line or tick, not the whole list it is
 * in. `focused` says whether it takes the focus; `caret` is where the change was in its text.
 */
export function showControl({ field, control, caret }: { field: string; control?: Control | undefined; caret?: number | undefined }, focused: (el: HTMLElement) => boolean): void {
  // The one shown before is no longer looked for, watched or marked, or it would take the mark back.
  endShown();
  let over = false;
  endShown = () => { over = true; };
  const look = (tries: number) => findField(field, tries, (holder, left) => {
    if (over) return;
    const root = holder.closest('.editor')!;
    const holders = [...root.querySelectorAll<HTMLElement>(`[data-field="${cssEscape(holder.dataset.field ?? field)}"]`)];
    // Its tab or fold may only now be mounting: for a while only itself will do, then what stands in its place.
    const el = control && findControl(holders, control, left <= 6);
    if (control && !el && left > 6) return void setTimeout(() => look(left - 1), 25);
    if (el) openFoldsAround(el);
    if (el && focused(el)) el.focus({ preventScroll: true });
    if (el && caret !== undefined && isTextBox(el) && el.type !== 'number') el.setSelectionRange(caret, caret);
    let box: HTMLElement | undefined;
    const mark = () => {
      const fits = el ? frameOf(el, holder) : (holder.closest<HTMLElement>('.rj-field') ?? holder);
      if (fits !== box) {
        // Taken off first, so the same box is marked again.
        for (const b of [box, fits]) b?.classList.remove('fc-shown');
        void fits.offsetWidth;
        fits.classList.add('fc-shown');
        box = fits;
      }
      fits.scrollIntoView?.({ block: 'nearest' });
      el?.scrollIntoView?.({ block: 'nearest' });
    };
    mark();
    const unmark = () => box?.classList.remove('fc-shown');
    const end = setTimeout(unmark, SHOWN_MS);
    // A notice that comes with the change pushes the box down or makes it larger a moment later; what the person does next
    // ends the watch.
    const watch = new AbortController();
    const later = [100, 250, 500, 900].map((ms) => setTimeout(mark, ms));
    const stop = () => {
      for (const t of later) clearTimeout(t);
      watch.abort();
    };
    for (const e of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(e, stop, { capture: true, signal: watch.signal });
    setTimeout(stop, 1000);
    // Its own end is called off too, or it would take the mark off the next change of the same box too soon.
    endShown = () => { clearTimeout(end); stop(); unmark(); };
  });
  look(12);
}
let endShown = () => {};
/** How long the mark stays (styles.css fc-shown). */
const SHOWN_MS = 1600;

/** What to mark for one control: it with its name and what is said under it, while that is one box's and fits in the pane (large text). */
function frameOf(el: HTMLElement, holder: HTMLElement): HTMLElement {
  let frame = el;
  const room = (el.closest('main')?.clientHeight ?? 0) * 0.6;
  for (let up = el.parentElement; up && holder.closest('.editor')?.contains(up) && !up.matches('.editor, .editor-tabpanel, details'); up = up.parentElement) {
    if (up.querySelectorAll('input, select, textarea').length > 1 || (!el.matches('input, select, textarea') && up.querySelectorAll('button:not(.rj-help)').length > 1)) break;
    if (room && up.offsetHeight > room) break;
    frame = up;
    if (up.matches('.rj-field, label, li, tr')) break;
  }
  return frame;
}

/** Find the element of a field in the open editor, its folds opened, and do something with it. */
function findField(field: string, tries: number, found: (holder: HTMLElement, left: number) => void): void {
  const attempt = (left: number) => {
    const editor = document.querySelector('.editor');
    const { holder, fold } = editor ? fieldHolder(editor, field) : { holder: null, fold: null };
    if (holder) {
      openFoldsAround(holder);
      return found(holder, left);
    }
    // A column inside a folded group whose body is not mounted: open the group, then look again.
    const details = fold?.querySelector('details');
    if (details) openFoldsAround(details);
    if (left > 0) setTimeout(() => attempt(left - 1), 25);
  };
  setTimeout(() => attempt(tries), 0);
}

/**
 * Words for a text the open item's area does not have, and images at a place it has none (a hand edit or another
 * version of the app; validation warns with `texts.<column>` and `assets.<place>`): shown under the problems, each
 * with Remove, so "Go to" lands on it and it can be taken out. Nothing is drawn for an item with none.
 */
function StrayParts() {
  const { state, dispatch } = useAppState();
  const c = state.project?.components.find((x) => x.id === state.selection);
  if (!c) return null;
  const stray = strayParts(c);
  if (stray.texts.length === 0 && stray.assets.length === 0) return null;
  const remove = (e: { currentTarget: HTMLElement }, patch: Partial<ModComponent>) => removeKeepingFocus(e.currentTarget, () => dispatch({ type: 'updateComponent', id: c.id, patch }));
  const clip = (w: unknown) => shortened(String(w), 58);
  return (
    <section className="fc-stray" data-fields={[...stray.texts.map(textKey), ...stray.assets.map(assetKey)].join(' ')}>
      <h2>Words, images and recordings it does not use</h2>
      <p className="rj-note"><Terms>Kept in the project file by a hand edit or another version of 5CAM. They are not written to the mod.</Terms></p>
      <ul>
        {stray.texts.map((column) => (
          <li key={`t-${column}`} data-field={textKey(column)}>
            Words for {column}: “{clip(c.texts[column])}”{' '}
            <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Remove the words for ${column}`} onClick={(e) => remove(e, { texts: withText(c.texts, column, '') })}>
              Remove
            </button>
          </li>
        ))}
        {stray.assets.map((place) => (
          <li key={`a-${place}`} data-field={assetKey(place)}>
            {audioPlaceLabel(place) ? <>A recording for “{audioPlaceLabel(place)}”</> : <>An image for {place}</>}{' '}
            <button type="button" className="rj-btn rj-secondary rj-small" aria-label={audioPlaceLabel(place) ? `Remove the recording for ${audioPlaceLabel(place)}` : `Remove the image for ${place}`} onClick={(e) => remove(e, { assets: withAsset(c.assets, place, null) })}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Issue codes an editor already shows where they are fixed (the prefix notice in Mod properties). */
const SHOWN_IN_PLACE = new Set(['prefix-changed']);

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x));

/** What is left to do in the order of the page, its first tab first (the name before the icon); problems keep theirs. */
function todosInPageOrder(issues: ValidationIssue[], placeOf: ((field: string) => number) | undefined): ValidationIssue[] {
  if (!placeOf || !issues.some((i) => i.todo)) return issues;
  const at = new Map(issues.map((i) => [i, i.todo ? placeOf(issueField(i) ?? '') : -1]));
  return [...issues].sort((a, b) => (at.get(a) === at.get(b) ? 0 : at.get(a)! - at.get(b)!));
}

/**
 * The open component's own problems, at the top of its editor (above
 * the thing they are about), so they are seen where they are fixed rather
 * than only in the preview rail. The live region is on the page before its
 * words, or a screen reader would not say them: it mounts empty and is filled after.
 */
function EditorProblems({ onGoTo, tabFor, placeOf }: { onGoTo: (field: string) => void; tabFor?: ((field: string) => string | undefined) | undefined; placeOf?: ((field: string) => number) | undefined }) {
  // Issues an editor shows in place, with its own actions, are not repeated here.
  const mine = todosInPageOrder(toDoLast(useEditorIssues()), placeOf);
  // A "(Modders: …)" aside in a problem shows only with "Show game names" on.
  const names = useShowGameNames();
  const say = (message: string) => (names ? message : withoutGameNames(message));
  const ref = useRef<HTMLDivElement>(null);
  // The region mounts empty; its words arrive on the next commit.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // Fields with no tab are reachable only when something on the page holds
  // them (a field above the tabs, Mod properties): checked after each render.
  const [onPage, setOnPage] = useState<ReadonlySet<string>>(() => new Set());
  // On every render, since the page under the editor changes without this component's inputs
  // changing; the state is set only when the found set differs, so it settles at once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const editor = ref.current?.closest('.editor');
    const found = new Set<string>();
    // A field a tab holds is reachable anyway; only the others are looked for, in
    // one pass over the page's keys (a selector per problem cost some 30 ms a
    // keystroke on a long tab with every fold open).
    const looked = mine.map(issueField).filter((f): f is string => f !== undefined && tabFor?.(f) === undefined);
    if (editor && looked.length > 0) {
      const keys = new Set<string>();
      for (const el of Array.from(editor.querySelectorAll('[data-field], [data-fields]'))) {
        const one = el.getAttribute('data-field');
        if (one) keys.add(one);
        for (const k of (el.getAttribute('data-fields') ?? '').split(/\s+/)) if (k) keys.add(k);
      }
      for (const f of looked) if (fieldCandidates(f).some((k) => keys.has(k))) found.add(f);
    }
    if (!sameSet(found, onPage)) setOnPage(found);
  });
  const { errors, warnings, todos = 0 } = problemCounts(mine);
  // What is only not filled in yet is not an alarm: said as what is left to do, after anything that is.
  const lead = [
    errors ? `${plural(errors, 'error blocks', 'errors block')} export${warnings ? `, and ${plural(warnings, 'warning is', 'warnings are')} worth a look` : ''}.`
      : warnings ? `${plural(warnings, 'warning is', 'warnings are')} worth a look.` : '',
    todos ? `Still to do: ${plural(todos, 'thing', 'things')}.` : '',
  ].filter(Boolean).join(' ');
  const mixed = [errors, warnings, todos].filter((n) => n > 0).length > 1;
  // The live region says the lead once and then empties (or the page would hold the
  // sentence twice, once drawn and once for screen readers). The drawn lead is the one that stays.
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    if (!ready) return;
    setSpoken(lead);
    if (!lead) return;
    const t = setTimeout(() => setSpoken(''), 2500);
    return () => clearTimeout(t);
  }, [ready, lead]);
  const problems = (
    <ul className="fc-problems rj-rows">
      {mine.map((i, n) => {
        const field = issueField(i);
        const reachable = field !== undefined && (tabFor?.(field) !== undefined || onPage.has(field));
        return (
          <li key={n} className="rj-row">
            <span className="rj-grow"><ProblemWords text={say(i.message)} /></span>
            <span className="rj-row-badges">
              {mixed && (
                <span className={i.severity === 'error' ? 'rj-badge rj-bad' : i.todo ? 'rj-badge rj-neutral' : 'rj-badge rj-warn'}>{i.severity === 'error' ? 'Error' : i.todo ? 'To do' : 'Warning'}</span>
              )}
            </span>
            {field !== undefined && reachable && (
              <button type="button" className="rj-text-btn" aria-label={`Go to the field: ${hintParts(say(i.message)).stays}`} onClick={() => onGoTo(field)}>
                Go to
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <div ref={ref} className={errors ? 'rj-notice rj-bad' : 'fc-in-head'}>
      {/* The lead is drawn in the first pass, so the notice does not grow under the
          pointer a moment after the editor opens (a click or the first keys landed
          in the wrong place). Screen readers hear it from the live region beside it,
          which mounts empty and is filled after, holds the
          words only, not the Go to buttons, and empties once said,
          so the sentence is on the page once. */}
      {errors > 0 && (
        <p className="rj-words fc-lead">
          <strong>{lead}</strong>
        </p>
      )}
      <div className="rj-words rj-visually-hidden" role="status">
        {spoken}
      </div>
      {mine.length > 0 && (
        errors ? problems : (
          <details className="rj-disclosure fc-head-fold fc-problems-fold">
            <summary className="fc-lead">{lead}</summary>
            <div className="rj-body">{problems}</div>
          </details>
        )
      )}
    </div>
  );
}

/** A tab's problem marker: the count of problems on the fields it holds, errors first. */
function tabMarkers(tabs: TabSpec[], issues: ValidationIssue[]): Record<string, ReactNode> {
  const held = new Map<string, ValidationIssue[]>();
  for (const i of issues) {
    const f = issueField(i);
    const tab = f === undefined ? undefined : tabHolding(tabs, f);
    if (tab) held.set(tab, [...(held.get(tab) ?? []), i]);
  }
  const markers: Record<string, ReactNode> = {};
  for (const [tab, list] of held) {
    const { errors, warnings, todos = 0 } = problemCounts(list);
    markers[tab] = (
      <>
        {' '}
        <span className={errors ? 'rj-badge rj-bad' : warnings ? 'rj-badge rj-warn' : 'rj-badge rj-neutral'}>
          {errors ? plural(errors, 'error', 'errors') : warnings ? plural(warnings, 'warning', 'warnings') : todos}
          {!errors && !warnings && <span className="rj-visually-hidden"> to do</span>}
        </span>
      </>
    );
  }
  return markers;
}

/**
 * The shape the tab-based editors all collapse to: an {@link EditorShell}
 * wrapping a {@link Tabs}. Pass `resetKey={component.id}` so the active tab
 * resets when a different component is selected. Each tab's `fields` lets a
 * problem lead to it: the tab carries a marker, and "Go to" opens it.
 */
export function TabbedEditor({
  title,
  intro,
  resetKey,
  tabs,
  before,
}: {
  title: string;
  intro: ReactNode;
  resetKey?: string | undefined;
  tabs: TabSpec[];
  /** Fields shown above the tabs (a tweak's name and target). */
  before?: ReactNode;
}) {
  const issues = useEditorIssues();
  const { state: { editorTab, history }, dispatch } = useAppState();
  const [goTo, setGoTo] = useState<{ tab: string } | null>(() =>
    editorTab && editorTab.key === resetKey ? { tab: editorTab.id } : null);
  // Undo and Redo go back to the tab the change was made on.
  const travels = history?.count ?? 0;
  const followed = useRef(travels);
  useEffect(() => {
    if (followed.current === travels) return;
    followed.current = travels;
    const tab = editorTab && editorTab.key === resetKey ? editorTab.id : tabs[0]?.id;
    if (tab) setGoTo({ tab });
  }, [travels, editorTab, resetKey, tabs]);
  const rememberTab = (id: string) => {
    if (resetKey) dispatch({ type: 'editorTab', key: resetKey, id });
  };
  return (
    <EditorShell title={title} intro={intro} tabFor={(field) => tabHolding(tabs, field)} placeOf={(field) => placeInTabs(tabs, field)} onOpenTab={(tab) => { setGoTo({ tab }); rememberTab(tab); }} head={before}>
      <Tabs resetKey={resetKey} rememberTab={rememberTab} tabs={tabs} markers={tabMarkers(tabs, issues)} goTo={goTo} />
    </EditorShell>
  );
}
