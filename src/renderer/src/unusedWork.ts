/**
 * Work open in an editor of its own and not used in the project yet: a recording being trimmed, a picture being drawn.
 * Saving the project does not save it, so closing the project or the window asks first (useProjectAutosave.ts). A
 * recording also outlives its tab: the editor goes with the tab, what was chosen and trimmed stays here for its return.
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { FailedMeanwhile } from '../../core/failureWords';
import type { SoundEdit } from '../../core/art/soundEdit';
import type { ModProject } from '../../core/types';
import { quotedName } from '../../core/format';

/** What is open: whose it is (a part's id), and how the question at closing names it. */
interface Unused {
  owner: string;
  words: string;
}
const pictures = new Map<symbol, Unused>();

export type Source = { name: string; read: () => Promise<ArrayBuffer> };
/** A recording open in its editor: the file, how it is cut so far, and whether there is anything in it to lose. */
export interface OpenRecording {
  session: number;
  owner: string;
  what: string;
  source: Source;
  /** Chosen from outside the project, so closing loses the choice; else the project's own, where only an edit is lost. */
  chosen: boolean;
  edit?: SoundEdit;
  edited?: boolean;
  /** It could not be read: there is nothing to keep. */
  failed?: boolean;
  /** Its editor was on the page already, and is now drawn again. */
  shown?: boolean;
}
const recordings = new Map<string, OpenRecording>();
const watching = new Set<() => void>();
const changed = () => watching.forEach((f) => f());
const watch = (f: () => void) => {
  watching.add(f);
  return () => void watching.delete(f);
};

/** The recording open at one box, and how to open one there or close it (null). */
export function useOpenRecording(at: string): [OpenRecording | undefined, (next: OpenRecording | null) => void] {
  const open = useSyncExternalStore(watch, () => recordings.get(at));
  return [open, (next) => {
    if (next) {
      // Those of a project closed since hold their files for nothing.
      for (const [key, r] of recordings) if (r.session !== next.session) recordings.delete(key);
      recordings.set(at, next);
    } else recordings.delete(at);
    changed();
  }];
}
/** Note how the recording open at a box stands. Nothing is drawn from it until the box is drawn again. */
export function noteRecording(at: string, now: Partial<OpenRecording>): void {
  const open = recordings.get(at);
  if (open) Object.assign(open, now);
}

/** While `words` is given, a picture drawn for a part (`owner`) and not used yet is asked about at closing. */
export function useUnusedPicture(owner: string, words: string | null): void {
  const id = useRef(Symbol());
  useEffect(() => {
    const key = id.current;
    if (words) pictures.set(key, { owner, words });
    return () => void pictures.delete(key);
  }, [owner, words]);
}

/** What a part without a name is called in these sentences. */
export const UNNAMED = 'an unnamed part';

/** What the project would lose by closing now; null for nothing. One whose part was deleted has no box to go back to. */
export function unusedWork(project: ModProject, session: number): FailedMeanwhile | null {
  const nameOf = (owner: string) => project.components.find((c) => c.id === owner)?.name.trim() || UNNAMED;
  const here = (owner: string) => project.components.some((c) => c.id === owner);
  const words = [
    ...[...recordings.values()].filter((r) => r.session === session && !r.failed && (r.chosen || r.edited))
      .map((r) => ({ owner: r.owner, words: `The recording “${r.source.name}”, for “${r.what}” of ${quotedName(nameOf(r.owner))}, is open in its editor and not used yet.` })),
    ...pictures.values(),
  ].filter((u) => here(u.owner)).map((u) => u.words);
  return words.length ? { words: words.join(' '), exported: false, unused: true } : null;
}

/** The person closes the project without it. */
let without = false;
export const closeWithoutUnused = (): void => { without = true; };
/** Whether they said so, for the one close it was said of. */
export function saidWithoutUnused(): boolean {
  const said = without;
  without = false;
  return said;
}
