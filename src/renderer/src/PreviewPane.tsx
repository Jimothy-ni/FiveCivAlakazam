/**
 * Live transparency pane: regenerates the mod's text files from the current
 * project on every change and shows them verbatim, alongside a plain-English
 * explanation and validation results. The text files are made by the generator
 * the export uses, from the project as it is now; not shown are the files made
 * at export: art, sound, imported media, the .modinfo and GameTests.txt.
 */

import { WORDS } from '../../core/vocabulary';
import { isNew, type ModProject, type ValidationIssue } from '../../core/types';
import { buildingLabel } from './buildingLabel';
import { projectPage } from './projectPages';
import { Fragment, memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PackFile } from '../../core/packFiles';
import { DEBUG_TOPICS, EFFECT_NOOP_TOPIC, LOGGING_HELP, effectNoopNotes } from '../../core/debugging';
import type { ProjectAnalysis } from '../../core/analyze';
import { useListSearch } from './listSearch';
import { useAppState } from './state';
import { useShowGameNames, withoutGameNames } from './gameNames';
import { ArrowWords, Breakable, CodeList, sidesOfArrows, Field, foldSearch, Select, TabList, TechnicalDetails, WithCodeNames } from './ui';
import { plural, scrollBehavior, toDoLast, toDoWords, useAnalysis, type ProblemCount } from './analysis';
import { openIssue } from './openIssue';
import { ProblemWords, requestGoTo } from './editors/shared/widgets';
import { hintParts } from '../../core/hintParts';
import { playersNeedWords } from '../../core/schema/packages';
import { andList, plainSigns } from '../../core/format';
import { GAME_TESTS_FILE, gameTestGroups, type GameTestEntry } from '../../core/gameTests';
import { AsOneText, markedBefore, Terms, Words } from './terms';

type View = 'explain' | 'health' | 'debug' | 'files';
const VIEWS: { id: View; label: string }[] = [
  { id: 'explain', label: 'What this mod does' },
  { id: 'health', label: 'Health' },
  { id: 'debug', label: 'Troubleshooting' },
  { id: 'files', label: 'Files' },
];

const NO_FILES: readonly PackFile[] = [];

type Generated = ProjectAnalysis['generated'];
type GeneratedFile = Generated['files'][number];

