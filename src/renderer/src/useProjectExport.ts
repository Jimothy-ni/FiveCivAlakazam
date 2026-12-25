import { useEffect, useRef, useState } from 'react';
import { trackExport, type Untold } from './exportsInFlight';
import { releaseHeldRows } from './heldRows';
import { changedOnDiskNotice } from './useProjectAutosave';
import type { ExportConflictInfo, ExportReport } from '../../preload/api';
import { useAppState } from './state';
import { getExportProfile } from '../../core/exportProfiles';
import { failureWords, NOT_EXPORTED } from '../../core/failureWords';
import { quotedName } from '../../core/format';

export interface ProjectExport {
  exporting: boolean;
  report: ExportReport | null;
  /** The failure as it was reported, or null. */
  exportError: string | null;
  /** Its words for a person, shown in place of the general ones; null when it has none. */
  exportHint: string | null;
  /** The system's own words of it, shown folded away; null when there are none. */
  exportTechnical: string | null;
  /** Something in the way of the last export that needs the user's choice, or null. */
  conflict: { profileId: string; info: ExportConflictInfo['conflict'] } | null;
  /** The user's answer: true moves what is in the way to the bin and exports again; false leaves everything. */
  resolveConflict: (replace: boolean) => Promise<void>;
  /** Run an export with the given profile, capturing the report or error. */
  runExport: (profileId: string) => Promise<void>;
  clearReport: () => void;
  clearError: () => void;
}

/**
 * What an export's failure says in the open: the words written for a person (failureWords.ts), whatever they are. A bare
 * system error about a held file is a locked folder, and one about a permission a folder it may not write to: each has its cure; null for any other bare system error.
 */
export function exportHintFor(message: string): string | null {
  const { said } = failureWords(message);
  if (said !== null) return said;
  if (/\b(EROFS|EACCES)\b/.test(message)) {
    return '5CAM is not allowed to write to the folder the mod goes in. Check that it is not read-only and that your account may change it, or export to another folder, then export again.';
  }
  return /\b(EBUSY|EPERM)\b/.test(message)
    ? 'The mod folder is locked or in use. Close Civilization V, and any window or program showing that folder, then export again.'
    : null;
}

/**
 * Owns the export action and its transient report/error toasts. Both belong to
 * the project they were made for: they are cleared when another project is
 * opened (or this one closed), and an export that finishes after that is
 * ignored, so one project's identities, report or error never reach another.
 */
