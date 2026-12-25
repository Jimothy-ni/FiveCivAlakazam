/**
 * What stands in the place of a part of the window that could not be drawn. Without it an error while drawing empties the
 * whole window, without a word. One is round the open editor or page and one round the preview, so the side list stays and
 * something else can be opened; one is round the whole app (App.tsx), inside the autosave: what was typed is still
 * saved, and the window still closes. When the page's own process stops, the main process says so (main/pageStopped.ts).
 */

import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { failureWords } from '../../core/failureWords';
import { KEPT_OPEN, NOT_SAVED, ONLY_HERE, OPEN_AGAIN, SAVED_AS_LAST, START_AGAIN, TO_START_PAGE, WINDOW_STOPPED } from '../../core/stoppedWords';
import { CloseUnsavedQuestion } from './ProjectControls';
import { useAppState } from './state';
import { TechnicalDetails } from './ui';

type Part = 'window' | 'page' | 'preview';

/** Saves what is not saved yet and opens the project afresh from its file; throws what stopped it. */
export type Reopen = () => Promise<void>;

interface Props {
  part: Part;
  /** What is drawn there: another one is tried afresh. */
  at: string | number;
  reopen: Reopen;
  children: ReactNode;
}
interface State {
  at: string | number;
  stopped: { error: unknown } | null;
}

export class StoppedBoundary extends Component<Props, State> {
  override state: State = { at: this.props.at, stopped: null };
  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { stopped: { error } };
  }
  static getDerivedStateFromProps(props: Props, state: State): State | null {
    return props.at === state.at ? null : { at: props.at, stopped: null };
  }
  override render() {
    const { stopped } = this.state;
    if (!stopped) return this.props.children;
    return <Stopped part={this.props.part} error={stopped.error} reopen={this.props.reopen} again={() => this.setState({ stopped: null })} />;
  }
}

const SAID: Record<Part, { title: string; next: string }> = {
  window: { title: WINDOW_STOPPED, next: 'Open it again to go on from there.' },
  page: { title: 'This page stopped working.', next: 'Choose something else in the side list, or open the project again to go on from there.' },
  preview: { title: 'The preview stopped working.', next: 'You can go on without it: it is tried again after your next change.' },
};

/** The error as its own words, with where it was thrown. */
const technical = (error: unknown): string => (error instanceof Error ? (error.stack ?? String(error)) : String(error)).slice(0, 2000);

/** Why the last save failed, with what that means for the changes, which most of its words say already (projectFiles.ts). */
const withKept = (why: string) => (why.includes(KEPT_OPEN) ? why : `${why} ${KEPT_OPEN}`);

function Stopped({ part, error, reopen, again }: { part: Part; error: unknown; reopen: Reopen; again: () => void }) {
  const { state, dispatch } = useAppState();
  const heading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [notOpened, setNotOpened] = useState<unknown>(null);
  // The box that had the focus went with the part; focus elsewhere (the side list, the editor beside the preview) stays.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
  }, []);
  const { title, next } = SAID[part];
  const Heading = part === 'preview' ? 'h2' : 'h1';
  const open = state.project !== null;
  const why = notOpened ? failureWords(notOpened) : null;
  const openAgain = async () => {
    setBusy(true);
    setNotOpened(null);
    try {
      await reopen();
    } catch (err) {
      setNotOpened(err);
      setBusy(false);
    }
  };
  const words = (
    <div className="rj-notice rj-bad fc-stopped">
      <div className="rj-words" role="alert">
        <Heading {...(part === 'preview' ? {} : { id: 'editor-heading' })} tabIndex={-1} ref={heading}>{title}</Heading>
        <p>{!open ? 'Start again to go on.' : state.saveError === null ? `${SAVED_AS_LAST} ${next}` : `${withKept(failureWords(state.saveError).said ?? NOT_SAVED)} ${ONLY_HERE}`}</p>
      </div>
      <div className="rj-actions">
        {open ? (
          <>
            <button type="button" className="rj-btn rj-secondary rj-small" disabled={busy} onClick={() => void openAgain()}>{OPEN_AGAIN}</button>
            <button type="button" className="rj-btn rj-quiet rj-small" disabled={state.closing} onClick={() => dispatch({ type: 'requestClose' })}>{TO_START_PAGE}</button>
          </>
        // An edit that failed is kept in the state (state.tsx) and would stop it again: closing leaves none.
        ) : <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => (state.failed ? dispatch({ type: 'closeProject' }) : again())}>{START_AGAIN}</button>}
      </div>
      <span className="rj-error" role="status">{why && `The project could not be opened again. ${why.said ?? 'Go to the start page and open it from there.'}`}</span>
      <TechnicalDetails text={why?.technical ? `${why.technical}\n${technical(error)}` : technical(error)} />
    </div>
  );
  return part === 'window' ? (
    <div className="rj-root rj-forms fc-app">
      <main id="main" className="rj-page" tabIndex={-1}>{words}</main>
      <CloseUnsavedQuestion />
    </div>
  ) : words;
}
