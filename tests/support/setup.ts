/**
 * Shared test setup (vitest.config.ts `setupFiles`). Runs before every test
 * file, in both environments: the node default and the files that opt into
 * jsdom with a `// @vitest-environment jsdom` docblock.
 *
 * In jsdom it:
 *  - tells React that tests drive it through `act()`;
 *  - makes the native confirm() throw, because the app must not use it (it
 *    steals renderer focus in Electron) and any accidental use must fail;
 *  - after each test unmounts every React root the test mounted, removes its
 *    container and the `window.fiveCam` mock, so no app (or its autosave
 *    timer) leaks into the next test.
 *  - makes `data-field` and `data-fields` attribute selectors case-sensitive
 *    (the ` s` flag) in querySelector(All), closest and matches: jsdom
 *    matches their values in any case (`[data-field="cost"]` found `Cost`),
 *    which let tests, and the app's own "Go to" lookup, pass on keys
 * no editor gives. A browser matches them as
 *    written.
 * In both, it puts real timers back after each test, so a test that fakes
 * them cannot leave them faked.
 */

import { afterEach, vi } from 'vitest';
import { runCleanups } from './cleanup';
import { resetGameNamesForTests } from '../../src/renderer/src/gameNames';

const isDom = typeof window !== 'undefined' && typeof document !== 'undefined';

/** A selector with every `data-field` / `data-fields` attribute test given the case-sensitive flag. */
const caseSensitive = (selector: string): string =>
  selector.replace(/\[(data-fields?)\s*([~|^$*]?=)\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\]/g, '[$1$2$3 s]');

if (isDom) {
  for (const proto of [Element.prototype, Document.prototype, DocumentFragment.prototype] as unknown as Record<string, unknown>[]) {
    for (const name of ['querySelector', 'querySelectorAll', 'closest', 'matches']) {
      const original = proto[name] as ((selector: string) => unknown) | undefined;
      if (typeof original !== 'function') continue;
      proto[name] = function (this: unknown, selector: string) {
        return original.call(this, typeof selector === 'string' ? caseSensitive(selector) : selector);
      };
    }
  }
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.confirm = () => {
    throw new Error('native confirm() must not be used');
  };
}

afterEach(async () => {
  await runCleanups();
  vi.useRealTimers();
  // "Show game names" is remembered in local storage: each test starts with it off.
  if (isDom) window.localStorage?.removeItem('fivecam.showGameNames');
  resetGameNamesForTests();
});
