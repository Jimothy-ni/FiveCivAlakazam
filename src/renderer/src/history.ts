/**
 * The undo history of the open project: the state before each step, kept as it was. An edit never changes a project in
 * place (state.tsx), so keeping one costs a reference and what the edit made anew, and Undo is exact for every edit there
 * is or will be. One list for the whole project, since one edit can change several items (a rename, a delete), and going
 * back takes you to where it was made. In the window only, until the project closes. No React, no browser.
 */

import type { ArtAsset, ModComponent, ModProject } from '../../core/types';
import { isNew, kindOf } from '../../core/types';
import type { HeldTypes } from '../../core/references';
import { audioPlaceLabel } from '../../core/art/audio';
import { fieldLabel } from '../../core/schema/fieldLabels';
import type { Control, Press } from './presses';
import { projectPage } from './projectPages';
import type { Removal } from './removals';
import type { Action, AppState, Made, Offers } from './state';

/** Steps kept; the oldest go first. */
export const MOST_STEPS = 500;

/** The project at one moment, and what goes with it. */
interface Snapshot {
  project: ModProject;
  heldTypes: HeldTypes | undefined;
  removed: Removal[] | undefined;
  made: Readonly<Record<string, Made>> | undefined;
  offers: Offers | undefined;
  /** How many exports had fixed names by then ({@link History.exports}). */
  exports: number;
}
/** What was open. */
type Place = Pick<AppState, 'selection' | 'toolOrigin' | 'originLinked' | 'editorTab' | 'cameFrom'>;

export interface Step {
  before: Snapshot;
  /** Once undone: what Redo puts back. */
  after?: Snapshot;
  from: Place;
  to: Place;
  /** What was pressed or typed in, or what was done. */
  what: string;
  /** The item it was done to: its id, 'properties', or undefined where `what` says it. */
  item?: string | undefined;
  /** The box it is about, and which control there. */
  field?: string | undefined;
  control?: Control | undefined;
  /** Where the caret was before it and after it, for a text. */
  caret?: Press['caret'] | undefined;
  turn?: number | undefined;
  run?: number | undefined;
  stay?: number | undefined;
}
/** What the last Undo or Redo did, and where. */
export interface Said {
  words: string;
  field?: string | undefined;
  control?: Control | undefined;
  caret?: number | undefined;
  /** Tells two of the same words apart. */
  count: number;
}

export interface History {
  /** Oldest first; Undo takes the last. */
  past: readonly Step[];
  /** What was undone; Redo takes the last. */
  future: readonly Step[];
  /** The names each export fixed since the first step: put into an older state when it comes back. */
  exports: readonly ModProject[];
  /** The press being handled, and how things stood when it began. */
  turn?: number | undefined;
  start?: { snapshot: Snapshot; place: Place } | undefined;
  /** What the last Undo or Redo did, until something else is done. */
  said?: Said | undefined;
  count: number;
}
const NONE: History = { past: [], future: [], exports: [], count: 0 };

/** Changes of the project that nobody made: they are kept, and no step. */
const NO_STEP: ReadonlySet<Action['type']> = new Set(['adoptFrozenIds', 'dropAssets', 'addAsset']);

/** Whether two pieces of a project hold the same. Parts they share are not looked into; a key set to nothing is one not there. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((v, i) => sameData(v, (b as unknown[])[i]));
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return Object.keys(x).every((k) => sameData(x[k], y[k])) && Object.keys(y).every((k) => k in x || y[k] === undefined);
}

const snapshot = (s: AppState): Snapshot =>
  ({ project: s.project!, heldTypes: s.heldTypes, removed: s.removed, made: s.made, offers: s.offers, exports: s.history?.exports.length ?? 0 });
const placeOf = ({ selection, toolOrigin, originLinked, editorTab, cameFrom }: AppState): Place => ({ selection, toolOrigin, originLinked, editorTab, cameFrom });
/** An item's own page, from nowhere in particular. */
const at = (selection: string): Place => ({ selection, toolOrigin: undefined, originLinked: undefined, editorTab: undefined, cameFrom: undefined });

/** The first box that differs between two states of an item, by its key as the editors and problems name it. */
function changedKey(was: ModComponent, now: ModComponent): string | undefined {
  const path: string[] = [];
  let [a, b] = [was as unknown, now as unknown];
  const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  while (plain(a) && plain(b) && !(path[0] === 'lists' && path.length === 2)) {
    const [x, y] = [a, b];
    const key = Object.keys({ ...x, ...y }).find((k) => !sameData(x[k], y[k]));
    if (key === undefined) return undefined;
    path.push(key);
    [a, b] = [x[key], y[key]];
  }
  return (path[0] === 'columns' || path[0] === 'lists' ? path.slice(1) : path).join('.') || undefined;
}

/** A step nothing more joins: typing after an Undo is a step of its own. */
const closed = (step: Step): Step => ({ ...step, run: undefined, stay: undefined, turn: undefined });

