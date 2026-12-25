/**
 * One piece of work in a worker thread of its own, so a large or hostile file never freezes the window: the worker is
 * given its input (`workerData`), sends back one reply and ends (./exportWorker.ts, ./otherModWorker.ts). Electron-free.
 */

import { Worker } from 'node:worker_threads';

/** What a worker sends back: what it made, or why it failed (the message, and the error's name and code). */
type WorkerReply<T> = { ok: true; output: T } | { ok: false; message: string; name?: string; code?: string };

export interface WorkerLimits {
  /** Ended when it takes longer, with this said. */
  timeoutMs: number;
  tooSlow: string;
  /** Ended by Node when its memory passes this, with `tooLarge` said. */
  memoryMb: number;
  tooLarge: string;
}

/**
 * Run the worker in `file` on `input`. A worker that fails to start or stops without a reply is reported as the failure
 * it is (`stopped`, with its exit code), never retried in this thread unseen.
 */
export function callWorker<T>(file: string, input: unknown, stopped: (code: number) => string, limits?: WorkerLimits): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(file, { workerData: input, ...(limits ? { resourceLimits: { maxOldGenerationSizeMb: limits.memoryMb } } : {}) });
    let settled = false;
    const settle = (act: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      act();
      void worker.terminate();
    };
    const timer = limits && setTimeout(() => settle(() => reject(new Error(limits.tooSlow))), limits.timeoutMs);
    worker.once('message', (reply: WorkerReply<T>) =>
      settle(() => {
        if (reply.ok) resolve(reply.output);
        else reject(Object.assign(new Error(reply.message), reply.name ? { name: reply.name } : {}, reply.code ? { code: reply.code } : {}));
      })
    );
    worker.once('error', (err) => settle(() => reject(limits && (err as { code?: unknown }).code === 'ERR_WORKER_OUT_OF_MEMORY' ? new Error(limits.tooLarge) : err)));
    worker.once('exit', (code) => settle(() => reject(new Error(stopped(code)))));
  });
}

/** The reply for a piece of work, for the worker to send. */
export function workerReply<T>(work: Promise<T>): Promise<WorkerReply<T>> {
  return work.then(
    (output) => ({ ok: true, output }),
    (err: unknown) => {
      const code = (err as { code?: unknown } | null)?.code;
      return { ok: false, message: err instanceof Error ? err.message : String(err), ...(err instanceof Error ? { name: err.name } : {}), ...(typeof code === 'string' ? { code } : {}) };
    }
  );
}
