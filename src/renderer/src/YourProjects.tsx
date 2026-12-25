/** The start page's projects: "Open project folder…", and those opened recently, newest first. */
import { useEffect, useRef, useState } from 'react';
import type { OpenedProject, RecentProjectInfo } from '../../preload/api';
import { useListSearch } from './listSearch';
import { Terms } from './terms';
import { Path } from './ui';

/** How many show before "Show all": with them, everything on the start page fits the smallest window. */
const FIRST_PROJECTS = 3;

export function YourProjects({
  busy,
  open,
}: {
  busy: boolean;
  /** The start page's own open action (busy state and error notice). */
  open: (what: string, fn: () => Promise<OpenedProject | null>) => Promise<void>;
}) {
  const [recent, setRecent] = useState<RecentProjectInfo[]>([]);
  const [all, setAll] = useState(false);
  const { shown, search, input, active } = useListSearch(recent, 'Search your projects', p => `${p.name} ${p.dir}`);
  const rows = all || active ? shown : shown.slice(0, FIRST_PROJECTS);
  const list = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The row to focus next (its index) and in it the button, or -1 for the search or the heading. */
  const [focusNext, setFocusNext] = useState<{ row: number; button: string } | null>(null);
  useEffect(() => {
    if (focusNext === null) return;
    setFocusNext(null);
    const row = focusNext.row >= 0 ? list.current?.children[focusNext.row] : undefined;
    const target = row?.querySelector<HTMLButtonElement>(focusNext.button);
    (target ?? input.current ?? heading.current ?? document.getElementById('welcome-title'))?.focus();
  }, [focusNext, input]);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => window.fiveCam.recentProjects())
      .then((found) => {
        if (!cancelled && Array.isArray(found)) setRecent(found);
      })
      .catch(() => undefined); // no list is not worth a message
    return () => {
      cancelled = true;
    };
  }, []);
  const forget = (dir: string) => {
    const i = rows.findIndex((p) => p.dir === dir);
    // The next row (now at the same index), else the one before, else the search or the heading. The same button keeps
    // the focus, even on a project that can be opened.
    const left = (all || active ? shown.length : Math.min(shown.length, FIRST_PROJECTS + 1)) - 1;
    setFocusNext({ row: left === 0 ? -1 : Math.min(i, left - 1), button: '[data-forget]' });
    setRecent((list) => list.filter((p) => p.dir !== dir));
    void window.fiveCam.forgetRecentProject(dir).catch(() => undefined);
  };
  return (
    <section className="rj-card fc-recent" aria-labelledby="your-projects">
      <div className="fc-card-head">
        <h2 id="your-projects" ref={heading} tabIndex={-1}>Your projects</h2>
        <button type="button" className="rj-btn rj-secondary" disabled={busy} onClick={() => void open('The project could not be opened.', () => window.fiveCam.openProject())}>
          Open project folder…
        </button>
      </div>
      {recent.length === 0 && !search && (
        <p className="rj-empty rj-inline">The projects you make or open are listed here. One made elsewhere is a folder holding a file named project.5cam.json: open that folder.</p>
      )}
      {(all || active) && search}
      {rows.length > 0 && (
        <ul className="fc-recent-list" ref={list}>
          {rows.map((p) => (
            <li key={p.dir} className="fc-recent-item">
              <span className="fc-recent-name">
                <strong>{p.name || 'Unnamed mod'}</strong> <Path className="fc-muted" at={p.dir} />
              </span>
              {!p.available && <span className="rj-badge rj-warn">Not found</span>}
              <span className="fc-recent-actions">
                <button
                  type="button"
                  className="rj-btn rj-secondary rj-small"
                  data-open=""
                  aria-label={`Open ${p.name || p.dir}`}
                  disabled={busy || !p.available}
                  onClick={() => void open('The project could not be opened.', () => window.fiveCam.openRecentProject(p.dir))}
                >
                  Open
                </button>
                <button type="button" className="rj-btn rj-secondary rj-small" data-forget="" aria-label={`Remove from list: ${p.name || p.dir}`} disabled={busy} onClick={() => forget(p.dir)}>
                  Remove from list
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {recent.length > 0 && (
        <div className="fc-recent-foot">
          {!all && !active && recent.length > FIRST_PROJECTS && (
            <button type="button" className="rj-btn rj-quiet rj-small" onClick={() => {
              setAll(true);
              setFocusNext({ row: FIRST_PROJECTS, button: 'button:not(:disabled)' });
            }}>
              Show all {recent.length}
            </button>
          )}
          <span className="fc-note"><Terms>A project removed from this list keeps its files.</Terms></span>
        </div>
      )}
    </section>
  );
}
