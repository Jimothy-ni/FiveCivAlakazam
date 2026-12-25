/**
 * Things a test leaves mounted, undone after every test by `tests/support/setup.ts`.
 *
 * Kept free of React and the DOM so the setup file can import it in the node
 * environment too; `tests/support/renderer.tsx` registers the unmounts.
 */

type Cleanup = () => void | Promise<void>;

const pending: Cleanup[] = [];

/** Run `fn` after the current test, whatever its outcome (last registered runs first). */
export function afterThisTest(fn: Cleanup): void {
  pending.push(fn);
}

/** Run and forget every registered cleanup. Called from the shared afterEach. */
export async function runCleanups(): Promise<void> {
  while (pending.length > 0) {
    await pending.pop()!();
  }
}
