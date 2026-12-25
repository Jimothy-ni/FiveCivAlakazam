import type { FailedMeanwhile } from '../../core/failureWords';
import { projectPage } from './projectPages';
import type { PackFile } from '../../core/packFiles';
import React, { createContext, useContext, useEffect, useMemo, useReducer } from 'react';
import { policyPlace } from '../../core/policySquares';
import type { ArtAsset, ModComponent, ModProject, ModProperties, ModRelationship } from '../../core/types';
import { onFreeSquares } from '../../core/freeSquares';
import { abilityIdentity, comparableName, componentTypeName, normalizeTypePrefix } from '../../core/ids';
import { classAsWritten, itemView, uniqueClassNote } from '../../core/itemView';
import { choiceLabel } from '../../core/schema/childTables';
import { BUILDING_CLASSES, UNIT_CLASSES } from '../../core/schema/tableFields/choices';
import type { ExampleParts } from '../../core/exampleTools';
import { copyTypePrefix, placeExample } from '../../core/examplePlace';
import { keptFiles, putBack, removeFile, removePart, type Removal } from './removals';
import { remember, said, travel, type History } from './history';
import { pressNow, watchTyping, type Press } from './presses';
import { adoptFrozenIds } from '../../core/adoptIds';
import { followMovedTypes, settleTypes, typesFollowed, type HeldTypes } from '../../core/references';
import type { FiveCamApi, OpenedProject, RecoveryInfo, UpgradeInfo } from '../../preload/api';
import { assetIdsOf, type ComponentKind, isNew, isTweak, kindOf } from '../../core/types';

declare global {
  interface Window {
    fiveCam: FiveCamApi;
  }
}

/** An item made at a list or box, what that held before, and the one made there just before it. */
export interface Made { id: string; as: ModComponent; was: unknown; before?: Made | undefined }

/** What the Undo of each choice gives back: by its place, then by the choice. */
export type Offers = ReadonlyMap<string, ReadonlyMap<symbol, unknown>>;

export interface AppState {
  projectDir: string | null;
  project: ModProject | null;
  /** Component id, 'properties', or a project page with its optional context. */
  selection: string;
  /** Transient route back from project tools. Never written to the project. */
  toolOrigin?: string | undefined;
  /**
   * Whether the page was opened from its origin itself (a link in the item), so it offers "Back to" it. A page
   * opened from the side list keeps the item alive (its tab, search and place) but offers no back link.
   */
  originLinked?: boolean | undefined;
  /** Counts each choice in the side list of the page already open: the page goes back to its start. */
  pageRestart?: number | undefined;
  /** Landing task to refocus after backing out of a project tool. */
  returnTask?: string | undefined;
  /** Only defer the empty-change notice on the first visit to a new game item. */
  freshChange?: string | undefined;
  /**
   * The open item (`at`) was opened from a list of another (`to`), where it had just been made: "Back to" leads to that
   * list (`field`). Kept while it, or a page visited from it, is open. Never written to the project.
   */
  cameFrom?: { at: string; to: string; field: string } | undefined;
  editorTab?: { key: string; id: string } | undefined;
  /**
   * What "Make a new promotion" (or unit) made and what its box held before, by the place it was pressed at (MakeNew.tsx):
   * its Undo stays while another item is open. `as`: the new item as it was made. Never written to the project.
   */
  made?: Readonly<Record<string, Made>> | undefined;
  /**
   * What each choice took out, for its Undo, by the place it was made at (an item and its area, a page) and the choice
   * (editors/shared/choiceUndo.tsx): kept while the project is open, other items opened or not. Never written to the project.
   */
  offers?: Offers | undefined;
  /**
   * Bumped on every material edit. Together with `savedRevision` this replaces a
   * `dirty` boolean: a save captures the revision it is persisting, so a save
   * that finishes *after* a newer edit can no longer clear that newer edit's
   * unsaved state (the autosave completion race).
   */
  editRevision: number;
  /** Highest `editRevision` confirmed written to disk. */
  savedRevision: number;
  /** A save is currently in flight (drives the "Saving…" indicator). */
  saving: boolean;
  /** Message from the most recent failed save, or null when the last attempt succeeded. */
  saveError: string | null;
  /** When the last save finished (ms since the epoch), for "Saved 14:02"; null until one has. */
  savedAt: number | null;
  /**
   * Which open project this is: bumped by every load and close. Save actions
   * carry the session they started in, so a late save of one project can never
   * mark the next project saved.
   */
  session: number;
  /** "Close project" was asked for: pending edits are being saved first. */
  closing: boolean;
  /** The last "Close project" was called off because the changes could not be saved. */
  notClosed?: boolean | undefined;
  /** That save failed: whether to close anyway is asked, until it is answered. */
  askClose?: boolean | undefined;
  /** The project was not closed because a file could not be added meanwhile: what to say, until whether to close anyway is answered. */
  failedMeanwhile?: FailedMeanwhile | undefined;
  /** A one-off message about the project just opened (its backup was opened), or null. */
  notice: string | null;
  /** The technical text behind `notice` (shown folded away), or null. */
  noticeDetails?: string | null;
  /**
   * The project was offered by the main process (the startup project, a second
   * launch's) and taken here, but the main process has not yet been told: until
   * it is (useProjectAutosave does it), the project is not open there and
   * cannot be saved.
   */
  confirmPending?: boolean;
  /**
   * An edit that must reach disk at once, not after the autosave delay: the
   * identities an export froze (a killed app must not lose which Types a
   * shipped mod uses). Saved immediately while above `savedRevision`.
   */
  flushRevision?: number;
  /** The links waiting for an item's name to be its own again (references.ts). Never written to the project. */
  heldTypes?: HeldTypes | undefined;
  /** An edit that could not be worked out: the project stands as it was before it, and the window says so (Stopped.tsx). */
  failed?: { error: unknown } | undefined;
  /** What was deleted since the project was opened, oldest first, for Undo (removals.ts). Never written to the project. */
  removed?: Removal[] | undefined;
  /** Files of pictures and recordings an edit took out, which its Undo may put back: no save cleans them up. */
  undoFiles?: string[] | undefined;
  /** The `removed` entry the "Deleted …" message is about, until it is undone or dismissed. */
  deletedNotice?: string | undefined;
  /** Every edit since the project was opened, for Undo and Redo (history.ts). Never written to the project. */
  history?: History | undefined;
}

