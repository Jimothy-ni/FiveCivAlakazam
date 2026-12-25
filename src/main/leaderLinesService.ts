/**
 * The app's way to the game leaders' words: the read in its own worker thread (./leaderLinesWorker.ts, built by
 * electron-vite as a second entry of the main process, out/main/leaderLinesWorker.js: electron.vite.config.ts), kept
 * or joined for the session by ./civ5Game.ts. Only `civ5:leaderLines` calls it.
 */

import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { leaderLinesOnce, runLeaderLinesWorker, type LeaderLinesAsk } from './civ5Game';
import type { LeaderLinesResult } from '../core/schema/leaderDialog';

/** The worker's built file, beside the main process's own (its entry name in electron.vite.config.ts, tests/leader-lines-worker.test.ts). */
export const WORKER_FILE = 'leaderLinesWorker.js';

let built: boolean | undefined;
/** Whether the worker's file is there, checked once: a build without it answers "failed", said in the log, never a crash. */
function workerBuilt(): boolean {
  if (built === undefined) {
    built = existsSync(join(__dirname, WORKER_FILE));
    if (!built) console.error(`5CAM: ${WORKER_FILE} is missing beside the main process (${__dirname}); the game leaders’ words cannot be read.`);
  }
  return built;
}

/** The words for this session, from a worker; only where to look is passed to it, none of the rest of the environment. */
export function leaderLinesForApp(): Promise<LeaderLinesResult> {
  const ask: LeaderLinesAsk = {
    platform: process.platform,
    home: homedir(),
    env: { ProgramFiles: process.env.ProgramFiles, 'ProgramFiles(x86)': process.env['ProgramFiles(x86)'], SystemRoot: process.env.SystemRoot },
  };
  if (!workerBuilt()) return Promise.resolve({ found: false, why: 'failed' });
  return leaderLinesOnce(() => runLeaderLinesWorker((options) => new Worker(join(__dirname, WORKER_FILE), options), ask));
}
