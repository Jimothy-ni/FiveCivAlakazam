import { WORDS } from '../../core/vocabulary';
import { flushSync } from 'react-dom';
import { projectPage } from './projectPages';
import { setShowGameNames, useShowGameNames } from './gameNames';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buildingLabel, type BuildingMode } from './buildingLabel';
import { DEFAULT_EXPORT_PROFILE, EXPORT_PROFILES, getExportProfile, resolveExportProfileId, type ExportProfile } from '../../core/exportProfiles';
import { kindLabel } from './editors/registry';
import { ADD_TO_MOD } from './addChoices';
import { openIssue } from './openIssue';
import { ruleOwners } from './ruleOwners';
import { tweakTargetInfo } from '../../core/schema/tweaks';
import { isDirty, useAppState } from './state';
import { canOpen, countsFor, focusEditorHeading, formatCount, LARGE_MOD, plural, toDoWords, useAnalysis, type ProblemCount } from './analysis';
import { Breakable, Field, foldSearch, Path, SEARCHABLE_THRESHOLD, TechnicalDetails } from './ui';
import { failureWords } from '../../core/failureWords';
import { DeletedList, ExportFolder, ZipFolder } from './ProjectControls';
import { isNew, isTweak, kindOf, type ComponentKind, type ModComponent, type TweakTarget } from '../../core/types';
import { Terms } from './terms';
import { ThemeChoice } from './ThemeChoice';

/** The export button's words: the game itself for an export into the MODS folder, else the way chosen. */
function exportButtonLabel(profileId: string): string {
  const p = getExportProfile(profileId);
  return p.target === 'modsFolder' ? (p.includeArt ? 'Export to Civilization V' : 'Export to Civilization V (no pictures)') : `Export: ${p.label}`;
}

/** Ids the keyboard shortcuts (App) move focus to. */
export const FIND_COMPONENT_ID = 'find-component';
export const EXPORT_BLOCKED_ID = 'export-blocked-show';

/** Where the chosen export profile is remembered between sessions (renderer only; no project change). */
const PROFILE_KEY = 'fivecam.exportProfile';

/**
 * The export profile, remembered across launches, so a modder who always tests
 * with the no-pictures way does not have to pick it again every time.
 */
export function useExportProfile(): [string, (id: string) => void] {
  const [profile, setProfileState] = useState(() => {
    try {
      const saved = window.localStorage?.getItem(PROFILE_KEY);
      if (saved) return resolveExportProfileId(saved); // A removed profile falls back to its replacement.
    } catch {
      // Storage refused: fall back to the default, as on a first launch.
    }
    return DEFAULT_EXPORT_PROFILE.id;
  });
  const setProfile = useCallback((id: string) => {
    setProfileState(id);
    try {
      window.localStorage?.setItem(PROFILE_KEY, id);
    } catch {
      // Not remembered this time; the choice still applies now.
    }
  }, []);
  return [profile, setProfile];
}

