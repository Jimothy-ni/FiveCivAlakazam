import { seemsBlank } from '../../core/exportNames';
import { flushSync } from 'react-dom';
import { trackFile } from './exportsInFlight';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { failureWords, type FailureWords } from '../../core/failureWords';
import { readableText } from '../../core/gameText';
import { blockedVersions, compareInspections, oneLine, type InspectedMod } from '../../core/inspect';
import { otherModName } from '../../core/otherMods';
import { packageByGuid } from '../../core/schema/packages';
import type { OpenedProject } from '../../preload/api';
import './start.css';
import { ADD_TO_MOD, START_FROM_EXAMPLE } from './addChoices';
import { ExampleCards } from './ExampleCards';
import { saveExamplePictures } from './examplePictures';
import { cannotCreate, ExampleDialog, NoNameYet, ProjectFolderLine, useProjectFolder, type ProjectFolder } from './NewProject';
import { asLoaded, useAppState } from './state';
import { ArrowWords, Path, TechnicalDetails } from './ui';
import { focusEditorHeading } from './analysis';
import { YourProjects } from './YourProjects';
import { exampleParts } from '../../core/examples';
// The one place the version is written (package.json); shown so two copies of the app can be told apart.
import { version as APP_VERSION } from '../../../package.json';
import { Terms, TipsLine } from './terms';
import { ThemeChoice } from './ThemeChoice';

/** A pack the app has no name for; said last. */
const NOT_KNOWN = 'one 5CAM does not know';

/** A mod's own text as a reader of the game sees it: its codes as line breaks and words. */
function ModText({ text }: { text: string }) {
  return <span style={{ whiteSpace: 'pre-line' }}>{readableText(text)}</span>;
}

/**
 * What is in a mod the user picked, read only: what it is, what 5CAM can do with what is in it, what looks wrong, and,
 * folded away for modders, the description file's own entries.
 */