/** Whether the in-memory project has edits not yet confirmed on disk. */
export function isDirty(state: AppState): boolean {
  return state.editRevision > state.savedRevision;
}

/** A change to an item: its new parts, or a function of the item as it is when the change lands. */
export type ItemPatch<T> = Partial<T> | ((now: T) => Partial<T>);

type ComponentEdit =
  | { type: 'addComponent'; component: ModComponent; /** Add it without opening it (a part another editor adds for you, such as a change to the Great Writer holding a name). */ keepSelection?: boolean }
  | {
      type: 'updateComponent'; id: string;
      /** What changes; a function reads the item as it is then (an import that finishes after other edits). */
      patch: ItemPatch<ModComponent>;
    };

/** `press`: what the edit came from (presses.ts), which the app's own dispatch adds. */
export type Action = (
  | {
      type: 'loadProject';
      projectDir: string;
      project: ModProject;
      /** The startup auto-open: ignored if the user has opened a project in the meantime. */
      ifNoneOpen?: boolean;
      /** The project file was damaged or missing and its backup copy was opened. */
      recovered?: boolean;
      /** Why the backup was opened (shown in the notice), when known. */
      recovery?: RecoveryInfo;
      /** The file was in an older format (shown in the notice). */
      upgraded?: UpgradeInfo;
      /** What the loader dropped from a current file that it could not use (shown in the notice). */
      tidied?: string[];
      /** Its project file is not there yet: the first save makes it. */
      unwritten?: boolean;
      /**
       * What to do in the project once it is open, given its session. The number is not known before: another project
       * can open while a folder is being chosen (one a second launch offers).
       */
      then?: (session: number) => Action;
    }
  | { type: 'projectConfirmed'; session: number }
  | { type: 'closeProject' }
  | { type: 'requestClose' }
  /** `failed`: the save before the close failed, so closing without it is offered. */
  | { type: 'cancelClose'; failed?: boolean; /** Everything is saved, but this could not be added or exported. */ failedMeanwhile?: FailedMeanwhile; /** Another question is asked in its place. */ quiet?: boolean }
  | { type: 'keepOpen' }
  | { type: 'dismissNotice' }
  /** `session`: the project the export started in; another project's export is ignored. */
  | { type: 'adoptFrozenIds'; exported: ModProject; session?: number }
  | { type: 'setProperties'; properties: Partial<ModProperties> }
  /** An edit of the rules about other mods as they are now. `session`: the project it was made in; another's is ignored. */
  | { type: 'editModRules'; session: number; edit: (rules: ModRelationship[]) => ModRelationship[] }
  | ComponentEdit
  | { type: 'addComponents'; components: ModComponent[] }
  /**
   * An example's parts, with the project's record of each of its pictures (examplePictures.ts). `session`: the project
   * they were saved in; another's is ignored. `own`: a new project made from it, which takes its words too, and a
   * prefix no other copy has (copyTypePrefix). The names in the game's database start with the project's own prefix either way: with the example's, the copy and the published
   * mod would hold the same names, and the game refuses the second of the two.
   */
  | { type: 'addExample'; parts: ExampleParts; saved: ReadonlyMap<string, ArtAsset>; session: number; own?: boolean }
  /** Delete a part, or a file under Maps and media. What went is kept in `removed` until the project is closed. */
  /** `quiet`: it was only just made and is taken back where it was made, which says so itself. */
  | { type: 'removeComponent'; id: string; quiet?: boolean }
  | { type: 'removeFile'; id: string }
  /** Put back what a delete took (a `removed` entry's key), and open it. */
  | { type: 'undoRemove'; key: string }
  | { type: 'dismissDeleted' }
  | { type: 'setFiles'; files: PackFile[] }
  | { type: 'importFile'; file: PackFile; asset: ArtAsset; session: number }
  /** `session`: the project it was imported into; another's is ignored. */
  | { type: 'addAsset'; asset: ArtAsset; session: number }
  /** `fromMap`: chosen in the side list, which opens a place, not a step back to return from. */
  /** `from`: the item and the list it is opened from, to come back to (MakeNew). */
  | { type: 'select'; selection: string; fromMap?: boolean; from?: { to: string; field: string } }
  | { type: 'editorTab'; key: string; id: string }
  | { type: 'rememberMade'; at: string; made: Made | undefined }
  /** `next`: what an Undo there gives back, or how it follows from what is kept now; null for nothing any more. */
  | { type: 'rememberOffer'; place: string; key: symbol; next: unknown }
  // `session` is the AppState.session the save began in; a mismatch means the
  // project has changed since, and the action is ignored.
  | { type: 'saveStarted'; session?: number }
  | { type: 'markSaved'; revision: number; session?: number }
  | { type: 'saveFailed'; error: string; session?: number }
  | { type: 'retrySave' }
  /** A message about the open project from outside an edit (a save kept a file another program changed): shown as the notice. */
  | { type: 'showNotice'; text: string; details?: string; session?: number }
  /** Asset records the last save left out (nothing uses them and their files are gone): dropped here too, not an edit. */
  | { type: 'dropAssets'; ids: string[]; session?: number }
  /** One step back in the history of edits, or forward again. */
  | { type: 'undo' }
  | { type: 'redo' }
  /** Something was taken back by leaving its box: the words for it. */
  | { type: 'sayUndone'; words: string }
) & { press?: Press };