export function PreviewPane() {
  const { state, dispatch } = useAppState();
  const idBase = useId().replace(/:/g, '');
  const codeId = `${idBase}-code`;
  const [view, setView] = useState<View>('explain');
  // A "(Modders: …)" aside in a problem shows only with "Show game names" on.
  const gameNames = useShowGameNames();
  const [file, setFile] = useState<string | null>(null);
  // A file link was pressed: once the Files view shows, put focus on the file
  // it opened (the link itself has gone with the view it was in).
  const focusFile = useRef(false);
  useEffect(() => {
    if (!focusFile.current || view !== 'files') return;
    focusFile.current = false;
    document.getElementById(codeId)?.focus();
  }, [view, file, codeId]);
  const openFile = useCallback((path: string) => {
    focusFile.current = true;
    setFile(path);
    setView('files');
  }, []);

  // The one shared analysis (generation, validation, grouping, health), also
  // read by the side list and the editor, so none of them disagree.
  const { analysis, error, counts } = useAnalysis();
  const names = useMemo(() => new Map(state.project?.components.map((c) => [c.id, c.name.trim() || 'Unnamed'])), [state.project]);
  const nameOf = (id: string | null) => (id === null ? 'Mod properties' : names.get(id) ?? 'Unnamed');
  // How each building may be built, for its heading: the same map until one of them changes, so a keystroke elsewhere
  // does not redraw the explanation.
  const modes = (state.project?.components ?? []).flatMap((c) => (isNew(c, 'building') ? [[c.id, buildingLabel(c.ext.availability.mode)] as const] : []));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const labels = useMemo(() => new Map<string, string>(modes), [JSON.stringify(modes)]);
  const ordered = useMemo(() => toDoLast(analysis?.allIssues ?? []), [analysis?.allIssues]);
  const { shown: problems, search } = useListSearch(ordered, 'Find a problem', issue =>
    [issue.todo ? 'to do' : issue.severity, issue.message, issue.page ? projectPage(issue.page)?.title : nameOf(issue.componentId)].join(' '));

  if (!state.project) return null;
  if (error) {
    return (
      <div className="rj-notice rj-bad">
        <div className="rj-words" role="status">
          <strong>The preview could not be made.</strong> The last change left something 5CAM cannot read. Change it back, or correct the
          box you just changed.
        </div>
        <TechnicalDetails text={error} />
      </div>
    );
  }
  if (!analysis) return null;

  const { generated, allIssues, groups, health } = analysis;
  const paths = generated.files.map((f) => f.path);
  const shownPath = file && paths.includes(file) ? file : (paths[0] ?? null);
  const total = (of: keyof ProblemCount) => [...counts.values()].reduce((n, c) => n + (c[of] ?? 0), 0);
  const [errorCount, warningCount, todoCount] = [total('errors'), total('warnings'), total('todos')];
  return (
    <div className="fc-preview-inner">
      <TabList
        label="Preview"
        idBase={idBase}
        active={view}
        onSelect={(id) => setView(id as View)}
        tabs={VIEWS.map((v) => ({ ...v, count: v.id === 'files' ? paths.length : undefined }))}
      />

      {allIssues.length > 0 && (
        // Folded behind a count: each editor already lists its own problems, and
        // the side list carries badges. Open by default while anything blocks export.
        <details className="rj-disclosure fc-problems-fold" open={errorCount > 0 || undefined}>
          <summary><span className="fc-fold-words">
            Problems in the whole mod
            {errorCount > 0 && <span className="rj-badge rj-bad">{plural(errorCount, 'error', 'errors')}</span>}
            {warningCount > 0 && <span className="rj-badge rj-warn">{plural(warningCount, 'warning', 'warnings')}</span>}
            {todoCount > 0 && <span className="rj-badge rj-neutral">{toDoWords(todoCount)}</span>}
          </span></summary>
          <div className="rj-body">
            {search}
            <ul className="fc-issues" aria-label="Problems">
              {problems.map((issue, i) => (
                <ProblemRow
                  key={i}
                  issue={issue}
                  gameNames={gameNames}
                  here={(issue.page ?? issue.componentId ?? 'properties') === state.selection}
                  // Not for a component the (deferred) analysis still names after its delete.
                  opens={issue.componentId === null || names.has(issue.componentId) ? (issue.page && projectPage(issue.page)?.title) || nameOf(issue.componentId) : undefined}
                  dispatch={dispatch}
                />
              ))}
            </ul>
          </div>
        </details>
      )}

      {/* Focusable (APG tabs): Tab from the tab row reaches the panel even where it has no control. */}
      <div
        role="tabpanel"
        tabIndex={0}
        className={view === 'files' ? 'fc-preview-body fc-files-body' : 'fc-preview-body'}
        id={`${idBase}-panel`}
        aria-labelledby={`${idBase}-tab-${view}`}
      >
        {view === 'health' ? (
          <HealthView health={health} cut={cutScripts(state.project!)} todos={todoCount} playersNeed={playersNeedWords(state.project!.properties, analysis.packageNeeds)} />
        ) : view === 'explain' ? (
          <ExplainView groups={groups} media={state.project.pack?.files ?? NO_FILES} labels={labels} iconJobs={generated.iconJobs} selection={projectPage(state.selection) ? state.toolOrigin ?? '' : state.selection} onOpenFile={openFile} />
        ) : view === 'debug' ? (
          <DebugView used={health.methodsUsed} />
        ) : paths.length === 0 ? (
          <p className="rj-empty rj-inline">Generated text files will appear here.</p>
        ) : (
          <FileView files={generated.files} shownPath={shownPath} onPick={setFile} codeId={codeId} />
        )}
      </div>
    </div>
  );
}

