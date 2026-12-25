/**
 * What an export says when it ends: what happened, the one next step, "Open folder" and "Dismiss". What that leaves
 * out (the warnings, what is still to do, where it went, the rest of the way into the game) is in its fold.
 */
import { useEffect, useRef, useState } from 'react';
import { anotherVersion, exportFolderNote, firstStepAfterExport, moreAfterExport, NOT_MODS_FOLDER } from '../../core/exportProfiles';
import { GAME_TESTS_FILE } from '../../core/gameTests';
import type { ExportReport } from '../../preload/api';
import { plural } from './analysis';
import { Path, TechnicalDetails } from './ui';

/** What an export found, told apart as Health tells it: warnings, and what is not filled in yet. */
function reportCounts(report: ExportReport) {
  return { warnings: report.warnings.filter((w) => !w.todo), todos: report.warnings.filter((w) => w.todo) };
}

/** The message's headline: how the export ended, and what is wrong. */
function exportHeadline(report: ExportReport): string {
  const { warnings, todos } = reportCounts(report);
  return `Export done${warnings.length > 0 ? `, with ${plural(warnings.length, 'warning', 'warnings')}` : ''}.${todos.length > 0 ? ` Still to do: ${plural(todos.length, 'thing', 'things')}.` : ''}${report.otherVersions?.length ? ` ${anotherVersion(report.otherVersions)}` : ''}`;
}

/** What a screen reader hears when an export ends. */
export function exportSpoken(report: ExportReport): string {
  return `${exportHeadline(report)}${report.notInMods ? ` ${NOT_MODS_FOLDER}` : ''}`;
}

export function ExportDone({ report, modName, onDismiss }: { report: ExportReport; modName: string; onDismiss: () => void }) {
  const [folderFailed, setFolderFailed] = useState(false);
  const { warnings, todos } = reportCounts(report);
  // A zip to share is what the export was made for: its folder shows, with the zip chosen in it.
  const shows = report.zipPath ?? report.modDir;
  const exported = { ...report, modName };
  const more = moreAfterExport(exported);
  const folderNote = exportFolderNote(report.profile, report.zipApart);
  return (
    <div className={`rj-toast ${warnings.length > 0 || report.notInMods || report.otherVersions?.length ? 'rj-warn' : 'rj-ok'} fc-toast`}>
      <p className="rj-words">
        <strong>{exportHeadline(report)}</strong> <span>{firstStepAfterExport(exported)}</span>
      </p>
      <span className="rj-error" role="status">
        {folderFailed && <>The folder could not be opened. Open it from your file manager: <Path at={shows} /></>}
      </span>
      <details className="rj-disclosure fc-toast-fold">
        <summary>Details</summary>
        <div className="rj-body" tabIndex={0} role="region" aria-label="Details of the export">
          {([
            [warnings, warnings.length === 1 ? 'The warning' : 'The warnings'],
            [todos, 'Still to do'],
          ] as const).map(([found, title]) => found.length > 0 && (
            <section key={title}>
              <h3>{title}</h3>
              <ul className="fc-plain-list">{found.map((w, i) => <li key={i}>{w.message}</li>)}</ul>
            </section>
          ))}
          <section>
            <h3>Where it went</h3>
            <p>
              {plural(report.fileCount, 'file', 'files')}
              {report.profile ? ` (${report.profile})` : ''} written to <Path at={report.modDir} />
              {report.zipPath && <> and <Path at={report.zipPath} /></>}.
            </p>
            {folderNote && <p>{folderNote}</p>}
          </section>
          <section>
            <h3>To play it</h3>
            {more && <p>{more}</p>}
            <p>Things to look for when you play are listed in {GAME_TESTS_FILE}, in the mod folder.</p>
          </section>
        </div>
      </details>
      <div className="rj-actions">
        <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => {
          setFolderFailed(false);
          window.fiveCam.showFolder(shows).catch(() => setFolderFailed(true));
        }}>
          Open folder
        </button>
        <button type="button" className="rj-btn rj-quiet rj-small" onClick={onDismiss}>Dismiss</button>
      </div>
    </div>
  );
}

/** Words for an export that failed with nothing said of why. */
const FAILED = 'The mod could not be written. Check that the chosen folder still exists and can be written to, then export again.';

export function ExportFailed({ hint, technical, onDismiss }: { hint: string | null; technical: string | null; onDismiss: () => void }) {
  return (
    <div className="rj-toast rj-bad fc-toast">
      <p className="rj-words">
        <strong>Export failed.</strong> <span>{hint ?? FAILED}</span>
      </p>
      {technical && <TechnicalDetails text={technical} />}
      <div className="rj-actions">
        <button type="button" className="rj-btn rj-quiet rj-small" onClick={onDismiss}>Dismiss</button>
      </div>
    </div>
  );
}

/** Room left between the control in use and the message, which rises the last 8 pixels as it comes. */
const CLEAR = 16;

/**
 * Keeps what the person is typing in out from under the message that floats over the end of the editor: when the
 * message comes or grows, when a control takes focus and at each key typed, the editor scrolls just far enough. The
 * control's top stays in sight, so a box taller than the room left is not pushed out above. `open`: a project is, so
 * the editor and its message place are on the page.
 */
export function useClearOfMessages(open: boolean) {
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = dock.current;
    const pane = at?.closest('main');
    if (!at || !pane) return;
    const clear = () => {
      const el = document.activeElement;
      const message = at.firstElementChild;
      if (!message || !el || el === pane || !pane.contains(el) || at.contains(el)) return;
      const box = el.getBoundingClientRect();
      const over = message.getBoundingClientRect();
      const under = box.bottom + CLEAR - over.top;
      if (under <= 0 || box.top >= over.bottom || box.right <= over.left || box.left >= over.right) return;
      // Stacked, the page scrolls and not the pane.
      const paneScrolls = getComputedStyle(pane).overflowY !== 'visible';
      const top = paneScrolls ? pane.getBoundingClientRect().top : 0;
      const by = Math.min(under, box.top - top - CLEAR);
      if (by > 0) (paneScrolls ? pane : window).scrollBy({ top: by });
    };
    // The browser scrolls to a control after it tells of the focus or the key.
    const soon = () => requestAnimationFrame(clear);
    pane.addEventListener('focusin', soon);
    pane.addEventListener('input', soon);
    // The browser's own scrolling to a control stops above the message too.
    const measure = () => {
      (getComputedStyle(pane).overflowY !== 'visible' ? pane : document.documentElement).style.scrollPaddingBottom = at.firstElementChild ? `${at.offsetHeight}px` : '';
      clear();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(at);
    return () => {
      pane.removeEventListener('focusin', soon);
      pane.removeEventListener('input', soon);
      observer?.disconnect();
      pane.style.scrollPaddingBottom = document.documentElement.style.scrollPaddingBottom = '';
    };
  }, [open]);
  return dock;
}