/** The action that takes a project the main process opened, with all it has to say of the file. */
export const asLoaded = (opened: OpenedProject): Extract<Action, { type: 'loadProject' }> => ({
  type: 'loadProject',
  projectDir: opened.projectDir,
  project: opened.project,
  ...(opened.recovered ? { recovered: true } : {}),
  // Why the backup was opened, and the name of the damaged copy kept beside it.
  ...(opened.recovery ? { recovery: opened.recovery } : {}),
  ...(opened.upgraded ? { upgraded: opened.upgraded } : {}),
  ...(opened.tidied?.length ? { tidied: opened.tidied } : {}),
});

/** The clean save state shared by load/close and a freshly created project. */
const SAVED: Pick<
  AppState,
  'editRevision' | 'savedRevision' | 'saving' | 'saveError' | 'savedAt' | 'closing' | 'notClosed' | 'askClose' | 'failedMeanwhile' | 'notice' | 'noticeDetails' | 'confirmPending' | 'flushRevision'
> = {
  editRevision: 0,
  savedRevision: 0,
  saving: false,
  saveError: null,
  savedAt: null,
  closing: false,
  notClosed: false,
  askClose: false,
  failedMeanwhile: undefined,
  notice: null,
  noticeDetails: null,
  confirmPending: false,
  flushRevision: 0,
};

/** What the user is told when a project's backup copy was opened instead of its damaged or missing file. */
const RECOVERED_NOTICE =
  'The project file was damaged or missing, so its backup copy from the save before was opened. Check your latest changes.';

/** The notice for a recovered project: what was wrong, what was opened, and where the damaged file was kept. */
function recoveredNotice(recovery: RecoveryInfo | undefined): string {
  if (!recovery) return RECOVERED_NOTICE;
  const kept = recovery.damagedCopy
    ? ` The damaged file was kept as ${recovery.damagedCopy.split(/[\\/]/).pop()} in the project folder.`
    : '';
  return `${recovery.reason} Its backup copy from the save before was opened instead; check your latest changes.${kept}`;
}

/** Changes said as a list of their own under what they are, which {@link OpenNotice} draws: a line each, marked "• ". */
const changesList = (lead: string, changes: readonly string[]): string => `\n${lead}${changes.map((c) => `\n• ${c.replace(/^\p{Ll}/u, (ch) => ch.toUpperCase())}${/[.!?]$/.test(c) ? '' : '.'}`).join('')}\n`;

/** The notice for a current project file the loader tidied: what it dropped, per item, so nothing goes unseen. */
export function tidiedNotice(tidied: readonly string[]): string {
  return `5CAM could not use everything in this project’s file as it was, so it changed or removed some of it. A copy of the file from before is kept in the project folder. ${changesList('What changed:', tidied)}`;
}

/** The notice for a project opened from a file an older version saved: it is saved in the new format, and the old file is kept. */
export function upgradedNotice(upgraded: UpgradeInfo): string {
  // Lists that held the same entry twice now hold it once (format 8): said, with where, so nothing changes unseen.
  const merged = upgraded.merged?.length
    ? changesList('Some lists held the same entry twice; each is kept once now, as the game used it:', upgraded.merged)
    : '';
  // A box and a setting of the same column held two values, or a setting the older version never wrote went (format 9).
  const changed = upgraded.changed?.length ? changesList('These are different now:', upgraded.changed) : '';
  return `This project was made with an older version of 5CAM. It will be saved in the new format, which older versions cannot open; a copy of the old file is kept as ${upgraded.copy} in the project folder when it is first saved.${merged}${changed}`;
}

/**
 * Apply a partial patch to a component, preserving its identity and discriminant.
 *
 * Spreading a `Partial<ModComponent>` onto a union member widens the result off
 * the union, so a cast is unavoidable here — but pinning what the item is
 * (its id; a new item's kind and that its row is a new one) guarantees a patch
 * can never change which variant a component is (the editors are already
 * statically constrained to `Partial<T>` of their own kind via `useUpdate`),
 * keeping the cast sound. A change may move to another area or row.
 */
function patchComponent<T extends ModComponent>(component: T, patch: Partial<T>): T {
  if (isTweak(component)) return { ...component, ...patch, id: component.id, row: patch.row && 'existing' in patch.row ? patch.row : component.row } as T;
  return { ...component, ...patch, id: component.id, area: component.area, row: patch.row && 'new' in patch.row ? patch.row : component.row } as T;
}