/**
 * One problem of the whole mod. Each analysis makes its problems anew, so a row is drawn again only when what it says or
 * leads to has changed: a mod of a thousand parts has as many rows.
 */
const ProblemRow = memo(function ProblemRow({ issue, gameNames, here, opens, dispatch }: {
  issue: ValidationIssue;
  gameNames: boolean;
  /** The open page is the one it is about. */
  here: boolean;
  /** The name of the page it opens; none when that is gone. */
  opens: string | undefined;
  dispatch: ReturnType<typeof useAppState>['dispatch'];
}) {
  return (
    <li className="fc-issue">
      <span>
        <ProblemWords text={gameNames ? issue.message : withoutGameNames(issue.message)} />{' '}
        {here && issue.field && (
          <button type="button" className="rj-text-btn" aria-label={`Go to the field: ${hintParts(withoutGameNames(issue.message)).stays}`} onClick={() => requestGoTo(issue.field!, issue.componentId)}>
            Go to
          </button>
        )}
        {!here && opens !== undefined && (
          <button type="button" className="rj-text-btn" onClick={() => openIssue(dispatch, issue)}>
            Open {opens}
          </button>
        )}
      </span>
      <span className={issue.severity === 'error' ? 'rj-badge rj-bad' : issue.todo ? 'rj-badge rj-neutral' : 'rj-badge rj-warn'}>
        {issue.severity === 'error' ? 'Error' : issue.todo ? 'To do' : 'Warning'}
      </span>
    </li>
  );
}, (a, b) => a.gameNames === b.gameNames && a.here === b.here && a.opens === b.opens && a.dispatch === b.dispatch && (a.issue === b.issue || JSON.stringify(a.issue) === JSON.stringify(b.issue)));

/** Links to generated files, each opening it in the Files view. */
function FileLinks({ files, onOpenFile }: { files: { path: string }[]; onOpenFile: (path: string) => void }) {
  return (
    <>
      {files.map((f, j) => (
        // The comma follows the last letter of the name, on the same line, wherever the name wraps (styles.css).
        <Fragment key={f.path}>
          <button type="button" className="rj-text-btn" onClick={() => onOpenFile(f.path)}>
            <span className={j < files.length - 1 ? 'fc-with-comma' : undefined}><Breakable text={f.path} /></span>
          </button>{' '}
        </Fragment>
      ))}
    </>
  );
}

