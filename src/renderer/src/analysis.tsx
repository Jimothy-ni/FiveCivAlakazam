import { setOwnNames } from '../../core/glossaryMarks';
import { projectPage } from './projectPages';
/**
 * One analysis of the open project per edit, shared by the side list, the
 * editor and the preview rail. Before, the side list validated the project and
 * the preview analysed it again on every keystroke; now both, and
 * the editor's own problem summary, read this one snapshot, so they also never
 * disagree.
 */

import { createContext, useContext, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { analyzeProject, type ProjectAnalysis } from '../../core/analyze';
import { validateProjectWithNeeds } from '../../core/validate';
import type { PackageNeed } from '../../core/schema/packages';
import type { ModProject, ValidationIssue } from '../../core/types';
import { useAppState } from './state';
import { isHeld, useHeldTables } from './heldRows';

interface SharedAnalysis {
  /**
   * The project it is of. Another than the open one while a change waits to be analysed: an error may be mended by then
   * (a letter, an undo), so an export goes on, which checks the project itself.
   */
  of: ModProject | null;
  /** The full analysis, or null when generation failed (see `error`). */
  analysis: ProjectAnalysis | null;
  /** Why generation failed, in the system's own words (shown folded away). */
  error: string | null;
  /** Every problem to show. Falls back to validation alone when generation failed. */
  issues: ValidationIssue[];
  /**
   * Error and warning counts per component id ('properties' for the mod
   * itself), counted once per analysis, so a side-list row reads its badge in
   * one lookup instead of filtering every issue for every row.
   */
  counts: ReadonlyMap<string, ProblemCount>;
  /** The expansions and packs the mod's parts need (Mod properties, What players need), from the same validation. */
  packageNeeds: PackageNeed[];
}

export interface ProblemCount {
  errors: number;
  warnings: number;
  /** The warnings about something not filled in yet (ValidationIssue `todo`), counted apart; absent when there are none. */
  todos?: number;
}

const NO_PROBLEMS: ProblemCount = { errors: 0, warnings: 0 };
const EMPTY: SharedAnalysis = { of: null, analysis: null, error: null, issues: [], counts: new Map(), packageNeeds: [] };

function countOne(c: ProblemCount, i: ValidationIssue): void {
  if (i.severity === 'error') c.errors++;
  else if (i.todo) c.todos = (c.todos ?? 0) + 1;
  else c.warnings++;
}

/** Count the issues per component id ('properties' for the mod itself). */
export function countByComponent(issues: ValidationIssue[]): Map<string, ProblemCount> {
  const counts = new Map<string, ProblemCount>();
  for (const i of issues) {
    const key = i.page ?? i.componentId ?? 'properties';
    const c = counts.get(key) ?? { errors: 0, warnings: 0 };
    countOne(c, i);
    counts.set(key, c);
  }
  return counts;
}

/** The counts for one component (or 'properties'), zero when it has no problems. */
export function countsFor(counts: ReadonlyMap<string, ProblemCount>, selection: string): ProblemCount {
  return counts.get(selection) ?? NO_PROBLEMS;
}
const AnalysisContext = createContext<SharedAnalysis>(EMPTY);

/** From this many parts on, an analysis is long enough to hold up the letters typed: about 30 ms at this size, 200 to 400 at 1,000 parts. */
export const LARGE_MOD = 100;
/** How long a large mod must be left as it is before it is analysed, in milliseconds. */
const PAUSE = 150;

/**
 * The project to analyse. In a large mod that is the last one that stood for a moment: React cannot interrupt an analysis
 * once it runs, so one after every letter would keep the letter itself, and the next, from being drawn. The first
 * analysis of a project never waits, and the export checks the project itself again (core/build.ts).
 */
function useProjectToAnalyse(project: ModProject | null, session: number): ModProject | null {
  const [taken, take] = useState({ project, session });
  const waits = project !== null && project.components.length >= LARGE_MOD && taken.project !== null && taken.session === session;
  if (!waits && (taken.project !== project || taken.session !== session)) take({ project, session });
  const waiting = waits && taken.project !== project;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => take({ project, session }), PAUSE);
    return () => clearTimeout(timer);
  }, [waiting, project, session]);
  return waits ? taken.project : project;
}

