import { useHelpKey } from './terms';
import { createPortal } from 'react-dom';
import type { ModComponent } from '../../core/types';
import { Component, createRef, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { projectPage } from './projectPages';
import { MediaPage } from './MediaPage';
import { RuleBrowser, type KeptRules } from './RuleBrowser';
import { ModPropertiesEditor } from './editors';
import { ComponentEditor } from './editors/registry';
import { PreviewPane } from './PreviewPane';
import { StartPanel } from './StartPanel';
import { Welcome } from './Welcome';
import { EXPORT_BLOCKED_ID, FIND_COMPONENT_ID, revealSidebarControl, Sidebar, SaveStatus, useExportProfile } from './Sidebar';
import { useProjectAutosave } from './useProjectAutosave';
import { conflictQuestion, useProjectExport } from './useProjectExport';
import { commitFocusedDraft } from './drafts';
import { asLoaded, useAppState } from './state';
import { StoppedBoundary, type Reopen } from './Stopped';
import { NOT_SAVED } from '../../core/stoppedWords';
import { usePressOnce } from './pressOnce';
import { UndoRedo } from './UndoRedo';
import { forgetGoTo, requestGoTo } from './editors/shared';
import { ConfirmDialog, forgetFolds, TechnicalDetails } from './ui';
import { ExportDone, ExportFailed, exportSpoken, useClearOfMessages } from './ExportMessage';
import { AnalysisProvider, focusEditorHeading, useAnalysis } from './analysis';
import { failureWords } from '../../core/failureWords';
import type { KeptPlace } from './GameTables';

// The reference rows are only needed for direct table browsing.
const GameTables = lazy(async () => ({ default: (await import('./GameTables')).GameTables }));

/** What to do about a project that did not open when the reason is only the system's. */
const OPEN_AGAIN = 'Open it again from its folder, or start a new one.';

/** The three panes F6 moves between, in order. */
const PANE_IDS = ['side', 'main', 'preview'] as const;

/** Move focus to the next (or previous) pane: the side list, the editor, the preview. */
function cyclePane(step: 1 | -1): void {
  const panes = PANE_IDS.map((id) => document.getElementById(id)).filter((p): p is HTMLElement => p !== null && !p.hidden);
  if (panes.length === 0) return;
  const at = panes.findIndex((p) => p.contains(document.activeElement));
  const next = at < 0 ? (step > 0 ? 0 : panes.length - 1) : (at + step + panes.length) % panes.length;
  panes[next]!.focus();
}

/**
 * The window's keyboard shortcuts: F6 and Shift+F6 move between the panes,
 * Ctrl+F goes to the side list's search box (shown from eight components), Ctrl+E exports (or, while errors block
 * export, goes to the button that shows the first). None acts while a dialog
 * is open. Ctrl+S (save now) lives with the autosave, in useProjectAutosave; Ctrl+Z and Ctrl+Y in UndoRedo.
 */
function Shortcuts({ onExport, exporting, profile }: { onExport: (profileId: string) => void; exporting: boolean; profile: string }) {
  const { issues, of } = useAnalysis();
  const { project } = useAppState().state;
  // In a ref, for the value a key has just taken; not by an analysis of the project as it was before (SharedAnalysis `of`).
  const blocked = useRef(false);
  useLayoutEffect(() => { blocked.current = of === project && issues.some((i) => i.severity === 'error'); }, [of, project, issues]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (e.key === 'F6' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        cyclePane(e.shiftKey ? -1 : 1);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === 'f') {
        // The side list's search box shows from eight components; before that there is nothing to search.
        const box = document.getElementById(FIND_COMPONENT_ID) as HTMLInputElement | null;
        if (!box) return;
        e.preventDefault();
        revealSidebarControl(box);
        box.focus();
        box.select();
      } else if (key === 'e') {
        e.preventDefault();
        if (exporting) return;
        // The value still being typed in the focused box is exported too, before the button takes focus.
        commitFocusedDraft();
        revealSidebarControl(document.getElementById('export-body'));
        if (blocked.current) document.getElementById(EXPORT_BLOCKED_ID)?.focus();
        else onExport(profile);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExport, exporting, profile]);
  return null;
}

import { CloseProjectButton, CloseUnsavedQuestion, DeletedNotice, OpenNotice } from './ProjectControls';

/** How far the editor's pane was scrolled in each place when it was left, by its selection. */
type Places = Map<string, number>;

/**
 * One pane shows every editor and page, so a page would open as far down as the last one was scrolled. Each opens at its
 * top, and a page left earlier where it was left. Drawn first in the pane, so what a place asks for itself (an item kept
 * during a page's visit, a problem's box) comes after. The place is read before React changes the page: later, the
 * browser would lay out the half-changed page for it.
 */
class PanePlace extends Component<{ selection: string; places: Places }> {
  pane = createRef<HTMLSpanElement>();
  override getSnapshotBeforeUpdate(before: { selection: string }) {
    if (before.selection !== this.props.selection) this.props.places.set(before.selection, this.pane.current?.closest('main')?.scrollTop ?? 0);
    return null;
  }
  override componentDidUpdate(before: { selection: string }) {
    const { selection, places } = this.props;
    const main = this.pane.current?.closest('main');
    if (main && before.selection !== selection) main.scrollTop = (projectPage(selection) && places.get(selection)) || 0;
  }
  override render() {
    return <span hidden ref={this.pane} />;
  }
}

/**
 * Keep one item alive during a tool visit without restarting tab effects. The
 * portal parks its DOM outside the document so field lookups, heading IDs
 * and keyboard actions only ever reach the visible editor.
 */
function ItemWorkspace({ item, away, places, reopen }: { item: ModComponent | undefined; away: boolean; places: Places; reopen: Reopen }) {
  const [host] = useState(() => document.createElement('div'));
  const lastFocus = useRef<HTMLElement | null>(null);
  const wasAway = useRef(false);
  // An Undo may mend what stopped the editor: it is drawn again.
  const undone = useAppState().state.history?.count ?? 0;
  const attach = useCallback((slot: HTMLDivElement) => {
    slot.append(host);
    return () => host.remove();
  }, [host]);

  useLayoutEffect(() => {
    const returning = wasAway.current && !away;
    wasAway.current = away;
    if (!returning) return;
    // Where it was left; the focus goes back without moving it (a tab stands at the top).
    const main = host.closest('main');
    if (main) main.scrollTop = places.get(item?.id ?? 'properties') ?? 0;
    const field = lastFocus.current;
    if (field && host.contains(field)) {
      field.focus({ preventScroll: true });
      if (document.activeElement === field) return;
    }
    const tab = host.querySelector<HTMLElement>('[role="tablist"][aria-label="Sections"] [aria-selected="true"], .fc-only-section');
    (tab ?? host.querySelector<HTMLElement>('#editor-heading'))?.focus({ preventScroll: true });
  }, [away, host, item?.id, places]);

  return (
    <>
      {!away && <div ref={attach} />}
      {createPortal(
        <div onFocusCapture={event => { lastFocus.current = event.target; }}>
          <StoppedBoundary part="page" at={`${undone}`} reopen={reopen}>
            {item ? <ComponentEditor component={item} /> : <ModPropertiesEditor />}
          </StoppedBoundary>
        </div>, host)}
    </>
  );
}

/** The app: what must go on when the window's page cannot be drawn (saving, closing), and the page inside it. */
export default function App() {
  const { state, dispatch } = useAppState();
  const { flushSave } = useProjectAutosave();
  usePressOnce();
  const now = useRef(state);
  now.current = state;
  const reopen = useCallback<Reopen>(async () => {
    for (;;) {
      const { projectDir, editRevision } = now.current;
      if (!projectDir) return;
      if (!(await flushSave())) throw new Error(now.current.saveError ?? NOT_SAVED);
      const opened = await window.fiveCam.openRecentProject(projectDir);
      // Changed or closed meanwhile: what is on disk is not what is open.
      if (now.current.projectDir !== projectDir) return;
      if (now.current.editRevision !== editRevision) continue;
      dispatch(asLoaded(opened));
      focusEditorHeading();
      return;
    }
  }, [dispatch, flushSave]);
  return <StoppedBoundary part="window" at={state.session} reopen={reopen}><Window reopen={reopen} /></StoppedBoundary>;
}

function Window({ reopen }: { reopen: Reopen }) {
  const { state, dispatch } = useAppState();
  if (state.failed) throw state.failed.error;
  const [loadError, setLoadError] = useState<string | null>(null);
  // Where Look up the game was left, for the next visit.
  const lookedUp = useRef<KeptPlace | null>(null);
  const places = useMemo<Places>(() => new Map(), [state.session]); // eslint-disable-line react-hooks/exhaustive-deps -- each project has its own
  const keptRules = useMemo(() => ({ current: null as KeptRules | null }), [state.session]); // eslint-disable-line react-hooks/exhaustive-deps -- as above
  const projectOpenRef = useRef(false);
  projectOpenRef.current = !!state.project;
  const { exporting, report, exportError, exportHint, exportTechnical, runExport, clearReport, clearError, conflict, resolveConflict } = useProjectExport();
  const [profile, setProfile] = useExportProfile();
  const dock = useClearOfMessages(state.project !== null);
  // Welcome reports creation just before loading the project. Select the same
  // chooser as Add to your mod before the first editor is painted.
  // Whether the preview, where it lies under the editor, is folded to its button.
  const [previewFolded, setPreviewFolded] = useState(false);
  const [startPending, setStartPending] = useState(false);
  useLayoutEffect(() => {
    if (startPending && state.project) {
      dispatch({ type: 'select', selection: 'page:add', fromMap: true });
      setStartPending(false);
    }
  }, [startPending, state.project, dispatch]);
  useHelpKey();
  // What was folded, and a "Go to" still waiting, belong to the project they were in.
  useEffect(() => {
    if (state.project) return;
    forgetFolds();
    forgetGoTo();
  }, [state.project]);

  // Wrapped project names and larger text change the height of the sticky bar.
  const bar = useRef<HTMLElement>(null);
  const projectOpen = state.project !== null;
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const measure = () => {
      const height = window.innerWidth <= 560 ? 0 : element.offsetHeight;
      root.style.setProperty('--topbar-h', `${height}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--topbar-h');
    };
  }, [projectOpen]);

  // Load a project passed on the command line, if any; and one a second launch offers while none is open. A project
  // that cannot be opened says why on the Welcome page, for a second launch too.
  useEffect(() => {
    const take = () =>
      window.fiveCam
        .initialProject()
        .then((result) => {
          // ifNoneOpen: a project the user opened meanwhile is not replaced by the offered one.
          if (result)
            dispatch({
              ...asLoaded(result),
              ifNoneOpen: true,
            });
        })
        .catch((err) => setLoadError(err instanceof Error ? err.message : String(err)));
    void take();
    return window.fiveCam.onProjectOffered?.(() => {
      if (!projectOpenRef.current) void take();
    });
  }, [dispatch]);

  // A project that opens settles the startup failure: it must not come back
  // over the Welcome screen when that project is closed.
  useEffect(() => {
    if (projectOpen) setLoadError(null);
  }, [projectOpen]);

  // The startup auto-open failure happens while no project is loaded, so its
  // notice must show on the Welcome screen: otherwise it stays hidden behind
  // this early return, then surfaces stale over the next project the user opens.
  const loadWords = loadError ? failureWords(loadError) : null;
  if (!state.project)
    return (
      <div className="rj-root rj-forms fc-app">
        <Welcome
          startupError={loadError ? `The project could not be opened. ${loadWords?.said ?? OPEN_AGAIN}` : ''}
          onCreated={() => setStartPending(true)}
          notice={
            loadError && (
              <div className="rj-notice rj-bad">
                <div className="rj-words">
                  <strong>The project could not be opened.</strong> {loadWords?.said ?? OPEN_AGAIN}
                </div>
                {loadWords?.technical && <TechnicalDetails text={loadWords.technical} />}
                <div className="rj-actions">
                  <button type="button" className="rj-btn rj-quiet rj-small" onClick={() => { document.getElementById('welcome-title')?.focus(); setLoadError(null); }}>
                    Dismiss
                  </button>
                </div>
              </div>
            )
          }
        />
      </div>
    );

  const selected = state.project.components.find((c) => c.id === state.selection);
  const page = projectPage(state.selection);
  const choosing = page?.id === 'page:add';
  // Look up the game needs the room for its three parts, and shows the game, not the mod. Standalone rules show feedback inline. Keep the rail mounted so returning
  // restores its tab, file and search, even after a rule was edited.
  const hidePreview = choosing || page?.id === 'page:rules' || page?.id === 'page:tables';
  const origin = page && state.project.components.find(c => c.id === state.toolOrigin);
  const item = selected ?? origin;
  // A page keeps the editor it was opened from alive, so going back restores its tab and place.
  const fromProperties = !!page && state.toolOrigin === 'properties';
  // One back control per page, and only to where you truly came from (not from the side list, a map). A chooser step has
  // its own "Back to Add to your mod".
  const backTo = !state.originLinked ? undefined : origin ? { selection: origin.id, words: origin.name.trim() || 'Unnamed' }
    : fromProperties ? { selection: 'properties', words: 'Mod properties' } : undefined;
  // Opened from the list it was just made in: back to that list.
  const madeFor = selected && state.cameFrom?.at === selected.id ? state.project.components.find((c) => c.id === state.cameFrom!.to) : undefined;
  const ownBack = state.selection === 'page:add:change' || state.selection.startsWith('page:add:change:');
  const context = page ? state.selection.slice(page.id.length+1) : '';
  return (
    <AnalysisProvider>
      <div className="rj-root rj-forms fc-app">
        <a className="rj-skip" href="#main">
          Skip to the editor
        </a>
        {!hidePreview && <a className="rj-skip" href="#preview">Skip to the preview</a>}
        <Shortcuts onExport={runExport} exporting={exporting} profile={profile} />
        <header ref={bar} className="rj-topbar fc-topbar">
          <div className="rj-inner">
            <p className="rj-app">FiveCivAlakazam</p>
            <span className="fc-project">{state.project.properties.name}</span>
            <UndoRedo />
            <span className="rj-status fc-status">
              <SaveStatus />
            </span>
            <CloseProjectButton />
          </div>
        </header>
        <div className={`rj-split fc-split ${hidePreview ? 'rj-two' : 'rj-wide-rail'}${previewFolded ? ' fc-preview-folded' : ''}`}>
          {/* Each pane takes focus for F6 (tabIndex -1: reached by F6 and the skip links, not by Tab). */}
          <nav id="side" className="fc-side" aria-label="Project" tabIndex={-1}>
            <Sidebar onExport={runExport} exporting={exporting} profile={profile} onProfileChange={setProfile} />
          </nav>
          <main id="main" className="fc-editor rj-docked" tabIndex={-1}>
            <PanePlace key={'place ' + state.session} selection={state.selection} places={places} />
            <button type="button" className="rj-btn rj-quiet rj-small rj-split-back" onClick={() => {
              const side = document.getElementById('side');
              revealSidebarControl(side?.querySelector<HTMLElement>('[aria-current]') ?? document.getElementById(FIND_COMPONENT_ID)
                ?? side?.querySelector<HTMLElement>('.rj-add') ?? side)?.focus();
            }}>Back to the list</button>
            <OpenNotice />
            <DeletedNotice />
            {backTo && !ownBack && (
              <button type="button" className="rj-btn rj-quiet rj-small fc-return-item"
                onClick={() => dispatch({ type: 'select', selection: backTo.selection })}>
                Back to {backTo.words}
              </button>
            )}
            {!page && madeFor && (
              <button type="button" className="rj-btn rj-quiet rj-small fc-return-item"
                onClick={() => {
                  requestGoTo(state.cameFrom!.field, madeFor.id);
                  dispatch({ type: 'select', selection: madeFor.id });
                }}>
                Back to {madeFor.name.trim() || 'Unnamed'}
              </button>
            )}
            {(!page || item || fromProperties) && (
              <ItemWorkspace key={state.session + ':' + (item?.id ?? 'properties')} item={item} away={!!page} places={places} reopen={reopen} />
            )}
            <StoppedBoundary part="page" at={`${state.session}:${state.selection}:${state.history?.count ?? 0}`} reopen={reopen}>
              {page?.id === 'page:rules' ? (
                <RuleBrowser key={state.selection} initialRule={context} {...(context ? {} : { kept: keptRules })} />
              ) : page?.id === 'page:media' ? (
                <MediaPage key={state.session} />
              ) : page?.id === 'page:tables' ? (
                <Suspense fallback={<p role="status">Loading the game’s items…</p>}>
                  <GameTables key={state.session} kept={lookedUp} />
                </Suspense>
              ) : page?.id === 'page:add' ? (
                <StartPanel step={context} />
              ) : null}
            </StoppedBoundary>
            {/* One dock, last in the pane that scrolls: a message floats over the editor and never hides its last button. */}
            <div className="rj-dock" ref={dock}>
              {report && <ExportDone report={report} modName={state.project.properties.name} onDismiss={() => { clearReport(); focusEditorHeading(); }} />}
              {exportError && <ExportFailed hint={exportHint} technical={exportTechnical} onDismiss={() => { clearError(); focusEditorHeading(); }} />}
            </div>
          </main>
          <aside hidden={hidePreview} id="preview" className="fc-preview" aria-label="Preview" tabIndex={-1}>
            {/* Only where the preview lies under the editor and takes its room (styles.css). */}
            <button type="button" className="rj-unfold fc-preview-fold" aria-expanded={!previewFolded} onClick={() => setPreviewFolded(!previewFolded)}>
              {previewFolded ? 'Show the preview' : 'Hide the preview'}
            </button>
            <StoppedBoundary part="preview" at={`${state.session}:${state.selection}:${state.editRevision}`} reopen={reopen}>
              <PreviewPane key={state.session} />
            </StoppedBoundary>
          </aside>
        </div>
        {/* The live regions are on the page before their words arrive, or a screen
            reader would not say them; the messages in the editor's dock carry the same words for the eye. */}
        <div className="rj-visually-hidden" role="status">
          {exportError ? `Export failed. ${exportHint ?? 'The mod could not be written.'}`
            : report ? exportSpoken(report) : exporting ? 'Exporting…' : ''}
        </div>
        <CloseUnsavedQuestion />
        {conflict && (
          // Something in the way of the export that FiveCivAlakazam did not make for this project: the user decides.
          <ConfirmDialog {...conflictQuestion(conflict.info)} onConfirm={() => void resolveConflict(true)} onCancel={() => void resolveConflict(false)} />
        )}
      </div>
    </AnalysisProvider>
  );
}
