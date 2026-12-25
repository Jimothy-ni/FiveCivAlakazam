/**
 * Rows just added that the user has not left yet ("<table>#<index>"). A new row
 * starts with its key columns empty, which validation reports at once; every
 * problem count (the editor's list, its tab badges, the side list's badges, the
 * export button) holds those reports back until focus leaves the row, so
 * an add button neither announces errors the user has had no chance to avoid nor
 * greys out Export (the hold covers every
 * list, or a new AI priorities row would show "1 error" in the side
 * list and turn Export off).
 *
 * Its own module, so the shared analysis (analysis.tsx) can read it without
 * importing the editors' widgets, which import the analysis.
 */

import { useSyncExternalStore } from 'react';
import { ROW_KEY_MISSING, type ValidationIssue } from '../../core/types';

export const heldRows = new Set<string>();
const heldListeners = new Set<() => void>();
let heldVersion = 0;
export function setHeld(key: string, on: boolean): void {
  if (heldRows.has(key) === on) return;
  if (on) heldRows.add(key);
  else heldRows.delete(key);
  heldVersion++;
  for (const l of heldListeners) l();
}

/** Let go of every held row (an export is asked for: its problems must show). */
export function releaseHeldRows(): void {
  for (const k of [...heldRows]) setHeld(k, false);
}

/** The tables with a new row the user is still filling in; re-renders the caller when that changes. */
export function useHeldTables(): ReadonlySet<string> {
  useSyncExternalStore(
    (l) => {
      heldListeners.add(l);
      return () => heldListeners.delete(l);
    },
    () => heldVersion
  );
  return new Set([...heldRows].map((k) => k.slice(0, k.lastIndexOf('#'))));
}

/** Whether a problem's field is in a held table: the table itself, or a part of it (a leader's line, `<table>.<situation>.<n>`). */
function inHeldTable(field: string | undefined, held: ReadonlySet<string>): boolean {
  if (!field) return false;
  if (held.has(field)) return true;
  // A row of a list (`<table>#<n>`).
  if (field.includes('#') && held.has(field.slice(0, field.indexOf('#')))) return true;
  for (let dot = field.indexOf('.'); dot > 0; dot = field.indexOf('.', dot + 1)) if (held.has(field.slice(0, dot))) return true;
  return false;
}

/** Whether a problem waits: it is about a new row's empty key, in a table of the open component with a row being filled in. */
export function isHeld(issue: ValidationIssue, openId: string, held: ReadonlySet<string>): boolean {
  return issue.componentId === openId && inHeldTable(issue.field, held) && issue.code === ROW_KEY_MISSING;
}
