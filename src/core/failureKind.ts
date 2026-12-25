/**
 * Why the system refused a write, from its error alone, so the words can say which: another program holds the file, or
 * this account may not write there. Browser-safe.
 */

/** `held`: another program has it open. `refused`: read-only, or no permission. `either`: the system does not say which. */
type FailureKind = 'held' | 'refused' | 'either';

/** Steps that make a new file or folder: nothing can hold what is not there yet. */
const MAKES = new Set(['mkdir', 'open']);

/**
 * EBUSY is a held file and EROFS a read-only disk everywhere. EACCES and EPERM are a missing permission on Linux,
 * which lets an open file be moved or deleted. Windows gives them for that too, but also when a file in a folder
 * being moved or deleted is open: there only the step that failed tells. Undefined: another failure.
 */
export function failureKind(err: unknown, platform: string): FailureKind | undefined {
  const { code, syscall } = (err ?? {}) as { code?: unknown; syscall?: unknown };
  if (code === 'EBUSY') return 'held';
  if (code === 'EROFS') return 'refused';
  if (code !== 'EACCES' && code !== 'EPERM') return undefined;
  if (platform !== 'win32') return 'refused';
  return typeof syscall === 'string' && MAKES.has(syscall) ? 'refused' : 'either';
}