/**
 * The state after an action. Whatever moved an item's Type (its name, the project prefix, an export), the boxes that
 * named it follow (references.ts).
 */
export function reducer(state: AppState, action: Action): AppState {
  if (action.type === 'undo' || action.type === 'redo') return travel(state, action.type === 'undo', adopting);
  if (action.type === 'sayUndone') return { ...state, history: said(state.history, action.words) };
  return remember(state, settled(state, action), action, action.press);
}

/** The state with the names an export fixed, in place of what an older state called them. */
const adopting = (state: AppState, exported: ModProject): AppState =>
  followed(state, { ...state, ...edited(state), project: adoptFrozenIds(state.project!, exported, true), removed: withExported(state, exported) });

function settled(state: AppState, action: Action): AppState {
  const next = reduce(state, action);
  return action.type === 'loadProject' && action.then && next !== state ? settled(next, action.then(next.session)) : followed(state, next);
}

function followed(state: AppState, next: AppState): AppState {
  if (next.session !== state.session || !state.project || !next.project || next.project === state.project) return next;
  const moves = settleTypes(state.project, next.project, next.heldTypes);
  if (!moves) return next;
  // A deleted part's own links follow a rename too, so Undo brings them back naming what they named.
  const removed = moves.moved.size && next.removed?.some((r) => 'component' in r)
    ? next.removed.map((r) => ('component' in r ? { ...r, component: followMovedTypes([r.component], moves.moved)[0]! } : r)) : next.removed;
  // So does what a box held before a new promotion was chosen there: Undo names it as it is called by then.
  const { moved } = moves;
  const made = moved.size && next.made
    ? Object.fromEntries(Object.entries(next.made).map(([at, m]) => [at, followMade(m, moved)])) : next.made;
  const offers = moved.size && next.offers
    ? new Map([...next.offers].map(([place, kept]) => [place, new Map([...kept].map(([key, value]) => [key, typesFollowed(value, moved)]))])) : next.offers;
  return { ...next, removed, made, offers, heldTypes: moves.held, project: moves.components === next.project.components ? next.project : { ...next.project, components: moves.components } };
}

const followMade = (m: Made, moved: ReadonlyMap<string, string>): Made => ({ ...m, was: typesFollowed(m.was, moved), ...(m.before ? { before: followMade(m.before, moved) } : {}) });

/** A part deleted while the export ran was exported too: Undo must bring it back under the identity it shipped with. */
const withExported = (state: AppState, exported: ModProject) =>
  state.removed?.map((r) => ('component' in r ? { ...r, component: adoptFrozenIds({ ...state.project!, components: [r.component] }, exported).components[0]! } : r));