const nameOf = (c: ModComponent | undefined) => c?.name.trim() || 'Unnamed';

/** What a step is called, what it was done to, and the box. */
function described(state: AppState, next: AppState, action: Action, press: Press | undefined): Pick<Step, 'what' | 'item' | 'field'> {
  const page = projectPage(state.selection)?.id;
  const open = page ?? state.selection;
  const pressed = press?.what?.replace(/^Undo: (.)/, (_m, c: string) => c.toUpperCase()).replace(/^Undo (?:deleting|removing|clearing) /, 'Put back ');
  switch (action.type) {
    case 'addComponent':
      if (action.keepSelection) return { what: pressed ?? `Add ${nameOf(action.component)}`, item: open, field: press?.control?.field };
      return { what: `Add ${nameOf(next.project!.components.at(-1))}` };
    case 'addComponents':
    case 'addExample':
      return { what: `Add ${nameOf(next.project!.components[state.project!.components.length])}` };
    case 'removeComponent':
      if (action.quiet && pressed) return { what: pressed, item: open, field: press?.control?.field };
      return { what: `Delete ${nameOf(state.project!.components.find((c) => c.id === action.id))}` };
    case 'undoRemove':
      return { what: pressed ?? 'Put back' };
    case 'removeFile':
      return { what: `Delete ${state.project!.pack?.files.find((f) => f.sourceAssetId === action.id)?.name ?? 'a file'}` };
    case 'importFile':
      return { what: `Add ${action.file.name}` };
    case 'setFiles':
      return { what: pressed ?? 'Change', item: 'page:media', field: press?.control?.field };
    case 'updateComponent': {
      const was = state.project!.components.find((c) => c.id === action.id);
      const now = next.project!.components.find((c) => c.id === action.id);
      const key = was && now && changedKey(was, now);
      const place = /(?:^|\.)assets\.(.+)$/.exec(key ?? '')?.[1];
      const label = (key && now && fieldLabel(kindOf(now), key)?.label) || (place && (audioPlaceLabel(place) ?? 'Picture'));
      return { what: (!press?.late && pressed) || label || 'Change', item: (!press?.late && page) || action.id, field: press?.control?.field ?? key };
    }
    default:
      return { what: pressed ?? 'Change', item: 'properties', field: press?.control?.field };
  }
}

/** What is open, by the name a step has for it. */
export const openItem = ({ selection }: AppState): string => projectPage(selection)?.id ?? selection;

/** The step in words, by the item's name as it is in that project. */
export function stepWords(step: Pick<Step, 'what' | 'item'> & Partial<Step>, project: ModProject): string {
  const { item } = step;
  const name = item === undefined ? '' : item === 'properties' ? 'Mod properties' : projectPage(item)?.title
    ?? nameOf(project.components.find((c) => c.id === item) ?? step.before?.project.components.find((c) => c.id === item) ?? step.after?.project.components.find((c) => c.id === item));
  return name ? `${step.what}, ${name}` : step.what;
}

/** The history with something said that is no step. */
export const said = (h: History = NONE, words: string): History => ({ ...h, count: h.count + 1, said: { words, count: h.count + 1 } });

/** What only an export fixes, of what it wrote: small enough to keep for each one. */
function namesOf({ formatVersion, properties, components }: ModProject): ModProject {
  const part = ({ dbName }: { dbName?: string | undefined }) => ({ dbName });
  return {
    formatVersion, properties, assets: [],
    components: components.map((c) => ({
      id: c.id, area: c.area, row: c.row, dbName: c.dbName,
      ...(isNew(c, 'civilization') ? { ext: { leader: part(c.ext.leader), ability: part(c.ext.ability) } } : {}),
    }) as unknown as ModComponent),
  };
}

