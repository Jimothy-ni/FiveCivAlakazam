/**
 * Reading another mod, for "Read a mod this one needs" and "Look inside a mod", in a worker thread
 * (./otherModWorker.ts): its files are not the user's own, so a broken or hostile one can hold up or exhaust only that
 * thread, which is ended when its time or memory is up. Tests, and a build without the worker file, read in place.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { inspectModinfo, type ModinfoInspection } from '../core/inspect';
import type { LearnedMod } from '../preload/api';
import { inspectSources, readModinfoText } from './inspectSources';
import { learnModAt } from './otherModFiles';
import { callWorker, type WorkerLimits } from './workerCall';

/** What to read: the settings a mod adds, or a report on it (`sources`: its scripts and data looked into too). */
export type OtherModAsk = { read: 'learn'; file: string } | { read: 'inspect'; file: string; sources: boolean };
type OtherModAnswer<A extends OtherModAsk> = A extends { read: 'learn' } ? LearnedMod : { file: string; inspection: ModinfoInspection };

/** The worker's built file, beside the main process's own (electron.vite.config.ts). */
export const OTHER_MOD_WORKER_FILE = 'otherModWorker.js';

/**
 * A mod of 600 database files is read in under a second; a minute allows for a slow disk. The memory holds the most text read of one mod (otherModFiles.ts) several times over.
 */
const OTHER_MOD_READ_LIMITS: WorkerLimits = {
  timeoutMs: 60_000,
  tooSlow: 'Reading this mod took more than a minute, so 5CAM stopped. Nothing was changed.',
  memoryMb: 1024,
  tooLarge: 'This mod’s files are too large for 5CAM to read. Nothing was changed.',
};

export async function readOtherMod(ask: OtherModAsk): Promise<OtherModAnswer<OtherModAsk>> {
  if (ask.read === 'learn') return learnModAt(ask.file);
  const inspection = inspectModinfo(await readModinfoText(ask.file));
  if (ask.sources) await inspectSources(ask.file, inspection);
  return { file: ask.file, inspection };
}

/** {@link readOtherMod} in the worker built in `dir`. */
export function readOtherModInWorker<A extends OtherModAsk>(dir: string, ask: A, limits = OTHER_MOD_READ_LIMITS): Promise<OtherModAnswer<A>> {
  const file = join(dir, OTHER_MOD_WORKER_FILE);
  const read = existsSync(file) ? callWorker(file, ask, (code) => `Reading the mod stopped unexpectedly (code ${code}). Nothing was changed.`, limits) : readOtherMod(ask);
  return read as Promise<OtherModAnswer<A>>;
}