/** What one part does. As {@link ProblemRow}: drawn again only when something it shows has changed. */
const ExplainGroup = memo(function ExplainGroup({ group, label, current, skips, onOpenFile }: {
  group: ProjectAnalysis['groups']['components'][number];
  /** What a building's heading calls it. */
  label: string | undefined;
  current: boolean;
  /** For each of its lines, the entries marked in a line before it (markedBefore), a line each. */
  skips: string;
  onOpenFile: (path: string) => void;
}) {
  const skip = skips.split('\n');
  return (
    <section
      id={`explain-${group.id}`}
      className="fc-entry fc-explain-group"
      aria-current={current ? 'true' : undefined}
    >
      <h3>{label !== undefined ? `${label}: ${group.name || 'Unnamed'}` : group.title.replace(/: $/, ': Unnamed')}
        {/* A summary of the open item is not itself chosen, so it has no fill: a badge marks it. */}
        {current && <> <span className="fc-muted">(this item)</span></>}</h3>
      {/* Its heading is always drawn, so a screen reader can go to it; what is under it, only in sight (styles.css). */}
      <div className="fc-explain-body">
        {/* What it does, in words, first; the technical side (names, files, methods) folded below. */}
        <ul>
          {group.details.map((d, j) => (
            <li key={j}><ArrowWords text={d} skip={skip[j]} /></li>
          ))}
        </ul>
        {(group.technical.length > 0 || group.methods.length > 0 || group.files.length > 0) && (
          <details className="rj-disclosure">
            <summary>Technical details</summary>
            <div className="rj-body">
              {group.technical.length > 0 && (
                <CodeList>
                  {group.technical.map((t, j) => (
                    <li key={j}><WithCodeNames text={t} /></li>
                  ))}
                </CodeList>
              )}
              {group.methods.length > 0 && (
                // Each method in words, with its size beside it: as badges the long names wrapped badly.
                <ul className="fc-methods" aria-label="Methods used">
                  {group.methods.map((m, j) => (
                    <li key={j}>
                      {m.label} <span className="fc-muted"><Terms>({m.script ? 'a script, ' : ''}{plural(m.rows, 'entry', 'entries')})</Terms></span>
                    </li>
                  ))}
                </ul>
              )}
              {group.files.length > 0 && (
                <p className="fc-note">
                  <Terms>Files: <FileLinks files={group.files} onOpenFile={onOpenFile} /></Terms>
                </p>
              )}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}, (a, b) => a.label === b.label && a.current === b.current && a.skips === b.skips && a.onOpenFile === b.onOpenFile && shownOf(a.group) === shownOf(b.group));

/** All of a part's group that is shown: of its files, their names. */
const shownOf = (group: ProjectAnalysis['groups']['components'][number]) => JSON.stringify({ ...group, files: group.files.map((f) => f.path) });

/**
 * "What this mod does". Memoised on the analysis, so the keystroke itself
 * (which re-renders the pane before the deferred analysis catches up) does not
 * redraw every section.
 */
const ExplainView = memo(function ExplainView({
  groups,
  media: files,
  labels,
  iconJobs,
  selection,
  onOpenFile,
}: {
  groups: ProjectAnalysis['groups'];
  /** The files under Maps and media. */
  media: readonly PackFile[];
  /** What each building's heading calls it, by its id. */
  labels: ReadonlyMap<string, string>;
  iconJobs: Generated['iconJobs'];
  selection: string;
  onOpenFile: (path: string) => void;
}) {
  const media = useListSearch(files, 'Find a media file', file => file.name);
  // Keep generated explanations and file groups intact. Match by id because
  // the selected summary can move to the front or lag an edit by a render.
  const changes = useListSearch(groups.components, 'Find a part', group =>
    [group.title, labels.get(group.id), ...group.details].join(' '));
  // A new selection can arrive before the deferred analysis contains it.
  // Lead with its explanation, keeping the tabs accessible and a deliberate
  // search intact. Browsing Add retains the origin, including its scroll.
  const current = changes.shown.find(group => group.id === selection);
  const ordered = current ? [current, ...changes.shown.filter(group => group !== current)] : changes.shown;
  const currentId = current?.id;
  useEffect(() => {
    if (!currentId || window.matchMedia?.('(max-width: 720px)').matches) return;
    const rail = document.getElementById('preview');
    if (!rail || rail.hidden) return;
    rail.scrollTo?.({ top: 0, behavior: scrollBehavior() });
  }, [currentId]);
  // One mark for each word of the game over the whole page, where it comes first.
  const lines = ordered.flatMap((g) => g.details);
  const marked = markedBefore(lines);
  const nameOf = (id: string | undefined) => groups.components.find((g) => g.id === id)?.name.trim() || 'Your mod';
  return (
    <>
      {files.length > 0 && <section className="fc-entry"><h3>Maps and media</h3>
        {media.search}
        {media.shown.map(file => <p key={file.sourceAssetId}>{file.name} · {nameOf(file.target)}</p>)}
      </section>}
      {groups.components.length === 0 && files.length === 0 && <p className="rj-empty rj-inline">A summary of your changes and files will appear here.</p>}
      {changes.search}
      <AsOneText lines={lines.flatMap(sidesOfArrows)}>
      {ordered.map((group) => (
        <ExplainGroup key={group.id} group={group} label={labels.get(group.id)} current={group.id === selection} skips={group.details.map((d) => marked.get(d)).join('\n')} onOpenFile={onOpenFile} />
      ))}
      </AsOneText>
      {groups.sharedFiles.length > 0 && (
        <section className="fc-entry">
          <h3>Shared by the whole mod</h3>
          <p>The in-game names and text of everything above, and the list of every picture.</p>
          <details className="rj-disclosure">
            <summary>Technical details</summary>
            <div className="rj-body">
              <p className="fc-note">
                <Terms>Files: <FileLinks files={groups.sharedFiles} onOpenFile={onOpenFile} /></Terms>
              </p>
            </div>
          </details>
        </section>
      )}
      {iconJobs.length > 0 && (
        <section className="fc-entry">
          <h3>Pictures made when you export</h3>
          <ul>
            {iconJobs.map((job, i) => (
              <li key={i}>
                {pictureWords(job, nameOf)}
              </li>
            ))}
          </ul>
          <details className="rj-disclosure">
            <summary>Technical details</summary>
            <div className="rj-body">
              <CodeList>
                {iconJobs.map((job, i) => (
                  <li key={i}>
                    <code>
                      <WithCodeNames text={`Art/${job.fileBase}_{${job.sizes.join(',')}}.dds`} />
                    </code>{' '}
                    <WithCodeNames text={`(icon atlas ${job.atlas})`} />
                  </li>
                ))}
              </CodeList>
            </div>
          </details>
        </section>
      )}
    </>
  );
});

/**
 * One picture export makes, in words: whose it is, what it is made from, and
 * that it comes in every size the game needs (the sizes and files are under
 * "Technical details").
 */
export function pictureWords(job: Generated['iconJobs'][number], nameOf: (id: string | undefined) => string): string {
  const whose = nameOf(job.componentId);
  const flag = job.atlas.endsWith('__FLAG');
  const symbol = job.atlas.endsWith('__ALPHA');
  const what = flag ? 'map flag' : symbol ? 'symbol on its banners' : job.atlas.startsWith('ATLAS_LEADER_') ? 'leader portrait' : 'icon';
  switch (job.source.kind) {
    case 'asset':
      if (job.promotion) return `${whose}: your icon, resized for every place the game shows it, on the game’s dark disc or blue plate where promotions have one (unless it has its own background).`;
      return `${whose}: your ${what === 'icon' ? 'icon' : `picture for its ${what}`}, resized for every place the game shows it.`;
    case 'deriveWhite':
      // The place it was made from: a unit's flag has a symbol of its own, or is made from the icon.
      return `${whose}: its ${what}, made white from ${!job.field || job.field === 'assets.icon' ? 'your icon' : 'the symbol you gave it'}, in every size the game needs.`;
    default:
      return `${whose}: a plain stand-in ${what} until you import a picture.`;
  }
}

/** The scripts under Maps and media that open a part they never close, by name. */
const cutScripts = (project: ModProject): string =>
  andList((project.pack?.files ?? []).filter((f) => f.mapInfo?.open).map((f) => f.name));

const HealthView = memo(function HealthView({ health, todos, playersNeed, cut }: { health: ProjectAnalysis['health']; todos: number; playersNeed: string; /** Scripts the game would run none of, by name. */ cut: string }) {
  const warnings = health.warnings - todos;
  return (
    <>
      {health.exportReady && cut ? (
        <div className="rj-notice rj-warn">
          <strong>Not ready yet.</strong> {cut} may be cut short, and then the game runs none of it: see the warning above. You can export all the same.
          {todos > 0 && ` Still to do: ${plural(todos, 'thing', 'things')}, listed above.`}
        </div>
      ) : health.exportReady ? (
        <div className="rj-notice rj-ok">
          <strong>You can export.</strong>
          {warnings > 0 && ` ${plural(warnings, 'warning is', 'warnings are')} worth a look first.`}
          {todos > 0 && ` Still to do: ${plural(todos, 'thing', 'things')}, listed above.`}
        </div>
      ) : (
        <div className="rj-notice rj-bad">
          <strong>{plural(health.errors, 'error blocks', 'errors block')} export.</strong> {health.errors === 1 ? 'It is' : 'They are'} listed above.
        </div>
      )}
      <div className="rj-stats">
        <div className="rj-stat">
          <span className="rj-stat-label">Parts</span>
          <span className="rj-value">{health.components}</span>
        </div>
        <div className="rj-stat">
          <span className="rj-stat-label">New things added</span>
          <span className="rj-value">{health.newThings}</span>
        </div>
        <div className={warnings > 0 ? 'rj-stat rj-attention' : 'rj-stat'}>
          <span className="rj-stat-label">Warnings</span>
          <span className="rj-value">{warnings}</span>
        </div>
        <div className={health.errors > 0 ? 'rj-stat rj-attention' : 'rj-stat'}>
          <span className="rj-stat-label">Errors</span>
          <span className="rj-value">{health.errors}</span>
        </div>
      </div>
      {/* What the .modinfo requires; its choices are in Mod properties, What players need. */}
      <p className="fc-note"><Terms>Players need: {playersNeed}.</Terms></p>
      {health.broughtAlong.length > 0 && (
        // Why the game gets more new entries than you made things ("10" for 4 parts).
        <p className="fc-note">
          <Terms>“New things added” counts what you made. Changes to the game’s own items are not counted. What you made also brings along{' '}
          {andList(health.broughtAlong.map((a) => a.what))}, so the game gets {plural(health.databaseTypesCreated, 'new entry', 'new entries')} in all.</Terms>
        </p>
      )}
      <GameTestList tests={health.gameTests} />
      {health.byKind.length > 0 && (
        <section className="fc-entry">
          <h3>Parts by kind</h3>
          <dl className="rj-kv">
            {health.byKind.map((k) => (
              <Fragment key={k.kind}>
                <dt>{k.label}</dt>
                <dd>{k.count}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      )}
      {health.methodsUsed.length > 0 && (
        <details className="rj-disclosure fc-entry">
          <summary>Technical details</summary>
          <div className="rj-body">
            <p className="fc-note"><Terms>How the mod is written: {plural(health.methodsUsed.length, 'method', 'methods')}, and how many entries each one adds to the game.</Terms></p>
            <ul>
              {health.methodsUsed.map((m) => (
                <li key={m.id}>
                  {m.label}: {plural(m.rows, 'entry', 'entries')}
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </>
  );
});

/** One game test: what to do, with what should happen folded under it, both in plain words. */
function GameTestItem({ test }: { test: GameTestEntry }) {
  return (
    <li data-test={test.id}>
      <Words text={test.steps} />
      {test.chosen.length > 0 && <p className="fc-note"><Terms>What is set: {test.chosen.join('. ')}.</Terms></p>}
      <details className="rj-disclosure">
        <summary>What should happen</summary>
        <div className="rj-body">
          <p><Words text={test.claim} /></p>
        </div>
      </details>
    </li>
  );
}

/**
 * The game tests this mod's content needs that nobody has seen in a game yet,
 * folded by the item that needs them, then the ones every mod shares: the list the export writes. Tests that need more
 * than the game and the mod stay in docs/game-tests.md.
 */
function GameTestList({ tests }: { tests: GameTestEntry[] }) {
  const groups = gameTestGroups(tests);
  const own = groups.reduce((n, g) => n + g.tests.length, 0);
  const every = tests.filter((t) => t.everyMod && !t.developer);
  return (
    <section className="fc-entry" aria-labelledby="game-tests-head">
      <h3 id="game-tests-head">Not tried in a game yet</h3>
      <p className="fc-note">
        <Terms>{own === 0
          ? 'Nothing this mod adds or changes is on the list of things nobody has tried.'
          : `Nobody has got round to trying ${plural(own, 'thing', 'things')} this mod does. The game’s code says what should happen, but that was only read. If something seems off when you play, look here.`}{' '}
        The export also puts this list into the mod folder, as {GAME_TESTS_FILE}.</Terms>
      </p>
      {groups.map((g) => (
        <details key={g.for} className="rj-disclosure">
          <summary>{`For ${g.for}: ${plural(g.tests.length, 'thing', 'things')}`}</summary>
          <div className="rj-body">
            <ol className="fc-game-tests">
              {g.tests.map((t) => (
                <GameTestItem key={t.id} test={t} />
              ))}
            </ol>
          </div>
        </details>
      ))}
      {every.length > 0 && (
        <details className="rj-disclosure">
          <summary>{plural(every.length, 'thing', 'things')} for any mod</summary>
          <div className="rj-body">
            <ol className="fc-game-tests">
              {every.map((t) => (
                <GameTestItem key={t.id} test={t} />
              ))}
            </ol>
          </div>
        </details>
      )}
    </section>
  );
}

/**
 * Troubleshooting. Under "an effect does nothing", the notes on each effect
 * this mod uses come first (from the method catalogue, so they match what is
 * written); the notes on every other effect are folded below them.
 */
const DebugView = memo(function DebugView({ used }: { used: ProjectAnalysis['health']['methodsUsed'] }) {
  const notes = effectNoopNotes();
  const usedIds = new Set(used.map((m) => m.id));
  const mine = notes.filter((n) => n.ids.some((id) => usedIds.has(id)));
  const others = notes.filter((n) => !n.ids.some((id) => usedIds.has(id)));
  const noteList = (list: typeof notes) => (
    <ul>
      {list.map((n) => (
        <li key={n.ids[0]}>
          <strong>{n.label}:</strong> {n.notes.join(' ')}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <section className="fc-entry">
        <h3>{LOGGING_HELP.heading}</h3>
        <p>{LOGGING_HELP.intro}</p>
        <ol>
          {LOGGING_HELP.steps.map((step, i) => (
            <li key={i}><Breakable text={step} /></li>
          ))}
        </ol>
        <p>The logs to read:</p>
        <ul>
          {LOGGING_HELP.keyLogs.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
        <details className="rj-disclosure">
          <summary>{LOGGING_HELP.proton.summary}</summary>
          <div className="rj-body">
            <p>{LOGGING_HELP.proton.text}</p>
          </div>
        </details>
      </section>
      {DEBUG_TOPICS.map((topic) => (
        <details key={topic.id} className="rj-disclosure">
          <summary>{topic.symptom}</summary>
          <div className="rj-body">
            <p>{topic.explanation}</p>
            <ul>
              {topic.checks.map((c, i) => (
                <li key={i}>
                  <strong>{c.cause}</strong> {c.fix}
                </li>
              ))}
            </ul>
            {topic.id === EFFECT_NOOP_TOPIC && (
              <>
                <h4>Notes on each effect</h4>
                {mine.length > 0 ? noteList(mine) : <p className="rj-empty rj-inline">This mod has no effects yet.</p>}
                {others.length > 0 && (
                  <details className="rj-disclosure">
                    <summary>{mine.length > 0 ? 'Effects this mod does not use' : 'Every effect'}</summary>
                    <div className="rj-body">{noteList(others)}</div>
                  </details>
                )}
              </>
            )}
          </div>
        </details>
      ))}
    </>
  );
});

/** The folder part of a generated file's path ('' for the mod's own folder). */
function folderOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

/** How long "Copied" shows on the Copy button */
const COPIED_FOR_MS = 2000;

/**
 * The Files view: a file picker grouped
 * by folder, a find box that marks the lines holding what you typed, and the
 * file itself with line numbers and a Copy button. The numbers cannot be
 * selected, so copying by hand takes only the code.
 */
function FileView({
  files,
  shownPath,
  onPick,
  codeId,
}: {
  files: GeneratedFile[];
  shownPath: string | null;
  onPick: (path: string) => void;
  codeId: string;
}) {
  const [find, setFind] = useState('');
  // The last copy and the file it was of: another file's button starts again from "Copy".
  const [copied, setCopied] = useState<{ path: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), COPIED_FOR_MS);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = copied && copied.path === shownPath ? (copied.ok ? 'copied' : 'failed') : 'idle';

  const active = files.find((f) => f.path === shownPath);
  const lines = active ? active.content.replace(/\n$/, '').split('\n') : [];
  // Punctuation alone (for example SQL comments) stays searchable.
  const term = foldSearch(find);
  const needle = term || plainSigns(find.trim());
  const hits = needle ? lines.flatMap((line, i) => ((term ? foldSearch(line) : plainSigns(line)).includes(needle) ? [i] : [])) : [];
  const hitSet = new Set(hits);
  const firstHit = hits[0];

  // Bring the first marked line into view as the search changes, inside the code box only.
  const codeRef = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (firstHit === undefined) return;
    codeRef.current?.querySelector('.fc-hit')?.scrollIntoView?.({ block: 'nearest' });
  }, [firstHit, needle, shownPath]);

  const folders: { folder: string; files: GeneratedFile[] }[] = [];
  for (const f of files) {
    const folder = folderOf(f.path);
    const group = folders.find((g) => g.folder === folder);
    if (group) group.files.push(f);
    else folders.push({ folder, files: [f] });
  }
  const option = (f: GeneratedFile) => ({
    value: f.path,
    label: f.path.slice(f.path.lastIndexOf('/') + 1),
  });

  const copyFile = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(active.content);
      setCopied({ path: active.path, ok: true });
    } catch {
      setCopied({ path: active.path, ok: false });
    }
  };

  return (
    <div className="fc-files">
      <Field label="File" hint="Exactly what export writes. Images, and the check values that let the game confirm each file, are added at export.">
        <Select value={shownPath ?? ''} onChange={onPick}
          options={folders.find(g => !g.folder)?.files.map(option) ?? []}
          groups={folders.filter(g => g.folder).map(g => ({ label: g.folder, options: g.files.map(option) }))} />
      </Field>
      <div className="fc-file-find">
        <input type="search" aria-label="Find in this file" placeholder="Find in this file" value={find} onChange={(e) => setFind(e.target.value)} />
        <span className={needle ? 'fc-muted' : 'rj-visually-hidden'} role="status">
          {needle && (hits.length === 0 ? WORDS.noMatch(needle) : plural(hits.length, 'line matches', 'lines match'))}
        </span>
        {/* Copy sits above the code, not in it: in a
            box that scrolls both ways the code ran under it and it scrolled away. */}
        {active && (
          <button
            type="button"
            className={copy === 'copied' ? 'rj-copy rj-btn rj-secondary rj-small rj-copied' : 'rj-copy rj-btn rj-secondary rj-small'}
            aria-live="polite"
            aria-label={copy === 'idle' ? `Copy ${active.path}` : undefined}
            onClick={() => void copyFile()}
          >
            {copy === 'copied' ? 'Copied' : copy === 'failed' ? 'Copy failed' : 'Copy'}
          </button>
        )}
      </div>
      {active && (
        <pre ref={codeRef} id={codeId} className="rj-code fc-file" tabIndex={0} aria-label={`Contents of ${active.path}`}>
          <div className="rj-lines">
            {lines.map((line, i) => (
              <Fragment key={i}>
                <span className="rj-n">{i + 1}</span>
                {/* An empty line keeps its height with a space. */}
                <span className={hitSet.has(i) ? 'fc-hit' : undefined}>{line || ' '}</span>
              </Fragment>
            ))}
          </div>
        </pre>
      )}
    </div>
  );
}
