/**
 * The note at the top of a change area's Basics tab (`TweakTargetInfo.note`): the same for the whole area (where a
 * natural wonder's rules apply), or one for the row the change edits
 * (a game strategy's test in words). One reader for the editor's hook and the checks. Browser-safe.
 */

import type { TweakComponent } from '../types';
import { tweakTargetInfo } from './tweaks';

/** The note a change shows for its area and row, or undefined when it has none (or no row is chosen yet). */
export function areaNote(change: Pick<TweakComponent, 'area' | 'row'>): string | undefined {
  if (change.area === 'defines') return undefined;
  const note = tweakTargetInfo(change.area).note;
  if (typeof note !== 'function') return note;
  return change.row.existing ? note(change.row.existing) : undefined;
}