/** `next` with the history that goes with it, once `action` has led there from `state`. */
export function remember(state: AppState, next: AppState, action: Action, press: Press | undefined): AppState {
  if (next === state && action.type !== 'adoptFrozenIds') return state;
  // Opened or closed: the history was the other project's. What a new project starts with (an example) is no step either.
  if (next.session !== state.session || !state.project || !next.project || action.type === 'loadProject') return next.history ? { ...next, history: undefined } : next;
  let h = state.history ?? NONE;
  if (action.type === 'adoptFrozenIds' && (action.session === undefined || action.session === state.session) && (h.past.length || h.future.length))
    return { ...next, history: { ...h, exports: [...h.exports, namesOf(action.exported)] } };
  if (next === state) return next;
  if (press && press.turn !== h.turn) h = { ...h, turn: press.turn, start: { snapshot: snapshot(state), place: placeOf(state) } };
  const top = h.past.at(-1);
  const sameTurn = !!press && top?.turn === press.turn;
  if (action.type === 'select') h = { ...h, said: undefined, ...(sameTurn ? { past: [...h.past.slice(0, -1), { ...top!, to: placeOf(next) }] } : {}) };
  const quiet = () => {
    if (action.type !== 'updateComponent') return false;
    const [was, now] = [state, next].map((s) => s.project!.components.find((c) => c.id === action.id));
    return !!was && !!now && changedKey(was, now) === 'ext.ruleFilter';
  };
  if (NO_STEP.has(action.type) || sameData(state.project, next.project) || quiet()) return next.history === h ? next : { ...next, history: h };

  const { project } = next;
  const done = (past: readonly Step[], future: readonly Step[] = []): AppState => ({ ...next, history: { ...h, past, future, said: undefined } });
  // Its own Undo pressed straight after a change takes the change back, as this one does: not a change to take back in turn.
  const takenBack = (past: readonly Step[], after: Snapshot): AppState | undefined => {
    const last = past.at(-1);
    return press?.undoes && last && sameData(last.before.project, project) ? done(past.slice(0, -1), [...h.future, { ...closed(last), after }]) : undefined;
  };
  const typing = press?.run !== undefined && top?.run === press.run;
  if (press?.left) {
    // Leaving the box refused what was typed there, over a pause too: the steps that came to nothing are gone.
    for (let i = h.past.length - 1; i >= 0 && h.past[i]!.stay === press.stay; i--) if (sameData(h.past[i]!.before.project, project)) return done(h.past.slice(0, i));
  }
  if (sameTurn || typing) {
    const rest = h.past.slice(0, -1);
    if (sameData(top!.before.project, project)) return done(rest);
    return takenBack(rest, top!.before) ?? done([...rest, { ...top!, caret: press!.caret ? { from: top!.caret?.from ?? press!.caret.from, to: press!.caret.to } : top!.caret, ...(next.selection === state.selection ? {} : { to: placeOf(next) }) }]);
  }

  const start = press ? h.start! : { snapshot: snapshot(state), place: placeOf(state) };
  const undone = takenBack(h.past, start.snapshot);
  if (undone) return undone;
  const about = described(state, next, action, press);
  // Added after a wait, when something else was open: it belongs to its item.
  const elsewhere = press?.late && about.item !== undefined && about.item !== start.place.selection && about.item !== start.place.toolOrigin
    ? at(about.item) : action.type === 'importFile' ? at('page:media') : undefined;
  const from = elsewhere ?? start.place;
  const step: Step = { before: start.snapshot, from, to: elsewhere ?? (next.selection === state.selection ? from : placeOf(next)), ...about, control: press?.control, caret: press?.caret, turn: press?.turn, run: press?.run, stay: press?.stay };
  return done([...h.past, step].slice(-MOST_STEPS));
}

/**
 * One step back, or forward again. `adopt` puts the names of an export into a state from before it, links with them:
 * what an exported mod calls its items is not undone.
 */
export function travel(state: AppState, back: boolean, adopt: (state: AppState, exported: ModProject) => AppState): AppState {
  if (!state.project) return state;
  const h = state.history ?? NONE;
  const count = h.count + 1;
  const step = back ? h.past.at(-1) : h.future.at(-1);
  if (!step) return { ...state, history: said(h, back ? 'Nothing to undo.' : 'Nothing to redo.') };
  const now = snapshot(state);
  const { exports, ...kept } = back ? step.before : step.after!;
  const moved: Step = { ...closed(step), ...(back ? { after: now } : { before: now }) };
  let next: AppState = {
    ...state, ...kept, ...(back ? step.from : step.to), returnTask: undefined, freshChange: undefined,
    editRevision: state.editRevision + 1, saveError: null,
    deletedNotice: kept.removed?.some((r) => r.key === state.deletedNotice) ? state.deletedNotice : undefined,
  };
  for (const exported of h.exports.slice(exports)) next = adopt(next, exported);
  const { selection, project } = next;
  if (selection !== 'properties' && !selection.startsWith('page:') && !project!.components.some((c) => c.id === selection)) next = { ...next, ...at('properties') };
  return {
    ...next,
    history: {
      ...h, count, turn: undefined, start: undefined,
      past: back ? h.past.slice(0, -1).map((s, i, all) => (i === all.length - 1 ? closed(s) : s)) : [...h.past, moved],
      future: back ? [...h.future, moved] : h.future.slice(0, -1),
      said: { words: `${back ? 'Undone' : 'Redone'}: ${stepWords(step, project!)}`, field: step.field, control: step.control, caret: step.caret && (back ? step.caret.from : step.caret.to), count },
    },
  };
}

/** The files a step may put back, by name: no save cleans them up while it can. */
export function historyFiles(history: History | undefined): string[] {
  const lists = new Set<readonly ArtAsset[]>();
  for (const { before, after } of [...(history?.past ?? []), ...(history?.future ?? [])]) {
    lists.add(before.project.assets);
    if (after) lists.add(after.project.assets);
  }
  return [...new Set([...lists].flatMap((assets) => assets.map((a) => a.fileName)))];
}