function InspectReport({ file, inspection, heading, onClose }: InspectedMod & { heading: string; onClose: () => void }) {
  const { actions = [], entrySources = [], files = [], warnings = [] } = inspection;
  const warningTargets = new Map<number, number>();
  entrySources.forEach((entry, index) => {
    if (entry.warningIndex !== undefined) warningTargets.set(entry.warningIndex, index);
  });
  function showEntry(id: string) {
    const target = document.getElementById(id);
    const disclosure = target?.closest('details');
    if (disclosure) disclosure.open = true;
    target?.focus();
  }
  return (
    <section className="rj-card fc-inspect" aria-labelledby={heading} style={{ overflowWrap: 'anywhere' }}>
      <div className="fc-card-head">
        <h2 id={heading} tabIndex={-1}>{inspection.name ? <ModText text={inspection.name} /> : 'Unnamed mod'}</h2>
        <button type="button" className="rj-btn rj-quiet rj-small" onClick={onClose}>
          Close
        </button>
      </div>
      <dl className="rj-kv">
        <dt>File</dt>
        <dd>
          <Path at={file} />
        </dd>
        <dt>Made by</dt>
        <dd>{inspection.authors ? <ModText text={inspection.authors} /> : <span className="rj-blank">Not given</span>}</dd>
        <dt>Version</dt>
        <dd>{inspection.version !== null ? <code>{inspection.version}</code> : <span className="rj-blank">Not given</span>}</dd>
        <dt>Number of files</dt>
        <dd>{files.length}</dd>
        {inspection.description && <>
          <dt>Its maker says</dt>
          <dd><ModText text={inspection.description} /></dd>
        </>}
        {inspection.dlcDependencies.length > 0 && (
          <>
            <dt>Expansions and packs it needs</dt>
            <dd>{[...new Set(inspection.dlcDependencies.map((id) => packageByGuid(id)?.name ?? NOT_KNOWN))].sort((a, b) => Number(a === NOT_KNOWN) - Number(b === NOT_KNOWN)).join(', ')}</dd>
          </>
        )}
        {inspection.modDependencies.length > 0 && (
          <>
            <dt>Other mods it needs</dt>
            <dd>{inspection.modDependencies.map((m) => otherModName({ title: oneLine(m.title ?? '') })).join(', ')}</dd>
          </>
        )}
        {inspection.modReferences.length > 0 && (
          <>
            <dt>Other mods it loads after, if they are installed</dt>
            <dd>{inspection.modReferences.map((m) => otherModName({ title: oneLine(m.title ?? '') })).join(', ')}</dd>
          </>
        )}
        {inspection.modBlocks.length > 0 && (
          <>
            <dt>Other mods it cannot be used with</dt>
            <dd>{inspection.modBlocks.map((m) => otherModName({ title: oneLine(m.title ?? '') }) + blockedVersions(m)).join(', ')}</dd>
          </>
        )}
      </dl>
      {inspection.notes.length > 0 && <>
        <h3>What is in it</h3>
        <ul className="fc-notes">
          {inspection.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      </>}
      {warnings.length > 0 && <><h3>What to look out for</h3><ul className="fc-notes">{warnings.map((warning, i) => {
        const index = warningTargets.get(i);
        const id = `${heading}-entry-${index}`;
        return <li key={i}>{warning} {index !== undefined && (
          <button type="button" className="rj-btn rj-quiet rj-small" aria-controls={id} onClick={() => showEntry(id)}>
            Show line {entrySources[index]!.line} of its description file
          </button>
        )}</li>;
      })}</ul></>}
      {actions.length > 0 && <details className="rj-disclosure">
        <summary>For modders: what it tells the game to do, in order ({actions.length})</summary>
        <ol className="rj-body">{actions.map((a, i) => (
          <li key={i}><ArrowWords text={`${a.event} → ${a.type}`} heard="then" /> <code>{a.target}</code></li>
        ))}</ol>
      </details>}
      {entrySources.length > 0 && <details className="rj-disclosure">
        <summary>For modders: what the game starts or lists ({entrySources.length})</summary>
        <ul className="rj-body">{entrySources.map((entry, i) => (
          <li key={i} id={`${heading}-entry-${i}`} tabIndex={-1}>
            Line {entry.line}{'\u00a0· '}<code style={{ whiteSpace: 'pre-wrap' }}>{entry.declaration}</code>
          </li>
        ))}</ul>
      </details>}
      {files.length > 0 && <details className="rj-disclosure">
        <summary>For modders: every file and what it is for ({files.length})</summary>
        <ul className="rj-body">{files.map((item, i) => (
          <li key={i}>
            <Path at={item.path} />: {item.roles.join('\u00a0· ')}{'\u00a0· '}Can be found by its name alone (import): {item.importIntoVFS === null ? 'not said' : item.importIntoVFS ? 'yes' : 'no'}
            {item.md5 && <>{'\u00a0· '}MD5 <code>{item.md5}</code></>}
          </li>
        ))}</ul>
      </details>}
      {inspection.id && <p className="fc-note"><Terms>Its id, for modders: <code>{inspection.id}</code></Terms></p>}
      <p className="fc-note"><Terms>5CAM only read this mod: nothing was run, added or changed. It looks at the start of each script and data file, so it can miss things, and it cannot tell whether the mod works in the game.</Terms></p>
    </section>
  );
}

/**
 * The start page, shown while no project is open. `notice` reports a failed
 * startup open; `onCreated` is told when a new, empty project opens (App then
 * shows the "What do you want to make?" panel).
 */
export function Welcome({ notice, onCreated, startupError }: { startupError?: string; notice?: ReactNode; onCreated?: () => void }) {
  const { state, dispatch } = useAppState();
  const title = useRef<HTMLHeadingElement>(null);
  // Back here after "Close project" (a project was open this run): the button
  // pressed has gone, so focus goes to the page's heading, not the document body.
  const cameBack = useRef(state.session > 0);
  useEffect(() => {
    if (cameBack.current) title.current?.focus();
  }, []);
  const [name, setName] = useState('My first mod');
  const [authors, setAuthors] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<({ what: string } & FailureWords) | null>(null);
  const folder = useProjectFolder(name);
  /** The example a project is being made from: its name and folder are asked in a dialog. */
  const [example, setExample] = useState<{ slug: string; title: string; name: string } | null>(null);
  // It can fail far from where it is said (the examples, below the projects): go to what is said.
  const failed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!error || !failed.current) return;
    failed.current?.focus({ preventScroll: true });
    failed.current?.scrollIntoView?.({ block: 'center' });
  }, [error]);
  const authorsName = useId();
  const authorsHint = useId();
  const nameLabel = useId();
  const nameNote = useId();
  const [inspected, setInspected] = useState<InspectedMod[]>([]);
  const conflicts = compareInspections(inspected);
  // The report of the mod just chosen opens under all else on the page: go to it.
  const [report, setReport] = useState<object | null>(null);
  useEffect(() => {
    if (!report) return;
    const heading = document.getElementById('inspect-name');
    heading?.focus({ preventScroll: true });
    heading?.closest('section')?.scrollIntoView?.({ block: 'start' });
  }, [report]);

  const attempt = async (what: string, fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError({ what, ...failureWords(err) });
    } finally {
      setBusy(false);
    }
  };
  const open = (what: string, fn: () => Promise<OpenedProject | null>) =>
    attempt(what, async () => {
      const result = await fn();
      if (result) {
        dispatch(asLoaded(result));
        // The button pressed goes with the Welcome page: land on the opened project's first editor.
        focusEditorHeading();
      }
    });

  /** Makes a project in the folder shown. When it is refused, the folder is worked out again: another may be free now. */
  const create = async (called: string, into: ProjectFolder, toFill = false): Promise<OpenedProject | null> => {
    const place = await into.current();
    if (!place) return null;
    try {
      return await window.fiveCam.createProject(called, authors.trim() || 'Anonymous', place.folder, toFill, into.wishes);
    } catch (err) {
      await into.again();
      throw err;
    }
  };

  // A new project that then holds the example's parts. They are added as an edit, so the autosave writes them into the
  // new project file.
  const fromExample = (slug: string, called: string, into: ProjectFolder) =>
    attempt('The project could not be created.', async () => {
      const parts = exampleParts(slug);
      if (!parts) return;
      const created = await create(called, into, true);
      if (!created) return;
      setExample(null);
      let saved: Awaited<ReturnType<typeof saveExamplePictures>>;
      try {
        saved = await saveExamplePictures(created.projectDir, slug, parts);
      } catch (err) {
        const words = failureWords(err);
        // The folder holds a project by now: it opens, empty, and says what is missing.
        flushSync(() => dispatch({ type: 'loadProject', projectDir: created.projectDir, project: created.project, unwritten: true, then: (session) => ({ type: 'showNotice', session, text: `The new project was made, but the example’s pictures could not be saved in it, so it is empty. To add it, choose “${ADD_TO_MOD}”, then “${START_FROM_EXAMPLE}”.${words.said ? ` ${words.said}` : ''}`, ...(words.technical ? { details: words.technical } : {}) }) }));
        focusEditorHeading();
        return;
      }
      // Drawn at once: closing waits for this, and saves what it finds here.
      flushSync(() => dispatch({ type: 'loadProject', projectDir: created.projectDir, project: created.project, unwritten: true, then: (session) => ({ type: 'addExample', parts, saved, session, own: true }) }));
      focusEditorHeading();
    });

  return (
    <main className="rj-page fc-welcome" id="main">
      <h1 id="welcome-title" ref={title} tabIndex={-1}>
        FiveCivAlakazam
      </h1>
      <p className="fc-intro">
        <Terms>Make your own Civilization V mods by filling in forms: new civilizations, units, buildings, technologies, eras,
        policies, beliefs and more, or changes to what is already in the game. No programming needed.</Terms>
      </p>
      <div role="status" className="rj-visually-hidden">
        {error ? `${error.what}${error.said ? ` ${error.said}` : ''}` : startupError}
      </div>
      {notice}
      {error && !example && (
        <div className="rj-notice rj-bad" ref={failed} tabIndex={-1}>
          <div className="rj-words">
            <strong>{error.what}</strong>{error.said && ` ${error.said}`}
          </div>
          {error.technical && <TechnicalDetails text={error.technical} />}
          <div className="rj-actions">
            <button type="button" className="rj-btn rj-quiet rj-small" onClick={() => { title.current?.focus(); setError(null); }}>
              Dismiss
            </button>
          </div>
        </div>
      )}
      <div className="fc-welcome-top">
        <section className="rj-card" aria-labelledby="new-project">
          <div className="fc-card-head"><h2 id="new-project">New project</h2></div>
          <form
            className="rj-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && !cannotCreate(name, folder))
                void open('The project could not be created.', async () => {
                  const created = await create(name.trim(), folder);
                  if (created) onCreated?.();
                  return created;
                });
            }}
          >
            <div className="rj-form-grid fc-new-names">
              <label className="rj-field">
                <span className="rj-name" id={nameLabel}>Mod name</span>
                {/* The suggested name is selected on focus, so typing replaces it instead of adding to it. */}
                <input value={name} aria-labelledby={nameLabel} aria-describedby={seemsBlank(name) ? nameNote : undefined} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setName(e.target.value)} />
                <NoNameYet name={name} id={nameNote} />
              </label>
              <label className="rj-field">
                <span className="rj-name" id={authorsName}>
                  Your name <span className="rj-optional">(optional)</span>
                </span>
                {/* Named by the label alone and described by the note, which would otherwise join its name. */}
                <input aria-labelledby={authorsName} aria-describedby={authorsHint} value={authors} onChange={(e) => setAuthors(e.target.value)} />
                <span className="rj-note" id={authorsHint}>
                  <Terms>Shown as the mod’s author. Left empty, the mod says Anonymous.</Terms>
                </span>
              </label>
            </div>
            <ProjectFolderLine folder={folder} busy={busy} attempt={attempt} />
            <div>
              <button type="submit" className="rj-btn" disabled={busy || cannotCreate(name, folder)}>
                Create project
              </button>
            </div>
          </form>
        </section>
        <YourProjects busy={busy} open={open} />
      </div>
      {/* Under the first cards, so the box for a name comes first by keyboard. */}
      <TipsLine />
      <section className="rj-card" aria-labelledby="example-project">
        <h2 id="example-project">{START_FROM_EXAMPLE}</h2>
        <ExampleCards button="Make a project from it" disabled={busy} onPick={(ex) => { setError(null); setExample({ slug: ex.slug, title: ex.title, name: exampleParts(ex.slug)!.name }); }} />
      </section>
      {example && (
        <ExampleDialog
          title={`Make a project from ${example.title}`}
          suggested={example.name}
          busy={busy}
          failure={error}
          attempt={attempt}
          onCreate={(called, into) => trackFile(fromExample(example.slug, called, into))}
          onCancel={() => {
            setExample(null);
            setError(null);
            // Another place may have been chosen in it.
            void folder.again();
          }}
        />
      )}
      <p className="fc-note">
        <Terms>5CAM is a fan project, made for fun. What it says about the game comes from reading the game’s data and code. Most of
        what it can make has not been tried in the real game yet, so some of it may not work the way the forms say.</Terms>
      </p>
      <div className="fc-welcome-foot">
        <ThemeChoice />
        <p className="fc-note">Version {APP_VERSION.replace('-', '.')}</p>
      </div>
      <details className="rj-disclosure">
        <summary id="inspect-mod">Look inside a mod you downloaded</summary>
        <div className="rj-body">
          <p className="fc-muted">
            <Terms>See what is in a mod and what looks wrong with it. Choose its description file: it ends in .modinfo and lies in the
            mod’s own folder. Choose another mod’s as well to see whether the two may clash; close a report to leave that mod out.</Terms>
          </p>
          <div>
            <button
              type="button"
              className="rj-btn rj-secondary"
              disabled={busy}
              onClick={() =>
                void attempt('The mod could not be read.', async () => {
                  const result = await window.fiveCam.inspectMod?.(true);
                  if (!result) return;
                  setInspected(previous => [result, ...previous.filter(mod => mod.file !== result.file)]);
                  setReport(result);
                })
              }
            >
              Choose the mod’s file…
            </button>
          </div>
        </div>
      </details>
      {inspected.length > 1 && <section className="rj-card fc-inspect" aria-label="Compare mods" style={{ overflowWrap: 'anywhere' }}>
        <h2>Comparing {inspected.length} mods</h2>
        {conflicts.length > 0
          ? <ul className="fc-notes">{conflicts.map((warning, i) => <li key={i}>{warning}</li>)}</ul>
          : <p>5CAM found nothing that makes them clash: they are not copies of one mod, no two replace the game’s program file, and none has a different file under the same name as another. They may still not work together, so try them in the game.</p>}
      </section>}
      {inspected.map((mod, i) => <InspectReport key={mod.file} {...mod} heading={i ? `inspect-name-${i}` : 'inspect-name'}
        onClose={() => {
          document.getElementById('inspect-mod')?.focus();
          setInspected(previous => previous.filter(item => item.file !== mod.file));
        }} />)}
    </main>
  );
}
