/**
 * What 5CAM records of a project's own map script, trigger file or model file (core/packFiles.ts `readFromSource`),
 * read from the file each time the project opens. A large one takes seconds and much memory, so in the app it is read in
 * a worker thread (./sourceInfoWorker.ts), and the window answers meanwhile. Electron-free.
 */

import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { readText } from '../core/fileText';
import { readFromSource } from '../core/packFiles';
import { readRegularFile } from './regularFile';
import { callWorker, type WorkerLimits } from './workerCall';

/** Which file: the name it has in the mod, and where it is. */
export interface SourceAsk {
  name: string;
  path: string;
}
type SourceInfo = ReturnType<typeof readFromSource>;
export type ReadSource = (ask: SourceAsk) => Promise<SourceInfo>;

export const readSourceInfo: ReadSource = async ({ name, path }) => {
  const { text } = readText(await readRegularFile(path));
  return readFromSource(name, text);
};

/** The worker's built file, beside the main process's own (electron.vite.config.ts). */
export const SOURCE_INFO_WORKER_FILE = 'sourceInfoWorker.js';
/** Up to this size a file is read in a few milliseconds, less than a worker takes to start. */
const IN_PLACE = 128 * 1024;
/** A file past these keeps what was recorded of it when it was added. */
const LIMITS: WorkerLimits = { timeoutMs: 30_000, tooSlow: 'too slow', memoryMb: 1536, tooLarge: 'too large' };

/** {@link readSourceInfo}, for a large file in the worker built in `dir`. */
export function sourceInfoReader(dir: string, limits = LIMITS): ReadSource {
  const worker = join(dir, SOURCE_INFO_WORKER_FILE);
  return async (ask) => {
    if ((await stat(ask.path)).size <= IN_PLACE || !existsSync(worker)) return readSourceInfo(ask);
    return callWorker<SourceInfo>(worker, ask, (code) => `stopped (code ${code})`, limits);
  };
}