function reduce(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'loadProject':
      if (action.ifNoneOpen && state.project) return state;
      return {
        projectDir: action.projectDir,
        project: action.project,
        selection: 'properties',
        ...SAVED,
        session: (state.session ?? 0) + 1,
        notice:
          [
            action.recovered || action.recovery ? recoveredNotice(action.recovery) : null,
            action.upgraded ? upgradedNotice(action.upgraded) : null,
            action.tidied?.length ? tidiedNotice(action.tidied) : null,
          ]
            .filter(Boolean)
            .join(' ') || null,
        noticeDetails: action.recovery?.details ?? null,
        // The startup (offered) project is opened in the main process only once it is confirmed.
        confirmPending: action.ifNoneOpen === true,
        // A backup opened in place of the file, or a file the loader upgraded or tidied, is not what is on disk as the
        // project file: it is written at once, as the notice says, with no edit needed first.
        ...(action.recovered || action.recovery || action.upgraded || action.tidied?.length || action.unwritten ? { editRevision: 1 } : {}),
      };
    case 'projectConfirmed':
      return action.session === state.session ? { ...state, confirmPending: false } : state;
    case 'closeProject':
      return { projectDir: null, project: null, selection: 'properties', ...SAVED, session: (state.session ?? 0) + 1 };
    case 'requestClose':
      return state.project ? { ...state, closing: true, notClosed: false, askClose: false, failedMeanwhile: undefined } : state;
    case 'cancelClose':
      return action.quiet ? { ...state, closing: false } : action.failedMeanwhile ? { ...state, closing: false, failedMeanwhile: action.failedMeanwhile } : { ...state, closing: false, notClosed: true, askClose: action.failed === true };
    case 'keepOpen':
      return { ...state, askClose: false, failedMeanwhile: undefined };
    case 'dismissNotice':
      return { ...state, notice: null, noticeDetails: null };
    case 'adoptFrozenIds': {
      // An export of a project closed since must not leave its identities in this one.
      if (!state.project || (action.session !== undefined && action.session !== state.session)) return state;
      const project = adoptFrozenIds(state.project, action.exported);
      const removed = withExported(state, action.exported);
      if (project === state.project) return removed ? { ...state, removed } : state;
      const next = { ...state, ...edited(state), project, removed };
      return { ...next, flushRevision: next.editRevision };
    }
    case 'setProperties':
      if (!state.project) return state;
      return {
        ...state,
        ...edited(state),
        project: { ...state.project, properties: { ...state.project.properties, ...action.properties } },
      };
    case 'editModRules': {
      if (!state.project || action.session !== state.session) return state;
      const rules = state.project.properties.modRelationships ?? [];
      const modRelationships = action.edit(rules);
      if (modRelationships === rules) return state;
      return { ...state, ...edited(state), project: { ...state.project, properties: { ...state.project.properties, modRelationships } } };
    }
    case 'addComponent':
      if (!state.project) return state;
      return {
        ...state,
        ...edited(state),
        freshChange: projectPage(state.selection) && isTweak(action.component) ? action.component.id : undefined,
        selection: action.keepSelection ? state.selection : action.component.id,
        project: { ...state.project, components: [...state.project.components, ...onFreeSquares(state.project, withUniqueNames(state.project.components, [action.component]))] },
      };
    case 'addComponents': {
      if (!state.project || action.components.length === 0) return state;
      return {
        ...state,
        ...edited(state),
        // Select the first of the batch (e.g. the civ in a civilization starter).
        selection: action.components[0]!.id,
        project: { ...state.project, components: [...state.project.components, ...onFreeSquares(state.project, withUniqueNames(state.project.components, action.components))] },
      };
    }
    case 'addExample': {
      if (!state.project || action.session !== state.session) return state;
      const { parts, saved } = action;
      const project: ModProject = action.own
        ? { ...state.project, properties: { ...state.project.properties, ...parts.properties, typePrefix: copyTypePrefix(state.project) } }
        : state.project;
      const { components, files } = placeExample(parts, saved, project, (added) => withUniqueNames(project.components, added));
      return {
        ...state,
        ...edited(state),
        selection: components[0]?.id ?? state.selection,
        project: {
          ...project,
          components: [...project.components, ...components],
          assets: [...project.assets, ...saved.values()],
          ...(files.length ? { pack: { ...project.pack, files: [...(project.pack?.files ?? []), ...files] } } : {}),
        },
      };
    }
    case 'updateComponent': {
      if (!state.project) return state;
      const components = state.project.components.map((c) => (c.id === action.id ? patchComponent(c, typeof action.patch === 'function' ? action.patch(c) : action.patch) : c));
      // The pictures and recordings it takes out stay in the project folder while the project is open: an Undo may put them
      // back, whether or not their tab was open when they went.
      const had = state.project.components.find((c) => c.id === action.id);
      const has = components.find((c) => c.id === action.id);
      const used = had && has ? assetIdsOf(had).filter((id) => !assetIdsOf(has).includes(id)) : [];
      return {
        ...state,
        ...edited(state),
        ...(used.length ? { undoFiles: [...new Set([...(state.undoFiles ?? []), ...state.project.assets.filter((a) => used.includes(a.id)).map((a) => a.fileName)])] } : {}),
        project: { ...state.project, components },
      };
    }
    case 'removeComponent': {
      if (!state.project) return state;
      const out = removePart(state.project, action.id, `${state.session}:${state.editRevision}`, state.heldTypes);
      if (!out) return state;
      return {
        ...state,
        ...edited(state),
        // Keep your place: deleting the open component opens its neighbour in the
        // list (the next one, or the one before at the end), not Mod properties.
        selection: state.selection === action.id ? neighbourOf(state.project.components, action.id) : state.selection,
        project: out.project,
        removed: [...(state.removed ?? []), out.removal],
        deletedNotice: action.quiet ? state.deletedNotice : out.removal.key,
      };
    }
    case 'removeFile': {
      if (!state.project) return state;
      const out = removeFile(state.project, action.id, `${state.session}:${state.editRevision}`);
      return out ? { ...state, ...edited(state), project: out.project, removed: [...(state.removed ?? []), out.removal], deletedNotice: out.removal.key } : state;
    }
    case 'undoRemove': {
      if (!state.project || !state.removed) return state;
      const out = putBack(state.project, state.removed, action.key);
      if (!out) return state;
      const { removal } = out;
      if ('component' in removal) {
        // Only a part added since can force a new number on its name, as adding it afresh would.
        const since = out.project.components.filter((c) => !removal.order.includes(c.id));
        // (The whole part: a civilization's leader and ability have names of their own.)
        out.project = { ...out.project, components: out.project.components.map((c) => (c.id === removal.component.id ? withUniqueNames(since, [c])[0]! : c)) };
      }
      return {
        ...state,
        ...edited(state),
        ...('component' in removal
          ? { selection: removal.component.id, toolOrigin: undefined, originLinked: undefined, editorTab: undefined, heldTypes: { ...state.heldTypes, ...removal.held } }
          : { selection: 'page:media' }),
        project: out.project,
        removed: out.removed,
        deletedNotice: state.deletedNotice === action.key ? undefined : state.deletedNotice,
      };
    }
    case 'dismissDeleted':
      return { ...state, deletedNotice: undefined };
    case 'setFiles':
    case 'importFile': {
      const project = state.project;
      if (!project || (action.type === 'importFile' && action.session !== state.session)) return state;
      const pack = project.pack ?? { files: [] };
      const files = action.type === 'importFile' ? [...pack.files, action.file] : action.files;
      const assets = action.type === 'importFile' ? [...project.assets, action.asset] : project.assets;
      return {...state, ...edited(state), project:{...project, assets, pack:{...pack,files}}};
    }
    case 'addAsset':
      if (!state.project || action.session !== state.session) return state;
      return { ...state, ...edited(state), project: { ...state.project, assets: [...state.project.assets, action.asset] } };
    case 'rememberMade': {
      const others = Object.fromEntries(Object.entries(state.made ?? {}).filter(([at]) => at !== action.at));
      return { ...state, made: action.made ? { ...others, [action.at]: action.made } : others };
    }
    case 'rememberOffer': {
      const kept = new Map(state.offers?.get(action.place));
      const next = typeof action.next === 'function' ? (action.next as (was: unknown) => unknown)(kept.get(action.key) ?? null) : action.next;
      if (next === null) kept.delete(action.key);
      else kept.set(action.key, next);
      return { ...state, offers: new Map(state.offers).set(action.place, kept) };
    }
    case 'editorTab':
      return { ...state, editorTab: { key: action.key, id: action.id } };
    case 'select': {
      const inTool = projectPage(action.selection);
      const fromTool = projectPage(state.selection);
      const origin = fromTool ? state.toolOrigin : state.selection;
      return {
        ...state, selection: action.selection,
        ...(inTool && action.fromMap && action.selection === state.selection ? { pageRestart: (state.pageRestart ?? 0) + 1 } : {}),
        returnTask: action.selection === 'page:add' ? projectPage(state.selection)?.id : undefined,
        freshChange: undefined,
        cameFrom: action.from ? { at: action.selection, ...action.from } : inTool || action.selection === state.cameFrom?.at ? state.cameFrom : undefined,
        toolOrigin: inTool ? origin : undefined,
        // A page shows "Back to" its origin only when a control on that item opened it, not the side list (a map).
        originLinked: inTool && !action.fromMap ? (fromTool ? state.originLinked : true) : undefined,
        // An item keeps its open tab while you visit a page and come back, by its back link or the side list.
        // (The tab's key starts with the id of the item it belongs to.)
        editorTab: inTool || action.selection === origin || action.selection === state.editorTab?.key.split(':')[0] ? state.editorTab : undefined,
      };
    }
    case 'saveStarted':
      if (staleSave(state, action.session)) return state;
      return { ...state, saving: true };
    case 'markSaved':
      if (staleSave(state, action.session)) return state;
      // Only advance the saved watermark — never past a newer edit. If edits
      // landed while this save was in flight, `editRevision` is already higher,
      // so `isDirty` stays true and another save is scheduled.
      return {
        ...state,
        savedRevision: Math.max(state.savedRevision, action.revision),
        saving: false,
        saveError: null,
        notClosed: false,
        askClose: false,
        savedAt: Date.now(),
      };
    case 'saveFailed':
      if (staleSave(state, action.session)) return state;
      // Keep the work dirty (savedRevision unchanged) and surface the failure.
      return { ...state, saving: false, saveError: action.error };
    case 'showNotice':
      if (!state.project || staleSave(state, action.session)) return state;
      return { ...state, notice: state.notice ? `${state.notice}${state.notice.endsWith('\n') ? '' : ' '}${action.text}` : action.text, noticeDetails: action.details ?? (state.notice ? (state.noticeDetails ?? null) : null) };
    case 'dropAssets': {
      if (!state.project || staleSave(state, action.session)) return state;
      // Only records still unused now: an edit since the save may have picked one again.
      const used = new Set([...state.project.components.flatMap((c) => assetIdsOf(c)), ...(state.project.pack?.files ?? []).map((f) => f.sourceAssetId)]);
      const kept = new Set(keptFiles(state.removed, state.undoFiles));
      const gone = new Set(action.ids.filter((id) => !used.has(id) && !kept.has(state.project!.assets.find((a) => a.id === id)?.fileName ?? '')));
      if (!gone.size) return state;
      return { ...state, project: { ...state.project, assets: state.project.assets.filter((a) => !gone.has(a.id)) } };
    }
    case 'retrySave':
      // Re-arm autosave after a failure without a real edit: bump the revision so
      // the scheduler runs again, and clear the stale error.
      return { ...state, editRevision: state.editRevision + 1, saveError: null };
    // The reducer's own (history.ts `travel`).
    case 'undo':
    case 'redo':
    case 'sayUndone':
      return state;
  }
}