/** Keep both live regions mounted. Only a failed save interrupts speech. */
export function SaveStatus() {
  const { state, dispatch } = useAppState();
  const failed = state.saveError !== null;
  // "Try again" goes once the save works: focus goes with it only when nothing else has taken it.
  const retried = useRef(false);
  useEffect(() => {
    if (failed || !retried.current) return;
    retried.current = false;
    if (document.activeElement === document.body) focusEditorHeading();
  }, [failed]);
  const why = failed ? failureWords(state.saveError) : null;
  const words = state.saving
    ? 'Saving…'
    : isDirty(state)
      ? 'Unsaved changes'
      : state.savedAt
        ? `Saved ${new Date(state.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : 'Saved';
  return (
    <span className={failed ? 'rj-save rj-bad' : 'rj-save'}>
      <span className="rj-words" role="status">{!failed && words}</span>
      <span className="rj-words" role="alert">{failed ? (state.notClosed ? 'The project was not closed, so your last changes are not lost. ' : '') + (why?.said ?? 'Not saved: the project file could not be written. Check the project folder, then try again.') : ''}</span>
      {failed && (
        <>
          {' '}
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => { retried.current = true; dispatch({ type: 'retrySave' }); }}>
            Try again
          </button>
          {why?.technical && <TechnicalDetails text={why.technical} />}
        </>
      )}
    </span>
  );
}

/** What a problem badge says, errors first; '' when there are none. */
const problemWords = ({ errors, warnings, todos }: ProblemCount): string =>
  errors ? plural(errors, 'error', 'errors') : warnings ? plural(warnings, 'warning', 'warnings') : todos ? toDoWords(todos) : '';

/** A problem badge; nothing when there are none. */
function ProblemBadge(counts: ProblemCount) {
  const words = problemWords(counts);
  return words ? <span className={`rj-badge ${counts.errors ? 'rj-bad' : counts.warnings ? 'rj-warn' : 'rj-neutral'}`}>{words}</span> : null;
}

/**
 * browse-list.js asks every row of a list whether it can be seen, at each press and after each change, and a browser works
 * that out row by row: with hundreds of parts, most of the time opening one takes. This list only draws rows that match its
 * search, so a row that is drawn is one to move to, and says so itself. (With the whole list folded away the script takes
 * all its rows, which comes to the same.)
 */
function drawnIsSeen(row: HTMLButtonElement | null) {
  if (row) row.checkVisibility = () => true;
}

/**
 * One side-list row. Memoised on plain values, so a keystroke in one
 * component's name re-renders that row alone, not all 150.
 */
const SideRow = memo(function SideRow({
  selection,
  name,
  kind,
  mode,
  area,
  current,
  errors,
  warnings,
  todos,
  onSelect,
}: {
  selection: string;
  name: string;
  /** What kind of thing it is in your mod (see rowKind). */
  kind: ComponentKind;
  mode?: RowKind['mode'];
  area?: TweakTarget | undefined;
  current: boolean;
  errors: number;
  warnings: number;
  todos?: number | undefined;
  onSelect: (selection: string) => void;
}) {
  // A part that was never named is called what it is: once is enough.
  const what = rowKindWords({ kind, mode, area });
  // Its words as its name too: a browser gives a screen reader nothing of what is inside a row out of sight (styles.css
  // content-visibility), so without it the row would have no name there.
  const said = [name, what !== name.trim() && what, problemWords({ errors, warnings, ...(todos ? { todos } : {}) })].filter(Boolean).join(', ');
  return (
    <button type="button" ref={drawnIsSeen} className="rj-browse-row fc-nav" aria-label={said} aria-current={current ? 'true' : undefined} onClick={() => onSelect(selection)}>
      <span className="fc-nav-name">{name}</span>
      <span className="fc-nav-badges">
        {what !== name.trim() && <span className="rj-badge rj-neutral">{what}</span>}
        <ProblemBadge errors={errors} warnings={warnings} {...(todos ? { todos } : {})} />
      </span>
    </button>
  );
});

/** One of the places that are always there, as a link of the side list: what it holds and its problems under its name. */
const SidePlace = memo(function SidePlace({ selection, name, note, current, errors, warnings, todos, onSelect }: {
  selection: string;
  name: string;
  /** What of yours is in it ("3 rules changed"). */
  note?: string | undefined;
  current: boolean;
  errors: number;
  warnings: number;
  todos?: number | undefined;
  onSelect: (selection: string) => void;
}) {
  return (
    <button type="button" className="rj-place rj-slim fc-place fc-nav" aria-current={current ? 'page' : undefined} onClick={() => onSelect(selection)}>
      <span className="fc-place-words">
        <span className="fc-nav-name">{name}</span>
        {note && <span className="fc-muted"><Terms>{note}</Terms></span>}
        <ProblemBadge errors={errors} warnings={warnings} {...(todos ? { todos } : {})} />
      </span>
      <span className="rj-icon rj-i-right" aria-hidden="true" />
    </button>
  );
});

/** A row's kind as plain values, so a memoised row re-renders only when they change. */
type RowKind = { kind: ComponentKind; mode?: BuildingMode | 'exclusive' | undefined; area?: TweakTarget | undefined };
export function rowKind(c: ModComponent): RowKind {
  if (isNew(c, 'building')) return { kind: 'building', mode: c.ext.availability.mode };
  if (isNew(c, 'unit') || isNew(c, 'improvement')) return { kind: c.area, mode: c.ext.availability.mode };
  return isTweak(c) ? { kind: 'tweak', area: c.area } : { kind: kindOf(c) };
}

/**
 * What a part of your mod is, as its row says it: a new item by its kind ("Unit", "World wonder"), a change to one of
 * the game's own by what it changes ("Changed unit"), and the global rules as "Game rules".
 */
export function rowKindWords({ kind, mode, area }: RowKind): string {
  if (kind === 'building' && mode && mode !== 'exclusive') return buildingLabel(mode);
  // One civilization's own: in place of a game unit's, or beside them ("Extra unit", as its Uniques tab says).
  if (mode === 'unique') return `Unique ${kindLabel(kind).toLowerCase()}`;
  if (mode === 'exclusive') return `Extra ${kindLabel(kind).toLowerCase()}`;
  if (kind !== 'tweak' || !area) return kindLabel(kind);
  if (area === 'defines') return 'Game rules';
  return 'Changed ' + tweakTargetInfo(area).noun;
}

/** Reveal a folded panel before a shortcut tries to focus one of its controls. */
export function revealSidebarControl(target: HTMLElement | null | undefined) {
  const head = target?.closest('.rj-panel-section')?.querySelector<HTMLButtonElement>('.rj-panel-head[aria-expanded="false"]');
  if (head) flushSync(() => head.click());
  return target;
}

export function Sidebar({
  onExport,
  exporting,
  profile,
  onProfileChange,
}: {
  onExport: (profileId: string) => void;
  exporting: boolean;
  profile: string;
  onProfileChange: (profileId: string) => void;
}) {
  const { state, dispatch } = useAppState();
  const project = state.project!;
  const { issues, counts, of } = useAnalysis();
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const blocked = errorCount > 0;
  // Only where the wait can be noticed; in a small mod the button would flash at each letter.
  const behind = of !== project && project.components.length >= LARGE_MOD;
  // "Show it" goes with the last error, whatever mended it: the focus goes on to the button beside it.
  const exportButton = useRef<HTMLButtonElement>(null);
  const showGoes = !blocked && document.activeElement?.id === EXPORT_BLOCKED_ID;
  useLayoutEffect(() => {
    if (showGoes) exportButton.current?.focus();
  }, [showGoes]);
  // The analysis can lag a delete by a render: never lead to a component that is gone.
  const firstError = issues.find((i) => i.severity === 'error' && canOpen(project, i.componentId));
  // Read through a ref, so onSelect keeps one identity and the memoised rows do not re-render on every edit.
  const projectRef = useRef(project);
  useEffect(() => {
    projectRef.current = project;
  }, [project]);
  // Whether the last key or press in a list was an arrow key, which opens the row it moves to.
  const byArrow = useRef(false);
  const noteArrow = (e: React.KeyboardEvent | React.PointerEvent) => {
    byArrow.current = 'key' in e && /^(Arrow|Home$|End$)/.test(e.key);
  };
  const onSelect = useCallback(
    (selection: string) => {
      if (!canOpen(projectRef.current, selection)) return;
      // The side list is a map, not a step in a task: what it opens has no "Back to" the page you left.
      dispatch({ type: 'select', selection, fromMap: true });
      // Stacked, the editor is out of sight below the list. An arrow key (house/browse-list.js) stays in the list.
      if (window.matchMedia?.('(max-width: 720px)').matches && selection !== 'page:add' && !byArrow.current) {
        focusEditorHeading();
      }
    },
    [dispatch]
  );
  const [componentsOpen, setComponentsOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Open at first for a way to export other than the usual one; after that as the person leaves it, whatever they choose in it.
  const [optionsOpen, setOptionsOpen] = useState(profile !== DEFAULT_EXPORT_PROFILE.id);
  const [modsFolders, setModsFolders] = useState<string[]>([]);
  // Find a component by name or kind once the list is long enough to need it.
  const [filter, setFilter] = useState('');
  const [finding, setFinding] = useState(false);
  const needle = foldSearch(filter);
  const shown = needle
    ? project.components.filter((c) => foldSearch(`${c.name} ${kindLabel(kindOf(c))} ${rowKindWords(rowKind(c))}`).includes(needle))
    : project.components;
  const changedRules = ruleOwners(project.components.filter(isTweak)).owners.size;

  // Reveal the selected row when a task opens its result. The whole side
  // column scrolls; scroll it alone, never the page or the
  // newly focused editor.
  const visibleSelection = shown.some(component => component.id === state.selection);
  const selectedItem = project.components.some(component => component.id === state.selection);
  useLayoutEffect(() => {
    if (!selectedItem || document.activeElement?.id === FIND_COMPONENT_ID) return;
    if (!visibleSelection) {
      setFilter('');
      return;
    }
    if (!componentsOpen) return;
    const list = document.getElementById('side');
    const current = document.getElementById('component-rows')?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !current || getComputedStyle(list).overflowY === 'visible') return;
    let follow = true;
    const reveal = () => {
      if (!follow) return;
      const bounds = list.getBoundingClientRect();
      const row = current.getBoundingClientRect();
      if (row.top < bounds.top || row.height > bounds.height) list.scrollTop += Math.floor(row.top - bounds.top);
      else if (row.bottom > bounds.bottom) list.scrollTop += Math.ceil(row.bottom - bounds.bottom);
    };
    reveal();
    if (typeof ResizeObserver === 'undefined') return;
    // Changing text size changes both the available height and row heights.
    // Let someone scroll away deliberately without snapping them back.
    const onScroll = () => {
      const bounds = list.getBoundingClientRect();
      const row = current.getBoundingClientRect();
      follow = row.top < bounds.bottom && row.bottom > bounds.top;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    observer.observe(current);
    list.addEventListener('scroll', onScroll);
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', onScroll);
    };
  }, [state.selection, selectedItem, visibleSelection, componentsOpen]);

  // Detect the machine's Civ V MODS folder(s) once, to show as an export hint.
  useEffect(() => {
    const p = window.fiveCam.detectModsFolders?.();
    if (p) p.then(setModsFolders).catch(() => undefined);
  }, []);

  const currentPage = projectPage(state.selection)?.id ?? state.selection;
  const place = (selection: string, name: string, note?: string) => {
    const { errors, warnings, todos } = countsFor(counts, selection);
    return <SidePlace selection={selection} name={name} note={note} current={currentPage === selection} errors={errors} warnings={warnings} todos={todos} onSelect={onSelect} />;
  };
  const row = (selection: string, name: string, kind: RowKind) => {
    const { errors, warnings, todos } = countsFor(counts, selection);
    return (
      <SideRow
        key={selection}
        selection={selection}
        name={name}
        kind={kind.kind}
        mode={kind.mode}
        area={kind.area}
        current={currentPage === selection}
        errors={errors}
        warnings={warnings}
        todos={todos}
        onSelect={onSelect}
      />
    );
  };
  const empty = project.components.length === 0 && !project.pack?.files.length;
  const profileInfo = getExportProfile(profile);

  return (
    <div className="fc-side-inner">
      {/* The places that are always there; the mod's own parts follow under Your mod. */}
      <div role="group" aria-label="Places">
        {place('properties', 'Mod properties')}
        {place('page:rules', 'Game rules', changedRules ? plural(changedRules, 'rule changed', 'rules changed') : undefined)}
        {place('page:media', 'Maps and media', project.pack?.files.length ? plural(project.pack.files.length, 'file', 'files') : undefined)}
        {place('page:tables', 'Look up the game')}
      </div>
      <div className="rj-panel">
        <section className="rj-panel-section rj-fit-content" aria-labelledby="components-head">
          <h2>
            <button type="button" id="components-head" className="rj-panel-head" aria-expanded={componentsOpen}
              aria-controls="components-body" onClick={() => setComponentsOpen(open => !open)}>
              Your mod <span className="rj-count">{shown.length === project.components.length
                ? formatCount(shown.length) : `${formatCount(shown.length)} of ${formatCount(project.components.length)}`}</span>
            </button>
          </h2>
          <div className="rj-panel-body fc-side-section" id="components-body">
            <button type="button" className="rj-add"
              aria-current={currentPage === 'page:add' ? 'page' : undefined}
              onClick={() => {
                if (state.selection === 'page:add') document.getElementById('editor-heading')?.focus();
                else onSelect('page:add');
              }}>
              {ADD_TO_MOD}
            </button>
            {(project.components.length >= SEARCHABLE_THRESHOLD || finding || filter !== '') && (
              <input
                id={FIND_COMPONENT_ID}
                type="search"
                aria-label="Find in your mod"
                aria-keyshortcuts="Control+F"
                placeholder="Find in your mod"
                value={filter}
                onFocus={() => setFinding(true)}
                onBlur={() => setFinding(false)}
                onChange={(e) => setFilter(e.target.value)}
              />
            )}
            <span className="rj-visually-hidden" role="status">
              {needle && !shown.length ? WORDS.noMatch(filter) : ''}
            </span>
            {project.components.length === 0 && !needle ? (
              empty && (
                <p className="rj-empty rj-inline">
                  Your mod is empty. {currentPage === 'page:add' ? 'Pick something to add on the right.' : `Choose “${ADD_TO_MOD}”.`}
                </p>
              )
            ) : shown.length === 0 ? (
              <p className="rj-empty rj-inline">
                {WORDS.noMatch(filter)}{' '}
                <button type="button" className="rj-text-btn" onClick={() => {
                  setFilter('');
                  document.getElementById(project.components.length >= SEARCHABLE_THRESHOLD ? FIND_COMPONENT_ID : 'components-head')?.focus();
                }}>
                  Clear the search
                </button>
              </p>
            ) : (
              <div className="rj-browse-list" role="group" aria-label="Parts of your mod" id="component-rows" data-rj-browse="5cam-parts" onKeyDown={noteArrow} onPointerDown={noteArrow}>{shown.map((c) => row(c.id, c.name || 'Unnamed', rowKind(c)))}</div>
            )}
            <DeletedList />
          </div>
        </section>
        <section className="rj-panel-section rj-fit-content" aria-labelledby="export-head">
          <h2 id="export-head" className="fc-side-head">Export</h2>
          <div className="rj-panel-body fc-side-section fc-export" id="export-body">
            <button ref={exportButton} type="button" className="rj-btn" aria-keyshortcuts="Control+E" disabled={(blocked && !behind) || exporting} onClick={() => onExport(profile)}>
              {exporting ? 'Exporting…' : exportButtonLabel(profile)}
            </button>
            {blocked ? (
              <p className="fc-note">
                <Terms>{errorCount === 1 ? 'One error blocks export.' : `${formatCount(errorCount)} errors block export.`}{' '}
                <button
                  id={EXPORT_BLOCKED_ID}
                  type="button"
                  className="rj-text-btn"
                  onClick={() => openIssue(dispatch, firstError)}
                >
                  {errorCount === 1 ? 'Show it' : 'Show the first'}
                </button></Terms>
              </p>
            ) : (
              <p className="fc-note"><Terms>{exportNote(profileInfo)}</Terms></p>
            )}
            <details className="rj-disclosure" open={optionsOpen} onToggle={(e) => setOptionsOpen(e.currentTarget.open)}>
              <summary>Export options</summary>
              <div className="rj-body fc-side-section">
                {profileInfo.target === 'modsFolder' && <ExportFolder refresh={exporting} found={modsFolders[0]} />}
                {profileInfo.zip && <ZipFolder refresh={exporting} />}
                {modsFolders.length > 0 && profileInfo.target !== 'modsFolder' && (
                  <p className="fc-note">
                    <Terms>MODS folder found: <Path at={modsFolders[0]!} /></Terms>
                  </p>
                )}
                {modsFolders.length > 1 && (
                  // The other folders found, shown on request rather than only on hover.
                  <details className="rj-disclosure">
                    <summary>{plural(modsFolders.length - 1, 'other MODS folder', 'other MODS folders')}</summary>
                    <div className="rj-body">
                      <ul className="fc-plain-list">
                        {modsFolders.slice(1).map((f) => (
                          <li key={f}>
                            <Path at={f} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </details>
                )}
                <Field label="How to export" hint={profileInfo.description}>
                  <select value={profile} onChange={(e) => onProfileChange(e.target.value)}>
                    {EXPORT_PROFILES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </details>
          </div>
        </section>
        <section className="rj-panel-section rj-fit-content" aria-labelledby="settings-head">
          <h2>
            <button type="button" id="settings-head" className="rj-panel-head" aria-expanded={settingsOpen}
              aria-controls="settings-body" onClick={() => setSettingsOpen(open => !open)}>Settings</button>
          </h2>
          <div className="rj-panel-body fc-side-section" id="settings-body">
            <ThemeChoice stacked />
            <GameNamesSwitch />
            <p className="fc-note"><Terms>Changes save on their own. Click a word with a dotted line to keep its explanation open; in a box’s name, a click goes to the box.</Terms></p>
            <dl className="fc-key-help" aria-label="Keys">
              <dt>Ctrl+Z</dt><dd>Takes back the last change</dd>
              <dt>Ctrl+Y</dt><dd>Puts back what Ctrl+Z took back</dd>
              <dt>Ctrl+S</dt><dd>Saves at once</dd>
              <dt>Ctrl+E</dt><dd>Exports</dd>
              <dt>F6</dt><dd>Moves between {currentPage === 'page:add' ? 'the list and the chooser' : currentPage === 'page:rules' ? 'the list and the rules' : currentPage === 'page:tables' ? 'the list and the game’s items' : 'the list, the editor and the preview'}</dd>
              <dt>F1</dt><dd>In a box, goes to the words in its name and under it</dd>
              <dt>Enter</dt><dd>Goes into a word’s explanation</dd>
              <dt>Escape</dt><dd>Goes back out of it</dd>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}

/** The one line under the export button: where the mod goes. */
function exportNote({ target, zip }: ExportProfile): string {
  if (zip) return 'Writes the mod into the project’s build folder, and a .zip of it to send to someone.';
  return target === 'modsFolder' ? 'Writes the mod into your MODS folder. Then tick it in the game’s Mods screen.'
    : 'Writes the mod into the project’s build folder.';
}

/**
 * "Show game names": the one app-wide switch for the game's own names (the
 * table behind a box, database ids, rule names), hidden from a beginner by
 * default. Remembered between sessions (src/renderer/src/gameNames.ts).
 */
function GameNamesSwitch() {
  const on = useShowGameNames();
  return (
    <div className="rj-settings">
      <label className="rj-setting">
        <span className="rj-text">
          <span className="rj-title">Show game names</span>
          <span className="rj-desc">Adds the names the game itself uses for things, such as <Breakable text="BUILDING_MARKET" /> or <Breakable text="Building_YieldChanges" />, beside the plain words.</span>
        </span>
        <input type="checkbox" role="switch" className="rj-switch" aria-label="Show game names" checked={on} onChange={(e) => setShowGameNames(e.target.checked)} />
      </label>
    </div>
  );
}
