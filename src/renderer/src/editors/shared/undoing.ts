/**
 * What every choice that takes something out goes by: whether anything of the user's goes with it (so it is asked about,
 * or can be undone), and what its Undo puts back. No React, so a test can try every mix (tests/undo-and-focus.test.tsx).
 */

import type { ChildRowsEdit } from '../../../../core/types';

/** Lines of the user's in a list: rows added, and rows of the game's or another mod's taken out. */
export const linesIn = (edit: ChildRowsEdit | undefined): number => (edit?.added?.length ?? 0) + (edit?.removed?.length ?? 0);

/** Whether a list holds anything the user set: its lines, "Remove every row", or an order of their own. */
export const listHoldsSomething = (edit: ChildRowsEdit | undefined): boolean =>
  linesIn(edit) > 0 || !!edit?.removedAll || (edit?.order?.length ?? 0) > 0;

type Parts = Readonly<Record<string, unknown>>;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What a choice changed (`was` to `left`) and nobody has changed since: the parts its Undo may put back. */
export function stillAsLeft(was: Parts, left: Parts, now: Parts): string[] {
  return [...new Set([...Object.keys(was), ...Object.keys(left)])].filter((k) => !same(was[k], left[k]) && same(left[k], now[k]));
}

/** `now` with those parts as they were before the choice. A part set since the choice stays as it is. */
export function putBack<T extends object>(was: T, left: T, now: T): T {
  const out = { ...now } as Record<string, unknown>;
  for (const k of stillAsLeft(was as Parts, left as Parts, now as Parts)) {
    const before = (was as Parts)[k];
    if (before === undefined) delete out[k];
    else out[k] = before;
  }
  return out as T;
}

/**
 * What a further press of the same choice may put back: what was there before the FIRST of them, for each part nobody has
 * changed by hand between; a part changed between is the person's own by now, and is what comes back. (Copying one
 * civilization's colours, then another's, is trying them out: Undo gives one's own colours, not the first civilization's.)
 */
export function beforeFirst<T extends object>(earlier: { was: T; left: T } | null, now: T): T {
  return earlier ? putBack(earlier.was, earlier.left, now) : now;
}

/**
 * Presses that each take something different (one picture, then another): the latest is offered first, and what an Undo
 * takes out in turn goes to the end, so pressing Undo again goes back through every one of them and round to it.
 */
export const stepped = <T>(steps: readonly T[] | null, taken: T): T[] => [...(steps ?? []).filter((s) => !same(s, taken)), taken];
export const steppedBack = <T>(steps: readonly T[], inTurn: T | null): T[] | null => {
  const rest = steps.slice(0, -1);
  const next = inTurn === null ? rest : [inTurn, ...rest.filter((s) => !same(s, inTurn))];
  return next.length ? next : null;
};