/** Whether a save action belongs to a project that is no longer the open one. */
function staleSave(state: AppState, session: number | undefined): boolean {
  return session !== undefined && session !== state.session;
}

/** A name that ends in a number gets the next number; any other gets " 2", then " 3"… */
function nextFreeName(name: string, taken: (candidate: string) => boolean): string {
  if (!name.trim() || !taken(name)) return name;
  const m = /^(.*\S)\s+(\d+)$/.exec(name);
  const base = m ? m[1]! : name;
  // Any length of number: past 2^53 a plain one stops growing when 1 is added.
  let n = m ? BigInt(m[2]!) + 1n : 2n;
  while (taken(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/**
 * Number the names of newly added components that would repeat a name already
 * in the project ("New Unit" → "New Unit 2"), compared the way database Types
 * are made, within one kind (and leaders and abilities across civilizations).
 * Two new units then no longer start out with the same Type. A name an export
 * fixed (`dbName`) is in use too, though its item is called something else now.
 * Blank names are left for validation to report. Names that do not fit in a Type (another alphabet) are told apart by their
 * ids, so only the same words again are numbered.
 */
export function withUniqueNames(existing: readonly ModComponent[], added: readonly ModComponent[]): ModComponent[] {
  const names = new Map<string, Set<string>>();
  const leaders = new Set<string>();
  const abilities = new Set<string>();
  const kindNames = (kind: string) => {
    let set = names.get(kind);
    if (!set) names.set(kind, (set = new Set()));
    return set;
  };
  const record = (c: ModComponent) => {
    const add = (set: Set<string>, name: string, dbName: string | undefined) => {
      set.add(comparableName(name));
      if (dbName?.trim()) set.add(comparableName(dbName));
    };
    add(kindNames(kindOf(c)), c.name, c.dbName);
    if (!isNew(c, 'civilization')) return;
    add(leaders, c.ext.leader.name, c.ext.leader.dbName);
    add(abilities, abilityIdentity(c).name, c.ext.ability.dbName);
  };
  existing.forEach(record);
  return added.map((c) => {
    let next = c;
    const set = kindNames(kindOf(c));
    const unnamedAbility = (n: string) => (isNew(c, 'civilization') && !c.ext.ability.name ? abilityIdentity({ ...c, name: n }).name : '');
    const name = nextFreeName(c.name, (n) => set.has(comparableName(n)) || (unnamedAbility(n) !== '' && abilities.has(comparableName(unnamedAbility(n)))));
    if (name !== c.name) next = { ...next, name };
    if (isNew(next, 'civilization')) {
      const leaderName = nextFreeName(next.ext.leader.name, (n) => leaders.has(comparableName(n)));
      if (leaderName !== next.ext.leader.name) next = { ...next, ext: { ...next.ext, leader: { ...next.ext.leader, name: leaderName } } };
      const abilityName = nextFreeName(next.ext.ability.name, (n) => abilities.has(comparableName(n)));
      if (abilityName !== next.ext.ability.name) next = { ...next, ext: { ...next.ext, ability: { ...next.ext.ability, name: abilityName } } };
    }
    record(next);
    return next;
  });
}

/** State patch every material edit applies: a new revision, and a cleared stale error. */
function edited(state: AppState): Pick<AppState, 'editRevision' | 'saveError' | 'freshChange'> {
  return { freshChange: undefined, editRevision: state.editRevision + 1, saveError: null };
}

const StateContext = createContext<{ state: AppState; dispatch: React.Dispatch<Action> } | null>(null);
/**
 * The store's dispatch alone. It never changes, so a component that only sends
 * actions (the Add menu) and is wrapped in `memo` does not
 * re-render on every keystroke, as a `useAppState` reader does.
 */
const DispatchContext = createContext<React.Dispatch<Action> | null>(null);

/**
 * What a reference picker needs of the project: the identifier prefix and the
 * project's own items of the kinds pickers offer (REF_KINDS: kind, name,
 * database name, how it is offered). It changes only when one of those does,
 * so a picker that reads it (useTechOptions, useProjectUnitOptions, …) does not
 * re-render on a keystroke in a field no picker shows, the way a
 * `useAppState` reader does.
 */
interface ProjectRefs {
  /** The raw identifier prefix from Mod properties (normalise before use). */
  typePrefix: string | undefined;
  items: readonly ProjectRefItem[];
  /** The id of the item open in the editor, which a picker of this mod's items leaves out (an item never names itself). */
  open?: string | undefined;
}
export interface ProjectRefItem {
  id: string;
  kind: ComponentKind;
  name: string;
  dbName: string | undefined;
  /** availability.mode of a unit or building ('unique' has no class of its own). */
  mode: string | undefined;
  /** A policy's branch as it ends (its own, else its base's); undefined for one with none, and for other kinds. */
  branch?: string | undefined;
  /**
   * A unit or building: the class the game gets for a free unit or free building naming it (its own, or its base's
   * while it is unique; core/itemView.ts classAsWritten), and while it is unique what that gives, in words.
   */
  classWritten?: string | undefined;
  classNote?: string | undefined;
  /** A Great Work: its kind (GreatWorkClassType) and whether it is found only by archaeologists. */
  workClass?: string | undefined;
  archaeologyOnly?: boolean | undefined;
  /** A resolution: what its proposer picks, from its effects. */
  proposer?: string | undefined;
  /** A change to a game resolution (kind 'tweak'): the game row it changes; `proposer` is its pick as this mod leaves it. */
  changes?: string | undefined;
}
// A unit type, an ancient ruin reward and a difficulty level are offered by the pickers of their kinds.
// A goal of this mod's own is offered by every goal list.
const REF_KINDS = new Set<ComponentKind>(['technology', 'unit', 'building', 'improvement', 'resource', 'promotion', 'project', 'policy', 'greatWork', 'religion', 'concept', 'unitCombat', 'goodyHut', 'handicap', 'era', 'victory', 'resolution', 'leagueProject', 'leagueReward', 'flavor', 'civilization']);
const ProjectRefsContext = createContext<ProjectRefs | { error: unknown }>({ typePrefix: undefined, items: [] });

function refItems(project: ModProject | null): ProjectRefItem[] {
  const ctx = { project: project ?? undefined, prefix: normalizeTypePrefix(project?.properties.typePrefix) };
  /** A unit's or building's class as a free unit or free building naming it gives it (one shared place). */
  const classOf = (c: ModComponent) => {
    if (!isNew(c, 'unit') && !isNew(c, 'building')) return {};
    const [table, column, kind, options] = isNew(c, 'unit') ? (['Traits', 'FreeUnit', 'unitClass', UNIT_CLASSES] as const) : (['Buildings', 'FreeBuilding', 'buildingClass', BUILDING_CLASSES] as const);
    const own = componentTypeName(kind, c, ctx.prefix);
    const written = classAsWritten(table, column, own, ctx);
    const nameOf = (t: string) => choiceLabel(options, t) ?? project?.components.find((x) => kindOf(x) === kindOf(c) && componentTypeName(kind, x, ctx.prefix) === t)?.name ?? t;
    return { classWritten: typeof written === 'string' ? written : undefined, classNote: uniqueClassNote(table, column, own, ctx, nameOf) };
  };
  // A change to a game resolution's effects can change what its proposer picks: a special
  // session's vote pickers leave out a game resolution that now asks for a pick.
  const resolutionChanges: ProjectRefItem[] = (project?.components ?? [])
    .filter((c) => isTweak(c) && c.area === 'resolution' && 'existing' in c.row && !!c.row.existing)
    .map((c) => ({ id: c.id, kind: 'tweak' as const, name: c.name, dbName: c.dbName, mode: undefined, changes: (c.row as { existing: string }).existing, proposer: String(itemView(c, ctx).get('ProposerDecision') ?? '') }));
  return [...resolutionChanges, ...(project?.components ?? [])
    .filter((c) => REF_KINDS.has(kindOf(c)))
    .map((c) => ({
      id: c.id,
      kind: kindOf(c),
      name: c.name,
      dbName: c.dbName,
      mode: !isTweak(c) && 'availability' in c.ext ? (c.ext.availability as { mode?: string } | undefined)?.mode : undefined,
      branch: isNew(c, 'policy') ? policyPlace(itemView(c, ctx)).branch : undefined,
      ...(isNew(c, 'greatWork')
        ? { workClass: typeof c.columns.GreatWorkClassType === 'string' ? c.columns.GreatWorkClassType : undefined, archaeologyOnly: [true, 1, '1'].includes(c.columns.ArchaeologyOnly as never) }
        : {}),
      ...classOf(c),
      ...(isNew(c, 'resolution') ? { proposer: String(itemView(c, ctx).get('ProposerDecision') ?? '') } : {}),
    }))];
}

/** The project's reference data, the same object until it changes. Where it could not be worked out, whatever reads it stops, not the whole window. */
export function useProjectRefs(): ProjectRefs {
  const refs = useContext(ProjectRefsContext);
  if ('error' in refs) throw refs.error;
  return refs;
}

/** An error in the reducer is thrown while this provider is drawn, outside everything that could say so: kept, and the app throws it (App.tsx). */
function safely(state: AppState, action: Action): AppState {
  try {
    return reducer(state, action);
  } catch (error) {
    return { ...state, failed: { error } };
  }
}

/** The items for {@link ProjectRefs}, or what stopped them. */
function itemsOrError(project: ModProject | null): { items: ProjectRefItem[] } | { error: unknown } {
  try {
    return { items: refItems(project) };
  } catch (error) {
    return { error };
  }
}

export function StateProvider({ children }: { children: React.ReactNode }) {
  const [state, send] = useReducer(safely, {
    projectDir: null,
    project: null,
    selection: 'properties',
    ...SAVED,
    session: 0,
  });
  const dispatch = useMemo<React.Dispatch<Action>>(() => (action) => send({ ...action, press: pressNow() }), []);
  useEffect(watchTyping, []);
  const value = useMemo(() => ({ state, dispatch }), [state, dispatch]);
  const typePrefix = state.project?.properties.typePrefix;
  const found = useMemo(() => itemsOrError(state.project), [state.project]);
  const open = state.selection === 'properties' ? undefined : state.selection;
  const signature = JSON.stringify([typePrefix, 'items' in found ? found.items : String(found.error), open]);
  // Rebuilt only when the signature changes (what was found is read from the same render).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const refs = useMemo<ProjectRefs | { error: unknown }>(() => ('items' in found ? { typePrefix, items: found.items, open } : found), [signature]);
  return (
    <DispatchContext.Provider value={dispatch}>
      <ProjectRefsContext.Provider value={refs}>
        <StateContext.Provider value={value}>{children}</StateContext.Provider>
      </ProjectRefsContext.Provider>
    </DispatchContext.Provider>
  );
}

export function useAppDispatch(): React.Dispatch<Action> {
  const dispatch = useContext(DispatchContext);
  if (!dispatch) throw new Error('useAppDispatch outside provider');
  return dispatch;
}

/** What the Undo of one choice gives back, by its place; null where there is no app around it. */
export function useOffers(): { offers: Offers | undefined; dispatch: React.Dispatch<Action> } | null {
  const ctx = useContext(StateContext);
  return ctx && { offers: ctx.state.offers, dispatch: ctx.dispatch };
}

export function useAppState() {
  const ctx = useContext(StateContext);
  if (!ctx) throw new Error('useAppState outside provider');
  return ctx;
}

/** The component to open after deleting `id`: the next in the list, else the previous, else Mod properties. */
function neighbourOf(components: ModComponent[], id: string): string {
  const i = components.findIndex((c) => c.id === id);
  const next = components[i + 1] ?? components[i - 1];
  return next ? next.id : 'properties';
}