export function useProjectExport(): ProjectExport {
  const { state, dispatch } = useAppState();
  const [exporting, setExporting] = useState(false);
  const [report, setReport] = useState<ExportReport | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ProjectExport['conflict']>(null);
  const session = useRef(state.session);
  session.current = state.session;
  // The newest state, not this render's: a shortcut may run right after the value being typed was taken.
  const latest = useRef(state);
  latest.current = state;
  /** Resolved after the next render is committed: an export's result is in the project a save then reads. */
  const committed = useRef<(() => void)[]>([]);
  useEffect(() => {
    const waiting = committed.current.splice(0);
    for (const resolve of waiting) resolve();
  });
  // Going away settles whatever still waits for a render, so closing never waits on a window that is gone.
  useEffect(() => {
    const pending = committed.current;
    return () => {
      for (const resolve of pending.splice(0)) resolve();
    };
  }, []);

  // Another project (or none): the last one's toasts go with it.
  useEffect(() => {
    setReport(null);
    setExportError(null);
    setExporting(false);
    setConflict(null);
  }, [state.session]);

  const exportWith = (profileId: string, choice?: { replace?: string }): Promise<void> => {
    const { session: started, projectDir, project } = latest.current;
    const current = () => session.current === started;
    if (!projectDir || !project) return Promise.resolve();
    // A row still being filled in stops waiting: if it blocks the export, its problem shows now.
    releaseHeldRows();
    setExporting(true);
    setReport(null);
    setExportError(null);
    setConflict(null);
    /** Settles once this export's identities are in the rendered project (closing waits for that, not the caller). */
    let rendered: Promise<void> | null = null;
    /** What closing meanwhile must say: the message here goes with the page. */
    let failed: Untold | undefined;
    const run = (async () => {
      try {
        const result = await window.fiveCam.exportMod(projectDir, project, profileId, ...(choice ? [choice] : []));
        if (!result || !current()) return;
        if ('conflict' in result) {
          setConflict({ profileId, info: result.conflict });
          failed = { words: `${NOT_EXPORTED} Something is in the way, and 5CAM asks what to do with it.`, asked: true, exported: true };
          return;
        }
        // The export froze the project's database identities: keep them (the
        // reducer saves them at once), so the Types this export wrote are on disk.
        rendered = new Promise<void>((resolve) => committed.current.push(resolve));
        if (result.project) dispatch({ type: 'adoptFrozenIds', exported: result.project, session: started });
        if (result.keptAside) dispatch({ type: 'showNotice', session: started, text: changedOnDiskNotice(result.keptAside) });
        // The toast names the profile as the export menu does, whatever the report calls it.
        setReport({ ...result, profile: getExportProfile(profileId).label });
      } catch (err) {
        if (!current()) return;
        const message = err instanceof Error ? err.message : String(err);
        setExportError(message);
        failed = { words: `${NOT_EXPORTED} ${exportHintFor(message) ?? 'Export it again to see why.'}`, exported: true };
      } finally {
        if (current()) setExporting(false);
      }
    })();
    // Closing waits for it, and for its identities to be rendered.
    trackExport(run.then(async () => {
      await rendered;
      return failed;
    }));
    return run;
  };

  return {
    exporting,
    report,
    exportError,
    exportHint: exportError ? exportHintFor(exportError) : null,
    exportTechnical: exportError ? failureWords(exportError).technical : null,
    conflict,
    resolveConflict: async (replace) => {
      const asked = conflict;
      setConflict(null);
      if (replace && asked) await exportWith(asked.profileId, { replace: asked.info.fingerprint });
    },
    runExport: (profileId) => exportWith(profileId),
    clearReport: () => setReport(null),
    clearError: () => setExportError(null),
  };
}

/** The button that puts what is in the way in the bin; the question names it. */
const MOVE_AND_EXPORT = 'Move to the bin and export';

/** The question asked when something is in the way of an export, in plain words. */
export function conflictQuestion(info: ExportConflictInfo['conflict']): { title: string; message: string; confirmLabel: string } {
  const lines = info.items.map((item) => {
    // The whole place: the zip can go to another folder than the mod, such as the Desktop.
    const cut = Math.max(item.path.lastIndexOf('/'), item.path.lastIndexOf('\\'));
    const name = item.path.slice(cut + 1);
    const place = `“${name}” in “${item.path.slice(0, cut) || item.path.slice(0, cut + 1)}”`;
    const what = { folder: 'folder', zip: 'zip file', file: 'file' }[item.is ?? (name.toLowerCase().endsWith('.zip') ? 'zip' : 'folder')];
    if (item.kind === 'otherProject') {
      return `The ${what} ${place} holds the mod ${quotedName(item.otherName ?? '')}, made with 5CAM from another project whose name gives the same folder name.`;
    }
    if (item.kind === 'otherCopy') {
      return `The ${what} ${place} was exported from another copy of this project, in “${item.otherFolder}”. Both copies are the same mod to the game, which can use only one of them.`;
    }
    if (item.kind === 'edited') {
      const files = item.changed?.length ? ` (${item.changed.join(', ')})` : '';
      return `The ${what} ${place} is this mod’s earlier export, but files in it were added or changed since${files}.`;
    }
    return `The ${what} ${place} is already there, and 5CAM did not make it: it may be another mod, or ${what === 'folder' ? 'files' : 'a file'} of your own.`;
  });
  const otherProject = info.items.some((i) => i.kind === 'otherProject');
  return {
    title: 'Something is in the way of the export',
    message:
      `${lines.join(' ')} Nothing has been changed yet. Choose “${MOVE_AND_EXPORT}” to put ${info.items.length === 1 ? 'it' : 'them'} in the Recycle Bin (the Trash on Linux) first, where you can get ${info.items.length === 1 ? 'it' : 'them'} back. Or choose Cancel and move or rename ${info.items.length === 1 ? 'it' : 'them'} yourself` +
      (otherProject ? ', or give this mod another name in Mod properties.' : '.'),
    confirmLabel: MOVE_AND_EXPORT,
  };
}
