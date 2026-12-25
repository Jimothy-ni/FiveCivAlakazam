/**
 * node:fs/promises for tests that end a save, an import or an export in the middle.
 *
 * `powerCut` counts every step that changes the disk. The step it is told to stop at does not happen, and neither does
 * anything after it: no clean-up runs, as when the power goes. What was written and not flushed by then is empty
 * afterwards, which a disk may do to it. `fails` makes one step fail and lets the rest go on.
 */

import type * as Fsp from 'node:fs/promises';
import { sep } from 'node:path';

type Real = typeof Fsp;
type Write = (path: string, data: string | Uint8Array) => Promise<void>;

/** `open` for a mocked node:fs/promises: what is written through the handle goes to `write`, such as the test's `writeFile`. */
export function openThrough(real: Real, write: Write): Real['open'] {
  return async (path, flags, mode) => {
    const handle = await real.open(path, flags, mode);
    if (flags === 'w') handle.writeFile = ((data: string | Uint8Array) => write(String(path), data)) as typeof handle.writeFile;
    return handle;
  };
}

export interface PowerCut {
  fs: Partial<Real>;
  /** From now on: stop at step `at` (counted from 0), or, with `error`, make only that step fail with it. */
  arm(at: number, error?: Error): void;
  /** The power is back: what was not flushed is empty, and the disk works again. True when the step was reached. */
  back(): Promise<boolean>;
  /** The steps since `arm`, such as `sync /folder/file`. */
  steps: string[];
}

export function powerCut(real: Real): PowerCut {
  let at = Infinity;
  let error: Error | undefined;
  let reached = false;
  const steps: string[] = [];
  /** Files with bytes that are not on the disk yet. */
  const unflushed = new Set<string>();
  const within = (path: string, dir: string) => path === dir || path.startsWith(dir + sep);
  const alive = () => {
    if (reached && !error) throw new Error('the power is off');
  };
  const step = (what: string) => {
    alive();
    if (steps.push(what) - 1 !== at) return;
    reached = true;
    throw error ?? new Error('the power is off');
  };
  const reading = <A extends unknown[], R>(f: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
    alive();
    return f(...args);
  };
  const changing = <A extends unknown[], R>(name: string, f: (...args: A) => Promise<R>, after: (...args: A) => void = () => undefined) => async (...args: A): Promise<R> => {
    step(`${name} ${args.filter((a) => typeof a === 'string').join(' > ')}`);
    const result = await f(...args);
    after(...args);
    return result;
  };
  const open: Real['open'] = async (path, flags, mode) => {
    const file = String(path);
    if (flags === 'w') step(`open ${file}`);
    else alive();
    const handle = await real.open(path, flags, mode);
    const [write, sync] = [handle.writeFile.bind(handle), handle.sync.bind(handle)];
    handle.writeFile = (async (data: string | Uint8Array) => {
      step(`write ${file}`);
      unflushed.add(file);
      await write(data);
    }) as typeof handle.writeFile;
    handle.sync = async () => {
      step(`sync ${file}`);
      await sync();
      unflushed.delete(file);
    };
    return handle;
  };
  return {
    fs: {
      open,
      rename: changing('rename', real.rename, (from, to) => {
        for (const path of [...unflushed]) {
          if (within(path, String(to))) unflushed.delete(path);
          if (!within(path, String(from))) continue;
          unflushed.delete(path);
          unflushed.add(String(to) + path.slice(String(from).length));
        }
      }),
      rm: changing('rm', real.rm, (path) => {
        for (const file of [...unflushed]) if (within(file, String(path))) unflushed.delete(file);
      }),
      rmdir: changing('rmdir', real.rmdir),
      mkdir: changing('mkdir', real.mkdir as (...args: unknown[]) => Promise<undefined>) as Real['mkdir'],
      writeFile: changing('writeFile', real.writeFile, (path) => void unflushed.add(String(path))),
      readFile: reading(real.readFile as (...args: unknown[]) => Promise<never>) as Real['readFile'],
      readdir: reading(real.readdir as (...args: unknown[]) => Promise<never>) as unknown as Real['readdir'],
      lstat: reading(real.lstat as (...args: unknown[]) => Promise<never>) as Real['lstat'],
    },
    steps,
    arm(step, fails) {
      [at, error, reached] = [step, fails, false];
      steps.length = 0;
      unflushed.clear();
    },
    async back() {
      const was = reached;
      const lost = error ? [] : [...unflushed];
      [at, error, reached] = [Infinity, undefined, false];
      unflushed.clear();
      for (const file of lost) await real.truncate(file).catch(() => undefined);
      return was;
    },
  };
}