export function AnalysisProvider({ children }: { children: ReactNode }) {
  const { state } = useAppState();
  // Analysing the whole mod is the costly part of a keystroke. Deferred, the
  // keystroke itself (the box, the side list's name) commits first and the
  // analysis follows in a render React may interrupt when the next key comes,
  // so typing never waits for the preview to be regenerated.
  const project = useDeferredValue(useProjectToAnalyse(state.project, state.session));
  const value = useMemo<SharedAnalysis>(() => {
    // The project's own names are never marked as words of the game (terms.tsx).
    setOwnNames(project);
    if (!project) return EMPTY;
    try {
      const analysis = analyzeProject(project);
      return { of: project, analysis, error: null, issues: analysis.allIssues, counts: countByComponent(analysis.allIssues), packageNeeds: analysis.packageNeeds };
    } catch (err) {
      let issues: ValidationIssue[] = [];
      let packageNeeds: PackageNeed[] = [];
      try {
        ({ issues, needs: packageNeeds } = validateProjectWithNeeds(project));
      } catch {
        issues = [];
      }
      return { of: project, analysis: null, error: err instanceof Error ? err.message : String(err), issues, counts: countByComponent(issues), packageNeeds };
    }
  }, [project]);
  // A new row's empty key waits while the user fills it in (heldRows.ts): not counted anywhere yet.
  const held = useHeldTables();
  const selection = state.selection;
  const heldKey = [...held].sort().join('\u0000');
  const fresh = state.freshChange;
  const shown = useMemo<SharedAnalysis>(() => {
    if (!fresh && held.size === 0) return value;
    const issues = value.issues.filter(i => !isHeld(i, selection, held)
      && !(fresh && i.componentId === fresh && i.code === 'empty-change'));
    if (issues.length === value.issues.length) return value;
    const dropped = value.issues.filter((i) => i.severity === 'error' && isHeld(i, selection, held)).length;
    const warnings = value.analysis?.generatorWarnings.filter(i => issues.includes(i)) ?? [];
    const analysis = value.analysis && {
      ...value.analysis,
      generatorWarnings: warnings,
      allIssues: issues,
      health: { ...value.analysis.health,
        warnings: value.analysis.health.warnings - (value.analysis.generatorWarnings.length - warnings.length),
        errors: value.analysis.health.errors - dropped, exportReady: value.analysis.health.errors - dropped === 0 },
    };
    return { ...value, analysis, issues, counts: countByComponent(issues) };
    // `held` is a new set each render; its contents are `heldKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, selection, heldKey, fresh]);
  return <AnalysisContext.Provider value={shown}>{children}</AnalysisContext.Provider>;
}

export function useAnalysis(): SharedAnalysis {
  return useContext(AnalysisContext);
}

/** The problems that belong to one component, or to the mod itself for 'properties'. */
export function issuesFor(issues: ValidationIssue[], selection: string): ValidationIssue[] {
  return issues.filter((i) => (i.page ?? i.componentId ?? 'properties') === selection);
}

/**
 * True when `selection` is something the project can open now: Mod properties,
 * or a component it still holds. The analysis is deferred, so for a moment
 * after a delete it may still name the deleted component; a button built from
 * it must not open an editor for nothing.
 */
export function canOpen(project: ModProject | null, selection: string | null | undefined): boolean {
  if (selection === null || selection === undefined || selection === 'properties' || projectPage(selection)) return true;
  return project?.components.some((c) => c.id === selection) ?? false;
}

/** "2 errors", "1 warning", "3 to do": the counts for a badge, errors first. */
export function problemCounts(issues: ValidationIssue[]): ProblemCount {
  const c: ProblemCount = { errors: 0, warnings: 0 };
  for (const i of issues) countOne(c, i);
  return c;
}

/** The problems in the order a person needs them: errors, warnings, then what is only not filled in yet; the same array when there is nothing to move. */
export function toDoLast(issues: ValidationIssue[]): ValidationIssue[] {
  const rank = (i: ValidationIssue) => (i.todo ? 2 : i.severity === 'error' ? 0 : 1);
  return issues.some((x, n) => n > 0 && rank(x) < rank(issues[n - 1]!)) ? issues.slice().sort((a, b) => rank(a) - rank(b)) : issues;
}

/** What a warning that is not an alarm is called on a badge: "3 to do". */
export const toDoWords = (n: number): string => `${formatCount(n)} to do`;

/**
 * Open a component (or Mod properties) and put focus on its editor's heading,
 * so a keyboard user lands where the button sent them rather than on the page
 * body when the button that was pressed disappears.
 */
export function focusEditorHeading(): void {
  const opener = document.activeElement;
  const root = document.body.firstElementChild;
  let focused: HTMLElement | null = null;
  // The new editor may be drawn some frames after this one (an example with all its parts), and the heading here now may
  // be the page's that is about to go: watch for a moment, and follow the heading while nothing else takes focus.
  const look = (left: number) => requestAnimationFrame(() => {
    const now = document.activeElement;
    // The app itself has gone.
    if (!root?.isConnected) return;
    // A later action, or the user, can already have moved focus on.
    if (now !== document.body && now !== focused && (focused || now !== opener)) return;
    if (now !== focused) {
      const heading = document.getElementById('editor-heading');
      heading?.focus();
      focused = heading;
      // After a delete, its message (with Undo) sits just above the heading: show both.
      if (window.innerWidth <= 720) (document.querySelector('[data-notice=deleted]') ?? heading)?.scrollIntoView?.({ block: 'start' });
    }
    if (left > 0) look(left - 1);
  });
  look(HEADING_FRAMES);
}
/** How many frames {@link focusEditorHeading} watches for the heading: about half a second. */
const HEADING_FRAMES = 30;

/** Focus button `at` of a list once it is drawn: "Show all" and "Show more" go when pressed, and focus goes to the first thing they showed. */
export function focusButtonOf(list: Element | null | undefined, at: number): void {
  setTimeout(() => list?.querySelectorAll('button')[at]?.focus(), 0);
}

/**
 * How to scroll something into view: smoothly, unless the system asks for less
 * motion. Read at the moment of scrolling, so a change of the
 * setting while the app is open is followed.
 */
export function scrollBehavior(): ScrollBehavior {
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduce ? 'auto' : 'smooth';
}

/** Only display counts use grouping. Game identifiers and emitted values stay untouched. */
export const formatCount = new Intl.NumberFormat('en-US').format;

export { plural } from '../../core/format';
